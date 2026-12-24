#!/usr/bin/env python3
"""Regression tests for v1.1.1 renderer fixes: 2D pad axis, mode-switch race, live-region reset."""
import json
import subprocess
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RESULTS = []

NODE_HELPERS = r"""
import { resetAxis, ensurePadDir, rangeAlong, currentRange, prepareDownrange, R_E } from './static/js/render2d-trajectory-helpers.js';
const must = (ok, msg) => { if (!ok) throw new Error(msg); };
const axis = resetAxis();
const zero = new Float64Array(64);
must(ensurePadDir(axis, [zero[12], zero[13], zero[14]]) === null, 'padDir set from zero frame');
const m0 = prepareDownrange(axis, zero, []);
must(axis.padDir === null, 'prepareDownrange set padDir from zero frame');
must(m0.range === 0 && m0.alt === 0, 'zero frame range/alt not zero');
must(axis.maxRange === 60000 && axis.maxAlt === 120000, 'zero frame scale');
const lat = 28.5 * Math.PI / 180, lon = -80.6 * Math.PI / 180;
const rpad = [R_E * Math.cos(lat) * Math.cos(lon), R_E * Math.cos(lat) * Math.sin(lon), R_E * Math.sin(lat)];
const pad = ensurePadDir(axis, rpad);
must(!!pad, 'padDir missing for real frame');
const frozenErr = Math.acos(Math.max(-1, Math.min(1, pad[0]))) * R_E;
must(frozenErr > 8e6, 'padDir fell back near +X: ' + frozenErr);
const frame = new Float64Array(64);
frame[12] = rpad[0]; frame[13] = rpad[1]; frame[14] = rpad[2]; frame[62] = 0;
const m1 = prepareDownrange(axis, frame, [[rpad[0], rpad[1], rpad[2]]]);
must(m1.range === 0 && m1.alt < 1, 't=0 range/alt wrong');
must(rangeAlong(pad, rpad[0], rpad[1], rpad[2]) < 1, 'geometry range at pad not zero');
frame[62] = 123456;
const m2 = prepareDownrange(resetAxis(), frame, []);
must(m2.range === 123456, 'slot 62 ground_range_m ignored');
must(currentRange(frame, m2.pad, rpad) === 123456, 'currentRange slot 62');
must(m2.pad[0] < 0.5, 'padDir reset to +X');
// 4. Mid-flight mount uses the trail start as pad, not the current position.
const ang = 0.05, ca = Math.cos(ang), sa = Math.sin(ang);
const rmid = [ca * rpad[0] - sa * rpad[1], sa * rpad[0] + ca * rpad[1], rpad[2]];
const fm = new Float64Array(64);
fm[12] = rmid[0]; fm[13] = rmid[1]; fm[14] = rmid[2]; fm[62] = ang * R_E;
const am = resetAxis();
const mm = prepareDownrange(am, fm, [rpad, rmid]);
const padAlign = (mm.pad[0] * rpad[0] + mm.pad[1] * rpad[1] + mm.pad[2] * rpad[2]) / R_E;
must(padAlign > 0.9999, 'mid-flight mount padDir not trail start: ' + padAlign);
must(mm.range === ang * R_E, 'mid-flight slot 62 range');
must(am.maxRange >= ang * R_E, 'mid-flight axis range');
console.log('__HELPERS_OK__');
"""

LIVE_JS = r"""async (modPath) => {
  const { mount } = await import(modPath);
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:0;top:0;width:640px;height:380px;';
  document.body.appendChild(host);
  const opts = modPath.includes('render1d') ? { stageCount: 1 } : { trail: { points: [] } };
  const r = mount(host, null, opts);
  if (!host.querySelector('.rs-live')) return { ok: false, why: 'live region missing after mount' };
  const f = new Float64Array(64);
  const setFlight = (seq, t, flags) => {
    f.fill(0); f[0] = seq; f[1] = t; f[2] = flags; f[12] = 6378137; f[13] = 0; f[14] = 0;
  };
  setFlight(1, 1, 0); r.render(f, { paused: false, events: [] });
  setFlight(2, 2, 8); r.render(f, { paused: true, events: [] });
  await new Promise((res) => setTimeout(res, 80));
  const first = host.querySelector('.rs-live').textContent;
  const zero = new Float64Array(64);
  r.render(zero, { paused: true, events: [] });
  setFlight(3, 1, 0); r.render(f, { paused: false, events: [] });
  setFlight(4, 5, 8); r.render(f, { paused: true, events: [] });
  await new Promise((res) => setTimeout(res, 80));
  const second = host.querySelector('.rs-live').textContent;
  r.destroy();
  host.remove();
  return { ok: true, first, second };
}"""


def record(ok, aid, detail):
    RESULTS.append("PASS" if ok else "FAIL")
    print(("PASS" if ok else "FAIL"), aid, detail, flush=True)


class GateServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


class GateHandler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".wasm": "application/wasm", ".js": "text/javascript", ".mjs": "text/javascript",
        ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml",
        ".html": "text/html", ".png": "image/png",
    }

    def log_message(self, fmt, *args):
        return


def start_server():
    server = GateServer(("127.0.0.1", 0), partial(GateHandler, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, server.server_address[1]


def test_helpers():
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", NODE_HELPERS], cwd=str(ROOT),
        capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=90,
    )
    src = (ROOT / "static" / "js" / "render2d-trajectory.js").read_text(encoding="utf-8")
    wired = "prepareDownrange(axis, frame, trail.points)" in src and "axis.padDir = unit(r) || [1, 0, 0]" not in src
    ok = proc.returncode == 0 and "__HELPERS_OK__" in proc.stdout and wired
    record(ok, "R1", f"downrange_helpers rc={proc.returncode} wired={wired} out={(proc.stdout + proc.stderr).strip()[-220:]}")


def attach(page, errs):
    page.on("pageerror", lambda e: errs.append("pageerror:" + str(e)[:140]))
    page.on("console", lambda m: errs.append("console:" + m.text[:140]) if m.type == "error" else None)


def dismiss_layers(page):
    for _ in range(6):
        if page.evaluate("() => document.querySelectorAll('.modal:not([hidden]), .drawer:not([hidden])').length") == 0:
            return
        page.keyboard.press("Escape")
        page.wait_for_timeout(150)


def run_browser(base):
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            headless=True,
            args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
        )
        errors = []
        try:
            ctx = browser.new_context(viewport={"width": 1280, "height": 900})
            ctx.set_default_timeout(15000)
            page = ctx.new_page()
            attach(page, errors)
            page.goto(base + "/playground.html", wait_until="load", timeout=40000)
            page.wait_for_function("() => document.documentElement.dataset.rsReady === 'true'", timeout=35000)
            page.wait_for_timeout(500)
            dismiss_layers(page)
            page.click("#modeBtn1d")
            page.wait_for_selector("#viewportContainer .rs-tape", timeout=10000)
            page.evaluate("() => { document.getElementById('modeBtn3d').click(); document.getElementById('modeBtn2d').click(); }")
            page.wait_for_function(
                "() => document.documentElement.dataset.rsMode === '2d' && !!document.querySelector('#viewportContainer .rs-canvas-2d')",
                timeout=15000,
            )
            page.wait_for_timeout(1500)
            snap1 = page.evaluate(
                "() => ({ mode: document.documentElement.dataset.rsMode, kids: document.getElementById('viewportContainer').children.length,"
                " canvas: !!document.querySelector('#viewportContainer .rs-canvas-2d') })"
            )
            record(snap1["mode"] == "2d" and snap1["kids"] > 0 and snap1["canvas"], "R2", f"race_from_1d={snap1}")
            page.evaluate("() => { document.getElementById('modeBtn3d').click(); document.getElementById('modeBtn2d').click(); }")
            page.wait_for_function(
                "() => document.documentElement.dataset.rsMode === '2d' && !!document.querySelector('#viewportContainer .rs-canvas-2d')",
                timeout=15000,
            )
            page.wait_for_timeout(1500)
            snap2 = page.evaluate(
                "() => ({ mode: document.documentElement.dataset.rsMode, kids: document.getElementById('viewportContainer').children.length,"
                " canvas: !!document.querySelector('#viewportContainer .rs-canvas-2d') })"
            )
            record(snap2["mode"] == "2d" and snap2["kids"] > 0 and snap2["canvas"], "R3", f"race_from_2d={snap2}")
            for aid, mod_path in (("R4", "/static/js/render2d.js"), ("R4b", "/static/js/render1d.js")):
                live = page.evaluate(LIVE_JS, mod_path)
                first, second = str(live.get("first", "")), str(live.get("second", ""))
                ok_live = bool(
                    live.get("ok") and "touchdown" in first.lower() and "touchdown" in second.lower()
                    and second != first and "5" in second
                )
                record(ok_live, aid, json.dumps(live)[:220])
            record(not errors, "R5", f"errs={errors[:3] or 'none'}")
            ctx.close()
        finally:
            browser.close()


def main():
    test_helpers()
    server = None
    try:
        server, port = start_server()
        try:
            run_browser(f"http://127.0.0.1:{port}")
        except ImportError:
            print("BLOCKED ENV playwright not installed", flush=True)
            return 2
    except Exception as exc:  # noqa: BLE001
        record(False, "GATE", f"unexpected error: {exc}")
    finally:
        if server is not None:
            server.shutdown()
            server.server_close()
    fails = RESULTS.count("FAIL")
    print(f"SUMMARY pass={RESULTS.count('PASS')} fail={fails} blocked=0", flush=True)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
