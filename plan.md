---
tags:
  - project/rocket-simulator
  - aerospace
  - wasm
  - rust
  - plan
  - graphify
aliases:
  - Rocket Simulator Plan
  - Rocket Simulator
  - Rocket-Simulator
  - Rocket Simulator Master Index
status: planned
pillar: Master Index
stack:
  - Rust
  - WebAssembly (wasm-bindgen, target web)
  - Vanilla ES Modules
  - Three.js 0.170.0
  - Chart.js 4.4.1
  - Canvas 2D
  - SVG
  - CSS custom properties
  - Python 3 standard library
  - FastAPI (optional parity server)
created: 2026-12-22
updated: 2026-12-23
schema_version: 1
abi_version: 1
---
# Rocket Simulator: Master Index

Plan only. Zero implementation code. Root: `projects/Rocket-Simulator/` (vault path `Projects/Rocket-Simulator/`).

This file is the Master Index. Detailed contracts live in five atomic notes. Together the six files preserve the full original plan with zero data loss.

| Note | Owns | Pillar |
|---|---|---|
| [[physics-and-abi]] | State manifold, ECI/ECEF/body frames, propulsion, aero, US76, gravity, RK4, events, guidance laws, `sim_load_state`, 64-slot Float64Array ABI, engine bridge, cargo test gates | Physics Core |
| [[parameters-and-presets]] | Schema contract, 58-parameter table (sid 1..58), dispersion, 4 vehicle presets, open calibration items | Schema and Presets |
| [[renderers-and-device-mode]] | Renderer contract, hardware capability probe, 1D/2D/3D classification, startup modal, Settings switcher, 1D/2D/3D stateless renderer contracts, 61-glyph SVG sprite | Renderers and Mode |
| [[missions-guides-quiz]] | Playground, charts, Monte Carlo, tutorial, 4 graded GNC missions, interactive guides, procedural quiz, parser vectors, symbol palette, equations sheet | Lab and Learn |
| [[design-a11y-offline]] | WCAG colour tokens, visual/motion/copy bans, 20-language i18n and RTL, Settings accessibility, legal pages, SEO, offline ZIP pipeline, CI | Shell and Offline |

Graph nodes: [[LLN Invariants]] | [[WASM Telemetry ABI v1]] | [[Schema parameters.json]] | [[Engine Bridge Contract]] | [[Pillar 1 Physics Core]] | [[Pillar 2 Renderers and Mode]] | [[Pillar 3 Lab and Learn]] | [[Pillar 4 Shell and Offline]] | [[Verification Matrix]] | [[Rocket Simulator File Tree]]

All drift requests are resolved in the owning notes; locked names, sids, offsets and tokens from Phase 0 do not change except where marked "amended". R1 to R30 are kept verbatim: R1, R6 to R12, R25 and R26 in [[physics-and-abi]]; R2 to R5, R25 and R27 in [[parameters-and-presets]]; R13, R14 and R18 to R22 in [[renderers-and-device-mode]]; R11, R14, R15, R19, R20, R26, R27 and R28 in [[missions-guides-quiz]]; R15 to R24, R29 and R30 in [[design-a11y-offline]].

## Implementation status (2026-12-23)

- **Slice 1, Physics Core and ABI: done.** `rust-engine/` is split into submodules under 300 LOC. `cargo test --release` and clippy pass. `static/wasm/` holds the wasm-pack build (24 exports, runtime `ring_offset` 1090944, `events_offset` 1615232, ring stride 64 f64, events stride 8 f64).
- **Calibration gates:** electron SECO 605.93 s, 199.003 / 203.643 km, ecc 0.00035, prop_frac 0.0084. falcon9 SECO 698.86 s, 199.025 / 203.584 km, ecc 0.00035, prop 4505.8 kg, prop_frac 0.0086. saturnv SECO 855.12 s, 199.003 / 203.493 km, ecc 0.00034, prop 45832.2 kg, prop_frac 0.0169. sounding max_alt 111749 m, prop_frac 0.0000. booster soft=false, t 373.28 s, miss 414531 m, v_td 2.148 m/s, tilt 2.211 deg, prop 584.8 kg, prop_frac 0.0237. karman_hop apo 203643 m, max_n 5.961.
- **Slice 2, Renderers and Device Mode and shell foundation: done and audited.** Shipped: 8 CSS files plus 3 renderer fragments (`renderers-3d.css`, `renderers-deck.css`, `renderers-charts.css`), shell modules (`storage-keys.js`, `theme-init.js`, `modals.js`, `audio.js`, `i18n.js`, `shell.js`), device probe and modal (`device-mode.js`, `device-mode-modal.js`), canonical WASM bridge (`sim-bridge.js`, `sim-bridge-wasm.js`; replaces `engine-bridge.js`), renderer contract and registry, 1D renderer (`render1d.js`), 2D renderer (`render2d.js`, `render2d-trajectory.js`, `render2d-navball.js`), `index.html`, `playground.html`, 61-glyph `icons.svg`, `favicon.svg`, `og-card.svg`, `og-card.png`, `_headers`.
- **Slice 3 core, lab shell and 3D: done.** Shipped: Three.js 0.170.0 and Chart.js 4.4.1 vendored under `static/js/vendor/`, 3D renderer (`render3d.js`, `render3d-world.js`, `render3d-vehicle.js`, `render3d-cameras.js`, `render3d-math.js`) with cameras `pad`, `orbit`, `earth`, `vehicle`, sparse preset store and custom preset CRUD (`presets.js`, `presets-data.js`, `presets-schema.js`), 58-parameter deck (`param-deck.js`, `param-custom-modal.js`), telemetry charts and dyscalculia table (`telemetry-charts.js`, `telemetry-series.js`, `telemetry-chart-table.js`), chunked Monte Carlo panel (`mc-panel.js`, `mc-splitmix.js`, `mc-stats.js`, `mc-histogram.js`), playground assembly (`playground.js`, `playground-loop.js`, `playground-panels.js`, `playground-ui.js`; replaces `playground-boot.js`), English fragments (`locales/en.js`, `en-presets.js`, `en-charts.js`), `tests/test_browser_gate.py`. Browser gate passes 11/11 on `index.html` and `playground.html`. Not yet shipped: non-English locale tables, missions, guides, quiz.
- **Slice 4A, Missions, Interactive Guides and For Teachers: done (frontend).** Shipped: `missions.html` with 4 graded missions (`karman_hop`, `max_q_survival`, `leo_insertion`, `booster_pinpoint`) driven by live WASM telemetry (`missions-data.js`, `missions-grading.js`, `missions-runner.js`, `missions-view.js`, `missions.js`, `missions.css`), frozen Falcon 9 70 km MECO state in `missions-data.js` (sha256 `757f368a49c3380b154990ec76bf48020bfc81b3a077d20dbea22a1dab46ed47`, verified at Start with WebCrypto), pure telemetry grading with R25/R6 landing metrics and locked score formulas, and the Equations Sheet drawer (`equations-data.js` 14 sections, `equations-drawer.js` export `initEquationsDrawer(triggerSelector): { open(), close() }` via `Layers`); `rocketry-guide.html` and `orbital-guide.html` with 10 live sandboxes (`guides-common.js`, `guides-rocketry.js`, `guides-orbital.js`, `guides.css`); `index.html` For Teachers section (`#teachers`, 5 curriculum rows, deep links `/questions.html?level=ks3|gcse-foundation|gcse-higher|a-level|university`, offline `RocketSim-Offline.zip` note, `layout.css` patch); locale fragments `locales/en-missions.js`, `en-guides.js`, `en-teachers.js` merged by `i18n.js`; `tests/test_slice4a_gate.py` browser gate passes 23/23 (exit 0); `tests/gen_meco_state.mjs` regenerates the MECO seed from the built WASM. Known boundary: `booster_pinpoint` is not passable with the current engine; landing guidance skips boostback by design and the stage crashes about 414.5 km downrange, so `miss <= 50 m` fails. Grading is honest and criteria are unchanged. `presets-data.js` built-ins still differ from the calibrated `schema/presets/*.json`; missions use `REFERENCE_PRESETS` overlays. Not yet shipped: quiz (`questions.html`), download, privacy, terms and 404 pages, non-English locale tables, offline ZIP.
- **Slice 4B, Procedural Quiz: done (frontend).** Shipped: `questions.html` with curriculum levels `ks3`, `gcse-foundation`, `gcse-higher`, `a-level`, `university` (All filter plus `?level=` preselect with `all` fallback), topic and difficulty filters, For Teachers quick-filter summary, symbol palette (`Δ`, `Isp`, `μ`, `π`, `√`, `×10^`, `°` inserted at the cursor), score/streak counters, worked derivation panel with `--font-math` and `.dys-table`, and Equations Sheet drawer trigger `#equationsBtn` via `initEquationsDrawer('#equationsBtn')`. Parser: `static/js/quiz-parser.js` exports `parseStudentAnswer(raw, expectedUnit): { ok, value, siValue, unit, errorCode }` plus helpers `quiz-parser-units.js` and `quiz-parser-eval.js` (forgiving whitespace, thousands commas, scientific notation, SI prefixes, compound units, angles, dimensionless ratios, tolerances, and distinct `syntax`, `unknown-unit`, `unit-mismatch`, `range` codes). Engine and templates: `static/js/quiz-engine.js` exports `createQuizEngine(seed): { nextQuestion(filters), gradeAnswer(question, rawInput), getStats(), resetSession() }` with SplitMix64 determinism, 32 numeric templates + 8 concept items tagged across all five levels, 80/20 numeric/concept bags, 64-recent FNV-1a no-repeat and `rs-quiz-session` persistence (seed, counters, recent hashes, active filters); helpers `quiz-engine-session.js`, `quiz-engine-grade.js`, `quiz-templates.js` and `quiz-templates-{util,ks3,gcse,alevel,university,concepts}.js`. UI: `static/js/quiz-ui.js`, `static/js/quiz-ui-view.js`, `static/css/quiz.css`; locale fragment `static/js/locales/en-quiz.js` (254 keys) merged by `i18n.js`; `quizSession` added to `JSON_KEYS` in `storage-keys.js`. Frozen DOM IDs: `#quizLevelFilter`, `#quizTopicFilter`, `#quizPrompt`, `#quizSymbolPalette`, `#quizAnswerInput`, `#quizSubmitBtn`, `#quizHintBtn`, `#quizNextBtn`, `#quizFeedback`, `#quizDerivation`, `#quizScore`, `#quizStreak`, `#equationsBtn`, `#equationsDrawer`, `#liveRegion`. `tests/test_quiz_gate.py` passes 59/59 (exit 0): Node unit assertions (parser vectors, 40 items x 5 levels, determinism, no-repeat, session size/corrupt recovery, locale key parity) and Playwright checks on `questions.html` (`?level=gcse-foundation`, `?level=gcse-higher`, `?level=bogus`, palette insertion, invalid/unit-mismatch/wrong/correct grading, derivation reveal, drawer Escape close, zero console/CSP errors, 320px and 1440px zero overflow). All authored Slice 4B files stay under 300 lines. Not yet shipped: download, privacy, terms and 404 pages, non-English locale tables, offline ZIP.
- **Slice 4C & v1.0.0, Shell, legal, 20 locales and offline release: done.** Merged the six English fragments into a single flat `static/js/locales/en.js` (1228 keys, default export) and removed the fragments. Shipped `static/js/locales-index.js` (`LOCALE_TABLES`, ordered `LANGUAGES` metadata with native endonyms and `dir`) and refactored `static/js/i18n.js` to import all 20 complete locale tables (`en, es, fr, tr, el, it, de, pt, nl, zh, pl, ru, hi, ur, syl, ar, id, si, ga, cy`, 1:1 key and `{placeholder}` parity, RTL only `ur`/`ar`) plus `data-i18n*` handling and `rs:langchange`. `theme-init.js` now imports `storage-keys.js` and sets pre-paint `lang`/`dir` (`ur`/`ar` RTL). All six existing pages have global header/footer links and canonical/OG/Twitter tags on the production Workers host; `index.html` canonical is the production Workers host and stays under 300 lines (264). New pages `download.html`, `privacy.html`, `terms.html`, `404.html` (`noindex`, no canonical/OG, root-relative assets), `static/js/download.js`, `static/js/privacy.js` (all 17 `rs-*` keys including `rs-quiz-session`), `static/css/legal.css` (33 lines, tokens only), `_headers` path-level `Cache-Control: no-store` for the checksum file, `_redirects` extensionless 200 rewrites, `robots.txt`, 9-URL `sitemap.xml`, MIT `LICENSE` (Copyright (c) 2026 Zayan Raid) and `THIRD_PARTY_NOTICES.md` (Three.js 0.170.0, Chart.js 4.4.1, Rust crate list). Offline release: stdlib `build_offline.py` (deterministic `RocketSim-Offline.zip`, `ZIP_DATE` 2026-12-22, file-only sorted POSIX entries, `0o755` LF-only `Start_RocketSim_Offline.sh`, dual lowercase SHA-256 in root and `static/`), `offline_server.py` (119 lines, loopback only, `.wasm` MIME, extensionless `.html` fallback, `--no-browser`), `Start_RocketSim_Offline.bat` and `.sh`, optional `web_app.py` (FastAPI `/api/health`, `/api/schema`), `README.md`, `.gitignore`. Pre-flight aligned `presets-data.js` built-ins with calibrated `schema/presets/*.json`; `mc-panel.js` yields before the first progress chunk. `missions-grading.js` is unchanged and `missions.booster_pinpoint` terminal guidance tuning is deferred. Verification gates (all exit 0, FAIL=0, BLOCKED=0): `test_loc` 4/4, `test_i18n` 7/7 (246 technical/formula/unit keys allowlisted in `tests/i18n_same_as_english.json`), `test_bans` 24/24, `test_offline` 9/9, `test_browser_gate` 11/11, `test_quiz_gate` 59/59, `test_full_e2e` 6/6. Release ZIP SHA-256 is recorded in `RocketSim-Offline.zip.sha256`. Open items: native review of the 19 non-English tables is pending; legacy pre-Slice 4C gate tests are exempt from the 300-line cap in `test_loc.py`; `booster_pinpoint` remains unpassable as noted above.
- **Known limits:** the playground rAF loop lives in `playground.js` and `playground-loop.js`. 3D mount or context-loss falls back to 2D without persisting `rs-device-mode` and shows `device.fallback`. Monte Carlo runs deterministic batches in WASM (`rust-engine/src/mc_batch.rs`, `run_mc_batch`) through a pre-warmed module worker pool (`mc-panel.js`, `mc-pool.js`, `mc-worker.js`, `mc-math.js`) with Transferable `Float64Array` results, `<= 30`-trial progress chunks, `{ type: 'cancel' }` broadcast, a direct-WASM `file://` fallback and a `window.__lastMcDurationMs` timing stamp. The pool pre-warms 4 to 8 workers with stored `readyPromise` values and lazily boosts lanes up to `min(12, hardwareConcurrency)` on drawer open or first run. The optional FastAPI runner `py web_app.py` starts uvicorn on the first free port from 8000 using a fast bind probe (`SO_EXCLUSIVEADDRUSE` on Windows, `SO_REUSEADDR` on POSIX), supports `--no-browser` / `NO_OPEN=1` and keeps `uvicorn web_app:app` working. `three@0.170.0` ships one self-contained `three.module.min.js` (no `three.core.min.js`), per R22 adaptive note. Browser gate uses the Playwright Chromium build with SwiftShader WebGL2 flags.

- **Slice 5, Curriculum levels, shortcuts, worker Monte Carlo, chrome polish and proprietary legal: done.** Shipped `static/js/curriculum.js` (159 lines; `LEVELS`, `getLevel`, `setLevel`, `isParamVisible`, `getLevelConfig`, `bindLevelSelects`; all 58 sids mapped cumulatively across `ks3` 4 core controls [1,3,19,45], `gcse-foundation`, `gcse-higher`, `a-level`, `university`; 4 presets, 9 guide sections, 14 equations, 4 missions; writes `rs-level`, sets `html[data-level]`, dispatches `rs:levelchange`, auto-binds `#globalLevelSelect` and `#settingsLevelSelect`), `static/js/param-deck.js` level filtering, `static/js/shortcuts.js` (187 lines; `registerShortcuts`, `initGlobalShortcuts`, `#shortcutsModal` + `#shortcutsList`, editable-target guard, `?`, Escape, `Alt+1..5`, `Alt+T`, `Alt+S`, `Alt+E`, `g h/p/m/q` chords, page scopes for Playground, Missions and Quiz), non-blocking Monte Carlo (`mc-math.js` DOM-free helpers, `mc-worker.js` module worker with zero `window`/`document` references and batches of 15, `mc-panel.js` worker lifecycle with `#mcProgressBar`, `#mcProgressText`, instant `#mcCancelBtn` terminate and `#mcCanvas`, `playground-mc.css` with `min-height: 340px`), header/settings polish (`settings-view.js` split from `shell.js`, 2-column scrollable language button list, `#settingsShortcutsBtn`, `components-modals.css`, `.level-select` responsive LTR/RTL header in `layout.css`), home/legal (`index.html` 235 lines with level cards, 3 launch cards and tabbed `#teachers`, `home.js`, `home.css`, proprietary `LICENSE`/`terms.html` with `Copyright (c) 2026 Zayan Raid. All Rights Reserved.` and England and Wales jurisdiction, open-source attributions kept in `THIRD_PARTY_NOTICES.md`). Locales: 10 new keys (`level.label`, `level.ks3`, `level.gcseFoundation`, `level.gcseHigher`, `level.aLevel`, `level.university`, `mc.cancel`, `mc.progress`, `shortcuts.title`, `shortcuts.hint`) in all 20 tables (1228 keys; allowlist 246); `theme-init.js` sets pre-paint `data-level`; `_headers` CSP includes `worker-src 'self'`. Gates (all exit 0, FAIL=0, BLOCKED=0): `test_loc` 4/4, `test_i18n` 7/7, `test_bans` 24/24, `test_offline` 9/9, `test_browser_gate` 11/11, `test_quiz_gate` 59/59, `test_full_e2e` 6/6, `test_curriculum_perf` 19/19 (plus `test_slice4a_gate` 23/23). Offline ZIP rebuilt by `build_offline.py` (see `RocketSim-Offline.zip.sha256` for the current digest).
- **Slice 5B and v1.1.0, Level-adaptive Playground, interactive Missions, synced Guides/Quiz and E2E gates: done.** Shipped: parameter range sliders with 60 ms debounce, level banner and show-all toggle (`param-deck.js`); workspace tabs and plain vs full ECI/ECEF/quaternion telemetry (`playground-workspace.js`, `playground-layout.css`); pre-warmed module Monte Carlo worker pool (`mc-panel.js`, `mc-pool.js`, `mc-worker.js`, `mc-math.js`; 4 to 8 workers with stored `readyPromise`, lazily boosting lanes up to `min(12, hardwareConcurrency)` on drawer open or first run, distinct split seeds per worker, Transferable `Float64Array` replies, `<= 30`-trial progress chunks, `{ type: 'cancel' }` broadcast, direct-WASM `file://` fallback) over a SIMD WASM batch kernel (`rust-engine/src/mc_batch.rs`, `run_mc_batch`; `opt-level = 3`, LTO, codegen-units 1, panic abort, `-C target-feature=+simd128`, wasm-opt `-O4 --enable-simd`) with `window.__lastMcDurationMs` timing; mission cards, 58-parameter level-filtered `#missionTunePanel` and `#missionLiveControls` (`mission-controls.js`), pause and live command hooks (`missions-runner.js`), recovery grading on MECO altitude >= 65000 m, landing burn and touchdown speed <= 15 m/s (`missions-grading.js`); quiz default level and two-way `#quizLevelFilter` sync (`quiz-ui-state.js`) plus `Shift+H`/`Shift+D` shortcuts; live guide and equation level highlighting (`guides-common.js`, `equations-drawer.js`); modal overflow guards (`components-modals.css`); 30 new locale keys (1228 total, allowlist 246) in all 20 tables; Playwright gate `tests/test_missions_playground_e2e.py` (21/21) with 320 to 1920 light, dark, high-contrast and colourblind sweep; 120-run Monte Carlo check recorded at 12.56 s before the v1.1.0 batch/pool work. Optional FastAPI runner: `py web_app.py` starts uvicorn on the first free port from 8000 using a fast bind probe (`SO_EXCLUSIVEADDRUSE` on Windows, `SO_REUSEADDR` on POSIX), supports `--no-browser` / `NO_OPEN=1`, prints an ASCII local URL, exits cleanly on Ctrl+C and keeps `uvicorn web_app:app` working. Offline ZIP rebuilt by `build_offline.py` (see `RocketSim-Offline.zip.sha256` for the current digest).

## 1. Architecture decisions (16 ADRs)

### ADR-001 Quaternion and State Convention
- **Decision:** ECI frame `I` (z along spin axis, axes equal to ECEF at `t = 0`), ECEF `E` rotates about z with `omega_E = 7.2921150e-5 rad/s`, body `B` with `+X` along the active stack toward the nose, nozzle exit at active stack base, `+Y` right, `+Z = X x Y`. Attitude `q_(I<-B)` is scalar first `[w,x,y,z]`, Hamilton product, maps body vectors to inertial vectors. Kinematics `qdot = 0.5 * q (x) (0, omega_B)`. State `y = [r_I, v_I, q, omega_B, m_prop_1..4]` in `R^17` (k = 4 slots, slot 4 reserved 0; engine supports 3 user stages). Normalize `q` every substep. `r_I` is the active-stack centre of mass position.
- **Why:** Matches the locked ABI ring (slots 12 to 27) and standard rigid-body dynamics. One convention across Rust, renderers and grading prevents sign drift.
- **Consequences:** Pad attitude has body `+X` along geodetic up and body `+Z` along the horizontal launch azimuth projection. Staging moves `r_I` to the new stack CoM with unchanged `q`, `omega_B`, `v_I`. Links: [[WASM Telemetry ABI v1]], [[Physics]], [[physics-and-abi]].

### ADR-002 Physics Lives Only in WASM
- **Decision:** `sim-core` (Rust, `f64`, `#![forbid(unsafe_code)]`) owns all physics, events, grading inputs and Monte Carlo. `sim-wasm` is a thin ABI layer. JS draws and grades only from ring slots, event ring and MC rows. `engine-bridge.js` is the only JS module that calls WASM exports.
- **Why:** One tested source of numerical truth. No second physics implementation to drift.
- **Consequences:** Guide widgets use small closed-form JS math only and are labelled as illustrative. Grading is pure JS over telemetry, never physics.

### ADR-003 Telemetry Ring, Event Ring and MC Rows
- **Decision:** Zero-allocation fixed buffers in WASM memory, **amended**: `RING_OFFSET = 64`, ring stride 64 f64 (512 bytes, 64-byte aligned slots at `<offset> + ((seq & 1023) * 512) + slot*8`), capacity 1024 frames (8.53 s at 120 Hz). Events at `EVENTS_OFFSET = 524352`, stride 8 f64 (64 bytes), capacity 256. MC rows stride 16 f64 at caller-allocated buffer. Only ring slots 0 to 62 are used; slot 63 is always 0.0. Use `snapshot` to copy the newest frame before reading. No `f64` NaN or Inf in buffers; sentinel `NA = -1e9`.
- **Why:** Simple, cache-friendly, testable by byte offsets, matches the locked ABI.

### ADR-004 Single Schema Contract
- **Decision:** `schema/parameters.json` is the only parameter source. `sim-core/build.rs` reads it and emits `param_table.rs`; `static/js/params.js` fetches it at boot. 58 sids, contiguous 1 to 58. ABI accepts pairs `[sid, value] * N`.
- **Why:** Typed inputs, Rust validation and i18n keys cannot drift. Links: [[Schema parameters.json]], [[parameters-and-presets]].

### ADR-005 Fixed-Step RK4 and Event Roots
- **Decision:** RK4 at `dt = 1/120 s`. rAF accumulator `acc = min(acc + dt_wall * warp, 256/120)`; `substeps = floor(acc/dt)`; warp set `[1, 2, 5, 10, 25, 50, 100]`. Event guards bracket sign changes; refine with cubic Hermite (6 iterations), fall back to bisection until `dt_root < 1e-6 s`; apply one partial RK4 step to the event time, latch event, continue. Events never skipped at 100x.
- **Why:** Deterministic, frame-rate independent, accurate event times.

### ADR-006 Cold Start for Booster Landing
- **Decision:** Add `sim_load_state(handle, ptr, len) -> i32` per R10. The frozen 70 km MECO state is produced by a Rust test (`mission_seed.rs`) from Falcon 9 preset, seed 0 and stored with SHA-256 in `static/js/missions-data.js`.
- **Why:** The mission requires a start from the stored MECO state. Replaying ascent and switching control mid-flight would depend on UI timing and break determinism.

### ADR-007 Stateless Renderers and Display Trail
- **Decision:** Renderers are pure functions of the current frame plus a display trail and options. One rAF loop lives in `playground.js`. `trail.js` is a bounded 2048-sample display cache fed from ring frames (sample every 0.5 s sim time or 5 km move, 10 f64 per sample). Mode switches re-render the current frame with the same trail. 3D loads lazily. Three.js 0.170.0 is vendored.
- **Why:** Mid-flight 1D to 2D to 3D switch keeps state, pause and history. 1D and 2D never parse Three.js. Links: [[renderers-and-device-mode]].

### ADR-008 Device Mode Selector
- **Decision:** `device-mode.js` probes in a fixed order with `try/catch` and treats unknown as pass. Classification: 1D for no WebGL2, software renderer (`/swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i`), known RAM `<= 2 GB`, or reduced motion (`rs-rm = on`, or `auto` with OS reduce). 3D for hardware WebGL2, cores `>= 4` or unknown, RAM `> 2 GB` or unknown, roomy viewport (`min side >= 768`, or fine pointer, or pointer unknown), motion OK. 2D for compact touch or other mid-GPU. Reduced motion forces 1D live and never auto-upgrades. First-visit modal uses locked copy and recommended tag. Live toggle in Settings.
- **Why:** Honest capability classification without fingerprinting. Links: [[renderers-and-device-mode]].

### ADR-009 i18n Engine and 20 Locale Data Modules
- **Decision:** Per R15. API mirrors LLN. Keys are flat dotted strings. `setLang` sets `<html lang>` and `dir` (`rtl` for `ur`, `ar`), applies translations, dispatches `rs:langchange`. No emoji flags in `LANGUAGES`. `t()` falls back to English, then key. `formatNumber` uses `Intl.NumberFormat(lang)`. Dynamic strings use `english()` only for quiz explanations. `param.<id>.label|desc` keys are generated from schema and owned by Pillar 4 English source.
- **Why:** Under 300 LOC per authored module and full 20-language coverage. Links: [[design-a11y-offline]].

### ADR-010 Tokens Only in Two Files
- **Decision:** Raw hex values exist only in `tokens.css` and `palette-modes.css`. All other CSS, HTML and JS use `var(--token)` or CSS custom properties set from tokens. No raw numeric `z-index`. Radii only `--r-0`, `--r-1`, `--r-2`. Spacing only `--s-1..8`. Scanner enforces.
- **Why:** Palette changes and contrast tests stay mechanical. Links: [[design-a11y-offline]].

### ADR-011 Flat Sharp Editorial Layout
- **Decision:** Flight-manual spec-sheet composition: asymmetric 5/7 and 4/8 splits, numbered procedure rows, 1px rules, spec tables. Mode modal options are stacked full-width spec rows, not cards in a row. No three-card rows, no three-icon-box rows, no symmetrical equal-cadence grids, no bento, no terminal mockups, no skeleton loaders, no eyebrow badges above headlines, no checkmark bullets.
- **Why:** Enforces the hard visual invariants and keeps the instrument-panel feel. Links: [[design-a11y-offline]], [[renderers-and-device-mode]].

### ADR-012 Offline Build Pipeline
- **Decision:** `build_offline.py` (stdlib only): fixed `ZIP_DATE = (2026, 12, 22, 0, 0, 0)`, sorted entries, explicit directory entries (`0o755`), files `0o644` except `.sh` at `0o755`, `ZIP_DEFLATED` level 9, temp file then `os.replace`, `testzip()`, reject any `.sha256` in ZIP. Writes `RocketSim-Offline.zip.sha256` to root and `static/`. Launchers call `offline_server.py` (loopback only, port 0 probe, `.wasm` = `application/wasm`, `.json` = `application/json`, `.js` = `text/javascript`, `Cache-Control: no-store`, CSP headers, serves `404.html` on miss).
- **Why:** Byte-identical rebuilds and correct WASM streaming compile offline. Mirrors LLN pipeline with MIME fix. Links: [[design-a11y-offline]].

### ADR-013 Presets as Sparse Overlays
- **Decision:** Schema defaults equal Falcon 9-class. Presets in `presets.js` override only the sids that differ. Custom presets stored in `rs-custom-presets` after full schema validation (max 20). No `/api/presets`.
- **Why:** One numeric source for physics, no server duplicate. Links: [[parameters-and-presets]], [[missions-guides-quiz]].

### ADR-014 Chunked Monte Carlo with SplitMix64
- **Decision:** Per R11, amended in v1.1.0. The UI pre-warms 4 to 8 module workers (`mc-pool.js`, `mc-worker.js`, `mc-panel.js`; lazily boosting lanes up to `min(12, hardwareConcurrency)` on drawer open or first run) over a SIMD WASM batch kernel (`rust-engine/src/mc_batch.rs`, `run_mc_batch`) that runs N trials per call with stack-reused state and deterministic split seeds. Progress posts in chunks of at most 30 trials; `{ type: 'cancel' }` broadcasts to workers; results return as Transferable `Float64Array`; a direct-WASM fallback runs on `file://`. `mc-splitmix.js` and `mc-math.js` generate seeds and statistics; Rust uses the same SplitMix64. Truncated normal dispersion with rejection at `abs(z) > 3`.
- **Why:** Responsive UI with cancel without changing the locked `mc_run` ABI. Links: [[physics-and-abi]], [[missions-guides-quiz]].

### ADR-015 Pure Telemetry Grading
- **Decision:** `grading.js` is pure. Inputs: frame snapshots (or copies), events, mission id, params. `missions.js` streams every new frame into an accumulator (extrema only), so ring wrap at 1024 frames loses nothing. Output `{ mission_id, pass, grade, score, metrics, failed_criteria, t_end_s }`. `n = abs(accel_I)/g0` (R26). Landing metrics use R25 and R6 formulas. Pass criteria are compared without epsilon; rounding only for display.
- **Why:** Missions judge what the engine produced, with no hidden state. Links: [[missions-guides-quiz]], [[physics-and-abi]].

### ADR-016 Scope Limits
- **Decision:** Single active vehicle. Detached stages are not simulated after separation; 3D shows deterministic separation debris computed from the separation event, not a continuing booster body. Fairing stays attached. No server-side simulation. Teaching estimates for atmosphere, aero tables and presets; not operational.
- **Why:** Honest limits. Cold-start booster landing exists only through the frozen MECO state, not by re-simulating a detached booster. Links: [[renderers-and-device-mode]], [[design-a11y-offline]].

## 2. Exact file tree (LOC estimates)

[[Rocket Simulator File Tree]]. All authored files under 300 lines. Generated locale data, vendor, wasm output, icons sprite and Rust test fixtures are exempt from the LOC test.

```
projects/Rocket-Simulator/
├─ plan.md                                      this file (Master Index)
├─ physics-and-abi.md                           Pillar 1 note
├─ parameters-and-presets.md                    schema and presets note
├─ renderers-and-device-mode.md                 Pillar 2 note
├─ missions-guides-quiz.md                      Pillar 3 note
├─ design-a11y-offline.md                       Pillar 4 note
├─ README.md                                    ~80
├─ LICENSE                                      MIT, 2026 Zayan
├─ THIRD_PARTY_NOTICES.md                       ~40
├─ index.html ~180 | playground.html ~210 | missions.html ~160
├─ rocketry-guide.html ~180 | orbital-guide.html ~170 | questions.html ~150
├─ download.html ~140 | privacy.html ~160 | terms.html ~170 | 404.html ~70
├─ robots.txt ~4 | sitemap.xml ~40 | _headers ~7 | _redirects ~3
├─ build_offline.py ~170 | offline_server.py ~110
├─ Start_Rocket_Simulator_Offline.bat ~85 | Start_Rocket_Simulator_Offline.sh ~85
├─ schema/
│  └─ parameters.json                           58 params, sids 1..58, dispersion blocks
├─ server/
│  ├─ app.py ~90 | requirements.txt ~4
├─ .github/workflows/release.yml ~75
├─ rust-engine/
│  ├─ Cargo.toml ~25 | Cargo.lock | rust-toolchain.toml ~5
│  ├─ sim-core/
│  │  ├─ Cargo.toml ~20 | build.rs ~95
│  │  ├─ src/lib.rs ~55 | vec3.rs ~90 | quat.rs ~130 | frames.rs ~165 | params.rs ~230
│  │  ├─ src/schema.rs ~45 | error.rs ~70 | massprops.rs ~200 | atmosphere.rs ~230
│  │  ├─ src/gravity.rs ~75 | orbit.rs ~110 | aero_tables.rs ~190 | aero.rs ~250
│  │  ├─ src/propulsion.rs ~170 | dynamics.rs ~260 | events.rs ~240 | telemetry.rs ~210
│  │  ├─ src/sim.rs ~280 | rng.rs ~80 | mc.rs ~200
│  │  ├─ src/guidance/mod.rs ~110 | ascent.rs ~260 | orbit.rs ~170 | landing.rs ~280 | impact.rs ~130
│  │  └─ tests/ tsiolkovsky.rs | kepler_j2.rs | hohmann.rs | integrator_events.rs
│  │            atmosphere.rs | aero_mass.rs | abi_layout.rs | determinism_mc.rs
│  │            schema_contract.rs | guidance_missions.rs | mission_seed.rs
│  └─ sim-wasm/
│     ├─ Cargo.toml ~20
│     └─ src/lib.rs ~150 | rt.rs ~150 | mem.rs ~80
├─ static/
│  ├─ favicon.svg | icons.svg (61 symbols) | og-card.svg | og-card.png
│  ├─ RocketSim-Offline.zip.sha256               generated, committed copy
│  ├─ css/ tokens.css ~210 | palette-modes.css ~190 | themes.css ~130 | layout.css ~240
│  │       components-core.css ~260 | components-forms.css ~230
│  │       components-overlays.css ~210 | renderers.css ~180 | quiz.css
│  ├─ wasm/ rocket_sim.js | rocket_sim_bg.wasm | rocket_sim.d.ts   (wasm-pack output, committed)
│  ├─ js/
│  │  ├─ engine-bridge.js ~250 (SA1) | params.js ~150 (SA1)
│  │  ├─ render-contract.js ~110 | trail.js ~95 | navball.js ~85
│  │  ├─ device-mode.js ~200 | device-mode-modal.js ~130 | renderer-registry.js ~40
│  │  ├─ renderer1d.js ~240 | renderer2d.js ~220 | render2d-scene.js ~270
│  │  ├─ renderer3d.js ~260 | render3d-world.js ~230 | render3d-vehicle.js ~280
│  │  ├─ render3d-shaders.js ~190 | render3d-cameras.js ~200 | render3d-navball.js ~170
│  │  ├─ playground.js ~190 | playground-controls.js ~170 | paramdeck.js ~250 | presets.js ~180
│  │  ├─ telemetry-view.js ~150 | charts.js ~240 | charts-table.js ~110 | sampling.js ~120
│  │  ├─ montecarlo.js ~230 | mc-view.js ~160 | splitmix64.js ~55 | tutorial.js ~220
│  │  ├─ missions.js ~200 | mission-runner.js ~170 | grading.js ~230 | missions-data.js ~90
│  │  ├─ guide-common.js ~110 | guide-rocketry.js ~250 | guide-rocketry-svg.js ~190
│  │  ├─ guide-orbital.js ~240 | guide-orbital-svg.js ~180
│  │  ├─ quiz-parser.js | quiz-parser-units.js | quiz-parser-eval.js
│  │  ├─ quiz-engine.js | quiz-engine-session.js | quiz-engine-grade.js
│  │  ├─ quiz-templates.js | quiz-templates-util.js | quiz-templates-ks3.js
│  │  ├─ quiz-templates-gcse.js | quiz-templates-alevel.js
│  │  ├─ quiz-templates-university.js | quiz-templates-concepts.js
│  │  ├─ quiz-ui.js | quiz-ui-view.js
│  │  ├─ equations-sheet.js ~220 | equations-data.js ~150
│  │  ├─ quiz-templates/ ks3.js ~240 | gcse.js ~260 | alevel.js ~260 | aero.js ~260 | concepts.js ~220
│  │  ├─ theme-init.js ~45 | storage-keys.js ~60 | i18n.js ~230 | shell.js ~200
│  │  ├─ modals.js ~180 | settings-markup.js ~180 | settings.js ~290 | audio.js ~290
│  │  ├─ download.js ~130 | privacy.js ~110
│  │  ├─ locales/ en.js es.js fr.js tr.js el.js it.js de.js pt.js nl.js zh.js
│  │  │           pl.js ru.js hi.js ur.js syl.js ar.js id.js si.js ga.js cy.js  (data, exempt)
│  │  └─ vendor/ chart.umd.min.js (4.4.1) | LICENSE.chart.txt
│  │              three/ three.module.min.js | three.core.min.js | LICENSE.three.txt  (0.170.0)
└─ tests/
   ├─ test_tokens.py ~120 | test_bans.py ~160 | test_links_structure.py ~150
   ├─ test_i18n_static.py ~90 | test_offline_build.py ~150 | test_offline_server.py ~110
   ├─ test_headers.py ~50 | test_loc.py ~60 | test_server.py ~80 | test_wasm_size.py ~40
   ├─ test_rust_style.py ~50 | test_render_static.py ~150
   ├─ test_wasm_abi.mjs ~80 | test_engine_bridge.mjs ~120
   └─ js/ test_i18n.mjs ~120 | test_download.mjs ~90 | test_device_mode.mjs ~220
          test_render_contract.mjs ~200 | test_render_2d.mjs ~180
          quiz-parser.test.mjs ~240 | quiz-gen.test.mjs ~220 | grading.test.mjs ~240
          learn-core.test.mjs ~230 | learn-copy.test.mjs ~140
```

Rust test files each under 300 LOC; split further if needed. Any authored module that crosses 300 LOC during implementation must be split before merge.

## 3. Implementation roadmap (4 slices)

| Slice | Scope | Milestones | Target |
|---|---|---|---|
| Slice 1: Physics Core and ABI | Rust core, schema contract, WASM ABI, JS bridge, Monte Carlo | M0, P0 to P7 | Physics Core |
| Slice 2: Renderers and Device Mode | Render contract, trail, navball, registry, device mode selector, 1D, 2D, 3D, integration | R0 to R6 | Renderers and Mode |
| Slice 3: Lab, Missions, Guides and Quiz | Playground, charts, Monte Carlo UI, tutorial, missions, guides, quiz, parser, palette, equations | L0 to L10 | Lab and Learn |
| Slice 4: Shell, Offline and Release | Tokens and CSS, i18n and shell, settings and audio, legal and SEO, offline ZIP and CI, integration QA | S1 to S5, I1 | Shell and Offline |

Detailed milestone table (verbatim):

| Milestone | Owner | Work | Depends on | Done when |
|---|---|---|---|---|
| M0 Contracts | Lead | Freeze this plan, `schema/parameters.json`, key lists, tokens, ABI test vectors | none | Plan approved by implementation start; schema validates; no drift items open |
| P0 Core skeleton | SA1 | Workspace, toolchain, constants, error, schema JSON and `build.rs` table | M0 | `cargo check`; schema contract test green |
| P1 Environment | SA1 | vec3, quat, frames, gravity, atmosphere, orbit, aero tables | P0 | US76, J2, orbit, frame round-trip tests green |
| P2 Mass and forces | SA1 | massprops, propulsion, aero, damping, heat | P1 | mass, static margin, thrust closure tests green |
| P3 Dynamics | SA1 | state, RK4, events, telemetry writer, sim lifecycle | P2 | Tsiolkovsky, Kepler, Hohmann, terminal velocity, event refinement tests green |
| P4 Guidance | SA1 | modes 1 and 2, staging, SECO, MECO reserve | P3 | Falcon 9, Electron, Saturn V ascent tests reach target orbits; Sounding apogee in range |
| P5 Landing | SA1 | mode 3, impact predictor, landing laws, `sim_load_state`, frozen MECO seed | P4 | Booster mission passes at seed 0 from stored state (70 +/- 2 km MECO); `mission_seed.rs` emits hash |
| P6 WASM and bridge | SA1 | `sim-wasm` exports, memory, alloc, errors; `engine-bridge.js`, `params.js` | P3 | wasm builds; Node ABI smoke passes; deterministic ring hashes equal |
| P7 Monte Carlo | SA1 | dispersion, MC loop, rows, timing | P6 | SplitMix64 vectors, determinism, MC budget tests green |
| R0 Render base | SA2 | render-contract, trail, navball, registry, tokens stub | P6 contract, SA4 tokens | Node contract tests pass; registry lazy-load test passes |
| R1 Mode selector | SA2 | device-mode, device-mode-modal, tests | SA4 `Layers`, i18n keys | 24+ classification cases pass; persistence, fallback, reduced-motion observer pass |
| R2 1D renderer | SA2 | renderer1d, readouts, table, live region | R0, SA4 CSS, SA3 viewport id | Synthetic snapshot renders; static scans pass |
| R3 2D renderer | SA2 | renderer2d, render2d-scene | R0 | Both views and attitude and vectors draw finite geometry; no gradient or shadow calls |
| R4-R5 3D renderer | SA2 | Three vendor, world, vehicle, cameras, navball, shaders, effects | R0, SA1 gimbal signs | Mounts in browser; four cameras; pause freezes; context loss falls back to 2D; dispose clean |
| R6 Integration | SA2 + SA3 | Mid-flight mode switch, trail, options, fallback notice | R1 to R5, P6 | Switch 1D to 2D to 3D keeps t, trail, pause; no stale canvas |
| L0-L2 Lab core | SA3 | Page shells, paramdeck, presets, bridge boot, controls, run loop, renderer mount | P6, R6, SA4 tokens | Preset run produces real frames; events in order; pause and warp work |
| L3-L5 Lab extras | SA3 | Charts, table, tutorial, Monte Carlo chunk loop and fan | L2 | Charts draw sampled telemetry; tutorial persists; 100-run chunked MC deterministic; cancel works |
| L6 Missions | SA3 | missions page, runner, grading, landing metrics, frozen seed wiring | P5, L2 | Boundary tests pass; reference passing configs pass |
| L7 Guides | SA3 | Rocketry and orbital guides, widgets, SVG | L0 | 23 guide reference values match within 0.01 percent |
| L8-L10 Quiz | SA3 | Parser, units, evaluator, generator, 40 templates, palette, equations, session | L0, SA4 i18n | 32-row parser table passes; no-repeat and math cross-checks pass; invalid path untouched |
| S1 Tokens and CSS | SA4 | CSS files, favicon, icons sprite, og card | M0 | Contrast, bans, LOC tests pass |
| S2 i18n and shell | SA4 | i18n engine, 20 locales, storage-keys, theme-init, shell, modals | Key freeze | i18n static and runtime tests pass |
| S3 Settings and audio | SA4 | settings-markup, settings, audio | S2, R1 | Settings parity checklist passes; audio off by default |
| S4 Home, legal, SEO | SA4 | index, privacy, terms, 404, download, robots, sitemap, headers, licences, privacy.js, download.js | S1, S2 | Links and structure tests pass; footer on all 10 pages |
| S5 Offline and CI | SA4 | build_offline, offline_server, launchers, README, server, release workflow | P6, S4 | Two builds byte-identical; MIME test passes; workflow parses |
| I1 Integration QA | Lead + all | Full static scans, cargo and Node and Python tests, browser checklist, notices filled | all | All [[Verification Matrix]] gates pass or are listed as failed with measured values |

## 4. Verification matrix (outside judges)

| Gate | Test or judge | Pass threshold |
|---|---|---|
| Tsiolkovsky dv | `sim-core/tests/tsiolkovsky.rs` | relative error `< 1e-4`: single stage and 2-stage |
| Quaternion norm | integration helper | `abs(norm(q) - 1) < 1e-12` every substep |
| Kepler energy and `h` | `kepler_j2.rs` | relative drift `< 1e-6` over 10 circular orbits at 200 km, release |
| Hohmann dv | `hohmann.rs` | relative dv error `< 1e-6` vs vis-viva; apsis error `< 1e-3` |
| Terminal velocity | `integrator_events.rs` | 5 km drop, 52 m/s case, 60 s: `abs(F_D - m g)/(m g) < 1e-4` |
| US76 spots | `atmosphere.rs` | 0, 11, 20, 32, 47, 51, 71, 86 km within `2e-3`; 100, 200, 1000 km within 5 percent |
| J2 nodal precession | `kepler_j2.rs` | within 2 percent of secular analytic rate (a = 7000 km, i = 51.6 deg, 20 orbits) |
| RK4 order | `integrator_events.rs` | error ratio 16 +/- 5 percent on dt halving |
| Mass, inertia, static margin | `aero_mass.rs` | relative `< 1e-9`; `CL(0) = 0` within `1e-12`; symmetry holds |
| Staging continuity | `aero_mass.rs` | jump `<= 1e-9` relative after CoM correction; event once |
| Event root time | `integrator_events.rs` | `abs(t_err) < 1e-6 s` vs analytic depletion; guard residual `< 1e-9` |
| ABI layout and wrap | `abi_layout.rs` | constants exact; 3000 steps: oldest retained seq 1976; slot 63 zero; all finite |
| SplitMix64 and determinism | `determinism_mc.rs` | exact hex vectors; identical FNV-1a hashes on repeats |
| Schema contract | `schema_contract.rs` | 58 sids contiguous; generated table equals JSON; pair decode errors exact |
| Mission feasibility | `guidance_missions.rs` (release) | one passing config per mission; Falcon 9, Electron, Saturn V orbits; Sounding 108 to 132 km; Karman and Max-Q passes; landing passes |
| MC performance | `determinism_mc.rs` ignored CI release step | 100-run Falcon 9 batch (600 s cap) `<= 10 s`; at least 500,000 substeps/s |
| WASM exports and size | `tests/test_wasm_abi.mjs`, `test_wasm_size.py` | all exports present; offsets 64 and 524352; wasm `<= 450 KB` (target 350 KB) |
| Bridge contract | `tests/test_engine_bridge.mjs` | create, params, step, command, view, snapshot, eventsSince, loadState, MC, destroy pass; SplitMix64 parity |
| Rust style and LOC | `test_rust_style.py`, `test_loc.py`, `cargo clippy -D warnings` | no unwrap or expect in non-test code; all authored modules `<= 300` lines; clippy clean |
| Device classification | `tests/js/test_device_mode.mjs` | 24+ table cases exact mode and reason; storage, events, fallback, reduced-motion observer pass |
| Renderer purity | `test_render_contract.mjs`, `test_render_2d.mjs` | Ring proxy forbids out-of-range slot reads; all documented slots read at least once; finite coordinates; zero gradient, pattern, shadow calls |
| Render static scan | `tests/test_render_static.py` | zero raw hex outside vendor; zero `innerHTML`, `console.log`, `alert(`, loopback host names, emoji, banned icon or font names, soft radii; Three files and MIT licence present; 1D and 2D have zero static imports of vendor Three |
| Token contrast | `tests/test_tokens.py` | 2 themes x 5 colourblind modes x hc on and off: ink `>= 7.0` on all five surfaces; muted, faint, accent, success, warning, danger, info `>= 4.5` on bg, surface, surface-2, field, overlay; on-accent `>= 4.5`; border-strong `>= 3.0` on all surfaces; focus-ring `>= 3.0`; no `#ffffff` (any case); no banned palette hex |
| Banned patterns | `tests/test_bans.py` | zero U+2014 or the em dash HTML entity; zero hex outside `tokens.css` and `palette-modes.css`; zero gradients, `box-shadow`, `backdrop-filter`, radius other than 0/1/2px or `var(--r-*)`, `9999px`, raw numeric z-index, hover transform, hover scale, hover opacity, physical left/right properties, Tailwind palette names, emoji ranges, Lucide/Heroicons/sparkle, Inter/Geist/Space Grotesk, banned cliché words, "it is not ... it is" pattern, `Built with AI`, lorem ipsum, external asset URLs, `console.log`, `alert(`, loopback host names |
| Links and structure | `tests/test_links_structure.py` | all local href and src resolve; no `href="#"`; every page has one `h1`, lang, viewport, title, description, skip link, header, main, footer; footer has all 8 links on 10 pages; 404 has `noindex` and no canonical and no OG; other pages have canonical, OG and Twitter tags; privacy and terms show effective date; og-card.png is 1200x630; no inline script or `on*` attributes; sitemap has exactly 9 URLs |
| Headers and CSP | `tests/test_headers.py` | all locked CSP directives present; `'wasm-unsafe-eval'` present; no `'unsafe-inline'` in script-src; no `'unsafe-eval'`; X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy present |
| i18n static | `tests/test_i18n_static.py` | every English key in all 20 tables, non-empty; identical placeholder sets; every `data-i18n*` key exists; 58 parameter labels and descriptions plus enum options exist; locale module shape valid; no emoji flags |
| i18n runtime | `tests/js/test_i18n.mjs` | interpolation, English fallback, `setLang('ur')` and `setLang('ar')` set rtl, German ltr, event fires, `english()` translates, `formatNumber` locale shaped |
| Download | `tests/js/test_download.mjs` | checksum regex accepts 64 hex, rejects short, non-hex, HTML body; failure mapping; fallback shown; copy does not throw |
| Presets and deck model | `tests/js/learn-core.test.mjs` | 4 built-ins valid within schema; 58 fields in 5 groups with unit, min, max, default, step, keys; custom preset out of range rejected; SplitMix64 parity; 23 guide values within 0.01 percent; tutorial transitions |
| Parser table | `tests/js/quiz-parser.test.mjs` | 32 of 32 rows from [[missions-guides-quiz]] parser table match; tolerance and half-ULP boundary cases pass; invalid path leaves attempts, streak, accuracy unchanged and DOM has no expected value or key; `#qFeedback` equals `Check formatting/units and try again` |
| Quiz generator | `tests/js/quiz-gen.test.mjs` | same seed and filters give identical 1000-item signature list; zero repeats in any 64-window across 16 curriculum-topic pairs; every numeric template appears within 2 x pool size; concept share 15 to 25 percent; 50 instances per template match closed-form reference within tolerance; session JSON `<= 4096` bytes; corrupt session recovers |
| Grading boundaries | `tests/js/grading.test.mjs` | Karman: apo 100000 pass, 99999 fail; max n 6 pass, 6.0001 fail. Max-Q: alt 50000 pass, 49999 fail; q 35000 pass, 35000.1 fail; alpha 5 deg pass, 5.001 fail; alpha above 50 km ignored. LEO: peri 180000, apo 250000 pass; 179999.9 or 250000.1 fail; ecc 0.01 fail, 0.009999 pass; prop 0 fail, 0.001 pass; crash fail. Landing: miss 50 pass, 50.1 fail; v_v 3 pass, 3.01 fail; v_h 1 pass, 1.01 fail; tilt 3 pass, 3.01 fail; crash fail; prop exhausted fail. Grade thresholds 80 and 60 verified. Accumulator extrema match full scan across 5000 synthetic frames. Landing metrics zero at pad for known synthetic state within `1e-6` |
| Owned copy scan | `tests/js/learn-copy.test.mjs` | zero em dashes, banned words, emoji, `alert(`, `console.log`, loopback host names, inline handlers, `innerHTML` with answers or variables, static SVG charts in owned files |
| Offline build | `tests/test_offline_build.py` | two consecutive builds in temp copy byte-identical SHA-256; 10 pages, `schema/parameters.json`, `offline_server.py`, launchers, wasm `.js` and `.wasm` present under `RocketSim-Offline/`; all timestamps equal ZIP_DATE; sorted; no `.sha256` inside; `testzip()` clean; modes 0755 for `.sh`, 0644 others; root and static checksum copies equal; missing wasm fails clearly |
| Offline server | `tests/test_offline_server.py` | `.wasm` 200 `application/wasm`; `.json` `application/json`; `.js` `text/javascript`; `Cache-Control: no-store`; nosniff; CSP; missing page 404 with `404.html`; loopback bind only; clean shutdown |
| Optional server | `tests/test_server.py` | health shape; schema equals file; static wasm MIME; skips if fastapi missing |
| Curriculum, shortcuts and non-blocking MC | `tests/test_curriculum_perf.py` | fresh load defaults to `ks3`; `#globalLevelSelect` / `#settingsLevelSelect` sync `html[data-level]` and `rs-level` both ways; KS3 shows sids `[1,3,19,45]` and university shows all 58; `?` opens `#shortcutsModal` with `#shortcutsList` while typing in an input does not; 120-sample worker MC posts incremental progress (0,15,...,120) with main-thread click probe `< 100 ms`; `#mcCancelBtn` stops progress and re-enables Run; `#mcCanvas` height 340 px; worker has no DOM refs; LICENSE and terms.html carry `Copyright (c) 2026 Zayan Raid` and `All Rights Reserved` |
| Browser checklist (manual, recorded; no screenshot claims) | reviewer | modal keyboard, Escape, backdrop, focus restore; `#` opens Settings and is ignored in inputs; mid-flight 1D to 2D to 3D keeps t and trail; four 3D cameras; context loss falls back to 2D with notice; 320 px zero horizontal overflow on all pages; light, dark, high contrast, colourblind readable; RTL ur plot stays LTR; reduced motion forces 1D; pause freezes plume; dyscalculia table visible; audio off by default then plays after gesture; offline launcher, checksum via `certutil` or `shasum`, DevTools shows `application/wasm`; 404 from nested URL keeps assets and footer; download page shows checksum or fallback |

## 5. Edge cases and failure handling

| Case | Handling |
|---|---|
| Schema fetch or version mismatch | Deck shows error, Apply disabled, renderer stays idle in 1D |
| Out-of-bounds or non-finite input | Inline error, `aria-invalid`, focus first invalid, no bridge call, no reset |
| Apply while running | Button reads "Apply and restart"; stop loop, apply, reset t = 0, clear history, trail and event rows, remount renderer with new vehicle options |
| Zero stage 2 or 3 | Inactive stages skipped; stage button and guidance select follow flags; controls disable when `stage_index = 4` |
| Stage disabled or thrust too low at ambient pressure | Ignition returns `-3`; UI shows plain message; stage stays unlit |
| Propellant exhausted mid-substep | Burn fraction capped, mass never negative, event root finds exact depletion |
| Event at substep boundary | Strict sign change required; exact zero latches at that substep |
| Multiple events in one substep | Sorted by refined time, lower code first on ties |
| Mach or alpha beyond table | Clamped to table edge |
| Orbit slots unbound | NA sentinel; renderers and grading check `< -1e8` |
| Ground contact without liftoff | Stays on pad in non-landing modes; landing mode settles or crashes |
| Ring overwrite while reading | Read newest frame with `snapshot` once per tick; accumulator consumes each tick; trail holds decimated history |
| Freeze or tab hidden | rAF stops; dtWall clamped to 100 ms on return; audio suspends; accumulator cap 256 substeps prevents debt jump |
| Warp 100 on slow frame | Simulation slows instead of skipping; events still drained in order |
| Event ring gap above 256 events | Cursor gap detected; log shows gap note; grading accumulator unaffected |
| Handle exhaustion | Max 4 handles; create returns 0 with error; destroy test 100 cycles |
| Memory growth from alloc | Bridge compares `memory.buffer` identity before each view use and rebuilds views; ring and events never move |
| Monitor reapply or MC error | Clear buffer, show mapped message with `lastError`, keep previous rows |
| MC cancel | Broadcasts `{ type: 'cancel' }`; stops after the current chunk of at most 30, keeps completed rows, status notes canceled |
| Seed above 32-bit | Inline error; reject |
| WebGL2 missing or probe throws | 1D; canvas removed in `finally` |
| Software renderer | 1D regardless of core count; renderer string never stored or hashed |
| RAM or cores unknown | Treated as pass |
| Context lost mid-flight | 3D self-destroys, playground switches to 2D without persisting `rs-device-mode`, notice shown, retry from Settings mounts fresh |
| iOS Safari | `deviceMemory` undefined passes; DPR and pixel budget cap memory; context loss fallback covers jetsam |
| Zero-height or hidden viewport | Resize clamps to 1x1, skips draw until height `>= 80 px`; ResizeObserver coalesces into one pending resize |
| Empty ring or paused before first frame | Empty state text, blank tape, no NaN |
| Pause and resume | Renderer repaints newest frame once; `data-paused` tag; shader time from slot 1 freezes |
| Mode switch during replay | Trail preserved, camera resets to mode default, pause state kept |
| Reduced motion turned on live | Device mode observer forces 1D and persists; never auto-upgrades; OS change applies only when `rs-rm = auto` |
| 320 px layout | Deck stacks, tapes stack, tables scroll in `.table-wrap`, nav collapses, `min-width: 0`, root `overflow-x: clip` |
| Long German button labels | Buttons wrap, no fixed width, min-height 40px, flex rows wrap |
| RTL (`ur`, `ar`) | Logical properties; canvases, numeric inputs and tables numeric columns stay LTR; SVG titles and labels re-read on language change |
| Theme, HC, colourblind change | MutationObserver on `<html>`; canvas re-reads tokens; charts rebuilt once; 3D uniform colors updated; pass/fail always has text and glyph |
| High contrast plus colourblind | HC changes borders and fields only; colourblind changes accent, semantic and chart tokens only; combined pairs tested |
| Storage blocked or full | `storage-keys.js` wraps access; memory fallback; one toast; privacy page notes blocking |
| Corrupt stored JSON | Discard and reinitialize defaults |
| Unknown stored value | Reset that key to default per table in [[design-a11y-offline]] section 3.4 |
| Missing locale key or empty string | Fallback to English, then key; static test fails empties before release |
| Locale module syntax error | CI imports all 20 tables under Node |
| Modal stacking | Single layer at a time; opening one closes the current; focus restore to stored opener or `#settingsBtn` |
| Escape inside input or select | Escape closes top layer; `#` and hotkeys ignored in editable targets unless modifier intent is explicit |
| `file://` open | Module boot check inserts sharp alert panel with `python offline_server.py --port 8000` and loopback address; dismiss button |
| CSP violation from inline handler | No inline script, no `on*` attributes, no `javascript:` URLs; structural test fails build |
| Offline port busy | Launcher picks free port via socket bind to loopback port 0; server exits non-zero on bind failure; launcher shows "The local server did not start in time." |
| Python missing in launcher | Windows tries `py -3`, `py`, `python`; `.sh` tries `python3`, `python`; clear install hint |
| Wrong wasm MIME | `offline_server.py` sets `application/wasm`; tests assert header |
| Checksum fetch failure | `download.js` hides hash, shows fallback release checksum link and unavailable status; never shows fake hash |
| Landing state hash mismatch | Test fails; runtime blocks Start for booster mission with error text |
| Mission abort or crash | Briefing stays visible; result panel shows fail; Replay resets same params and seed |
| Parser long paste, deep nesting, overflow, div by zero, sqrt negative | `ok:false`, locked message, no state change, input trimmed |
| Wrong value but valid parse | Miss path: attempts + 1, streak reset, worked derivation shown, answer key revealed only now |
| Quiz locale switch mid-question | Re-render from stored params and keys; answer key unchanged |
| Answer leak | Keys in module closure only; `innerHTML` never receives answers; invalid path leaves DOM untouched |
| Missing icon symbol or i18n key | `<use>` falls back to hidden shape; `t()` returns key; no throw in draw path |
| Rust non-finite intermediate | `-8`, `CRASHED | TERMINAL`, one finite frame from last good state |
| Rust panic | Abort profile; no unwinding across FFI; release tests cover error paths |

## 6. Risks and open items

| Risk or open item | Owner | Handling |
|---|---|---|
| Preset and guidance calibration numbers are analytic estimates until Rust tests run | SA1, SA3 | Tune only inside schema bounds; tests are the judge; failure blocks mission freeze |
| Electron and Falcon 9 margins are narrow (about 200 to 500 m/s) | SA1, SA3 | Tune `pitch_kick`, `pitch_kick_duration`, stage masses and thrust within bounds; if no pass, report measured shortfall, do not weaken criteria |
| Booster landing from 70 km MECO depends on new `sim_load_state` and tuned landing laws | SA1, SA3 | Additive export locked in R10; seed frozen with SHA-256; landing criteria unchanged; report measured miss, speeds and tilt |
| 3D bundle size and per-frame cost on low-end laptops | SA2 | Lazy load 3D, DPR and pixel budget, draw call cap, measured frame time gate; 2D fallback always available |
| 20 locale tables increase first load size | SA4 | Same pattern as LLN; measure; lazy-load non-active locales later if over 3 MB, not now |
| Locale data files exceed 300 lines | SA4 | Explicit exemption for generated data in `tests/test_loc.py` (R16) |
| `.wasm` packaging excluded by `.gitignore` (`target/`, `pkg/`) | SA4 | Commit `static/wasm/rocket_sim.js`, `rocket_sim_bg.wasm`, `rocket_sim.d.ts`; `build_offline.py` fails clearly if missing; CI builds before packaging |
| Origin, repo, release tag and contact URL are assumptions | SA4 | Single documented set (R30); update the 6 places before deploy |
| Translation accuracy not proven by parity tests | SA4 | Native review flagged; structural tests only claimed in CI |
| Third-party notices cannot contain placeholder versions | SA4 | Fill from vendored package versions and `cargo license` output before release; test fails on literal `TODO` or `TBD` |
| Playwright browser gates optional in CI | Lead | Mandatory gates are browser-free Node, Python and Rust; browser checklist is manual and recorded |
| Detached stages and fairing are not simulated after separation | All | Stated in terms and in plan (ADR-016); 3D uses deterministic debris, no fake continuing body |
| FastAPI parity server is optional | SA4 | Tests skip if fastapi missing; static site is the product |

## 7. Key links and references

- Atomic notes: [[physics-and-abi]] | [[parameters-and-presets]] | [[renderers-and-device-mode]] | [[missions-guides-quiz]] | [[design-a11y-offline]]
- Prior project notes: [[physics-and-abi]], [[parameters-and-presets]], [[renderers-and-device-mode]], [[missions-guides-quiz]], [[design-a11y-offline]]
- Invariants and grounding: [[LLN Invariants]]
- Contracts: [[WASM Telemetry ABI v1]], [[Schema parameters.json]], [[Engine Bridge Contract]]
- Pillars: [[Pillar 1 Physics Core]], [[Pillar 2 Renderers and Mode]], [[Pillar 3 Lab and Learn]], [[Pillar 4 Shell and Offline]]
- Decisions: [[ADR-001 Quaternion and State Convention]], [[ADR-002 Physics Lives Only in WASM]], [[ADR-003 Telemetry Ring Event Ring and MC Rows]], [[ADR-004 Single Schema Contract]], [[ADR-005 Fixed-Step RK4 and Event Roots]], [[ADR-006 Cold Start for Booster Landing]], [[ADR-007 Stateless Renderers and Display Trail]], [[ADR-008 Device Mode Selector]], [[ADR-009 i18n Engine and 20 Locale Data Modules]], [[ADR-010 Tokens Only in Two Files]], [[ADR-011 Flat Sharp Editorial Layout]], [[ADR-012 Offline Build Pipeline]], [[ADR-013 Presets as Sparse Overlays]], [[ADR-014 Chunked Monte Carlo with SplitMix64]], [[ADR-015 Pure Telemetry Grading]], [[ADR-016 Scope Limits]]
- Outputs: [[Verification Matrix]], [[Rocket Simulator File Tree]]
- External: LLN repo `zayanraid13-design/LLN` on GitHub; LLN live Workers host `zayans-law-of-large-numbers-lab.zayanraid13.workers.dev`; planned origin host `rocket-simulator.zayanraid13.workers.dev`
