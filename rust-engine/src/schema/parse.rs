//! Embedded schema JSON parsing and validation.

use serde_json::Value;

use super::apply::set_sid;
use super::{ParamKind, ParamSpec, Schema, Dispersion, SCHEMA_JSON};
use crate::SimParams;

fn num_field(v: &Value, key: &str) -> Option<f64> {
    v.get(key)?.as_f64().filter(|x| x.is_finite())
}

pub(super) fn parse_schema() -> Result<Schema, i32> {
    let root: Value = serde_json::from_str(SCHEMA_JSON).map_err(|_| -9)?;
    let schema_version = num_field(&root, "schema_version").ok_or(-9)?;
    let abi_version = num_field(&root, "abi_version").ok_or(-9)?;
    if schema_version != 1.0 || abi_version != 1.0 {
        return Err(-9);
    }
    let arr = root
        .get("parameters")
        .and_then(Value::as_array)
        .ok_or(-9)?;
    if arr.len() != 58 {
        return Err(-9);
    }
    let mut params: Vec<ParamSpec> = Vec::with_capacity(58);
    for item in arr {
        if !item.is_object() {
            return Err(-9);
        }
        let sid_f = num_field(item, "sid").ok_or(-9)?;
        if sid_f.fract() != 0.0 || !(1.0..=58.0).contains(&sid_f) {
            return Err(-9);
        }
        let sid = sid_f as u32;
        let id = item
            .get("id")
            .and_then(Value::as_str)
            .ok_or(-9)?
            .to_string();
        let group = item
            .get("group")
            .and_then(Value::as_str)
            .ok_or(-9)?
            .to_string();
        let unit = item
            .get("unit")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        let kind = match item.get("type").and_then(Value::as_str).ok_or(-9)? {
            "float" => ParamKind::Float,
            "int" => ParamKind::Int,
            "enum" => ParamKind::Enum,
            _ => return Err(-9),
        };
        let min = num_field(item, "min").ok_or(-9)?;
        let max = num_field(item, "max").ok_or(-9)?;
        let default = num_field(item, "default").ok_or(-9)?;
        let step = num_field(item, "step").unwrap_or(1.0);
        if min > max || default < min || default > max {
            return Err(-9);
        }
        let options = match item.get("options") {
            Some(Value::Array(a)) => {
                let mut out = Vec::with_capacity(a.len());
                for x in a {
                    out.push(x.as_f64().filter(|y| y.is_finite()).ok_or(-9)?);
                }
                Some(out)
            }
            _ => None,
        };
        if kind == ParamKind::Enum {
            match &options {
                Some(o) if !o.is_empty() => {}
                _ => return Err(-9),
            }
        }
        let dispersion = match item.get("dispersion") {
            Some(Value::Object(d)) => {
                let mode = d.get("mode").and_then(Value::as_str).unwrap_or("none");
                match mode {
                    "none" => None,
                    "relative" | "rel" => {
                        let sigma = num_field(item.get("dispersion").unwrap_or(&Value::Null), "sigma")
                            .or_else(|| d.get("sigma").and_then(Value::as_f64))
                            .ok_or(-9)?;
                        if sigma < 0.0 || !sigma.is_finite() {
                            return Err(-9);
                        }
                        Some(Dispersion { relative: true, sigma })
                    }
                    "absolute" | "abs" => {
                        let sigma = num_field(item.get("dispersion").unwrap_or(&Value::Null), "sigma")
                            .or_else(|| d.get("sigma").and_then(Value::as_f64))
                            .ok_or(-9)?;
                        if sigma < 0.0 || !sigma.is_finite() {
                            return Err(-9);
                        }
                        Some(Dispersion { relative: false, sigma })
                    }
                    _ => return Err(-9),
                }
            }
            _ => None,
        };
        params.push(ParamSpec {
            sid,
            id,
            group,
            kind,
            unit,
            min,
            max,
            default,
            step,
            options,
            dispersion,
        });
    }
    params.sort_by_key(|p| p.sid);
    for (i, p) in params.iter().enumerate() {
        if p.sid != (i as u32) + 1 {
            return Err(-9);
        }
    }
    let schema = Schema {
        schema_version: 1,
        abi_version: 1,
        params,
    };
    // Schema defaults must equal the compiled SimParams defaults.
    let mut from_schema = SimParams::default();
    for spec in &schema.params {
        if !set_sid(&mut from_schema, spec.sid, spec.default) {
            return Err(-9);
        }
    }
    if from_schema != SimParams::default() {
        return Err(-9);
    }
    Ok(schema)
}
