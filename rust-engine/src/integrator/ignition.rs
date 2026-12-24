//! Per-stage ignition budget, restart limits and non-finite fault accessor.

use super::*;

impl Sim {
    pub(super) fn max_ignitions(&self, st: usize) -> u32 {
        if st == 0 {
            1 + self.params.s1_restarts.clamp(0.0, 3.0).round() as u32
        } else {
            1
        }
    }

    pub(super) fn try_ignite(&mut self, st: usize) -> bool {
        if st > 2 || self.ignitions[st] >= self.max_ignitions(st) {
            return false;
        }
        self.ignitions[st] += 1;
        true
    }

    /// True after internal non-finite integration forced `CRASHED | TERMINAL`.
    pub fn internal_non_finite(&self) -> bool {
        self.non_finite_latched
    }
}
