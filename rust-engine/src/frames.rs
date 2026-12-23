//! Frames, quaternion kinematics, geodetic conversion, pad state. Owner: Worker 2.
use crate::{Quat, SimParams, SimState, Vec3, E2_WGS84, OMEGA_E, RE};
/// Active rotation of `v` about +Z by `theta` (rad).
pub fn rot_z(theta: f64, v: Vec3) -> Vec3 {
    let (s, c) = theta.sin_cos();
    Vec3::new(c * v.x - s * v.y, s * v.x + c * v.y, v.z)
}
pub fn theta_of(t: f64) -> f64 {
    OMEGA_E * t
}
/// ECI -> ECEF: `r_E = Rz(-omega_E t) r_I`.
pub fn eci_to_ecef(t: f64, r_i: Vec3) -> Vec3 {
    rot_z(-theta_of(t), r_i)
}
/// ECEF -> ECI: `r_I = Rz(omega_E t) r_E`.
pub fn ecef_to_eci(t: f64, r_e: Vec3) -> Vec3 {
    rot_z(theta_of(t), r_e)
}
/// WGS-84 geodetic `(lat_deg, lon_deg, alt_m)` -> ECEF.
pub fn geodetic_to_ecef(lat_deg: f64, lon_deg: f64, alt_m: f64) -> Vec3 {
    let lat = lat_deg.to_radians();
    let lon = lon_deg.to_radians();
    let (slat, clat) = lat.sin_cos();
    let (slon, clon) = lon.sin_cos();
    let n = RE / (1.0 - E2_WGS84 * slat * slat).sqrt();
    Vec3::new(
        (n + alt_m) * clat * clon,
        (n + alt_m) * clat * slon,
        (n * (1.0 - E2_WGS84) + alt_m) * slat,
    )
}
/// ECEF -> WGS-84 geodetic `(lat_deg, lon_deg, alt_m)` (Bowring, 5 passes).
pub fn ecef_to_geodetic(r_e: Vec3) -> (f64, f64, f64) {
    let a = RE;
    let b = a * (1.0 - crate::F_WGS84);
    let e2 = E2_WGS84;
    let ep2 = e2 / (1.0 - e2);
    let p = (r_e.x * r_e.x + r_e.y * r_e.y).sqrt();
    let lon = r_e.y.atan2(r_e.x);
    if p < 1e-9 {
        let lat = if r_e.z >= 0.0 { 90.0 } else { -90.0 };
        let alt = r_e.z.abs() - b;
        return (lat, lon.to_degrees(), alt);
    }
    let _ = (b, ep2);
    // Bowring-style fixed-point iteration; converges to machine precision in a few passes.
    let mut lat = r_e.z.atan2(p * (1.0 - e2));
    for _ in 0..5 {
        let slat = lat.sin();
        let n = a / (1.0 - e2 * slat * slat).sqrt();
        let next = (r_e.z + e2 * n * slat).atan2(p);
        if next == lat {
            break;
        }
        lat = next;
    }
    let slat = lat.sin();
    let clat = lat.cos();
    let n = a / (1.0 - e2 * slat * slat).sqrt();
    let alt = if clat.abs() > 1e-9 {
        p / clat - n
    } else {
        r_e.z / slat - n * (1.0 - e2)
    };
    (lat.to_degrees(), lon.to_degrees(), alt)
}
/// Geodetic altitude only; same arithmetic as the third value of `ecef_to_geodetic`.
pub fn geodetic_alt(r_e: Vec3) -> f64 {
    let a = RE;
    let b = a * (1.0 - crate::F_WGS84);
    let e2 = E2_WGS84;
    let p = (r_e.x * r_e.x + r_e.y * r_e.y).sqrt();
    if p < 1e-9 {
        return r_e.z.abs() - b;
    }
    let mut lat = r_e.z.atan2(p * (1.0 - e2));
    for _ in 0..5 {
        let slat = lat.sin();
        let n = a / (1.0 - e2 * slat * slat).sqrt();
        let next = (r_e.z + e2 * n * slat).atan2(p);
        if next == lat {
            break;
        }
        lat = next;
    }
    let slat = lat.sin();
    let clat = lat.cos();
    let n = a / (1.0 - e2 * slat * slat).sqrt();
    if clat.abs() > 1e-9 {
        p / clat - n
    } else {
        r_e.z / slat - n * (1.0 - e2)
    }
}
pub fn pad_ecef(p: &SimParams) -> Vec3 {
    geodetic_to_ecef(p.launch_lat, p.launch_lon, p.launch_alt)
}
/// Local ENU basis at geodetic lat/lon in ECEF: `(east, north, up)`.
pub fn enu_basis_ecef(lat_deg: f64, lon_deg: f64) -> (Vec3, Vec3, Vec3) {
    let lat = lat_deg.to_radians();
    let lon = lon_deg.to_radians();
    let (slat, clat) = lat.sin_cos();
    let (slon, clon) = lon.sin_cos();
    let east = Vec3::new(-slon, clon, 0.0);
    let north = Vec3::new(-slat * clon, -slat * slon, clat);
    let up = Vec3::new(clat * clon, clat * slon, slat);
    (east, north, up)
}
/// WGS-84 geodetic normal in ECEF at position `r_e` (gradient of the ellipsoid).
pub fn up_ecef(r_e: Vec3) -> Vec3 {
    Vec3::new(r_e.x, r_e.y, r_e.z / (1.0 - E2_WGS84)).normalized()
}
/// Pad state at t = 0: at rest on pad, body +X = geodetic up, body +Z = horizontal azimuth, +Y = Z x X.
pub fn initial_state(p: &SimParams) -> SimState {
    let r_i = pad_ecef(p);
    let v_i = Vec3::new(0.0, 0.0, OMEGA_E).cross(r_i);
    let (east, north, up) = enu_basis_ecef(p.launch_lat, p.launch_lon);
    let az = p.launch_azimuth.to_radians();
    let z_b = north.scale(az.cos()) + east.scale(az.sin());
    let q = q_from_axes(up, z_b);
    SimState {
        t: 0.0,
        r_i,
        v_i,
        q,
        omega_b: Vec3::zero(),
        m_prop: [p.s1_prop_mass, p.s2_prop_mass, p.s3_prop_mass, 0.0],
    }
}
/// `qdot = 0.5 * q (x) (0, omega_B)`.
pub fn qdot(q: Quat, omega_b: Vec3) -> Quat {
    let pure = Quat::new(0.0, omega_b.x, omega_b.y, omega_b.z);
    let d = q.mul(pure);
    Quat::new(0.5 * d.w, 0.5 * d.x, 0.5 * d.y, 0.5 * d.z)
}
/// Build `q_(I<-B)` from body axes expressed in inertial: body +X = `x_i`, body +Z near `z_hint_i`.
pub fn q_from_axes(x_i: Vec3, z_hint_i: Vec3) -> Quat {
    let x = x_i.normalized();
    let mut z = z_hint_i - x.scale(z_hint_i.dot(x));
    if z.norm() < 1e-12 {
        let fallback = if x.x.abs() < 0.9 {
            Vec3::new(1.0, 0.0, 0.0)
        } else {
            Vec3::new(0.0, 1.0, 0.0)
        };
        z = fallback - x.scale(fallback.dot(x));
    }
    let z = z.normalized();
    let y = z.cross(x);
    // Rotation matrix columns are the body axes in inertial coordinates.
    let m00 = x.x;
    let m10 = x.y;
    let m20 = x.z;
    let m01 = y.x;
    let m11 = y.y;
    let m21 = y.z;
    let m02 = z.x;
    let m12 = z.y;
    let m22 = z.z;
    let trace = m00 + m11 + m22;
    let q = if trace > 0.0 {
        let s = (trace + 1.0).sqrt() * 2.0;
        Quat::new(0.25 * s, (m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s)
    } else if m00 > m11 && m00 > m22 {
        let s = (1.0 + m00 - m11 - m22).sqrt() * 2.0;
        Quat::new((m21 - m12) / s, 0.25 * s, (m01 + m10) / s, (m02 + m20) / s)
    } else if m11 > m22 {
        let s = (1.0 + m11 - m00 - m22).sqrt() * 2.0;
        Quat::new((m02 - m20) / s, (m01 + m10) / s, 0.25 * s, (m12 + m21) / s)
    } else {
        let s = (1.0 + m22 - m00 - m11).sqrt() * 2.0;
        Quat::new((m10 - m01) / s, (m02 + m20) / s, (m12 + m21) / s, 0.25 * s)
    };
    q.normalized()
}
pub fn body_to_eci(q: Quat, v_b: Vec3) -> Vec3 {
    q.rotate(v_b)
}
pub fn eci_to_body(q: Quat, v_i: Vec3) -> Vec3 {
    q.rotate_inv(v_i)
}
/// R6 tilt: `acos(clamp((R_(I<-B) e_x) . u_up_I, -1, 1))`.
pub fn tilt_rad(q: Quat, r_i: Vec3, t: f64) -> f64 {
    let r_e = eci_to_ecef(t, r_i);
    let u_up_e = up_ecef(r_e);
    let u_up_i = ecef_to_eci(t, u_up_e);
    let body_x_i = body_to_eci(q, Vec3::new(1.0, 0.0, 0.0));
    body_x_i.dot(u_up_i).clamp(-1.0, 1.0).acos()
}
/// Downrange surface arc from launch site (m).
pub fn downrange(t: f64, r_i: Vec3, p: &SimParams) -> f64 {
    let r_pad = pad_ecef(p);
    let r_e = eci_to_ecef(t, r_i);
    let c = r_pad.normalized().dot(r_e.normalized()).clamp(-1.0, 1.0);
    c.acos() * RE
}
/// R25/R6 landing metrics at time t: `(v_v, v_h, miss, tilt_rad)`.
/// `v_v = v_E . u_up_E`, `v_h = |v_E - v_v u_up_E|`, `miss` = pad miss per R25.
pub fn landing_metrics(t: f64, r_i: Vec3, v_i: Vec3, q: Quat, p: &SimParams) -> (f64, f64, f64, f64) {
    let r_e = eci_to_ecef(t, r_i);
    let omega_cross_r = Vec3::new(0.0, 0.0, OMEGA_E).cross(r_e);
    let v_e = eci_to_ecef(t, v_i) - omega_cross_r;
    let u_up_e = up_ecef(r_e);
    let v_v = v_e.dot(u_up_e);
    let v_h = (v_e - u_up_e.scale(v_v)).norm();
    let r_pad = pad_ecef(p);
    let (_, _, u_pad) = enu_basis_ecef(p.launch_lat, p.launch_lon);
    let dr = r_e - r_pad;
    let miss = (dr - u_pad.scale(dr.dot(u_pad))).norm();
    let tilt = tilt_rad(q, r_i, t);
    (v_v, v_h, miss, tilt)
}
#[cfg(test)]
mod tests {
    use super::*;
    fn test_params() -> SimParams {
        SimParams::default()
    }
    #[test]
    fn geodetic_roundtrip() {
        for &(lat, lon, alt) in &[
            (28.5, -80.6, 0.0),
            (-33.9, 151.2, 1200.0),
            (51.6, 0.0, 400000.0),
            (0.0, 0.0, 0.0),
            (89.0, 179.0, 50.0),
        ] {
            let r = geodetic_to_ecef(lat, lon, alt);
            let (la, lo, al) = ecef_to_geodetic(r);
            assert!((la - lat).abs() < 1e-9, "lat {la} vs {lat}");
            assert!((lo - lon).abs() < 1e-9, "lon {lo} vs {lon}");
            assert!((al - alt).abs() < 1e-6, "alt {al} vs {alt}");
        }
    }
    #[test]
    fn eci_ecef_roundtrip() {
        let r = Vec3::new(6500000.0, 1200000.0, -800000.0);
        for &t in &[0.0, 123.4, 3600.0] {
            let back = ecef_to_eci(t, eci_to_ecef(t, r));
            assert!((back - r).norm() < 1e-6);
        }
    }
    #[test]
    fn pad_state_at_rest_vertical() {
        let p = test_params();
        let s = initial_state(&p);
        assert!((s.q.norm() - 1.0).abs() < 1e-12);
        let omega_cross_r = Vec3::new(0.0, 0.0, OMEGA_E).cross(s.r_i);
        assert!((s.v_i - omega_cross_r).norm() < 1e-6);
        let up = up_ecef(s.r_i);
        let bx = body_to_eci(s.q, Vec3::new(1.0, 0.0, 0.0));
        assert!((bx - up).norm() < 1e-9);
        let bz = body_to_eci(s.q, Vec3::new(0.0, 0.0, 1.0));
        assert!(bz.dot(up).abs() < 1e-9);
        assert!(tilt_rad(s.q, s.r_i, 0.0).abs() < 1e-9);
        let (vv, vh, miss, tilt) = landing_metrics(0.0, s.r_i, s.v_i, s.q, &p);
        assert!(vv.abs() < 1e-9 && vh < 1e-9 && miss < 1e-6 && tilt < 1e-9);
        assert!(downrange(0.0, s.r_i, &p) < 1e-6);
    }
    #[test]
    fn qdot_orthogonal_to_q() {
        let q = Quat::new(0.8, 0.1, 0.4, 0.3).normalized();
        let w = Vec3::new(0.05, -0.1, 0.2);
        let d = qdot(q, w);
        let dot = q.w * d.w + q.x * d.x + q.y * d.y + q.z * d.z;
        assert!(dot.abs() < 1e-12);
    }
}
