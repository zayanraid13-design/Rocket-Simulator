//! Nozzle thrust, mass flow, gimbal direction. Owner: Worker 3.

use crate::{SimParams, Vec3, G0};

pub fn stage_prop(p: &SimParams, i: usize) -> f64 {
    match i {
        0 => p.s1_prop_mass,
        1 => p.s2_prop_mass,
        2 => p.s3_prop_mass,
        _ => 0.0,
    }
}

pub fn stage_dry(p: &SimParams, i: usize) -> f64 {
    match i {
        0 => p.s1_dry_mass,
        1 => p.s2_dry_mass,
        2 => p.s3_dry_mass,
        _ => 0.0,
    }
}

pub fn stage_thrust_vac(p: &SimParams, i: usize) -> f64 {
    match i {
        0 => p.s1_thrust_vac,
        1 => p.s2_thrust_vac,
        2 => p.s3_thrust_vac,
        _ => 0.0,
    }
}

pub fn stage_isp_vac(p: &SimParams, i: usize) -> f64 {
    match i {
        0 => p.s1_isp_vac,
        1 => p.s2_isp_vac,
        2 => p.s3_isp_vac,
        _ => 0.0,
    }
}

pub fn stage_exit_area(p: &SimParams, i: usize) -> f64 {
    match i {
        0 => p.s1_exit_area,
        1 => p.s2_exit_area,
        2 => p.s3_exit_area,
        _ => 0.0,
    }
}

pub fn stage_length(p: &SimParams, i: usize) -> f64 {
    match i {
        0 => p.s1_length,
        1 => p.s2_length,
        2 => p.s3_length,
        _ => 0.0,
    }
}

pub fn stage_diameter(p: &SimParams, i: usize) -> f64 {
    match i {
        0 => p.s1_diameter,
        1 => p.s2_diameter,
        2 => p.s3_diameter,
        _ => 0.0,
    }
}

pub fn stage_ignition_delay(p: &SimParams, i: usize) -> f64 {
    match i {
        0 => 0.0,
        1 => p.s2_ignition_delay,
        2 => p.s3_ignition_delay,
        _ => 0.0,
    }
}

/// `F = max(0, throttle * thrust_vac - p_atm * exit_area)`, `mdot = throttle * thrust_vac / (isp_vac * g0)`.
pub fn thrust_and_mdot(p: &SimParams, stage: usize, throttle: f64, p_atm: f64) -> (f64, f64) {
    if stage > 2 || throttle <= 0.0 || !throttle.is_finite() {
        return (0.0, 0.0);
    }
    let thr = throttle.clamp(0.0, 1.0);
    let tv = stage_thrust_vac(p, stage);
    let area = stage_exit_area(p, stage);
    let f = (thr * tv - p_atm * area).max(0.0);
    let isp = stage_isp_vac(p, stage);
    if f <= 0.0 || f.is_nan() || tv <= 0.0 || isp <= 0.0 {
        return (0.0, 0.0);
    }
    let mdot = thr * tv / (isp * G0);
    (f, mdot)
}

/// Thrust direction in body frame for gimbal angles (pitch about +Y, yaw about +Z).
pub fn gimbal_dir(pitch: f64, yaw: f64) -> Vec3 {
    let (sp, cp) = pitch.sin_cos();
    let (sy, cy) = yaw.sin_cos();
    Vec3::new(cp * cy, cp * sy, -sp).normalized()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn thrust_and_mdot_closure() {
        let p = SimParams::default();
        let (f, mdot) = thrust_and_mdot(&p, 0, 1.0, 101325.0);
        let expect = 8227000.0 - 101325.0 * 3.7;
        assert!((f - expect).abs() < 1e-6);
        let expect_mdot = 8227000.0 / (311.0 * G0);
        assert!((mdot - expect_mdot).abs() < 1e-9);
        let (f0, m0) = thrust_and_mdot(&p, 0, 0.0, 101325.0);
        assert_eq!((f0, m0), (0.0, 0.0));
        let (fv, mv) = thrust_and_mdot(&p, 0, 1.0, 0.0);
        assert!((fv - 8227000.0).abs() < 1e-6 && mv > 0.0);
    }

    #[test]
    fn gimbal_zero_and_axes() {
        let d0 = gimbal_dir(0.0, 0.0);
        assert!((d0 - Vec3::new(1.0, 0.0, 0.0)).norm() < 1e-12);
        let d = gimbal_dir(0.1, 0.2);
        assert!((d.norm() - 1.0).abs() < 1e-12);
        assert!(d.z < 0.0 && d.y > 0.0);
    }
}
