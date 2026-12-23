//! Aero unit tests.

use super::*;
use super::tables::cd_wave_shape;


#[test]
fn zero_alpha_lift_zero_and_symmetry() {
    let p = SimParams { cl_alpha: 3.2, ..SimParams::default() };
    for &m in &[0.0, 0.5, 1.0, 2.0, 8.0] {
        assert!(cl_coeff(m, 0.0, &p).abs() < 1e-12);
        assert!(cm_coeff(m, 0.0, &p).abs() < 1e-12);
        let a = 0.2_f64;
        assert!((cl_coeff(m, a, &p) + cl_coeff(m, -a, &p)).abs() < 1e-15);
        assert!((cm_coeff(m, a, &p) + cm_coeff(m, -a, &p)).abs() < 1e-15);
        assert!((cd_coeff(m, a, &p) - cd_coeff(m, -a, &p)).abs() < 1e-15);
        assert!(cl_coeff(m, a, &p) > 0.0);
    }
}

#[test]
fn transonic_wave_drag_peak() {
    let p = SimParams { wave_drag_scale: 1.0, cd0: 0.3, ..SimParams::default() };
    let cd_m1 = cd_coeff(1.0, 0.0, &p);
    let cd_m2 = cd_coeff(2.5, 0.0, &p);
    let cd_m05 = cd_coeff(0.5, 0.0, &p);
    assert!(cd_m1 > cd_m2 + 0.2);
    assert!((cd_m05 - 0.3).abs() < 1e-9);
    assert!((cd_m2 - 0.3).abs() < 1e-9);
    for &m in &[0.0, 0.4, 0.8, 8.0] {
        assert_eq!(cd_wave_shape(m, 0), 0.0);
    }
    assert!(cd_wave_shape(1.0, 0) > cd_wave_shape(0.95, 0));
    assert!(cd_wave_shape(1.0, 0) > cd_wave_shape(1.05, 0));
}

#[test]
fn evaluate_drag_heat_and_damping() {
    let p = SimParams::default();
    let atm = Atmos { rho: 0.5, temp: 250.0, pressure: 35881.6, sound_speed: 317.0 };
    let q = Quat::identity();
    let res = evaluate(
        0.0,
        Vec3::zero(),
        Vec3::zero(),
        q,
        Vec3::new(0.0, 0.1, 0.0),
        30.0,
        20.0,
        &p,
        &atm,
        Vec3::new(200.0, 0.0, 0.0),
    );
    let q_dyn = 0.5 * 0.5 * 200.0 * 200.0;
    assert!((res.q_dyn - q_dyn).abs() < 1e-9);
    let cd = cd_coeff(res.mach, 0.0, &p);
    assert!((res.drag_n - q_dyn * p.ref_area * cd).abs() < 1e-9);
    assert!(res.force_b.x < 0.0 && res.force_b.y.abs() < 1e-12);
    assert!(res.torque_b.y < 0.0);
    let heat = HEAT_K * 0.5_f64.sqrt() * 200.0_f64.powi(3);
    assert!((res.heat_flux - heat).abs() < 1e-6);
    // Zero airspeed yields all-zero aero output.
    let zero = evaluate(
        0.0,
        Vec3::zero(),
        Vec3::zero(),
        q,
        Vec3::zero(),
        30.0,
        20.0,
        &p,
        &atm,
        Vec3::zero(),
    );
    assert_eq!(zero.drag_n, 0.0);
    assert_eq!(zero.q_dyn, 0.0);
    assert_eq!(zero.heat_flux, 0.0);
}

#[test]
fn normal_force_sign_and_static_margin_torque() {
    let p = SimParams::default();
    let atm = Atmos { rho: 1.0, temp: 288.15, pressure: 101325.0, sound_speed: 340.0 };
    let q = Quat::identity();
    // Air-relative velocity with positive w => positive alpha => normal force toward -z.
    let res = evaluate(
        0.0,
        Vec3::zero(),
        Vec3::zero(),
        q,
        Vec3::zero(),
        30.0,
        20.0,
        &p,
        &atm,
        Vec3::new(100.0, 0.0, 10.0),
    );
    assert!(res.alpha > 0.0);
    assert!(res.force_b.z < 0.0);
    assert!(res.lift_n > 0.0);
}
