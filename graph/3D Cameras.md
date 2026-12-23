---
source_file: "renderers-and-device-mode.md"
type: "concept"
community: "Architecture Decisions and Contracts"
location: "L76"
tags:
  - graphify/concept
  - graphify/EXTRACTED
  - community/Architecture_Decisions_and_Contracts
---

# 3D Cameras

## Connections
- [[3D Renderer]] - `references` [EXTRACTED]

## Slice 3 implementation (2026-12-23)
- Four bespoke cameras shipped: `pad`, `orbit`, `earth`, `vehicle`. `#cameraSelect` maps to renderer `setView(id)` and `setCamera(modeId)` through `renderer-registry.js`. No addons.


#graphify/concept #graphify/EXTRACTED #community/Architecture_Decisions_and_Contracts
