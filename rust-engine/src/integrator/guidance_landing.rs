//! Landing guidance: flip, coast, entry and the terminal landing burn.

use super::*;

impl Sim {
    pub(super) fn guidance_landing(
        &self,
        s: &XState,
        alt: f64,
        atmos: &Atmos,
        v_air: &Vec3,
        mp: &MassProps,
        up: Vec3,
    ) -> Guidance {
        let p = &self.params;
        let pad_i = frames::ecef_to_eci(s.t, frames::pad_ecef(p));
        let dr = s.r - pad_i;
        let dr_h = dr - up.scale(dr.dot(up));
        let omega_cross_r = Vec3::new(-OMEGA_E * s.r.y, OMEGA_E * s.r.x, 0.0);
        let v_rel = s.v - omega_cross_r;
        let v_v = v_rel.dot(up);
        let v_h_vec = v_rel - up.scale(v_v);
        let h_agl = (alt - p.launch_alt).max(0.0);
        let g_eff = environment::gravity(s.r).norm();
        let retro = if v_rel.norm() > 1.0 {
            v_rel.normalized()
        } else {
            -up
        };
        let (x_des, thr) = match self.landing_phase {
            0 => (-retro, 0.0),
            1 => {
                let pad_dir = (-dr_h).normalized();
                let xd = (-retro + pad_dir.scale(0.08)).normalized();
                (xd, if self.engine_on { 1.0 } else { 0.0 })
            }
            2 => {
                let retro_air = if v_air.norm() > 1.0 {
                    v_air.scale(-1.0 / v_air.norm())
                } else {
                    -retro
                };
                if self.engine_on && self.stage_index <= 2 && v_air.norm() > 60.0 {
                    let vm = v_air.norm();
                    let q = 0.5 * atmos.rho.max(0.0) * vm * vm;
                    let area = propulsion::stage_exit_area(p, self.stage_index).max(0.0);
                    let tv = propulsion::stage_thrust_vac(p, self.stage_index).max(1.0);
                    let p_atm = atmos.pressure.max(0.0);
                    // Retrograde speed profile keeps dynamic pressure low enough for
                    // TVC to hold attitude with margin during atmospheric entry.
                    let v_t = (420.0 + 0.06 * (h_agl - 2_000.0).max(0.0)).min(1_750.0);
                    let f_brake = mp.mass_total * 0.18 * (vm - v_t).max(0.0);
                    let f_hold = 0.30 * q * mp.ref_area.max(0.0) + p_atm * area;
                    let f_cmd = f_brake.max(f_hold);
                    (retro_air, (f_cmd / tv).clamp(0.0, 1.0))
                } else {
                    (-retro, 0.0)
                }
            }
            3 => {
                let vrel = v_air.norm();
                let q = 0.5 * atmos.rho * vrel * vrel;
                let burning = alt < 30000.0 && q > 25000.0;
                (-retro, if burning && self.engine_on { 0.7 } else { 0.0 })
            }
            4 | 5 => self.landing_burn_law(mp, up, v_v, v_h_vec, h_agl, g_eff, v_air, atmos),
            _ => (up, 0.0),
        };
        let _ = dr_h;
        Guidance { throttle_cmd: thr, x_des, manual: false }
    }

    /// Retropropulsive terminal law: tracks a square-root descent-rate profile
    /// while nulling horizontal velocity, then lands upright. While dynamic
    /// pressure is high the thrust axis stays inside the aerodynamic authority
    /// cone around retrograde so TVC can hold attitude against aero moments.
    #[allow(clippy::too_many_arguments)]
    fn landing_burn_law(
        &self,
        mp: &MassProps,
        up: Vec3,
        v_v: f64,
        v_h_vec: Vec3,
        h_agl: f64,
        g_eff: f64,
        v_air: &Vec3,
        atmos: &Atmos,
    ) -> (Vec3, f64) {
        let p = &self.params;
        let tv = if self.stage_index <= 2 {
            propulsion::stage_thrust_vac(p, self.stage_index).max(1.0)
        } else {
            1.0
        };
        let mass = mp.mass_total.max(1.0);
        let area = if self.stage_index <= 2 {
            propulsion::stage_exit_area(p, self.stage_index).max(0.0)
        } else {
            0.0
        };
        let p_atm = atmos.pressure.max(0.0);
        let a_max = ((tv - p_atm * area).max(0.1)) / mass;
        let v_air_mag = v_air.norm();
        let retro = if v_air_mag > 40.0 {
            v_air.scale(-1.0 / v_air_mag)
        } else {
            up
        };
        // Speed profile: sqrt closure at 18 m/s^2 down to -2.5 m/s at the pad.
        let a_prof = 18.0;
        let v_td = 2.5;
        let v_t = (2.0 * a_prof * (h_agl - 1.0).max(0.0) + v_td * v_td).sqrt();
        // Phase 4 entry braking: thrust retrograde while tracking the speed
        // profile. Retrograde thrust minimizes propellant and keeps aerodynamic
        // loads and TVC demand aligned with the thrust axis.
        if self.landing_phase == 4 {
            let g_along = g_eff * (-v_v / v_air_mag.max(1.0)).max(0.0);
            let a_cmd = (a_prof + g_along + 0.35 * (v_air_mag - v_t)).clamp(0.0, a_max);
            let f_cmd = a_cmd * mass;
            let lam = if f_cmd > 0.35 * p_atm * area {
                ((f_cmd + p_atm * area) / tv).clamp(0.0, 1.0)
            } else {
                0.0
            };
            return (retro, lam);
        }
        let q = 0.5 * atmos.rho.max(0.0) * v_air_mag * v_air_mag;
        // Terminal phase: near-upright descent on the same profile. Feedforward
        // is the profile deceleration `a_prof`, so thrust stays bounded near h = 0.
        let h_rem = h_agl - 1.0;
        let v_ref = -((2.0 * a_prof * h_rem.max(0.0) + v_td * v_td).sqrt());
        let ff_up = if h_rem > 0.3 {
            a_prof * (v_v / v_ref.min(-0.3)).clamp(0.0, 1.3)
        } else {
            0.0
        };
        let a_up = (g_eff + ff_up + 2.2 * (v_ref - v_v)).max(0.0);
        // Null horizontal velocity; total demand is scaled, not capped, so the
        // thrust axis keeps its direction when saturating.
        let mut a_vec = up.scale(a_up) + v_h_vec.scale(-0.85);
        // Final-metre tilt guard: stay near upright close to the pad.
        let theta_max = (1.2 * ((h_agl - 1.0) / 30.0)).clamp(0.0, 1.2);
        let a_up_h = a_vec.dot(up).max(0.0);
        let a_h_v = a_vec - up.scale(a_vec.dot(up));
        let cap = a_up_h * theta_max.tan();
        if a_h_v.norm() > cap {
            a_vec = up.scale(a_up_h) + a_h_v.scale(cap / a_h_v.norm().max(1e-9));
        }
        let f_hold = if q > 2_000.0 { 0.40 * q * p.ref_area.max(0.0) } else { 0.0 };
        let mut amag = a_vec.norm();
        let aero = 4.94 * q * p.ref_area.max(0.1);
        let tvc = p.gimbal_limit.max(0.0).sin() * mp.x_com.max(0.05) * tv;
        // Largest tilt off retrograde that full-thrust TVC holds with a 40% margin.
        let d_full = if aero > 1e-6 { (0.6 * tvc / aero).clamp(0.0, 1.4) } else { 1.4 };
        let clamp_dir = |v: Vec3| -> Vec3 {
            let n = v.norm();
            if n < 1e-9 {
                return retro;
            }
            let ang = (v.dot(retro) / n).clamp(-1.0, 1.0).acos();
            if ang <= d_full {
                return v.scale(1.0 / n);
            }
            let perp = v - retro.scale(v.dot(retro));
            let pn = perp.norm();
            if pn > 1e-9 {
                (retro.scale(d_full.cos()) + perp.scale(d_full.sin() / pn)).normalized()
            } else {
                retro
            }
        };
        let x_des = if amag * mass >= f_hold && amag > 1e-6 {
            let dir = clamp_dir(a_vec);
            let ang = (dir.dot(retro)).clamp(-1.0, 1.0).acos();
            // Hold the tilt against aero: burn enough that TVC equilibrium is above it.
            if d_full > 1e-3 && d_full < 1.4 {
                let f_req = 1.15 * tv * ang / d_full;
                amag = amag.max((f_req / mass).min(a_max));
            }
            dir
        } else {
            // Engine lit only for attitude hold while falling to the braking point.
            amag = (f_hold / mass).min(a_max);
            retro
        };
        let amag_c = amag.clamp(0.0, a_max);
        let f_cmd = amag_c * mass;
        // Below the pressure-loss floor a lit engine makes no net thrust, so cut it.
        let lam = if f_cmd > 0.35 * p_atm * area {
            ((f_cmd + p_atm * area) / tv).clamp(0.0, 1.0)
        } else {
            0.0
        };
        (x_des, lam)
    }
}
