use rocket_sim::environment::atmosphere;

fn rel(got: f64, expected: f64) -> f64 {
    (got - expected).abs() / expected.abs()
}

#[test]
fn us76_lower_atmosphere_spots() {
    // US76 at geometric altitude (km): (z, T K, P Pa, rho kg/m^3).
    let spots = [
        (0.0, 288.15, 101325.0, 1.225000),
        (11.0, 216.7735, 22699.94, 0.3648014),
        (20.0, 216.6500, 5529.305, 0.08890987),
        (32.0, 228.4897, 889.0633, 0.01355514),
        (47.0, 269.6841, 115.8510, 0.001496519),
        (51.0, 270.6500, 70.45798, 0.0009069018),
        (71.0, 216.8459, 4.479555, 0.00007196506),
        (86.0, 186.9460, 0.3733805, 0.000006957825),
    ];
    for (h_km, t_k, p_pa, rho) in spots {
        let a = atmosphere(h_km * 1000.0);
        assert!(rel(a.temp, t_k) < 2e-3, "T at {h_km} km: {} vs {t_k}", a.temp);
        assert!(rel(a.pressure, p_pa) < 2e-3, "P at {h_km} km: {} vs {p_pa}", a.pressure);
        assert!(rel(a.rho, rho) < 2e-3, "rho at {h_km} km: {} vs {rho}", a.rho);
        let sound = (1.4 * 287.05287 * a.temp).sqrt();
        assert!(rel(a.sound_speed, sound) < 1e-6, "a at {h_km} km");
    }
}

#[test]
fn us76_upper_atmosphere_extension() {
    let spots = [
        (100_000.0, 195.1, 5.604e-7),
        (200_000.0, 854.6, 2.541e-10),
        (1_000_000.0, 1000.0, 3.6e-15),
    ];
    for (h, t_k, rho) in spots {
        let a = atmosphere(h);
        assert!(rel(a.temp, t_k) < 0.05, "T at {h} m: {} vs {t_k}", a.temp);
        assert!(rel(a.rho, rho) < 0.05, "rho at {h} m: {} vs {rho}", a.rho);
        let p_expected = a.rho * 287.05287 * a.temp;
        assert!(rel(a.pressure, p_expected) < 1e-6, "p = rho R T at {h} m");
    }
}

#[test]
fn us76_clamps_and_continuity() {
    let sea = atmosphere(0.0);
    let below = atmosphere(-500.0);
    assert_eq!(sea.temp, below.temp);
    assert_eq!(sea.rho, below.rho);
    let above = atmosphere(2_000_000.0);
    assert_eq!(above.rho, 0.0);
    assert_eq!(above.temp, 1000.0);
    // 86 km joins the extension smoothly
    let a = atmosphere(86_000.0);
    let b = atmosphere(86_001.0);
    assert!(rel(a.temp, b.temp) < 1e-2);
    assert!(rel(a.rho, b.rho) < 1e-2);
}
