use rocket_sim::environment::gravity;
use rocket_sim::{Vec3, G0, J2, MU, RE, OMEGA_E};

fn accel_two_body(r: Vec3) -> Vec3 {
    let rn = r.norm();
    r.scale(-MU / (rn * rn * rn))
}

fn rk4_step(r: &mut Vec3, v: &mut Vec3, dt: f64, accel: fn(Vec3) -> Vec3) {
    let k1r = *v;
    let k1v = accel(*r);
    let k2r = *v + k1v.scale(0.5 * dt);
    let k2v = accel(*r + k1r.scale(0.5 * dt));
    let k3r = *v + k2v.scale(0.5 * dt);
    let k3v = accel(*r + k2r.scale(0.5 * dt));
    let k4r = *v + k3v.scale(dt);
    let k4v = accel(*r + k3r.scale(dt));
    *r = *r + (k1r + k2r.scale(2.0) + k3r.scale(2.0) + k4r).scale(dt / 6.0);
    *v = *v + (k1v + k2v.scale(2.0) + k3v.scale(2.0) + k4v).scale(dt / 6.0);
}

fn energy(r: Vec3, v: Vec3) -> f64 {
    0.5 * v.norm2() - MU / r.norm()
}

#[test]
fn kepler_energy_and_angular_momentum_drift() {
    let r_mag = RE + 200_000.0;
    let v_circ = (MU / r_mag).sqrt();
    let mut r = Vec3::new(r_mag, 0.0, 0.0);
    let mut v = Vec3::new(0.0, v_circ, 0.0);
    let period = 2.0 * std::f64::consts::PI * (r_mag.powi(3) / MU).sqrt();
    let e0 = energy(r, v);
    let h0 = r.cross(v).norm();
    let dt = 1.0;
    let steps = (10.0 * period / dt).ceil() as usize;
    for _ in 0..steps {
        rk4_step(&mut r, &mut v, dt, accel_two_body);
    }
    let e1 = energy(r, v);
    let h1 = r.cross(v).norm();
    let de = (e1 - e0).abs() / e0.abs();
    let dh = (h1 - h0).abs() / h0;
    assert!(de < 1e-6, "energy relative drift {de:e} over 10 orbits");
    assert!(dh < 1e-8, "|h| relative drift {dh:e} over 10 orbits");
}

#[test]
fn j2_nodal_precession_matches_secular_rate() {
    let a = 7_000_000.0;
    let inc = 51.6_f64.to_radians();
    let vc = (MU / a).sqrt();
    let mut r = Vec3::new(a, 0.0, 0.0);
    let mut v = Vec3::new(0.0, vc * inc.cos(), vc * inc.sin());
    let n = (MU / a.powi(3)).sqrt();
    let period = 2.0 * std::f64::consts::PI / n;
    let dt = 2.0;
    let orbits = 20.0;
    let steps = (orbits * period / dt).ceil() as usize;
    let mut total = 0.0_f64;
    let raan_of = |r: Vec3, v: Vec3| -> f64 {
        let h = r.cross(v);
        // Node vector n = k x h = (-h_y, h_x, 0)
        h.x.atan2(-h.y)
    };
    let mut prev_raan = raan_of(r, v);
    for _ in 0..steps {
        rk4_step(&mut r, &mut v, dt, gravity);
        let raan = raan_of(r, v);
        let mut d = raan - prev_raan;
        while d > std::f64::consts::PI {
            d -= 2.0 * std::f64::consts::PI;
        }
        while d < -std::f64::consts::PI {
            d += 2.0 * std::f64::consts::PI;
        }
        total += d;
        prev_raan = raan;
    }
    let t_total = steps as f64 * dt;
    let measured_rate = total / t_total;
    let secular = -1.5 * J2 * n * (RE / a).powi(2) * inc.cos();
    let rel = (measured_rate - secular).abs() / secular.abs();
    assert!(
        rel < 0.02,
        "J2 nodal precession rel err {rel:e}: measured {measured_rate:e}, secular {secular:e}"
    );
    // Sanity: constants are not unused and rate is negative for prograde.
    assert!(secular < 0.0 && G0 > 0.0 && OMEGA_E > 0.0);
}

#[test]
fn j2_perturbation_is_small_at_leo() {
    let r = Vec3::new(RE + 300_000.0, 0.0, 0.0);
    let g0 = accel_two_body(r).norm();
    let gj = gravity(r).norm();
    let rel = (gj - g0).abs() / g0;
    assert!(rel > 1e-5 && rel < 5e-3, "J2 small perturbation rel {rel:e}");
}
