#![allow(dead_code)]

use std::path::PathBuf;

use rocket_sim::integrator::Sim;
use rocket_sim::schema;
use rocket_sim::*;

fn presets_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../schema/presets")
}

/// Load a sparse-overlay preset JSON: `{"id", "name", "overrides": {"<sid>"|"<id>": value}}`.
pub fn load_preset(name: &str) -> SimParams {
    let path = presets_dir().join(format!("{name}.json"));
    let text = std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
    let v: serde_json::Value = serde_json::from_str(&text).expect("preset json");
    let mut p = schema::defaults_params().expect("schema defaults");
    if let Some(overrides) = v.get("overrides").and_then(|o| o.as_object()) {
        let mut pairs = Vec::new();
        for (k, val) in overrides {
            let sid: u32 = match k.parse::<u32>() {
                Ok(n) => n,
                Err(_) => schema::spec_by_id(k).expect("preset id key").sid,
            };
            pairs.push(sid as f64);
            pairs.push(val.as_f64().expect("numeric override"));
        }
        schema::apply_pairs(&mut p, &pairs).expect("preset within schema");
    }
    p
}

/// Total propellant loaded at liftoff for the preset.
pub fn prop_initial(p: &SimParams) -> f64 {
    p.s1_prop_mass + p.s2_prop_mass + p.s3_prop_mass
}

pub fn n_of(f: &TelemetryFrame) -> f64 {
    let a = (f.accel_i_x_m_s2 * f.accel_i_x_m_s2
        + f.accel_i_y_m_s2 * f.accel_i_y_m_s2
        + f.accel_i_z_m_s2 * f.accel_i_z_m_s2)
        .sqrt();
    a / G0
}

pub fn prop_left(f: &TelemetryFrame) -> f64 {
    f.m_prop_1_kg + f.m_prop_2_kg + f.m_prop_3_kg
}

/// Uniform calibration line printed for each of the four presets.
pub fn print_calibration(name: &str, apo: &str, peri: &str, ecc: &str, v_td: &str, prop_frac: f64) {
    println!(
        "calibration[{name}]: apoapsis_km={apo} periapsis_km={peri} ecc={ecc} v_touchdown_ms={v_td} prop_frac={prop_frac:.4}"
    );
}

/// Format an orbit metric (metres or dimensionless) or print `NA` when unset.
pub fn fmt_opt(v: f64, scale: f64, digits: usize) -> String {
    if v.is_finite() && v > NA / 2.0 {
        format!("{:.*}", digits, v / scale)
    } else {
        "NA".to_string()
    }
}

pub struct SecoResult {
    pub frame: TelemetryFrame,
    pub crashed: bool,
    pub max_q: f64,
    pub max_alpha_below_50: f64,
    pub reached_50km: bool,
    pub max_n: f64,
    pub max_alt: f64,
}

/// Fly a preset until first SECO, terminal, or `t_cap`.
pub fn fly_to_seco(p: SimParams, t_cap: f64) -> SecoResult {
    let mut sim = Sim::new(p);
    let mut out = SecoResult {
        frame: TelemetryFrame::default(),
        crashed: false,
        max_q: 0.0,
        max_alpha_below_50: 0.0,
        reached_50km: false,
        max_n: 0.0,
        max_alt: 0.0,
    };
    while !sim.is_terminal() && sim.state.t < t_cap {
        sim.step_substep();
        let mut seco = false;
        for ev in sim.pending_events() {
            if ev.code == EV_SECO {
                seco = true;
            }
        }
        sim.clear_events();
        let f = sim.telemetry(0);
        out.max_alt = out.max_alt.max(f.alt_m);
        out.max_q = out.max_q.max(f.q_dyn_pa);
        out.max_n = out.max_n.max(n_of(&f));
        if f.alt_m >= 50_000.0 {
            out.reached_50km = true;
        }
        if f.alt_m < 50_000.0 && f.t_s >= 0.5 {
            out.max_alpha_below_50 = out.max_alpha_below_50.max(f.alpha_rad.abs());
        }
        out.frame = f;
        if seco {
            break;
        }
    }
    out.crashed = sim.flags & FLAG_CRASHED != 0;
    out
}

pub fn rk4_exp(dt: f64, steps: usize) -> f64 {
    let mut y = 1.0_f64;
    for _ in 0..steps {
        let k1 = y;
        let k2 = y + 0.5 * dt * k1;
        let k3 = y + 0.5 * dt * k2;
        let k4 = y + dt * k3;
        y += dt / 6.0 * (k1 + 2.0 * k2 + 2.0 * k3 + k4);
    }
    y
}

pub fn analytic_depletion(prop: f64, mdot: f64, tau: f64) -> f64 {
    let mut lo = 0.0_f64;
    let mut hi = prop / mdot + tau + 10.0;
    for _ in 0..200 {
        let mid = 0.5 * (lo + hi);
        let burned = mdot * (mid - tau * (1.0 - (-mid / tau).exp()));
        if burned < prop {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    0.5 * (lo + hi)
}
