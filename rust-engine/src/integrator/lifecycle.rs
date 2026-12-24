//! Sim construction, reset, event queue and state pack/unpack.

use super::*;
use std::cell::Cell;

impl Sim {
    pub(super) fn mode(&self) -> u32 {
        let r = self.params.guidance_mode;
        if !r.is_finite() {
            return 0;
        }
        let i = r.round();
        if (0.0..=3.0).contains(&i) {
            i as u32
        } else {
            0
        }
    }

    pub(super) fn meco_threshold(&self) -> f64 {
        if self.mode() == MODE_ORBIT
            && self.stage_index == 0
            && self.params.s1_restarts > 0.5
        {
            0.06 * self.params.s1_prop_mass.max(0.0)
        } else {
            0.0
        }
    }

    /// Pad state at t = 0 for `params`. Guidance mode from `params.guidance_mode`.
    pub fn new(params: SimParams) -> Sim {
        let state = frames::initial_state(&params);
        let stage_index = mass::next_active_stage(&params, 0);
        let mode = {
            let r = params.guidance_mode;
            if r.is_finite() && (0.0..=3.0).contains(&r.round()) {
                r.round() as u32
            } else {
                0
            }
        };
        let auto = (mode == MODE_GRAVITY_TURN || mode == MODE_ORBIT)
            && stage_index < 3
            && propulsion::stage_prop(&params, stage_index) > 0.0
            && propulsion::stage_thrust_vac(&params, stage_index) > 0.0;
        let mut ignitions = [0_u32; 3];
        if auto {
            ignitions[stage_index] = 1;
        }
        let act = Actuators {
            throttle_cmd: if auto { 1.0 } else { 0.0 },
            ..Actuators::default()
        };
        let last_good_state = state.clone();
        let (east_l, north_l, up_l) = frames::enu_basis_ecef(params.launch_lat, params.launch_lon);
        let az_l = params.launch_azimuth.to_radians();
        let launch_h_e = north_l.scale(az_l.cos()) + east_l.scale(az_l.sin());
        Sim {
            params,
            state,
            act,
            flags: 0,
            stage_index,
            engine_on: auto,
            ignitions,
            non_finite_latched: false,
            cutoff_latched: false,
            booster_only: false,
            landing_burn_override: -1,
            pending_events: [Event::default(); 32],
            pending_len: 0,
            guidance_t0: 0.0,
            bucket_low: false,
            sep_pending: false,
            sep_t: 0.0,
            waiting_ignite: false,
            ses_t: 0.0,
            seco_done: false,
            liftoff_latched: false,
            max_q_latched: false,
            mach1_latched: false,
            heating_latched: false,
            karman_up_latched: false,
            karman_down_latched: false,
            apo_latched: false,
            peri_latched: false,
            landing_phase: 0,
            landing_phase_t: 0.0,
            landing_burn_emitted: false,
            land_dir_e: Vec3::new(1.0, 0.0, 0.0),
            land_overshoot: 0.0,
            land_pred_timer: 0,
            entry_burned: false,
            prev_q: 0.0,
            launch_up_e: up_l,
            launch_h_e,
            mc_t: 0.0,
            mc_r_i: Vec3::zero(),
            mc_alt: 0.0,
            mc_atmos: Atmos::default(),
            mc_v_air: Vec3::zero(),
            mc_valid: false,
            mc_observe: false,
            mc_capture: Cell::new(false),
            mc_max: Cell::new([0.0; 5]),
            last_good_state,
        }
    }

    /// R10 cold start: 18 f64 `[t, r_I(3), v_I(3), q(4), omega_B(3), m_prop(4)]`.
    /// Booster-only stack (stage 1 only), stage_index 0, clears events/maxima.
    pub fn from_state(params: SimParams, y: &[f64; 18]) -> Result<Sim, i32> {
        if !y.iter().all(|v| v.is_finite()) {
            return Err(-8);
        }
        let q_raw = Quat::new(y[7], y[8], y[9], y[10]);
        let qn = q_raw.norm();
        if !qn.is_finite() || qn < 1e-9 {
            return Err(-8);
        }
        let prop_max = params.s1_prop_mass;
        if !prop_max.is_finite() || prop_max < 0.0 || y[14] < 0.0 || y[14] > prop_max {
            return Err(-3);
        }
        let state = SimState {
            t: y[0],
            r_i: Vec3::new(y[1], y[2], y[3]),
            v_i: Vec3::new(y[4], y[5], y[6]),
            q: q_raw.normalized(),
            omega_b: Vec3::new(y[11], y[12], y[13]),
            m_prop: [y[14], 0.0, 0.0, 0.0],
        };
        let mode = {
            let r = params.guidance_mode;
            if r.is_finite() && (0.0..=3.0).contains(&r.round()) {
                r.round() as u32
            } else {
                MODE_LANDING
            }
        };
        let t0 = state.t;
        let last_good_state = state.clone();
        let (east_l, north_l, up_l) = frames::enu_basis_ecef(params.launch_lat, params.launch_lon);
        let az_l = params.launch_azimuth.to_radians();
        let launch_h_e = north_l.scale(az_l.cos()) + east_l.scale(az_l.sin());
        Ok(Sim {
            params,
            state,
            act: Actuators {
                throttle_actual: 0.0,
                throttle_cmd: 0.0,
                ..Actuators::default()
            },
            flags: 0,
            stage_index: 0,
            engine_on: false,
            ignitions: [0_u32; 3],
            non_finite_latched: false,
            cutoff_latched: false,
            booster_only: true,
            landing_burn_override: -1,
            pending_events: [Event::default(); 32],
            pending_len: 0,
            guidance_t0: t0,
            bucket_low: false,
            sep_pending: false,
            sep_t: 0.0,
            waiting_ignite: false,
            ses_t: 0.0,
            seco_done: false,
            liftoff_latched: true,
            max_q_latched: false,
            mach1_latched: false,
            heating_latched: false,
            karman_up_latched: false,
            karman_down_latched: false,
            apo_latched: false,
            peri_latched: false,
            landing_phase: if mode == MODE_LANDING { 0 } else { 2 },
            landing_phase_t: 0.0,
            landing_burn_emitted: false,
            land_dir_e: Vec3::new(1.0, 0.0, 0.0),
            land_overshoot: 0.0,
            land_pred_timer: 0,
            entry_burned: false,
            prev_q: 0.0,
            launch_up_e: up_l,
            launch_h_e,
            mc_t: 0.0,
            mc_r_i: Vec3::zero(),
            mc_alt: 0.0,
            mc_atmos: Atmos::default(),
            mc_v_air: Vec3::zero(),
            mc_valid: false,
            mc_observe: false,
            mc_capture: Cell::new(false),
            mc_max: Cell::new([0.0; 5]),
            last_good_state,
        })
    }

    pub fn reset(&mut self) {
        *self = Sim::new(self.params);
    }

    pub fn is_terminal(&self) -> bool {
        self.flags & FLAG_TERMINAL != 0
    }

    pub fn pending_events(&self) -> &[Event] {
        &self.pending_events[..self.pending_len]
    }

    pub fn clear_events(&mut self) {
        self.pending_len = 0;
    }

    pub(super) fn push_event(&mut self, code: u32, stage: u32, value: f64, t: f64, r_i: Vec3) {
        if self.pending_len < self.pending_events.len() {
            self.pending_events[self.pending_len] = Event {
                t: finite_or(t, 0.0),
                code,
                stage,
                value: finite_or(value, 0.0),
                r_i,
            };
            self.pending_len += 1;
        }
    }

    pub(super) fn pack(&self) -> [f64; NV] {
        let s = &self.state;
        let mut x = [0.0f64; NV];
        x[0] = s.t;
        x[1] = s.r_i.x;
        x[2] = s.r_i.y;
        x[3] = s.r_i.z;
        x[4] = s.v_i.x;
        x[5] = s.v_i.y;
        x[6] = s.v_i.z;
        x[7] = s.q.w;
        x[8] = s.q.x;
        x[9] = s.q.y;
        x[10] = s.q.z;
        x[11] = s.omega_b.x;
        x[12] = s.omega_b.y;
        x[13] = s.omega_b.z;
        x[14] = s.m_prop[0];
        x[15] = s.m_prop[1];
        x[16] = s.m_prop[2];
        x[17] = self.act.throttle_actual;
        x[18] = self.act.gimbal_pitch;
        x[19] = self.act.gimbal_yaw;
        x[20] = self.act.rcs_cmd.x;
        x[21] = self.act.rcs_cmd.y;
        x[22] = self.act.rcs_cmd.z;
        x
    }

    /// Returns false if the state became non-finite or q norm collapsed.
    pub(super) fn unpack(&mut self, x: &[f64; NV]) -> bool {
        if !x.iter().all(|v| v.is_finite()) {
            return false;
        }
        let q = Quat::new(x[7], x[8], x[9], x[10]);
        let qn = q.norm();
        if qn <= 1e-9 || qn.is_nan() {
            return false;
        }
        let lim = self.params.gimbal_limit.max(0.0);
        self.state.t = x[0];
        self.state.r_i = Vec3::new(x[1], x[2], x[3]);
        self.state.v_i = Vec3::new(x[4], x[5], x[6]);
        self.state.q = q.normalized();
        self.state.omega_b = Vec3::new(x[11], x[12], x[13]);
        self.state.m_prop = [x[14].max(0.0), x[15].max(0.0), x[16].max(0.0), 0.0];
        self.act.throttle_actual = x[17].clamp(0.0, 1.0);
        self.act.gimbal_pitch = x[18].clamp(-lim, lim);
        self.act.gimbal_yaw = x[19].clamp(-lim, lim);
        self.act.rcs_cmd = Vec3::new(x[20], x[21], x[22]);
        true
    }
}
