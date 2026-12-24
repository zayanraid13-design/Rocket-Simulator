//! Step, command, Monte Carlo and allocator exports.

use std::alloc::{alloc, dealloc, Layout};

use super::*;
use crate::batch;

#[wasm_bindgen]
pub fn sim_step(handle: u32, substeps: u32) -> i32 {
    clear_error();
    let Some(i) = handle_index(handle) else {
        set_error_code(-5);
        return -5;
    };
    let rc = SLOTS.with(|c| {
        let mut slots = c.borrow_mut();
        let Some(slot) = slots.get_mut(i) else {
            return -5;
        };
        let mut head = slot.head;
        let mut ev_head = slot.events_head;
        let Some(sim) = slot.sim.as_mut() else {
            return -5;
        };
        if sim.is_terminal() {
            return 0;
        }
        let mut done: i32 = 0;
        let mut bad = false;
        for _ in 0..substeps {
            sim.step_substep();
            for ev in sim.pending_events() {
                ev_head = ev_head.wrapping_add(1);
                store_event(ev_head, ev);
            }
            sim.clear_events();
            let frame = sim.telemetry(ev_head);
            head = head.wrapping_add(1);
            let seq = head.wrapping_sub(1);
            if store_frame(seq, &frame, ev_head) {
                bad = true;
            }
            done += 1;
            if sim.is_terminal() {
                break;
            }
        }
        slot.head = head;
        slot.events_head = ev_head;
        if bad || sim.non_finite_latched {
            set_error_code(-8);
            return -8;
        }
        done
    });
    rc
}

#[wasm_bindgen]
pub fn sim_command(handle: u32, cmd: u32, value: f64) -> i32 {
    clear_error();
    if !value.is_finite() {
        set_error_code(-8);
        return -8;
    }
    let Some(i) = handle_index(handle) else {
        set_error_code(-5);
        return -5;
    };
    let rc = SLOTS.with(|c| {
        let mut slots = c.borrow_mut();
        match slots.get_mut(i).and_then(|s| s.sim.as_mut()) {
            Some(sim) => sim.command(cmd, value),
            None => -5,
        }
    });
    if rc < 0 {
        set_error_code(rc);
    }
    rc
}

#[wasm_bindgen]
pub fn mc_run(
    params_ptr: u32,
    params_len: u32,
    n_runs: u32,
    seed_hi: u32,
    seed_lo: u32,
    out_ptr: u32,
    out_capacity_frames: u32,
) -> i32 {
    clear_error();
    let params = match parse_params(params_ptr, params_len) {
        Ok(p) => p,
        Err(c) => {
            set_error_code(c);
            return c;
        }
    };
    if out_capacity_frames < n_runs {
        set_error_code(-6);
        return -6;
    }
    let bytes = match (n_runs as usize).checked_mul(16 * 8) {
        Some(b) => b,
        None => {
            set_error_code(-6);
            return -6;
        }
    };
    if n_runs > 0 {
        if let Err(c) = check_ptr(out_ptr, bytes) {
            set_error_code(c);
            return c;
        }
    }
    let seed = ((seed_hi as u64) << 32) | seed_lo as u64;
    let rows = batch::run_monte_carlo(&params, n_runs, seed);
    let mut out = [0.0_f64; 16];
    for (i, row) in rows.iter().enumerate() {
        for (dst, src) in out.iter_mut().zip(row.iter()) {
            *dst = if src.is_finite() { *src } else { 0.0 };
        }
        // SAFETY: out_ptr validated for n_runs*16 f64; row i inside bounds.
        unsafe {
            ptr::copy_nonoverlapping(out.as_ptr(), (out_ptr as *mut f64).add(i * 16), 16);
        }
    }
    rows.len() as i32
}

#[allow(clippy::too_many_arguments)]
#[wasm_bindgen]
pub fn mc_batch_run(
    params_ptr: u32,
    params_len: u32,
    n_runs: u32,
    seed_hi: u32,
    seed_lo: u32,
    run_offset: u32,
    metric_id: u32,
    out_ptr: u32,
    out_capacity: u32,
) -> i32 {
    clear_error();
    let params = match parse_params(params_ptr, params_len) {
        Ok(p) => p,
        Err(c) => {
            set_error_code(c);
            return c;
        }
    };
    if out_capacity < n_runs {
        set_error_code(-6);
        return -6;
    }
    let bytes = match (n_runs as usize).checked_mul(8) {
        Some(b) => b,
        None => {
            set_error_code(-6);
            return -6;
        }
    };
    if n_runs > 0 {
        if let Err(c) = check_ptr(out_ptr, bytes) {
            set_error_code(c);
            return c;
        }
    }
    let seed = ((seed_hi as u64) << 32) | seed_lo as u64;
    let values = crate::mc_batch::run_mc_batch(&params, n_runs, seed, run_offset, metric_id as usize);
    for (i, value) in values.iter().enumerate() {
        let out = if value.is_finite() { *value } else { 0.0 };
        // SAFETY: out_ptr validated for n_runs f64; i < values.len() <= n_runs.
        unsafe {
            *((out_ptr as *mut f64).add(i)) = out;
        }
    }
    values.len() as i32
}

#[wasm_bindgen]
pub fn alloc_f64(len: u32) -> u32 {
    clear_error();
    if len == 0 {
        return 0;
    }
    let layout = match Layout::array::<f64>(len as usize) {
        Ok(l) => l,
        Err(_) => {
            set_error("allocation failed");
            return 0;
        }
    };
    // SAFETY: layout has non-zero size (len > 0).
    let p = unsafe { alloc(layout) };
    if p.is_null() {
        set_error("allocation failed");
        return 0;
    }
    p as u32
}

#[wasm_bindgen]
pub fn free_f64(ptr: u32, len: u32) {
    clear_error();
    if ptr == 0 || len == 0 {
        return;
    }
    if let Ok(layout) = Layout::array::<f64>(len as usize) {
        // SAFETY: pointer and layout come from alloc_f64 with the same len.
        unsafe { dealloc(ptr as *mut u8, layout) };
    }
}

#[wasm_bindgen]
pub fn last_error_offset() -> u32 {
    ERR.0.get() as usize as u32
}

#[wasm_bindgen]
pub fn last_error_len() -> u32 {
    ERR_LEN.load(Ordering::Relaxed) as u32
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::SimParams;

    #[test]
    fn sim_step_returns_minus_eight_for_internal_non_finite() {
        let p = SimParams::default();
        let mut y = [0.0_f64; 18];
        y[1] = 1e308;
        y[2] = 1e308;
        y[3] = 1e308;
        y[4] = 1e308;
        y[5] = 1e308;
        y[6] = 1e308;
        y[7] = 1.0;
        y[14] = 1000.0;
        let sim = Sim::from_state(p, &y).expect("finite state accepted");
        SLOTS.with(|c| {
            let mut slots = c.borrow_mut();
            slots[0].sim = Some(sim);
            slots[0].head = 0;
            slots[0].events_head = 0;
        });
        let rc = sim_step(1, 1);
        assert_eq!(rc, -8);
        assert!(ERR_LEN.load(Ordering::Relaxed) > 0);
        let terminal = SLOTS.with(|c| {
            c.borrow()[0]
                .sim
                .as_ref()
                .is_some_and(|s| s.is_terminal() && s.internal_non_finite())
        });
        assert!(terminal);
        assert_eq!(sim_step(1, 1), 0);
        SLOTS.with(|c| {
            c.borrow_mut()[0] = Slot::new();
        });
    }
}
