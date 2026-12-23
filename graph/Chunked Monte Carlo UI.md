---
source_file: "missions-guides-quiz.md"
type: "concept"
community: "Community 3"
tags:
  - graphify/concept
  - graphify/EXTRACTED
  - community/Community_3
---

# Chunked Monte Carlo UI

## Connections
- [[Playground Lab Page]] - `references` [EXTRACTED]
- [[Playground Telemetry Charts]] - `conceptually_related_to` [EXTRACTED]

## Slice 3 implementation (2026-12-23)
- Shipped `mc-panel.js`, `mc-splitmix.js`, `mc-stats.js`, `mc-histogram.js`: deterministic 10-run chunks with SplitMix64 chunk seeds, bounded main-thread yielding, P5/P50/P95/min/max rows in `#mcStatsTable`, and flat histogram on `#mcHistogramCanvas`. No dedicated Web Worker path is used.


#graphify/concept #graphify/EXTRACTED #community/Community_3
