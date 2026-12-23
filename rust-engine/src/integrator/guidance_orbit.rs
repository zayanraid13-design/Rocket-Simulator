//! Orbit-insertion guidance: pitch program, velocity-field ascent and terminal trim.

use super::*;

impl Sim {
    pub(super) fn guidance_orbit(
        &self,
        s: &XState,
        alt: f64,
        atmos: &Atmos,
        mp: &MassProps,
        up: Vec3,
        rot: Rot,
    ) -> Guidance {
        let p = &self.params;
        let az = launch_az_i(s.t, p, self.launch_up_e, self.launch_h_e, rot);
        let tau = (s.t - self.guidance_t0).max(0.0);
        let kick = p.pitch_kick.to_radians();
        let tk = p.pitch_kick_duration.max(0.1);
        let base_thr: f64 = if self.bucket_low { 0.7 } else { 1.0 };
        let (apo_now, peri_now) = environment::apsides(s.r, s.v);
        if tau < 6.0 {
            return self.orbit_throttle(s, mp, base_thr, up, apo_now, peri_now);
        }
        if tau < 6.0 + tk {
            let sf = ((tau - 6.0) / tk).clamp(0.0, 1.0);
            let theta = kick * 0.5 * (1.0 - (PI * sf).cos());
            let x_des = (up.scale(theta.cos()) + az.scale(theta.sin())).normalized();
            return self.orbit_throttle(s, mp, base_thr, x_des, apo_now, peri_now);
        }
        let target_alt = p.target_orbit_alt.max(1000.0);
        let target_sph = target_alt + 6000.0;
        let r_term = RE + target_alt + 1500.0;
        let vv = s.v.dot(up);
        let v_h = s.v - up.scale(vv);
        let h_ins = if v_h.norm() > 1.0 {
            v_h.normalized()
        } else {
            horizontal_dir(az, up)
        };
        if apo_now >= target_sph - 500.0 {
            return self.terminal_circularize(s, mp, up, h_ins, r_term);
        }
        let x_des = self.ascent_steer(s, alt, atmos, mp, up, az, target_sph);
        self.orbit_throttle(s, mp, base_thr, x_des, apo_now, peri_now)
    }

    /// Closed-loop terminal guidance: drives the radius to the target circle along
    /// a square-root altitude-rate profile and the tangential speed to local
    /// circular speed, which converges to a near-circular orbit.
    fn terminal_circularize(
        &self,
        s: &XState,
        mp: &MassProps,
        up: Vec3,
        h_ins: Vec3,
        r_t: f64,
    ) -> Guidance {
        let p = &self.params;
        let r = s.r.norm().max(1.0);
        let vv = s.v.dot(up);
        let vh_vec = s.v - up.scale(vv);
        let vh = vh_vec.norm();
        let g_now = MU / (r * r);
        let vc = (MU / r).sqrt();
        let dr = r - r_t;
        let vv_des = if dr.abs() > 1.0 {
            -dr.signum() * (2.0 * dr.abs()).sqrt()
        } else {
            0.0
        };
        let vv_des = vv_des.clamp(-500.0, 500.0);
        let a_r = 0.12 * (vv_des - vv) + (g_now - vh * vh / r);
        let a_t = 0.08 * (vc - vh);
        let amag = (a_r * a_r + a_t * a_t).sqrt();
        let x_des = if amag > 1e-9 {
            (up.scale(a_r) + h_ins.scale(a_t)).scale(1.0 / amag)
        } else {
            h_ins
        };
        let m = mp.mass_total.max(1.0);
        let tv = if self.stage_index <= 2 {
            propulsion::stage_thrust_vac(p, self.stage_index)
        } else {
            0.0
        };
        let a_est = tv / m;
        let mut thr = if a_est > 1e-6 && self.engine_on {
            (amag / a_est).clamp(0.0, 1.0)
        } else {
            0.0
        };
        if tv > 0.0 {
            thr = thr.min((5.5 * G0 * m / tv).clamp(0.0, 1.0));
        }
        Guidance { throttle_cmd: thr, x_des, manual: false }
    }

    /// Velocity-field steering during the atmospheric and early vacuum ascent.
    #[allow(clippy::too_many_arguments)]
    fn ascent_steer(
        &self,
        s: &XState,
        alt: f64,
        atmos: &Atmos,
        mp: &MassProps,
        up: Vec3,
        az: Vec3,
        target_geo: f64,
    ) -> Vec3 {
        let p = &self.params;
        let rmag = s.r.norm().max(1.0);
        let g_mag = MU / (rmag * rmag);
        let v_cur = s.v;
        let v_steer = if alt < 60_000.0 {
            v_cur - Vec3::new(-OMEGA_E * s.r.y, OMEGA_E * s.r.x, 0.0)
        } else {
            v_cur
        };
        let v_mag = v_steer.norm().max(1e-6);
        let p_hat = v_steer.scale(1.0 / v_mag);
        let vv_now = v_cur.dot(up);
        let v_h_vec = v_cur - up.scale(vv_now);
        let v_h = v_h_vec.norm();
        let rot = Vec3::new(-OMEGA_E * s.r.y, OMEGA_E * s.r.x, 0.0);
        let rot_h = rot - up.scale(rot.dot(up));
        let h_hat = horizontal_dir(az, up);
        let frac = (alt / target_geo).clamp(0.0, 1.0);
        let v_circ = (MU / (RE + p.target_orbit_alt.max(1000.0) + 1000.0)).sqrt();
        let vh_des = 0.85 * v_circ * frac;
        let vv_des = (0.0045 * (target_geo - alt)).clamp(2.0, 380.0);
        let v_h_ref = if alt < 60_000.0 {
            h_hat.scale(vh_des) + rot_h
        } else if v_h_vec.norm() > 1.0 {
            let vc_local = (MU / rmag).sqrt();
            v_h_vec.normalized().scale(vc_local)
        } else {
            h_hat.scale(vh_des) + rot_h
        };
        let e_h_vec = v_h_ref - v_h_vec;
        let a_h_mag = 0.1 * e_h_vec.norm();
        let h_dir = if e_h_vec.norm() > 1.0 {
            e_h_vec.normalized()
        } else {
            h_hat
        };
        let a_v = 0.1 * (vv_des - vv_now) + 0.8 * (g_mag - v_h * v_h / rmag);
        let f_now = if self.engine_on
            && !self.cutoff_latched
            && self.stage_index <= 2
            && s.mp[self.stage_index] > 0.0
        {
            propulsion::thrust_and_mdot(p, self.stage_index, s.thr.clamp(0.0, 1.0), atmos.pressure).0
        } else {
            0.0
        };
        let a_t = (f_now / mp.mass_total.max(1e-6)).max(0.1);
        let av = a_v.clamp(-a_t, a_t);
        let ah_max = (a_t * a_t - av * av).max(0.0).sqrt();
        let ah = a_h_mag.min(ah_max);
        let mut dir = h_dir.scale(ah) + up.scale(av);
        if dir.norm() < 1e-6 {
            dir = up;
        }
        let tw_full = if self.stage_index <= 2 {
            propulsion::stage_thrust_vac(p, self.stage_index) / (mp.mass_total.max(1.0) * G0)
        } else {
            0.0
        };
        let d_max: f64 = if alt < 50_000.0 {
            if tw_full > 2.0 { 0.045 } else { 0.6 }
        } else if alt > 165_000.0 {
            2.6
        } else {
            1.0
        };
        let dn = if dir.norm() > 1e-9 { dir.normalized() } else { p_hat };
        let dot = dn.dot(p_hat);
        let perp = dn - p_hat.scale(dot);
        let pn = perp.norm();
        if pn > 1e-6 {
            let d_des = pn.atan2(dot);
            let d_cmd = d_des.min(d_max);
            let pn_hat = perp.scale(1.0 / pn);
            (p_hat.scale(d_cmd.cos()) + pn_hat.scale(d_cmd.sin())).normalized()
        } else {
            p_hat
        }
    }

    /// Shared throttle taper, acceleration limiter and SECO taper for orbit mode.
    fn orbit_throttle(
        &self, s: &XState, mp: &MassProps, mut thr: f64, x_des: Vec3, apo_now: f64, peri_now: f64,
    ) -> Guidance {
        let p = &self.params;
        if self.stage_index <= 2 && mp.mass_total > 1e-6 {
            let t_sph = p.target_orbit_alt.max(1000.0) + 6000.0;
            if apo_now.is_finite() && apo_now > t_sph - 30_000.0 {
                let taper = ((t_sph - 500.0 - apo_now) / 30_000.0).clamp(0.05, 1.0);
                thr = thr.min(taper);
            }
            let tv = propulsion::stage_thrust_vac(p, self.stage_index);
            let isp = propulsion::stage_isp_vac(p, self.stage_index);
            if tv > 0.0 && isp > 0.0 {
                let lim = (5.5 * G0 * mp.mass_total / tv).clamp(0.0, 1.0);
                thr = thr.min(lim);
                if self.engine_on && !self.seco_done && !self.booster_only {
                    let rmag = s.r.norm().max(1.0);
                    let radial_v = s.r.dot(s.v) / rmag;
                    if peri_now >= p.target_orbit_alt - 1000.0 && radial_v >= -25.0 {
                        let dv_need = ((MU / rmag).sqrt() - s.v.norm()).max(0.0);
                        let a = tv / mp.mass_total.max(1e-6);
                        if a > 1e-6 {
                            thr = thr.min((dv_need / (a * 4.0)).clamp(0.05, 1.0));
                        }
                    }
                }
            }
        }
        Guidance { throttle_cmd: thr, x_des, manual: false }
    }
}
