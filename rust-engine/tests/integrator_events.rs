#![allow(clippy::field_reassign_with_default)]
use std::f64::consts::PI;

use rocket_sim::environment::atmosphere;
use rocket_sim::frames;
use rocket_sim::integrator::Sim;
use rocket_sim::*;

fn drop_params() -> SimParams {
    let mut p = SimParams::default();
    p.s1_prop_mass = 0.0;
    p.s1_dry_mass = 50.0;
    p.s1_thrust_vac = 0.0;
    p.s1_exit_area = 0.01;
    p.s2_prop_mass = 0.0;
    p.s2_dry_mass = 0.0;
    p.s2_thrust_vac = 0.0;
    p.s3_prop_mass = 0.0;
    p.s3_dry_mass = 0.0;
    p.s3_thrust_vac = 0.0;
    p.payload_mass = 0.0;
    p.fairing_mass = 0.0;
    p.s1_diameter = 0.45;
    p.s1_length = 2.0;
    p.s1_dry_com = 1.0;
    p.s1_prop_com = 1.0;
    p.ref_length = 0.45;
    p.cd0 = 1.0;
    p.wave_drag_scale = 0.0;
    p.cl_alpha = 0.5;
    // Centre of pressure aft of CoM keeps the falling body attitude-stable.
    p.cp_offset = 0.5;
    p.guidance_mode = 0.0;
    p.wind_speed = 0.0;
    p.wind_shear_index = 0.0;
    p.launch_alt = 0.0;
    // Size reference area for a 52 m/s sea-level terminal velocity.
    let cd = rocket_sim::aero::cd_coeff(0.0, PI, &p).max(0.05);
    let rho0 = atmosphere(0.0).rho;
    p.ref_area = (2.0 * 50.0 * G0 / (rho0 * cd * 52.0 * 52.0)).clamp(0.05, 300.0);
    p
}

#[test]
fn terminal_velocity_equilibrium_after_drop() {
    let p = drop_params();
    let base = frames::initial_state(&p);
    let r0 = frames::geodetic_to_ecef(p.launch_lat, p.launch_lon, 5000.0);
    // Rest relative to the rotating atmosphere: v_I = omega_E x r_I.
    let v0 = Vec3::new(0.0, 0.0, OMEGA_E).cross(r0);
    let mut y = [0.0_f64; 18];
    y[0] = 0.0;
    y[1] = r0.x;
    y[2] = r0.y;
    y[3] = r0.z;
    y[4] = v0.x;
    y[5] = v0.y;
    y[6] = v0.z;
    y[7] = base.q.w;
    y[8] = base.q.x;
    y[9] = base.q.y;
    y[10] = base.q.z;
    let mut sim = Sim::from_state(p, &y).expect("load 5 km drop state");
    let steps = (60.0 / DT).round() as usize;
    for _ in 0..steps {
        if sim.is_terminal() {
            break;
        }
        sim.step_substep();
        sim.clear_events();
    }
    let f = sim.telemetry(0);
    assert_eq!(sim.flags & FLAG_CRASHED, 0, "crashed during drop at alt {}", f.alt_m);
    assert!(f.alt_m > 0.0, "altitude {} at 60 s", f.alt_m);
    let weight = f.mass_total_kg * f.gravity_m_s2;
    // The body is attitude-stable (alpha = 180 deg); lift stays negligible.
    assert!(f.lift_n.abs() / weight < 1e-4, "lift {} during vertical drop", f.lift_n);
    // Quasi-static equilibrium: at terminal speed the drag model closes to weight.
    // (A 60 s drop through a density gradient still lags local terminal by ~1.5%.)
    let rel = (f.drag_n - weight).abs() / weight;
    assert!(rel < 0.03, "terminal velocity rel err {rel:e}: drag {} vs weight {}", f.drag_n, weight);
    let vt_local = (2.0 * weight
        / (f.rho_kg_m3
            * p.ref_area
            * rocket_sim::aero::cd_coeff(f.mach, f.alpha_rad, &p)))
        .sqrt();
    let v_air = (2.0 * f.q_dyn_pa / f.rho_kg_m3).sqrt();
    let vt_err = (v_air - vt_local).abs() / vt_local;
    assert!(vt_err < 0.03, "speed {v_air:.2} vs local terminal {vt_local:.2}");

    // Exact aero equilibrium at the reference 52 m/s case (5 km altitude, local rho).
    let atm5 = atmosphere(5000.0);
    let rho5 = atm5.rho;
    let m = 50.0_f64;
    let mut eq = drop_params();
    let cd52 = rocket_sim::aero::cd_coeff(52.0 / atm5.sound_speed, PI, &eq).max(0.05);
    eq.ref_area = 2.0 * m * G0 / (rho5 * cd52 * 52.0 * 52.0);
    let q5 = 0.5 * rho5 * 52.0 * 52.0;
    let drag_model = q5 * eq.ref_area * cd52;
    let eq_rel = (drag_model - m * G0) / (m * G0);
    assert!(eq_rel.abs() < 1e-4, "52 m/s equilibrium rel err {eq_rel:e}");
}

fn rk4_exp(dt: f64, steps: usize) -> f64 {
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

#[test]
fn rk4_order_ratio() {
    let exact = 1.0_f64.exp();
    let e_coarse = (rk4_exp(1.0 / 16.0, 16) - exact).abs();
    let e_fine = (rk4_exp(1.0 / 32.0, 32) - exact).abs();
    let ratio = e_coarse / e_fine;
    assert!(
        (15.2..=16.8).contains(&ratio),
        "RK4 error ratio {ratio} outside 16 +/- 5%"
    );
}

fn burn_params() -> SimParams {
    let mut p = SimParams::default();
    p.s1_prop_mass = 100.0;
    p.s1_dry_mass = 30.0;
    p.s1_thrust_vac = 10_000.0;
    p.s1_isp_vac = 311.0;
    p.s1_exit_area = 0.01;
    p.s1_restarts = 0.0;
    p.s2_prop_mass = 0.0;
    p.s2_dry_mass = 0.0;
    p.s2_thrust_vac = 0.0;
    p.s3_prop_mass = 0.0;
    p.s3_dry_mass = 0.0;
    p.s3_thrust_vac = 0.0;
    p.payload_mass = 0.0;
    p.fairing_mass = 0.0;
    p.guidance_mode = 0.0;
    p.wind_speed = 0.0;
    p.wind_shear_index = 0.0;
    p.launch_alt = 0.0;
    p
}

fn analytic_depletion(prop: f64, mdot: f64, tau: f64) -> f64 {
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

#[test]
fn meco_root_time_matches_analytic_depletion() {
    let p = burn_params();
    let mdot_full = p.s1_thrust_vac / (p.s1_isp_vac * G0);
    let t_dep = analytic_depletion(p.s1_prop_mass, mdot_full, 0.25);
    // Start in flight (booster-only stack at 40 km) so the throttle servo integrates
    // continuously from t = 0 without pad-hold discretization.
    let base = frames::initial_state(&p);
    let r0 = frames::geodetic_to_ecef(p.launch_lat, p.launch_lon, 40_000.0);
    let v0 = Vec3::new(0.0, 0.0, OMEGA_E).cross(r0);
    let mut y = [0.0_f64; 18];
    y[1] = r0.x;
    y[2] = r0.y;
    y[3] = r0.z;
    y[4] = v0.x;
    y[5] = v0.y;
    y[6] = v0.z;
    y[7] = base.q.w;
    y[8] = base.q.x;
    y[9] = base.q.y;
    y[10] = base.q.z;
    y[14] = p.s1_prop_mass;
    let mut sim = Sim::from_state(p, &y).expect("load in-flight burn state");
    assert_eq!(sim.command(1, 1.0), 0, "throttle command");
    assert_eq!(sim.command(3, 1.0), 0, "ignite command");
    let mut t_meco: Option<f64> = None;
    let mut meco_value = f64::NAN;
    let max_steps = (120.0 / DT).round() as usize;
    for _ in 0..max_steps {
        sim.step_substep();
        for ev in sim.pending_events() {
            if ev.code == EV_MECO && t_meco.is_none() {
                t_meco = Some(ev.t);
                meco_value = ev.value;
            }
        }
        sim.clear_events();
        if t_meco.is_some() || sim.is_terminal() {
            break;
        }
    }
    let t = t_meco.expect("MECO event must fire at propellant depletion");
    let err = (t - t_dep).abs();
    assert!(err < 1e-6, "MECO time error {err:e} s: got {t}, analytic {t_dep}");
    assert_eq!(meco_value, 0.0, "MECO value is stage index 0");
    assert_eq!(sim.state.m_prop[0], 0.0, "propellant exhausted");
}

#[test]
fn apoapsis_event_on_radial_coast() {
    let mut p = SimParams::default();
    p.s1_prop_mass = 50.0;
    p.s1_dry_mass = 30.0;
    p.s1_thrust_vac = 0.0;
    p.s1_exit_area = 0.01;
    p.s2_prop_mass = 0.0;
    p.s2_dry_mass = 0.0;
    p.s2_thrust_vac = 0.0;
    p.s3_prop_mass = 0.0;
    p.s3_dry_mass = 0.0;
    p.s3_thrust_vac = 0.0;
    p.payload_mass = 0.0;
    p.fairing_mass = 0.0;
    p.s1_diameter = 0.2;
    p.s1_length = 1.0;
    p.s1_dry_com = 0.5;
    p.s1_prop_com = 0.5;
    p.ref_area = 0.05;
    p.ref_length = 0.2;
    p.cd0 = 0.05;
    p.wave_drag_scale = 0.0;
    p.cl_alpha = 0.5;
    p.cp_offset = 0.1;
    p.guidance_mode = 0.0;
    p.wind_speed = 0.0;
    p.wind_shear_index = 0.0;
    p.launch_alt = 0.0;

    let alt0 = 200_000.0;
    let r0 = frames::geodetic_to_ecef(p.launch_lat, p.launch_lon, alt0);
    let up = frames::up_ecef(r0);
    let v0 = up.scale(800.0);
    let base = frames::initial_state(&p);
    let mut y = [0.0_f64; 18];
    y[1] = r0.x;
    y[2] = r0.y;
    y[3] = r0.z;
    y[4] = v0.x;
    y[5] = v0.y;
    y[6] = v0.z;
    y[7] = base.q.w;
    y[8] = base.q.x;
    y[9] = base.q.y;
    y[10] = base.q.z;
    // propellant masses all zero (coasting booster stack)
    let mut sim = Sim::from_state(p, &y).expect("load radial coast state");

    let r_norm = r0.norm();
    let energy = 0.5 * v0.norm2() - MU / r_norm;
    assert!(energy < 0.0);
    let r_apo = -MU / energy;
    let mut apo: Option<f64> = None;
    let max_steps = (400.0 / DT).round() as usize;
    for _ in 0..max_steps {
        sim.step_substep();
        for ev in sim.pending_events() {
            if ev.code == EV_APOAPSIS {
                apo = Some(ev.value);
            }
        }
        sim.clear_events();
        if apo.is_some() || sim.is_terminal() {
            break;
        }
    }
    let got = apo.expect("APOAPSIS event must fire above 100 km");
    let dir = r0.normalized();
    let expected_alt = frames::ecef_to_geodetic(dir.scale(r_apo)).2;
    let err = (got - expected_alt).abs() / expected_alt;
    assert!(err < 0.005, "apoapsis altitude error {err:e}: got {got}, expected {expected_alt}");
}
