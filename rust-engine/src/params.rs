//! Schema parameter struct (58 sids) and defaults.

// ---------------------------------------------------------------------------

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct SimParams {
    pub s1_prop_mass: f64,        // 1
    pub s1_dry_mass: f64,         // 2
    pub s1_thrust_vac: f64,       // 3
    pub s1_isp_vac: f64,          // 4
    pub s1_exit_area: f64,        // 5
    pub s1_restarts: f64,         // 6 int
    pub s2_prop_mass: f64,        // 7
    pub s2_dry_mass: f64,         // 8
    pub s2_thrust_vac: f64,       // 9
    pub s2_isp_vac: f64,          // 10
    pub s2_exit_area: f64,        // 11
    pub s2_ignition_delay: f64,   // 12
    pub s3_prop_mass: f64,        // 13
    pub s3_dry_mass: f64,         // 14
    pub s3_thrust_vac: f64,       // 15
    pub s3_isp_vac: f64,          // 16
    pub s3_exit_area: f64,        // 17
    pub s3_ignition_delay: f64,   // 18
    pub payload_mass: f64,        // 19
    pub fairing_mass: f64,        // 20
    pub s1_diameter: f64,         // 21
    pub s1_length: f64,           // 22
    pub s1_dry_com: f64,          // 23
    pub s1_prop_com: f64,         // 24
    pub s2_diameter: f64,         // 25
    pub s2_length: f64,           // 26
    pub s2_dry_com: f64,          // 27
    pub s2_prop_com: f64,         // 28
    pub s3_diameter: f64,         // 29
    pub s3_length: f64,           // 30
    pub s3_dry_com: f64,          // 31
    pub s3_prop_com: f64,         // 32
    pub ref_area: f64,            // 33
    pub ref_length: f64,          // 34
    pub cd0: f64,                 // 35
    pub wave_drag_scale: f64,     // 36
    pub cl_alpha: f64,            // 37
    pub cp_offset: f64,           // 38
    pub aero_curve_id: f64,       // 39 enum 0..2
    pub gimbal_limit: f64,        // 40
    pub gimbal_rate: f64,         // 41
    pub gimbal_tau: f64,          // 42
    pub rcs_torque: f64,          // 43
    pub rcs_tau: f64,             // 44
    pub pitch_kick: f64,          // 45 deg
    pub pitch_kick_duration: f64, // 46
    pub guidance_mode: f64,       // 47 enum 0..3
    pub target_orbit_alt: f64,    // 48
    pub landing_burn_alt: f64,    // 49
    pub launch_lat: f64,          // 50 deg
    pub launch_lon: f64,          // 51 deg
    pub launch_alt: f64,          // 52
    pub launch_azimuth: f64,      // 53 deg
    pub wind_speed: f64,          // 54
    pub wind_dir: f64,            // 55 deg
    pub wind_shear_index: f64,    // 56
    pub max_q_limit: f64,         // 57
    pub max_g_limit: f64,         // 58
}

impl Default for SimParams {
    fn default() -> Self {
        Self {
            s1_prop_mass: 411000.0,
            s1_dry_mass: 22200.0,
            s1_thrust_vac: 8227000.0,
            s1_isp_vac: 311.0,
            s1_exit_area: 3.7,
            s1_restarts: 1.0,
            s2_prop_mass: 111500.0,
            s2_dry_mass: 3900.0,
            s2_thrust_vac: 981000.0,
            s2_isp_vac: 348.0,
            s2_exit_area: 4.6,
            s2_ignition_delay: 3.0,
            s3_prop_mass: 0.0,
            s3_dry_mass: 0.0,
            s3_thrust_vac: 0.0,
            s3_isp_vac: 420.0,
            s3_exit_area: 1.0,
            s3_ignition_delay: 3.0,
            payload_mass: 17400.0,
            fairing_mass: 1900.0,
            s1_diameter: 3.7,
            s1_length: 47.0,
            s1_dry_com: 18.0,
            s1_prop_com: 14.0,
            s2_diameter: 3.7,
            s2_length: 12.6,
            s2_dry_com: 5.0,
            s2_prop_com: 4.0,
            s3_diameter: 3.0,
            s3_length: 6.0,
            s3_dry_com: 2.5,
            s3_prop_com: 2.0,
            ref_area: 10.75,
            ref_length: 3.7,
            cd0: 0.30,
            wave_drag_scale: 1.0,
            cl_alpha: 3.2,
            cp_offset: 30.0,
            aero_curve_id: 0.0,
            gimbal_limit: 0.14,
            gimbal_rate: 0.5,
            gimbal_tau: 0.08,
            rcs_torque: 20000.0,
            rcs_tau: 0.1,
            pitch_kick: 3.0,
            pitch_kick_duration: 8.0,
            guidance_mode: 1.0,
            target_orbit_alt: 200000.0,
            landing_burn_alt: 2500.0,
            launch_lat: 28.5,
            launch_lon: -80.6,
            launch_alt: 0.0,
            launch_azimuth: 45.0,
            wind_speed: 5.0,
            wind_dir: 270.0,
            wind_shear_index: 1.0,
            max_q_limit: 35000.0,
            max_g_limit: 6.0,
        }
    }
}
