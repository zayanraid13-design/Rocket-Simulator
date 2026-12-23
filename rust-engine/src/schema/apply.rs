//! Parameter pair decoding, sid mapping and clamping.

use super::{schema, ParamKind, ParamSpec};
use crate::SimParams;

macro_rules! sid_fields {
    ($($sid:literal => $field:ident),* $(,)?) => {
        pub fn set_sid(p: &mut SimParams, sid: u32, v: f64) -> bool {
            match sid {
                $($sid => { p.$field = v; true })*
                _ => false,
            }
        }
        pub fn get_sid(p: &SimParams, sid: u32) -> Option<f64> {
            match sid {
                $($sid => Some(p.$field),)*
                _ => None,
            }
        }
    };
}

sid_fields! {
    1 => s1_prop_mass, 2 => s1_dry_mass, 3 => s1_thrust_vac, 4 => s1_isp_vac,
    5 => s1_exit_area, 6 => s1_restarts, 7 => s2_prop_mass, 8 => s2_dry_mass,
    9 => s2_thrust_vac, 10 => s2_isp_vac, 11 => s2_exit_area, 12 => s2_ignition_delay,
    13 => s3_prop_mass, 14 => s3_dry_mass, 15 => s3_thrust_vac, 16 => s3_isp_vac,
    17 => s3_exit_area, 18 => s3_ignition_delay, 19 => payload_mass, 20 => fairing_mass,
    21 => s1_diameter, 22 => s1_length, 23 => s1_dry_com, 24 => s1_prop_com,
    25 => s2_diameter, 26 => s2_length, 27 => s2_dry_com, 28 => s2_prop_com,
    29 => s3_diameter, 30 => s3_length, 31 => s3_dry_com, 32 => s3_prop_com,
    33 => ref_area, 34 => ref_length, 35 => cd0, 36 => wave_drag_scale,
    37 => cl_alpha, 38 => cp_offset, 39 => aero_curve_id, 40 => gimbal_limit,
    41 => gimbal_rate, 42 => gimbal_tau, 43 => rcs_torque, 44 => rcs_tau,
    45 => pitch_kick, 46 => pitch_kick_duration, 47 => guidance_mode, 48 => target_orbit_alt,
    49 => landing_burn_alt, 50 => launch_lat, 51 => launch_lon, 52 => launch_alt,
    53 => launch_azimuth, 54 => wind_speed, 55 => wind_dir, 56 => wind_shear_index,
    57 => max_q_limit, 58 => max_g_limit,
}

/// Validate and apply `[sid, value] * N` pairs onto `p`. Missing sids leave `p` unchanged.
/// Errors: `-2` odd length, `-3` out of bounds, `-4` unknown/non-integral sid, bad enum/int,
/// `-8` NaN/Inf, `-9` schema unavailable.
pub fn apply_pairs(p: &mut SimParams, pairs: &[f64]) -> Result<(), i32> {
    let schema = schema()?;
    if !pairs.len().is_multiple_of(2) {
        return Err(-2);
    }
    let mut i = 0;
    while i < pairs.len() {
        let sid_f = pairs[i];
        let val = pairs[i + 1];
        if !sid_f.is_finite() || !val.is_finite() {
            return Err(-8);
        }
        if sid_f.fract() != 0.0 || !(1.0..=58.0).contains(&sid_f) {
            return Err(-4);
        }
        let sid = sid_f as u32;
        let spec = schema.by_sid(sid).ok_or(-4)?;
        match spec.kind {
            ParamKind::Int => {
                if val.fract() != 0.0 {
                    return Err(-4);
                }
            }
            ParamKind::Enum => {
                let ok = match &spec.options {
                    Some(opts) => opts.contains(&val),
                    None => false,
                };
                if !ok {
                    return Err(-4);
                }
            }
            ParamKind::Float => {}
        }
        if val < spec.min || val > spec.max {
            return Err(-3);
        }
        if !set_sid(p, sid, val) {
            return Err(-4);
        }
        i += 2;
    }
    Ok(())
}

/// Schema defaults as `SimParams` (rejects an invalid schema with `-9`).
pub fn defaults_params() -> Result<SimParams, i32> {
    let schema = schema()?;
    let mut p = SimParams::default();
    for spec in &schema.params {
        if !set_sid(&mut p, spec.sid, spec.default) {
            return Err(-9);
        }
    }
    Ok(p)
}

/// Full params from default values, then apply pairs. Missing sids use schema default.
pub fn params_from_pairs(pairs: &[f64]) -> Result<SimParams, i32> {
    let mut p = defaults_params()?;
    apply_pairs(&mut p, pairs)?;
    Ok(p)
}

/// Stateless validation: `0` ok, negative error code per ABI.
pub fn validate_pairs(pairs: &[f64]) -> i32 {
    match params_from_pairs(pairs) {
        Ok(_) => 0,
        Err(c) => c,
    }
}

/// Clamp one value to schema bounds; non-finite becomes the schema default.
pub fn clamp_value(sid: u32, v: f64) -> f64 {
    match schema().ok().and_then(|s| s.by_sid(sid)) {
        Some(spec) => {
            if v.is_finite() {
                v.clamp(spec.min, spec.max)
            } else {
                spec.default
            }
        }
        None => v,
    }
}

/// Clamp every field of `p` to schema bounds (used by fuzz tests).
pub fn clamp_params(p: &mut SimParams) {
    let Ok(s) = schema() else { return };
    for spec in &s.params {
        let v = get_sid(p, spec.sid).unwrap_or(spec.default);
        let c = clamp_value(spec.sid, v);
        let _ = set_sid(p, spec.sid, c);
    }
}

/// Clamp helper without allocation. Parses a field id to its spec.
pub fn spec_by_id(id: &str) -> Option<&'static ParamSpec> {
    schema().ok().and_then(|s| s.by_id(id))
}
