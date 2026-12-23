---
source_file: "plan.md"
type: "status"
community: "Shell and Offline"
tags:
  - graphify/status
  - slice-5
  - curriculum
  - shortcuts
  - monte-carlo-worker
  - community/Shell_and_Offline
---

# Slice 5: Curriculum, Shortcuts and Worker Monte Carlo

Status: done and gated. All eight verification gates exit 0 with FAIL=0 and BLOCKED=0: `test_loc` 4/4, `test_i18n` 7/7, `test_bans` 24/24, `test_offline` 9/9, `test_browser_gate` 11/11, `test_quiz_gate` 59/59, `test_full_e2e` 6/6, `test_curriculum_perf` 19/19 (plus `test_slice4a_gate` 23/23). All authored files stay under 300 physical lines.

## Shipped
- `static/js/storage-keys.js`: `level: 'rs-level'`, default `'ks3'` (18 keys total).
- `static/js/theme-init.js`: reads `rs-level` and sets pre-paint `html[data-level]`.
- 10 frozen locale keys across all 20 tables (`level.label`, `level.ks3`, `level.gcseFoundation`, `level.gcseHigher`, `level.aLevel`, `level.university`, `mc.cancel`, `mc.progress`, `shortcuts.title`, `shortcuts.hint`), 1198 keys total, 216 allowlisted.
- `static/js/curriculum.js`: `LEVELS`, `getLevel`, `setLevel`, `isParamVisible`, `getLevelConfig`, `bindLevelSelects`; maps all 58 sids cumulatively (KS3 = sids 1, 3, 19, 45), 4 presets, 9 guide sections, 14 equations and 4 missions; auto-binds `#globalLevelSelect` and `#settingsLevelSelect`.
- `static/js/param-deck.js`: hides rows outside the active level while keeping all 58 controls in the DOM.
- `static/js/shortcuts.js`: `registerShortcuts`, `initGlobalShortcuts`; ignores editable targets; `?` toggles `#shortcutsModal` with `#shortcutsList`; Escape, `Alt+1..5`, `Alt+T`, `Alt+S`, `Alt+E`, chords `g h/p/m/q`; Playground, Missions and Quiz scopes.
- `static/js/mc-math.js`, `static/js/mc-worker.js`, `static/js/mc-panel.js`, `static/css/playground-mc.css`: module worker on an isolated WASM instance, batches of 15, `{ done, total, stats }` progress, `#mcProgressBar`, `#mcProgressText`, instant `#mcCancelBtn` termination, `#mcCanvas` 340px min-height, legacy `#mcHistogramCanvas` kept; worker has zero `window`/`document` references.
- `static/js/settings-view.js`, `static/js/shell.js`, `static/css/components-modals.css`, `static/css/layout.css`, `static/css/components-overlays.css`: responsive `#globalLevelSelect` header, `#settingsLevelSelect` at top of Settings, 2-column scrollable language list, `#settingsShortcutsBtn`, aligned Display/Accessibility rows.
- `index.html`, `static/js/home.js`, `static/css/home.css`: level cards wired to `setLevel()`, 3 launch cards, tabbed `#teachers`; `#globalLevelSelect` in header; 235 lines.
- `LICENSE`, `terms.html`, `THIRD_PARTY_NOTICES.md`: `Copyright (c) 2026 Zayan Raid. All Rights Reserved.`, England and Wales jurisdiction; open-source attributions kept.
- `tests/test_curriculum_perf.py`: Playwright gate covering level defaults/sync, shortcut modal and input guard, KS3/university row counts, 120-run worker MC incremental progress with `< 100 ms` main-thread click latency, cancel, canvas height and legal text.
- Offline ZIP rebuilt: 143 files, SHA-256 `0682dccfe3ea803fc19a5b49c263e6f698e716e7455d7ab124d23f39dd9b4e0f`.

## Connections
- [[Slice 4C Shell Locales and Offline v1.0.0]] - `follows` [EXTRACTED]
- [[Rocket Simulator Master Index]] - `part_of` [EXTRACTED]
- [[Verification Matrix]] - `verified_by` [EXTRACTED]

#graphify/status #slice-5
