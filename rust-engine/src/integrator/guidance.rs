//! Guidance mode dispatch, manual and gravity-turn laws.

use super::*;

impl Sim {
    #[allow(clippy::too_many_arguments)]
    pub(super) fn guidance(
        &self,
        s: &XState,
        alt: f64,
        atmos: &Atmos,
        v_air: &Vec3,
        mp: &MassProps,
        up: Vec3,
        rot: Rot,
    ) -> Guidance {
        match self.mode() {
            MODE_MANUAL => Guidance {
                throttle_cmd: self.act.throttle_cmd,
                x_des: s.q.rotate(Vec3::new(1.0, 0.0, 0.0)),
                manual: true,
            },
            MODE_GRAVITY_TURN => self.guidance_gravity_turn(s, up, rot),
            MODE_ORBIT => self.guidance_orbit(s, alt, atmos, mp, up, rot),
            MODE_LANDING => self.guidance_landing(s, alt, atmos, v_air, mp, up),
            _ => Guidance {
                throttle_cmd: 0.0,
                x_des: up,
                manual: true,
            },
        }
    }

    fn guidance_gravity_turn(&self, s: &XState, up: Vec3, rot: Rot) -> Guidance {
        let p = &self.params;
        let az = launch_az_i(s.t, p, self.launch_up_e, self.launch_h_e, rot);
        let tau = (s.t - self.guidance_t0).max(0.0);
        let kick = p.pitch_kick.to_radians();
        let tk = p.pitch_kick_duration.max(0.1);
        let theta = if tau < tk {
            kick * 0.5 * (1.0 - (PI * tau / tk).cos())
        } else {
            kick
        };
        let v_rel = s.v - Vec3::new(-OMEGA_E * s.r.y, OMEGA_E * s.r.x, 0.0);
        let mut x_des = (up.scale(theta.cos()) + az.scale(theta.sin())).normalized();
        if tau >= tk {
            let vr = v_rel.dot(up);
            let vn = v_rel.norm();
            if vr > 1.0 && vn > 20.0 {
                x_des = v_rel.scale(1.0 / vn);
            }
        }
        Guidance { throttle_cmd: 1.0, x_des, manual: false }
    }
}
