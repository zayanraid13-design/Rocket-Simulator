//! Telemetry frame ABI layout (64 x f64, slot i at byte offset 8*i).

// ---------------------------------------------------------------------------
// Telemetry frame ABI layout (64 x f64, slot i at byte offset 8*i)
// ---------------------------------------------------------------------------

#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct TelemetryFrame {
    pub frame_seq: f64,               // 0
    pub t_s: f64,                     // 1
    pub flags: f64,                   // 2
    pub stage_index: f64,             // 3
    pub throttle_actual: f64,         // 4
    pub thrust_n: f64,                // 5
    pub mdot_kg_s: f64,               // 6
    pub mass_total_kg: f64,           // 7
    pub m_prop_1_kg: f64,             // 8
    pub m_prop_2_kg: f64,             // 9
    pub m_prop_3_kg: f64,             // 10
    pub m_prop_4_kg: f64,             // 11
    pub r_i_x_m: f64,                 // 12
    pub r_i_y_m: f64,                 // 13
    pub r_i_z_m: f64,                 // 14
    pub v_i_x_m_s: f64,               // 15
    pub v_i_y_m_s: f64,               // 16
    pub v_i_z_m_s: f64,               // 17
    pub r_e_x_m: f64,                 // 18
    pub r_e_y_m: f64,                 // 19
    pub r_e_z_m: f64,                 // 20
    pub q_w: f64,                     // 21
    pub q_x: f64,                     // 22
    pub q_y: f64,                     // 23
    pub q_z: f64,                     // 24
    pub omega_b_x_rad_s: f64,         // 25
    pub omega_b_y_rad_s: f64,         // 26
    pub omega_b_z_rad_s: f64,         // 27
    pub lat_deg: f64,                 // 28
    pub lon_deg: f64,                 // 29
    pub alt_m: f64,                   // 30
    pub q_dyn_pa: f64,                // 31
    pub mach: f64,                    // 32
    pub alpha_rad: f64,               // 33
    pub beta_rad: f64,                // 34
    pub rho_kg_m3: f64,               // 35
    pub temp_k: f64,                  // 36
    pub pressure_pa: f64,             // 37
    pub speed_of_sound_m_s: f64,      // 38
    pub drag_n: f64,                  // 39
    pub lift_n: f64,                  // 40
    pub gravity_m_s2: f64,            // 41
    pub accel_i_x_m_s2: f64,          // 42
    pub accel_i_y_m_s2: f64,          // 43
    pub accel_i_z_m_s2: f64,          // 44
    pub heat_flux_w_m2: f64,          // 45
    pub tvc_pitch_rad: f64,           // 46
    pub tvc_yaw_rad: f64,             // 47
    pub wind_e_x_m_s: f64,            // 48
    pub wind_e_y_m_s: f64,            // 49
    pub wind_e_z_m_s: f64,            // 50
    pub mass_fixed_kg: f64,           // 51
    pub x_com_body_m: f64,            // 52
    pub static_margin_calibers: f64,  // 53
    pub orbit_energy_j_kg: f64,       // 54
    pub orbit_h_mag_m2_s: f64,        // 55
    pub apoapsis_alt_m: f64,          // 56
    pub periapsis_alt_m: f64,         // 57
    pub ecc: f64,                     // 58
    pub inclination_rad: f64,         // 59
    pub semi_major_axis_m: f64,       // 60
    pub event_seq: f64,               // 61
    pub ground_range_m: f64,          // 62
    pub reserved_zero: f64,           // 63
}

// ---------------------------------------------------------------------------
// Modules
