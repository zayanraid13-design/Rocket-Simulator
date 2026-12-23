//! Batched Monte Carlo kernel: N trials in one call, flat metric output, no step-loop heap use.
//!
//! Physics is unchanged: each trial calls the same `batch::simulate_run` RK4 loop with
//! `dt = 1/120` and the same dispersion draw. Only the boundary overhead changes: one
//! pre-allocated `Vec<f64>` output holds the chosen summary metric per trial instead of
//! sixteen-column rows crossing the ABI per run.

use crate::batch::{disperse_params, run_seed, simulate_run, Rng};
use crate::SimParams;

pub const MC_BATCH_COLS: usize = 16;

fn metric_value(row: &[f64; crate::batch::MC_COLS], metric_id: usize) -> f64 {
    let v = row[metric_id.min(MC_BATCH_COLS - 1)];
    if v.is_finite() {
        v
    } else {
        0.0
    }
}

/// Run `n_runs` deterministic trials starting at global index `run_offset`.
///
/// Trial `run_offset + i` uses per-trial seed `run_seed(seed, run_offset + i)` and the
/// existing schema dispersion draw. Returned values are the selected metric column
/// (`0..=15`): run_index, flags, t_end, apoapsis, periapsis, max_q, max_mach, max_g,
/// max_heat, prop_remaining, target_miss, impact_v, ecc, inc, max_abs_alpha, reserved.
/// Non-finite entries map to `0.0`, matching the `mc_run` ABI.
pub fn run_mc_batch(
    params: &SimParams,
    n_runs: u32,
    seed: u64,
    run_offset: u32,
    metric_id: usize,
) -> Vec<f64> {
    let count = n_runs as usize;
    let mut out = Vec::with_capacity(count);
    let metric = metric_id.min(MC_BATCH_COLS - 1);
    for i in 0..count {
        let global = (run_offset as u64).wrapping_add(i as u64);
        let mut rng = Rng::new(run_seed(seed, global));
        let p = disperse_params(params, &mut rng);
        let row = simulate_run(&p, (global & 0xffff_ffff) as u32);
        out.push(metric_value(&row, metric));
    }
    out
}
