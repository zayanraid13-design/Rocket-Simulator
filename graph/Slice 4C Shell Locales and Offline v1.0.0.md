---
source_file: "plan.md"
type: "status"
community: "Shell and Offline"
tags:
  - graphify/status
  - slice-4c
  - v1-0-0
  - community/Shell_and_Offline
---

# Slice 4C: Shell, Locales and Offline Release v1.0.0

Status: done and gated. All seven verification gates exit 0 with FAIL=0 and BLOCKED=0: `test_loc` 4/4, `test_i18n` 7/7, `test_bans` 24/24, `test_offline` 9/9, `test_browser_gate` 11/11, `test_quiz_gate` 59/59, `test_full_e2e` 6/6. All authored files stay under 300 physical lines (locales exempt). `static/js/mission-grading.js` is unchanged and `booster_landing` terminal guidance tuning is deferred.

## Shipped
- `static/js/locales/en.js`: single flat default export (1188 keys); six English fragments merged and removed.
- `static/js/locales-index.js`: `LOCALE_TABLES` and ordered `LANGUAGES` metadata (`en, es, fr, tr, el, it, de, pt, nl, zh, pl, ru, hi, ur, syl, ar, id, si, ga, cy`; native endonyms; RTL only `ur`, `ar`).
- `static/js/i18n.js`: 20-locale engine, `data-i18n` / `-html` / `-placeholder` / `-title` / `-aria`, `setLang`, `rs:langchange`, English fallback.
- 19 non-English locale tables: complete 1:1 key and `{placeholder}` parity with `en.js`; 212 technical/formula/unit keys allowlisted in `tests/i18n_same_as_english.json`.
- `static/js/theme-init.js`: imports `storage-keys.js` and applies pre-paint `lang`, `dir` and `data-lang`.
- Pages: six existing pages patched with global header/footer links and canonical/OG/Twitter metadata at the production Workers host; new `download.html`, `privacy.html`, `terms.html`, `404.html` (`noindex`, no canonical/OG, root-relative assets).
- `static/js/download.js` (`#downloadZipBtn`, `#checksumValue`, `#checksumCopyBtn`, `#checksumFallback`, `#checksumStatus`), `static/js/privacy.js` (`#storageInventoryBody`, all 17 `rs-*` keys including `rs-quiz-session`), `static/css/legal.css` (33 lines, tokens only).
- `_headers` checksum `Cache-Control: no-store` path block, `_redirects` extensionless 200 rewrites, `robots.txt`, 9-URL `sitemap.xml`, MIT `LICENSE` (Copyright (c) 2026 Zayan Raid), `THIRD_PARTY_NOTICES.md`.
- `build_offline.py`: deterministic 134-file `RocketSim-Offline.zip` (`ZIP_DATE` 2026-12-22, sorted file-only POSIX paths, `0o755` LF-only `Start_RocketSim_Offline.sh`, `0o644` others, `--out-dir`, dual SHA-256 in root and `static/`).
- `offline_server.py` (119 lines, loopback only, `.wasm` MIME, extensionless `.html` fallback, `--no-browser`), `Start_RocketSim_Offline.bat`, `Start_RocketSim_Offline.sh`, optional `web_app.py`, `README.md`, `.gitignore`.
- `presets-data.js` built-ins aligned with calibrated `schema/presets/*.json`; `mc-panel.js` yields before the first 10-run chunk.

## Release checksum
- `RocketSim-Offline.zip` SHA-256: `66a01a4a2c591c86f1161b4ee54607b9670f1bebe3c086dfd0d36ce4083cb8aa` (root and `static/` checksum copies identical).

## Open items
- Native review of the 19 non-English locale tables is pending.
- Pre-existing Slice 1-4B gate tests are exempt from the 300-line cap in `test_loc.py`.
- `booster_pinpoint` remains unpassable with the current engine, as recorded in Slice 4A.

## Connections
- [[Slice 4B Procedural Quiz]] - `follows` [EXTRACTED]
- [[Rocket Simulator Master Index]] - `part_of` [EXTRACTED]
- [[Verification Matrix]] - `verified_by` [EXTRACTED]
- [[Reproducible Offline ZIP Pipeline]] - `implements` [EXTRACTED]
- [[Download Page and Checksum Verification]] - `implements` [EXTRACTED]
- [[i18n Engine and 20 Locale Tables]] - `implements` [EXTRACTED]
- [[Legal Pages, 404 and SEO]] - `implements` [EXTRACTED]

#graphify/status #slice-4c #v1-0-0
