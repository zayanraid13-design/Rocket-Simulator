//! Simulation state, actuator and event records.

use super::{Quat, Vec3};

// State and events
// ---------------------------------------------------------------------------

/// 17-f64 state: `[r_I, v_I, q_(I<-B), omega_B, m_prop_1..4]`.
#[derive(Clone, Debug, PartialEq)]
pub struct SimState {
    pub t: f64,
    pub r_i: Vec3,
    pub v_i: Vec3,
    pub q: Quat,
    pub omega_b: Vec3,
    /// Propellant mass of stages 1..3. Index 3 is reserved and always 0.
    pub m_prop: [f64; 4],
}

/// Actuator servo states (not part of the ABI state vector).
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Actuators {
    pub throttle_actual: f64,
    pub throttle_cmd: f64,
    pub gimbal_pitch: f64,
    pub gimbal_yaw: f64,
    pub gimbal_pitch_cmd: f64,
    pub gimbal_yaw_cmd: f64,
    pub rcs_cmd: Vec3,
}

/// Telemetry / ring event record.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Event {
    pub t: f64,
    pub code: u32,
    pub stage: u32,
    pub value: f64,
    pub r_i: Vec3,
}

impl Default for Event {
    fn default() -> Self {
        Self { t: 0.0, code: 0, stage: 0, value: 0.0, r_i: Vec3::zero() }
    }
}

// ---------------------------------------------------------------------------
