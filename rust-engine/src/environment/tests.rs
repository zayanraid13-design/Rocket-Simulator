//! Environment unit tests.

use super::*;

fn h_from_hp(hp_m: f64) -> f64 {
    R0 * hp_m / (R0 - hp_m)
}

#[test]
fn us76_layer_bases() {
    let cases = [
        (0.0, 288.15, 101325.0, 1.2250),
        (11000.0, 216.65, 22632.06, 0.363918),
        (20000.0, 216.65, 5474.889, 0.088035),
        (32000.0, 228.65, 868.0187, 0.013225),
        (47000.0, 270.65, 110.9063, 0.0014275),
        (51000.0, 270.65, 66.93887, 0.00086160),
        (71000.0, 214.65, 3.956420, 0.000064211),
    ];
    for (hp, t, p, rho) in cases {
        let a = atmosphere(h_from_hp(hp));
        assert!((a.temp - t).abs() / t < 2e-3, "T at {hp}: {}", a.temp);
        assert!((a.pressure - p).abs() / p < 2e-3, "P at {hp}: {}", a.pressure);
        assert!((a.rho - rho).abs() / rho < 2e-3, "rho at {hp}: {}", a.rho);
        let sa = (1.4 * R_AIR * a.temp).sqrt();
        assert!((a.sound_speed - sa).abs() < 1e-9);
    }
}

#[test]
fn us76_86km_and_upper() {
    let a86 = atmosphere(h_from_hp(84852.0));
    assert!((a86.rho - 6.958e-6).abs() / 6.958e-6 < 2e-3, "rho86 {}", a86.rho);
    let a100 = atmosphere(100_000.0);
    assert!((a100.temp - 195.1).abs() < 1e-9);
    assert!((a100.rho - 5.604e-7).abs() / 5.604e-7 < 1e-9);
    assert!((a100.pressure - a100.rho * R_AIR * a100.temp).abs() < 1e-12);
    let a200 = atmosphere(200_000.0);
    assert!((a200.rho - 2.541e-10).abs() / 2.541e-10 < 1e-9);
    let a1000 = atmosphere(1_000_000.0);
    assert!((a1000.rho - 3.6e-15).abs() / 3.6e-15 < 1e-9);
    let above = atmosphere(2_000_000.0);
    assert_eq!(above.rho, 0.0);
    assert_eq!(above.temp, 1000.0);
    let below = atmosphere(-500.0);
    let sea = atmosphere(0.0);
    assert_eq!(below, sea);
}

#[test]
fn us76_monotonic_density() {
    let mut prev = f64::INFINITY;
    let mut h = 0.0;
    while h <= 1_000_000.0 {
        let a = atmosphere(h);
        assert!(a.rho < prev, "rho not decreasing at {h}");
        prev = a.rho;
        h += 5000.0;
    }
}

#[test]
fn wind_direction_and_fade() {
    let p = SimParams {
        launch_lat: 0.0,
        launch_lon: 0.0,
        launch_alt: 0.0,
        wind_speed: 5.0,
        wind_dir: 270.0,
        wind_shear_index: 1.0,
        ..SimParams::default()
    };
    let r_pad = frames::pad_ecef(&p);
    let w = wind_ecef(0.0, r_pad, &p);
    // From 270 deg (west) blows toward east (+Y at lon 0 on equator).
    assert!((w.y - 5.0).abs() < 1e-9, "wind {:?}", w);
    assert!(w.x.abs() < 1e-9 && w.z.abs() < 1e-9);
    // Above 60 km wind is zero.
    let r_high = Vec3::new(r_pad.x + 70000.0, 0.0, 0.0);
    assert_eq!(wind_ecef(0.0, r_high, &p), Vec3::zero());
    // Calm air gives zero.
    let calm = SimParams { wind_speed: 0.0, ..p };
    assert_eq!(wind_ecef(0.0, r_pad, &calm), Vec3::zero());
}

#[test]
fn gravity_magnitude_and_direction() {
    let r = Vec3::new(RE, 0.0, 0.0);
    let g = gravity(r);
    assert!(g.x < 0.0 && g.y.abs() < 1e-12 && g.z.abs() < 1e-12);
    // Equatorial surface: mu/r^2 (9.7983) plus inward J2 (0.0159) = 9.8142.
    assert!((g.norm() - 9.8142).abs() < 0.01, "g {}", g.norm());
    let pole = Vec3::new(0.0, 0.0, RE * (1.0 - crate::F_WGS84));
    let gp = gravity(pole);
    assert!(gp.z < 0.0 && gp.x.abs() < 1e-12);
    // Northward J2 component is negative in the southern hemisphere.
    let south = Vec3::new(RE, 0.0, -RE * 0.2);
    let gs = gravity(south);
    assert!(gs.z > 0.0);
}

#[test]
fn orbit_elements_circular_and_escape() {
    let r = RE + 200_000.0;
    let vc = (MU / r).sqrt();
    let oe = orbit_elements(Vec3::new(r, 0.0, 0.0), Vec3::new(0.0, vc, 0.0));
    assert!(oe.ecc < 1e-9);
    assert!((oe.sma - r).abs() < 1e-3);
    assert!((oe.apoapsis_alt - 200_000.0).abs() < 1e-2);
    assert!((oe.periapsis_alt - 200_000.0).abs() < 1e-2);
    assert!(oe.inc.abs() < 1e-9);
    let vesc = (2.0 * MU / r).sqrt() * 1.1;
    let oe2 = orbit_elements(Vec3::new(r, 0.0, 0.0), Vec3::new(0.0, vesc, 0.0));
    assert_eq!(oe2.sma, NA);
    assert_eq!(oe2.apoapsis_alt, NA);
    assert_eq!(oe2.periapsis_alt, NA);
}
