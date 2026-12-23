//! Active-stack mass properties: CoM, parallel-axis inertia, CoP. Owner: Worker 3.

use crate::propulsion;
use crate::{SimParams, Vec3};

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct MassProps {
    pub mass_total: f64,
    /// Attached dry + structure + payload (+ fairing); excludes attached propellant.
    pub mass_fixed: f64,
    /// CoM from active stack base (m).
    pub x_com: f64,
    /// Aerodynamic centre of pressure from active stack base (m).
    pub x_cp: f64,
    /// Diagonal body-frame inertia about CoM: x = axial, y/z = transverse.
    pub inertia_b: Vec3,
    pub ref_area: f64,
    pub ref_length: f64,
}

#[derive(Clone, Copy, Default)]
struct Comp {
    m: f64,
    x: f64,
    r: f64,
    l: f64,
}

fn stage_active(p: &SimParams, i: usize) -> bool {
    propulsion::stage_prop(p, i) > 0.0 || propulsion::stage_dry(p, i) > 0.0
}

/// Current active stack mass properties.
/// `booster_only`: stage 1 dry + propellant only, no payload/fairing/upper stages;
/// `x_cp = clamp(cp_offset, 0.05, s1_length)`.
pub fn mass_props(p: &SimParams, stage_index: usize, m_prop: &[f64; 4], booster_only: bool) -> MassProps {
    let mut comps = [Comp::default(); 5];
    let mut n = 0usize;
    let mut x_base = 0.0f64;
    let mut dry_sum = 0.0f64;
    let mut last_diam = p.ref_length.max(0.1);
    let mut active_any = false;

    if booster_only {
        let dry = propulsion::stage_dry(p, 0);
        let prop = m_prop.first().copied().unwrap_or(0.0).max(0.0);
        let m = dry + prop;
        let d_com = if p.s1_dry_com > 0.0 { p.s1_dry_com } else { 0.0 };
        let x = if m > 0.0 { d_com + (prop / m) * (p.s1_prop_com - d_com) } else { 0.0 };
        comps[n] = Comp { m, x, r: p.s1_diameter * 0.5, l: p.s1_length };
        n += 1;
        dry_sum += dry;
        active_any = true;
        let _ = (x_base, last_diam);
    } else {
        for i in stage_index..3 {
            if !stage_active(p, i) {
                continue;
            }
            let dry = propulsion::stage_dry(p, i);
            let prop = m_prop.get(i).copied().unwrap_or(0.0).max(0.0);
            let m = dry + prop;
            let dcom = match i {
                0 => p.s1_dry_com,
                1 => p.s2_dry_com,
                _ => p.s3_dry_com,
            };
            let pcom = match i {
                0 => p.s1_prop_com,
                1 => p.s2_prop_com,
                _ => p.s3_prop_com,
            };
            let x = if m > 0.0 {
                x_base + dcom + (prop / m) * (pcom - dcom)
            } else {
                x_base
            };
            let diam = propulsion::stage_diameter(p, i);
            let len = propulsion::stage_length(p, i);
            comps[n] = Comp { m, x, r: diam * 0.5, l: len };
            n += 1;
            dry_sum += dry;
            last_diam = diam;
            active_any = true;
            x_base += len;
        }
        if n == 0 {
            return MassProps {
                mass_total: 0.0,
                mass_fixed: 0.0,
                x_com: 0.0,
                x_cp: 0.05,
                inertia_b: Vec3::new(1e-6, 1e-6, 1e-6),
                ref_area: p.ref_area,
                ref_length: p.ref_length,
            };
        }
        // Payload and fairing (stay attached, never jettisoned).
        let x_top = x_base;
        let pl_len = 0.25 * p.ref_length;
        let r_pl = last_diam * 0.5;
        if p.payload_mass > 0.0 {
            comps[n] = Comp { m: p.payload_mass, x: x_top + 0.5 * p.ref_length, r: r_pl, l: pl_len };
            n += 1;
        }
        if p.fairing_mass > 0.0 {
            comps[n] = Comp { m: p.fairing_mass, x: x_top + 1.0 * p.ref_length, r: r_pl, l: pl_len };
            n += 1;
        }
    }

    let mut mass_total = 0.0f64;
    let mut mx = 0.0f64;
    for c in comps.iter().take(n) {
        mass_total += c.m;
        mx += c.m * c.x;
    }
    if mass_total <= 0.0 || mass_total.is_nan() {
        mass_total = 1e-6;
    }
    let x_com = mx / mass_total;

    let mass_fixed = if booster_only {
        dry_sum
    } else {
        let mut f = dry_sum;
        for c in comps.iter().take(n) {
            let _ = c;
        }
        f += p.payload_mass + p.fairing_mass;
        f
    };

    let mut i_axial = 0.0f64;
    let mut i_trans = 0.0f64;
    for c in comps.iter().take(n) {
        let m = c.m;
        let d = c.x - x_com;
        i_axial += 0.5 * m * c.r * c.r;
        i_trans += m * (3.0 * c.r * c.r + c.l * c.l) / 12.0 + m * d * d;
    }
    let inertia_b = Vec3::new(i_axial.max(1e-6), i_trans.max(1e-6), i_trans.max(1e-6));

    let x_cp = if booster_only {
        p.cp_offset.clamp(0.05, p.s1_length.max(0.05))
    } else {
        let mut jettisoned = 0.0f64;
        for i in 0..stage_index.min(3) {
            if stage_active(p, i) {
                jettisoned += propulsion::stage_length(p, i);
            }
        }
        (p.cp_offset - jettisoned).max(0.05)
    };

    let _ = active_any;
    MassProps {
        mass_total,
        mass_fixed,
        x_com,
        x_cp,
        inertia_b,
        ref_area: p.ref_area,
        ref_length: p.ref_length,
    }
}

/// Body-frame `I * omega`.
pub fn inertia_apply(mp: &MassProps, omega_b: Vec3) -> Vec3 {
    Vec3::new(mp.inertia_b.x * omega_b.x, mp.inertia_b.y * omega_b.y, mp.inertia_b.z * omega_b.z)
}

/// Body-frame `I^-1 * tau`.
pub fn inertia_inv_apply(mp: &MassProps, tau_b: Vec3) -> Vec3 {
    Vec3::new(
        tau_b.x / mp.inertia_b.x.max(1e-6),
        tau_b.y / mp.inertia_b.y.max(1e-6),
        tau_b.z / mp.inertia_b.z.max(1e-6),
    )
}

/// Next active stage at or after `from`: stage has `prop_mass > 0 || dry_mass > 0`; else 4.
pub fn next_active_stage(p: &SimParams, from: usize) -> usize {
    let mut i = from;
    while i < 3 {
        if stage_active(p, i) {
            return i;
        }
        i += 1;
    }
    4
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn falcon9_liftoff_mass_and_inertia() {
        let p = SimParams::default();
        let mp = mass_props(&p, 0, &[411000.0, 111500.0, 0.0, 0.0], false);
        let expected = 411000.0 + 22200.0 + 111500.0 + 3900.0 + 17400.0 + 1900.0;
        assert!((mp.mass_total - expected).abs() / expected < 1e-12);
        assert!((mp.mass_fixed - (22200.0 + 3900.0 + 17400.0 + 1900.0)).abs() < 1e-9);
        assert!(mp.inertia_b.x > 0.0 && mp.inertia_b.y > mp.inertia_b.x);
        assert!(mp.x_com > 0.0 && mp.x_com < 60.0);
        assert!((mp.x_cp - 30.0).abs() < 1e-12);
    }

    #[test]
    fn booster_only_ignores_upper_stack() {
        let p = SimParams::default();
        let mp = mass_props(&p, 0, &[24660.0, 111500.0, 0.0, 0.0], true);
        assert!((mp.mass_total - (22200.0 + 24660.0)).abs() < 1e-9);
        assert!((mp.mass_fixed - 22200.0).abs() < 1e-9);
        assert!((mp.x_cp - 30.0).abs() < 1e-12);
        let mp2 = mass_props(&p, 0, &[24660.0, 0.0, 0.0, 0.0], true);
        assert!((mp2.mass_total - (22200.0 + 24660.0)).abs() < 1e-9);
    }

    #[test]
    fn staging_xcp_shift_and_next_stage() {
        let p = SimParams::default();
        let mp_s2 = mass_props(&p, 1, &[0.0, 111500.0, 0.0, 0.0], false);
        assert!((mp_s2.x_cp - 0.05).abs() < 1e-12);
        assert_eq!(next_active_stage(&p, 0), 0);
        assert_eq!(next_active_stage(&p, 1), 1);
        assert_eq!(next_active_stage(&p, 2), 4);
        let mp_s1 = mass_props(&p, 0, &[0.0, 0.0, 0.0, 0.0], false);
        let _ = mp_s1;
    }
}
