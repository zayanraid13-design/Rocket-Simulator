use std::f64::consts::PI;

use rocket_sim::aero::{cd_coeff, cl_coeff, cm_coeff};
use rocket_sim::mass::{mass_props, MassProps};
use rocket_sim::{SimParams, Vec3};

fn full_falcon() -> SimParams {
    SimParams::default()
}

#[test]
fn mass_com_inertia_static_margin_fixture() {
    let p = full_falcon();
    let m_prop = [p.s1_prop_mass, p.s2_prop_mass, 0.0, 0.0];
    let mp = mass_props(&p, 0, &m_prop, false);

    // Independent hand calculation per physics-and-abi 7.1.
    let m1 = p.s1_dry_mass + p.s1_prop_mass;
    let x1 = p.s1_dry_com + (p.s1_prop_mass / m1) * (p.s1_prop_com - p.s1_dry_com);
    let m2 = p.s2_dry_mass + p.s2_prop_mass;
    let x2 = p.s1_length + p.s2_dry_com
        + (p.s2_prop_mass / m2) * (p.s2_prop_com - p.s2_dry_com);
    let x_top = p.s1_length + p.s2_length;
    let last_r = p.s2_diameter / 2.0;
    let lc = 0.25 * p.ref_length;
    let xm_payload = x_top + 0.5 * p.ref_length;
    let xm_fairing = x_top + 1.0 * p.ref_length;
    let m_payload = p.payload_mass;
    let m_fairing = p.fairing_mass;
    let total = m1 + m2 + m_payload + m_fairing;
    let x_com = (m1 * x1 + m2 * x2 + m_payload * xm_payload + m_fairing * xm_fairing) / total;
    let r1 = p.s1_diameter / 2.0;
    let r2 = p.s2_diameter / 2.0;
    let ix = 0.5 * m1 * r1 * r1
        + 0.5 * m2 * r2 * r2
        + 0.5 * m_payload * last_r * last_r
        + 0.5 * m_fairing * last_r * last_r;
    let iy = m1 * (3.0 * r1 * r1 + p.s1_length * p.s1_length) / 12.0
        + m1 * (x1 - x_com).powi(2)
        + m2 * (3.0 * r2 * r2 + p.s2_length * p.s2_length) / 12.0
        + m2 * (x2 - x_com).powi(2)
        + m_payload * (3.0 * last_r * last_r + lc * lc) / 12.0
        + m_payload * (xm_payload - x_com).powi(2)
        + m_fairing * (3.0 * last_r * last_r + lc * lc) / 12.0
        + m_fairing * (xm_fairing - x_com).powi(2);
    let mass_fixed = p.s1_dry_mass + p.s2_dry_mass + m_payload + m_fairing;

    assert_eq!(total, 567_900.0);
    assert!((mp.mass_total - total).abs() / total < 1e-9, "mass_total {}", mp.mass_total);
    assert!((mp.mass_fixed - mass_fixed).abs() / mass_fixed < 1e-9, "mass_fixed {}", mp.mass_fixed);
    assert!((mp.x_com - x_com).abs() / x_com < 1e-9, "x_com {} vs {x_com}", mp.x_com);
    assert!((mp.inertia_b.x - ix).abs() / ix < 1e-9, "Ix {} vs {ix}", mp.inertia_b.x);
    assert!((mp.inertia_b.y - iy).abs() / iy < 1e-9, "Iy {} vs {iy}", mp.inertia_b.y);
    assert!((mp.inertia_b.z - iy).abs() / iy < 1e-9, "Iz {}", mp.inertia_b.z);
    assert!((mp.x_cp - p.cp_offset).abs() < 1e-12);
    let sm = (p.cp_offset - x_com) / p.ref_length;
    assert!((mp.x_cp - mp.x_com) / p.ref_length - sm < 1e-12);
    assert_eq!(mp.ref_area, p.ref_area);
    assert_eq!(mp.ref_length, p.ref_length);
}

fn stage_after_sep() -> (SimParams, MassProps) {
    let p = full_falcon();
    let mp = mass_props(&p, 1, &[0.0, p.s2_prop_mass, 0.0, 0.0], false);
    (p, mp)
}

#[test]
fn staging_mass_and_cp_shift() {
    let p = full_falcon();
    let before_empty_s1 = mass_props(&p, 0, &[0.0, p.s2_prop_mass, 0.0, 0.0], false);
    let (_, after) = stage_after_sep();
    // Before separation the burned-out stage 1 dry mass is still attached.
    let expected_before = after.mass_total + p.s1_dry_mass;
    let rel = (before_empty_s1.mass_total - expected_before).abs() / expected_before;
    assert!(rel <= 1e-9, "staging mass continuity {rel:e}: {} vs {expected_before}", before_empty_s1.mass_total);
    // Static margin uses x_cp - x_com after the staged stack shrinks.
    let sm_after = (after.x_cp - after.x_com) / p.ref_length;
    assert!(sm_after < 0.0, "burned-out upper stack has negative static margin");
    assert!((after.mass_total - 134_700.0).abs() / 134_700.0 < 1e-9, "after mass {}", after.mass_total);
    assert!((after.mass_fixed - 23_200.0).abs() / 23_200.0 < 1e-9);

    let expected_xcp = (p.cp_offset - p.s1_length).max(0.05);
    assert!((after.x_cp - expected_xcp).abs() < 1e-12, "x_cp after sep {}", after.x_cp);
    // CoM from the new active stack base: stage 2 base is 0 now.
    let m2 = p.s2_dry_mass + p.s2_prop_mass;
    let x2 = p.s2_dry_com + (p.s2_prop_mass / m2) * (p.s2_prop_com - p.s2_dry_com);
    let x_payload = p.s2_length + 0.5 * p.ref_length;
    let x_fairing = p.s2_length + 1.0 * p.ref_length;
    let xc = (m2 * x2 + p.payload_mass * x_payload + p.fairing_mass * x_fairing) / after.mass_total;
    assert!((after.x_com - xc).abs() / xc < 1e-9, "x_com after sep {} vs {xc}", after.x_com);
}

#[test]
fn booster_only_stack_has_no_upper_stages() {
    let p = full_falcon();
    let mp = mass_props(&p, 0, &[24_660.0, 111_500.0, 0.0, 0.0], true);
    let total = p.s1_dry_mass + 24_660.0;
    assert!((mp.mass_total - total).abs() / total < 1e-9, "booster mass {}", mp.mass_total);
    assert!((mp.mass_fixed - p.s1_dry_mass).abs() / p.s1_dry_mass < 1e-9);
    let xcp = p.cp_offset.clamp(0.05, p.s1_length);
    assert!((mp.x_cp - xcp).abs() < 1e-12);
}

#[test]
fn aero_coeff_symmetry_and_zero_alpha() {
    let p = full_falcon();
    for m in [0.0, 0.4, 0.8, 1.0, 1.2, 2.5, 8.0] {
        let cl0 = cl_coeff(m, 0.0, &p);
        let cm0 = cm_coeff(m, 0.0, &p);
        assert!(cl0.abs() < 1e-12, "CL(0)={cl0:e} at M={m}");
        assert!(cm0.abs() < 1e-12, "Cm(0)={cm0:e} at M={m}");
        let cd0 = cd_coeff(m, 0.0, &p);
        assert!(cd0 > 0.0 && cd0.is_finite(), "CD(0)={cd0:e} at M={m}");
        // Wave drag must rise across the transonic band and decay supersonic.
        let cd_peak = cd_coeff(1.0, 0.0, &p);
        let cd_low = cd_coeff(0.4, 0.0, &p);
        let cd_high = cd_coeff(2.5, 0.0, &p);
        assert!(cd_peak > cd_low, "wave drag peak at M=1 vs M=0.4");
        assert!(cd_peak > cd_high, "wave drag peak at M=1 vs M=2.5");
    }
    for m in [0.5, 1.0, 2.0] {
        for a in [0.1, 0.5, 1.0] {
            let cl_p = cl_coeff(m, a, &p);
            let cl_n = cl_coeff(m, -a, &p);
            let cd_p = cd_coeff(m, a, &p);
            let cd_n = cd_coeff(m, -a, &p);
            let cm_p = cm_coeff(m, a, &p);
            let cm_n = cm_coeff(m, -a, &p);
            assert!((cl_p + cl_n).abs() < 1e-12, "CL odd M={m} a={a}");
            assert!((cd_p - cd_n).abs() < 1e-12, "CD even M={m} a={a}");
            assert!((cm_p + cm_n).abs() < 1e-12, "Cm odd M={m} a={a}");
            assert!(cl_p > 0.0, "positive lift for positive alpha");
        }
    }
    // Alpha beyond the table clamps to the edge.
    let cl_huge = cl_coeff(1.0, 4.0, &p);
    let cl_pi = cl_coeff(1.0, PI, &p);
    assert!(cl_huge.abs() < 1e-9 && cl_pi.abs() < 1e-9);
    // Sanity: inertia helpers stay finite and positive for degenerate input.
    let tiny = MassProps { inertia_b: Vec3::new(1e-9, 1e-9, 1e-9), ..stage_after_sep().1 };
    let tau = rocket_sim::mass::inertia_inv_apply(&tiny, Vec3::new(1.0, 1.0, 1.0));
    assert!(tau.is_finite() && tau.x > 0.0);
}
