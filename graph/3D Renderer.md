---
source_file: "renderers-and-device-mode.md"
type: "document"
community: "Architecture Decisions and Contracts"
location: "L69"
tags:
  - graphify/document
  - graphify/EXTRACTED
  - community/Architecture_Decisions_and_Contracts
---

# 3D Renderer

## Connections
- [[3D Cameras]] - `references` [EXTRACTED]
- [[3D Navball]] - `references` [EXTRACTED]
- [[ADR-016 Scope Limits]] - `references` [EXTRACTED]
- [[Context Loss Fallback]] - `references` [EXTRACTED]
- [[Device Classification Rules]] - `conceptually_related_to` [INFERRED]
- [[Floating Origin]] - `conceptually_related_to` [INFERRED]
- [[Plume and Heating Shaders]] - `references` [EXTRACTED]
- [[mountRenderer]] - `references` [EXTRACTED]

## Slice 3 implementation (2026-12-23)
- Shipped `static/js/render3d.js` + `render3d-world.js`, `render3d-vehicle.js`, `render3d-cameras.js`, `render3d-math.js`: `create3DRenderer()` factory with `mount`, `render`, `resize`, `unmount`, `setCamera`.
- Three.js 0.170.0 vendored at `static/js/vendor/three/three.module.min.js` with `LICENSE.three.txt`. No addons and no CDN.
- Procedural Earth, graticule, trail, multi-stage stack, gimbal, plume and heating glow use telemetry slots and `--scene-*` tokens. Null-WebGL and context-loss fall back to 2D. `unmount()` disposes geometry, materials, renderer, context and canvas.


#graphify/document #graphify/EXTRACTED #community/Architecture_Decisions_and_Contracts
