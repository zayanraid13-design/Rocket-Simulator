//! RK4 integrator, events, guidance modes, Sim lifecycle.

use std::cell::Cell;
use std::f64::consts::PI;

use crate::aero;
use crate::environment::{self, Atmos, OrbitElements};
use crate::frames;
use crate::mass::{self, MassProps};
use crate::propulsion;
use crate::{
    Actuators, Event, Quat, SimParams, SimState, TelemetryFrame, Vec3, DT, EV_APOAPSIS, EV_CRASH,
    EV_ENGINE_CUTOFF, EV_HEATING_ALERT, EV_KARMAN_DOWN, EV_KARMAN_UP, EV_LANDING_BURN, EV_LIFTOFF,
    EV_MACH_1, EV_MAX_Q, EV_MECO, EV_PERIAPSIS, EV_SECO, EV_SES, EV_STAGE_SEP, EV_TOUCHDOWN,
    FLAG_CRASHED, FLAG_ENGINE_ON, FLAG_GUIDANCE_ACTIVE, FLAG_HEATING_ALERT, FLAG_LANDED,
    FLAG_MAX_Q_PASSED, FLAG_MECO_LATCHED, FLAG_SEPARATED, FLAG_SUPERSONIC, FLAG_TERMINAL,
    FLAG_TVC_SATURATED, G0, HEAT_ALERT_W_M2, HEAT_K, KARMAN_M, MU, NA, OMEGA_E, RE, T_MAX_S,
};
#[allow(unused_imports)]
use crate::{E2_WGS84, F_WGS84};

mod attitude;
mod command;
mod dynamics;
mod events;
mod guidance;
mod guidance_landing;
mod guidance_orbit;
mod helpers;
mod ignition;
mod landing;
mod lifecycle;
mod step;
mod telemetry;
mod types;

use helpers::*;
use types::*;

const NV: usize = 23;
const MODE_MANUAL: u32 = 0;
const MODE_GRAVITY_TURN: u32 = 1;
const MODE_ORBIT: u32 = 2;
const MODE_LANDING: u32 = 3;

pub struct Sim {
    pub params: SimParams,
    pub state: SimState,
    pub act: Actuators,
    pub flags: u32,
    /// Active stack stage index 0..=2, or 4 when no active stage remains.
    pub stage_index: usize,
    pub engine_on: bool,
    pub cutoff_latched: bool,
    /// Per-stage ignition counters for the restart budget (R-04).
    pub(crate) ignitions: [u32; 3],
    /// True after internal non-finite integration latches a crash (R-03).
    pub(crate) non_finite_latched: bool,
    /// True after `from_state` (booster-only stack). Recommendation R10.
    pub booster_only: bool,
    /// R7 cmd 8 override: -1 = automatic, 0 = off, 1 = force burn.
    pub landing_burn_override: i8,
    pub pending_events: [Event; 32],
    pub pending_len: usize,
    pub(crate) guidance_t0: f64,
    pub(crate) bucket_low: bool,
    pub(crate) sep_pending: bool,
    pub(crate) sep_t: f64,
    pub(crate) waiting_ignite: bool,
    pub(crate) ses_t: f64,
    pub(crate) seco_done: bool,
    pub(crate) liftoff_latched: bool,
    pub(crate) max_q_latched: bool,
    pub(crate) mach1_latched: bool,
    pub(crate) heating_latched: bool,
    pub(crate) karman_up_latched: bool,
    pub(crate) karman_down_latched: bool,
    pub(crate) apo_latched: bool,
    pub(crate) peri_latched: bool,
    pub(crate) landing_phase: u8,
    pub(crate) landing_phase_t: f64,
    pub(crate) landing_burn_emitted: bool,
    pub(crate) land_dir_e: Vec3,
    pub(crate) land_overshoot: f64,
    pub(crate) land_pred_timer: u32,
    pub(crate) entry_burned: bool,
    pub(crate) prev_q: f64,
    pub(crate) launch_up_e: Vec3,
    pub(crate) launch_h_e: Vec3,
    pub(crate) mc_t: f64,
    pub(crate) mc_r_i: Vec3,
    pub(crate) mc_alt: f64,
    pub(crate) mc_atmos: Atmos,
    pub(crate) mc_v_air: Vec3,
    pub(crate) mc_valid: bool,
    pub(crate) mc_observe: bool,
    pub(crate) mc_capture: Cell<bool>,
    pub(crate) mc_max: Cell<[f64; 5]>,
    pub(crate) last_good_state: SimState,
}
