---
source_file: "parameters-and-presets.md"
type: "rationale"
community: "Community 1"
tags:
  - graphify/rationale
  - graphify/EXTRACTED
  - community/Community_1
---

# Sparse Preset Overlays

## Connections
- [[Electron Preset]] - `references` [EXTRACTED]
- [[Falcon 9 Preset]] - `references` [EXTRACTED]
- [[Open Calibration Items]] - `references` [EXTRACTED]
- [[Parameters and Presets]] - `references` [EXTRACTED]
- [[Saturn V Preset]] - `references` [EXTRACTED]
- [[Single Schema Contract parameters.json]] - `rationale_for` [EXTRACTED]
- [[Sounding Preset]] - `references` [EXTRACTED]

## Slice 3 implementation (2026-12-23)
- Shipped `presets.js`, `presets-data.js`, `presets-schema.js`: exact sparse sid overlays for sounding, electron, falcon9 and saturnv; `rs-custom-presets` CRUD capped at 20; strict 1..58 validation on save and min/max clamping on JSON import/export.


#graphify/rationale #graphify/EXTRACTED #community/Community_1
