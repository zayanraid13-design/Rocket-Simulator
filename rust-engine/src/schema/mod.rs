//! Schema parsing, parameter validation, bounds and dispersion metadata.
//! Single source: `schema/parameters.json` embedded at compile time.

use std::sync::OnceLock;

use serde as _;


pub const SCHEMA_JSON: &str = include_str!("../../../schema/parameters.json");

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ParamKind {
    Float,
    Int,
    Enum,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Dispersion {
    /// True: `clamp(v * (1 + sigma * z))`. False: `clamp(v + sigma * z)`.
    pub relative: bool,
    pub sigma: f64,
}

#[derive(Clone, Debug)]
pub struct ParamSpec {
    pub sid: u32,
    pub id: String,
    pub group: String,
    pub kind: ParamKind,
    pub unit: String,
    pub min: f64,
    pub max: f64,
    pub default: f64,
    pub step: f64,
    pub options: Option<Vec<f64>>,
    pub dispersion: Option<Dispersion>,
}

#[derive(Debug)]
pub struct Schema {
    pub schema_version: u32,
    pub abi_version: u32,
    pub params: Vec<ParamSpec>,
}

impl Schema {
    pub fn by_sid(&self, sid: u32) -> Option<&ParamSpec> {
        self.params.iter().find(|p| p.sid == sid)
    }
    pub fn by_id(&self, id: &str) -> Option<&ParamSpec> {
        self.params.iter().find(|p| p.id == id)
    }
}

static SCHEMA: OnceLock<Result<Schema, i32>> = OnceLock::new();

/// Parsed schema; `Err(-9)` when the embedded JSON is missing or invalid.
pub fn schema() -> Result<&'static Schema, i32> {
    match SCHEMA.get_or_init(parse_schema) {
        Ok(s) => Ok(s),
        Err(c) => Err(*c),
    }
}


mod apply;
mod parse;

use parse::parse_schema;
pub use apply::{
    apply_pairs, clamp_params, clamp_value, defaults_params, get_sid, params_from_pairs,
    set_sid, spec_by_id, validate_pairs,
};
