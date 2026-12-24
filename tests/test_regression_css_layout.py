#!/usr/bin/env python3
"""Regression gate for v1.1.1 home grid, 3D canvas, modal frame and tap targets."""
import re
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RESULTS = []


def record(ok, name, detail):
    RESULTS.append("PASS" if ok else "FAIL")
    print(("PASS" if ok else "FAIL"), name, detail, flush=True)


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


def check_launch_grid(page):
    page.set_viewport_size({"width": 1280, "height": 800})
    desk = page.evaluate(
        """() => {
          const cards = Array.from(document.querySelectorAll('.launch-grid .launch-card'));
          const grid = document.querySelector('.launch-grid');
          if (!grid || cards.length !== 3) return {count: cards.length};
          const rects = cards.map((c) => { const r = c.getBoundingClientRect();
            return {x: r.x, y: r.y, w: r.width, h: r.height}; });
          return {count: 3, cols: getComputedStyle(grid).gridTemplateColumns, rects};
        }"""
    )
    ok = desk.get("count") == 3
    if ok:
        a, b, c = desk["rects"]
        cols = desk["cols"].split()
        ok = (len(cols) == 2 and abs(a["x"] - b["x"]) > 20 and abs(b["x"] - c["x"]) < 2
              and c["y"] > b["y"] + 10 and a["h"] > b["h"] + 10
              and abs(a["w"] - b["w"]) > 10)
    record(ok, "css.home-grid", f"desktop={desk}")
    page.set_viewport_size({"width": 640, "height": 800})
    narrow = page.evaluate(
        """() => {
          const cards = Array.from(document.querySelectorAll('.launch-grid .launch-card'));
          if (cards.length !== 3) return {count: cards.length};
          const r = cards.map((c) => { const b = c.getBoundingClientRect(); return {x: b.x, y: b.y}; });
          return {sameX: Math.abs(r[0].x - r[1].x) < 2 && Math.abs(r[1].x - r[2].x) < 2,
                  stacked: r[2].y > r[1].y && r[1].y > r[0].y};
        }"""
    )
    record(narrow.get("sameX") and narrow.get("stacked"), "css.home-grid-narrow", str(narrow))


def check_three_d(page):
    bad = []
    for width, height in ((1280, 800), (320, 568)):
        page.set_viewport_size({"width": width, "height": height})
        data = page.evaluate(
            """() => {
              const stage = document.createElement('div');
              stage.className = 'rs-3d';
              stage.id = 'css3dProbe';
              const canvas = document.createElement('canvas');
              canvas.className = 'rs-canvas-3d';
              stage.appendChild(canvas);
              document.body.appendChild(stage);
              const sr = stage.getBoundingClientRect(), cr = canvas.getBoundingClientRect();
              return {stageH: sr.height, canvasH: cr.height, display: getComputedStyle(stage).display};
            }"""
        )
        page.evaluate("() => { const p = document.getElementById('css3dProbe'); if (p) p.remove(); }")
        if abs(data["stageH"] - data["canvasH"]) > 2:
            bad.append(f"{width}:gap={data['stageH'] - data['canvasH']:.0f}")
        if width == 1280 and data["stageH"] <= 380:
            bad.append(f"{width}:stage={data['stageH']:.0f}")
        if data["stageH"] < 360 or data["canvasH"] < 360:
            bad.append(f"{width}:small={data['stageH']:.0f}/{data['canvasH']:.0f}")
    record(not bad, "css.3d-canvas", f"failures={bad[:6] or 'none'}")


def check_modal_and_taps(page):
    page.set_viewport_size({"width": 320, "height": 568})
    modal = page.evaluate(
        """() => {
          const wrap = document.createElement('div');
          wrap.className = 'modal';
          wrap.id = 'cssModalProbe';
          wrap.innerHTML = '<div class="modal-card"><div class="modal-head">H</div>' +
            '<div class="modal-body">B</div><div class="modal-foot">F</div></div>';
          document.body.appendChild(wrap);
          const card = wrap.querySelector('.modal-card');
          const head = wrap.querySelector('.modal-head');
          const body = wrap.querySelector('.modal-body');
          const foot = wrap.querySelector('.modal-foot');
          const cs = getComputedStyle(card);
          const result = {
            modalPad: getComputedStyle(wrap).paddingTop,
            cardMax: cs.maxBlockSize || cs.maxHeight || cs.getPropertyValue('max-block-size'),
            headPad: getComputedStyle(head).paddingTop,
            bodyPad: getComputedStyle(body).paddingTop,
            footPad: getComputedStyle(foot).paddingTop,
          };
          wrap.remove();
          return result;
        }"""
    )
    ok = (modal["modalPad"] == "8px" and modal["headPad"] == "12px"
          and modal["bodyPad"] == "12px" and modal["footPad"] == "12px"
          and abs(float(re.findall(r"[\d.]+", modal["cardMax"])[0]) - 552.0) <= 1.0)
    record(ok, "css.modal-360", str(modal))
    taps = page.evaluate(
        """() => {
          const host = document.createElement('div');
          host.id = 'cssTapProbe';
          host.innerHTML = '<button class="btn btn-sm" type="button">Small</button>' +
            '<div class="rs-seg"><button type="button">1D</button>' +
            '<button type="button">2D</button><button type="button">3D</button></div>';
          document.body.appendChild(host);
          const heights = {
            btnSm: host.querySelector('.btn-sm').getBoundingClientRect().height,
            seg: Math.min(...Array.from(host.querySelectorAll('.rs-seg button'))
              .map((b) => b.getBoundingClientRect().height)),
          };
          const foot = document.querySelector('.footer-links a');
          heights.footer = foot ? foot.getBoundingClientRect().height : -1;
          const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
          host.remove();
          return {heights, overflow};
        }"""
    )
    h = taps["heights"]
    ok = (h["btnSm"] >= 40 and h["seg"] >= 40 and h["footer"] >= 40 and not taps["overflow"])
    record(ok, "css.tap-targets", str(taps))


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
                check_launch_grid(page)
                check_three_d(page)
                check_modal_and_taps(page)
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
