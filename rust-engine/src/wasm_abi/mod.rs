//! wasm-bindgen exports, telemetry/event ring buffers, zero-alloc `sim_step`.

use std::cell::{RefCell, UnsafeCell};
use std::ptr;
use std::sync::atomic::{AtomicUsize, Ordering};

use wasm_bindgen::prelude::*;

use crate::integrator::Sim;
use crate::schema;
use crate::{SimParams, TelemetryFrame, EVENTS_CAPACITY, RING_CAPACITY};

const RING_SLOTS: usize = RING_CAPACITY * 64;
const EVENTS_SLOTS: usize = EVENTS_CAPACITY * 8;
const ERR_CAP: usize = 512;

#[repr(C, align(64))]
struct SyncBuf<const N: usize>(UnsafeCell<[f64; N]>);
// Single-threaded WASM; the buffers are only accessed through explicit raw pointers.
unsafe impl<const N: usize> Sync for SyncBuf<N> {}

static RING: SyncBuf<RING_SLOTS> = SyncBuf(UnsafeCell::new([0.0; RING_SLOTS]));
static EVENTS: SyncBuf<EVENTS_SLOTS> = SyncBuf(UnsafeCell::new([0.0; EVENTS_SLOTS]));

#[repr(C, align(8))]
struct ErrBuf(UnsafeCell<[u8; ERR_CAP]>);
unsafe impl Sync for ErrBuf {}
static ERR: ErrBuf = ErrBuf(UnsafeCell::new([0u8; ERR_CAP]));
static ERR_LEN: AtomicUsize = AtomicUsize::new(0);

struct Slot {
    sim: Option<Sim>,
    head: u32,
    events_head: u32,
}

impl Slot {
    const fn new() -> Self {
        Self {
            sim: None,
            head: 0,
            events_head: 0,
        }
    }
}

thread_local! {
    static SLOTS: RefCell<[Slot; 4]> =
        const { RefCell::new([Slot::new(), Slot::new(), Slot::new(), Slot::new()]) };
}

fn ring_ptr() -> *mut f64 {
    RING.0.get() as *mut f64
}

fn events_ptr() -> *mut f64 {
    EVENTS.0.get() as *mut f64
}

fn clear_buffers() {
    // SAFETY: exclusive access to module-global buffers in single-threaded WASM.
    unsafe {
        ptr::write_bytes(ring_ptr(), 0, RING_SLOTS);
        ptr::write_bytes(events_ptr(), 0, EVENTS_SLOTS);
    }
}

fn clear_error() {
    ERR_LEN.store(0, Ordering::Relaxed);
}

fn set_error(msg: &str) {
    let bytes = msg.as_bytes();
    let n = bytes.len().min(ERR_CAP);
    // SAFETY: error buffer is module-global, single-threaded access.
    unsafe {
        ptr::copy_nonoverlapping(bytes.as_ptr(), ERR.0.get() as *mut u8, n);
    }
    ERR_LEN.store(n, Ordering::Relaxed);
}

fn set_error_code(code: i32) {
    let msg = match code {
        -1 => "bad ABI version",
        -2 => "bad params length or pointer",
        -3 => "value out of bounds",
        -4 => "unknown sid or bad enum or non-integral",
        -5 => "invalid handle",
        -6 => "output buffer too small",
        -7 => "unknown command",
        -8 => "NaN or Inf value",
        -9 => "schema mismatch",
        _ => "error",
    };
    set_error(msg);
}

fn memory_len() -> usize {
    #[cfg(target_arch = "wasm32")]
    {
        core::arch::wasm32::memory_size(0) * 65536
    }
    #[cfg(not(target_arch = "wasm32"))]
    {
        usize::MAX
    }
}

fn check_ptr(ptr: u32, bytes: usize) -> Result<(), i32> {
    if ptr == 0 || !ptr.is_multiple_of(8) {
        return Err(-2);
    }
    let end = (ptr as usize).checked_add(bytes).ok_or(-2)?;
    if end > memory_len() {
        return Err(-2);
    }
    Ok(())
}

fn pairs_slice<'a>(ptr: u32, len: u32) -> Result<&'a [f64], i32> {
    if !len.is_multiple_of(2) {
        return Err(-2);
    }
    let bytes = (len as usize).checked_mul(8).ok_or(-2)?;
    check_ptr(ptr, bytes)?;
    // SAFETY: pointer range checked against linear memory; f64 aligned; read-only borrow.
    Ok(unsafe { std::slice::from_raw_parts(ptr as *const f64, len as usize) })
}

fn parse_params(ptr: u32, len: u32) -> Result<SimParams, i32> {
    let pairs = pairs_slice(ptr, len)?;
    schema::params_from_pairs(pairs)
}

fn handle_index(handle: u32) -> Option<usize> {
    match handle.checked_sub(1) {
        Some(i) if (i as usize) < 4 => Some(i as usize),
        _ => None,
    }
}

fn store_frame(seq: u32, frame: &TelemetryFrame, event_seq: u32) -> bool {
    let mut vals = [0.0_f64; 64];
    // SAFETY: TelemetryFrame is repr(C) with 64 f64 fields (512 bytes, no padding).
    unsafe {
        ptr::copy_nonoverlapping(
            frame as *const TelemetryFrame as *const f64,
            vals.as_mut_ptr(),
            64,
        );
    }
    vals[0] = seq as f64;
    vals[61] = event_seq as f64;
    vals[63] = 0.0;
    let mut bad = false;
    for v in vals.iter_mut() {
        if !v.is_finite() {
            *v = 0.0;
            bad = true;
        }
    }
    let idx = ((seq & (RING_CAPACITY as u32 - 1)) as usize) * 64;
    // SAFETY: idx < RING_SLOTS; ring is module-global.
    unsafe {
        ptr::copy_nonoverlapping(vals.as_ptr(), ring_ptr().add(idx), 64);
    }
    bad
}

fn store_event(seq: u32, ev: &crate::Event) {
    let mut row = [
        seq as f64,
        ev.t,
        ev.code as f64,
        ev.stage as f64,
        ev.value,
        ev.r_i.x,
        ev.r_i.y,
        ev.r_i.z,
    ];
    for v in row.iter_mut() {
        if !v.is_finite() {
            *v = 0.0;
        }
    }
    let idx = (((seq - 1) & (EVENTS_CAPACITY as u32 - 1)) as usize) * 8;
    // SAFETY: idx + 8 <= EVENTS_SLOTS; events buffer is module-global.
    unsafe {
        ptr::copy_nonoverlapping(row.as_ptr(), events_ptr().add(idx), 8);
    }
}


mod handles;
mod run;

pub use handles::*;
pub use run::*;
