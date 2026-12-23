use std::path::PathBuf;

use rocket_sim::frames;
use rocket_sim::integrator::Sim;
use rocket_sim::schema;
use rocket_sim::*;

fn presets_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../schema/presets")
}

/// Load a sparse-overlay preset JSON: `{"id", "name", "overrides": {"<sid>"|"<id>": value}}`.
fn load_preset(name: &str) -> SimParams {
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
fn prop_initial(p: &SimParams) -> f64 {
    p.s1_prop_mass + p.s2_prop_mass + p.s3_prop_mass
}

fn n_of(f: &TelemetryFrame) -> f64 {
    let a = (f.accel_i_x_m_s2 * f.accel_i_x_m_s2
        + f.accel_i_y_m_s2 * f.accel_i_y_m_s2
        + f.accel_i_z_m_s2 * f.accel_i_z_m_s2)
        .sqrt();
    a / G0
}

fn prop_left(f: &TelemetryFrame) -> f64 {
    f.m_prop_1_kg + f.m_prop_2_kg + f.m_prop_3_kg
}

/// Uniform calibration line printed for each of the four presets.
fn print_calibration(name: &str, apo: &str, peri: &str, ecc: &str, v_td: &str, prop_frac: f64) {
    println!(
        "calibration[{name}]: apoapsis_km={apo} periapsis_km={peri} ecc={ecc} v_touchdown_ms={v_td} prop_frac={prop_frac:.4}"
    );
}

/// Format an orbit metric (metres or dimensionless) or print `NA` when unset.
fn fmt_opt(v: f64, scale: f64, digits: usize) -> String {
    if v.is_finite() && v > NA / 2.0 {
        format!("{:.*}", digits, v / scale)
    } else {
        "NA".to_string()
    }
}

struct SecoResult {
    frame: TelemetryFrame,
    crashed: bool,
    max_q: f64,
    max_alpha_below_50: f64,
    reached_50km: bool,
    max_n: f64,
    max_alt: f64,
}

/// Fly a preset until first SECO, terminal, or `t_cap`.
fn fly_to_seco(p: SimParams, t_cap: f64) -> SecoResult {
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

#[test]
fn mission_karman_hop() {
    let p = load_preset("electron");
    let r = fly_to_seco(p, 900.0);
    let f = r.frame;
    let apo = if f.apoapsis_alt_m > NA / 2.0 { f.apoapsis_alt_m } else { NA };
    println!(
        "karman_hop: apo={apo:.0} m max_alt={:.0} m max_n={:.3} crashed={}",
        r.max_alt, r.max_n, r.crashed
    );
    assert!(apo >= 100_000.0, "Karman hop apoapsis {apo:.0} m < 100 km");
    assert!(r.max_n <= 6.0, "Karman hop max n {:.3} > 6", r.max_n);
}

#[test]
fn mission_max_q_survival() {
    let p = load_preset("electron");
    let r = fly_to_seco(p, 300.0);
    let alpha_deg = r.max_alpha_below_50.to_degrees();
    println!(
        "max_q_survival: reached_50km={} max_q={:.1} Pa max_alpha={:.3} deg crashed={}",
        r.reached_50km, r.max_q, alpha_deg, r.crashed
    );
    assert!(r.reached_50km && !r.crashed, "Max-Q: did not reach 50 km alive");
    assert!(r.max_q <= 35_000.0, "Max-Q: q {:.1} Pa > 35000", r.max_q);
    assert!(alpha_deg <= 5.0, "Max-Q: alpha {alpha_deg:.3} deg > 5");
}

#[test]
fn mission_leo_insertion() {
    let p = load_preset("electron");
    let init = prop_initial(&p);
    let r = fly_to_seco(p, 900.0);
    let f = r.frame;
    let prop = prop_left(&f);
    println!(
        "leo_insertion: seco_t={:.2} s peri={:.0} m apo={:.0} m ecc={:.5} prop={prop:.1} kg crashed={}",
        f.t_s, f.periapsis_alt_m, f.apoapsis_alt_m, f.ecc, r.crashed
    );
    print_calibration(
        "electron",
        &fmt_opt(f.apoapsis_alt_m, 1000.0, 3),
        &fmt_opt(f.periapsis_alt_m, 1000.0, 3),
        &fmt_opt(f.ecc, 1.0, 5),
        "NA",
        prop / init,
    );
    assert!(!r.crashed, "LEO: crashed");
    assert!(f.periapsis_alt_m >= 180_000.0, "LEO: periapsis {:.0} m < 180 km", f.periapsis_alt_m);
    assert!(f.apoapsis_alt_m <= 210_000.0, "LEO: apoapsis {:.0} m > 210 km", f.apoapsis_alt_m);
    assert!(f.ecc < 0.01, "LEO: ecc {:.5} >= 0.01", f.ecc);
    assert!(prop > 0.0, "LEO: propellant exhausted");
}

#[test]
fn orbit_presets_reach_target() {
    for name in ["falcon9", "saturnv"] {
        let p = load_preset(name);
        let init = prop_initial(&p);
        let r = fly_to_seco(p, 1200.0);
        let f = r.frame;
        let prop = prop_left(&f);
        println!(
            "orbit_presets[{name}]: t={:.2} s peri={:.0} m apo={:.0} m ecc={:.5} prop={prop:.1} kg crashed={}",
            f.t_s, f.periapsis_alt_m, f.apoapsis_alt_m, f.ecc, r.crashed
        );
        print_calibration(
            name,
            &fmt_opt(f.apoapsis_alt_m, 1000.0, 3),
            &fmt_opt(f.periapsis_alt_m, 1000.0, 3),
            &fmt_opt(f.ecc, 1.0, 5),
            "NA",
            prop / init,
        );
        assert!(!r.crashed, "{name}: crashed");
        assert!(
            f.periapsis_alt_m >= 180_000.0 && f.apoapsis_alt_m <= 210_000.0,
            "{name}: orbit outside 180..210 km (peri {:.0}, apo {:.0})",
            f.periapsis_alt_m,
            f.apoapsis_alt_m
        );
        assert!(f.ecc < 0.05, "{name}: ecc {:.5} >= 0.05", f.ecc);
        assert!(prop > 0.0, "{name}: propellant exhausted");
    }
}

#[test]
fn mission_booster_landing() {
    let ascent_p = load_preset("falcon9");
    let mut ascent = Sim::new(ascent_p);
    let mut meco: Option<([f64; 18], f64, f64)> = None;
    while !ascent.is_terminal() && ascent.state.t < 900.0 {
        ascent.step_substep();
        let mut got = false;
        let mut ev_t = 0.0;
        for ev in ascent.pending_events() {
            if ev.code == EV_MECO && ev.stage == 0 {
                got = true;
                ev_t = ev.t;
            }
        }
        ascent.clear_events();
        if got {
            let f = ascent.telemetry(0);
            meco = Some((ascent.state_vector(), ev_t, f.alt_m));
            break;
        }
    }
    let (y, meco_t, meco_alt) = meco.expect("Falcon 9 ascent must reach MECO");
    println!("booster: MECO t={meco_t:.2} s alt={meco_alt:.0} m reserve={:.1} kg", y[14]);
    let reserve = y[14];
    assert!(reserve > 0.0, "booster: no reserve propellant at MECO");

    let mut lp = load_preset("falcon9");
    lp.guidance_mode = 3.0;
    let mut lsim = Sim::from_state(lp, &y).expect("sim_load_state booster-only");
    let mut result: Option<(u32, f64, f64, f64, f64, f64, f64)> = None;
    // The ground event zeroes velocity on impact, so grade the last pre-impact state.
    while !lsim.is_terminal() && lsim.state.t < 1200.0 {
        let cur = (lsim.state.t, lsim.state.r_i, lsim.state.v_i, lsim.state.q);
        lsim.step_substep();
        let mut code: Option<u32> = None;
        for ev in lsim.pending_events() {
            if ev.code == EV_TOUCHDOWN || ev.code == EV_CRASH {
                code = Some(ev.code);
            }
        }
        lsim.clear_events();
        if let Some(c) = code {
            let (vv, vh, miss, tilt) = frames::landing_metrics(cur.0, cur.1, cur.2, cur.3, &lp);
            let prop = lsim.state.m_prop[0] + lsim.state.m_prop[1] + lsim.state.m_prop[2];
            result = Some((c, cur.0, miss, vv, vh, tilt.to_degrees(), prop));
            break;
        }
    }
    let (code, t, miss, vv, vh, tilt_deg, prop) = result.expect("booster: no ground contact within 1200 s");
    let v_td = (vv * vv + vh * vh).sqrt();
    println!(
        "booster: soft={} t={t:.2} s miss={miss:.1} m vv={vv:.3} m/s vh={vh:.3} m/s v_td={v_td:.3} m/s tilt={tilt_deg:.3} deg prop={prop:.1} kg",
        code == EV_TOUCHDOWN
    );
    print_calibration("booster", "NA", "NA", "NA", &format!("{v_td:.3}"), prop / reserve);
    assert!((68_000.0..=72_000.0).contains(&meco_alt), "booster: MECO altitude {meco_alt:.0} m outside 70 +/- 2 km");
    assert!(v_td <= 15.0, "booster: touchdown speed {v_td:.3} m/s > 15");
    assert!(tilt_deg < 10.0, "booster: tilt {tilt_deg:.3} deg >= 10");
    assert!(prop > 0.0, "booster: propellant exhausted before touchdown");
}

#[test]
fn sounding_apogee_gate() {
    let p = load_preset("sounding");
    let init = prop_initial(&p);
    let mut sim = Sim::new(p);
    // Ignition needs F > 0 at sea level; throttle back to 30 percent just after liftoff.
    assert_eq!(sim.command(3, 1.0), 0, "sounding ignition");
    let mut lifted = false;
    let mut max_alt = 0.0_f64;
    while !sim.is_terminal() && sim.state.t < 900.0 {
        sim.step_substep();
        let mut liftoff = false;
        for ev in sim.pending_events() {
            if ev.code == EV_LIFTOFF {
                liftoff = true;
            }
        }
        sim.clear_events();
        if liftoff && !lifted {
            lifted = true;
            assert_eq!(sim.command(1, 0.3), 0, "sounding throttle back");
        }
        let f = sim.telemetry(0);
        max_alt = max_alt.max(f.alt_m);
    }
    let f = sim.telemetry(0);
    let prop = prop_left(&f);
    println!("sounding_apogee: max_alt={max_alt:.0} m prop={prop:.1} kg");
    print_calibration("sounding", &format!("{:.3}", max_alt / 1000.0), "NA", "NA", "NA", prop / init);
    assert!((108_000.0..=132_000.0).contains(&max_alt), "sounding apogee {max_alt:.0} m outside 108..132 km");
    assert!(prop >= 0.0, "sounding: negative propellant");
}
