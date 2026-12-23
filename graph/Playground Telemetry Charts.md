---
source_file: "missions-guides-quiz.md"
type: "concept"
community: "Community 3"
tags:
  - graphify/concept
  - graphify/EXTRACTED
  - community/Community_3
---

# Playground Telemetry Charts

## Connections
- [[Chunked Monte Carlo UI]] - `conceptually_related_to` [EXTRACTED]
- [[Playground Lab Page]] - `references` [EXTRACTED]

## Slice 3 implementation (2026-12-23)
- Shipped `telemetry-charts.js`, `telemetry-series.js`, `telemetry-chart-table.js`: five Chart.js line charts (altitude, v_rel, q_dyn, g_load, prop_frac) inside `.rs-chart-box`, reading the ring oldest-to-newest with fresh typed-array views, theme refresh on `rs:settingchange`, and `.dys-table` HTML fallback.


#graphify/concept #graphify/EXTRACTED #community/Community_3
