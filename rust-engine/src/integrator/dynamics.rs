//! RK4 derivative and step.

use super::*;

impl Sim {
    pub(super) fn deriv(&self, x: &[f64; NV]) -> [f64; NV] {
        let s = XState::read(x);
        let mut d = [0.0f64; NV];
        d[0] = 1.0;
        let th = frames::theta_of(s.t);
        let (s_pos, c_pos) = th.sin_cos();
        let rot = Rot { s: s_pos, c: c_pos };
        let r_e = rot_apply(Rot { s: -s_pos, c: c_pos }, s.r);
        let (_, _, alt_raw) = frames::ecef_to_geodetic(r_e);
        let alt = if alt_raw.is_finite() { alt_raw } else { s.r.norm() - RE };
        let atmos = environment::atmosphere(alt);
        let v_air = environment::air_velocity_at_height_rot(s.r, s.v, &self.params, alt, s_pos, c_pos);
        let g_i = environment::gravity(s.r);
        let mp = mass::mass_props(&self.params, self.stage_index, &s.mp, self.booster_only);
        let up = rot_apply(rot, frames::up_ecef(r_e)).normalized();
        let gd = self.guidance(&s, alt, &atmos, &v_air, &mp, up, rot);
        let (gp_cmd, gy_cmd, rcs_cmd) = self.attitude_cmd(&s, &gd, &atmos, &mp);
        let p = &self.params;
        let engine_live = self.engine_on && !self.cutoff_latched && self.stage_index <= 2;
        let thr_cmd = if engine_live { gd.throttle_cmd.clamp(0.0, 1.0) } else { 0.0 };
        d[17] = (thr_cmd - s.thr) / 0.25;
        let tau_g = p.gimbal_tau.max(1e-3);
        let rate = p.gimbal_rate.max(0.0);
        d[18] = ((gp_cmd - s.gp) / tau_g).clamp(-rate, rate);
        d[19] = ((gy_cmd - s.gy) / tau_g).clamp(-rate, rate);
        let tau_rcs = p.rcs_tau.max(1e-3);
        d[20] = (rcs_cmd.x - s.rcs.x) / tau_rcs;
        d[21] = (rcs_cmd.y - s.rcs.y) / tau_rcs;
        d[22] = (rcs_cmd.z - s.rcs.z) / tau_rcs;

        let thr_eff = s.thr.clamp(0.0, 1.0);
        // Burn continues through the substep even if propellant crosses zero so the
        // MECO event guard brackets the exact depletion time.
        let stage_ok = engine_live && self.stage_index <= 2;
        let (f_n, mdot) = if stage_ok {
            propulsion::thrust_and_mdot(p, self.stage_index, thr_eff, atmos.pressure)
        } else {
            (0.0, 0.0)
        };
        if stage_ok && self.stage_index < 3 {
            d[14 + self.stage_index] = -mdot;
        }
        let g_lim = p.gimbal_limit.max(0.0);
        let gp = s.gp.clamp(-g_lim, g_lim);
        let gy = s.gy.clamp(-g_lim, g_lim);
        let t_dir = propulsion::gimbal_dir(gp, gy);
        let f_b = t_dir.scale(f_n);
        let aero_res = aero::evaluate(
            s.t, s.r, s.v, s.q, s.w, mp.x_cp, mp.x_com, p, &atmos, v_air,
        );
        let m = mp.mass_total.max(1e-6);
        let accel = (s.q.rotate(f_b) + s.q.rotate(aero_res.force_b)).scale(1.0 / m) + g_i;
        if self.mc_capture.get() {
            let mut mx = self.mc_max.get();
            mx[0] = mx[0].max(finite_or(aero_res.q_dyn, 0.0));
            mx[1] = mx[1].max(finite_or(aero_res.mach, 0.0));
            let a = (accel.x * accel.x + accel.y * accel.y + accel.z * accel.z).sqrt();
            mx[2] = mx[2].max(finite_or(a / G0, 0.0));
            mx[3] = mx[3].max(finite_or(aero_res.heat_flux, 0.0));
            if finite_or(alt, 0.0) < 50_000.0 {
                mx[4] = mx[4].max(finite_or(aero_res.alpha, 0.0).abs());
            }
            self.mc_max.set(mx);
            self.mc_capture.set(false);
        }
        let arm = Vec3::new(-mp.x_com, 0.0, 0.0);
        let tau_tvc = arm.cross(f_b);
        let i_omega = mass::inertia_apply(&mp, s.w);
        let gyro = s.w.cross(i_omega);
        let tau_total = tau_tvc + aero_res.torque_b + s.rcs - gyro;
        let omega_dot = mass::inertia_inv_apply(&mp, tau_total);
        let qd = frames::qdot(s.q, s.w);
        d[1] = s.v.x;
        d[2] = s.v.y;
        d[3] = s.v.z;
        d[4] = accel.x;
        d[5] = accel.y;
        d[6] = accel.z;
        d[7] = qd.w;
        d[8] = qd.x;
        d[9] = qd.y;
        d[10] = qd.z;
        d[11] = omega_dot.x;
        d[12] = omega_dot.y;
        d[13] = omega_dot.z;
        d
    }

    pub(super) fn rk4(&self, x0: &[f64; NV], dt: f64) -> [f64; NV] {
        let k1 = self.deriv(x0);
        let mut x = [0.0f64; NV];
        for i in 0..NV {
            x[i] = x0[i] + 0.5 * dt * k1[i];
        }
        let k2 = self.deriv(&x);
        for i in 0..NV {
            x[i] = x0[i] + 0.5 * dt * k2[i];
        }
        let k3 = self.deriv(&x);
        for i in 0..NV {
            x[i] = x0[i] + dt * k3[i];
        }
        let k4 = self.deriv(&x);
        let mut out = [0.0f64; NV];
        for i in 0..NV {
            out[i] = x0[i] + dt * (k1[i] + 2.0 * k2[i] + 2.0 * k3[i] + k4[i]) / 6.0;
        }
        out
    }
}
