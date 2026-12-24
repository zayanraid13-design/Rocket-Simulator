//! Event residuals, root finding and event application.

use super::*;

impl Sim {
    // -----------------------------------------------------------------------
    // Events
    // -----------------------------------------------------------------------

    pub(super) fn residual(&self, ev: Ev, x: &[f64; NV]) -> f64 {
        let s = XState::read(x);
        match ev {
            Ev::Ground => altitude(s.t, s.r) - (self.params.launch_alt - 0.5),
            Ev::KarmanUp | Ev::KarmanDown => altitude(s.t, s.r) - KARMAN_M,
            Ev::Meco => {
                if self.stage_index <= 2 {
                    s.mp[self.stage_index] - self.meco_threshold()
                } else {
                    1.0
                }
            }
            Ev::Seco => {
                let oe = environment::orbit_elements(s.r, s.v);
                oe.periapsis_alt - (self.params.target_orbit_alt - 1000.0)
            }
            Ev::StageSep => self.sep_t - s.t,
            Ev::Ses => self.ses_t - s.t,
            Ev::Mach1 => {
                let alt = altitude(s.t, s.r);
                let atm = environment::atmosphere(alt);
                let v_air = environment::air_velocity_at_height(s.t, s.r, s.v, &self.params, alt);
                let a = atm.sound_speed.max(1e-6);
                v_air.norm() / a - 1.0
            }
            Ev::Apo | Ev::Peri => s.r.dot(s.v),
        }
    }

    pub(super) fn refine(&self, x0: &[f64; NV], dt: f64, ev: Ev) -> f64 {
        let f0 = self.residual(ev, x0);
        let x1 = self.rk4(x0, dt);
        let f1 = self.residual(ev, &x1);
        if !f0.is_finite() || !f1.is_finite() {
            return dt;
        }
        if (f0 <= 0.0) == (f1 <= 0.0) {
            let denom = f1 - f0;
            if denom.abs() > 1e-15 {
                return (-f0 * dt / denom).clamp(0.0, dt);
            }
            return dt;
        }
        let mut lo = 0.0f64;
        let mut hi = dt;
        for _ in 0..40 {
            let mid = 0.5 * (lo + hi);
            let xm = self.rk4(x0, mid);
            let fm = self.residual(ev, &xm);
            if (fm <= 0.0) == (f0 <= 0.0) {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        0.5 * (lo + hi)
    }

    pub(super) fn find_event(&self, x0: &[f64; NV], x1: &[f64; NV], dt: f64) -> (Option<(Ev, f64)>, f64) {
        let s0 = XState::read(x0);
        let s1 = XState::read(x1);
        let cache_ok = self.mc_valid && self.mc_t == s0.t && self.mc_r_i.x == s0.r.x
            && self.mc_r_i.y == s0.r.y && self.mc_r_i.z == s0.r.z;
        let alt0 = if cache_ok { self.mc_alt } else { altitude(s0.t, s0.r) };
        let alt1 = altitude(s1.t, s1.r);
        let mut best: Option<(Ev, f64)> = None;
        let mut consider = |k: Ev, t_ev: f64| {
            let te = if t_ev.is_finite() { t_ev.clamp(0.0, dt) } else { dt };
            if best.is_none_or(|(_, bt)| te < bt) {
                best = Some((k, te));
            }
        };
        let lim = self.params.launch_alt - 0.5;
        if alt1 <= lim && alt0 > lim && self.flags & FLAG_TERMINAL == 0 {
            consider(Ev::Ground, self.refine(x0, dt, Ev::Ground));
        }
        if self.sep_pending && s1.t >= self.sep_t && s0.t < self.sep_t {
            consider(Ev::StageSep, self.sep_t - s0.t);
        }
        if self.waiting_ignite && s1.t >= self.ses_t && s0.t < self.ses_t {
            consider(Ev::Ses, self.ses_t - s0.t);
        }
        if self.engine_on && !self.cutoff_latched && self.stage_index <= 2 {
            let st = self.stage_index;
            let th = self.meco_threshold();
            if s0.mp[st] <= th {
                consider(Ev::Meco, 0.0);
            } else if s1.mp[st] <= th {
                consider(Ev::Meco, self.refine(x0, dt, Ev::Meco));
            }
        }
        if self.engine_on && self.mode() == MODE_ORBIT && self.stage_index <= 2 && !self.seco_done {
            let thr = self.params.target_orbit_alt - 1000.0;
            let rv1 = s1.r.dot(s1.v) / s1.r.norm().max(1e-6);
            if environment::periapsis_alt(s1.r, s1.v) >= thr && rv1 >= -25.0 {
                consider(Ev::Seco, dt);
            }
        }
        if !self.karman_up_latched && alt0 < KARMAN_M && alt1 >= KARMAN_M {
            consider(Ev::KarmanUp, self.refine(x0, dt, Ev::KarmanUp));
        }
        if self.karman_up_latched && !self.karman_down_latched && alt0 > KARMAN_M && alt1 <= KARMAN_M {
            consider(Ev::KarmanDown, self.refine(x0, dt, Ev::KarmanDown));
        }
        if !self.mach1_latched {
            let s0m = self.residual(Ev::Mach1, x0);
            let s1m = self.residual(Ev::Mach1, x1);
            if s0m < 0.0 && s1m >= 0.0 {
                consider(Ev::Mach1, self.refine(x0, dt, Ev::Mach1));
            }
        }
        if alt0 > KARMAN_M && alt1 > KARMAN_M {
            let rv0 = s0.r.dot(s0.v);
            let rv1 = s1.r.dot(s1.v);
            if rv0 > 1e-6 && rv1 <= 0.0 && !self.apo_latched {
                consider(Ev::Apo, self.refine(x0, dt, Ev::Apo));
            }
            if rv0 < -1e-6 && rv1 >= 0.0 && !self.peri_latched {
                consider(Ev::Peri, self.refine(x0, dt, Ev::Peri));
            }
        }
        (best, alt1)
    }

    pub(super) fn finish_meco(&mut self, t: f64, r_i: Vec3) {
        let st = self.stage_index;
        if st <= 2 {
            let th = self.meco_threshold();
            if th <= 0.0 {
                self.state.m_prop[st] = 0.0;
            } else if self.state.m_prop[st] < th {
                self.state.m_prop[st] = th;
            }
        }
        self.push_event(EV_MECO, st as u32, st as f64, t, r_i);
        self.flags |= FLAG_MECO_LATCHED;
        self.engine_on = false;
        self.cutoff_latched = true;
        self.act.throttle_cmd = 0.0;
        if !self.booster_only && (self.mode() == MODE_ORBIT || self.mode() == MODE_GRAVITY_TURN) {
            let next = mass::next_active_stage(&self.params, st + 1);
            if next < 3 {
                self.sep_pending = true;
                self.sep_t = t + 1.0;
            }
        }
    }

    pub(super) fn do_separation(&mut self, t: f64) {
        let st = self.stage_index;
        if st > 2 {
            return;
        }
        let next = mass::next_active_stage(&self.params, st + 1);
        if next >= 3 {
            self.sep_pending = false;
            return;
        }
        let old_mp = mass::mass_props(&self.params, st, &self.state.m_prop, self.booster_only);
        self.state.m_prop[st] = 0.0;
        self.stage_index = next;
        let new_mp = mass::mass_props(&self.params, next, &self.state.m_prop, self.booster_only);
        let delta = new_mp.x_com - old_mp.x_com;
        let shift = self.state.q.rotate(Vec3::new(delta, 0.0, 0.0));
        self.state.r_i = self.state.r_i + shift;
        self.flags |= FLAG_SEPARATED;
        self.sep_pending = false;
        self.push_event(EV_STAGE_SEP, st as u32, st as f64, t, self.state.r_i);
        self.engine_on = false;
        self.cutoff_latched = true;
        self.act.throttle_cmd = 0.0;
        self.waiting_ignite = true;
        self.ses_t = t + propulsion::stage_ignition_delay(&self.params, next).max(0.0);
    }

    pub(super) fn do_ses(&mut self, t: f64, r_i: Vec3) {
        let st = self.stage_index;
        if st > 2 {
            self.waiting_ignite = false;
            return;
        }
        let alt = altitude(t, r_i);
        let atm = environment::atmosphere(alt);
        let tv = propulsion::stage_thrust_vac(&self.params, st);
        let (f, _) = propulsion::thrust_and_mdot(&self.params, st, 1.0, atm.pressure);
        if self.state.m_prop[st] > 0.0 && tv > 0.0 && f > 0.0 && self.try_ignite(st) {
            self.engine_on = true;
            self.cutoff_latched = false;
            self.act.throttle_cmd = 1.0;
            self.waiting_ignite = false;
            self.push_event(EV_SES, st as u32, st as f64, t, r_i);
        } else {
            self.ses_t = t + 1.0;
        }
    }

    pub(super) fn apply_event(&mut self, ev: Ev) {
        let t = self.state.t;
        let r = self.state.r_i;
        match ev {
            Ev::Ground => {
                let p = self.params;
                let (vv, vh, miss, tilt) = frames::landing_metrics(
                    t,
                    self.state.r_i,
                    self.state.v_i,
                    self.state.q,
                    &p,
                );
                let soft = vh <= 5.0 && vv >= -6.0 && tilt <= 15f64.to_radians() && miss <= 200.0;
                if soft {
                    self.flags |= FLAG_LANDED;
                    self.push_event(EV_TOUCHDOWN, self.stage_index as u32, vv, t, r);
                } else {
                    self.flags |= FLAG_CRASHED;
                    self.push_event(EV_CRASH, self.stage_index as u32, self.state.v_i.norm(), t, r);
                }
                self.flags |= FLAG_TERMINAL;
                self.engine_on = false;
                self.cutoff_latched = true;
                self.act.throttle_cmd = 0.0;
                self.act.throttle_actual = 0.0;
                self.state.v_i = Vec3::zero();
                self.state.omega_b = Vec3::zero();
            }
            Ev::KarmanUp => {
                self.karman_up_latched = true;
                self.push_event(EV_KARMAN_UP, self.stage_index as u32, KARMAN_M, t, r);
            }
            Ev::KarmanDown => {
                self.karman_down_latched = true;
                self.push_event(EV_KARMAN_DOWN, self.stage_index as u32, KARMAN_M, t, r);
            }
            Ev::Meco => {
                self.finish_meco(t, r);
            }
            Ev::Seco => {
                self.push_event(EV_SECO, self.stage_index as u32, self.stage_index as f64, t, r);
                self.engine_on = false;
                self.cutoff_latched = true;
                self.seco_done = true;
                self.act.throttle_cmd = 0.0;
            }
            Ev::StageSep => {
                self.do_separation(t);
            }
            Ev::Ses => {
                self.do_ses(t, r);
            }
            Ev::Mach1 => {
                self.mach1_latched = true;
                self.push_event(EV_MACH_1, self.stage_index as u32, 0.0, t, r);
            }
            Ev::Apo => {
                self.apo_latched = true;
                self.peri_latched = false;
                let alt = altitude(t, r);
                self.push_event(EV_APOAPSIS, self.stage_index as u32, alt, t, r);
            }
            Ev::Peri => {
                self.peri_latched = true;
                self.apo_latched = false;
                let alt = altitude(t, r);
                self.push_event(EV_PERIAPSIS, self.stage_index as u32, alt, t, r);
            }
        }
    }
}
