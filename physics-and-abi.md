---
tags:
  - project/rocket-simulator
  - physics
  - abi
  - wasm
  - rust
  - graphify
aliases:
  - Rocket Simulator Physics and ABI
  - Physics and ABI
  - WASM Telemetry ABI v1
  - Engine Bridge Contract
status: planned
pillar: Physics Core
---
# Physics and ABI

Master Index: [[plan]]. Sibling notes: [[parameters-and-presets]] | [[renderers-and-device-mode]] | [[missions-guides-quiz]] | [[design-a11y-offline]].

Nodes: [[WASM Telemetry ABI v1]] | [[Engine Bridge Contract]] | [[Pillar 1 Physics Core]] | [[Schema parameters.json]] | [[Verification Matrix]].

## Locked reconciliation items

Rows from the original plan drift log that bind physics and ABI. R1 to R30 ownership map: [[plan]].

| # | Drift item | Decision | Impact |
|---|---|---|---|
| R1 | Quaternion label `q_(B<-I)` conflicts with `qdot = 0.5 q (x) (0, omega_B)` | Adopt `q_(I<-B)` (body to inertial), Hamilton product, scalar first `[w,x,y,z]`. Ring slot names unchanged. | [[ADR-001 Quaternion and State Convention]] |
| R6 | Tilt formula `2*acos(abs(q_w))` measures against ECI axes, not local vertical | `tilt = acos(clamp((R_(I<-B) e_x) . u_up_I, -1, 1))`, `u_up_I = Rz(theta) u_up_E`, `u_up_E` = WGS-84 geodetic normal from lat/lon. | Grading, SA3 |
| R7 | Command 7 and 8 wording | Cmd 7 = `guidance_mode` enum (0..3). Cmd 8 = landing-burn override (0 or 1). | ABI |
| R8 | Error `-10` vs `sim_step` returning 0 at terminal | `sim_step` returns 0 after terminal. `-10` is reserved and never emitted. | ABI |
| R9 | Fairing jettison undecided | Fairing and payload stay attached for the whole flight. No jettison event. | Mass model |
| R10 | Booster landing needs a cold start from stored MECO state | Add export `sim_load_state(handle, ptr, len) -> i32`, additive, no layout change. State is 18 f64: `[t_s, r_I(3), v_I(3), q_wxyz(4), omega_B(3), m_prop_1..4]`. Requires `len = 18`, finite values, valid handle, `q` norm >= 1e-9, and `0 <= m_prop_1 <= s1_prop_mass` (`-8` for non-finite or zero `q`, `-3` for propellant out of range). Slots 15..17 are accepted for round-trip compatibility but ignored for the booster-only stack. Clears ring, events and maxima, sets stage 0 and `booster_only` stack (stage 1 only). Frozen seed comes from Falcon 9 preset, seed 0, ascent mode 2, MECO altitude target 70 km +/- 2 km. | ABI, SA1, SA3 |
| R11 | MC cancel vs synchronous `mc_run` | Keep `mc_run` deterministic: `run_seed = splitmix64(seed ^ (run_index * 0x9E3779B97F4A7C15))`. UI runs chunks of 10 runs with `chunk_seed_c = splitmix64(baseSeed ^ (c * 0x9E3779B97F4A7C15))`; rows shown with index `10c + local`. Deterministic for fixed `(params, baseSeed, runs, chunk size 10)`. Bridge caps direct calls at 500 runs (8000 f64 output). | SA1, SA3 |
| R12 | Bridge API mismatch (factory vs functions) | Single contract: `initEngine()` returns `Engine`; `engine.create(pairs, seed)` returns `Sim`; `Sim` has `view()`, `snapshot()`, `frameAt()`, `eventsSince()`, `loadState()`. `static/js/params.js` owned by SA1. | [[Engine Bridge Contract]] |
| R25 | Earth angle and landing metrics | Lock `theta = omega_E * t_s` with `omega_E = 7.2921150e-5 rad/s`, ECI axes equal ECEF at `t = 0` (from ABI state). `r_E = Rz(-theta) r_I`. Grading computes `v_E = Rz(-theta) v_I - omega_E x r_E`; `v_v = v_E . u_up_E`; `v_h = abs(v_E - v_v u_up_E)`; `miss = norm((r_E - r_pad) - ((r_E - r_pad) . u_pad) u_pad)`; `tilt` per R6. No ABI change. SA2 uses the same `theta` formula. | SA1, SA2, SA3 |
| R26 | `max_g` definition mismatch between ring, MC row and missions | One definition everywhere: `n = abs(accel_I) / g0` with `g0 = 9.80665 m/s^2`, `accel_I` = ring slots 42 to 44 (total inertial acceleration). MC row 7 stores max `n`. Mission `karman_hop` uses max `n`. HUD label reads `Inertial acceleration (g)`. Guidance limiter uses 5.5 g proper acceleration internally and stays below `n = 6`. | SA1, SA3, SA2 |

## 4. WASM Telemetry ABI v1 (locked)

Build: `cd rust-engine && wasm-pack build --target web --out-dir ../static/wasm` (release profile by default; output `rocket_sim.js`, `rocket_sim_bg.wasm`; crate `rocket_sim`). SIMD is enabled by `rust-engine/.cargo/config.toml` (`-C target-feature=+simd128`); `Cargo.toml` sets `opt-level = 3`, LTO, one codegen unit and `panic = "abort"`, and wasm-pack runs `wasm-opt -O4 --enable-simd`. The rebuilt WASM is 196,129 bytes and starts with 1,703,936 bytes of linear memory. Little-endian `f64` only. Non-finite values forbidden in all buffers. `NA = -1e9`. Node tags are [[WASM Telemetry ABI v1]].

### 4.1 Exports

| Export | Signature | Behaviour |
|---|---|---|
| `abi_version` | `() -> u32` | returns 1 |
| `schema_version` | `() -> u32` | returns 1 |
| `ring_offset` | `() -> u32` | byte offset, 64-byte aligned, runtime value 1091328 (ring spans 1091328..1615616) |
| `ring_stride` | `() -> u32` | 64 f64 slots |
| `ring_capacity` | `() -> u32` | 1024 frames, power of two |
| `ring_head` | `(handle: u32) -> u32` | monotonic frames written for handle; newest index `(head - 1) & 1023` |
| `events_offset` | `() -> u32` | byte offset, 64-byte aligned, runtime value 1615616 (ring_offset + 1024 * 64 * 8) |
| `events_stride` | `() -> u32` | 8 f64 slots |
| `events_capacity` | `() -> u32` | 256 |
| `events_head` | `(handle: u32) -> u32` | monotonic events written |
| `sim_create` | `(params_ptr, params_len, seed_hi, seed_lo) -> u32` | handle 1..4 or 0 on failure; reads `last_error` |
| `sim_destroy` | `(handle: u32)` | frees handle, zeroes slot |
| `sim_reset` | `(handle, seed_hi, seed_lo) -> i32` | restore pad state at t = 0, clear ring and events |
| `sim_apply_params` | `(handle, ptr, len) -> i32` | validate, then reset to t = 0 with same seed |
| `sim_validate_params` | `(ptr, len) -> i32` | stateless validation, 0 on success |
| `sim_load_state` | `(handle, ptr, len) -> i32` | **added per R10**; 18 f64 state, clears buffers, stage 0 booster-only |
| `sim_step` | `(handle, substeps) -> i32` | substeps at 1/120 s; returns substeps done, 0 if terminal, negative error |
| `sim_command` | `(handle, cmd, value) -> i32` | command table below |
| `mc_run` | `(params_ptr, params_len, n_runs, seed_hi, seed_lo, out_ptr, out_capacity_frames) -> i32` | writes 16-f64 rows, returns rows or negative error; never touches ring or events |
| `alloc_f64` | `(len: u32) -> u32` | byte offset, 8-byte aligned, 0 on failure |
| `free_f64` | `(ptr, len)` | frees allocation |
| `last_error_offset` | `() -> u32` | UTF-8 message byte offset |
| `last_error_len` | `() -> u32` | length; valid until next export call |

- Params binary: pairs `[sid: f64, value: f64] * N`, `params_len = 2N`. Missing sid uses schema default. Duplicate sid: last wins. Unknown or non-integral sid, bad enum, non-integral int: `-4`. Out of bounds: `-3`. Non-finite: `-8`. Odd length or out-of-memory-range pointer: `-2`. Bad ABI: `-1`. Bad handle: `-5`. Output too small: `-6`. Unknown command: `-7`. Schema mismatch: `-9`. `-10` reserved and never emitted. Out-of-range state propellant or an exhausted restart budget also returns `-3`.
- Errors: `0` OK, `-1` bad ABI version, `-2` bad params length or pointer, `-3` value or parameter out of bounds, `-4` unknown sid or bad enum or non-integral, `-5` invalid handle, `-6` output buffer too small, `-7` unknown command, `-8` NaN or Inf value, `-9` schema version mismatch, `-10` reserved.
- Commands: `1` set throttle `[0,1]`, `2` stage separate, `3` ignite active stage, `4` engine cutoff, `5` gimbal pitch rad, `6` gimbal yaw rad, `7` guidance mode enum 0..3, `8` landing-burn override 0 or 1. Values out of range return `-3`.
- `sim_load_state` state vector (18 f64, indices): 0 `t_s`, 1..3 `r_I` m, 4..6 `v_I` m/s, 7..10 `q_wxyz`, 11..13 `omega_B` rad/s, 14..17 `m_prop_1..4` kg. `len != 18` returns `-2`. Booster-only stack: stage 1 dry + loaded propellant, no payload, fairing or upper stages; `x_cp = clamp(cp_offset, 0.05, s1.length)`. `m_prop_1` must be in `[0, s1_prop_mass]` (else `-3`); slots 15..17 are ignored and stored as zero for the booster-only stack.
- Runtime: 4 handle slots in `thread_local!`, scratch sim for MC, 512-byte error buffer. Ring and events are module-global; whichever handle steps writes frames into the shared ring; heads are per handle. `mc_run` never writes ring or events. Physics and model modules have no `unsafe`; only `rust-engine/src/wasm_abi/` has `unsafe` for checked linear-memory slices, static ring and event buffers, and allocator access. Panics abort with `panic = "abort"` and never unwind across FFI. `wasm-pack` profile: `opt-level = 3`, `lto = true`, `codegen-units = 1`, `panic = "abort"`, followed by `wasm-opt -O4 --enable-simd` (no `strip` key). Size gate: 450 KB hard, 350 KB target.

### 4.2 Telemetry frame layout (64 x f64 = 512 bytes, slot byte offset = slot x 8, slot index = `((seq & 1023) * 64) + slot`)

| Slot | Byte | Field | Unit / type | Source | Used by |
|---|---|---|---|---|---|
| 0 | 0 | `frame_seq` | u32 exact | frame counter | 1D 2D 3D Lab |
| 1 | 8 | `t_s` | s | sim clock | 1D 2D 3D Lab SA2 shaders |
| 2 | 16 | `flags` | bitmask 3.3 | state | all |
| 3 | 24 | `stage_index` | 0..3, 4 none | staging | 1D 2D 3D Lab |
| 4 | 32 | `throttle_actual` | 1 | servo | 1D 2D 3D Lab Audio |
| 5 | 40 | `thrust_N` | N | propulsion | 1D 2D 3D Lab |
| 6 | 48 | `mdot_kg_s` | kg/s | propulsion | Lab |
| 7 | 56 | `mass_total_kg` | kg | mass model | 1D 3D Lab |
| 8 | 64 | `m_prop_1_kg` | kg | state | 1D 2D 3D Lab |
| 9 | 72 | `m_prop_2_kg` | kg | state | 1D 2D 3D Lab |
| 10 | 80 | `m_prop_3_kg` | kg | state | 1D 2D 3D Lab |
| 11 | 88 | `m_prop_4_kg` | kg | state, always 0 | none |
| 12 | 96 | `r_I_x_m` | m | ECI position | 2D 3D Lab |
| 13 | 104 | `r_I_y_m` | m | ECI | 2D 3D Lab |
| 14 | 112 | `r_I_z_m` | m | ECI | 2D 3D Lab |
| 15 | 120 | `v_I_x_m_s` | m/s | ECI velocity | 2D 3D Lab |
| 16 | 128 | `v_I_y_m_s` | m/s | ECI | 2D 3D Lab |
| 17 | 136 | `v_I_z_m_s` | m/s | ECI | 2D 3D Lab |
| 18 | 144 | `r_E_x_m` | m | ECEF position | 2D 3D Lab |
| 19 | 152 | `r_E_y_m` | m | ECEF | 2D 3D Lab |
| 20 | 160 | `r_E_z_m` | m | ECEF | 2D 3D Lab |
| 21 | 168 | `q_w` | 1 | quaternion scalar first | 2D 3D Lab |
| 22 | 176 | `q_x` | 1 | | 2D 3D |
| 23 | 184 | `q_y` | 1 | | 2D 3D |
| 24 | 192 | `q_z` | 1 | | 2D 3D |
| 25 | 200 | `omega_B_x_rad_s` | rad/s | body rate | 2D 3D |
| 26 | 208 | `omega_B_y_rad_s` | rad/s | | 2D 3D |
| 27 | 216 | `omega_B_z_rad_s` | rad/s | | 2D 3D |
| 28 | 224 | `lat_deg` | deg | WGS-84 geodetic | 1D 2D 3D Lab |
| 29 | 232 | `lon_deg` | deg | WGS-84 geodetic | 1D 2D 3D Lab |
| 30 | 240 | `alt_m` | m | geodetic altitude | 1D 2D 3D Lab |
| 31 | 248 | `q_dyn_Pa` | Pa | 0.5 rho v_rel^2 | 1D 2D 3D Lab |
| 32 | 256 | `mach` | 1 | v_rel / a | 1D 2D 3D Lab |
| 33 | 264 | `alpha_rad` | rad | angle of attack | Lab |
| 34 | 272 | `beta_rad` | rad | sideslip | Lab |
| 35 | 280 | `rho_kg_m3` | kg/m^3 | US76 + wind | 3D Lab Audio |
| 36 | 288 | `temp_K` | K | US76 | Lab |
| 37 | 296 | `pressure_Pa` | Pa | US76 | 3D Lab |
| 38 | 304 | `speed_of_sound_m_s` | m/s | US76 | Lab |
| 39 | 312 | `drag_N` | N | aero magnitude | 1D 2D Lab |
| 40 | 320 | `lift_N` | N | aero magnitude | 1D 2D Lab |
| 41 | 328 | `gravity_m_s2` | m/s^2 | abs(g) incl. J2 | 1D Lab |
| 42 | 336 | `accel_I_x_m_s2` | m/s^2 | total inertial | 2D Lab |
| 43 | 344 | `accel_I_y_m_s2` | m/s^2 | | 2D Lab |
| 44 | 352 | `accel_I_z_m_s2` | m/s^2 | | 2D Lab |
| 45 | 360 | `heat_flux_W_m2` | W/m^2 | k sqrt(rho) v_rel^3 | 3D Lab Audio |
| 46 | 368 | `tvc_pitch_rad` | rad | actual gimbal | 2D 3D |
| 47 | 376 | `tvc_yaw_rad` | rad | actual gimbal | 2D 3D |
| 48 | 384 | `wind_E_x_m_s` | m/s | ECEF wind | 2D Lab |
| 49 | 392 | `wind_E_y_m_s` | m/s | | 2D Lab |
| 50 | 400 | `wind_E_z_m_s` | m/s | | 2D Lab |
| 51 | 408 | `mass_fixed_kg` | kg | attached dry + structure + payload | Lab |
| 52 | 416 | `x_com_body_m` | m | CoM from active stack base | 3D Lab |
| 53 | 424 | `static_margin_calibers` | 1 | (x_CoP - x_CoM)/ref_length | Lab |
| 54 | 432 | `orbit_energy_J_kg` | J/kg | specific energy | 2D Lab |
| 55 | 440 | `orbit_h_mag_m2_s` | m^2/s | abs(h) | 2D Lab |
| 56 | 448 | `apoapsis_alt_m` | m | NA if e >= 1 or energy >= 0 | 1D 2D Lab |
| 57 | 456 | `periapsis_alt_m` | m | NA if no bound orbit | 1D 2D Lab |
| 58 | 464 | `ecc` | 1 | eccentricity | 2D Lab |
| 59 | 472 | `inclination_rad` | rad | vs ECI equator | Lab |
| 60 | 480 | `semi_major_axis_m` | m | NA if energy >= 0 | 2D Lab |
| 61 | 488 | `event_seq` | u32 | events head at or before frame | all |
| 62 | 496 | `ground_range_m` | m | downrange arc from launch site | 1D 2D Lab |
| 63 | 504 | `reserved_zero` | 0.0 | must be 0, never read | none |

### 4.3 Flags, events, Monte Carlo rows

Flags (slot 2): bit 0 `ENGINE_ON`, bit 1 `MECO_LATCHED`, bit 2 `SEPARATED`, bit 3 `LANDED`, bit 4 `CRASHED`, bit 5 `MAX_Q_PASSED`, bit 6 `SUPERSONIC`, bit 7 `HEATING_ALERT`, bit 8 `TVC_SATURATED`, bit 9 `GUIDANCE_ACTIVE`, bit 10 `TERMINAL`, bits 11 to 31 zero.

Event ring (8 x f64, 64 bytes, capacity 256, index `((seq - 1) & 255) * 8`): 0 `event_seq` (1-based), 1 `t_s`, 2 `event_code`, 3 `stage_index`, 4 `value_SI`, 5..7 `r_I_x/y/z_m`.

| Code | Event | `value_SI` |
|---|---|---|
| 1 | LIFTOFF | 0 |
| 2 | MAX_Q | q in Pa |
| 3 | MACH_1 | 0 |
| 4 | MECO | stage index |
| 5 | STAGE_SEP | separated stage index |
| 6 | SES | stage index |
| 7 | SECO | stage index |
| 8 | APOAPSIS | altitude m |
| 9 | PERIAPSIS | altitude m |
| 10 | KARMAN_UP | 100000 |
| 11 | KARMAN_DOWN | 100000 |
| 12 | TOUCHDOWN | signed vertical speed m/s |
| 13 | CRASH | impact speed m/s |
| 14 | HEATING_ALERT | peak heat flux W/m^2 |
| 15 | ENGINE_CUTOFF | 0 |
| 16 | LANDING_BURN | altitude m |

MC output rows (16 f64 per run at `out_ptr`): 0 `run_index`, 1 `terminal_flags`, 2 `t_end_s`, 3 `apoapsis_alt_m`, 4 `periapsis_alt_m`, 5 `max_q_Pa`, 6 `max_mach`, 7 `max_g` (max abs(`accel_I`)/g0, R26), 8 `max_heat_W_m2`, 9 `prop_remaining_kg`, 10 `target_miss_m` (NA if no landing mode), 11 `impact_v_m_s` (NA if no impact), 12 `ecc`, 13 `inclination_rad`, 14 `max_abs_alpha_rad` (below 50 km), 15 `reserved_zero` (0).

Determinism: `run_seed = splitmix64(seed ^ (run_index * 0x9E3779B97F4A7C15))`, `seed = (seed_hi << 32) | seed_lo`. SplitMix64: `z += 0x9E3779B97F4A7C15; x = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9; x = (x ^ (x >> 27)) * 0x94D049BB133111EB; return x ^ (x >> 31)`. Vectors: state 0 first four outputs `0xE220A8397B1DCDAF`, `0x6E789E6AA1B965F4`, `0x06C45D188009454F`, `0xF88BB8A8724C81EC`; `splitmix64(1) = 0x910A2DEC89025CC1`. Uniform `u = (next() >> 11) * 2^-53`. Normal `z = sqrt(-2 ln u1) * cos(2 pi u2)`, reject `abs(z) > 3`. Every MC run uses its dispersed draw, including run 0. Identical params and seed give byte-identical ring, events and rows.

## 6.1 Engine Bridge Contract ([[Engine Bridge Contract]])

Source: original plan section 6.1; kept in this note.

`static/js/engine-bridge.js` (SA1, ~250 LOC) plus `static/js/params.js` (SA1, ~150 LOC):

- `initEngine({ wasmUrl = './static/wasm/rocket_sim.js' } = {}) -> Promise<Engine>` loads the module once, calls default init with `{ module_or_path: wasmUrl }`, checks `abiVersion() === 1` and `schemaVersion() === 1`.
- `Engine`: `abiVersion()`, `schemaVersion()`, `layout { ring { offset, stride, capacity }, events { offset, stride, capacity } }`, `validateParams(pairs) -> { ok, code, message }`, `create(pairs, { seedHi = 0, seedLo = 0 }) -> Sim`, `runMonteCarlo(pairs, nRuns, { seedHi = 0, seedLo = 0 }) -> { count, rows: Float64Array }` (synchronous, direct calls cap 500 runs), `lastError() -> { code, message }`.
- `Sim`: `handle`, `applyParams(pairs)` (resets t = 0), `reset(seedHi, seedLo)`, `loadState(state18)`, `step(substeps)`, `command(cmd, value)` with `CMD = { throttle: 1, separate: 2, ignite: 3, cutoff: 4, gimbalPitch: 5, gimbalYaw: 6, guidanceMode: 7, landingBurn: 8 }`, `head()`, `eventsHead()`, `view() -> { ring: Float64Array, capacity: 1024, stride: 64, head, events: Float64Array, eventsCapacity: 256, eventsStride: 8, eventsHead }` (cached views, rebuilt when `memory.buffer` identity changes), `snapshot(out64?) -> Float64Array` (copy newest 64 f64 frame), `frameAt(seq, out64)`, `eventsSince(fromSeq, outScratch) -> count` (fills 8-wide rows), `destroy()`.
- `params.js`: `loadSchema(url = './schema/parameters.json')`, `createIndex(schema)` (`byId`, `bySid`, `groups`), `defaults(schema) -> pairs`, `encode(values)`, `validate(schema, values)` (bounds mirror of Rust).
- Pairs are `Float64Array` `[sid, value, ...]` sorted by sid. JS never indexes raw wasm offsets directly except via the views from `Sim.view()`.

## 7. Pillar 1: Physics, Numerical Core and WASM ABI

[[Pillar 1 Physics Core]]

### 7.1 Frames, state, mass properties

- Constants: `g0 = 9.80665`, `mu = 3.986004418e14`, `Re = 6378137`, `f = 1/298.257223563`, `e^2 = f(2-f)`, `J2 = 1.08262668e-3`, `omega_E = 7.2921150e-5`, `theta = omega_E * t_s`, `r_E = Rz(-theta) r_I`, `r_I = Rz(theta) r_E`.
- Geodetic conversion: Bowring iteration (5 passes), altitude above WGS-84 ellipsoid. Pad ECEF from sid 50 to 52; launch azimuth clockwise from north; initial attitude body `+X` = geodetic up, body `+Z` = horizontal azimuth projection, `+Y = Z x X`.
- State: `y = [r_I, v_I, q_(I<-B), omega_B, m_prop_1..4]`, 17 f64. Internal servo states (throttle lag lambda, gimbal actuals) are integrated too; they are not part of the ABI state vector. Normalize `q` after each substep; if norm `< 1e-9`, return `-8` and latch `CRASHED | TERMINAL` with a finite final frame.
- Active stack = active stages (`stage_index..2`) with `prop_mass > 0` or `dry_mass > 0`, plus payload and fairing. Stage base `X_base_i = sum(length_j for attached j < i)`; stage CoM `x_i = X_base_i + dry_com_i + (m_p / (dry_i + m_p)) * (prop_com_i - dry_com_i)`. Payload at `X_top + 0.5 * ref_length`, fairing at `X_top + 1.0 * ref_length`, `X_top = sum(active stage lengths)`. `x_com_body_m = sum(m_k x_k) / m_total`; `mass_fixed_kg = sum(attached dry) + payload + fairing`.
- Inertia about CoM, axisymmetric: `I_axial = 0.5 m r^2`, `I_trans = m (3 r^2 + L^2)/12 + m d^2`, `d = x_k - x_com`; stages use `r = diameter/2`, `L = length`; payload and fairing are solid cylinders with the last active diameter and length `0.25 * ref_length`. Clamp diagonal to `>= 1e-6`.
- Staging: remove active stage dry and remaining propellant, `stage_index += 1` to next active stage, `r_I' = r_I + R(q) * (x_com_new - x_com_old) * e_x`, `v_I`, `q`, `omega_B` unchanged. If no active stage remains, `stage_index = 4`, `MECO_LATCHED` set, terminal when engines are done.
- Body origin is CoM. Gimbal arm `r_gimbal - r_CoM = -x_com_body_m * e_x` (gimbal in the active nozzle plane). Aero `x_cp = cp_offset - cumulative length of jettisoned stages`, clamped `>= 0.05 m`; static margin `(x_cp - x_com_body_m) / ref_length`. Booster-only mode uses `x_cp = clamp(cp_offset, 0.05, s1.length)`.

### 7.2 Propulsion, aero, environment

- Propulsion closure: `ve = isp_vac * g0`, `mdot_full = thrust_vac / ve`, exit pressure `Pe = 0`; at throttle lambda `F = max(0, lambda * thrust_vac - Patm * exit_area)`, `mdot = lambda * mdot_full`. No double counting of exit pressure. Throttle first-order lag with internal `tau_throttle = 0.25 s`, clamped `[0, 1]`.
- Ignition and cutoff: command 3 lights the active stage if `m_prop > 0`, `thrust_vac > 0` and `F > 0` at current ambient pressure (else `-3`). Command 4 latches cutoff. Restart budget: stage 1 may relight up to `s1.restarts` times; stages 2 and 3 ignite once. Exceeding the restart budget returns `-3`. In guidance mode 2 with `s1.restarts > 0`, stage 1 MECO fires at `m_prop_1 = 0.06 * s1.prop_mass` (24,660 kg for Falcon 9) to keep reserve for landing; if a burn starts at or below the threshold, MECO fires immediately. Otherwise MECO fires at depletion or guidance cutoff.
- TVC: gimbal commands (pitch about body +Y, yaw about body +Z), rate limited by `gimbal_rate`, first-order lag `gimbal_tau`, clipped to `gimbal_limit`. `F_T,B = F * normalize(R_y(delta_p) R_z(delta_y) e_x)`. `tau_TVC = (-x_com e_x) x F_T,B`. `TVC_SATURATED` set when command clipped and error `> 0.02 rad`.
- RCS: first-order torque with `rcs_tau`, per-axis clip `rcs_torque`; roll authority primary; pitch and yaw when engine off or as supplement when lit.
- Air-relative velocity `v_air_I = v_I - omega_E x r_I - Rz(theta) W_E`; `q = 0.5 rho abs(v_air)^2`; body components `(u, v, w)`; `alpha = atan2(w, u)`; `beta = asin(clamp(v/abs(v_air), -1, 1))`.
- Aero tables (estimates, labelled in UI): `M` grid 11 points `[0, 0.4, 0.8, 0.95, 1.0, 1.05, 1.2, 1.6, 2.5, 4.0, 8.0]`; `alpha` grid 12 points `[0, 5, 10, 15, 20, 30, 45, 60, 90, 120, 150, 180] deg`. Bilinear interpolation, clamp outside. Three curves (0 generic, 1 slender, 2 blunt). `C_L = clamp(cl_alpha, 0.5, 8) * CL_shape[curve](M, abs(alpha)) * sign(alpha)` where `CL_shape` is linear 1 per rad near zero to 15 deg, plateau to 45 deg, decays to 0 at 180 deg. `C_D = cd0 * CD_base[curve](M, alpha) + wave_drag_scale * CD_wave[curve](M) * cos^2(alpha/2)`, wave peak at M = 1.0 (generic 0.35, slender 0.28, blunt 0.45), zero outside 0.8 to 1.3. `C_m = Cm_shape[curve](M, abs(alpha)) * sign(alpha)`, zero at 0 and 180 deg. Lift force from normal force at `x_cp`, drag opposite `v_air`, residual pitch moment `q * ref_area * ref_length * C_m` about body +Y. Damping `tau_damp,B = -0.5 * rho * abs(v_air) * ref_area * ref_length^2 * diag(0.05, 0.6, 0.6) * omega_B`, zero below 0.5 m/s. `drag_N = abs(F_D)`, `lift_N = abs(F_L)`.
- Heat flux: `qdot = k * sqrt(rho) * abs(v_air)^3`, `k = 2.4628e-4` (Sutton-Graves style, 0.5 m nose radius equivalent). `HEATING_ALERT` bit 7 and event 14 at `qdot >= 500000 W/m^2` below 100 km, latched once per flight.
- US76 0 to 86 km: geopotential `H = r0 h / (r0 + h)`, `r0 = 6356766 m`, layer bases 0, 11, 20, 32, 47, 51, 71, 84.852 km, standard lapse rates, base T and P; `a = sqrt(1.4 * 287.05287 * T)`. 86 to 1000 km: table at 86, 90, 100, 110, 120, 150, 200, 300, 500, 1000 km (for example 100 km: 195.1 K, 5.604e-7 kg/m^3; 200 km: 854.6 K, 2.541e-10; 1000 km: 1000 K, 3.6e-15), log-linear for rho, linear for T, `p = rho R T`. At `h < 0` clamp to sea level; above 1000 km rho = 0, T = 1000 K.
- Wind: `v10 = wind_speed`, `h_eff = max(h, 10)`; R2 formula; fade factor 1 below 30 km, linear to 0 at 60 km; `wind_dir` is where wind comes FROM; toward bearing `dir + 180`; east = `-sin(dir) v`, north = `-cos(dir) v` in local ENU at launch site, rotated to ECEF. Ring slots 48 to 50 store ECEF wind.
- Gravity: `g = -mu r / abs(r)^3 + a_J2`; `a_J2 = -1.5 J2 mu Re^2 / r^5 * [x(1 - 5 z^2/r^2), y(1 - 5 z^2/r^2), z(3 - 5 z^2/r^2)]`.
- Orbit slots 54 to 60 from osculating two-body elements: `eps = v^2/2 - mu/r`, `h = r x v`, `e_vec = (v x h)/mu - r/abs(r)`, `e = abs(e_vec)`, `a = -mu/(2 eps)` if `eps < 0` else NA; `r_p = p/(1+e)`, `r_a = p/(1-e)`; slots 56 and 57 = radius minus `Re` (NA when `e >= 1` or `eps >= 0`); slot 60 NA when `eps >= 0`; inclination `acos(clamp(h_z/abs(h), -1, 1))`.

### 7.3 Guidance and control laws

| Mode | Behaviour |
|---|---|
| 0 manual | Engine lit and cut only by commands 3 and 4. Throttle command 1 and gimbal commands 5 and 6 feed actuators directly. No RCS attitude steering. `GUIDANCE_ACTIVE` off. |
| 1 gravity turn | After ignition, pitch from vertical follows `theta_cmd = kick * min(t/t_kick, 1)` with cosine ramp during `pitch_kick_duration`; after kick, thrust axis follows velocity (zero alpha) while vertical speed > 0. No throttling. MECO at depletion. |
| 2 orbit insert | Vertical rise 6 s, then cosine pitch kick over `pitch_kick_duration` to `pitch_kick` deg, then closed-loop flight-path steering: thrust direction = prograde rotated so flight-path angle tracks `gamma_ref(h) = gamma0 * (1 - min(h / (0.6 * target_orbit_alt), 1))`; PD on `(gamma_ref - gamma)` and omega; gimbal command clipped. Internal throttle bucket: 1.0, 0.70 while `q > 30 kPa`, back to 1.0 when `q < 22 kPa` and `M > 1.6`. Final 25 s of each stage: throttle `min(1, 5.5 g0 / a_axial)`. Stage sequence: MECO, 1.0 s coast, separate (event 5), wait `ignition_delay`, ignite next active stage (event 6). SECO when osculating `periapsis_alt >= target_orbit_alt - 1000 m` and vertical speed `>= -25 m/s`; throttle tapered over the last predicted 4 s `lambda = clamp(dv_need/(a*4), 0.05, 1)`. Emit SECO (event 7) at target or depletion. |
| 3 landing | Booster only (stage 1 after MECO state load). State machine `FLIP -> BOOSTBACK -> COAST -> ENTRY -> LANDING_BURN -> TERMINAL`. RCS PD attitude law: `tau_cmd = I * (0.9 * theta_err + 1.8 * omega_err)` clipped to `rcs_torque`. `FLIP`: nozzle toward velocity or pad as phase needs. `BOOSTBACK`: burn retrograde while a coarse impact predictor (`impact.rs`, RK4 dt 0.5 s, drag + gravity, evaluated at 1 Hz) shows impact short of pad; cutoff at crossing; gimbal steers impact point toward pad. `COAST`: retrograde attitude, RCS damps rates. `ENTRY`: if `alt < 30 km` and `q > 25 kPa`, throttle 0.7 until `q < 12 kPa`. `LANDING_BURN` starts at `alt - launch_alt <= max(landing_burn_alt, h_suicide)` with `h_suicide = v_v^2 / (2 * (T_max/m - g_eff))`; throttle `lambda = clamp(((v_v^2 / (2 * max(h_agl, 1)) + g_eff - a_v_des) * m) / F_vac, 0, 1)`; vertical speed target `v_v_ref = -min(40, sqrt(2 * 6 * max(h_agl - 2, 0)) + 1.2)`; horizontal acceleration command `a_h = -0.35 * v_h - 0.06 * dr_pad`, bounded 15 m/s^2; gimbal tilts thrust toward pad. `TERMINAL` below 30 m AGL: hold tilt `<= 3 deg` when horizontal error `< 5 m`. Internal target vertical speed at touch `-1.2 m/s`. Emit event 16 at landing burn start. |

- Touchdown rule: ground when `alt <= launch_alt - 0.5 m`. Soft landing (`LANDED` bit 3, event 12) if `v_h <= 5 m/s`, `v_v >= -6 m/s`, tilt `<= 15 deg`, pad miss `<= 200 m`. Otherwise `CRASHED` bit 4, event 13 with impact speed magnitude. Both set `TERMINAL`. Landing mission applies the stricter locked thresholds. Ground contact without liftoff in non-landing modes holds the vehicle on the pad until thrust exceeds weight; in mode 3 it settles as landed.
- Feasibility arguments (analytic starts, verified by tests): Falcon 9 m0 = 567.9 t, SL T/W 1.41, stage 1 dv 3,478 m/s with 6 percent reserve plus stage 2 6,003 m/s, total 9,481 m/s vs 7,784 m/s plus about 1.5 km/s losses; MECO target 65 to 75 km, frozen seed tuned to 70 +/- 2 km. Electron amended m0 = 12,950 kg, SL T/W 1.77, ideal dv 9,660 m/s vs 7,784 plus about 1.4 km/s losses. Saturn V m0 = 2,937.5 t, SL T/W 1.14, ideal dv 14,449 m/s. Sounding m0 = 430 kg, mf = 100 kg, ideal dv 3,290 m/s, estimated apogee 123 km. Booster landing after MECO: boostback, entry and landing need about 600 to 900 m/s from 24.66 t reserve (8.4 to 12.0 t burnt), landing T/W is high, hoverslam with 0.25 s throttle lag shows sub 1 m/s terminal error in simulation.
- 5.5 g proper limiter in mode 2 keeps `n = abs(accel_I)/g0` below 6 during guided flight.

### 7.4 Integrator, events, Rust layout, gates

- RK4 derivative order: guidance controls, propulsion and servo states, mass properties, aero, gravity, linear acceleration `a = (F_T + F_aero)/m + g`, `dv/dt = a`, `dr/dt = v_I`, `qdot = 0.5 q (x) (0, omega_B)`, `omega_dot = I^-1 (tau_TVC + tau_aero + tau_damp + tau_rcs - omega x (I omega))`.
- Events: guards per substep; strict sign change brackets a root in `[t, t+dt]`; Hermite with `g` and `dg/dt`, 6 iterations; bisection fallback until `dt_root < 1e-6 s`. Exact zero at substep end latches without refinement. Multiple events in one substep emit in time order, lower code first on ties. Latching once per stage or flight. Terminal when `LANDED`, `CRASHED`, or `t >= 3600 s`; `sim_step` after terminal returns 0 and writes no new frame. Any non-finite intermediate returns `-8`, latches `CRASHED | TERMINAL`, writes one finite frame from last good state.
- Event guards: liftoff (`thrust > weight` and altitude rising), max-Q (`dq/dt` flips + to -), Mach 1, MECO, separation after 1.0 s coast, SES, SECO, apoapsis and periapsis (`r . v` flips, only above 100 km or from orbit prediction), Karman up and down at 100 km, touchdown, crash, heating, manual engine cutoff, landing burn.
- Rust tree and LOC are in [[Rocket Simulator File Tree]] (also listed in [[plan]]). `sim-core` modules all under 300 LOC (largest: `sim.rs` 280, `landing.rs` 280, `dynamics.rs` 260, `ascent.rs` 260). No runtime crates in `sim-core`; `serde_json` is build and dev only. `sim-wasm` is `lib.rs`, `rt.rs`, `mem.rs`.
- Gates (inside judge = `cargo test`; details in [[Verification Matrix]]): Tsiolkovsky dv relative error `< 1e-4`; quaternion norm error `< 1e-12`; Keplerian specific energy and `abs(h)` relative drift `< 1e-6` over 10 orbits (200 km circular, release); Hohmann dv relative error `< 1e-6` vs vis-viva and apsis error `< 1e-3`; terminal velocity equilibrium relative error `< 1e-4` after 60 s at 5 km; US76 spots 0, 11, 20, 32, 47, 51, 71, 86 km within `2e-3`, extension 100, 200, 1000 km within 5 percent; J2 nodal precession within 2 percent of secular rate (a = 7000 km, i = 51.6 deg, 20 orbits); RK4 order reduction ratio 16 +/- 5 percent; mass and static margin fixtures `< 1e-9`; staging continuity `<= 1e-9`; event root time error `< 1e-6 s`; ABI constants exact, wrap test at 3000 steps gives oldest retained seq 1976; SplitMix64 vectors exact; determinism via repeated FNV-1a ring hash; schema contract exact; mission feasibility tests for all 4 missions; MC 100-run Falcon 9 batch (cap 600 s) at least 500,000 substeps/s and `<= 10 s`; wasm export names and sizes; no panics, clippy `-D warnings`, LOC gate.
- Calibration freedom: only values inside schema bounds may be tuned during P4 to P7. Tunables include `pitch_kick`, `pitch_kick_duration`, Electron preset masses and thrust, and the frozen MECO state. Locked defaults and criteria do not change without a new ADR.

## Cross-links

- Parameters and presets: [[parameters-and-presets]]
- Renderers and device mode: [[renderers-and-device-mode]]
- Missions, guides and quiz: [[missions-guides-quiz]]
- Design, accessibility and offline: [[design-a11y-offline]]
- Master Index and ADRs: [[plan]]
