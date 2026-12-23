//! Seedable headless Monte Carlo batch runner, SplitMix64, dispersion, FNV-1a.

use std::f64::consts::PI;

use crate::environment::orbit_elements;
use crate::frames;
use crate::integrator::Sim;
use crate::schema;
use crate::{aero, environment, mass, propulsion};
use crate::{
    Event, SimParams, Vec3, EV_CRASH, EV_SECO, EV_TOUCHDOWN, G0, NA, T_MAX_S,
};

pub const MC_COLS: usize = 16;
const GAMMA: u64 = 0x9E37_79B9_7F4A_7C15;

fn mix(z: u64) -> u64 {
    let mut x = z;
    x = (x ^ (x >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    x = (x ^ (x >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    x ^ (x >> 31)
}

/// SplitMix64 finalizer with increment: `splitmix64(x) = mix(x + GAMMA)`.
pub fn splitmix64(x: u64) -> u64 {
    mix(x.wrapping_add(GAMMA))
}

/// One SplitMix64 generator step; advances `state` by GAMMA and returns the mixed output.
pub fn splitmix64_next(state: &mut u64) -> u64 {
    *state = state.wrapping_add(GAMMA);
    mix(*state)
}

/// Locked run seed: `splitmix64(seed ^ (run_index * 0x9E3779B97F4A7C15))`.
pub fn run_seed(seed: u64, run_index: u64) -> u64 {
    splitmix64(seed ^ run_index.wrapping_mul(GAMMA))
}

#[derive(Clone, Copy, Debug)]
pub struct Rng {
    pub state: u64,
}

impl Rng {
    pub fn new(seed: u64) -> Self {
        Self { state: seed }
    }
    pub fn next_u64(&mut self) -> u64 {
        splitmix64_next(&mut self.state)
    }
    /// `u = (next >> 11) * 2^-53`.
    pub fn uniform(&mut self) -> f64 {
        ((self.next_u64() >> 11) as f64) * (1.0 / 9_007_199_254_740_992.0)
    }
    /// Box-Muller normal truncated at `|z| > 3` (rejection).
    pub fn normal_trunc(&mut self) -> f64 {
        for _ in 0..100_000 {
            let u1 = self.uniform();
            let u2 = self.uniform();
            if u1 <= 0.0 {
                continue;
            }
            let z = (-2.0 * u1.ln()).sqrt() * (2.0 * PI * u2).cos();
            if z.abs() <= 3.0 {
                return z;
            }
        }
        0.0
    }
}

/// Apply schema dispersion blocks to a copy of `base`, in ascending sid order.
pub fn disperse_params(base: &SimParams, rng: &mut Rng) -> SimParams {
    let mut p = *base;
    if let Ok(s) = schema::schema() {
        for spec in &s.params {
            let Some(d) = spec.dispersion else { continue };
            let z = rng.normal_trunc();
            let v = schema::get_sid(&p, spec.sid).unwrap_or(spec.default);
            let raw = if d.relative {
                v * (1.0 + d.sigma * z)
            } else {
                v + d.sigma * z
            };
            let mut c = raw.clamp(spec.min, spec.max);
            if matches!(spec.kind, schema::ParamKind::Int | schema::ParamKind::Enum) {
                c = c.round().clamp(spec.min, spec.max);
            }
            let _ = schema::set_sid(&mut p, spec.sid, c);
        }
    }
    p
}

/// FNV-1a 64-bit over bytes.
pub fn fnv1a_bytes(bytes: &[u8]) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for b in bytes {
        h ^= *b as u64;
        h = h.wrapping_mul(0x0000_0100_0000_01b3);
    }
    h
}

/// FNV-1a 64-bit over little-endian f64 bit patterns.
pub fn fnv1a_f64(values: &[f64]) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for v in values {
        for b in v.to_bits().to_le_bytes() {
            h ^= b as u64;
            h = h.wrapping_mul(0x0000_0100_0000_01b3);
        }
    }
    h
}

fn pad_miss_at(p: &SimParams, t: f64, r_i: Vec3) -> f64 {
    let r_e = frames::eci_to_ecef(t, r_i);
    let pad = frames::pad_ecef(p);
    let up = frames::up_ecef(pad);
    let d = r_e - pad;
    (d - up.scale(d.dot(up))).norm()
}

fn finite_or(v: f64, fallback: f64) -> f64 {
    if v.is_finite() {
        v
    } else {
        fallback
    }
}

/// Update the five MC maxima without building a full telemetry frame or orbit elements.
fn observe_mc(sim: &Sim, maxima: &mut [f64; 5]) {
    let p = &sim.params;
    let st = &sim.state;
    let t = st.t;
    let (alt_m, atmos, v_air) = if sim.mc_valid && sim.mc_t == t {
        (sim.mc_alt, sim.mc_atmos, sim.mc_v_air)
    } else {
        let r_e = frames::eci_to_ecef(t, st.r_i);
        let alt = frames::geodetic_alt(r_e);
        (alt, environment::atmosphere(alt), environment::air_velocity_at_height(t, st.r_i, st.v_i, p, alt))
    };
    let mp = mass::mass_props(p, sim.stage_index, &st.m_prop, sim.booster_only);
    let aero_res = aero::evaluate(t, st.r_i, st.v_i, st.q, st.omega_b, mp.x_cp, mp.x_com, p, &atmos, v_air);
    let g_i = environment::gravity(st.r_i);
    let engine_live = sim.engine_on
        && !sim.cutoff_latched
        && sim.stage_index <= 2
        && st.m_prop[sim.stage_index] > 0.0;
    let thr_eff = sim.act.throttle_actual.clamp(0.0, 1.0);
    let (f_n, _) = if engine_live {
        propulsion::thrust_and_mdot(p, sim.stage_index, thr_eff, atmos.pressure)
    } else {
        (0.0, 0.0)
    };
    let g_lim = p.gimbal_limit.max(0.0);
    let t_dir = propulsion::gimbal_dir(
        sim.act.gimbal_pitch.clamp(-g_lim, g_lim),
        sim.act.gimbal_yaw.clamp(-g_lim, g_lim),
    );
    let f_b = t_dir.scale(f_n);
    let m = mp.mass_total.max(1e-6);
    let accel = (st.q.rotate(f_b) + st.q.rotate(aero_res.force_b)).scale(1.0 / m) + g_i;
    maxima[0] = maxima[0].max(finite_or(aero_res.q_dyn, 0.0));
    maxima[1] = maxima[1].max(finite_or(aero_res.mach, 0.0));
    let a = (accel.x * accel.x + accel.y * accel.y + accel.z * accel.z).sqrt();
    maxima[2] = maxima[2].max(finite_or(a / G0, 0.0));
    maxima[3] = maxima[3].max(finite_or(aero_res.heat_flux, 0.0));
    if alt_m < 50_000.0 {
        maxima[4] = maxima[4].max(finite_or(aero_res.alpha, 0.0).abs());
    }
}

pub(crate) fn simulate_run(p: &SimParams, run_index: u32) -> [f64; MC_COLS] {
    let mut sim = Sim::new(*p);
    sim.mc_observe = true;
    let mut miss = NA;
    let mut impact = NA;
    let mut seco = false;

    while !sim.is_terminal() && sim.state.t < T_MAX_S {
        sim.step_substep();
        for ev in sim.pending_events() {
            record_event(ev, p, &mut miss, &mut impact, &mut seco);
        }
        sim.clear_events();
        if sim.mc_capture.get() {
            let mut m = sim.mc_max.get();
            observe_mc(&sim, &mut m);
            sim.mc_max.set(m);
            sim.mc_capture.set(false);
        }
        if seco {
            break;
        }
    }
    let mut maxima = sim.mc_max.get();
    observe_mc(&sim, &mut maxima);
    let [max_q, max_mach, max_g, max_heat, max_alpha] = maxima;

    let ob = orbit_elements(sim.state.r_i, sim.state.v_i);
    let prop_left = sim.state.m_prop[0] + sim.state.m_prop[1] + sim.state.m_prop[2];
    let mut row = [0.0_f64; MC_COLS];
    row[0] = run_index as f64;
    row[1] = sim.flags as f64;
    row[2] = finite_or(sim.state.t, 0.0);
    row[3] = finite_or(ob.apoapsis_alt, NA);
    row[4] = finite_or(ob.periapsis_alt, NA);
    row[5] = finite_or(max_q, 0.0);
    row[6] = finite_or(max_mach, 0.0);
    row[7] = finite_or(max_g, 0.0);
    row[8] = finite_or(max_heat, 0.0);
    row[9] = finite_or(prop_left.max(0.0), 0.0);
    row[10] = finite_or(miss, NA);
    row[11] = finite_or(impact, NA);
    row[12] = finite_or(ob.ecc, 0.0);
    row[13] = finite_or(ob.inc, 0.0);
    row[14] = finite_or(max_alpha, 0.0);
    row[15] = 0.0;
    row
}

fn record_event(ev: &Event, p: &SimParams, miss: &mut f64, impact: &mut f64, seco: &mut bool) {
    if ev.code == EV_SECO {
        *seco = true;
    }
    if ev.code == EV_TOUCHDOWN || ev.code == EV_CRASH {
        *miss = pad_miss_at(p, ev.t, ev.r_i);
        *impact = ev.value.abs();
    }
}

/// Deterministic Monte Carlo batch. Every run uses its dispersed draw, including run 0.
pub fn run_monte_carlo(params: &SimParams, n_runs: u32, seed: u64) -> Vec<[f64; MC_COLS]> {
    let mut out = Vec::with_capacity(n_runs as usize);
    for i in 0..n_runs {
        let rseed = run_seed(seed, i as u64);
        let mut rng = Rng::new(rseed);
        let p = disperse_params(params, &mut rng);
        out.push(simulate_run(&p, i));
    }
    out
}
