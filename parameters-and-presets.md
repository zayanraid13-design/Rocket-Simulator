---
tags:
  - project/rocket-simulator
  - schema
  - parameters
  - presets
  - graphify
aliases:
  - Rocket Simulator Parameters
  - Rocket Simulator Presets
  - Schema parameters.json
status: planned
pillar: Schema and Presets
---

# Parameters and Presets

Schema contract, 58-parameter table and 4 calibrated vehicle presets for Rocket Simulator. [[plan]] | [[physics-and-abi]] | [[renderers-and-device-mode]] | [[missions-guides-quiz]] | [[design-a11y-offline]]

Graph nodes: [[Schema parameters.json]] | [[ADR-004 Single Schema Contract]] | [[ADR-013 Presets as Sparse Overlays]]

## 1. Schema contract

File: `schema/parameters.json`. Example record:

```json
{
  "schema_version": 1,
  "abi_version": 1,
  "dispersion": { "distribution": "normal", "truncate_sigma": 3 },
  "groups": [
    { "id": "propulsion", "i18n": "param.group.propulsion" },
    { "id": "mass", "i18n": "param.group.mass" },
    { "id": "aero", "i18n": "param.group.aero" },
    { "id": "guidance", "i18n": "param.group.guidance" },
    { "id": "environment", "i18n": "param.group.environment" }
  ],
  "parameters": [
    {
      "id": "s1.prop_mass", "sid": 1, "group": "propulsion", "type": "float",
      "unit": "kg", "min": 50, "max": 3000000, "default": 411000, "step": 10,
      "label_i18n": "param.s1.prop_mass.label", "i18n": "param.s1.prop_mass.desc",
      "dispersion": { "mode": "relative", "sigma": 0.003 }
    }
  ]
}
```

Rules:

- 58 sids contiguous 1..58.
- Types `float`, `int`, `enum`.
- Bounds inclusive.
- Defaults match Falcon 9-class.
- SI units only.
- Degrees used only for sids 45, 50, 51, 53, 55.
- `options` arrays for enums: sid 39 `[0,1,2]`, sid 47 `[0,1,2,3]`.
- Rust embeds the same table at build time (`sim-core/build.rs` emits `param_table.rs`); JS fetches at boot via `params.js`.
- Every parameter has `param.<id>.label` and `param.<id>.desc` in all 20 locales. Dotted ids everywhere (R5), for example `param.s1.prop_mass.desc`.
- Enums add `param.aero_curve_id.opt.{0,1,2}` and `param.guidance_mode.opt.{0,1,2,3}`.

## 2. Parameter table (locked)

| sid | id | group | type | unit | min | max | default | step | dispersion | notes |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `s1.prop_mass` | propulsion | float | kg | 50 | 3000000 | 411000 | 10 | rel 0.003 | stage 1 propellant |
| 2 | `s1.dry_mass` | propulsion | float | kg | 30 | 500000 | 22200 | 10 | rel 0.005 | stage 1 dry |
| 3 | `s1.thrust_vac` | propulsion | float | N | 1000 | 45000000 | 8227000 | 1000 | rel 0.010 | stage 1 vacuum thrust |
| 4 | `s1.isp_vac` | propulsion | float | s | 150 | 480 | 311 | 0.5 | rel 0.005 | stage 1 vacuum Isp |
| 5 | `s1.exit_area` | propulsion | float | m^2 | 0.01 | 200 | 3.7 | 0.01 | none | nozzle exit area |
| 6 | `s1.restarts` | propulsion | int | 1 | 0 | 3 | 1 | 1 | none | relights after MECO; reserve 6 percent when > 0 |
| 7 | `s2.prop_mass` | propulsion | float | kg | 0 | 1500000 | 111500 | 10 | rel 0.003 | 0 disables stage |
| 8 | `s2.dry_mass` | propulsion | float | kg | 0 | 200000 | 3900 | 10 | rel 0.005 | |
| 9 | `s2.thrust_vac` | propulsion | float | N | 0 | 10000000 | 981000 | 1000 | rel 0.010 | |
| 10 | `s2.isp_vac` | propulsion | float | s | 150 | 500 | 348 | 0.5 | rel 0.005 | |
| 11 | `s2.exit_area` | propulsion | float | m^2 | 0.01 | 200 | 4.6 | 0.01 | none | |
| 12 | `s2.ignition_delay` | propulsion | float | s | 0 | 60 | 3 | 0.1 | none | after separation |
| 13 | `s3.prop_mass` | propulsion | float | kg | 0 | 500000 | 0 | 10 | rel 0.003 | 0 disables stage |
| 14 | `s3.dry_mass` | propulsion | float | kg | 0 | 100000 | 0 | 10 | rel 0.005 | |
| 15 | `s3.thrust_vac` | propulsion | float | N | 0 | 5000000 | 0 | 1000 | rel 0.010 | |
| 16 | `s3.isp_vac` | propulsion | float | s | 150 | 500 | 420 | 0.5 | rel 0.005 | |
| 17 | `s3.exit_area` | propulsion | float | m^2 | 0.01 | 100 | 1.0 | 0.01 | none | |
| 18 | `s3.ignition_delay` | propulsion | float | s | 0 | 60 | 3 | 0.1 | none | |
| 19 | `payload_mass` | propulsion | float | kg | 0 | 500000 | 17400 | 10 | rel 0.010 | |
| 20 | `fairing_mass` | propulsion | float | kg | 0 | 30000 | 1900 | 10 | none | stays attached |
| 21 | `s1.diameter` | mass | float | m | 0.2 | 15 | 3.7 | 0.01 | none | tank diameter |
| 22 | `s1.length` | mass | float | m | 1 | 80 | 47 | 0.1 | none | |
| 23 | `s1.dry_com` | mass | float | m | 0 | 80 | 18 | 0.1 | none | from stage base |
| 24 | `s1.prop_com` | mass | float | m | 0 | 80 | 14 | 0.1 | none | from stage base |
| 25 | `s2.diameter` | mass | float | m | 0.2 | 12 | 3.7 | 0.01 | none | |
| 26 | `s2.length` | mass | float | m | 1 | 30 | 12.6 | 0.1 | none | |
| 27 | `s2.dry_com` | mass | float | m | 0 | 30 | 5 | 0.1 | none | |
| 28 | `s2.prop_com` | mass | float | m | 0 | 30 | 4 | 0.1 | none | |
| 29 | `s3.diameter` | mass | float | m | 0.2 | 12 | 3.0 | 0.01 | none | |
| 30 | `s3.length` | mass | float | m | 1 | 30 | 6.0 | 0.1 | none | |
| 31 | `s3.dry_com` | mass | float | m | 0 | 30 | 2.5 | 0.1 | none | |
| 32 | `s3.prop_com` | mass | float | m | 0 | 30 | 2.0 | 0.1 | none | |
| 33 | `ref_area` | aero | float | m^2 | 0.05 | 300 | 10.75 | 0.01 | none | reference area |
| 34 | `ref_length` | aero | float | m | 0.2 | 15 | 3.7 | 0.01 | none | caliber for static margin |
| 35 | `cd0` | aero | float | 1 | 0.05 | 1.5 | 0.30 | 0.01 | rel 0.080 | zero-lift drag scale |
| 36 | `wave_drag_scale` | aero | float | 1 | 0 | 2.5 | 1.0 | 0.05 | none | transonic wave drag scale |
| 37 | `cl_alpha` | aero | float | rad^-1 | 0.5 | 8 | 3.2 | 0.1 | rel 0.050 | lift slope |
| 38 | `cp_offset` | aero | float | m | -10 | 100 | 30 | 0.1 | abs 0.05 | x_CoP from stack base |
| 39 | `aero_curve_id` | aero | enum | 1 | 0 | 2 | 0 | 1 | none | 0 generic, 1 slender, 2 blunt |
| 40 | `gimbal_limit` | guidance | float | rad | 0 | 0.35 | 0.14 | 0.005 | abs 0.005 | |
| 41 | `gimbal_rate` | guidance | float | rad/s | 0.05 | 2.0 | 0.5 | 0.01 | none | |
| 42 | `gimbal_tau` | guidance | float | s | 0.01 | 0.5 | 0.08 | 0.005 | rel 0.100 | first-order lag |
| 43 | `rcs_torque` | guidance | float | N*m | 0 | 500000 | 20000 | 100 | none | attitude jets |
| 44 | `rcs_tau` | guidance | float | s | 0.02 | 1.0 | 0.1 | 0.01 | none | |
| 45 | `pitch_kick` | guidance | float | deg | 0 | 25 | 3.0 | 0.1 | abs 0.20 | gravity-turn kick |
| 46 | `pitch_kick_duration` | guidance | float | s | 1 | 30 | 8.0 | 0.1 | none | |
| 47 | `guidance_mode` | guidance | enum | 1 | 0 | 3 | 1 | 1 | none | 0 manual, 1 gravity turn, 2 orbit insert, 3 landing |
| 48 | `target_orbit_alt` | guidance | float | m | 100000 | 600000 | 200000 | 1000 | none | |
| 49 | `landing_burn_alt` | guidance | float | m | 500 | 8000 | 2500 | 50 | none | |
| 50 | `launch_lat` | environment | float | deg | -90 | 90 | 28.5 | 0.1 | none | |
| 51 | `launch_lon` | environment | float | deg | -180 | 180 | -80.6 | 0.1 | none | |
| 52 | `launch_alt` | environment | float | m | 0 | 5000 | 0 | 1 | none | pad elevation |
| 53 | `launch_azimuth` | environment | float | deg | 0 | 360 | 45 | 0.1 | abs 0.25 | clockwise from north |
| 54 | `wind_speed` | environment | float | m/s | 0 | 100 | 5 | 0.5 | abs 1.5 | at 10 m |
| 55 | `wind_dir` | environment | float | deg | 0 | 360 | 270 | 1 | abs 5 | direction wind comes from |
| 56 | `wind_shear_index` | environment | float | 1 | 0 | 3 | 1.0 | 0.1 | none | R2 formula |
| 57 | `max_q_limit` | environment | float | Pa | 5000 | 100000 | 35000 | 500 | none | gauge and mission threshold only |
| 58 | `max_g_limit` | environment | float | 1 | 1 | 15 | 6 | 0.1 | none | gauge and mission threshold only |

Parameter i18n key format is dotted everywhere (R5): `param.<id>.label` and `param.<id>.desc`, for example `param.s1.prop_mass.desc`. Locales live in `static/js/locales/<code>.js`, owned by [[design-a11y-offline]].

## 3. Dispersion

Dispersion applies to MC runs only, never nominal runs.

- Relative: `clamp(v * (1 + sigma * z), min, max)`.
- Absolute: `clamp(v + sigma * z, min, max)`.
- Sids without a dispersion block stay nominal.
- Distribution: normal, truncated at `abs(z) > 3` (schema `dispersion` block, `truncate_sigma: 3`).
- Deterministic RNG and MC row layout: see [[physics-and-abi]] and [[ADR-014 Chunked Monte Carlo with SplitMix64]].

## 4. Presets (final, estimates)

All presets are sparse sid overrides on schema defaults ([[ADR-013 Presets as Sparse Overlays]]). UI shows `presets.calibrationNote`: `Values are estimates for teaching. They are not manufacturer data.` Default selection: `falcon9`.

| Preset | Overrides | Calibration target |
|---|---|---|
| `sounding` | `s1.prop_mass 330`, `s1.dry_mass 80`, `s1.thrust_vac 26000`, `s1.isp_vac 230`, `s1.exit_area 0.09`, `s1.restarts 0`, `s2.prop_mass 0`, `s2.dry_mass 0`, `s2.thrust_vac 0`, `s3.prop_mass 0`, `s3.dry_mass 0`, `s3.thrust_vac 0`, `payload_mass 20`, `fairing_mass 0`, `s1.diameter 0.45`, `s1.length 5.8`, `s1.dry_com 3.2`, `s1.prop_com 1.6`, `ref_area 0.159`, `ref_length 0.45`, `cd0 0.42`, `cl_alpha 2.4`, `cp_offset 4.1`, `gimbal_limit 0.10`, `gimbal_rate 0.4`, `gimbal_tau 0.06`, `rcs_torque 300`, `pitch_kick 0`, `pitch_kick_duration 1`, `guidance_mode 0` | apogee 108 to 132 km (target 123 km), solo flight |
| `electron` | `s1.prop_mass 9300`, `s1.dry_mass 900`, `s1.thrust_vac 270000`, `s1.isp_vac 343`, `s1.exit_area 0.45`, `s1.restarts 0`, `s1.diameter 1.2`, `s1.length 12.1`, `s1.dry_com 6.0`, `s1.prop_com 4.0`, `s2.prop_mass 2200`, `s2.dry_mass 200`, `s2.thrust_vac 25800`, `s2.isp_vac 343`, `s2.exit_area 4.0`, `s2.ignition_delay 3`, `s2.diameter 1.2`, `s2.length 2.4`, `s2.dry_com 1.2`, `s2.prop_com 0.9`, `s3.prop_mass 0`, `s3.dry_mass 0`, `s3.thrust_vac 0`, `payload_mass 300`, `fairing_mass 50`, `ref_area 1.13`, `ref_length 1.2`, `cd0 0.32`, `cl_alpha 3.0`, `cp_offset 8.6`, `gimbal_limit 0.12`, `rcs_torque 1500`, `guidance_mode 2`, `target_orbit_alt 200000` | 180 to 250 km orbit, e < 0.01, propellant margin > 0; ideal dv 9,660 m/s |
| `falcon9` | schema defaults; `s1.restarts 1`, `guidance_mode 2`, `target_orbit_alt 200000` | 200 km circular orbit, e < 0.01, propellant margin > 0 |
| `saturnv` | `s1.prop_mass 2150000`, `s1.dry_mass 131000`, `s1.thrust_vac 38400000`, `s1.isp_vac 304`, `s1.exit_area 55`, `s1.restarts 0`, `s1.diameter 10.1`, `s1.length 42`, `s1.dry_com 20`, `s1.prop_com 15`, `s2.prop_mass 456000`, `s2.dry_mass 36000`, `s2.thrust_vac 5140000`, `s2.isp_vac 421`, `s2.exit_area 27`, `s2.ignition_delay 4`, `s2.diameter 10.1`, `s2.length 24.9`, `s2.dry_com 12`, `s2.prop_com 9`, `s3.prop_mass 106000`, `s3.dry_mass 13500`, `s3.thrust_vac 1000000`, `s3.isp_vac 421`, `s3.exit_area 12`, `s3.ignition_delay 4`, `s3.diameter 6.6`, `s3.length 17.8`, `s3.dry_com 9`, `s3.prop_com 7`, `payload_mass 45000`, `fairing_mass 0`, `ref_area 80`, `ref_length 10.1`, `cd0 0.35`, `cl_alpha 2.8`, `cp_offset 38`, `gimbal_limit 0.12`, `rcs_torque 150000`, `guidance_mode 2`, `target_orbit_alt 185000` | 180 to 200 km parking orbit, e < 0.01 |

Electron stage 2 with `s2.exit_area 4.0` only ignites above dense atmosphere. Calibration values are analytic starts; Rust feasibility tests must pass before `missions-data.js` is frozen.

## 5. Locked reconciliation rows

Verbatim from the original plan drift log:

| # | Drift item | Decision | Impact |
|---|---|---|---|
| R2 | Wind formula for sid 56 | `index = 0`: constant. `index > 0`: `v(h) = min(v10 * (max(h,10)/10)^(0.14*index), 120 m/s)`. Fade factor 1 below 30 km, linear to 0 at 60 km. | Schema note, SA1 |
| R3 | Electron preset ideal dv 8,455 m/s cannot orbit | Amend preset overrides: `s1.prop_mass 9300`, `s1.dry_mass 900`, `s1.thrust_vac 270000`, `s1.isp_vac 343`, `s1.exit_area 0.45`, `s2.prop_mass 2200`, `s2.dry_mass 200`, `s2.isp_vac 343`. Ideal dv 9,660 m/s, SL T/W 1.77. Schema defaults stay Falcon 9-class. | Presets |
| R4 | Sounding preset overflies 120 km | `sounding.s1.prop_mass 330` kg (was 450). Ideal dv 3,290 m/s, estimated apogee 123 km, gate 108 to 132 km. | Presets |
| R5 | Parameter i18n key format had an underscore example | Dotted ids everywhere: `param.<id>.label` and `param.<id>.desc`, for example `param.s1.prop_mass.desc`. | Schema, i18n |
| R25 | Earth angle and landing metrics | Lock `theta = omega_E * t_s` with `omega_E = 7.2921150e-5 rad/s`, ECI axes equal ECEF at `t = 0` (from ABI state). `r_E = Rz(-theta) r_I`. Grading computes `v_E = Rz(-theta) v_I - omega_E x r_E`; `v_v = v_E . u_up_E`; `v_h = abs(v_E - v_v u_up_E)`; `miss = norm((r_E - r_pad) - ((r_E - r_pad) . u_pad) u_pad)`; `tilt` per R6. No ABI change. SA2 uses the same `theta` formula. | SA1, SA2, SA3 |
| R27 | Karman Hop default preset failed 6 g with Sounding | Mission 1 default vehicle is Electron preset, `guidance_mode = 2`, `target_orbit_alt = 200000`. Any preset may be flown. Sounding still passes with manual throttle near 30 percent or lower. SA1 freezes one passing configuration per mission in `guidance_missions.rs`. | Missions |

## 6. Open calibration items

- Calibration values are analytic starts; Rust feasibility tests (`guidance_missions.rs`, release) must pass before `missions-data.js` is frozen.
- Tune only values inside schema bounds during P4 to P7. Locked defaults and criteria do not change without a new ADR ([[plan]]).
- Electron and Falcon 9 margins are narrow (about 200 to 500 m/s): tune `pitch_kick`, `pitch_kick_duration`, Electron preset masses and thrust, and the frozen MECO state within bounds. If no pass, report measured shortfall, do not weaken criteria.
- Sounding apogee gate: 108 to 132 km (target 123 km). Electron orbit gate: 180 to 250 km, e < 0.01. Falcon 9: 200 km circular, e < 0.01. Saturn V: 180 to 200 km parking orbit, e < 0.01.
- Schema fetch or version mismatch: deck shows error, Apply disabled, renderer stays idle in 1D ([[renderers-and-device-mode]]).
- Custom presets: max 20, full 58-value schema validation before save ([[ADR-013 Presets as Sparse Overlays]]).

## 7. Mission thresholds and schema coupling

Mission defaults and pass criteria are in [[missions-guides-quiz]]. Gauge thresholds use sid 57 (`max_q_limit`) and sid 58 (`max_g_limit`) only; they are not physics limits. Physics consumption of every parameter is in [[physics-and-abi]]. Cross-links: [[plan]] | [[physics-and-abi]] | [[renderers-and-device-mode]] | [[missions-guides-quiz]] | [[design-a11y-offline]].
