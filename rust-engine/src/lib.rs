//! Rocket Simulator physics core and WASM ABI.
//! Shared types and interface lock. See `projects/Rocket-Simulator/physics-and-abi.md`.


// ---------------------------------------------------------------------------
// Constants (locked)
// ---------------------------------------------------------------------------

pub const G0: f64 = 9.80665;
pub const MU: f64 = 3.986004418e14;
pub const RE: f64 = 6378137.0;
pub const F_WGS84: f64 = 1.0 / 298.257223563;
pub const E2_WGS84: f64 = F_WGS84 * (2.0 - F_WGS84);
pub const J2: f64 = 1.08262668e-3;
pub const OMEGA_E: f64 = 7.2921150e-5;
pub const DT: f64 = 1.0 / 120.0;
pub const NA: f64 = -1e9;
pub const RING_CAPACITY: usize = 1024;
pub const EVENTS_CAPACITY: usize = 256;
pub const HEAT_K: f64 = 2.4628e-4;
pub const HEAT_ALERT_W_M2: f64 = 500000.0;
pub const KARMAN_M: f64 = 100000.0;
pub const T_MAX_S: f64 = 3600.0;

// Flag bits (TelemetryFrame.flags, slot 2)
pub const FLAG_ENGINE_ON: u32 = 1 << 0;
pub const FLAG_MECO_LATCHED: u32 = 1 << 1;
pub const FLAG_SEPARATED: u32 = 1 << 2;
pub const FLAG_LANDED: u32 = 1 << 3;
pub const FLAG_CRASHED: u32 = 1 << 4;
pub const FLAG_MAX_Q_PASSED: u32 = 1 << 5;
pub const FLAG_SUPERSONIC: u32 = 1 << 6;
pub const FLAG_HEATING_ALERT: u32 = 1 << 7;
pub const FLAG_TVC_SATURATED: u32 = 1 << 8;
pub const FLAG_GUIDANCE_ACTIVE: u32 = 1 << 9;
pub const FLAG_TERMINAL: u32 = 1 << 10;

// Event codes
pub const EV_LIFTOFF: u32 = 1;
pub const EV_MAX_Q: u32 = 2;
pub const EV_MACH_1: u32 = 3;
pub const EV_MECO: u32 = 4;
pub const EV_STAGE_SEP: u32 = 5;
pub const EV_SES: u32 = 6;
pub const EV_SECO: u32 = 7;
pub const EV_APOAPSIS: u32 = 8;
pub const EV_PERIAPSIS: u32 = 9;
pub const EV_KARMAN_UP: u32 = 10;
pub const EV_KARMAN_DOWN: u32 = 11;
pub const EV_TOUCHDOWN: u32 = 12;
pub const EV_CRASH: u32 = 13;
pub const EV_HEATING_ALERT: u32 = 14;
pub const EV_ENGINE_CUTOFF: u32 = 15;
pub const EV_LANDING_BURN: u32 = 16;

// ---------------------------------------------------------------------------
// Modules
// ---------------------------------------------------------------------------

pub mod aero;
pub mod batch;
pub mod environment;
pub mod frames;
pub mod integrator;
mod math;
pub mod mass;
pub mod mc_batch;
mod params;
pub mod propulsion;
pub mod schema;
mod state;
mod telemetry;
pub mod wasm_abi;

pub use integrator::Sim;
pub use math::{Quat, Vec3};
pub use params::SimParams;
pub use state::{Actuators, Event, SimState};
pub use telemetry::TelemetryFrame;
