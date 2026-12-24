#![allow(clippy::field_reassign_with_default)]
//! Regression tests for v1.1.1 audit findings R-02, R-03 and R-04.

use rocket_sim::frames;
use rocket_sim::integrator::Sim;
use rocket_sim::*;

fn state_at_alt(p: &SimParams, alt_m: f64) -> [f64; 18] {
    let r = frames::geodetic_to_ecef(p.launch_lat, p.launch_lon, alt_m);
    let mut y = [0.0_f64; 18];
    y[1] = r.x;
    y[2] = r.y;
    y[3] = r.z;
    y[7] = 1.0;
    y
}

#[test]
fn load_state_validates_propellant_and_quaternion() {
    let mut p = SimParams::default();
    p.s1_prop_mass = 100.0;
    let mut y = state_at_alt(&p, 1000.0);
    for prop in [-1.0, 100.001, 1e12] {
        y[14] = prop;
        assert_eq!(Sim::from_state(p, &y).err(), Some(-3), "prop {prop}");
    }
    y[14] = 50.0;
    y[15] = 999.0;
    y[16] = 888.0;
    y[17] = 777.0;
    let sim = Sim::from_state(p, &y).expect("valid propellant accepted");
    let sv = sim.state_vector();
    assert_eq!(sv[14], 50.0);
    assert_eq!(&sv[15..18], &[0.0, 0.0, 0.0]);
    y[14] = 100.0;
    assert!(Sim::from_state(p, &y).is_ok());
    y[14] = 0.0;
    assert!(Sim::from_state(p, &y).is_ok());
    y[14] = 1.0;
    y[7] = 0.0;
    assert_eq!(Sim::from_state(p, &y).err(), Some(-8));
    y[7] = 1e308;
    assert_eq!(Sim::from_state(p, &y).err(), Some(-8));
}

#[test]
fn step_latches_non_finite_fault_with_finite_frame() {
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
    let mut sim = Sim::from_state(p, &y).expect("finite state accepted");
    sim.step_substep();
    assert!(sim.internal_non_finite());
    assert_eq!(
        sim.flags & (FLAG_CRASHED | FLAG_TERMINAL),
        FLAG_CRASHED | FLAG_TERMINAL
    );
    let f = sim.telemetry(0);
    let raw = unsafe { std::slice::from_raw_parts(&f as *const TelemetryFrame as *const f64, 64) };
    assert!(raw.iter().all(|v| v.is_finite()));
    assert_eq!(f.reserved_zero, 0.0);
    assert_eq!(
        (f.flags as u32) & (FLAG_CRASHED | FLAG_TERMINAL),
        FLAG_CRASHED | FLAG_TERMINAL
    );
}

fn manual_params(restarts: f64) -> SimParams {
    let mut p = SimParams::default();
    p.guidance_mode = 0.0;
    p.s1_prop_mass = 1000.0;
    p.s1_dry_mass = 200.0;
    p.s1_thrust_vac = 50_000.0;
    p.s1_isp_vac = 300.0;
    p.s1_exit_area = 0.01;
    p.s1_restarts = restarts;
    p.s2_prop_mass = 100.0;
    p.s2_dry_mass = 20.0;
    p.s2_thrust_vac = 5000.0;
    p.s2_isp_vac = 300.0;
    p.s2_exit_area = 0.01;
    p.s3_prop_mass = 0.0;
    p.s3_dry_mass = 0.0;
    p.s3_thrust_vac = 0.0;
    p
}

#[test]
fn restart_budget_limits_stage_relights() {
    let mut sim = Sim::new(manual_params(0.0));
    assert_eq!(sim.command(1, 1.0), 0);
    assert_eq!(sim.command(3, 1.0), 0, "initial ignition allowed");
    assert_eq!(sim.command(4, 0.0), 0);
    assert_eq!(sim.command(3, 1.0), -3, "relight rejected with restarts 0");

    let mut sim = Sim::new(manual_params(1.0));
    assert_eq!(sim.command(1, 1.0), 0);
    assert_eq!(sim.command(3, 1.0), 0);
    assert_eq!(sim.command(4, 0.0), 0);
    assert_eq!(sim.command(3, 1.0), 0, "single relight allowed");
    assert_eq!(sim.command(4, 0.0), 0);
    assert_eq!(sim.command(3, 1.0), -3, "second relight rejected");

    let mut sim = Sim::new(manual_params(1.0));
    assert_eq!(sim.command(2, 0.0), 0, "stage separation");
    assert_eq!(sim.command(3, 1.0), 0, "stage 2 initial ignition");
    assert_eq!(sim.command(4, 0.0), 0);
    assert_eq!(sim.command(3, 1.0), -3, "stage 2 relight rejected");
}

#[test]
fn orbit_meco_fires_when_starting_at_reserve_threshold() {
    let mut p = SimParams::default();
    p.guidance_mode = 2.0;
    p.s1_restarts = 1.0;
    p.s1_prop_mass = 411_000.0;
    let reserve = 0.06 * p.s1_prop_mass;
    let mut y = state_at_alt(&p, 70_000.0);
    y[5] = 7000.0;
    y[14] = reserve;
    let mut sim = Sim::from_state(p, &y).expect("load reserve state");
    assert_eq!(sim.command(3, 1.0), 0, "ignite relay");
    sim.step_substep();
    let meco = sim.pending_events().iter().any(|e| e.code == EV_MECO);
    assert!(meco, "MECO must fire immediately at reserve threshold");
    assert!(!sim.engine_on);
    assert!(sim.flags & FLAG_MECO_LATCHED != 0);
    assert!((sim.state.m_prop[0] - reserve).abs() < 1e-6);
}
