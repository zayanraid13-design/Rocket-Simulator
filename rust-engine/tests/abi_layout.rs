use std::mem::{align_of, offset_of, size_of};

use rocket_sim::*;

#[test]
fn abi_slots_are_8_bytes_apart() {
    let slots: [(&str, usize); 64] = [
        ("frame_seq", offset_of!(TelemetryFrame, frame_seq)),
        ("t_s", offset_of!(TelemetryFrame, t_s)),
        ("flags", offset_of!(TelemetryFrame, flags)),
        ("stage_index", offset_of!(TelemetryFrame, stage_index)),
        ("throttle_actual", offset_of!(TelemetryFrame, throttle_actual)),
        ("thrust_n", offset_of!(TelemetryFrame, thrust_n)),
        ("mdot_kg_s", offset_of!(TelemetryFrame, mdot_kg_s)),
        ("mass_total_kg", offset_of!(TelemetryFrame, mass_total_kg)),
        ("m_prop_1_kg", offset_of!(TelemetryFrame, m_prop_1_kg)),
        ("m_prop_2_kg", offset_of!(TelemetryFrame, m_prop_2_kg)),
        ("m_prop_3_kg", offset_of!(TelemetryFrame, m_prop_3_kg)),
        ("m_prop_4_kg", offset_of!(TelemetryFrame, m_prop_4_kg)),
        ("r_i_x_m", offset_of!(TelemetryFrame, r_i_x_m)),
        ("r_i_y_m", offset_of!(TelemetryFrame, r_i_y_m)),
        ("r_i_z_m", offset_of!(TelemetryFrame, r_i_z_m)),
        ("v_i_x_m_s", offset_of!(TelemetryFrame, v_i_x_m_s)),
        ("v_i_y_m_s", offset_of!(TelemetryFrame, v_i_y_m_s)),
        ("v_i_z_m_s", offset_of!(TelemetryFrame, v_i_z_m_s)),
        ("r_e_x_m", offset_of!(TelemetryFrame, r_e_x_m)),
        ("r_e_y_m", offset_of!(TelemetryFrame, r_e_y_m)),
        ("r_e_z_m", offset_of!(TelemetryFrame, r_e_z_m)),
        ("q_w", offset_of!(TelemetryFrame, q_w)),
        ("q_x", offset_of!(TelemetryFrame, q_x)),
        ("q_y", offset_of!(TelemetryFrame, q_y)),
        ("q_z", offset_of!(TelemetryFrame, q_z)),
        ("omega_b_x_rad_s", offset_of!(TelemetryFrame, omega_b_x_rad_s)),
        ("omega_b_y_rad_s", offset_of!(TelemetryFrame, omega_b_y_rad_s)),
        ("omega_b_z_rad_s", offset_of!(TelemetryFrame, omega_b_z_rad_s)),
        ("lat_deg", offset_of!(TelemetryFrame, lat_deg)),
        ("lon_deg", offset_of!(TelemetryFrame, lon_deg)),
        ("alt_m", offset_of!(TelemetryFrame, alt_m)),
        ("q_dyn_pa", offset_of!(TelemetryFrame, q_dyn_pa)),
        ("mach", offset_of!(TelemetryFrame, mach)),
        ("alpha_rad", offset_of!(TelemetryFrame, alpha_rad)),
        ("beta_rad", offset_of!(TelemetryFrame, beta_rad)),
        ("rho_kg_m3", offset_of!(TelemetryFrame, rho_kg_m3)),
        ("temp_k", offset_of!(TelemetryFrame, temp_k)),
        ("pressure_pa", offset_of!(TelemetryFrame, pressure_pa)),
        ("speed_of_sound_m_s", offset_of!(TelemetryFrame, speed_of_sound_m_s)),
        ("drag_n", offset_of!(TelemetryFrame, drag_n)),
        ("lift_n", offset_of!(TelemetryFrame, lift_n)),
        ("gravity_m_s2", offset_of!(TelemetryFrame, gravity_m_s2)),
        ("accel_i_x_m_s2", offset_of!(TelemetryFrame, accel_i_x_m_s2)),
        ("accel_i_y_m_s2", offset_of!(TelemetryFrame, accel_i_y_m_s2)),
        ("accel_i_z_m_s2", offset_of!(TelemetryFrame, accel_i_z_m_s2)),
        ("heat_flux_w_m2", offset_of!(TelemetryFrame, heat_flux_w_m2)),
        ("tvc_pitch_rad", offset_of!(TelemetryFrame, tvc_pitch_rad)),
        ("tvc_yaw_rad", offset_of!(TelemetryFrame, tvc_yaw_rad)),
        ("wind_e_x_m_s", offset_of!(TelemetryFrame, wind_e_x_m_s)),
        ("wind_e_y_m_s", offset_of!(TelemetryFrame, wind_e_y_m_s)),
        ("wind_e_z_m_s", offset_of!(TelemetryFrame, wind_e_z_m_s)),
        ("mass_fixed_kg", offset_of!(TelemetryFrame, mass_fixed_kg)),
        ("x_com_body_m", offset_of!(TelemetryFrame, x_com_body_m)),
        ("static_margin_calibers", offset_of!(TelemetryFrame, static_margin_calibers)),
        ("orbit_energy_j_kg", offset_of!(TelemetryFrame, orbit_energy_j_kg)),
        ("orbit_h_mag_m2_s", offset_of!(TelemetryFrame, orbit_h_mag_m2_s)),
        ("apoapsis_alt_m", offset_of!(TelemetryFrame, apoapsis_alt_m)),
        ("periapsis_alt_m", offset_of!(TelemetryFrame, periapsis_alt_m)),
        ("ecc", offset_of!(TelemetryFrame, ecc)),
        ("inclination_rad", offset_of!(TelemetryFrame, inclination_rad)),
        ("semi_major_axis_m", offset_of!(TelemetryFrame, semi_major_axis_m)),
        ("event_seq", offset_of!(TelemetryFrame, event_seq)),
        ("ground_range_m", offset_of!(TelemetryFrame, ground_range_m)),
        ("reserved_zero", offset_of!(TelemetryFrame, reserved_zero)),
    ];
    for (i, (name, off)) in slots.iter().enumerate() {
        assert_eq!(off % 8, 0, "{name} aligned");
        assert_eq!(*off, i * 8, "slot {i} ({name})");
    }
    assert_eq!(size_of::<TelemetryFrame>(), 512);
    assert_eq!(align_of::<TelemetryFrame>(), 8);
}

#[test]
fn abi_constants_locked() {
    assert_eq!(G0, 9.80665);
    assert_eq!(MU, 3.986004418e14);
    assert_eq!(RE, 6378137.0);
    assert_eq!(J2, 1.08262668e-3);
    assert_eq!(OMEGA_E, 7.2921150e-5);
    assert!((DT - 1.0 / 120.0).abs() < 1e-18);
    assert_eq!(RING_CAPACITY, 1024);
    assert_eq!(EVENTS_CAPACITY, 256);
    assert_eq!(NA, -1e9);
    // Flags
    assert_eq!(FLAG_ENGINE_ON, 1);
    assert_eq!(FLAG_MECO_LATCHED, 2);
    assert_eq!(FLAG_SEPARATED, 4);
    assert_eq!(FLAG_LANDED, 8);
    assert_eq!(FLAG_CRASHED, 16);
    assert_eq!(FLAG_MAX_Q_PASSED, 32);
    assert_eq!(FLAG_SUPERSONIC, 64);
    assert_eq!(FLAG_HEATING_ALERT, 128);
    assert_eq!(FLAG_TVC_SATURATED, 256);
    assert_eq!(FLAG_GUIDANCE_ACTIVE, 512);
    assert_eq!(FLAG_TERMINAL, 1024);
    // Event codes 1..=16
    for (code, expected) in [
        (EV_LIFTOFF, 1), (EV_MAX_Q, 2), (EV_MACH_1, 3), (EV_MECO, 4),
        (EV_STAGE_SEP, 5), (EV_SES, 6), (EV_SECO, 7), (EV_APOAPSIS, 8),
        (EV_PERIAPSIS, 9), (EV_KARMAN_UP, 10), (EV_KARMAN_DOWN, 11),
        (EV_TOUCHDOWN, 12), (EV_CRASH, 13), (EV_HEATING_ALERT, 14),
        (EV_ENGINE_CUTOFF, 15), (EV_LANDING_BURN, 16),
    ] {
        assert_eq!(code, expected);
    }
}
