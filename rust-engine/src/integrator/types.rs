//! Shared internal state and event types for the integrator.

use super::*;

#[derive(Clone, Copy)]
pub(super) struct XState {
    pub(super) t: f64,
    pub(super) r: Vec3,
    pub(super) v: Vec3,
    pub(super) q: Quat,
    pub(super) w: Vec3,
    pub(super) mp: [f64; 4],
    pub(super) thr: f64,
    pub(super) gp: f64,
    pub(super) gy: f64,
    pub(super) rcs: Vec3,
}

impl XState {
    pub(super) fn read(x: &[f64; NV]) -> Self {
        Self {
            t: x[0],
            r: Vec3::new(x[1], x[2], x[3]),
            v: Vec3::new(x[4], x[5], x[6]),
            q: Quat::new(x[7], x[8], x[9], x[10]),
            w: Vec3::new(x[11], x[12], x[13]),
            mp: [x[14], x[15], x[16], 0.0],
            thr: x[17],
            gp: x[18],
            gy: x[19],
            rcs: Vec3::new(x[20], x[21], x[22]),
        }
    }
}

#[derive(Clone, Copy)]
pub(super) struct Guidance {
    pub(super) throttle_cmd: f64,
    pub(super) x_des: Vec3,
    pub(super) manual: bool,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum Ev {
    Ground,
    KarmanUp,
    KarmanDown,
    Meco,
    Seco,
    StageSep,
    Ses,
    Mach1,
    Apo,
    Peri,
}
