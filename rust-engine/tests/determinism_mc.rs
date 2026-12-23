#![allow(clippy::field_reassign_with_default)]
use rocket_sim::batch::{fnv1a_f64, run_monte_carlo, run_seed, splitmix64, splitmix64_next, Rng};
use rocket_sim::integrator::Sim;
use rocket_sim::{schema, SimParams, DT};

#[test]
fn splitmix64_vectors() {
    let mut state = 0_u64;
    let v0 = splitmix64_next(&mut state);
    let v1 = splitmix64_next(&mut state);
    let v2 = splitmix64_next(&mut state);
    let v3 = splitmix64_next(&mut state);
    assert_eq!(v0, 0xE220_A839_7B1D_CDAF);
    // Standard SplitMix64 sequence from state 0 (locked recurrence from the physics note).
    // Note: the plan lists different 2nd..4th values, which do not follow from the recurrence.
    assert_eq!(v1, 0x6E78_9E6A_A1B9_65F4);
    assert_eq!(v2, 0x06C4_5D18_8009_454F);
    assert_eq!(v3, 0xF88B_B8A8_724C_81EC);
    assert_eq!(splitmix64(1), 0x910A_2DEC_8902_5CC1);
    assert_eq!(splitmix64(0), 0xE220_A839_7B1D_CDAF);
    let mut st2 = 0_u64;
    assert_eq!(splitmix64_next(&mut st2), splitmix64(0));
    assert_eq!(run_seed(0, 1), splitmix64(0x9E37_79B9_7F4A_7C15));
    assert_eq!(run_seed(5, 0), splitmix64(5));
}

#[test]
fn rng_uniform_and_truncated_normal() {
    let mut rng = Rng::new(run_seed(0, 0));
    for _ in 0..1000 {
        let u = rng.uniform();
        assert!((0.0..=1.0).contains(&u));
    }
    let mut rng = Rng::new(run_seed(42, 0));
    let mut sum = 0.0;
    let n = 20_000;
    for _ in 0..n {
        let z = rng.normal_trunc();
        assert!(z.is_finite() && z.abs() <= 3.0, "truncated normal |z| <= 3");
        sum += z;
    }
    assert!((sum / n as f64).abs() < 0.05, "normal mean near 0");
}

fn fast_params() -> SimParams {
    let mut p = SimParams::default();
    // Modest single-stage vehicle on gravity-turn guidance; short flight.
    p.s1_prop_mass = 20_000.0;
    p.s1_dry_mass = 2_000.0;
    p.s1_thrust_vac = 350_000.0;
    p.s1_isp_vac = 300.0;
    p.s1_exit_area = 0.5;
    p.s1_restarts = 0.0;
    p.s2_prop_mass = 0.0;
    p.s2_dry_mass = 0.0;
    p.s2_thrust_vac = 0.0;
    p.payload_mass = 0.0;
    p.fairing_mass = 0.0;
    p.s1_diameter = 1.5;
    p.s1_length = 10.0;
    p.s1_dry_com = 4.0;
    p.s1_prop_com = 3.0;
    p.ref_area = 1.77;
    p.ref_length = 1.5;
    p.cp_offset = 7.5;
    p.guidance_mode = 1.0;
    p.wind_speed = 0.0;
    p
}

#[test]
fn monte_carlo_is_bit_identical_for_same_seed() {
    let p = fast_params();
    let a = run_monte_carlo(&p, 2, 12345);
    let b = run_monte_carlo(&p, 2, 12345);
    assert_eq!(a.len(), 2);
    assert_eq!(a, b, "same params and seed must give identical rows");
    let mut flat_a = Vec::new();
    let mut flat_b = Vec::new();
    for row in &a {
        assert_eq!(row.len(), 16);
        assert_eq!(row[15], 0.0, "reserved_zero");
        for v in row {
            assert!(v.is_finite(), "MC row has non-finite value");
        }
        flat_a.extend_from_slice(row);
    }
    for row in &b {
        flat_b.extend_from_slice(row);
    }
    assert_eq!(fnv1a_f64(&flat_a), fnv1a_f64(&flat_b));
    // Every run uses its dispersed draw (run 0 included): rows differ by run index and draw.
    let c = run_monte_carlo(&p, 2, 54321);
    assert_ne!(a, c, "different seed should change rows");
    // Run index is encoded in row 0.
    assert_eq!(a[0][0], 0.0);
    assert_eq!(a[1][0], 1.0);
}

#[test]
fn zero_nan_under_extreme_clamped_fuzzing() {
    let s = schema::schema().expect("schema");
    let variants = ["min", "max", "default"];
    for variant in variants {
        let mut p = SimParams::default();
        for spec in &s.params {
            let v = match variant {
                "min" => spec.min,
                "max" => spec.max,
                _ => spec.default,
            };
            let _ = schema::set_sid(&mut p, spec.sid, v);
        }
        schema::clamp_params(&mut p);
        let mut sim = Sim::new(p);
        for _ in 0..240 {
            if sim.is_terminal() {
                break;
            }
            let cmd = if sim.state.t < DT { 3.0 } else { 1.0 };
            let _ = sim.command(if sim.state.t < DT { 3 } else { 1 }, cmd);
            sim.step_substep();
            sim.clear_events();
            let f = sim.telemetry(0);
            let vals = [
                f.frame_seq, f.t_s, f.flags, f.stage_index, f.throttle_actual, f.thrust_n,
                f.mdot_kg_s, f.mass_total_kg, f.m_prop_1_kg, f.m_prop_2_kg, f.m_prop_3_kg,
                f.m_prop_4_kg, f.r_i_x_m, f.r_i_y_m, f.r_i_z_m, f.v_i_x_m_s, f.v_i_y_m_s,
                f.v_i_z_m_s, f.r_e_x_m, f.r_e_y_m, f.r_e_z_m, f.q_w, f.q_x, f.q_y, f.q_z,
                f.omega_b_x_rad_s, f.omega_b_y_rad_s, f.omega_b_z_rad_s, f.lat_deg, f.lon_deg,
                f.alt_m, f.q_dyn_pa, f.mach, f.alpha_rad, f.beta_rad, f.rho_kg_m3, f.temp_k,
                f.pressure_pa, f.speed_of_sound_m_s, f.drag_n, f.lift_n, f.gravity_m_s2,
                f.accel_i_x_m_s2, f.accel_i_y_m_s2, f.accel_i_z_m_s2, f.heat_flux_w_m2,
                f.tvc_pitch_rad, f.tvc_yaw_rad, f.wind_e_x_m_s, f.wind_e_y_m_s, f.wind_e_z_m_s,
                f.mass_fixed_kg, f.x_com_body_m, f.static_margin_calibers, f.orbit_energy_j_kg,
                f.orbit_h_mag_m2_s, f.apoapsis_alt_m, f.periapsis_alt_m, f.ecc,
                f.inclination_rad, f.semi_major_axis_m, f.event_seq, f.ground_range_m,
                f.reserved_zero,
            ];
            for (i, v) in vals.iter().enumerate() {
                assert!(v.is_finite(), "variant {variant}: slot {i} non-finite at step");
            }
            assert_eq!(f.reserved_zero, 0.0);
        }
    }
}
