//! US76 atmosphere, wind, gravity, air-relative velocity.

mod orbit;
#[cfg(test)]
mod tests;

pub use orbit::*;

use crate::frames;
use crate::{SimParams, Vec3, G0, J2, MU, NA, OMEGA_E, RE};

const R_AIR: f64 = 287.05287;
const R0: f64 = 6356766.0;

// US76 layers 0..84.852 km geopotential: base H (m), lapse (K/m), base T (K), base P (Pa).
const LAYER_H: [f64; 8] = [0.0, 11000.0, 20000.0, 32000.0, 47000.0, 51000.0, 71000.0, 84852.0];
const LAYER_L: [f64; 8] = [-0.0065, 0.0, 0.001, 0.0028, 0.0, -0.0028, -0.002, 0.0];
const LAYER_T: [f64; 8] = [288.15, 216.65, 216.65, 228.65, 270.65, 270.65, 214.65, 186.946];
const LAYER_P: [f64; 8] = [101325.0, 22632.06, 5474.889, 868.0187, 110.9063, 66.93887, 3.956420, 0.3733836];

// 86..1000 km geometric: altitude (km), T (K), rho (kg/m^3).
const UPPER_ALT_KM: [f64; 10] = [86.0, 90.0, 100.0, 110.0, 120.0, 150.0, 200.0, 300.0, 500.0, 1000.0];
const UPPER_T: [f64; 10] = [
    186.946, 186.867, 195.1, 240.0, 360.0, 634.39, 854.6, 976.01, 999.24, 1000.0,
];
const UPPER_RHO: [f64; 10] = [
    6.958e-6, 3.416e-6, 5.604e-7, 9.708e-8, 2.222e-8, 2.076e-9, 2.541e-10, 1.916e-11, 5.215e-13, 3.6e-15,
];

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Atmos {
    pub rho: f64,
    pub temp: f64,
    pub pressure: f64,
    pub sound_speed: f64,
}

/// US76 atmosphere for geodetic altitude `h_m`.
pub fn atmosphere(h_m: f64) -> Atmos {
    let h = if h_m.is_finite() { h_m.max(0.0) } else { 0.0 };
    if h > 1_000_000.0 {
        return Atmos {
            rho: 0.0,
            temp: 1000.0,
            pressure: 0.0,
            sound_speed: (1.4 * R_AIR * 1000.0).sqrt(),
        };
    }
    if h > 86_000.0 {
        let hk = h / 1000.0;
        let mut i = 0;
        while i + 1 < UPPER_ALT_KM.len() - 1 && hk > UPPER_ALT_KM[i + 1] {
            i += 1;
        }
        let f = ((hk - UPPER_ALT_KM[i]) / (UPPER_ALT_KM[i + 1] - UPPER_ALT_KM[i])).clamp(0.0, 1.0);
        let t = UPPER_T[i] + (UPPER_T[i + 1] - UPPER_T[i]) * f;
        let ln_rho = UPPER_RHO[i].ln() + (UPPER_RHO[i + 1].ln() - UPPER_RHO[i].ln()) * f;
        let rho = ln_rho.exp();
        return Atmos {
            rho,
            temp: t,
            pressure: rho * R_AIR * t,
            sound_speed: (1.4 * R_AIR * t).sqrt(),
        };
    }
    // Geopotential altitude.
    let hp = R0 * h / (R0 + h);
    let mut k = 0;
    while k + 1 < LAYER_H.len() && hp > LAYER_H[k + 1] {
        k += 1;
    }
    let dh = hp - LAYER_H[k];
    let lapse = LAYER_L[k];
    let (t, p) = if lapse.abs() < 1e-12 {
        (LAYER_T[k], LAYER_P[k] * (-G0 * dh / (R_AIR * LAYER_T[k])).exp())
    } else {
        let t = LAYER_T[k] + lapse * dh;
        let p = LAYER_P[k] * (t / LAYER_T[k]).powf(-G0 / (lapse * R_AIR));
        (t, p)
    };
    let rho = p / (R_AIR * t);
    Atmos {
        rho,
        temp: t,
        pressure: p,
        sound_speed: (1.4 * R_AIR * t).sqrt(),
    }
}

/// ECEF wind vector (m/s); R2 formula with fade 1 below 30 km, linear to 0 at 60 km.
pub fn wind_ecef(t: f64, r_i: Vec3, p: &SimParams) -> Vec3 {
    let r_e = frames::eci_to_ecef(t, r_i);
    let h = frames::geodetic_alt(r_e);
    wind_ecef_from_height(h, p)
}

/// Wind from an already computed geodetic altitude. Output equals `wind_ecef`.
pub fn wind_ecef_from_height(h: f64, p: &SimParams) -> Vec3 {
    let fade = if h < 30_000.0 {
        1.0
    } else if h < 60_000.0 {
        (60_000.0 - h) / 30_000.0
    } else {
        0.0
    };
    if fade <= 0.0 || !p.wind_speed.is_finite() {
        return Vec3::zero();
    }
    let v10 = p.wind_speed.max(0.0);
    let h_eff = h.max(10.0);
    let index = p.wind_shear_index.max(0.0);
    let vh = if index <= 0.0 {
        v10
    } else {
        (v10 * (h_eff / 10.0).powf(0.14 * index)).min(120.0)
    };
    let speed = vh * fade;
    let dir = p.wind_dir.to_radians();
    let east_comp = -dir.sin() * speed;
    let north_comp = -dir.cos() * speed;
    let (east, north, _) = frames::enu_basis_ecef(p.launch_lat, p.launch_lon);
    east.scale(east_comp) + north.scale(north_comp)
}

/// Inverse-square + J2 gravity acceleration in ECI.
pub fn gravity(r_i: Vec3) -> Vec3 {
    let r = r_i.norm();
    if r < 1e-6 || !r.is_finite() {
        return Vec3::zero();
    }
    let r2 = r * r;
    let r3 = r2 * r;
    let r5 = r3 * r2;
    let z2_over_r2 = (r_i.z * r_i.z) / r2;
    let base = r_i.scale(-MU / r3);
    let j2_factor = -1.5 * J2 * MU * RE * RE / r5;
    let j2 = Vec3::new(
        j2_factor * r_i.x * (1.0 - 5.0 * z2_over_r2),
        j2_factor * r_i.y * (1.0 - 5.0 * z2_over_r2),
        j2_factor * r_i.z * (3.0 - 5.0 * z2_over_r2),
    );
    base + j2
}

/// Air-relative velocity in ECI: `v_I - omega_E x r_I - Rz(theta) W_E`.
pub fn air_velocity_i(t: f64, r_i: Vec3, v_i: Vec3, p: &SimParams) -> Vec3 {
    let wind_e = wind_ecef(t, r_i, p);
    air_velocity_with_wind(t, r_i, v_i, wind_e)
}

/// Air velocity when the geodetic altitude is already known; avoids a repeat ECEF conversion.
pub fn air_velocity_at_height(t: f64, r_i: Vec3, v_i: Vec3, p: &SimParams, h: f64) -> Vec3 {
    let wind_e = wind_ecef_from_height(h, p);
    air_velocity_with_wind(t, r_i, v_i, wind_e)
}

/// Air velocity using precomputed sin/cos of Earth rotation for the wind rotation.
pub fn air_velocity_at_height_rot(
    r_i: Vec3, v_i: Vec3, p: &SimParams, h: f64, sin_t: f64, cos_t: f64,
) -> Vec3 {
    let wind_e = wind_ecef_from_height(h, p);
    let omega_cross_r = Vec3::new(-OMEGA_E * r_i.y, OMEGA_E * r_i.x, 0.0);
    if wind_e.x == 0.0 && wind_e.y == 0.0 && wind_e.z == 0.0 {
        return v_i - omega_cross_r;
    }
    let wind_i = Vec3::new(
        cos_t * wind_e.x - sin_t * wind_e.y,
        sin_t * wind_e.x + cos_t * wind_e.y,
        wind_e.z,
    );
    v_i - omega_cross_r - wind_i
}

fn air_velocity_with_wind(t: f64, r_i: Vec3, v_i: Vec3, wind_e: Vec3) -> Vec3 {
    let omega_cross_r = Vec3::new(-OMEGA_E * r_i.y, OMEGA_E * r_i.x, 0.0);
    if wind_e.x == 0.0 && wind_e.y == 0.0 && wind_e.z == 0.0 {
        return v_i - omega_cross_r;
    }
    let wind_i = frames::ecef_to_eci(t, wind_e);
    v_i - omega_cross_r - wind_i
}
