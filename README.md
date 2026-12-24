# Rocket Simulator

Rocket Simulator is a 6-DoF rocket and orbital mechanics simulator for the browser. The physics core is written in Rust and compiled to WebAssembly. Release: v1.1.1.

## Architecture

- **Physics core:** Rust crate `rocket-sim` in `rust-engine/`, built for `wasm32` with wasm-bindgen. The browser loads `static/wasm/rocket_sim.js` and `static/wasm/rocket_sim_bg.wasm`.
- **6-DoF rigid body:** fixed-step RK4 integration with event roots, quaternion attitude state, US76 atmosphere, lookup aerodynamics, point-mass gravity with J2, rocket propulsion, mass properties and guidance.
- **SIMD batch Monte Carlo:** `run_mc_batch` in `rust-engine/src/mc_batch.rs` runs 120 dispersion trials in one WebAssembly SIMD batch. On a 12-core AMD64 desktop, a release build of the Rust core completes a single-threaded 120-run batch in 13.78 s (median of five runs, 13,785 ms). A pre-warmed module worker pool splits runs across browser workers and keeps the page responsive, with progress reporting, cancel and a direct-WASM fallback.
- **5-tier curriculum selector:** KS3, GCSE Foundation, GCSE Higher, A-Level and University tiers filter parameters, presets, guides, equations and missions.
- **4 GNC missions:** Karman hop, max-Q survival, LEO insertion and booster pinpoint landing. Each mission is graded against live telemetry.
- **20 languages with RTL:** full locale parity across 20 language tables, including right-to-left layout for Arabic and Urdu.
- **Offline first:** no accounts, no analytics, no third party runtime requests. Assets are served from the project folder.

## Pages

- `index.html`: overview, level cards and the For Teachers section.
- `playground.html`: parameter deck, 1D, 2D and 3D views, telemetry charts and Monte Carlo runs.
- `missions.html`: four graded GNC flights with live controls.
- `rocketry-guide.html` and `orbital-guide.html`: interactive derivations with live sandboxes.
- `questions.html`: procedural physics questions across the five curriculum tiers.
- `download.html`, `privacy.html`, `terms.html` and `404.html`: offline package, legal notes and not-found page.

## Quickstart

The optional FastAPI parity server needs `fastapi` and `uvicorn`:

```
pip install fastapi uvicorn
py web_app.py
```

Open the printed local home address in a browser. The server picks the first free port from 8000, adds explicit WebAssembly MIME, sends the locked security headers, and exposes `/api/health` and `/api/schema`. Use `py web_app.py --no-browser` to skip opening the browser.

The site also needs no server code. The bundled standard-library server serves the same files with the locked security headers:

```
py offline_server.py --no-browser
```

Then open the printed local home address.

## Offline bundle

`RocketSim-Offline.zip` contains all pages, CSS, JavaScript, locale tables, schema files and the built WASM core. Extract it and run a launcher:

- Windows: `Start_RocketSim_Offline.bat`
- macOS: `bash Start_RocketSim_Offline.sh`
- Linux: `./Start_RocketSim_Offline.sh`

Each launcher finds Python 3, starts `offline_server.py` on a local address and opens the home page in the default browser. Keep the terminal open while you use the lab. Press Ctrl+C to stop the server.

Check the published SHA-256 value before use:

```
sha256sum RocketSim-Offline.zip
```

Compare the output with `RocketSim-Offline.zip.sha256` or the value shown on `download.html`.

## Rebuild the offline ZIP

```
py build_offline.py
```

The build is deterministic: fixed timestamps, sorted POSIX paths, stored file modes and compression level 6. It writes the ZIP, a checksum file in the project root and a copy at `static/RocketSim-Offline.zip.sha256`.

## Tests

Static gates need Python 3 and Node. Browser gates also need Playwright Chromium. On Windows, use `py`:

```
py tests/test_loc.py
py tests/test_i18n.py
py tests/test_bans.py
py tests/test_offline.py
```

The Rust core is checked and tested inside `rust-engine/`:

```
cargo check
cargo test
```

## Licence

Rocket Simulator is proprietary software. Copyright (c) 2026 Zayan Raid. All Rights Reserved. See `LICENSE` for the full terms, governed by the laws of England and Wales. Third party notices for Three.js, Chart.js and the Rust crates are in `THIRD_PARTY_NOTICES.md`.
