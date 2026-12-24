#!/usr/bin/env python3
"""Regression gate for v1.1.1 CSS token contrast and header select layout."""
import re
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RESULTS = []
SCENE_PAIRS = [
    ("--scene-vehicle", "--scene-sky"), ("--scene-plume", "--scene-sky"),
    ("--scene-heat", "--scene-sky"), ("--scene-vehicle", "--scene-earth"),
    ("--scene-earth-line", "--scene-earth"),
]
TOKENS = [
    "--scene-sky", "--scene-earth", "--scene-earth-line", "--scene-vehicle",
    "--scene-plume", "--scene-heat", "--danger", "--surface", "--surface-2",
    "--overlay", "--field", "--accent", "--focus-ring",
]


def record(ok, name, detail):
    RESULTS.append("PASS" if ok else "FAIL")
    print(("PASS" if ok else "FAIL"), name, detail, flush=True)


def parse_rgb(text):
    nums = [float(x) for x in re.findall(r"[\d.]+", text)[:3]]
    if text.strip().startswith("color(") and nums and max(nums) <= 1.0:
        nums = [n * 255.0 for n in nums]
    return tuple(nums)


def luminance(rgb):
    def channel(v):
        c = v / 255.0
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (channel(v) for v in rgb)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a, b):
    hi, lo = sorted((luminance(a), luminance(b)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


class GateServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


class GateHandler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml",
    }

    def log_message(self, fmt, *args):
        return


def token_snapshot(page, theme, mode, hc):
    return page.evaluate(
        """({theme, mode, hc, names}) => {
          const root = document.documentElement;
          root.setAttribute('data-theme', theme);
          if (mode === 'default') root.removeAttribute('data-colorblind');
          else root.setAttribute('data-colorblind', mode);
          root.setAttribute('data-hc', hc);
          let probe = document.getElementById('cssTokenProbe');
          if (!probe) {
            probe = document.createElement('span');
            probe.id = 'cssTokenProbe';
            probe.hidden = true;
            document.body.appendChild(probe);
          }
          const out = {};
          for (const name of names) {
            probe.style.color = 'var(' + name + ')';
            out[name] = getComputedStyle(probe).color;
          }
          probe.style.color = '';
          return out;
        }""",
        {"theme": theme, "mode": mode, "hc": hc, "names": TOKENS},
    )


def check_contrast(page):
    bad = []
    grey_bad = []
    combos = 0
    for theme in ("dark", "light"):
        for mode in ("default", "deuteranopia", "tritanopia", "monochrome"):
            for hc in ("off", "on"):
                combos += 1
                raw = token_snapshot(page, theme, mode, hc)
                rgb = {k: parse_rgb(v) for k, v in raw.items()}
                label = f"{theme}-{mode}-{hc}"
                for fg, bg in SCENE_PAIRS:
                    value = contrast(rgb[fg], rgb[bg])
                    if value < 3.0:
                        bad.append(f"{label}:{fg}/{bg}={value:.2f}")
                if contrast(rgb["--danger"], rgb["--surface"]) < 4.5:
                    bad.append(f"{label}:danger/surface")
                if theme == "dark" and mode in ("deuteranopia", "tritanopia"):
                    for surf in ("--surface-2", "--overlay", "--field"):
                        if contrast(rgb["--danger"], rgb[surf]) < 4.5:
                            bad.append(f"{label}:danger/{surf[2:]}")
                if mode == "monochrome":
                    for key in ("--accent", "--focus-ring"):
                        r, g, b = rgb[key]
                        if not (abs(r - g) < 0.6 and abs(g - b) < 0.6):
                            grey_bad.append(f"{label}:{key}={raw[key]}")
    record(not bad, "css.contrast", f"combos={combos} failures={bad[:8] or 'none'}")
    record(not grey_bad, "css.mono-greys", f"failures={grey_bad[:6] or 'none'}")
    page.evaluate("() => { const p = document.getElementById('cssTokenProbe'); if (p) p.remove(); }")


def check_header(page):
    bad = []
    for width, height in ((320, 568), (375, 812), (420, 800)):
        page.set_viewport_size({"width": width, "height": height})
        data = page.evaluate(
            """() => {
              const box = (id) => {
                const el = document.getElementById(id);
                if (!el) return null;
                const r = el.getBoundingClientRect();
                return {x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom};
              };
              return {
                level: box('globalLevelSelect'), lang: box('langSelect'),
                scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth,
              };
            }"""
        )
        lvl, lang = data["level"], data["lang"]
        if not lvl or not lang:
            bad.append(f"{width}:missing-select")
            continue
        overlap_w = min(lvl["right"], lang["right"]) - max(lvl["x"], lang["x"])
        overlap_h = min(lvl["bottom"], lang["bottom"]) - max(lvl["y"], lang["y"])
        if overlap_w > 1 and overlap_h > 1:
            bad.append(f"{width}:overlap={overlap_w:.0f}x{overlap_h:.0f}")
        if lvl["w"] < 100 or lang["w"] < 100 or lvl["h"] < 39 or lang["h"] < 39:
            bad.append(f"{width}:size")
        if lang["y"] < lvl["bottom"] - 1:
            bad.append(f"{width}:not-stacked")
        if data["scrollW"] > data["innerW"] + 1:
            bad.append(f"{width}:overflow={data['scrollW']}>{data['innerW']}")
        if lvl["right"] > width + 1 or lang["right"] > width + 1:
            bad.append(f"{width}:offscreen")
    record(not bad, "css.header-selects", f"failures={bad[:6] or 'none'}")


def main():
    server = GateServer(("127.0.0.1", 0), partial(GateHandler, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_address[1]}"
    try:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True)
            ctx = browser.new_context(viewport={"width": 1280, "height": 800})
            ctx.route("**/static/js/**", lambda route: route.abort())
            page = ctx.new_page()
            page.goto(base + "/index.html", wait_until="load", timeout=30000)
            try:
                check_contrast(page)
                check_header(page)
            finally:
                browser.close()
    except Exception as exc:  # noqa: BLE001
        record(False, "GATE", f"unexpected error: {exc}")
    finally:
        server.shutdown()
        server.server_close()
    fails = RESULTS.count("FAIL")
    print(f"SUMMARY pass={RESULTS.count('PASS')} fail={fails}", flush=True)
    return 1 if fails or not RESULTS else 0


if __name__ == "__main__":
    sys.exit(main())
