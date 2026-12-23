//! Bilinear aero lookup tables and coefficient shapes.

use std::f64::consts::PI;
use std::sync::OnceLock;

use crate::SimParams;

const M_GRID: [f64; 11] = [0.0, 0.4, 0.8, 0.95, 1.0, 1.05, 1.2, 1.6, 2.5, 4.0, 8.0];
const A_GRID_DEG: [f64; 12] = [0.0, 5.0, 10.0, 15.0, 20.0, 30.0, 45.0, 60.0, 90.0, 120.0, 150.0, 180.0];

#[derive(Clone, Copy, Debug)]
pub(super) struct Tables {
    cl: [[f64; 12]; 11],
    cd_base: [[f64; 12]; 11],
    cm: [[f64; 12]; 11],
}

pub(super) struct AllTables {
    curves: [Tables; 3],
}

pub(super) fn cl_shape(alpha_abs: f64, curve: usize) -> f64 {
    let factor = [1.0, 0.95, 0.85][curve];
    let a15 = 15.0_f64.to_radians();
    let a45 = 45.0_f64.to_radians();
    let shape = if alpha_abs <= a15 {
        alpha_abs
    } else if alpha_abs <= a45 {
        a15
    } else {
        a15 * ((PI - alpha_abs) / (PI - a45)).max(0.0)
    };
    factor * shape
}

pub(super) fn cd_base_shape(mach: f64, alpha_abs: f64, curve: usize) -> f64 {
    let k_alpha = [2.2, 1.9, 2.6][curve];
    let curve_scale = [1.0, 0.92, 1.12][curve];
    let bulge = if mach <= 0.8 {
        0.0
    } else if mach <= 1.0 {
        0.06 * (mach - 0.8) / 0.2
    } else if mach <= 1.3 {
        0.06 * (1.3 - mach) / 0.3
    } else {
        0.0
    };
    let s = alpha_abs.sin();
    curve_scale * (1.0 + k_alpha * s * s) * (1.0 + bulge)
}

pub(super) fn cd_wave_shape(mach: f64, curve: usize) -> f64 {
    let peak = [0.35, 0.28, 0.45][curve];
    if mach <= 0.8 || mach >= 1.3 {
        0.0
    } else if mach <= 1.0 {
        peak * 0.5 * (1.0 - (PI * (mach - 0.8) / 0.2).cos())
    } else {
        peak * 0.5 * (1.0 + (PI * (mach - 1.0) / 0.3).cos())
    }
}

pub(super) fn cm_shape(alpha_abs: f64, curve: usize) -> f64 {
    let amp = [0.06, 0.04, 0.09][curve];
    -amp * alpha_abs.sin() * (1.0 - alpha_abs / PI).max(0.0)
}

pub(super) fn build_tables() -> AllTables {
    let zero_table = Tables { cl: [[0.0; 12]; 11], cd_base: [[0.0; 12]; 11], cm: [[0.0; 12]; 11] };
    let mut all = AllTables { curves: [zero_table; 3] };
    for (curve, tbl) in all.curves.iter_mut().enumerate() {
        for (i, &mach) in M_GRID.iter().enumerate() {
            for (j, &adeg) in A_GRID_DEG.iter().enumerate() {
                let a = adeg.to_radians();
                tbl.cl[i][j] = cl_shape(a, curve);
                tbl.cd_base[i][j] = cd_base_shape(mach, a, curve);
                tbl.cm[i][j] = cm_shape(a, curve);
            }
        }
    }
    all
}

pub(super) fn tables() -> &'static AllTables {
    static T: OnceLock<AllTables> = OnceLock::new();
    T.get_or_init(build_tables)
}

pub(super) fn curve_index(p: &SimParams) -> usize {
    let c = p.aero_curve_id;
    if !c.is_finite() || c <= 0.0 {
        0
    } else if c >= 2.0 {
        2
    } else {
        c.round() as usize
    }
}

pub(super) fn segment(grid: &[f64], x: f64) -> (usize, usize, f64) {
    let n = grid.len();
    if x <= grid[0] {
        return (0, 0, 0.0);
    }
    if x >= grid[n - 1] {
        return (n - 1, n - 1, 0.0);
    }
    let mut i = 0;
    while i + 2 < n && x > grid[i + 1] {
        i += 1;
    }
    let t = ((x - grid[i]) / (grid[i + 1] - grid[i])).clamp(0.0, 1.0);
    (i, i + 1, t)
}

pub(super) fn interp(tbl: &[[f64; 12]; 11], mach: f64, alpha_abs_rad: f64) -> f64 {
    let (i0, i1, tm) = segment(&M_GRID, if mach.is_finite() { mach.max(0.0) } else { 0.0 });
    let adeg = (alpha_abs_rad.to_degrees()).clamp(0.0, 180.0);
    let (j0, j1, ta) = segment(&A_GRID_DEG, adeg);
    let v00 = tbl[i0][j0];
    let v01 = tbl[i0][j1];
    let v10 = tbl[i1][j0];
    let v11 = tbl[i1][j1];
    let a = v00 + (v01 - v00) * ta;
    let b = v10 + (v11 - v10) * ta;
    a + (b - a) * tm
}

/// Table-based lift coefficient (sign follows alpha). Exposed for tests.
pub fn cl_coeff(mach: f64, alpha_rad: f64, p: &SimParams) -> f64 {
    if !alpha_rad.is_finite() || alpha_rad == 0.0 {
        return 0.0;
    }
    let slope = p.cl_alpha.clamp(0.5, 8.0);
    let shape = interp(&tables().curves[curve_index(p)].cl, mach, alpha_rad.abs());
    let sign = if alpha_rad > 0.0 { 1.0 } else { -1.0 };
    slope * shape * sign
}

/// Table-based drag coefficient.
pub fn cd_coeff(mach: f64, alpha_rad: f64, p: &SimParams) -> f64 {
    if !alpha_rad.is_finite() {
        return 0.0;
    }
    let curve = curve_index(p);
    let base = interp(&tables().curves[curve].cd_base, mach, alpha_rad.abs());
    let wave = cd_wave_shape(if mach.is_finite() { mach.max(0.0) } else { 0.0 }, curve);
    let cos_half = (alpha_rad.abs() * 0.5).cos();
    p.cd0.max(0.0) * base + p.wave_drag_scale.max(0.0) * wave * cos_half * cos_half
}

/// Table-based residual pitch moment coefficient.
pub fn cm_coeff(mach: f64, alpha_rad: f64, p: &SimParams) -> f64 {
    if !alpha_rad.is_finite() || alpha_rad == 0.0 {
        return 0.0;
    }
    let shape = interp(&tables().curves[curve_index(p)].cm, mach, alpha_rad.abs());
    let sign = if alpha_rad > 0.0 { 1.0 } else { -1.0 };
    shape * sign
}
