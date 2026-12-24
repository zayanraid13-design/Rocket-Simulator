//! Command table.

use super::*;

impl Sim {
    /// Command table: 1 throttle [0,1], 2 separate, 3 ignite, 4 cutoff,
    /// 5 gimbal pitch rad, 6 gimbal yaw rad, 7 guidance mode 0..3, 8 landing burn 0/1.
    pub fn command(&mut self, cmd: u32, value: f64) -> i32 {
        if !value.is_finite() && cmd != 2 && cmd != 3 && cmd != 4 {
            return -8;
        }
        match cmd {
            1 => {
                if !value.is_finite() || !(0.0..=1.0).contains(&value) {
                    return -3;
                }
                self.act.throttle_cmd = value;
                0
            }
            2 => {
                let st = self.stage_index;
                if st <= 2 && mass::next_active_stage(&self.params, st + 1) < 3 {
                    let t = self.state.t;
                    self.do_separation(t);
                    0
                } else {
                    -3
                }
            }
            3 => {
                let st = self.stage_index;
                if st > 2 || self.engine_on {
                    return if st > 2 { -3 } else { 0 };
                }
                let alt = altitude(self.state.t, self.state.r_i);
                let atm = environment::atmosphere(alt);
                let tv = propulsion::stage_thrust_vac(&self.params, st);
                let thr_check = if self.act.throttle_cmd > 0.0 {
                    self.act.throttle_cmd
                } else {
                    1.0
                };
                let (f, _) = propulsion::thrust_and_mdot(&self.params, st, thr_check, atm.pressure);
                if self.state.m_prop[st] <= 0.0 || tv <= 0.0 || f <= 0.0 || f.is_nan() {
                    return -3;
                }
                if !self.try_ignite(st) {
                    return -3;
                }
                self.engine_on = true;
                self.cutoff_latched = false;
                if self.act.throttle_cmd <= 0.0 {
                    self.act.throttle_cmd = 1.0;
                }
                0
            }
            4 => {
                self.engine_on = false;
                self.cutoff_latched = true;
                self.act.throttle_cmd = 0.0;
                let t = self.state.t;
                let r = self.state.r_i;
                let st = self.stage_index as u32;
                self.push_event(EV_ENGINE_CUTOFF, st, 0.0, t, r);
                0
            }
            5 | 6 => {
                if !value.is_finite() || value.abs() > 1.0 {
                    return -3;
                }
                if cmd == 5 {
                    self.act.gimbal_pitch_cmd = value;
                } else {
                    self.act.gimbal_yaw_cmd = value;
                }
                0
            }
            7 => {
                if !value.is_finite() {
                    return -3;
                }
                let r = value.round();
                if (value - r).abs() > 1e-9 || !(0.0..=3.0).contains(&r) {
                    return -3;
                }
                self.params.guidance_mode = r;
                self.guidance_t0 = self.state.t;
                self.bucket_low = false;
                if r == MODE_LANDING as f64 {
                    self.landing_phase = 0;
                    self.landing_phase_t = 0.0;
                }
                let st = self.stage_index;
                let auto = (r == MODE_GRAVITY_TURN as f64 || r == MODE_ORBIT as f64)
                    && !self.engine_on
                    && !self.cutoff_latched
                    && st <= 2
                    && self.state.m_prop[st] > 0.0;
                if auto && self.try_ignite(st) {
                    self.engine_on = true;
                    self.act.throttle_cmd = 1.0;
                }
                0
            }
            8 => {
                if !value.is_finite() {
                    return -3;
                }
                let r = value.round();
                if (value - r).abs() > 1e-9 || (r != 0.0 && r != 1.0) {
                    return -3;
                }
                self.landing_burn_override = r as i8;
                0
            }
            _ => -7,
        }
    }
}
