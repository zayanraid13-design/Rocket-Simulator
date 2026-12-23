use rocket_sim::environment::orbit_elements;
use rocket_sim::{Vec3, MU, RE};

fn two_body(r: Vec3, _v: Vec3) -> Vec3 {
    let rn = r.norm();
    r.scale(-MU / (rn * rn * rn))
}

fn rk4_step(r: &mut Vec3, v: &mut Vec3, dt: f64) {
    let k1r = *v;
    let k1v = two_body(*r, *v);
    let k2r = *v + k1v.scale(0.5 * dt);
    let k2v = two_body(*r + k1r.scale(0.5 * dt), *v + k1v.scale(0.5 * dt));
    let k3r = *v + k2v.scale(0.5 * dt);
    let k3v = two_body(*r + k2r.scale(0.5 * dt), *v + k2v.scale(0.5 * dt));
    let k4r = *v + k3v.scale(dt);
    let k4v = two_body(*r + k3r.scale(dt), *v + k3v.scale(dt));
    *r = *r + (k1r + k2r.scale(2.0) + k3r.scale(2.0) + k4r).scale(dt / 6.0);
    *v = *v + (k1v + k2v.scale(2.0) + k3v.scale(2.0) + k4v).scale(dt / 6.0);
}

#[test]
fn hohmann_dv_and_apsides() {
    let r1 = RE + 200_000.0;
    let r2 = RE + 2_000_000.0;
    let a_t = 0.5 * (r1 + r2);
    let v_c1 = (MU / r1).sqrt();
    let v_c2 = (MU / r2).sqrt();
    // Vis-viva at transfer perigee and apogee
    let v_p = (MU * (2.0 / r1 - 1.0 / a_t)).sqrt();
    let v_a = (MU * (2.0 / r2 - 1.0 / a_t)).sqrt();
    let dv1 = v_p - v_c1;
    let dv2 = v_c2 - v_a;
    let dv1_closed = (MU / r1).sqrt() * ((2.0 * r2 / (r1 + r2)).sqrt() - 1.0);
    let dv2_closed = (MU / r2).sqrt() * (1.0 - (2.0 * r1 / (r1 + r2)).sqrt());
    let e1 = (dv1 - dv1_closed).abs() / dv1_closed;
    let e2 = (dv2 - dv2_closed).abs() / dv2_closed;
    assert!(e1 < 1e-6, "dv1 rel err {e1:e}");
    assert!(e2 < 1e-6, "dv2 rel err {e2:e}");
    assert!(dv1 > 0.0 && dv2 > 0.0);

    // Osculating elements at transfer perigee
    let ob = orbit_elements(Vec3::new(r1, 0.0, 0.0), Vec3::new(0.0, v_p, 0.0));
    let peri_alt = r1 - RE;
    let apo_alt = r2 - RE;
    let e_peri = (ob.periapsis_alt - peri_alt).abs() / peri_alt;
    let e_apo = (ob.apoapsis_alt - apo_alt).abs() / apo_alt;
    assert!(e_peri < 1e-3, "periapsis error {e_peri:e}");
    assert!(e_apo < 1e-3, "apoapsis error {e_apo:e}");
    assert!((ob.ecc - (r2 - r1) / (r2 + r1)).abs() < 1e-9);

    // Propagate to apogee and check radius (apsis error < 1e-3 relative).
    let mut r = Vec3::new(r1, 0.0, 0.0);
    let mut v = Vec3::new(0.0, v_p, 0.0);
    let half_period = std::f64::consts::PI * (a_t.powi(3) / MU).sqrt();
    let dt = 1.0;
    let steps = (half_period / dt).ceil() as usize;
    let mut rmax = 0.0_f64;
    for _ in 0..steps {
        rk4_step(&mut r, &mut v, dt);
        rmax = rmax.max(r.norm());
    }
    let apsis_err = (rmax - r2).abs() / r2;
    assert!(apsis_err < 1e-3, "propagated apogee error {apsis_err:e}");
}
