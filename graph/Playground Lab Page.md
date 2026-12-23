---
source_file: "missions-guides-quiz.md"
type: "document"
community: "Community 3"
tags:
  - graphify/document
  - graphify/EXTRACTED
  - community/Community_3
---

# Playground Lab Page

## Connections
- [[Chunked Monte Carlo UI]] - `references` [EXTRACTED]
- [[First-Flight Tutorial]] - `references` [EXTRACTED]
- [[Interactive Visual Guides]] - `conceptually_related_to` [INFERRED]
- [[Playground Telemetry Charts]] - `references` [EXTRACTED]
- [[Presets as Sparse Overlays]] - `references` [EXTRACTED]
- [[Schema-Driven Parameter Deck]] - `references` [EXTRACTED]
- [[Settings and Storage Keys]] - `references` [EXTRACTED]

## Slice 3 implementation (2026-12-23)
- Shipped `playground.html` + `playground.js`, `playground-loop.js`, `playground-panels.js`, `playground-ui.js` (replaces `playground-boot.js`) with all frozen DOM IDs: mode buttons, camera select, playback bar, warp, presets, parameter deck, telemetry charts, Monte Carlo drawer and tutorial modal.
- Playground uses canonical `sim-bridge.js`, preset store `presets.js`, `mountParamDeck`, `mountTelemetryCharts`, `mountMonteCarloPanel` and `mountRenderer` with 3D registered before first mount.


#graphify/document #graphify/EXTRACTED #community/Community_3
