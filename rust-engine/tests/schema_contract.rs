use std::fs;
use std::path::PathBuf;

use rocket_sim::schema::{self, ParamKind};
use rocket_sim::SimParams;

fn presets_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../schema/presets")
}

#[test]
fn schema_has_58_contiguous_sids() {
    let s = schema::schema().expect("schema must parse");
    assert_eq!(s.schema_version, 1);
    assert_eq!(s.abi_version, 1);
    assert_eq!(s.params.len(), 58);
    for (i, spec) in s.params.iter().enumerate() {
        assert_eq!(spec.sid, i as u32 + 1, "sid order at index {i}");
        assert!(spec.min <= spec.default, "{} min<=default", spec.id);
        assert!(spec.default <= spec.max, "{} default<=max", spec.id);
        assert!(spec.min.is_finite() && spec.max.is_finite() && spec.default.is_finite());
        assert_eq!(spec.id, s.by_sid(spec.sid).expect("by_sid").id);
        assert_eq!(spec.id, s.by_id(&spec.id).expect("by_id").id);
    }
    // Types and enums
    assert_eq!(s.by_sid(6).expect("sid 6").kind, ParamKind::Int);
    assert_eq!(s.by_sid(39).expect("sid 39").kind, ParamKind::Enum);
    assert_eq!(s.by_sid(39).expect("sid 39").options, Some(vec![0.0, 1.0, 2.0]));
    assert_eq!(s.by_sid(47).expect("sid 47").kind, ParamKind::Enum);
    assert_eq!(s.by_sid(47).expect("sid 47").options, Some(vec![0.0, 1.0, 2.0, 3.0]));
    // Dispersion blocks from the table
    let d1 = s.by_sid(1).expect("sid 1").dispersion.expect("sid 1 dispersion");
    assert!(d1.relative);
    assert!((d1.sigma - 0.003).abs() < 1e-12);
    let d38 = s.by_sid(38).expect("sid 38").dispersion.expect("sid 38 dispersion");
    assert!(!d38.relative);
    assert!((d38.sigma - 0.05).abs() < 1e-12);
    assert!(s.by_sid(5).expect("sid 5").dispersion.is_none());
}

#[test]
fn defaults_match_compiled_params() {
    let from_schema = schema::defaults_params().expect("defaults");
    assert_eq!(from_schema, SimParams::default());
    for sid in 1..=58u32 {
        let spec = schema::schema().expect("schema").by_sid(sid).expect("sid");
        assert_eq!(schema::get_sid(&SimParams::default(), sid), Some(spec.default));
    }
}

#[test]
fn pair_decode_errors() {
    let base = SimParams::default();
    // Odd length
    assert_eq!(schema::apply_pairs(&mut base.clone(), &[1.0]), Err(-2));
    // Out of bounds: min/max inclusive, outside rejected
    let spec1 = schema::schema().expect("schema").by_sid(1).expect("sid 1");
    assert_eq!(schema::apply_pairs(&mut base.clone(), &[1.0, spec1.max + 1.0]), Err(-3));
    assert_eq!(schema::apply_pairs(&mut base.clone(), &[1.0, spec1.min - 1.0]), Err(-3));
    assert_eq!(schema::apply_pairs(&mut base.clone(), &[1.0, spec1.max]), Ok(()));
    // Unknown sid, non-integral sid
    assert_eq!(schema::apply_pairs(&mut base.clone(), &[59.0, 1.0]), Err(-4));
    assert_eq!(schema::apply_pairs(&mut base.clone(), &[0.0, 1.0]), Err(-4));
    assert_eq!(schema::apply_pairs(&mut base.clone(), &[1.5, 1.0]), Err(-4));
    // Non-integral int and bad enum
    assert_eq!(schema::apply_pairs(&mut base.clone(), &[6.0, 1.5]), Err(-4));
    assert_eq!(schema::apply_pairs(&mut base.clone(), &[39.0, 3.0]), Err(-4));
    assert_eq!(schema::apply_pairs(&mut base.clone(), &[47.0, 4.0]), Err(-4));
    // Non-finite
    assert_eq!(schema::apply_pairs(&mut base.clone(), &[1.0, f64::NAN]), Err(-8));
    assert_eq!(schema::apply_pairs(&mut base.clone(), &[f64::INFINITY, 1.0]), Err(-8));
    // Missing sid uses default, duplicate last wins
    let p = schema::params_from_pairs(&[1.0, 123456.0, 1.0, 200000.0]).expect("pairs");
    assert_eq!(p.s1_prop_mass, 200000.0);
    assert_eq!(p.s1_dry_mass, SimParams::default().s1_dry_mass);
    assert_eq!(schema::validate_pairs(&[1.0, 200000.0]), 0);
    assert_eq!(schema::validate_pairs(&[1.0]), -2);
}

#[test]
fn presets_are_valid_sparse_overlays() {
    let dir = presets_dir();
    for name in ["sounding", "electron", "falcon9", "saturnv"] {
        let path = dir.join(format!("{name}.json"));
        let text = fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
        let v: serde_json::Value = serde_json::from_str(&text).expect("preset json");
        assert_eq!(v.get("id").and_then(|x| x.as_str()), Some(name));
        let overrides = v
            .get("overrides")
            .and_then(|o| o.as_object())
            .expect("overrides object");
        assert!(!overrides.is_empty());
        let mut pairs = Vec::new();
        for (k, val) in overrides {
            let sid: u32 = match k.parse::<u32>() {
                Ok(n) => n,
                Err(_) => schema::spec_by_id(k).expect("override key is sid or id").sid,
            };
            pairs.push(sid as f64);
            pairs.push(val.as_f64().expect("numeric override"));
        }
        let mut p = SimParams::default();
        schema::apply_pairs(&mut p, &pairs)
            .unwrap_or_else(|c| panic!("preset {name} out of schema: {c}"));
    }
}
