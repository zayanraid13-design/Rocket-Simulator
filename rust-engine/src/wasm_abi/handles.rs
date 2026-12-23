//! Handle lifecycle exports: create, reset, apply params, load state, ring metadata.

use super::*;

#[wasm_bindgen]
pub fn abi_version() -> u32 {
    1
}

#[wasm_bindgen]
pub fn schema_version() -> u32 {
    1
}

#[wasm_bindgen]
pub fn ring_offset() -> u32 {
    RING.0.get() as usize as u32
}

#[wasm_bindgen]
pub fn ring_stride() -> u32 {
    64
}

#[wasm_bindgen]
pub fn ring_capacity() -> u32 {
    RING_CAPACITY as u32
}

#[wasm_bindgen]
pub fn ring_head(handle: u32) -> u32 {
    clear_error();
    let Some(i) = handle_index(handle) else {
        set_error_code(-5);
        return 0;
    };
    SLOTS.with(|c| match c.borrow().get(i).and_then(|s| s.sim.as_ref().map(|_| s.head)) {
        Some(h) => h,
        None => {
            set_error_code(-5);
            0
        }
    })
}

#[wasm_bindgen]
pub fn events_offset() -> u32 {
    EVENTS.0.get() as usize as u32
}

#[wasm_bindgen]
pub fn events_stride() -> u32 {
    8
}

#[wasm_bindgen]
pub fn events_capacity() -> u32 {
    EVENTS_CAPACITY as u32
}

#[wasm_bindgen]
pub fn events_head(handle: u32) -> u32 {
    clear_error();
    let Some(i) = handle_index(handle) else {
        set_error_code(-5);
        return 0;
    };
    SLOTS.with(
        |c| match c.borrow().get(i).and_then(|s| s.sim.as_ref().map(|_| s.events_head)) {
            Some(h) => h,
            None => {
                set_error_code(-5);
                0
            }
        },
    )
}

#[wasm_bindgen]
pub fn sim_create(params_ptr: u32, params_len: u32, seed_hi: u32, seed_lo: u32) -> u32 {
    clear_error();
    let params = match parse_params(params_ptr, params_len) {
        Ok(p) => p,
        Err(c) => {
            set_error_code(c);
            return 0;
        }
    };
    let _seed = ((seed_hi as u64) << 32) | seed_lo as u64;
    let sim = Sim::new(params);
    let handle = SLOTS.with(|c| {
        let mut slots = c.borrow_mut();
        for (i, slot) in slots.iter_mut().enumerate() {
            if slot.sim.is_none() {
                slot.sim = Some(sim);
                slot.head = 0;
                slot.events_head = 0;
                return Some(i as u32 + 1);
            }
        }
        None
    });
    match handle {
        Some(h) => {
            clear_buffers();
            h
        }
        None => {
            set_error("no free handle (max 4)");
            0
        }
    }
}

#[wasm_bindgen]
pub fn sim_destroy(handle: u32) {
    clear_error();
    let Some(i) = handle_index(handle) else {
        set_error_code(-5);
        return;
    };
    SLOTS.with(|c| {
        let mut slots = c.borrow_mut();
        if let Some(slot) = slots.get_mut(i) {
            if slot.sim.is_some() {
                *slot = Slot::new();
            } else {
                set_error_code(-5);
            }
        }
    });
}

#[wasm_bindgen]
pub fn sim_reset(handle: u32, seed_hi: u32, seed_lo: u32) -> i32 {
    clear_error();
    let Some(i) = handle_index(handle) else {
        set_error_code(-5);
        return -5;
    };
    let _seed = ((seed_hi as u64) << 32) | seed_lo as u64;
    let ok = SLOTS.with(|c| {
        let mut slots = c.borrow_mut();
        match slots.get_mut(i) {
            Some(slot) => {
                if let Some(sim) = slot.sim.as_mut() {
                    sim.reset();
                    slot.head = 0;
                    slot.events_head = 0;
                    true
                } else {
                    false
                }
            }
            None => false,
        }
    });
    if ok {
        clear_buffers();
        0
    } else {
        set_error_code(-5);
        -5
    }
}

#[wasm_bindgen]
pub fn sim_apply_params(handle: u32, ptr: u32, len: u32) -> i32 {
    clear_error();
    let Some(i) = handle_index(handle) else {
        set_error_code(-5);
        return -5;
    };
    let params = match parse_params(ptr, len) {
        Ok(p) => p,
        Err(c) => {
            set_error_code(c);
            return c;
        }
    };
    let ok = SLOTS.with(|c| {
        let mut slots = c.borrow_mut();
        match slots.get_mut(i) {
            Some(slot) if slot.sim.is_some() => {
                slot.sim = Some(Sim::new(params));
                slot.head = 0;
                slot.events_head = 0;
                true
            }
            _ => false,
        }
    });
    if ok {
        clear_buffers();
        0
    } else {
        set_error_code(-5);
        -5
    }
}

#[wasm_bindgen]
pub fn sim_validate_params(ptr: u32, len: u32) -> i32 {
    clear_error();
    match parse_params(ptr, len) {
        Ok(_) => 0,
        Err(c) => {
            set_error_code(c);
            c
        }
    }
}

#[wasm_bindgen]
pub fn sim_load_state(handle: u32, ptr: u32, len: u32) -> i32 {
    clear_error();
    let Some(i) = handle_index(handle) else {
        set_error_code(-5);
        return -5;
    };
    if len != 18 {
        set_error_code(-2);
        return -2;
    }
    if let Err(c) = check_ptr(ptr, 18 * 8) {
        set_error_code(c);
        return c;
    }
    // SAFETY: checked 18 f64 in linear memory.
    let raw = unsafe { std::slice::from_raw_parts(ptr as *const f64, 18) };
    let mut y = [0.0_f64; 18];
    for (dst, src) in y.iter_mut().zip(raw.iter()) {
        if !src.is_finite() {
            set_error_code(-8);
            return -8;
        }
        *dst = *src;
    }
    let ok = SLOTS.with(|c| {
        let mut slots = c.borrow_mut();
        match slots.get_mut(i) {
            Some(slot) => match slot.sim.as_ref() {
                Some(cur) => match Sim::from_state(cur.params, &y) {
                    Ok(new_sim) => {
                        slot.sim = Some(new_sim);
                        slot.head = 0;
                        slot.events_head = 0;
                        Ok(())
                    }
                    Err(code) => Err(code),
                },
                None => Err(-5),
            },
            None => Err(-5),
        }
    });
    match ok {
        Ok(()) => {
            clear_buffers();
            0
        }
        Err(c) => {
            set_error_code(c);
            c
        }
    }
}
