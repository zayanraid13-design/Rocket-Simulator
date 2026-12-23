use rocket_sim::{propulsion, SimParams, G0};

fn numeric_dv(p: &SimParams, stage: usize, m_dry: f64, m_prop: f64) -> f64 {
    let (thrust, mdot) = propulsion::thrust_and_mdot(p, stage, 1.0, 0.0);
    assert!(thrust > 0.0 && mdot > 0.0, "stage {stage} thrust/mdot");
    let t_burn = m_prop / mdot;
    let n = 200_000usize;
    let dt = t_burn / n as f64;
    let mut dv = 0.0;
    for i in 0..n {
        let t = (i as f64 + 0.5) * dt;
        let m = m_dry + m_prop - mdot * t;
        dv += thrust / m * dt;
    }
    dv
}

#[test]
fn tsiolkovsky_single_stage() {
    let p = SimParams::default();
    let m_prop = p.s1_prop_mass;
    let m_dry = p.s1_dry_mass;
    let ve = propulsion::stage_isp_vac(&p, 0) * G0;
    let expected = ve * ((m_dry + m_prop) / m_dry).ln();
    let got = numeric_dv(&p, 0, m_dry, m_prop);
    let rel = (got - expected).abs() / expected;
    assert!(rel < 1e-4, "single stage dv rel err {rel:e} (got {got}, expected {expected})");
}

#[test]
fn tsiolkovsky_two_stage() {
    let p = SimParams::default();
    let upper_mass = p.s2_dry_mass + p.s2_prop_mass;
    let m0 = p.s1_dry_mass + p.s1_prop_mass + upper_mass;
    let m1 = p.s1_dry_mass + upper_mass;
    let dv1_expected = p.s1_isp_vac * G0 * (m0 / m1).ln();
    let dv1 = numeric_dv(&p, 0, m1, p.s1_prop_mass);
    let rel1 = (dv1 - dv1_expected).abs() / dv1_expected;
    assert!(rel1 < 1e-4, "stage 1 dv rel err {rel1:e}");

    let m2 = p.s2_dry_mass + p.s2_prop_mass;
    let dv2_expected = p.s2_isp_vac * G0 * (m2 / p.s2_dry_mass).ln();
    let dv2 = numeric_dv(&p, 1, p.s2_dry_mass, p.s2_prop_mass);
    let rel2 = (dv2 - dv2_expected).abs() / dv2_expected;
    assert!(rel2 < 1e-4, "stage 2 dv rel err {rel2:e}");

    let total = dv1 + dv2;
    let total_expected = dv1_expected + dv2_expected;
    let rel_total = (total - total_expected).abs() / total_expected;
    assert!(rel_total < 1e-4, "two-stage dv rel err {rel_total:e}");
}
