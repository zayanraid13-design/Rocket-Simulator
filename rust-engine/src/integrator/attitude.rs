//! TVC and RCS attitude control law.

use super::*;

impl Sim {
    /// Returns `(gimbal_pitch_cmd, gimbal_yaw_cmd, rcs_cmd)`.
    pub(super) fn attitude_cmd(
        &self,
        s: &XState,
        gd: &Guidance,
        atmos: &Atmos,
        mp: &MassProps,
    ) -> (f64, f64, Vec3) {
        let p = &self.params;
        if gd.manual && self.mode() == MODE_MANUAL {
            return (self.act.gimbal_pitch_cmd, self.act.gimbal_yaw_cmd, Vec3::zero());
        }
        let q_d = desired_quat(gd.x_des, s.q);
        let mut q_err = s.q.conj().mul(q_d).normalized();
        if q_err.w < 0.0 {
            q_err = Quat::new(-q_err.w, -q_err.x, -q_err.y, -q_err.z);
        }
        let err_b = Vec3::new(2.0 * q_err.x, 2.0 * q_err.y, 2.0 * q_err.z);
        let vnorm = (q_err.x * q_err.x + q_err.y * q_err.y + q_err.z * q_err.z).sqrt();
        let err_ang = 2.0 * q_err.w.clamp(-1.0, 1.0).acos();
        let err_vec = if vnorm > 1e-9 {
            Vec3::new(q_err.x, q_err.y, q_err.z).scale(err_ang / vnorm)
        } else {
            Vec3::zero()
        };
        let (kp, kd, kd_roll) = if self.mode() == MODE_LANDING {
            (3.5, 3.4, 1.2)
        } else {
            (1.5, 2.6, 1.0)
        };
        let i_b = mp.inertia_b;
        let tau_des = Vec3::new(
            -i_b.x * kd_roll * s.w.x,
            i_b.y * (kp * err_b.y - kd * s.w.y),
            i_b.z * (kp * err_b.z - kd * s.w.z),
        );
        let thr_eff = s.thr.clamp(0.0, 1.0);
        let engine_ok = self.engine_on
            && !self.cutoff_latched
            && self.stage_index <= 2
            && s.mp[self.stage_index] > 0.0;
        let (f_n, _) = if engine_ok {
            propulsion::thrust_and_mdot(p, self.stage_index, thr_eff, atmos.pressure)
        } else {
            (0.0, 0.0)
        };
        let arm_x = mp.x_com.max(0.05);
        let rcs_lim = p.rcs_torque.max(0.0);
        let (gp_cmd, gy_cmd, rcs) = if f_n > 1.0 && arm_x * f_n > 1.0 {
            let lim = p.gimbal_limit.max(0.0);
            let sin_lim = lim.sin().max(1e-6);
            let sp = (-tau_des.y / (arm_x * f_n)).clamp(-sin_lim, sin_lim);
            let sy = (-tau_des.z / (arm_x * f_n)).clamp(-sin_lim, sin_lim);
            let gp = sp.asin();
            let gy = sy.asin();
            let t_dir = propulsion::gimbal_dir(gp, gy);
            let tau_act = Vec3::new(-arm_x, 0.0, 0.0).cross(t_dir.scale(f_n));
            let residual = tau_des - tau_act;
            (
                gp,
                gy,
                Vec3::new(
                    tau_des.x.clamp(-rcs_lim, rcs_lim),
                    residual.y.clamp(-rcs_lim, rcs_lim),
                    residual.z.clamp(-rcs_lim, rcs_lim),
                ),
            )
        } else {
            // Cascade attitude-rate law for RCS-only flight: rate command is capped by
            // the stopping distance available at the torque limit, so large slews brake
            // in time instead of overshooting.
            let cascade = |e: f64, w: f64, inertia: f64| -> f64 {
                let i = inertia.max(1e-6);
                if rcs_lim <= 0.0 {
                    return 0.0;
                }
                let alpha = rcs_lim / i;
                let max_rate = (2.0 * 0.8 * alpha * e.abs()).sqrt();
                let w_des = e.clamp(-max_rate, max_rate);
                (i * 2.5 * (w_des - w)).clamp(-rcs_lim, rcs_lim)
            };
            (
                0.0,
                0.0,
                Vec3::new(
                    cascade(err_vec.x, s.w.x, i_b.x),
                    cascade(err_vec.y, s.w.y, i_b.y),
                    cascade(err_vec.z, s.w.z, i_b.z),
                ),
            )
        };
        (gp_cmd, gy_cmd, rcs)
    }
}
