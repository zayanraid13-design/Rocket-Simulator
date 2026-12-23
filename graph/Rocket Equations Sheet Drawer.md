---
source_file: "missions-guides-quiz.md"
type: "concept"
community: "Community 3"
tags:
  - graphify/concept
  - graphify/EXTRACTED
  - community/Community_3
---

# Rocket Equations Sheet Drawer

## Connections
- [[Procedural Quiz Page]] - `references` [EXTRACTED]

## Slice 4A status
- Shipped for missions and both guides: `equations-data.js` (14 sections: tsiolkovsky, thrust, massFlow, isp, staging, staticMargin, dynamicPressure, mach, gravityTurn, visViva, hohmann, kepler3, orbitEnergy, heatFlux; `EQUATION_VARIABLES`), `equations-drawer.js` exports `initEquationsDrawer(triggerSelector)` returning `{ open(), close() }` via `Layers`. Drawer contains 14 `details[data-eq-section]` (first open), symbol quick-copy and `--font-math` formulas. Keys `equations.*` live in `locales/en-missions.js`. See [[Slice 4A Missions Guides Teachers]].

#graphify/concept #graphify/EXTRACTED #community/Community_3