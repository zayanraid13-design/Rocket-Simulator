---
tags:
  - project/rocket-simulator
  - renderers
  - device-mode
  - svg
  - graphify
aliases:
  - Renderers and Device Mode
  - Rocket Simulator Renderers
  - Pillar 2 Renderers and Mode
status: planned
pillar: Renderers and Mode
---
# Renderers and Device Mode

Pillar 2 note. Covers the renderer contract, hardware capability probe, 1D/2D/3D classification, startup modal and Settings switcher, stateless renderer contracts, and the 61-glyph SVG sprite.

Related notes: [[plan]] | [[physics-and-abi]] | [[parameters-and-presets]] | [[missions-guides-quiz]] | [[design-a11y-offline]]

Source links: [[Pillar 2 Renderers and Mode]], [[ADR-007 Stateless Renderers and Display Trail]], [[ADR-008 Device Mode Selector]], [[Engine Bridge Contract]]

## Locked reconciliation rows (R13 to R22)

| # | Drift item | Decision | Impact |
|---|---|---|---|
| R13 | Renderer API mismatch (`mount` vs `mountRenderer`, `camera` vs `view`) | `renderer-registry.js` exports `mountRenderer(mode, el, sim, options)`. View ids: 1D `tape`; 2D `downrange`, `plane`; 3D `pad`, `chase`, `orbit`, `planetarium`. Playground passes `options` and remounts on parameter apply. One rAF loop lives in `playground.js`. | [[ADR-007 Stateless Renderers and Display Trail]] |
| R14 | `mode.*` i18n keys differed between SA2 and SA4 | Adopt SA2 key set (27 keys: `mode.title`, `mode.intro`, `mode.close`, `mode.choose`, `mode.recommendedTag`, `mode.option.{1d,2d,3d}.{name,desc}`, `mode.settings.*`, `mode.reason.*`, `mode.fallback.*`, `mode.view.*`). SA4 uses these keys. Locked copy: `What mode would you like to choose?`, `Recommended for your device`. | SA2, SA4 |
| R18 | Event names | `rs:langchange` `{lang}`; `rs:settingchange` `{key, value}` on every `rs-*` change; `rs:devicemodechange` `{mode, previous, reason}`. No separate theme event. | Shell, SA2, SA3 |
| R19 | `openLayer` vs `Layers` | `modals.js` exports `Layers { open(id, openerEl), close(id), closeTop(), top(), isOpen(id) }`. Markup uses `[data-modal-close]` on backdrop and close buttons. All dialogs, tutorial, equations drawer and confirm panels use it. | Shell, SA2, SA3 |
| R20 | CSS class names differed between SA3 and SA4 | SA4 CSS is canonical: `.btn.btn-primary`, `.btn.btn-secondary`, `.btn.btn-ghost`, `.btn.btn-danger`, `.panel`, `.field`, `.select`, `.tag`, `.data-table`, `.dys-table`, `.accordion`, `.viewport`, `.split-8-4`, `.split-7-5`. `hidden` attribute replaces `.is-hidden`. Renderer internals use `.rs-*` from `renderers.css`. | SA2, SA3, SA4 |
| R21 | `--scene-*` tokens and `--font-*` tokens | Add to `tokens.css`: `--font-body`, `--font-mono`, `--font-math`; dark `--scene-earth #1E241F`, light `--scene-earth #C9C3B2`; aliases `--scene-sky: var(--bg)`, `--scene-earth-line: var(--border-strong)`, `--scene-vehicle: var(--ink)`, `--scene-plume: var(--accent)`, `--scene-heat: var(--danger)`, `--scene-star: var(--faint)`. Raw hex allowed only in `tokens.css` and `palette-modes.css`. | SA2, SA4 |
| R22 | Three.js pin | Vendor `three@0.170.0`: `static/js/vendor/three/three.module.min.js`, `three.core.min.js`, `LICENSE.three.txt`. No addons, no import map, no CDN. Camera controls are bespoke in `render3d-cameras.js`. If the pinned package file layout differs, keep version and adjust import test. | SA2, legal notices |

## 1. Renderer contract

[[ADR-007 Stateless Renderers and Display Trail]]

- `renderer-registry.js` exports `mountRenderer(mode, el, sim, options)` where `mode` is `"1d" | "2d" | "3d"`. It dynamically imports only the selected renderer (`import('./renderer3d.js')` for 3D; 1D and 2D never import Three.js) and returns `{ mode, update(view?), resize(), setPaused(bool), setView(id), views(), destroy() }`.
- `el` is `#pgViewport` or `#msViewport`; registry adds `.rs-viewport` and `data-mode` to it. `sim` is a `Sim` from the bridge. `options = { trail, vehicle, padEcef, gimbalLimitRad, groundAltM, onFallback(reason) }`.
  - `vehicle = { stages: [{ lengthM, diameterM, propMass0Kg, dryMassKg }], payloadMassKg, fairingMassKg, activeStages }` built by `playground.js` from schema; renderer remounts when params are applied at t = 0.
  - `padEcef` from launch lat/lon/alt (WGS-84); `groundAltM = launch_alt`; `trail` is the shared `Trail`.
  - `onFallback(reason)` reasons `'context-lost'` or `'init-failed'`; playground calls `setMode('2d', { persist: false, reason })`.
- View ids: 1D `tape`; 2D `downrange`, `plane`; 3D `pad`, `chase`, `orbit`, `planetarium`. Playground camera select maps to `setView`. 3D navball renders inside the viewport via scissor pass; `#pgNavball` is only a settings anchor, not a separate canvas.
- Playground loop: one rAF; each tick `sim.step(substeps)`, `trail.observe(view)` once, `renderer.update(view)`, drain events, update HUD at 10 Hz, charts at 4 Hz. On mode change via `rs:devicemodechange`, mount new renderer on the same container and call `update(sim.snapshot())` with the same trail; pause state comes from `data-paused`.

## 2. Device mode selector (locked copy)

[[ADR-008 Device Mode Selector]]

- Probe order (each in `try/catch`, unknown is a value): reduced motion (`rs-rm`, `matchMedia('(prefers-reduced-motion: reduce)')`); pointer `(pointer: coarse)`, `(pointer: fine)`, `(hover: none)`; `min(innerWidth, innerHeight)`; WebGL2 on a temporary canvas plus `WEBGL_debug_renderer_info` renderer string and `isContextLost()`, then cleanup via `WEBGL_lose_context.loseContext()` and canvas removal; `navigator.hardwareConcurrency`; `navigator.deviceMemory`. No hashing, no storage of GPU strings, no network.
- Software regex: `/swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i`.
- `classify(signals, rmValue)` first match wins: (1) no WebGL2 -> 1D `noWebgl2`; (2) software -> 1D `softwareRenderer`; (3) known RAM `<= 2` -> 1D `lowMemory`; (4) motion not OK -> 1D `reducedMotion` (`rs-rm = on` forces not OK, `off` forces OK, else OS preference); (5) cores `>= 4` or unknown AND RAM `> 2` or unknown AND roomy AND motion OK -> 3D `capable`, where `roomy = minSide >= 768 or fine pointer or pointer unknown`; (6) `minSide < 768` and not fine and coarse or hover none or pointer unknown -> 2D `phoneCompact`; (7) else 2D `midGpu`.
- API: `probeSignals(env?)`, `classify(signals, rmValue)`, `detectMode({persist}) -> {recommended, active, signals, reasons}`, `getMode()`, `recommendedMode()`, `refresh()`, `setMode(mode, {persist = true, reason = 'settings'})`, `initDeviceMode({modal})`, `fallbackFromContextLoss()`. `setMode` writes `rs-device-mode` only when `persist`, dispatches `rs:devicemodechange`. MutationObserver on `data-rm`: if it becomes `on` while mode is 2D or 3D, set 1D with reason `reduced-motion` and persist; never auto-upgrade.
- First visit (no valid stored mode): modal opens. Title (locked): `What mode would you like to choose?` Intro: `Best match for this device: {mode}. You can change this in Settings.`
  - `1D`: `Text tape and numbers. Fastest. Works on any device.`
  - `2D`: `Canvas plots and force arrows. Balanced cost.`
  - `3D`: `Full vehicle scene with cameras. Needs hardware WebGL2, 4 or more CPU cores, and more than 2 GB RAM.`
  - Tag on the recommended option (locked): `Recommended for your device`. Per-option action `Choose`. Close label `Close`.
- Modal markup uses SA4 layer shell: three stacked full-width spec-row buttons `data-mode="1d|2d|3d"`, `.is-recommended`, inline `.rs-tag`. Initial focus on the recommended option. Escape or backdrop picks and persists the recommended mode. Settings row uses a segmented group `[data-device-mode-group]` with `data-mode-choice`, `aria-pressed`, recommended tag, `#deviceModeStatus`. Modal logic is testable with an injected `openLayer` adapter.

## 3. 3D renderer (Three.js 0.170.0, vendored, flat technical scene)

- Modules: `renderer3d.js` (260), `render3d-world.js` (230), `render3d-vehicle.js` (280), `render3d-shaders.js` (190), `render3d-cameras.js` (200), `render3d-navball.js` (170). `render-contract.js` (110), `trail.js` (95), `navball.js` (85), `renderer-registry.js` (40), `device-mode.js` (200), `device-mode-modal.js` (130), `renderer1d.js` (240), `renderer2d.js` (220), `render2d-scene.js` (270). Vendor files in `static/js/vendor/three/`.
- Scene unit = 1 km. Floating origin: anchor `R0` in ECEF; positions `(r_E - R0) / 1000`; rebase when camera focus moves more than 200 km from `R0` or on camera change; compute relative to new `R0` in f64 before f32 upload. Planetarium anchors at Earth center.
- Body mapping: body `+X` up the stack maps to local Three `+Y` once via a fixed matrix. Gimbal: pitch about local Z (`tvc_pitch`, slot 46), yaw about local Y (`tvc_yaw`, slot 47); signs verified against a SA1 gimbal unit case during integration.
- Scene graph: `world` (rebase group) -> Earth sphere 96x48 scaled `(1, 1, 0.996647)` x 6378.137 km with `MeshLambertMaterial` `--scene-earth`; 15-degree graticule LineSegments `--scene-earth-line`; atmosphere shell radius x 1.0125 with `atmo-limb` shader; pad group (20 m plate, crosshair lines, 30 m mast at `padEcef - R0`); star field (800 deterministic points, seed `0x52534B31`, rotated by `theta`); directional sun and hemisphere ambient; `vehicleGroup`; `trailLine`; `debrisGroup`.
- Shaders: `atmo-limb` rim `pow(1 - max(dot(N,V), 0), 3.5)` in `--info` tint, additive, depthWrite false, opacity fades inside atmosphere below 80 km. `plume` uses `uThrottle` (4), `uThrust` (5), `uPressure` (37), `uRho` (35), `uMach` (32), `uTime` (1), color `--scene-plume`; length `L = 9 * rBell * throttle * (1 + 2.2 * clamp(1 - pressure/101325, 0, 1))`; radius grows with expansion ratio; three shock-diamond cells fade above 35 km; flicker uses `sin(uTime*61 + y*17)` (pause freezes it); hidden when bit 0 clear or thrust `< 1 N`. `heating` uses `uFlux` (45), `uAlert` (flag bit 7), `uTime` (1), color `--scene-heat`; intensity `clamp((flux - 100000)/1200000, 0, 1)` on a leading shell over the active stage base; alert ring when bit 7 set; hidden at zero intensity. Colors read from CSS custom properties once per theme change, never hex in JS.
- Cameras (`setView`): `pad` fixed ENU offset 80 m south, 18 m up, tracking vehicle; `chase` body-relative offset, critically damped in sim time; `orbit` pointer drag (azimuth, elevation clamped 5 to 175 deg) and wheel zoom 15 m to 5000 km log; `planetarium` orbits Earth center, zoom 9000 to 60000 km, drag only. No camera animations while paused or reduced motion. Remember last view per mode in memory. Default `pad`.
- 3D navball: second pass in same WebGLRenderer with scissor test, bottom-right 132x132 CSS px scaled by DPR, framed by `.rs-navball-frame` overlay with 1px `--border-strong`. Sphere with heading ticks and 10-degree pitch rings, fixed body symbol. Inputs: `q_(I<-E) = Rz(theta)` (ECEF to ECI about +Z), `q_(B<-E) = conj(q_(I<-B)) (x) q_(I<-E)` (body to ECEF), plus lat and lon from slots 28 and 29.
- Limits: DPR `min(devicePixelRatio, 2)`, clamped so `w*h*dpr^2 <= 3.2e6` pixels. Draw calls `<= 60` (main `<= 45`, navball `<= 12`), triangles `<= 60k`. `update` allocates nothing (no `new`, no array literals, no closures).
- Separation: on STAGE_SEP, lower stage meshes hide; deterministic debris computed as a pure function of the event (`t_s`, position, seed = stage index) and current `t_s`. No continuing separated body (ADR-016).
- Context loss: `webglcontextlost` calls `preventDefault()`, calls `onFallback('context-lost')`, self-destroys. Constructor throw or creation error calls `onFallback('init-failed')`. Playground switches to 2D without persisting, shows `mode.fallback.*` notice; retry 3D from Settings mounts a fresh context. Destroy traverses and disposes geometries, materials, textures, render targets, calls `renderer.dispose()` and `forceContextLoss()`, removes canvas, disconnects observers and listeners.

## 4. 2D renderer and 1D renderer

- 2D: canvas `aria-hidden="true"`, wrapper `dir="ltr"`, HUD and table carry accessible values. `downrange` view: x = `ground_range_m` (62), nice ceiling from `max(60 km, 1.15 * max(trail, current))`; y = `alt_m` (30), `max(120 km, 1.15 * max)`; atmosphere band 0 to 100 km in `--surface-2` alpha 0.5; dashed Karman line at 100 km with label; pad marker; trail polyline; vehicle marker oriented by body `+X` projected into the downrange altitude plane; event markers from the event ring at nearest trail sample (codes 1,2,3,4,5,6,7,8,10,11,12,13; labels only when room, cap 9). `plane` view: ECI position (12 to 14), velocity (15 to 17); in-plane basis from `h`; Earth disc radius 6378.137 km; scale `max(8000 km, 1.3 * apoapsis radius, 1.3 * abs(r))`; orbit ellipse from slots 60, 58, 56, 57 when valid; open orbit label when `a` NA or `ecc >= 1`; apsides markers. Attitude inset 96x96: horizon rotated by roll, pitch ladder from `navball.js`, gimbal needles from slots 46 and 47 scaled by `options.gimbalLimitRad`. Force vectors from slots 5, 39, 40 anchored at vehicle: thrust `--accent`, drag `--info`, lift `--warning`, shared scale `1.2 * max magnitudes` (floor 1 N), no arrow below 1 N; DOM legend with values. HUD updates at most 10 Hz sim time; `.rs-2d-data` table (time, altitude, Mach, q, accel g, pitch, roll, thrust, drag) at 2 Hz; shown under `[data-dyscalculia="on"]`. Canvas drawing: no `createLinearGradient`, `createRadialGradient`, `createPattern`, `shadowBlur`, `shadowColor`, no rounded rects; theme/hc/colourblind MutationObserver re-reads tokens.
- 1D: root `.rs-1d`, two columns on desktop (tape 1fr, readouts 2fr), stacked under 640 px. Altitude tape SVG `viewBox="0 0 160 480"`, `role="img"`, `aria-labelledby` title/desc; adaptive linear top = nice ceiling of `max(120 km, alt, apoapsis)`; layers: 0 to 100 km atmosphere band, Karman line, ticks 10 to 20 km, pad marker, Mach 1 marker (event 3), Max-Q marker (event 2), apogee marker (event 8 or slot 56), rocket glyph `<use href="#ico-rocket-up">`. Readouts: t+, altitude, vertical speed, downrange, Mach, q, inertial accel g (`abs(accel_I)/g0`), heat flux, stage, propellant percent, thrust, drag, in tabular mono at 5 Hz. Force bars thrust, drag, lift, weight (`mass_total * gravity_mag`), 8 px bars, 1px border. Stage strip from `options.vehicle` and slots 3, 8 to 10. Plain HTML table `.rs-1d-table` for dyscalculia and screen readers. One `.rs-live` polite atomic region per viewport: summary every 2 s sim time and on first frame, terminal, pause, resume.

## 5. 61-glyph bespoke SVG sprite spec

`static/icons.svg` glyph ids (61 total, 24x24, stroke `currentColor`, 1.5 width, no fill, no gradient):

`ico-rocket`, `ico-stage`, `ico-nozzle`, `ico-orbit`, `ico-target`, `ico-gauge`, `ico-compass`, `ico-telemetry`, `ico-book`, `ico-quiz`, `ico-download`, `ico-settings`, `ico-sound-on`, `ico-sound-off`, `ico-lock`, `ico-warning`, `ico-close`, `ico-chevron`, `ico-external`, `ico-play`, `ico-pause`, `ico-sep`, `ico-warp`, `ico-reset`, `ico-copy`, `ico-home`, `ico-menu`, `ico-search`, `ico-collapse`, `ico-expand`, `ico-flame`, `ico-pass`, `ico-fail`, `ico-info`, `ico-rocket-up`, `ico-pad-marker`, `ico-heat`, `ico-camera`, `ico-navball`, `ico-view-1d`, `ico-view-2d`, `ico-view-3d`, `ico-camera-pad`, `ico-camera-chase`, `ico-camera-orbit`, `ico-camera-planetarium`, `ico-tutorial`, `ico-equations`, `ico-palette`, `ico-hint`, `ico-montecarlo`, `ico-preset`, `ico-table`, `ico-retry`, `ico-restart`, `ico-ignite`, `ico-cutoff`, `ico-chart`, `ico-new`, `ico-sheet`, `ico-flag`.

Glyph usage: `<svg class="icon" width="16" height="16" aria-hidden="true"><use href="/static/icons.svg#ico-name"></use></svg>`.

Related: [[design-a11y-offline]] owns the favicon spec, token definitions, and page shell. [[physics-and-abi]] owns the ring slots read by these renderers.
