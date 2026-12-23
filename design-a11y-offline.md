---
tags:
  - project/rocket-simulator
  - design
  - accessibility
  - i18n
  - offline
  - graphify
aliases:
  - Rocket Simulator Design and A11y
  - Rocket Simulator Offline
  - Design A11y Offline
status: planned
pillar: Shell and Offline
source: plan.md
---

# Design, Accessibility and Offline (Pillar 4)

Shell, tokens, accessibility, i18n, legal pages, SEO and offline packaging. Root: `projects/Rocket-Simulator/`. Related notes: [[plan]] | [[physics-and-abi]] | [[parameters-and-presets]] | [[renderers-and-device-mode]] | [[missions-guides-quiz]].

Pillar node: [[Pillar 4 Shell and Offline]]. Grounding: [[LLN Invariants]]. Decisions: [[ADR-009 i18n Engine and 20 Locale Data Modules]], [[ADR-010 Tokens Only in Two Files]], [[ADR-011 Flat Sharp Editorial Layout]], [[ADR-012 Offline Build Pipeline]].

## 0. Phase 0 grounding (locked inputs)

Phase 0 audit of LLN repo (`zayanraid13-design/LLN`, main) and live site (Workers host `zayans-law-of-large-numbers-lab.zayanraid13.workers.dev`) is complete. Full evidence lives in [[LLN Invariants]]. Summary of what carries over and what is rejected:

| Area | Inherit | Reject or replace |
|---|---|---|
| Fonts | Body `system-ui, -apple-system, "Segoe UI", sans-serif`; mono `ui-monospace, "JetBrains Mono", "Cascadia Code", monospace`; math `"Cambria Math", "STIX Two Math", "Latin Modern Math", "Noto Sans Math", "Times New Roman", serif` (math only) | Inter, Geist, Space Grotesk, webfonts, CDN fonts, serif italic accents in UI |
| Surfaces | Flat technical tone, 1px borders, off-white and charcoal | LLN colours, 16px and 10px radii, 999px pills, box shadows, pure `#ffffff`, gradients, glass, neon |
| i18n API | `LANGUAGES`, `TRANSLATIONS`, `getLang`, `t`, `applyTranslations`, `setLang`, `english`, `data-i18n*` attributes, RTL for `ur` and `ar` | Inline 6-language megafile, emoji flags, `lln_*` keys |
| Settings | Theme, high contrast, 4 colourblind modes, dyslexia font, dyscalculia digits + HTML table fallback, reduced motion, focus mode, hotkeys, Web Audio, language | LLN storage keys, custom cursor |
| Offline | Reproducible stdlib ZIP, fixed timestamps, sorted entries, two identical SHA-256 copies, launchers on loopback | `python -m http.server` (no explicit `.wasm` MIME), `LLN-*` names |
| Pages | Static HTML pages, ES modules, bundled Chart.js, privacy and download pages | Inline SVG data favicon, emoji, FastAPI as required path, loopback host-name strings |

Live `static/base.css` hash differed from repo `main` (`ec880ce7...` vs `255facfc...`); headers matched `_headers`. Repo is source of truth. Phase 0 contract file is removed after synthesis.

## 1. Locked reconciliation decisions (shell scope)

| # | Drift item | Decision | Impact |
|---|---|---|---|
| R15 | 6 inline languages vs 300 LOC rule | `static/js/i18n.js` (~230 LOC) is the engine only. All 20 locale tables live in `static/js/locales/<code>.js` (including `en`, `es`, `fr`, `tr`, `el`, `it`) as static imports. Locale data files are exempt from LOC test as generated data. | [[ADR-009 i18n Engine and 20 Locale Data Modules]] |
| R16 | Locale data LOC exemption | `tests/test_loc.py` exempts `static/js/locales/**`, `static/js/vendor/**`, `static/wasm/**`, `static/icons.svg`, Rust test fixtures. All authored modules stay under 300 lines. | LOC gate |
| R17 | Focus mode attribute | Root attribute `data-view="focus"` (values `full` or `focus`), set pre-paint by `theme-init.js`. Replaces `body.focus-mode` from LLN. | [[Settings and Storage Keys]] |
| R18 | Event names | `rs:langchange` `{lang}`; `rs:settingchange` `{key, value}` on every `rs-*` change; `rs:devicemodechange` `{mode, previous, reason}`. No separate theme event. | Shell, SA2, SA3 |
| R19 | `openLayer` vs `Layers` | `modals.js` exports `Layers { open(id, openerEl), close(id), closeTop(), top(), isOpen(id) }`. Markup uses `[data-modal-close]` on backdrop and close buttons. All dialogs, tutorial, equations drawer and confirm panels use it. | Shell, SA2, SA3 |
| R20 | CSS class names differed between SA3 and SA4 | SA4 CSS is canonical: `.btn.btn-primary`, `.btn.btn-secondary`, `.btn.btn-ghost`, `.btn.btn-danger`, `.panel`, `.field`, `.select`, `.tag`, `.data-table`, `.dys-table`, `.accordion`, `.viewport`, `.split-8-4`, `.split-7-5`. `hidden` attribute replaces `.is-hidden`. Renderer internals use `.rs-*` from `renderers.css`. | SA2, SA3, SA4 |
| R21 | `--scene-*` tokens and `--font-*` tokens | Add to `tokens.css`: `--font-body`, `--font-mono`, `--font-math`; dark `--scene-earth #1E241F`, light `--scene-earth #C9C3B2`; aliases `--scene-sky: var(--bg)`, `--scene-earth-line: var(--border-strong)`, `--scene-vehicle: var(--ink)`, `--scene-plume: var(--accent)`, `--scene-heat: var(--danger)`, `--scene-star: var(--faint)`. Raw hex allowed only in `tokens.css` and `palette-modes.css`. | SA2, SA4 |
| R22 | Three.js pin | Vendor `three@0.170.0`: `static/js/vendor/three/three.module.min.js`, `three.core.min.js`, `LICENSE.three.txt`. No addons, no import map, no CDN. Camera controls are bespoke in `render3d-cameras.js`. If the pinned package file layout differs, keep version and adjust import test. | SA2, legal notices |
| R23 | `/api/presets` duplicate source | Drop `/api/presets`. Presets live only in `static/js/presets.js` as sparse sid overlays on schema defaults. Optional FastAPI parity server exposes `/api/health` and `/api/schema` plus static serving with correct MIME. | [[ADR-013 Presets as Sparse Overlays]] |
| R24 | Sitemap page count | `sitemap.xml` lists 9 public URLs: `/`, `/playground`, `/missions`, `/rocketry-guide`, `/orbital-guide`, `/questions`, `/download`, `/privacy`, `/terms`. `404.html` is excluded and carries `noindex`. | SEO |
| R29 | Translations quality | CI checks key parity, placeholder parity, banned copy and table shape. Native review of 19 non-English tables is a manual follow-up, not claimed as done. | Risks |
| R30 | Origin, repo and release names | Assumptions: origin host `rocket-simulator.zayanraid13.workers.dev`; source and issues repo `zayanraid13-design/rocket-simulator` on GitHub; release tag `v1.0.0`; ZIP `RocketSim-Offline.zip`; prefixes `RocketSim-Offline/`. Single place to change before deploy: canonical, OG, sitemap, robots, download.js. | Shell |

## 3. Hard invariants and locked tokens

These rules bind plan.md, all code, all copy and all future changes. [[LLN Invariants]]

### 3.1 Colours (measured WCAG 2.x ratios, Node calculation)

| Token | Light | Dark | Measured minimum required use |
|---|---|---|---|
| `--bg` | `#F2F0E8` | `#131512` | page background |
| `--surface` | `#E8E5DA` | `#1A1D19` | panels |
| `--surface-2` | `#DEDACD` | `#232720` | nested blocks, table heads |
| `--field` | `#F5F3EC` | `#0F110E` | inputs, never `#ffffff` |
| `--overlay` | `#D2CDBE` | `#2B3029` | modals, drawers, toasts |
| `--border` | `#B4AE9C` | `#363C33` | decorative hairline only |
| `--border-strong` | `#6E6858` | `#7C8874` | control boundaries; min 3.49 light, 3.62 dark |
| `--ink` | `#18191B` | `#ECEAE1` | min 12.58:1, AAA |
| `--muted` | `#45463F` | `#B9BCB0` | min 6.82:1, AA |
| `--faint` | `#55574E` | `#979B8E` | min 5.25:1, AA |
| `--accent` | `#96350A` | `#F0A35A` | min 4.70:1 light (overlay), 7.30:1 dark |
| `--on-accent` | `#F5F3EC` | `#131512` | 6.73:1 light, 8.82:1 dark on accent |
| `--success` | `#1B6035` | `#74C08E` | min 4.77:1 light, 6.21:1 dark |
| `--warning` | `#704A00` | `#D9A441` | min 4.95:1 light, 5.99:1 dark |
| `--danger` | `#A1261D` | `#EA7A6C` | min 4.70:1 light, 4.81:1 dark |
| `--info` | `#1A537A` | `#74B3D6` | min 5.16:1 light, 5.88:1 dark |
| `--focus-ring` | `#96350A` | `#F0A35A` | 2px outline, 2px offset |
| `--scroll-track` | `#DEDACD` | `#0F110E` | scrollbar track |
| `--scroll-thumb` | `#6E6858` | `#5C6656` | hover uses accent |
| `--chart-1..4` | accent, info, success, warning | same mapping | Chart.js series |
| `--scene-earth` | `#C9C3B2` | `#1E241F` | 3D Earth |
| `--scene-sky` | `var(--bg)` | `var(--bg)` | 3D sky |
| `--scene-earth-line` | `var(--border-strong)` | `var(--border-strong)` | graticule |
| `--scene-vehicle` | `var(--ink)` | `var(--ink)` | 3D vehicle |
| `--scene-plume` | `var(--accent)` | `var(--accent)` | plume |
| `--scene-heat` | `var(--danger)` | `var(--danger)` | heating glow |
| `--scene-star` | `var(--faint)` | `var(--faint)` | stars |

- High contrast `:root[data-hc="on"]`: border strength raised toward ink, field equals bg, tested across 2 themes x 5 colourblind modes x hc off/on. Ink stays at least 7:1, secondary and semantic colours at least 4.5:1, control boundaries at least 3:1.
- Colourblind modes: `default`, `deuteranopia`, `tritanopia`, `monochrome` (Okabe-Ito derived for non-monochrome). Monochrome uses greys. Never pure white, never purple.

### 3.2 Geometry, spacing, z-index, scrollbars

| Group | Locked values |
|---|---|
| Radii | `--r-0: 0`, `--r-1: 1px`, `--r-2: 2px`. No other radius, no pills, no mixed soft radii. |
| Spacing | `--s-1: 4px`, `--s-2: 8px`, `--s-3: 12px`, `--s-4: 16px`, `--s-5: 24px`, `--s-6: 32px`, `--s-7: 48px`, `--s-8: 64px`. |
| Z stack | `--z-base: 0`, `--z-sticky: 100`, `--z-dropdown: 200`, `--z-drawer: 300`, `--z-backdrop: 400`, `--z-modal: 500`, `--z-toast: 600`, `--z-tooltip: 700`. No raw z-index. |
| Typography | `--font-body` LLN system-ui stack, `--font-mono` LLN ui-monospace stack, `--font-math` LLN math stack. `.tnum` and `.mono` set `font-variant-numeric: tabular-nums`. |
| Scrollbars | `* { scrollbar-width: thin; scrollbar-color: var(--scroll-thumb) var(--scroll-track) }` plus `::-webkit-scrollbar` 10px, 2px radius thumb, accent on hover, both themes. |
| Layout | Zero horizontal overflow from 320px to 1920px. Logical properties only (`margin-inline`, `padding-inline`, `inset-inline`). |
| Motion | Only live simulation motion and functional state changes. No entrance animations, scroll reveals, hover transforms, hover opacity fades, cursor beams or animated arrows. `data-rm="on"` disables non-essential motion. |

Banned everywhere: pure `#ffffff`; `indigo-600`, `slate-900`, `zinc-950`; any gradient (`linear-gradient`, `radial-gradient`, `conic-gradient`); purple-and-black palettes; rainbow, neon, pastel; radial orbs; dot grids; `backdrop-filter`; `box-shadow`; coloured card borders; coloured left stripes; pill buttons (`9999px`); three cards or three icon boxes in a row; symmetrical equal-cadence grids; bento grids; terminal mockups; skeleton loaders; touches of shadcn or Tailwind primitives.

### 3.3 Icons, copy, runtime

- Icons: bespoke aerospace SVG glyphs only, from `static/icons.svg` (61 ids listed in [[renderers-and-device-mode]]), 24x24, stroke `currentColor`, 1.5 width. Bespoke `static/favicon.svg`. No emoji anywhere in UI, language list, code or copy. No Lucide, Heroicons, sparkle icons, checkmark bullets, eyebrow badges above headlines, fake testimonials or logos, `Built with AI` badges.
- Copy: no em dash characters (Unicode U+2014 or its HTML entity). No banned cliché words: Supercharge, Unleash, Elevate, Seamless, Revolutionize, game-changer, cutting-edge, delve, unlock. No "it is not X, it is Y" phrasing. No placeholder or lorem text. Sentence case headings. Active voice, short sentences. Plain English.
- Runtime: real WASM telemetry only. No static SVG charts (SVG allowed for icons, 1D altitude tape and guide diagrams). All `href` links resolve. `privacy.html` and `terms.html` are in the global footer on all 10 pages. All dialogs close on Escape and backdrop click, trap focus, mark background `inert`, restore focus. No `alert()`, no `console.log`, no loopback host names in shipped code. Theme-init is an external sync script; no inline script; no inline event handlers.
- No font named Inter, Geist or Space Grotesk. No serif italic accents.

### 3.4 Settings and storage keys

| Key | Storage | Values / default | Purpose |
|---|---|---|---|
| `rs-theme` | local | `dark` (default), `light` | theme |
| `rs-hc` | local | `on`, `off` (default) | high contrast |
| `rs-colorblind` | local | `default`, `deuteranopia`, `tritanopia`, `monochrome`; default `default` | colourblind palette |
| `rs-dyslexia` | local | `on`, `off` (default) | dyslexia typography |
| `rs-dyscalculia` | local | `on`, `off` (default) | aligned digits and HTML table fallbacks |
| `rs-rm` | local | `auto` (default), `on`, `off` | reduced motion; `auto` follows OS |
| `rs-kbd` | local | `on` (default), `off` | keyboard shortcuts enabled |
| `rs-view-mode` | local | `full` (default), `focus` | focus mode |
| `rs-lang` | local | language code, default `en` | language |
| `rs-sfx-on` | local | `off` (default), `on` | Web Audio cues |
| `rs-sfx-vol` | local | `0` to `1`, default `0.5` | audio volume |
| `rs-device-mode` | local | `1d`, `2d`, `3d`; unset on first visit | render mode |
| `rs-tutorial-seen` | local | `on` | first-flight tutorial dismissed |
| `rs-preset` | local | preset id, default `falcon9` | selected preset |
| `rs-custom-presets` | local | JSON `{version:1, items:{...}}`, max 20 | custom presets |
| `rs-mc-config` | local | JSON `{runs:100, seed:0, metric:"apoapsis"}` | Monte Carlo panel config |
| `rs-quiz-session` | session | JSON session (seed, counters, recent hashes, filters) | quiz session |

No cookies. No analytics. No `rs-session-id`. `storage-keys.js` is the only module containing key strings. Clear data removes only `rs-*` keys after confirm.

Settings modal: Display tab (theme, high contrast, colourblind, dyslexia, dyscalculia, reduced motion, focus mode, render mode live toggle with recommended tag), Audio tab (sound toggle, volume), Controls tab (hotkeys list and `rs-kbd`). Hotkeys: `#` Settings, `Escape` close top layer, `Space` play or pause, `B` stage command, `[` and `]` warp down or up through `[1, 2, 5, 10, 25, 50, 100]`. Ignored inside inputs, selects, textareas and contenteditable. `storage` events sync tabs. `rs:settingchange` fired on every change.

### 3.5 Pages, routes, shell

| Page | Purpose | Title pattern |
|---|---|---|
| `index.html` | home | `Rocket Simulator: build, fly and orbit in your browser` |
| `playground.html` | lab | `Playground: Rocket Simulator` |
| `missions.html` | graded scenarios | `Missions: Rocket Simulator` |
| `rocketry-guide.html` | interactive derivations | `Rocketry Guide: Rocket Simulator` |
| `orbital-guide.html` | interactive derivations | `Orbital Guide: Rocket Simulator` |
| `questions.html` | procedural quiz | `Questions: Rocket Simulator` |
| `download.html` | offline ZIP and checksum | `Download: Rocket Simulator` |
| `privacy.html` | privacy policy | `Privacy: Rocket Simulator` |
| `terms.html` | terms of use | `Terms: Rocket Simulator` |
| `404.html` | branded not found | `Page not found: Rocket Simulator` |

- All pages use root-relative asset paths and end with `<script type="module" src="/static/js/shell.js"></script>`. Every page has skip link, header, main, footer, one `h1`, `lang`, viewport meta, description meta. Global footer links: Playground, Missions, Rocketry Guide, Orbital Guide, Questions, Download, Privacy, Terms, plus privacy note.
- 404: `noindex`, no canonical, no OG tags, same header/footer, links to Home, Playground, Missions, Questions, Download.
- Canonical origin: `rocket-simulator.zayanraid13.workers.dev` with per-page `<slug>` (`/` for index). OG and Twitter tags per page: `og:type=website`, `og:site_name=Rocket Simulator`, `og:title`, `og:description`, `og:url`, `og:image={origin}/static/og-card.png`, `og:image:width=1200`, `og:image:height=630`, `og:image:alt`, `twitter:card=summary_large_image`. `static/og-card.png` 1200x630, flat charcoal, 1px frame, blocked from gradients and shadows.
- `_headers` (locked):
  `Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'`
  plus `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
- `_redirects`: alias paths only (comment notes Cloudflare serves `<page>.html` at `/<page>` automatically, so no `.html` rewrite rules that loop).
- `robots.txt`: `User-agent: *`, `Allow: /`, sitemap URL. `sitemap.xml`: 9 public URLs (R24).

## 6.3 Overlay, events, audio, i18n contracts

- `modals.js`: `Layers.open(id, openerEl)`, `Layers.close(id)`, `Layers.closeTop()`, `Layers.top()`, `Layers.isOpen(id)`. Markup: `.modal` with `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, `hidden`; `.modal-backdrop` with `data-modal-close`; `.modal-card` with `tabindex="-1"`; close button with `data-modal-close`. Open marks every other body child `inert`, locks scroll, stores opener, focuses first focusable or the card. Escape closes the top layer from anywhere, including inputs. Focus restored to opener if connected, else `#settingsBtn`. Drawer uses `.drawer` and `.drawer-panel` with the same attributes.
- Surface events: `rs:langchange` `{lang}` on window and document; `rs:settingchange` `{key, value}` on document; `rs:devicemodechange` `{mode, previous, reason}` on window and document. `shell.js` exports `announce(key, vars)` writing `#liveRegion`.
- `audio.js`: `AudioFX { ensureAudio, setEnabled, setVolume, setEngine({engineOn, throttle, rho}), event(code), uiTick, suspend, isEnabled }`. Fully synthesized Web Audio: filtered noise rumble plus low oscillator, gain scales with throttle and sqrt(rho); MECO cutoff click, stage separation thump, landing churn, warning beep on max-Q or heating, UI tick. Autoplay unlock on first gesture. Default off. `shell.js` toggles `data-tab-hidden` and suspends audio when hidden.
- i18n: `i18n.js` exports `LANGUAGES`, `TRANSLATIONS`, `getLang`, `t`, `applyTranslations`, `setLang`, `english`, `formatNumber`. `applyTranslations(root)` handles `data-i18n` (textContent), `data-i18n-html` (innerHTML, static trusted strings only), `data-i18n-placeholder`, `data-i18n-title`, `data-i18n-aria`. Never use `innerHTML` with user data or answer values.
- Glyphs: `<svg class="icon" width="16" height="16" aria-hidden="true"><use href="/static/icons.svg#ico-name"></use></svg>`.

## 10. Pillar 4: Shell, legal, accessibility, i18n and offline

[[Pillar 4 Shell and Offline]]

### 10.1 Home page composition and copy

`index.html` uses asymmetric 5/7 and 4/8 splits, numbered procedure rows and spec tables. English source strings (all keyed):

| Block | i18n keys | English copy |
|---|---|---|
| Hero heading | `home.hero.title` | Rocket flight, simulated from the pad to orbit. |
| Hero subhead | `home.hero.lead` | Set the vehicle, the weather and the guidance. The physics engine runs in WebAssembly and sends live telemetry to your screen. |
| Actions | `home.hero.ctaPrimary`, `home.hero.ctaSecondary`, `home.hero.note` | Open the playground / Fly a mission / No account. No tracking. Runs on your device. |
| Spec rows | `home.spec.*` | Step rate: 120 fixed substeps per second. Model: six-degree-of-freedom RK4 with US76 atmosphere, J2 gravity and lookup aerodynamics. Output: Float64 telemetry ring, 1024 frames, tabular readouts. |
| Mode table | `home.modes.title`, `home.modes.lead`, `home.modes.col.*`, `home.modes.r1.*`, `home.modes.r2.*`, `home.modes.r3.*` | Heading: Three levels of detail, one simulation core. 1D: Phones, low-power devices, reduced motion. Altitude tape, Mach and Max-Q markers, force bars, screen reader readouts. 2D: Tablets and laptops without 3D hardware. Downrange and orbit-plane views, attitude, force vectors. 3D: Desktops with hardware WebGL2. Articulated stages, gimbal, plume, heating glow, Earth limb, four cameras. |
| Procedure | `home.flow.title`, `home.flow.s1.*`, `home.flow.s2.*`, `home.flow.s3.*` | How a flight works. 01 Pick a starting point: Load Sounding, Electron, Falcon 9 or Saturn V-class values. Or type your own numbers in SI units. 02 Run and change view: Pause, set warp from 1x to 100x, and switch 1D, 2D or 3D mid-flight without losing state. 03 Check the result: Missions grade your telemetry against fixed limits. The quiz checks units, algebra and concepts. |
| Presets table | `home.presets.title`, `home.presets.note`, `home.presets.col.*`, `home.presets.<id>.*` | Four calibrated vehicles. Columns: Vehicle, Class, Stages, Calibration target. Rows: Sounding rocket / Sounding / 1 / Apogee near 120 km, Mach 3 to 5. Electron-class / Small-lift orbital / 2 / 180 to 250 km orbit with 300 kg payload. Falcon 9-class / Medium-lift orbital / 2 / 200 km circular orbit with propellant left. Saturn V-class, 3-stage approximation / Heavy-lift orbital / 3 / 180 to 200 km parking orbit. Note: Values are teaching estimates, not manufacturer data. |
| Learning links | `home.learn.title`, `home.learn.rocketry.*`, `home.learn.orbital.*`, `home.learn.questions.*`, `home.learn.missions.*`, `home.learn.download.*` | Learn the physics behind the numbers. Rocketry guide: Tsiolkovsky, thrust, static margin, gravity turn. Orbital guide: Quaternions, Kepler elements, vis-viva, Hohmann transfer. Questions: Infinite practice with worked derivations. Missions: Four graded flights with fixed pass limits. Download: Run the whole lab offline from one ZIP. |
| Footer note | `footer.privacyNote` | Runs in your browser. No cookies, no analytics. |

### 10.2 CSS architecture and components

- Files: `tokens.css` (~210), `palette-modes.css` (~190, hex allowed for colourblind, monochrome and high-contrast token overrides), `themes.css` (~130: scrollbars, dyslexia typography, dyscalculia aligned digits, reduced motion, focus mode, root data-attribute rules), `layout.css` (~240), `components-core.css` (~260), `components-forms.css` (~230), `components-overlays.css` (~210), `renderers.css` (~180, `.rs-*` renderer classes). All under 300 LOC.
- `theme-init.js` runs sync in `<head>` before CSS; sets `data-theme`, `data-hc`, `data-colorblind`, `data-dyslexia`, `data-dyscalculia`, `data-rm`, `data-kbd`, `data-view` from `rs-*` with `try/catch` and defaults. No flash.
- Components (radius 0 to 2px via `--r-0..2`, 1px border, spacing tokens, no shadow, no transform or opacity hover, instant hover and active shifts):
  - Buttons `.btn`, `.btn-primary` (`--accent` background, `--on-accent` text), `.btn-secondary`, `.btn-ghost`, `.btn-danger`, `.icon-btn`, focus ring 2px `--focus-ring`. Min height 40px, `white-space: normal` so long German labels wrap.
  - Inputs `.field`, `.select`, `.checkbox-row`, `.radio-row`, `.switch`, `.slider`, `.field-label`, `.field-hint`, `.field-error`; boundaries use `--border-strong`; invalid uses `--danger` border plus text.
  - `.accordion`, `.accordion-item`, `.tabs`, `.tab`, `.tag`, `.chip`, `.panel`, `.spec-row`, `.spec-label`, `.spec-value`, `.table`, `.table-wrap`, `.data-table`, `.dys-table`, `.toast-region`, `.toast`, `.skip-link`, `.viewport`, `.rs-viewport`, `.rs-*` renderer classes from SA2 list (`.rs-1d`, `.rs-2d`, `.rs-3d`, `.rs-canvas-3d`, `.rs-canvas-2d`, `.rs-hud`, `.rs-hud-row`, `.rs-hud-value`, `.rs-2d-data`, `.rs-tape`, `.rs-readout`, `.rs-bars`, `.rs-bar`, `.rs-bar-fill`, `.rs-stage-strip`, `.rs-stage`, `.rs-stage.is-active`, `.rs-live`, `.rs-paused-tag`, `.rs-empty`, `.rs-navball-frame`, `.rs-mode-options`, `.rs-mode-option`, `.rs-mode-option.is-recommended`, `.rs-mode-desc`, `.rs-tag`, `.rs-seg`, `.rs-seg .is-active`), `.modal`, `.modal-backdrop`, `.modal-card`, `.modal-head`, `.modal-body`, `.modal-foot`, `.drawer`, `.drawer-panel`, `.topbar`, `.site-footer`, `.math`.
  - `.dys-table` is hidden unless `:root[data-dyscalculia="on"]`; `.rs-1d-table` and chart tables use the same rule. Dyscalculia adds aligned digits, thousand separators and extra spacing around fractions, percentages and counts.
  - Dyslexia: Verdana, Tahoma, "Segoe UI", sans-serif body with wider letter and word spacing, taller line height (1.8), shorter line length, paragraph spacing.
  - Focus mode `:root[data-view="focus"]`: hides top bar links, footer columns and parameter deck (`.focus-hide`), keeps viewport, controls and telemetry.
  - 320 px: nav collapses to a sharp disclosure button at 900 px; flex children `min-width: 0`; tables scroll inside `.table-wrap`; no fixed-width controls.
- Layout tests for anti-patterns are in [[Verification Matrix]].

### 10.3 Legal pages, 404, SEO, licences

- `privacy.html` sections: `privacy.s1` Short version (no account, no analytics, no cookies, no CDN, simulation runs in the browser); `privacy.s2` Simulations run on your device (WASM, nothing leaves the tab); `privacy.s3` Browser storage inventory (table rendered by `privacy.js` from `storage-keys.js`: key, storage type, purpose, default; 16 localStorage keys plus `rs-quiz-session`; how to clear from Settings or browser); `privacy.s4` Hosting and network requests (Cloudflare Workers Static Assets serves the files; standard server logs such as IP address and time may be processed by the host; no third-party scripts, fonts, pixels or analytics; GitHub links leave the site and follow GitHub terms); `privacy.s5` Offline package (same static files on the loopback host, Python 3 stdlib launcher, SHA-256 check, no network needed); `privacy.s6` Children and education (no accounts, no personal data collected, no advertising); `privacy.s7` Your choices (change language, theme, display options; clear stored data; blocking storage keeps app working with defaults); `privacy.s8` Changes and contact (effective 22 December 2026; GitHub issues link flagged as assumption); `privacy.footerNote`.
- `terms.html` sections: `terms.s1` Agreement and effective date (22 December 2026); `terms.s2` What this site is (educational simulator, client-side WASM, simplified models: US76, lookup aerodynamics, point-mass gravity with J2, rigid-body dynamics; estimates for teaching); `terms.s3` Educational and non-operational disclaimer (not for real vehicle design, flight operations, range safety, hardware control or safety-critical decisions; do not use output for actual launch or propulsion work); `terms.s4` Offline package and checksum (as-is, verify SHA-256, loopback only, Python 3 needed, launchers open only the loopback host); `terms.s5` Acceptable use (no unlawful use, no disruption of hosting, no removal of licence notices, no claim of certification); `terms.s6` Intellectual property and licence (code MIT, original guide text and diagrams CC BY 4.0, third-party notices: Three.js 0.170.0 MIT, Chart.js 4.4.1 MIT, Rust crates per `THIRD_PARTY_NOTICES.md`; bespoke glyphs and favicon under MIT; project name not a trademark); `terms.s7` Disclaimer of warranties; `terms.s8` Limitation of liability; `terms.s9` Changes to these terms; `terms.s10` Contact.
- Files: `LICENSE` (MIT, copyright 2026 Zayan), `THIRD_PARTY_NOTICES.md` (final Three.js version, Chart.js 4.4.1, crate licence list generated with `cargo license` before release; no placeholder version strings in shipped legal text).
- `static/favicon.svg`: 32x32 viewBox, flat `#131512` tile, 0 radius, 1px `#7C8874` inner keyline, bespoke glyph of a delta wing rising along a 45-degree trajectory arc with one `#F0A35A` burn dot and one `#ECEAE1` orbit arc, no text, legible at 16px.
- `static/og-card.svg` + `static/og-card.png`: 1200x630, flat charcoal `#131512`, 1px `#7C8874` frame inset 32px, 2px `#363C33` rules, trajectory glyph in `#F0A35A` and `#ECEAE1`, title `Rocket Simulator`, subtitle `Six-degree-of-freedom flight lab in your browser`, spec labels `WASM`, `120 Hz RK4`, `US76`, `J2`. No gradient, no shadow, no photos, no logo wall.
- `static/icons.svg` glyph ids: 61 bespoke aerospace glyphs, 24x24, stroke `currentColor`, 1.5 width, no fill, no gradient. The full id list lives in [[renderers-and-device-mode]].
- `privacy.js` renders the storage table; `download.js` loads `./static/RocketSim-Offline.zip.sha256` with `cache: 'no-store'`, validates `/^[0-9a-fA-F]{64}$/`, fills `#checksumValue`, shows `#checksumFallback` on failure, copy button with clipboard fallback, status text `download.checksum.verified` or `download.checksum.unavailable`; never shows a fake hash.

### 10.4 i18n engine and key ownership

- 20 codes in order: `en, es, fr, tr, el, it, de, pt, nl, zh, pl, ru, hi, ur, syl, ar, id, si, ga, cy`. Each is `static/js/locales/<code>.js` exporting a flat object; `i18n.js` statically imports all 20 and merges into `TRANSLATIONS`. `LANGUAGES` entries `{ code, native, english }`, no flags. RTL set `ur`, `ar`.
- English source ownership: Pillar 4 owns `meta.*`, `nav.*`, `footer.*`, `common.*`, `home.*`, `settings.*`, `a11y.*`, `privacy.*`, `terms.*`, `download.*`, `notfound.*`, `offline.*`, `param.group.*`, all 58 `param.<id>.label|desc`, and 7 enum option keys (473 keys). Pillar 2 owns `mode.*` (27) and `render.*` (85). Pillar 3 owns `playground.*` (96), `presets.*` (9), `missions.*` (78), `tutorial.*` (20), `guide.*` (91), `quiz.*` (189), `equations.*` (54), `palette.*` (12) = 549 keys. Total about 1,148 keys. Commit key lists and freeze before translation.
- `quiz.*` includes 32 numeric template ids (`quiz.tpl.<id>.prompt|derive1|derive2`) and 8 concepts (`quiz.concept.<id>.prompt|optA|optB|optC|why`), topics `quiz.topic.<curriculum>.<topic>`, format keys, feedback keys. `missions.*` includes 4 missions x `name, objective, setup, criteria, hint` and criterion keys `missions.criterion.<mission>.<name>`. `param.<id>.desc` is plain-language: what the number changes and when it matters.
- Translation workflow: key freeze -> English table -> 19 locale tables -> automated parity test (same keys, non-empty strings, identical `{placeholder}` sets, banned copy scan) -> manual native review flagged as pending, never claimed. Placeholders `{name}`; unknown placeholders remain literal; HTML never injected from user data.
- `applyTranslations` handles text, HTML (static trusted strings only), placeholder, title, aria-label. `document.title` updated via `data-i18n` on `<title>`. `<html lang>` and `dir` set by `setLang` and on boot.

### 10.5 Offline packaging, launchers, optional FastAPI, CI

- `build_offline.py` constants: `ZIP_NAME = "RocketSim-Offline.zip"`, `CHECKSUM_NAME = "RocketSim-Offline.zip.sha256"`, `PREFIX = "RocketSim-Offline"`, `ZIP_DATE = (2026, 12, 22, 0, 0, 0)`. `HTML_PAGES`: all 10 pages including `404.html` and `download.html`, `privacy.html`, `terms.html`. `ROOT_FILES`: pages + `_headers`, `_redirects`, `README.md`, `LICENSE`, `THIRD_PARTY_NOTICES.md`, `offline_server.py`, `Start_Rocket_Simulator_Offline.bat`, `Start_Rocket_Simulator_Offline.sh`. `DIRS`: `""`, `schema`, `static`, `static/css`, `static/js`, `static/js/locales`, `static/js/quiz-templates`, `static/js/vendor`, `static/js/vendor/three`, `static/wasm`. `site_assets()`: sorted files under `static/` and `schema/`, excluding `*.sha256`, the ZIP, and `static/og-card.svg` (source not shipped in ZIP; PNG ships). Missing inputs fail with a clear list (including missing `static/wasm/rocket_sim_bg.wasm` or `rocket_sim.js`). ZIP checks: `testzip()`, no `.sha256` entries, checksum copies root and `static/` byte-identical, `static/` copy committed after each site change. Checksum files never enter the ZIP.
- `offline_server.py` (stdlib `http.server` subclass): serves ZIP root, binds the loopback address only, port argument (`--port`, default 0), explicit MIME `application/wasm` for `.wasm`, `application/json` for `.json`, `text/javascript` for `.js` and `.mjs`, `text/css`, `image/svg+xml`; `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, CSP from `_headers`; custom 404 serving `404.html`; clean `KeyboardInterrupt`; non-zero exit on bind failure.
- Launchers: `Start_Rocket_Simulator_Offline.bat` and `.sh` modeled on LLN launchers: find Python 3 (`py -3`, `py`, `python`; `python3`, `python`), pick free port on the loopback address, start `offline_server.py --port <port> --bind <loopback address>`, poll up to 60 tries, open the loopback home address on the chosen port, clear error messages for missing Python, no port and server not ready. Window/terminal message says keep it open. No loopback host-name aliases.
- `download.html`: sections hero, requirements and launcher steps (Windows, macOS and Linux), SHA-256 block (`#checksumValue`, `#checksumStatus`, `#checksumFallback`, `#checksumFallbackLink`, copy button), browser vs offline comparison table, releases link. Download path assumption: latest GitHub release asset `RocketSim-Offline.zip` in repo `zayanraid13-design/rocket-simulator`.
- Optional `server/app.py`: FastAPI static file serving with correct `.wasm` MIME (StaticFiles or explicit FileResponse), `/api/health` `{status:"ok", schema_version:1, abi_version:1}`, `/api/schema` returns `schema/parameters.json` verbatim. No simulation on server, no CORS, loopback bind; `server/requirements.txt` pins fastapi and uvicorn. Tests skip when fastapi is absent.
- `.github/workflows/release.yml`: on push to main and tags `v*`: Rust toolchain with `wasm32-unknown-unknown`, `cargo test --release` (workspace), `wasm-pack build rust-engine/sim-wasm --target web --out-dir ../../static/wasm --release`, Python 3.12 and Node 20, pip install test deps (unittest, optional fastapi uvicorn httpx), Node tests, Python tests, `python build_offline.py`, upload `RocketSim-Offline.zip` and `RocketSim-Offline.zip.sha256` to release `v1.0.0` with `softprops/action-gh-release@v2`. Pinned action versions.
- `shell.js`: boots i18n, language select, nav disclosure, settings, hotkeys, `file:` protocol warning (if protocol is `file:` and a module did not boot, insert sharp alert panel with `python offline_server.py --port 8000` command and loopback address, dismiss button), audio unlock on first gesture, `#year`.

## 15. Invariant compliance checklist

- [x] Color and surfaces: flat off-white and charcoal tokens only; 1px borders; no pure white; no gradients, shadows, glass, orbs, dot grids, coloured card borders or left stripes; instant hover and active shifts; styled scrollbars in both themes.
- [x] Contrast: measured ratios in section 3.1; token test covers 20 theme and colourblind combinations plus high contrast; ink AAA, all body text AA, controls 3:1.
- [x] Geometry and layout: radii only 0 to 2px via `--r-*`; 4/8 spacing grid; semantic `--z-*`; zero horizontal overflow 320 to 1920; asymmetric 5/7 and 4/8 compositions; no three-card or three-icon-box rows, equal-cadence grids, bento, terminal mockups, skeleton loaders, pills.
- [x] Icons and motion: bespoke 61-glyph aerospace sprite and favicon; no emoji, Lucide, Heroicons, sparkles, eyebrow badges, animated arrows, cursor beams, scroll fade-ins, hover scale or hover opacity fade; functional simulation motion only.
- [x] Copy: English source and this plan use no em dashes, no banned cliché words, no "it is not X, it is Y" phrasing, no checkmark bullets, no fake testimonials or logos, no placeholder text, no "Built with AI" badge, no Inter, Geist or Space Grotesk, no serif italic accents.
- [x] Runtime: real WASM telemetry only; SVG limited to glyphs, 1D tape and guide diagrams; all hrefs resolve; privacy.html and terms.html in global footer of all 10 pages; modals close on Escape and backdrop with focus trap, inert background and focus restore; no alert, console.log, loopback host names or inline script; theme-init external.
- [x] A11y and i18n: 20 languages, RTL for ur and ar, logical properties, LLN settings parity with `rs-*` keys, audio default off, hotkeys locked set, skip link, landmarks, ARIA live throttled, dyscalculia table fallbacks, colourblind palettes, high contrast in both themes.
- [x] Offline: reproducible ZIP, fixed timestamps, checksum copies outside ZIP, explicit wasm MIME, loopback only, no network needed.
- [ ] Open before release: confirm origin, repo and release names (R30); native review of 19 non-English tables; fill final crate list and Three.js version into `THIRD_PARTY_NOTICES.md` from actual pinned packages; confirm calibration values with passing Rust tests and freeze `missions-data.js`; browser checklist recorded.

## 16. Shell risks and open items

| Risk or open item | Owner | Handling |
|---|---|---|
| 20 locale tables increase first load size | SA4 | Same pattern as LLN; measure; lazy-load non-active locales later if over 3 MB, not now |
| Locale data files exceed 300 lines | SA4 | Explicit exemption for generated data in `tests/test_loc.py` (R16) |
| `.wasm` packaging excluded by `.gitignore` (`target/`, `pkg/`) | SA4 | Commit `static/wasm/rocket_sim.js`, `rocket_sim_bg.wasm`, `rocket_sim.d.ts`; `build_offline.py` fails clearly if missing; CI builds before packaging |
| Origin, repo, release tag and contact URL are assumptions | SA4 | Single documented set (R30); update the 6 places before deploy |
| Translation accuracy not proven by parity tests | SA4 | Native review flagged; structural tests only claimed in CI |
| Third-party notices cannot contain placeholder versions | SA4 | Fill from vendored package versions and `cargo license` output before release; test fails on literal `TODO` or `TBD` |
| FastAPI parity server is optional | SA4 | Tests skip if fastapi is missing; static site is the product |

## 17. Links

- Index: [[plan]]
- Siblings: [[physics-and-abi]] | [[parameters-and-presets]] | [[renderers-and-device-mode]] | [[missions-guides-quiz]]
- Contracts: [[WASM Telemetry ABI v1]], [[Schema parameters.json]], [[Engine Bridge Contract]]
- Outputs: [[Verification Matrix]], [[Rocket Simulator File Tree]]
