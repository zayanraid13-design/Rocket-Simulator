---
source_file: "plan.md"
type: "status"
community: "Lab and Learn"
tags:
  - graphify/status
  - slice-4a
  - community/Lab_and_Learn
---

# Slice 4A: Missions, Guides and For Teachers

Status: frontend done and gated. `tests/test_slice4a_gate.py` passes 23 of 23 assertions (exit 0). `tests/gen_meco_state.mjs` regenerates the frozen MECO seed from the built WASM.

## Exports
- `static/js/equations-drawer.js`: `initEquationsDrawer(triggerSelector)` returns `{ open(), close() }` via `Layers`.
- `static/js/equations-data.js`: `EQUATIONS` (14 sections), `EQUATION_VARIABLES`.
- `static/js/missions-data.js`: `MISSIONS`, `BOOSTER_MECO_STATE` (sha256 `757f368a49c3380b154990ec76bf48020bfc81b3a077d20dbea22a1dab46ed47`), `REFERENCE_PRESETS`.
- `static/js/missions-grading.js`: `landingMetrics`, `createAccumulator` (pure telemetry grading, R25/R6 landing metrics, locked score formulas).
- `static/js/missions-runner.js`: `createRunner`, `verifyMecoHash`, `WARP`.
- `static/js/guides-common.js`: `mountWidget`, `fmt`, `clamp`; widgets in `guides-rocketry.js` and `guides-orbital.js`.
- `static/js/locales/en-missions.js`, `en-guides.js`, `en-teachers.js` merged in `i18n.js`.

## DOM and test hooks
- `missions.html`: `#missionSelect`, `#missionRunBtn`, `#missionResetBtn`, `#missionStatus`, `#missionCriteriaTable`, `#equationsBtn`, `#equationsDrawer`, `#liveRegion`; root hooks `dataset.rsMission`, `rsState` (`idle|running|done`), `rsTime`; criteria rows `tr[data-criterion][data-state]` with `td[data-actual]`.
- `rocketry-guide.html` and `orbital-guide.html`: `#guideSandboxContainer`, `#equationsBtn`, `#equationsDrawer`, `#liveRegion`; widgets `#rkDeltaV`, `#rkStaging`, `#rkThrust`, `#rkMargin`, `#rkGravityTurn`, `#rkMaxQ`, `#obQuat`, `#obElements`, `#obVisViva`, `#obHohmann`; readouts `[data-readout]`.
- `index.html`: `#teachers` with five `data-level` rows and deep links `/questions.html?level=ks3`, `gcse-foundation`, `gcse-higher`, `a-level`, `university`.

## Open items
- `booster_pinpoint` cannot pass with the current engine: landing guidance skips boostback by design and the stage crashes about 414.5 km downrange. Grading is honest and criteria are unchanged.
- Completed in [[Slice 4B Procedural Quiz]] and [[Slice 4C Shell Locales and Offline v1.0.0]]: quiz, download, privacy, terms and 404 pages, non-English locale tables and the offline ZIP are shipped and gated.

#graphify/status #slice-4a
