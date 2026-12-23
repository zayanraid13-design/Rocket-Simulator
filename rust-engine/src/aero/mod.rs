//! Compressible aero tables, aerodynamic forces, damping, heat flux. Owner: Worker 2.


use crate::environment::Atmos;
use crate::frames;
use crate::{Quat, SimParams, Vec3, HEAT_K};

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct AeroResult {
    pub drag_n: f64,
    pub lift_n: f64,
    /// Force in body frame (origin at active-stack CoM).
    pub force_b: Vec3,
    /// Moment about CoM in body frame (includes aerodynamic damping).
    pub torque_b: Vec3,
    pub q_dyn: f64,
    pub mach: f64,
    pub alpha: f64,
    pub beta: f64,
    pub heat_flux: f64,
}

mod tables;
#[cfg(test)]
mod tests;

pub use tables::{cd_coeff, cl_coeff, cm_coeff};
/// Evaluate aero forces/moments at the current state.
/// `x_cp` and `x_com` are measured from the active stack base along body +X.
/// `v_air_i` is the air-relative velocity in ECI. `q` is `q_(I<-B)`.
#[allow(clippy::too_many_arguments)]
pub fn evaluate(
    _t: f64,
    _r_i: Vec3,
    _v_i: Vec3,
    q: Quat,
    omega_b: Vec3,
    x_cp: f64,
    x_com: f64,
    p: &SimParams,
    atmos: &Atmos,
    v_air_i: Vec3,
) -> AeroResult {
    let v_mag = v_air_i.norm();
    let v_b = frames::eci_to_body(q, v_air_i);
    let sound = atmos.sound_speed;
    let mach = if v_mag > 1e-9 && sound > 1e-9 { v_mag / sound } else { 0.0 };
    let u = v_b.x;
    let w = v_b.z;
    let alpha = if v_mag > 1e-9 { w.atan2(u) } else { 0.0 };
    let beta = if v_mag > 1e-9 {
        (v_b.y / v_mag).clamp(-1.0, 1.0).asin()
    } else {
        0.0
    };

    let rho = if atmos.rho.is_finite() { atmos.rho.max(0.0) } else { 0.0 };
    if rho <= 0.0 || v_mag < 1e-9 {
        return AeroResult { mach, alpha, beta, ..AeroResult::default() };
    }

    let q_dyn = 0.5 * rho * v_mag * v_mag;
    let area = p.ref_area.max(0.0);
    let length = p.ref_length.max(0.0);
    let cl = cl_coeff(mach, alpha, p);
    let cd = cd_coeff(mach, alpha, p);
    let cm = cm_coeff(mach, alpha, p);

    // Drag opposite air-relative velocity.
    let drag_mag = q_dyn * area * cd;
    let f_drag = v_b.scale(-drag_mag / v_mag);

    // Normal (lift) force perpendicular to velocity in the body x-z plane, opposing crossflow.
    let mut n_dir = Vec3::new(v_b.z, 0.0, -v_b.x);
    let n_dir_norm = n_dir.norm();
    if n_dir_norm > 1e-12 {
        n_dir = n_dir.scale(1.0 / n_dir_norm);
    } else {
        n_dir = Vec3::zero();
    }
    let normal_mag = q_dyn * area * cl;
    let f_normal = n_dir.scale(normal_mag);

    // Moment arm from CoM to CoP along body +X, plus residual pitch moment and damping.
    let arm = Vec3::new(x_cp - x_com, 0.0, 0.0);
    let mut torque = arm.cross(f_normal);
    torque.y += q_dyn * area * length * cm;
    if v_mag >= 0.5 {
        let damp = -0.5 * rho * v_mag * area * length * length;
        torque = torque + Vec3::new(0.05 * damp * omega_b.x, 0.6 * damp * omega_b.y, 0.6 * damp * omega_b.z);
    }

    let force_b = f_drag + f_normal;
    let heat_flux = HEAT_K * rho.sqrt() * v_mag * v_mag * v_mag;
    let res = AeroResult {
        drag_n: drag_mag.abs(),
        lift_n: normal_mag.abs(),
        force_b,
        torque_b: torque,
        q_dyn,
        mach,
        alpha,
        beta,
        heat_flux,
    };
    if res.force_b.is_finite()
        && res.torque_b.is_finite()
        && res.q_dyn.is_finite()
        && res.mach.is_finite()
        && res.alpha.is_finite()
        && res.beta.is_finite()
        && res.heat_flux.is_finite()
        && res.drag_n.is_finite()
        && res.lift_n.is_finite()
    {
        res
    } else {
        AeroResult { mach: if mach.is_finite() { mach } else { 0.0 }, ..AeroResult::default() }
    }
}
