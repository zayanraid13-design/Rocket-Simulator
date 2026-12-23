//! State vector and telemetry frame packing.

use super::*;

impl Sim {
    /// 18-f64 state vector for `mission_seed` / `sim_load_state` round-trips.
    pub fn state_vector(&self) -> [f64; 18] {
        let s = &self.state;
        [
            s.t, s.r_i.x, s.r_i.y, s.r_i.z, s.v_i.x, s.v_i.y, s.v_i.z, s.q.w, s.q.x, s.q.y, s.q.z,
            s.omega_b.x, s.omega_b.y, s.omega_b.z, s.m_prop[0], s.m_prop[1], s.m_prop[2], s.m_prop[3],
        ]
    }

    /// Build one telemetry frame from the current state. Slot 63 is 0.0.
    pub fn telemetry(&self, event_seq: u32) -> TelemetryFrame {
        let p = &self.params;
        let st = &self.state;
        let t = st.t;
        let r_e = frames::eci_to_ecef(t, st.r_i);
        let (lat, lon, alt) = frames::ecef_to_geodetic(r_e);
        let atmos = environment::atmosphere(alt);
        let wind_e = environment::wind_ecef(t, st.r_i, p);
        let v_air = environment::air_velocity_i(t, st.r_i, st.v_i, p);
        let mp = mass::mass_props(p, self.stage_index, &st.m_prop, self.booster_only);
        let aero_res = aero::evaluate(
            t, st.r_i, st.v_i, st.q, st.omega_b, mp.x_cp, mp.x_com, p, &atmos, v_air,
        );
        let g_i = environment::gravity(st.r_i);
        let engine_live = self.engine_on
            && !self.cutoff_latched
            && self.stage_index <= 2
            && st.m_prop[self.stage_index] > 0.0;
        let thr_eff = self.act.throttle_actual.clamp(0.0, 1.0);
        let (f_n, mdot) = if engine_live {
            propulsion::thrust_and_mdot(p, self.stage_index, thr_eff, atmos.pressure)
        } else {
            (0.0, 0.0)
        };
        let g_lim = p.gimbal_limit.max(0.0);
        let t_dir = propulsion::gimbal_dir(
            self.act.gimbal_pitch.clamp(-g_lim, g_lim),
            self.act.gimbal_yaw.clamp(-g_lim, g_lim),
        );
        let f_b = t_dir.scale(f_n);
        let m = mp.mass_total.max(1e-6);
        let accel = (st.q.rotate(f_b) + st.q.rotate(aero_res.force_b)).scale(1.0 / m) + g_i;
        let oe: OrbitElements = environment::orbit_elements(st.r_i, st.v_i);
        let static_margin = (mp.x_cp - mp.x_com) / mp.ref_length.max(1e-6);
        let ground_range = frames::downrange(t, st.r_i, p);
        let flags_f = self.flags as f64;
        let stage_f = if self.stage_index > 2 { 4.0 } else { self.stage_index as f64 };
        TelemetryFrame {
            frame_seq: 0.0,
            t_s: finite_or(t, 0.0),
            flags: flags_f,
            stage_index: stage_f,
            throttle_actual: finite_or(self.act.throttle_actual, 0.0),
            thrust_n: finite_or(f_n, 0.0),
            mdot_kg_s: finite_or(mdot, 0.0),
            mass_total_kg: finite_or(mp.mass_total, 0.0),
            m_prop_1_kg: finite_or(st.m_prop[0], 0.0),
            m_prop_2_kg: finite_or(st.m_prop[1], 0.0),
            m_prop_3_kg: finite_or(st.m_prop[2], 0.0),
            m_prop_4_kg: 0.0,
            r_i_x_m: finite_or(st.r_i.x, 0.0),
            r_i_y_m: finite_or(st.r_i.y, 0.0),
            r_i_z_m: finite_or(st.r_i.z, 0.0),
            v_i_x_m_s: finite_or(st.v_i.x, 0.0),
            v_i_y_m_s: finite_or(st.v_i.y, 0.0),
            v_i_z_m_s: finite_or(st.v_i.z, 0.0),
            r_e_x_m: finite_or(r_e.x, 0.0),
            r_e_y_m: finite_or(r_e.y, 0.0),
            r_e_z_m: finite_or(r_e.z, 0.0),
            q_w: finite_or(st.q.w, 1.0),
            q_x: finite_or(st.q.x, 0.0),
            q_y: finite_or(st.q.y, 0.0),
            q_z: finite_or(st.q.z, 0.0),
            omega_b_x_rad_s: finite_or(st.omega_b.x, 0.0),
            omega_b_y_rad_s: finite_or(st.omega_b.y, 0.0),
            omega_b_z_rad_s: finite_or(st.omega_b.z, 0.0),
            lat_deg: finite_or(lat, 0.0),
            lon_deg: finite_or(lon, 0.0),
            alt_m: finite_or(alt, 0.0),
            q_dyn_pa: finite_or(aero_res.q_dyn, 0.0),
            mach: finite_or(aero_res.mach, 0.0),
            alpha_rad: finite_or(aero_res.alpha, 0.0),
            beta_rad: finite_or(aero_res.beta, 0.0),
            rho_kg_m3: finite_or(atmos.rho, 0.0),
            temp_k: finite_or(atmos.temp, 0.0),
            pressure_pa: finite_or(atmos.pressure, 0.0),
            speed_of_sound_m_s: finite_or(atmos.sound_speed, 0.0),
            drag_n: finite_or(aero_res.drag_n, 0.0),
            lift_n: finite_or(aero_res.lift_n, 0.0),
            gravity_m_s2: finite_or(g_i.norm(), 0.0),
            accel_i_x_m_s2: finite_or(accel.x, 0.0),
            accel_i_y_m_s2: finite_or(accel.y, 0.0),
            accel_i_z_m_s2: finite_or(accel.z, 0.0),
            heat_flux_w_m2: finite_or(aero_res.heat_flux, 0.0),
            tvc_pitch_rad: finite_or(self.act.gimbal_pitch, 0.0),
            tvc_yaw_rad: finite_or(self.act.gimbal_yaw, 0.0),
            wind_e_x_m_s: finite_or(wind_e.x, 0.0),
            wind_e_y_m_s: finite_or(wind_e.y, 0.0),
            wind_e_z_m_s: finite_or(wind_e.z, 0.0),
            mass_fixed_kg: finite_or(mp.mass_fixed, 0.0),
            x_com_body_m: finite_or(mp.x_com, 0.0),
            static_margin_calibers: finite_or(static_margin, 0.0),
            orbit_energy_j_kg: finite_or(oe.energy, 0.0),
            orbit_h_mag_m2_s: finite_or(oe.h_mag, 0.0),
            apoapsis_alt_m: finite_or(oe.apoapsis_alt, NA),
            periapsis_alt_m: finite_or(oe.periapsis_alt, NA),
            ecc: finite_or(oe.ecc, 0.0),
            inclination_rad: finite_or(oe.inc, 0.0),
            semi_major_axis_m: finite_or(oe.sma, NA),
            event_seq: event_seq as f64,
            ground_range_m: finite_or(ground_range, 0.0),
            reserved_zero: 0.0,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    pub(super) fn mode_and_state_vector_helpers_compile() {
        let p = SimParams::default();
        let sim = Sim::new(p);
        let sv = sim.state_vector();
        assert!(sv.iter().all(|v| v.is_finite()));
        let _ = altitude(0.0, Vec3::new(RE, 0.0, 0.0));
    }
}
