//! Osculating two-body orbit elements.

use super::*;

pub struct OrbitElements {
    pub energy: f64,
    pub h_mag: f64,
    pub ecc: f64,
    pub inc: f64,
    pub sma: f64,
    pub apoapsis_alt: f64,
    pub periapsis_alt: f64,
}

/// Osculating two-body elements; unbound values use `NA`.
pub fn orbit_elements(r_i: Vec3, v_i: Vec3) -> OrbitElements {
    let r = r_i.norm();
    let v2 = v_i.norm2();
    let energy = 0.5 * v2 - MU / r;
    let h = r_i.cross(v_i);
    let h_mag = h.norm();
    let e_vec = v_i.cross(h).scale(1.0 / MU) - r_i.scale(1.0 / r);
    let ecc = e_vec.norm();
    let inc = if h_mag > 1e-12 {
        (h.z / h_mag).clamp(-1.0, 1.0).acos()
    } else {
        0.0
    };
    let bound = energy < 0.0 && ecc < 1.0;
    let (sma, apo, peri) = if bound {
        let a = -MU / (2.0 * energy);
        let p = h_mag * h_mag / MU;
        let r_p = p / (1.0 + ecc);
        let r_a = p / (1.0 - ecc);
        (a, r_a - RE, r_p - RE)
    } else {
        (NA, NA, NA)
    };
    OrbitElements {
        energy,
        h_mag,
        ecc,
        inc,
        sma,
        apoapsis_alt: apo,
        periapsis_alt: peri,
    }
}

/// Apoapsis and periapsis altitudes; same arithmetic as `orbit_elements`, skips inclination/SMA.
pub fn apsides(r_i: Vec3, v_i: Vec3) -> (f64, f64) {
    let r = r_i.norm();
    let v2 = v_i.norm2();
    let energy = 0.5 * v2 - MU / r;
    let h = r_i.cross(v_i);
    let h_mag = h.norm();
    let e_vec = v_i.cross(h).scale(1.0 / MU) - r_i.scale(1.0 / r);
    let ecc = e_vec.norm();
    if energy < 0.0 && ecc < 1.0 {
        let p = h_mag * h_mag / MU;
        (p / (1.0 - ecc) - RE, p / (1.0 + ecc) - RE)
    } else {
        (NA, NA)
    }
}

/// Periapsis altitude only; same arithmetic as `orbit_elements(...).periapsis_alt`.
pub fn periapsis_alt(r_i: Vec3, v_i: Vec3) -> f64 {
    let r = r_i.norm();
    let v2 = v_i.norm2();
    let energy = 0.5 * v2 - MU / r;
    let h = r_i.cross(v_i);
    let h_mag = h.norm();
    let e_vec = v_i.cross(h).scale(1.0 / MU) - r_i.scale(1.0 / r);
    let ecc = e_vec.norm();
    if energy < 0.0 && ecc < 1.0 {
        let p = h_mag * h_mag / MU;
        p / (1.0 + ecc) - RE
    } else {
        NA
    }
}
