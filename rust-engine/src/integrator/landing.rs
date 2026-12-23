//! Landing state machine helpers and impact prediction.

use super::*;

impl Sim {
    // -----------------------------------------------------------------------
    // Landing guidance helpers
    // -----------------------------------------------------------------------

    pub(super) fn aero_drag_accel(&self, t: f64, r: Vec3, v: Vec3, atm: &Atmos, mass_total: f64) -> Vec3 {
        let v_air = environment::air_velocity_i(t, r, v, &self.params);
        let vmag = v_air.norm();
        if vmag < 1e-3 {
            return Vec3::zero();
        }
        let up = local_up_i(t, r);
        let q = frames::q_from_axes(v_air.scale(1.0 / vmag), up);
        let res = aero::evaluate(
            t, r, v, q, Vec3::zero(), 0.0, 0.0, &self.params, atm, v_air,
        );
        -v_air.scale(res.drag_n / (vmag * mass_total.max(1e-6)))
    }

    pub(super) fn predict_impact(&self, t0: f64, r0: Vec3, v0: Vec3, mass_total: f64) -> Option<(f64, Vec3)> {
        let dt = 0.5;
        let mut t = t0;
        let mut r = r0;
        let mut v = v0;
        let ground = self.params.launch_alt;
        for step in 0..1200 {
            let alt = altitude(t, r);
            if alt <= ground && step > 1 {
                return Some((t, frames::eci_to_ecef(t, r)));
            }
            let atm = environment::atmosphere(alt);
            let a1 = environment::gravity(r) + self.aero_drag_accel(t, r, v, &atm, mass_total);
            let r_mid = r + v.scale(dt * 0.5);
            let v_mid = v + a1.scale(dt * 0.5);
            let t_mid = t + dt * 0.5;
            let alt_mid = altitude(t_mid, r_mid);
            let atm_mid = environment::atmosphere(alt_mid);
            let a2 = environment::gravity(r_mid)
                + self.aero_drag_accel(t_mid, r_mid, v_mid, &atm_mid, mass_total);
            let r_new = r + v_mid.scale(dt);
            let v_new = v + a2.scale(dt);
            let t_new = t + dt;
            if altitude(t_new, r_new) <= ground && t_new > t0 + 1.0 {
                return Some((t_new, frames::eci_to_ecef(t_new, r_new)));
            }
            t = t_new;
            r = r_new;
            v = v_new;
        }
        None
    }

    pub(super) fn impact_overshoot(&self, t: f64, r: Vec3, v: Vec3, mass_total: f64) -> f64 {
        match self.predict_impact(t, r, v, mass_total) {
            Some((_ti, r_imp_e)) => {
                let pad_e = frames::pad_ecef(&self.params);
                let (_, _, up_pad_e) = frames::enu_basis_ecef(self.params.launch_lat, self.params.launch_lon);
                let e = r_imp_e - pad_e;
                let e_h = e - up_pad_e.scale(e.dot(up_pad_e));
                e_h.dot(self.land_dir_e)
            }
            None => 1e9,
        }
    }

    pub(super) fn check_landing_burn(
        &mut self,
        h_agl: f64,
        v_v: f64,
        g_eff: f64,
        mass_total: f64,
        prop_avail: bool,
        alt: f64,
    ) {
        if !prop_avail || self.landing_burn_override == 0 {
            return;
        }
        let tv = if self.stage_index <= 2 {
            propulsion::stage_thrust_vac(&self.params, self.stage_index)
        } else {
            0.0
        };
        if tv <= 0.0 {
            return;
        }
        let tw = tv / mass_total.max(1e-6) - g_eff;
        if tw <= 0.1 {
            return;
        }
        let h_suicide = v_v * v_v / (2.0 * tw);
        let thresh = self.params.landing_burn_alt.max(h_suicide * 1.15);
        let forced = self.landing_burn_override == 1;
        if (h_agl <= thresh && v_v < -1.0) || forced {
            self.landing_phase = 4;
            self.landing_phase_t = 0.0;
            self.engine_on = true;
            self.cutoff_latched = false;
            self.act.throttle_cmd = 1.0;
            if !self.landing_burn_emitted {
                self.landing_burn_emitted = true;
                self.push_event(EV_LANDING_BURN, self.stage_index as u32, alt, self.state.t, self.state.r_i);
            }
        }
    }

    pub(super) fn update_landing(&mut self) {
        if self.mode() != MODE_LANDING || self.flags & FLAG_TERMINAL != 0 {
            return;
        }
        self.landing_phase_t += DT;
        let st = self.state.clone();
        let p = self.params;
        let alt = altitude(st.t, st.r_i);
        let mp = mass::mass_props(&p, self.stage_index, &st.m_prop, self.booster_only);
        let up = local_up_i(st.t, st.r_i);
        let pad_e = frames::pad_ecef(&p);
        let pad_i = frames::ecef_to_eci(st.t, pad_e);
        let _ = pad_i;
        let omega_cross_r = Vec3::new(-OMEGA_E * st.r_i.y, OMEGA_E * st.r_i.x, 0.0);
        let v_rel = st.v_i - omega_cross_r;
        let v_v = v_rel.dot(up);
        let h_agl = (alt - p.launch_alt).max(0.0);
        let g_eff = environment::gravity(st.r_i).norm();
        let prop_avail = self.stage_index <= 2 && st.m_prop[self.stage_index] > 1.0;
        match self.landing_phase {
            0 => {
                let x_cur = st.q.rotate(Vec3::new(1.0, 0.0, 0.0));
                let target = if v_rel.norm() > 2.0 {
                    -v_rel.normalized()
                } else {
                    up
                };
                if x_cur.dot(target) > 0.985 && st.omega_b.norm() < 0.06 {
                    let v_e = frames::eci_to_ecef(st.t, v_rel);
                    let (_, _, up_pad_e) =
                        frames::enu_basis_ecef(p.launch_lat, p.launch_lon);
                    let v_h_e = v_e - up_pad_e.scale(v_e.dot(up_pad_e));
                    let r_e = frames::eci_to_ecef(st.t, st.r_i);
                    let dr_e = r_e - pad_e;
                    let dr_h_e = dr_e - up_pad_e.scale(dr_e.dot(up_pad_e));
                    self.land_dir_e = if v_h_e.norm() > 5.0 {
                        v_h_e.normalized()
                    } else if dr_h_e.norm() > 1.0 {
                        dr_h_e.normalized()
                    } else {
                        Vec3::new(1.0, 0.0, 0.0)
                    };
                    self.land_overshoot = self.impact_overshoot(st.t, st.r_i, st.v_i, mp.mass_total);
                    self.land_pred_timer = 0;
                    self.landing_phase_t = 0.0;
                    // The 6 percent MECO reserve cannot fund a boostback to the
                    // launch pad from 70 km, so coast and save the propellant for
                    // the landing burn.
                    self.landing_phase = 2;
                    self.engine_on = false;
                    self.act.throttle_cmd = 0.0;
                }
            }
            1 => {
                if !prop_avail {
                    self.landing_phase = 2;
                    self.landing_phase_t = 0.0;
                    self.engine_on = false;
                    self.act.throttle_cmd = 0.0;
                    return;
                }
                self.land_pred_timer = self.land_pred_timer.saturating_add(1);
                if self.land_pred_timer >= 2 {
                    self.land_pred_timer = 0;
                    self.land_overshoot = self.impact_overshoot(st.t, st.r_i, st.v_i, mp.mass_total);
                }
                let burn = self.land_overshoot > 150.0 && self.landing_phase_t < 40.0;
                self.engine_on = burn;
                self.cutoff_latched = false;
                self.act.throttle_cmd = if burn { 1.0 } else { 0.0 };
                if !burn && self.landing_phase_t > 1.5 {
                    self.landing_phase = 2;
                    self.landing_phase_t = 0.0;
                    self.engine_on = false;
                    self.act.throttle_cmd = 0.0;
                }
            }
            2 => {
                // Coast until dynamic pressure reaches the attitude-hold gate,
                // then keep a low throttle lit so TVC can hold retrograde against
                // aero moments during atmospheric entry.
                let v_air = environment::air_velocity_i(st.t, st.r_i, st.v_i, &p);
                let atm = environment::atmosphere(alt);
                let vm = v_air.norm();
                let q = 0.5 * atm.rho * vm * vm;
                if !self.entry_burned && prop_avail && alt < 40_000.0 && q > 6_000.0 && v_v < 0.0 {
                    self.entry_burned = true;
                }
                if self.entry_burned && prop_avail {
                    self.engine_on = true;
                    self.cutoff_latched = false;
                } else {
                    self.engine_on = false;
                    self.cutoff_latched = false;
                    self.act.throttle_cmd = 0.0;
                }
                self.check_landing_burn(h_agl, v_v, g_eff, mp.mass_total, prop_avail, alt);
            }
            3 => {
                let v_air = environment::air_velocity_i(st.t, st.r_i, st.v_i, &p);
                let atm = environment::atmosphere(alt);
                let vmag = v_air.norm();
                let q = 0.5 * atm.rho * vmag * vmag;
                if alt < 30000.0 && q > 25000.0 && prop_avail {
                    self.engine_on = true;
                    self.cutoff_latched = false;
                    self.act.throttle_cmd = 0.7;
                    self.entry_burned = true;
                } else if q < 12000.0 || !prop_avail {
                    self.engine_on = false;
                    self.act.throttle_cmd = 0.0;
                    if self.entry_burned || !prop_avail {
                        self.landing_phase = 2;
                        self.landing_phase_t = 0.0;
                        self.entry_burned = false;
                        return;
                    }
                }
                self.check_landing_burn(h_agl, v_v, g_eff, mp.mass_total, prop_avail, alt);
            }
            4 => {
                if !prop_avail {
                    self.engine_on = false;
                    self.act.throttle_cmd = 0.0;
                } else {
                    self.engine_on = true;
                }
                if h_agl < 60.0 {
                    self.landing_phase = 5;
                    self.landing_phase_t = 0.0;
                }
            }
            5 => {
                if !prop_avail {
                    self.engine_on = false;
                    self.act.throttle_cmd = 0.0;
                } else {
                    self.engine_on = true;
                }
            }
            _ => {}
        }
    }
}
