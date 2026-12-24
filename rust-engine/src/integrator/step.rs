//! Substep driver, flags and pad hold.

use super::*;

impl Sim {
    // -----------------------------------------------------------------------
    // Substep driver
    // -----------------------------------------------------------------------

    pub(super) fn post_discrete(&mut self, alt_hint: Option<f64>) {
        if self.flags & FLAG_TERMINAL != 0 {
            return;
        }
        let st = self.state.clone();
        let alt = alt_hint.unwrap_or_else(|| altitude(st.t, st.r_i));
        let atm = environment::atmosphere(alt);
        let v_air = environment::air_velocity_at_height(st.t, st.r_i, st.v_i, &self.params, alt);
        self.mc_t = st.t;
        self.mc_r_i = st.r_i;
        self.mc_alt = alt;
        self.mc_atmos = atm;
        self.mc_v_air = v_air;
        self.mc_valid = true;
        let vmag = v_air.norm();
        let q = 0.5 * atm.rho * vmag * vmag;
        let mach = if atm.sound_speed > 0.0 {
            vmag / atm.sound_speed
        } else {
            0.0
        };
        if self.mode() == MODE_ORBIT {
            // Throttle bucket only for vehicles with enough thrust margin to hold
            // acceleration at 70 percent (Saturn V-class low T/W skips it).
            let mp_now = mass::mass_props(&self.params, self.stage_index, &self.state.m_prop, self.booster_only);
            let tv = if self.stage_index <= 2 { propulsion::stage_thrust_vac(&self.params, self.stage_index) } else { 0.0 };
            let tw = tv / (mp_now.mass_total.max(1e-6) * G0);
            if tw > 1.4 {
                if q > 32000.0 {
                    self.bucket_low = true;
                } else if q < 26000.0 {
                    self.bucket_low = false;
                }
            } else {
                self.bucket_low = false;
            }
        }
        if !self.max_q_latched
            && self.prev_q > q
            && self.prev_q > 1000.0
            && st.t > 3.0
            && self.liftoff_latched
        {
            self.max_q_latched = true;
            self.flags |= FLAG_MAX_Q_PASSED;
            self.push_event(EV_MAX_Q, self.stage_index as u32, self.prev_q, st.t, st.r_i);
        }
        self.prev_q = q;
        if mach >= 1.0 {
            self.flags |= FLAG_SUPERSONIC;
        }
        let heat = HEAT_K * atm.rho.max(0.0).sqrt() * vmag * vmag * vmag;
        if !self.heating_latched && alt < 100000.0 && heat >= HEAT_ALERT_W_M2 {
            self.heating_latched = true;
            self.flags |= FLAG_HEATING_ALERT;
            self.push_event(EV_HEATING_ALERT, self.stage_index as u32, heat, st.t, st.r_i);
        }
        self.state.m_prop[3] = 0.0;
        self.update_landing();
        for m in self.state.m_prop.iter_mut().take(3) {
            if *m < 0.0 {
                *m = 0.0;
            }
        }
    }

    pub(super) fn refresh_flags(&mut self) {
        let keep = FLAG_MECO_LATCHED
            | FLAG_SEPARATED
            | FLAG_LANDED
            | FLAG_CRASHED
            | FLAG_MAX_Q_PASSED
            | FLAG_SUPERSONIC
            | FLAG_HEATING_ALERT;
        self.flags &= keep;
        let engine_live = self.engine_on
            && !self.cutoff_latched
            && self.stage_index <= 2
            && self.state.m_prop[self.stage_index] > 0.0;
        if engine_live {
            self.flags |= FLAG_ENGINE_ON;
        }
        let mode = self.mode();
        if (1..=3).contains(&mode)
            && self.flags & (FLAG_LANDED | FLAG_CRASHED) == 0
            && self.state.t < T_MAX_S
        {
            self.flags |= FLAG_GUIDANCE_ACTIVE;
        }
        if self.flags & (FLAG_LANDED | FLAG_CRASHED) != 0 || self.state.t >= T_MAX_S {
            self.flags |= FLAG_TERMINAL;
        }
        if engine_live && mode != MODE_MANUAL {
            let lim = self.params.gimbal_limit.max(1e-9);
            if self.act.gimbal_pitch.abs() >= 0.98 * lim || self.act.gimbal_yaw.abs() >= 0.98 * lim {
                self.flags |= FLAG_TVC_SATURATED;
            }
        }
    }

    pub(super) fn step_pad_hold(&mut self) {
        let pad = frames::initial_state(&self.params);
        self.state.r_i = pad.r_i;
        self.state.v_i = pad.v_i;
        self.state.q = pad.q;
        self.state.omega_b = Vec3::zero();
        let engine_live = self.engine_on && !self.cutoff_latched;
        let target = if engine_live {
            self.act.throttle_cmd.clamp(0.0, 1.0)
        } else {
            0.0
        };
        let k = 1.0 - (-DT / 0.25).exp();
        self.act.throttle_actual =
            (self.act.throttle_actual + (target - self.act.throttle_actual) * k).clamp(0.0, 1.0);
        self.act.gimbal_pitch = 0.0;
        self.act.gimbal_yaw = 0.0;
        self.act.rcs_cmd = Vec3::zero();
        let stage = self.stage_index;
        let atm = environment::atmosphere(self.params.launch_alt);
        let (f_n, mdot) = if stage <= 2 && engine_live && self.state.m_prop[stage] > 0.0 {
            propulsion::thrust_and_mdot(&self.params, stage, self.act.throttle_actual, atm.pressure)
        } else {
            (0.0, 0.0)
        };
        let mut depleted = false;
        if stage <= 2 && mdot > 0.0 {
            let new_m = (self.state.m_prop[stage] - mdot * DT).max(0.0);
            self.state.m_prop[stage] = new_m;
            if new_m <= 0.0 {
                depleted = true;
            }
        }
        self.state.t += DT;
        let mp = mass::mass_props(&self.params, self.stage_index, &self.state.m_prop, self.booster_only);
        let g = environment::gravity(self.state.r_i).norm();
        if depleted {
            let t = self.state.t;
            let r = self.state.r_i;
            self.finish_meco(t, r);
        }
        if engine_live && f_n > mp.mass_total * g && !self.liftoff_latched {
            self.liftoff_latched = true;
            let t = self.state.t;
            let r = self.state.r_i;
            self.push_event(EV_LIFTOFF, self.stage_index as u32, 0.0, t, r);
        }
    }

    /// Advance one fixed step DT = 1/120 s. No heap allocation.
    pub fn step_substep(&mut self) {
        if self.is_terminal() {
            return;
        }
        if self.state.t >= T_MAX_S {
            self.flags |= FLAG_TERMINAL;
            self.engine_on = false;
            self.act.throttle_cmd = 0.0;
            return;
        }
        if self.mc_observe {
            self.mc_capture.set(true);
        }
        if self.mode() != MODE_LANDING && !self.booster_only && !self.liftoff_latched {
            self.step_pad_hold();
            self.refresh_flags();
            self.last_good_state = self.state.clone();
            return;
        }
        let mut remaining = DT;
        let mut iter = 0;
        let mut alt_hint: Option<f64> = None;
        while remaining > 1e-12 && iter < 8 {
            iter += 1;
            let x0 = self.pack();
            let x1 = self.rk4(&x0, remaining);
            let (ev_found, alt1) = self.find_event(&x0, &x1, remaining);
            match ev_found {
                Some((ev, t_ev)) => {
                    let te = t_ev.clamp(0.0, remaining);
                    let xev = if te <= 1e-15 { x0 } else { self.rk4(&x0, te) };
                    if !self.unpack(&xev) {
                        self.handle_non_finite();
                        return;
                    }
                    self.apply_event(ev);
                    alt_hint = None;
                    remaining -= te;
                    if self.is_terminal() {
                        break;
                    }
                    if te <= 1e-15 && iter >= 8 {
                        self.unpack(&x1);
                        alt_hint = Some(alt1);
                        break;
                    }
                }
                None => {
                    if !self.unpack(&x1) {
                        self.handle_non_finite();
                        return;
                    }
                    alt_hint = Some(alt1);
                    remaining = 0.0;
                }
            }
        }
        if remaining > 1e-12 && !self.is_terminal() {
            let x0 = self.pack();
            let x1 = self.rk4(&x0, remaining);
            if !self.unpack(&x1) {
                self.handle_non_finite();
                return;
            }
            alt_hint = None;
        }
        if self.is_terminal() {
            self.refresh_flags();
            return;
        }
        self.post_discrete(alt_hint);
        self.refresh_flags();
        if self.flags & (FLAG_LANDED | FLAG_CRASHED | FLAG_TERMINAL) == 0 {
            self.last_good_state = self.state.clone();
        }
    }

    pub(super) fn handle_non_finite(&mut self) {
        self.state = self.last_good_state.clone();
        self.non_finite_latched = true;
        self.flags |= FLAG_CRASHED | FLAG_TERMINAL;
        self.engine_on = false;
        self.cutoff_latched = true;
        self.act.throttle_cmd = 0.0;
        self.act.throttle_actual = 0.0;
        self.state.omega_b = Vec3::zero();
    }
}
