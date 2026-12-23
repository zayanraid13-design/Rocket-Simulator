//! Small frame, attitude and numeric helpers.

use super::*;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

pub(super) fn altitude(t: f64, r_i: Vec3) -> f64 {
    let r_e = frames::eci_to_ecef(t, r_i);
    let alt = frames::geodetic_alt(r_e);
    if alt.is_finite() {
        alt
    } else {
        r_i.norm() - RE
    }
}

pub(super) fn local_up_i(t: f64, r_i: Vec3) -> Vec3 {
    let r_e = frames::eci_to_ecef(t, r_i);
    let up_e = frames::up_ecef(r_e);
    frames::ecef_to_eci(t, up_e).normalized()
}

#[derive(Clone, Copy)]
pub(super) struct Rot {
    pub(super) s: f64,
    pub(super) c: f64,
}

pub(super) fn rot_apply(rot: Rot, v: Vec3) -> Vec3 {
    Vec3::new(rot.c * v.x - rot.s * v.y, rot.s * v.x + rot.c * v.y, v.z)
}

pub(super) fn launch_az_i(t: f64, p: &SimParams, up_e: Vec3, h_e: Vec3, rot: Rot) -> Vec3 {
    let up_i = rot_apply(rot, up_e).normalized();
    let h_i = rot_apply(rot, h_e);
    let horiz = h_i - up_i.scale(h_i.dot(up_i));
    let hn = horiz.norm();
    if hn > 1e-9 {
        horiz.scale(1.0 / hn)
    } else {
        local_up_i(t, frames::ecef_to_eci(t, frames::pad_ecef(p)))
    }
}

pub(super) fn desired_quat(x_des: Vec3, q_cur: Quat) -> Quat {
    let x = x_des.normalized();
    if x.norm2() < 0.5 {
        return q_cur;
    }
    let mut z_hint = q_cur.rotate(Vec3::new(0.0, 0.0, 1.0));
    if x.dot(z_hint).abs() > 0.98 {
        z_hint = q_cur.rotate(Vec3::new(0.0, 1.0, 0.0));
    }
    frames::q_from_axes(x, z_hint).normalized()
}

pub(super) fn finite_or(v: f64, fallback: f64) -> f64 {
    if v.is_finite() {
        v
    } else {
        fallback
    }
}

/// Unit horizontal direction from `v`, projected onto the plane normal to `up`.
pub(super) fn horizontal_dir(v: Vec3, up: Vec3) -> Vec3 {
    let h = v - up.scale(v.dot(up));
    if h.norm() > 1e-6 {
        h.normalized()
    } else {
        up
    }
}
