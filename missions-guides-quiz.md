---
tags:
  - project/rocket-simulator
  - missions
  - guides
  - quiz
  - graphify
aliases:
  - Rocket Simulator Missions
  - Rocket Simulator Guides and Quiz
  - Pillar 3 Lab and Learn
status: planned
pillar: Lab and Learn
---

# Pillar 3: Lab, missions, guides and quiz

Source note for Pillar 3 of [[plan|Rocket Simulator]]. Physics and ABI live in [[physics-and-abi]]. Schema, sids and presets live in [[parameters-and-presets]]. Renderer contracts and device mode live in [[renderers-and-device-mode]]. Tokens, shell, i18n and offline live in [[design-a11y-offline]]. Related tags: [[Pillar 3 Lab and Learn]], [[ADR-014 Chunked Monte Carlo with SplitMix64]], [[ADR-015 Pure Telemetry Grading]].

## Reconciliation rows owned here

| # | Drift item | Decision | Impact |
|---|---|---|---|
| R11 | MC cancel vs synchronous `mc_run` | Keep `mc_run` deterministic: `run_seed = splitmix64(seed ^ (run_index * 0x9E3779B97F4A7C15))`. UI runs chunks of 10 runs with `chunk_seed_c = splitmix64(baseSeed ^ (c * 0x9E3779B97F4A7C15))`; rows shown with index `10c + local`. Deterministic for fixed `(params, baseSeed, runs, chunk size 10)`. Bridge caps direct calls at 500 runs (8000 f64 output). | SA1, SA3 |
| R14 | `mode.*` i18n keys differed between SA2 and SA4 | Adopt SA2 key set (27 keys: `mode.title`, `mode.intro`, `mode.close`, `mode.choose`, `mode.recommendedTag`, `mode.option.{1d,2d,3d}.{name,desc}`, `mode.settings.*`, `mode.reason.*`, `mode.fallback.*`, `mode.view.*`). SA4 uses these keys. Locked copy: `What mode would you like to choose?`, `Recommended for your device`. | SA2, SA4 |
| R15 | 6 inline languages vs 300 LOC rule | `static/js/i18n.js` (~230 LOC) is the engine only. All 20 locale tables live in `static/js/locales/<code>.js` (including `en`, `es`, `fr`, `tr`, `el`, `it`) as static imports. Locale data files are exempt from LOC test as generated data. | [[ADR-009 i18n Engine and 20 Locale Data Modules]] |
| R19 | `openLayer` vs `Layers` | `modals.js` exports `Layers { open(id, openerEl), close(id), closeTop(), top(), isOpen(id) }`. Markup uses `[data-modal-close]` on backdrop and close buttons. All dialogs, tutorial, equations drawer and confirm panels use it. | Shell, SA2, SA3 |
| R20 | CSS class names differed between SA3 and SA4 | SA4 CSS is canonical: `.btn.btn-primary`, `.btn.btn-secondary`, `.btn.btn-ghost`, `.btn.btn-danger`, `.panel`, `.field`, `.select`, `.tag`, `.data-table`, `.dys-table`, `.accordion`, `.viewport`, `.split-8-4`, `.split-7-5`. `hidden` attribute replaces `.is-hidden`. Renderer internals use `.rs-*` from `renderers.css`. | SA2, SA3, SA4 |
| R26 | `max_g` definition mismatch between ring, MC row and missions | One definition everywhere: `n = abs(accel_I) / g0` with `g0 = 9.80665 m/s^2`, `accel_I` = ring slots 42 to 44 (total inertial acceleration). MC row 7 stores max `n`. Mission `karman_hop` uses max `n`. HUD label reads `Inertial acceleration (g)`. Guidance limiter uses 5.5 g proper acceleration internally and stays below `n = 6`. | SA1, SA3, SA2 |
| R27 | Karman Hop default preset failed 6 g with Sounding | Mission 1 default vehicle is Electron preset, `guidance_mode = 2`, `target_orbit_alt = 200000`. Any preset may be flown. Sounding still passes with manual throttle near 30 percent or lower. SA1 freezes one passing configuration per mission in `guidance_missions.rs`. | Missions |
| R28 | `splitmix64.js` and `sampling.js` ownership | Both are Pillar 3 files. JS SplitMix64 vectors must equal Rust vectors (state 0 first four outputs and `splitmix64(1) = 0x910A2DEC89025CC1`). | SA3, SA1 |

## 5.3 Missions (locked criteria and grading)

| Mission | Default setup | Pass criteria | Graded at |
|---|---|---|---|
| `karman_hop` | Electron preset, `guidance_mode 2`, `target_orbit_alt 200000`; any preset and params allowed | `apoapsis_alt_m >= 100000` and `max n <= 6` (`n = abs(accel_I)/g0`) | terminal frame or first frame at or after apogee, if apo >= 100 km |
| `max_q_survival` | Electron preset, `guidance_mode 2` | reach `alt_m >= 50000` alive; `max_q <= 35000 Pa`; `max abs(alpha) <= 5 deg` while `alt < 50000 m` (ignore first 0.5 s) | frame where `alt >= 50000` alive, or earlier crash |
| `leo_insertion` | Electron preset, `guidance_mode 2`, `target_orbit_alt 200000` | at first SECO (code 7): `180000 <= periapsis_alt_m`, `apoapsis_alt_m <= 250000`, `ecc < 0.01`, total `m_prop` remaining `> 0`, not crashed | first SECO event frame, else terminal (fail) |
| `booster_pinpoint` | Falcon 9 preset with `guidance_mode 3`; load frozen 70 km MECO state with `sim_load_state` (R10) | at touchdown (event 12, not crash): `miss <= 50 m`, `abs(v_v) <= 3 m/s`, `v_h <= 1 m/s`, `tilt <= 3 deg`; propellant must not be exhausted before touchdown; R6 and R25 formulas | touchdown, crash or terminal |

Grade: `pass` boolean; `score` 0 to 100 from margins; `grade = pass ? (score >= 80 ? "A" : score >= 60 ? "B" : "C") : "fail"`.

- `karman_hop`: `50 * clamp((apo - 100000)/50000) + 50 * clamp((6 - max_n)/3)`.
- `max_q_survival`: `40 * clamp((35000 - max_q)/35000) + 30 * clamp((5 - max_alpha_deg)/5) + 30 * clamp((max_alt - 50000)/30000)`.
- `leo_insertion`: `30 * clamp(1 - abs((apo + peri)/2 - target)/35000) + 25 * clamp((0.01 - ecc)/0.01) + 20 * (apsides inside 180 to 250 km ? 1 : 0) + 25 * clamp(prop_left/(0.01 * initial_prop))`, `target = target_orbit_alt + 6378000`.
- `booster_pinpoint`: `35 * clamp(1 - miss/50) + 20 * clamp(1 - abs(v_v)/3) + 20 * clamp(1 - v_h/1) + 15 * clamp(1 - tilt_deg/3) + 10 * clamp(prop_left/(0.02 * initial_booster_prop))`.

`failed_criteria` are i18n keys (example `missions.criterion.leo.peri`). Result shape: `{ mission_id, pass, grade, score, metrics, failed_criteria, t_end_s }`. Criteria compare without epsilon. `missions-data.js` holds `MISSIONS` and `BOOSTER_MECO_STATE { format: 1, dim: 18, source: "falcon9 seed 0 MECO", sha256, values: [18 f64] }`, generated by `rust-engine/sim-core/tests/mission_seed.rs` and verified by hash in tests.

Grading formulas and landing metrics reference [[physics-and-abi]] for R6, R10, R25 and R26. Mission defaults reference presets in [[parameters-and-presets]].

## 9. Pillar 3: Lab, missions, guides and quiz

[[Pillar 3 Lab and Learn]]

### 9.1 playground.html

- Layout: editorial instrument sheet. Order: page head (`h1`, lead, Tutorial button `#pgTutorialBtn`), flight strip (mode label `#pgModeSwitch`, presets `#pgPresetSelect`, controls), main 8/4 split (`#pgViewport` with `.viewport` and chart stack in the 8 side; parameter deck in the 4 side), full-width event log `#pgEventLog`, Monte Carlo panel, footer. Stacks to one column at `<= 960 px`. No three-card rows, bento, eyebrow badges, gradients, shadows, pills, terminal mockups, skeleton loaders.
- DOM ids: `#pgViewport`, `#pgModeSwitch`, `#pgNavball`, `#pgTutorialBtn`, `#pgPresetSelect`, `#pgPresetNote`, `#pgPresetSaveBtn`, `#pgPresetDeleteBtn`, `#pgPresetNameRow`, `#pgPresetName`, `#pgPresetNameSave`, `#pgPresetNameCancel`, `#pgDeck`, `#pgGroup-propulsion`, `#pgGroup-mass`, `#pgGroup-aero`, `#pgGroup-guidance`, `#pgGroup-environment`, inputs `#pgParam-<sid>`, errors `#pgErr-<sid>`, `#pgParamsApply`, `#pgParamsReset`, `#pgDeckError`, `#pgThrottle`, `#pgThrottleOut`, `#pgIgniteBtn`, `#pgCutoffBtn`, `#pgStageBtn`, `#pgGuidance`, `#pgWarp`, `#pgPlayBtn`, `#pgRestartBtn`, `#pgCamera`, `#pgStatus`, `#pgSimTime`, `#pgEventLog`, `#pgProfileChart`, `#pgLoadChart`, `#pgMachChart`, `#pgPropChart`, `#pgChartTableToggle`, `#pgChartTable`, `#pgMcRunBtn`, `#pgMcCount`, `#pgMcSeed`, `#pgMcCancelBtn`, `#pgMcProgress`, `#pgMcMetric`, `#pgMcFan`, `#pgMcTable`, `#pgMcStatus`, `#pgLive`, `#pgWasmError`, `#pgTutorial`.
- Parameter deck (`paramdeck.js`, driven only by schema): accordions Propulsion, Mass and inertia, Aerodynamics, Guidance and TVC, Environment. Field markup: `<label for="pgParam-<sid>">` from `label_i18n`; `float` and `int` use `<input type="number" inputmode="decimal" min max step>` (`step=1` for int); `enum` uses `<select>` with `param.<id>.opt.<n>`; unit suffix `.field-unit` from `formatUnit(unit)` (`m^2` to m², `N*m` to N·m, `rad^-1` to rad⁻¹); description from `i18n`; error `<p id="pgErr-<sid>" class="field-error" role="alert">`. Validate on Apply: finite, `min <= v <= max`, integral for int and enum. Never clamp silently. Invalid fields get `aria-invalid="true"`, `setCustomValidity(t('playground.paramsRangeError', {min, max, unit}))`, inline text, focus on first invalid. No WASM call until valid. Apply resets to t = 0; if `t > 0`, button reads "Apply and restart". Live guidance select sends command 7 and syncs the deck field only. Units are SI symbols, never translated. No hard-coded parameter ids, bounds, defaults or steps in JS or HTML.
- Presets (`presets.js`): schema defaults + sparse overrides ([[parameters-and-presets]] section 4). Persist `rs-preset`. Custom presets: `{ version: 1, items: { "custom-<base36>": { name, values, created } } }`, max 20, name 1 to 40 chars trimmed, all 58 values validated against schema before save; delete disabled for built-ins; storage failure keeps memory copy and shows one toast.
- Run controls and state machine: `ready` (t = 0, frame 0 shown) -> `running` <-> `paused` -> `terminal`. rAF: `dtWall = min(now - last, 100 ms)`, `acc = min(acc + dtWall * warp, 256/120)`, `substeps = floor(acc / (1/120))`, one `sim.step(substeps)` per tick, read every new event in order, never skip events at 100x. Controls: Play/Pause, Ignite (cmd 3, when bit 0 clear), Cutoff (cmd 4, when bit 0 set), Stage (cmd 2 when bit 1 set and bit 2 clear, else cmd 3), Restart (reapply params, t = 0). Throttle 0 to 100 percent, input throttled 10 Hz, sent as cmd 1. Warp select `[1, 2, 5, 10, 25, 50, 100]`, default 1. Camera select `pad`, `chase`, `orbit`, `planetarium` when 3D, maps to renderer `setView`; hidden in 1D and 2D. HUD at 10 Hz: time, altitude, speed (`abs(v_I)`), Mach, q, inertial acceleration g, thrust, mass, active stage, total propellant. `#pgLive` announces terminal, stage change, pause state only.
- Event log: `<ol>` from events cursor, newest last, cap 200 rows, rows show sim time, `playground.event.<code>` localized name, value with unit.

Deck, presets and schema rules reference [[parameters-and-presets]]. Viewport mounting references [[renderers-and-device-mode]]. Copy, classes and overlay layers reference [[design-a11y-offline]].

### 9.2 Charts and Monte Carlo

- Chart.js 4.4.1 at `static/js/vendor/chart.umd.min.js` (same file LLN bundles, MIT, notice added). Classic `<script src>` before module boot; `charts.js` reads `globalThis.Chart`, shows fallback error if absent.
- History: JS-side sampler into ten preallocated `Float64Array(8192)` columns, append when `t - lastSampleT >= 0.25 s` sim time (about 34 min), circular overwrite, reset on Apply and Restart. Ring alone keeps only 8.5 s.
- Four charts: `#pgProfileChart` altitude (km, slot 30) and ground range (km, slot 62); `#pgLoadChart` dynamic pressure (kPa, 31) left, inertial accel (g, 42 to 44) right; `#pgMachChart` Mach (32) left, heat flux (kW/m^2, 45) right; `#pgPropChart` thrust (5), drag (39), lift (40) kN left, mass (t, 7) right. Decimate to `<= 512` points per series by uniform stride. Redraw at 4 Hz while running, on pause, terminal, resize, and theme or colourblind change (destroy and recreate once). Animation off, no shadows, palette tokens from computed style, mono ticks, no gradients. Canvas `role="img"` with localized `aria-label`. `#pgChartTable` `.data-table.dys-table` shows the last 24 samples, visible under `[data-dyscalculia="on"]` or when `#pgChartTableToggle` is pressed.
- Monte Carlo (`montecarlo.js`, `mc-view.js`): runs `#pgMcCount` 10 to 500 step 10 (default 100), seed `#pgMcSeed` unsigned 32-bit (default 0), metric `#pgMcMetric` apoapsis, max-Q, miss distance; `rs-mc-config` persists `{runs, seed, metric}`. Chunk size 10 runs (R11); output buffer 160 f64 allocated through `allocF64`; yield between chunks; Cancel stops after current chunk and keeps completed rows. Progress `<progress>` plus text. Fan chart `#pgMcFan`: cumulative p5, p50, p95 over completed chunks (x = runs completed); band p5 to p95 filled `--chart-2` alpha 0.12 with 1px border; real MC rows only. Outcomes from terminal flags (landed, crashed, orbit, other). Results table `#pgMcTable`: run, outcome, apogee km, max-Q kPa, max g, prop left kg; always populated.
- Tutorial (`tutorial.js`): six-step dialog via `Layers`, highlight class `.is-callout` (1px accent outline, no animation). Steps: viewport and modes; preset and vehicle (estimates note); parameter deck and Apply restart; controls and hotkeys; charts, events, max-Q marker; missions and guides. Buttons Skip, Back, Next, Done. Escape or backdrop = Skip. Closing sets `rs-tutorial-seen = "on"`. Opens on first visit after first valid frame, queued after device-mode modal if open. Relaunch with `#pgTutorialBtn`.

Chart tokens and settings keys live in [[design-a11y-offline]]. SplitMix64 vectors and MC ABI live in [[physics-and-abi]].

### 9.3 missions.html

- Layout: mission index as four spec rows (`#msList`), briefing (`#msBrief`, `#msBriefObjective`, `#msBriefSetup`, `#msBriefCriteria`, `#msBriefScoring`), viewport and controls (`#msViewport`, `#msModeSwitch`, `#msStartBtn`, `#msAbortBtn`, `#msReplayBtn`, `#msNextBtn`, `#msStatus`), live criteria (`#msCriteria`), result panel `#msResult` (hidden; `#msGrade`, `#msMetrics`, `#msFailed`, `#msScore`), `#msLive`, `#msWasmError`. Mission id in URL hash (`missions.html#leo_insertion`). No server, results not persisted.
- Runner: create sim via bridge with mission params + seed, load state for `booster_pinpoint` via `sim.loadState(BOOSTER_MECO_STATE.values)`, rAF loop identical to playground (cap 256 substeps, drain events), feed accumulator each tick. `grading.js` keeps extrema only: max altitude, max q, max n, max alpha below 50 km (frames after 0.5 s), max total propellant, first SECO frame snapshot, touch metrics. Live criteria chips at 10 Hz (met, not met, pending), text plus `.tag` state, never colour alone.
- Deck inside briefing: compact `paramdeck.js` reuse; switching mission loads `missions-data.js` config and resets. Result panel: PASS/FAIL word with `--success` or `--danger`, grade letter, score, metric table with required and actual, failed criteria keys, Replay (same params and seed), Next mission, Back to list. Empty and abort states keep briefing visible.
- `missions-data.js` exports `MISSIONS` (`id, presetId, overrides, guidanceMode, titleKey, textKeys, limits`) and `BOOSTER_MECO_STATE` (R10). MECO state hash verified at test time; runtime hash mismatch blocks Start with error text. Passing reference config per mission comes from `guidance_missions.rs` and is copied into briefing hints.

Engine bridge calls reference [[physics-and-abi]] and [[parameters-and-presets]]. Mission viewport and mode switch reference [[renderers-and-device-mode]].

### 9.4 Guides (interactive visual derivations)

Shared shape: header, TOC as numbered spec rows, sections with short prose, one widget, one worked example box. Math uses `<span class="math">` with the LLN math stack, upright symbols, `<sup>`/`<sub>`; no MathJax, no CDN. Diagrams are inline bespoke SVG using `currentColor` and tokens with `<title>`, `<desc>`, `role="img"`. Widgets use pure JS math (`guide-common.js`), plain decimal inputs with finite clamp, single `aria-live="polite"` result node. No WASM needed, labelled illustrative.

- rocketry-guide.html sections, widgets, verified reference values (g0 = 9.80665):
  1. Tsiolkovsky `dv = Isp g0 ln(m0/mf)`: widget m0, mf, Isp (`#rkDeltaV`). Example sounding: m0 = 550 kg, mf = 100 kg, Isp = 230 s gives ve = 2255.53 m/s, ratio 5.5, dv = 3845.11 m/s ideal. Staging widget (`#rkStaging`): payload 100 kg, two stages dry 100 kg + prop 400 kg each, Isp 280 s: single stage dv = 2800 ln(11/3) = 3638.0 m/s; two stages dv = 2800 (ln(11/6) + ln(5)) = 6203.6 m/s, drawn as contribution bars.
  2. Thrust and mass flow (`#rkThrust`). Example: F_vac = 26000 N, Isp = 230 s gives mdot = 11.53 kg/s; Ae = 0.09 m^2, Pe = 0: F at sea level (101325 Pa) = 16880.8 N; at 12 km (19300 Pa) = 24263 N.
  3. CoP and CoM static margin (`#rkMargin`). Stations: engine datum 0 m, propellant CoM 1.6 m, dry CoM 3.2 m, payload 5.5 m, x_CoP 4.1 m, d 0.45 m. Payload 20 kg, prop 450 kg, dry 80 kg: liftoff CoM 1.975 m, SM 4.72 cal; burnout CoM 3.660 m, SM 0.98 cal. Labels: SM > 0 stable, 0 to 1 marginal, < 0 unstable.
  4. Gravity turn (`#rkGravityTurn`). v = 300 m/s, kick 3 deg: horizontal 15.70 m/s, vertical 299.59 m/s.
  5. Max-Q (`#rkMaxQ`). 12 km, M = 1.2, a = 295.07 m/s (v = 354.08 m/s), rho = 0.3103 kg/m^3: q = 19.44 kPa.
- orbital-guide.html sections, widgets, verified values (mu = 398600.4418 km^3/s^2, spherical Earth R = 6378 km):
  1. Quaternions (`#obQuat`): `q = [cos(theta/2), sin(theta/2) n]`. Example theta = 90 deg, n = +z: [0.7071, 0, 0, 0.7071]. Composition q_x(90) (x) q_z(90) = [0.5, 0.5, -0.5, 0.5], norm 1.000000. Ties to substep normalization.
  2. Keplerian elements (`#obElements`): r_p = 6578 km, r_a = 6778 km gives a = 6678 km, e = 200/13356 = 0.01497, T = 5430.9 s = 90.52 min. Element table defines a, e, i, Omega, omega, nu in plain words.
  3. Vis-viva (`#obVisViva`): circular 200 km, r = 6578 km gives v = 7.784 km/s, T = 5309.5 s = 88.49 min; `eps = -mu/(2a)`.
  4. Hohmann (`#obHohmann`): r1 = 6678 km (300 km LEO), r2 = 42164 km (GEO): v_c1 = 7.726 km/s, v_c2 = 3.075 km/s, a_t = 24421 km, dv1 = 2.426 km/s, dv2 = 1.467 km/s, total 3.893 km/s, transfer half-period 5.28 h.
- Guide ids: `#rkDeltaV`, `#rkStaging`, `#rkThrust`, `#rkMargin`, `#rkGravityTurn`, `#rkMaxQ`, `#obQuat`, `#obElements`, `#obVisViva`, `#obHohmann`.

Guide math styling and tokens live in [[design-a11y-offline]]. Quaternion and orbit formulas reference [[physics-and-abi]].

### 9.5 questions.html (procedural quiz)

- Layout: head; filter bar (curriculum `#qCurriculum`, topic `#qTopic`, difficulty `#qDifficulty`); question panel (`#qCard`, `#qPrompt`, `#qFormat`); answer row (`#qAnswer`, `#qPaletteBtn`, `#qSubmitBtn`, `#qSkipBtn`, `#qNewBtn`); stats (`#qStats`, `#qStreak`, `#qAttempts`, `#qAccuracy`); worked derivation `#qWorked` hidden until answered; `#qEquationsBtn` opens drawer; `#qLive`. No three-card rows. At 320 px controls stack full width and long equations scroll inside `.math`.
- Filters: KS3 topics `motion, forces, energy, ratio`; GCSE `motion, forces, energy, rocket`; A-Level `mechanics, orbits, rocket, data`; Intro Aerospace `propulsion, atmosphere, orbits, stability`. Difficulty 1 to 3 changes parameter ranges and step count only. 32 numeric templates (8 per curriculum) plus 8 conceptual templates; mix 80 percent numeric, 20 percent conceptual; per-type shuffled bags interleave evenly.
- Question closure: `{ id, curriculum, topic, templateId, params, promptKey, promptVars, formatKey, formatVars, expected: {value, dim, unit}, tol, choices, conceptId, answerKey, steps }`. DOM never receives `expected`, `answerKey` or `choices[].correct` before a valid submission. Keys stay in module closure. Answer text uses `textContent` only.
- PRNG and non-repeat: `splitmix64.js`; session seed from `crypto.getRandomValues` once per session stored as hex in `rs-quiz-session` JSON `{ v:1, seed, seq, attempts, correct, streak, recent:[sigHash...], last:{curriculum, topic, difficulty} }`, recent capped 64, size `<= 4096` bytes. Signature = FNV-1a 64-bit of `templateId|sorted params`. Reject recent signatures; up to 12 retries; deterministic for same seed and filters. Corrupt session reinitializes. Storage blocked: memory copy plus one toast.
- Tolerance: per template `{mode:"rel", rel:0.005}` default, `{mode:"sf", sf:n}` with half-ULP `10^(floor(log10 abs(e)) - (sf - 1))`, or `{mode:"abs", abs:0.5}` for counts. Expected 0 uses abs. Format line from `quiz.format.round` or `quiz.format.unit`.
- Units: compatible units accepted with conversion (`3.8 km/s` = `3800 m/s`); dimension must match exactly. Dimensionless accepts `%`, `deg`, `rad`, plain. Angles compare in radians. Dimensions are integer triples `[M, L, T]`: m `[0,1,0]`, kg `[1,0,0]`, s `[0,0,1]`, N `[1,1,-2]`, Pa `[1,-1,-2]`, J `[1,2,-2]`, W `[1,2,-3]`, Hz `[0,0,-1]`, angles and `%` `[0,0,0]`.
- Parser pipeline (`quiz-parser.js` facade over `quiz-units.js` and `quiz-eval.js`): `parseAnswer(raw, expectedDim) -> {ok:true, value, dim}` or `{ok:false, reason}` with `reason` in `syntax | unit | dimension | range`. Guards: string, trimmed length 1 to 256, reject control chars, tokens `<= 120`, paren depth `<= 24`, operator steps `<= 200`, exponent `<= 64`, finite intermediates and result, division by zero or denominator `< 1e-300`, `sqrt` of negative. Any failure returns `ok:false`.
- Unicode normalization: superscript run `⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺` to `^` plus ASCII; `√` to `sqrt`; `× ⋅ · ∙` to `*`; `÷` to `/`; `−` and en dash to `-`; `π` to `pi`; Arabic decimal separator to `.`; Arabic-Indic and Extended Arabic-Indic digits to ASCII; NBSP and thin spaces to ASCII space; `\frac{A}{B}` (no nested braces) to `((A)/(B))`. Commas, `≈`, `Δ`, and identifiers other than `pi` and `sqrt` are not valid in an answer field (syntax error).
- Math grammar: `expr -> term (("+"|"-") term)*`; `term -> power (("*"|"/"|implicit) power)*`; `power -> unary ("^" power)?` right associative (`2^3^2 = 512`); `unary -> ("+"|"-") unary | primary`; `primary -> number | "pi" | "sqrt" "(" expr ")" | "(" expr ")"`. Implicit multiplication allowed between number and `pi`, `sqrt`, `(`; and between `)` and `(`; rejected between two numbers. Number literal `(\d+(\.\d+)?|\.\d+)([eE][+-]?\d+)?`, decimal point only `.`, comma rejected.
- Unit grammar: math part ends at first identifier that is not `pi` or `sqrt`; remainder is unit expression `unitFactor (("*" | " " | "/") unitFactor)*`; `*` and space multiply, `/` divides only the next factor; each factor `unitToken ("^" signedInt)?`; number and unit may touch (`3.8km/s`); bare unit fails. Exact case-sensitive lookup first, then prefix split. Prefixes `p n µ u m c k M G` (1e-12 to 1e9) allowed only on `m, g, s, Hz, N, Pa, J, W, bar`; `kg` exact base, `g` = 0.001 kg. Exact tokens: `1`, `%`, `rad`, `deg`, `°`, `m`, `km`, `cm`, `mm`, `um`, `µm`, `nm`, `kg`, `g`, `mg`, `t`, `s`, `ms`, `min`, `h`, `Hz`, `N`, `Pa`, `hPa`, `kPa`, `bar`, `J`, `W`, plus prefixed forms. Alias pre-pass before unit tokenizing: `ms^-1` to `m s^-1`, `ms^-2` to `m s^-2`, `ms^-3` to `m s^-3`. `ms` alone is millisecond. `m s-1` without caret fails. `m2` fails (`m^2` and `m²` accepted). Unit case strict (`Km` fails).
- Outcome routing (`quiz-session.js`): parse failure shows exact message `Check formatting/units and try again` (`quiz.feedback.invalid`); attempts, streak, accuracy and recent list unchanged; current question stays; DOM gets only that message; no answer leak, no penalty. Valid parse with wrong value or conceptual miss: attempts + 1, streak reset, worked derivation shown, answer key revealed only after this valid submission. Correct: attempts + 1, correct + 1, streak + 1, worked derivation plus final answer line.
- Symbol palette (`symbol-palette.js`): popover `#qPalette` with `#qPaletteSearch`, category chips, buttons `data-insert`; insert with `input.setRangeText(symbol, selectionStart, selectionEnd, 'end')`, focus input, dispatch `input`; never `innerHTML` with user text. Search matches literal symbol and category label. Arrow keys move by grid columns, Enter inserts, Escape closes and returns focus to `#qPaletteBtn`; outside click closes. Items:
  - Greek: `Δ δ α β γ θ λ μ π ρ σ τ φ ω Ω`
  - Operators: `× · ÷ ≈ ± ≤ ≥ −`
  - Superscripts: `⁰ ¹ ² ³ ⁴ ⁵ ⁶ ⁷ ⁸ ⁹ ⁻ ⁺`
  - Subscripts: `₀ ₁ ₂ ₃ ₄ ₅ ₆ ₇ ₈ ₉ ₛ ₚ`
  - Structures and units: `√`, `√()`, `^`, `_`, `( )`, `\frac{}{}`, `km/s`, `m/s`, `m/s²`, `m s⁻¹`, `kg`, `N`, `Pa`, `kPa`, `s`, `rad`, `deg`, `°`, `J`, `W`
  - Template insert `\frac{}{}` places caret inside the first braces.
- Parser test vectors (32 rows in `tests/js/quiz-parser.test.mjs`; every reject shows the single locked message `Check formatting/units and try again`):

| # | Input | Expected dimension | Result |
|---|---|---|---|
| 1 | `7.784` | dimensionless | accept 7.784 |
| 2 | `3/10` | dimensionless | accept 0.3 |
| 3 | `\frac{3}{10}` | dimensionless | accept 0.3 |
| 4 | `3 × 10^4` | dimensionless | accept 30000 |
| 5 | `2π` | dimensionless | accept 6.283185 |
| 6 | `√9` | dimensionless | accept 3 |
| 7 | `2sqrt(9)` | dimensionless | accept 6 |
| 8 | `50%` | dimensionless | accept 0.5 |
| 9 | `2^3^2` | dimensionless | accept 512 (right associative) |
| 10 | `7.784 m/s` | L T^-1 | accept 7.784 |
| 11 | `7.784 m s^-1` | L T^-1 | accept 7.784 |
| 12 | `7.784 m s⁻¹` | L T^-1 | accept 7.784 |
| 13 | `7.784 ms^-1` | L T^-1 | accept 7.784 |
| 14 | `7.784 m·s⁻¹` | L T^-1 | accept 7.784 |
| 15 | `3.8km/s` | L T^-1 | accept 3800 |
| 16 | `3.8 km s^-1` | L T^-1 | accept 3800 |
| 17 | `35 kPa` | M L^-1 T^-2 | accept 35000 |
| 18 | `35 kN/m^2` | M L^-1 T^-2 | accept 35000 |
| 19 | `2.5 min` | T | accept 150 |
| 20 | `3.8 ms` | T | accept 0.0038 |
| 21 | `90 deg` | dimensionless | accept 1.570796 (radians) |
| 22 | `12 g` | M | accept 0.012 |
| 23 | `7,784 m/s` | L T^-1 | reject (syntax, comma) |
| 24 | `abc` | dimensionless | reject (syntax) |
| 25 | `3 +` | dimensionless | reject (syntax) |
| 26 | `(2+3` | dimensionless | reject (syntax) |
| 27 | `2..5` | dimensionless | reject (syntax) |
| 28 | `7.784 m/s^` | L T^-1 | reject (syntax) |
| 29 | `7.784 kg m/s` | L T^-1 | reject (dimension) |
| 30 | `7.784` | L T^-1 | reject (dimension, missing unit) |
| 31 | `7.784 m/s + 3` | L T^-1 | reject (dimension) |
| 32 | `1e999`, `1/0`, `sqrt(-1)`, `m/s`, `Δv = 3.8 km/s`, `3.8 Km/s`, `35 kN/m2` | any | reject each: range, syntax, unit or unknown unit |

- Rocket Equations Sheet (`equations-sheet.js`, `equations-data.js`): right drawer `#qEquationsDrawer` opened by `#qEquationsBtn` via `Layers`, sections collapsible (`aria-expanded`, first open), usable before answering, never shows current question numbers. 14 sections: `tsiolkovsky`, `thrust`, `massFlow`, `isp`, `staging`, `staticMargin`, `dynamicPressure`, `mach`, `gravityTurn`, `visViva`, `hohmann`, `kepler3`, `orbitEnergy`, `heatFlux`. Variables with symbol, meaning and SI unit: `dv`, `ve`, `isp`, `g0`, `m0`, `mf`, `mdot`, `thrust`, `pe`, `pa`, `ae`, `sm`, `xCop`, `xCom`, `d`, `q`, `rho`, `mach`, `mu`, `r`, `aOrbit`, `T`.
- Locale switch re-renders prompt, format, options, visible feedback and stats from stored params and keys; answer key unchanged. Numbers via `formatNumber` except inside answer input (LTR).

Session key, storage rules, locale keys and drawer layer behavior live in [[design-a11y-offline]]. SplitMix64 vectors live in [[physics-and-abi]]. Unit and dimension constants align with [[parameters-and-presets]].
