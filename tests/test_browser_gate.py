#!/usr/bin/env python3
"""Browser gate for Rocket Simulator Slice 2 audit + Slice 3.

Serves the project root on an ephemeral loopback port with explicit MIME types
and the locked headers parsed from `_headers`, then runs Playwright checks
against index.html and playground.html. Each assertion is reported on its own
line as PASS, FAIL or BLOCKED. Exit code is 0 only when every assertion passes.
"""

import os
import shutil
import subprocess
import sys
import tempfile
import threading
import urllib.error
import urllib.request
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HEADERS_FILE = ROOT / "_headers"
HEADERS = {}
SERVER_LOG = []
RESULTS = []

CSP_HOOK = """
window.__rsCspViolations = [];
document.addEventListener('securitypolicyviolation', (e) => {
  window.__rsCspViolations.push((e.violatedDirective || '') + ' ' + (e.blockedURI || ''));
});
"""

MC_STATS_JS = """
() => {
  const t = document.querySelector('#mcStatsTable tbody');
  if (!t) return false;
  const rows = t.querySelectorAll('tr');
  if (rows.length < 5) return false;
  const text = t.innerText || '';
  if (/NaN|Infinity/i.test(text)) return false;
  const nums = (text.match(/-?\\d+(?:[.,]\\d+)?(?:[eE][+-]?\\d+)?/g) || [])
    .map((s) => Number(s.replace(',', '.'))).filter(Number.isFinite);
  return nums.length >= 5;
}
"""

HIST_JS = """
() => {
  const c = document.querySelector('#mcHistogramCanvas');
  if (!c) return { ok: false, err: 'missing canvas' };
  const w = c.width, h = c.height;
  if (!(w > 0 && h > 0)) return { ok: false, err: 'zero size', w, h };
  const ctx = c.getContext('2d');
  if (!ctx) return { ok: false, err: 'no 2d context', w, h };
  const d = ctx.getImageData(0, 0, w, h).data;
  let n = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n += 1;
  return { ok: n > 20, w, h, painted: n };
}
"""

FROZEN_IDS = [
    "viewportContainer", "modeBtn1d", "modeBtn2d", "modeBtn3d", "cameraSelect",
    "playPauseBtn", "resetBtn", "stageBtn", "warpDownBtn", "warpUpBtn", "warpValue",
    "presetSelect", "customPresetBtn", "paramDeckContainer", "telemetryChartsContainer",
    "mcOpenBtn", "mcDrawer", "mcRunBtn", "mcStatsTable", "mcHistogramCanvas",
    "tutorialModal", "settingsBtn", "settingsModal", "liveRegion",
]


def record(status, aid, detail):
    detail = " ".join(str(detail).split())
    RESULTS.append((status, aid, detail))
    print(f"{status} {aid} {detail}", flush=True)


def parse_headers():
    if not HEADERS_FILE.exists():
        return {}
    out = {}
    for line in HEADERS_FILE.read_text(encoding="utf-8").splitlines():
        if line.startswith((" ", "\t")) and ":" in line:
            name, value = line.strip().split(":", 1)
            out[name.strip()] = value.strip()
    return out


class GateServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


class GateHandler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".wasm": "application/wasm",
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".json": "application/json",
        ".css": "text/css",
        ".svg": "image/svg+xml",
        ".html": "text/html",
        ".png": "image/png",
    }

    def log_message(self, fmt, *args):
        return

    def send_response(self, code, message=None):
        SERVER_LOG.append((self.path.split("?")[0], code))
        super().send_response(code, message)

    def end_headers(self):
        for name, value in HEADERS.items():
            self.send_header(name, value)
        super().end_headers()


def start_server():
    handler = partial(GateHandler, directory=str(ROOT))
    server = GateServer(("127.0.0.1", 0), handler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, port, thread


def fetch_status(url):
    try:
        with urllib.request.urlopen(url, timeout=10) as resp:
            body = resp.read()
            return resp.status, resp.headers.get("Content-Type", ""), len(body)
    except urllib.error.HTTPError as exc:
        return exc.code, exc.headers.get("Content-Type", "") if exc.headers else "", 0
    except Exception as exc:  # noqa: BLE001
        return 0, str(exc), 0


def check_response_headers(resp):
    got = {k.lower(): v for k, v in resp.headers.items()}
    problems = []
    for name, want in HEADERS.items():
        got_val = got.get(name.lower())
        if got_val is None:
            problems.append(f"missing {name}")
        elif name.lower() == "content-security-policy":
            if got_val.strip() != want.strip():
                problems.append("CSP mismatch")
        elif got_val.strip() != want.strip():
            problems.append(f"{name} mismatch")
    return problems


class ErrorCollector:
    def __init__(self):
        self.console = []
        self.page = []
        self.failed = []
        self.http = []

    def attach(self, page, label):
        page.add_init_script(CSP_HOOK)
        page.on("console", lambda m: self.console.append(f"{label}: {m.text}") if m.type == "error" else None)
        page.on("pageerror", lambda e: self.page.append(f"{label}: {e}"))
        page.on("requestfailed", lambda r: self.failed.append(f"{label}: {r.url} {r.failure}"))
        page.on("response", lambda r: self.http.append(f"{label}: {r.status} {r.url}") if r.status >= 400 else None)

    def all(self):
        return self.console + self.page + self.failed + self.http


def visible_layers(page):
    return page.evaluate("() => document.querySelectorAll('.modal:not([hidden]), .drawer:not([hidden])').length")


def dismiss_layers(page):
    for _ in range(3):
        for _ in range(6):
            if visible_layers(page) == 0:
                page.wait_for_timeout(350)
                if visible_layers(page) == 0:
                    return
            page.keyboard.press("Escape")
            page.wait_for_timeout(160)


def read_time(page):
    raw = page.evaluate("() => document.documentElement.dataset.rsTime || ''")
    try:
        return float(raw)
    except ValueError:
        return None


def click_mode(page, mode):
    page.click(f"#modeBtn{mode}")
    page.wait_for_function("(m) => document.documentElement.dataset.rsMode === m", arg=mode, timeout=12000)


def overflow(page):
    return page.evaluate(
        "() => ({sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,"
        " bsw: document.body.scrollWidth, iw: window.innerWidth})"
    )


def run_python_gate(base):
    from playwright.sync_api import sync_playwright

    errors = ErrorCollector()
    with sync_playwright() as pw:
        try:
            browser = pw.chromium.launch(
                headless=True,
                args=[
                    "--enable-webgl",
                    "--use-gl=angle",
                    "--use-angle=swiftshader",
                    "--enable-unsafe-swiftshader",
                ],
            )
        except Exception as exc:  # noqa: BLE001
            record("BLOCKED", "ENV", f"chromium launch failed: {exc}")
            return 2
        try:
            ctx_index = browser.new_context(viewport={"width": 1440, "height": 900})
            ipage = ctx_index.new_page()
            errors.attach(ipage, "index")
            resp_i = ipage.goto(base + "/index.html", wait_until="load", timeout=25000)
            ipage.wait_for_timeout(500)
            dismiss_layers(ipage)
            h1n = ipage.locator("h1").count()
            chrome = ipage.evaluate(
                "() => ({skip: !!document.querySelector('.skip-link'), header: !!document.querySelector('.topbar'),"
                " footer: !!document.querySelector('.site-footer')})"
            )
            hproblems = check_response_headers(resp_i) if resp_i else ["no response"]
            ok = resp_i is not None and resp_i.status == 200 and h1n == 1 and all(chrome.values()) and not hproblems
            record("PASS" if ok else "FAIL", "A1",
                   f"index status={resp_i.status if resp_i else 0} h1={h1n} chrome={chrome} headers={hproblems or 'ok'}")

            ctx_pg = browser.new_context(viewport={"width": 1440, "height": 900})
            page = ctx_pg.new_page()
            errors.attach(page, "playground")
            resp_p = page.goto(base + "/playground.html", wait_until="load", timeout=30000)
            booted = False
            boot_err = ""
            try:
                page.wait_for_function("() => document.documentElement.dataset.rsReady === 'true'", timeout=30000)
                booted = True
            except Exception as exc:  # noqa: BLE001
                boot_err = str(exc).splitlines()[0]
            page.wait_for_timeout(400)
            dismiss_layers(page)
            if booted:
                try:
                    ids = page.evaluate(
                        "(ids) => ids.filter((id) => !document.getElementById(id))", FROZEN_IDS
                    )
                    info = page.evaluate(
                        "() => ({vp: !!document.querySelector('#viewportContainer.rs-viewport'),"
                        " presets: document.querySelectorAll('#presetSelect option').length,"
                        " params: document.querySelectorAll('#paramDeckContainer input, #paramDeckContainer select').length,"
                        " charts: document.querySelectorAll('#telemetryChartsContainer canvas').length,"
                        " chartLib: typeof Chart})"
                    )
                    hproblems = check_response_headers(resp_p) if resp_p else ["no response"]
                    ok = (not ids and info["vp"] and info["presets"] >= 4 and info["params"] >= 58
                          and info["charts"] >= 5 and info["chartLib"] == "function" and not hproblems)
                    record("PASS" if ok else "FAIL", "A2",
                           f"boot ok missingIds={ids} info={info} headers={hproblems or 'ok'}")
                except Exception as exc:  # noqa: BLE001
                    record("FAIL", "A2", f"DOM check error: {exc}")
            else:
                record("FAIL", "A2", f"boot timeout data-rs-ready missing: {boot_err}")

            targets = [
                ("/static/js/vendor/chart.umd.min.js", "javascript"),
                ("/static/js/vendor/three/three.module.min.js", "javascript"),
                ("/static/wasm/rocket_sim.js", "javascript"),
                ("/static/wasm/rocket_sim_bg.wasm", "application/wasm"),
            ]
            vproblems = []
            for path, ctype in targets:
                code, ctype_got, size = fetch_status(base + path)
                if code != 200 or ctype not in ctype_got.lower() or size <= 0:
                    vproblems.append(f"{path} status={code} type={ctype_got} size={size}")
            chart_global = page.evaluate("() => typeof Chart") if booted else "boot-failed"
            if chart_global != "function":
                vproblems.append(f"Chart global={chart_global}")
            record("PASS" if not vproblems else "FAIL", "A3",
                   "vendor+wasm 200/MIME ok" if not vproblems else "; ".join(vproblems))

            webgl_ok = False
            if booted:
                try:
                    webgl_ok = bool(page.evaluate(
                        "() => { try { const c = document.createElement('canvas'); const gl = c.getContext('webgl2');"
                        " if (!gl) return false; const e = gl.getExtension('WEBGL_lose_context'); if (e) e.loseContext(); return true; }"
                        " catch (e) { return false; } }"
                    ))
                except Exception:  # noqa: BLE001
                    webgl_ok = False

            # A4: SVG tape + live telemetry stepping
            try:
                click_mode(page, "1d")
                page.wait_for_selector(".rs-tape", timeout=8000)
                tape = page.evaluate(
                    "() => { const t = document.querySelector('.rs-tape'); if (!t) return null;"
                    " return {tag: t.tagName.toLowerCase(), role: t.getAttribute('role'),"
                    " labelled: t.getAttribute('aria-labelledby'), title: !!t.querySelector('title'),"
                    " desc: !!t.querySelector('desc'), readouts: document.querySelectorAll('#viewportContainer .rs-readout-value').length}; }"
                )
                t0 = read_time(page) or 0.0
                page.click("#playPauseBtn")
                page.wait_for_timeout(1800)
                t1 = read_time(page)
                body_nan = page.evaluate("() => document.body.innerText.includes('NaN')")
                ok = (tape and tape["tag"] == "svg" and tape["role"] == "img" and tape["labelled"]
                      and tape["title"] and tape["desc"] and tape["readouts"] >= 12
                      and t1 is not None and t1 > t0 + 0.05 and not body_nan)
                record("PASS" if ok else "FAIL", "A4",
                       f"tape={tape} t0={t0} t1={t1} NaN={body_nan}")
            except Exception as exc:  # noqa: BLE001
                record("FAIL", "A4", f"{exc}")

            # A5: 2D canvas
            try:
                click_mode(page, "2d")
                page.wait_for_selector(".rs-canvas-2d", timeout=8000)
                page.wait_for_timeout(350)
                c2 = page.evaluate(
                    "() => { const c = document.querySelector('.rs-canvas-2d');"
                    " if (!c) return null; const vals = Array.from(document.querySelectorAll('.rs-hud-value')).map((e) => e.textContent);"
                    " return {w: c.width, h: c.height, vals, nan: vals.some((v) => /NaN|Infinity/.test(v))}; }"
                )
                ok = bool(c2 and c2["w"] > 0 and c2["h"] > 0 and not c2["nan"])
                record("PASS" if ok else "FAIL", "A5", f"2d={c2}")
            except Exception as exc:  # noqa: BLE001
                record("FAIL", "A5", f"{exc}")

            # A6: 3D WebGL canvas + camera switch
            ok3d = False
            if not booted:
                record("FAIL", "A6", "playground did not boot")
            elif not webgl_ok:
                record("BLOCKED", "A6", "WebGL2 unavailable in headless environment (swiftshader flags)")
            else:
                try:
                    page.click("#modeBtn3d")
                    page.wait_for_function(
                        "() => document.documentElement.dataset.rsMode === '3d' &&"
                        " !!document.querySelector('#viewportContainer canvas')", timeout=15000)
                    page.wait_for_timeout(500)
                    c3 = page.evaluate(
                        "() => { const c = document.querySelector('#viewportContainer canvas.rs-canvas-3d, #viewportContainer canvas');"
                        " return {found: !!c, w: c ? c.width : 0, h: c ? c.height : 0,"
                        " opts: Array.from(document.querySelectorAll('#cameraSelect option')).map((o) => o.value)}; }"
                    )
                    ok3d = bool(c3["found"] and c3["w"] > 0 and c3["h"] > 0
                                and all(x in c3["opts"] for x in ["pad", "orbit", "earth", "vehicle"]))
                    cam_err = ""
                    if ok3d:
                        page.select_option("#cameraSelect", "orbit")
                        page.wait_for_timeout(500)
                        after = page.evaluate(
                            "() => ({mode: document.documentElement.dataset.rsMode,"
                            " canvas: !!document.querySelector('#viewportContainer canvas')})"
                        )
                        if after["mode"] != "3d" or not after["canvas"]:
                            ok3d = False
                            cam_err = f"after camera switch {after}"
                    record("PASS" if ok3d else "FAIL", "A6", f"3d={c3} {cam_err}".strip())
                except Exception as exc:  # noqa: BLE001
                    record("FAIL", "A6", f"{exc}")

            # A7: state preservation across mode switches
            try:
                paused_attr = page.evaluate("() => document.documentElement.dataset.rsPaused")
                if paused_attr == "true":
                    page.click("#playPauseBtn")
                    page.wait_for_timeout(350)
                seq = ["1d", "2d", "3d", "1d"] if webgl_ok else ["1d", "2d", "1d"]
                times = []
                for mode in seq:
                    click_mode(page, mode)
                    page.wait_for_timeout(320)
                    times.append(read_time(page))
                valid = all(t is not None for t in times)
                monotonic = valid and all(times[i + 1] >= times[i] - 0.02 for i in range(len(times) - 1))
                advanced = valid and times[-1] > times[0] + 0.05
                if page.evaluate("() => document.documentElement.dataset.rsPaused") != "true":
                    page.click("#playPauseBtn")
                    page.wait_for_timeout(250)
                paused_now = page.evaluate("() => document.documentElement.dataset.rsPaused")
                detail = f"seq={seq} times={times} pausedAfter={paused_now}"
                if valid and monotonic and advanced and paused_now == "true":
                    if webgl_ok:
                        record("PASS", "A7", detail)
                    else:
                        record("BLOCKED", "A7", "3D env unavailable; 1d/2d portion passed " + detail)
                else:
                    record("FAIL", "A7", detail)
            except Exception as exc:  # noqa: BLE001
                record("FAIL", "A7", f"{exc}")

            # A8: Monte Carlo drawer run
            try:
                err_before = len(errors.all())
                page.click("#mcOpenBtn")
                page.wait_for_selector("#mcDrawer:not([hidden])", timeout=6000)
                if page.locator("#mcRuns").count():
                    page.fill("#mcRuns", "20")
                if page.locator("#mcSeed").count():
                    page.fill("#mcSeed", "0")
                if page.locator('#mcMetric option[value="apoapsis"]').count():
                    page.select_option("#mcMetric", "apoapsis")
                page.click("#mcRunBtn")
                page.wait_for_function(MC_STATS_JS, timeout=90000)
                stats = page.evaluate(
                    "() => { const t = document.querySelector('#mcStatsTable'); if (!t) return null;"
                    " const rows = Array.from(t.querySelectorAll('tbody tr')).map((r) => r.innerText.replace(/\\s+/g, ' ').trim());"
                    " return {rows, text: t.innerText, nan: /NaN|Infinity/i.test(t.innerText)}; }"
                )
                hist = page.evaluate(HIST_JS)
                new_errs = errors.all()[err_before:]
                low = (stats or {}).get("text", "").lower()
                ok = bool(stats and len(stats["rows"]) >= 5 and not stats["nan"]
                          and all(k in low for k in ["p5", "p50", "p95"]) and hist.get("ok")
                          and not new_errs)
                record("PASS" if ok else "FAIL", "A8",
                       f"statsRows={len(stats['rows']) if stats else 0} hist={hist} newErrors={new_errs[:2]}")
            except Exception as exc:  # noqa: BLE001
                record("FAIL", "A8", f"{exc}")

            # A9: Escape closes MC drawer and settings modal
            try:
                page.keyboard.press("Escape")
                page.wait_for_function(
                    "() => { const d = document.querySelector('#mcDrawer'); return !d || d.hidden; }", timeout=4000)
                page.click("#settingsBtn")
                page.wait_for_function(
                    "() => { const s = document.getElementById('settingsModal'); return s && !s.hidden; }", timeout=5000)
                page.keyboard.press("Escape")
                page.wait_for_function(
                    "() => { const s = document.getElementById('settingsModal'); return !s || s.hidden; }", timeout=4000)
                record("PASS", "A9", "Escape closed mcDrawer and settingsModal")
            except Exception as exc:  # noqa: BLE001
                record("FAIL", "A9", f"{exc}")

            # A10: zero console/page/CSP/404 errors
            csp = []
            for pg in (ipage, page):
                try:
                    csp.extend(pg.evaluate("() => window.__rsCspViolations || []"))
                except Exception:  # noqa: BLE001
                    pass
            server_bad = [f"{p} {c}" for p, c in SERVER_LOG if c >= 400]
            all_problems = errors.all() + [f"csp: {v}" for v in csp] + [f"http-log: {v}" for v in server_bad]
            record("PASS" if not all_problems else "FAIL", "A10",
                   "zero console/page/CSP/404 errors" if not all_problems else f"{len(all_problems)} problems: {all_problems[:6]}")

            # A11: horizontal overflow at 1440 and 320 on both pages
            ov = []
            try:
                for label, pg in (("index", ipage), ("playground", page)):
                    for w, h in ((1440, 900), (320, 800)):
                        pg.set_viewport_size({"width": w, "height": h})
                        pg.wait_for_timeout(450)
                        m = overflow(pg)
                        ov.append(f"{label}@{w}={m}")
                        if not (m["sw"] <= m["cw"] and m["bsw"] <= m["iw"] + 1):
                            ov.append("OVERFLOW")
                bad = any(x == "OVERFLOW" for x in ov)
                record("FAIL" if bad else "PASS", "A11", "; ".join(ov))
            except Exception as exc:  # noqa: BLE001
                record("FAIL", "A11", f"{exc}")
        finally:
            browser.close()
    return 0


NODE_FALLBACK_JS = r"""
const { chromium } = require('playwright');
const BASE = process.env.RS_BASE;
const IDS = ['viewportContainer','modeBtn1d','modeBtn2d','modeBtn3d','cameraSelect','playPauseBtn','resetBtn','stageBtn','warpDownBtn','warpUpBtn','warpValue','presetSelect','customPresetBtn','paramDeckContainer','telemetryChartsContainer','mcOpenBtn','mcDrawer','mcRunBtn','mcStatsTable','mcHistogramCanvas','tutorialModal','settingsBtn','settingsModal','liveRegion'];
const results = [];
function rec(status, id, detail) { results.push(status); console.log(status + ' ' + id + ' ' + String(detail).replace(/\s+/g, ' ')); }
async function dismiss(page) {
  for (let r = 0; r < 3; r++) {
    for (let i = 0; i < 6; i++) {
      const n = await page.evaluate(() => document.querySelectorAll('.modal:not([hidden]), .drawer:not([hidden])').length);
      if (n === 0) { await page.waitForTimeout(350); const m = await page.evaluate(() => document.querySelectorAll('.modal:not([hidden]), .drawer:not([hidden])').length); if (m === 0) return; }
      await page.keyboard.press('Escape'); await page.waitForTimeout(160);
    }
  }
}
const clock = (page) => page.evaluate(() => Number(document.documentElement.dataset.rsTime || NaN));
async function mode(page, m) { await page.click('#modeBtn' + m); await page.waitForFunction((x) => document.documentElement.dataset.rsMode === x, m, { timeout: 12000 }); }
(async () => {
  let browser;
  try { browser = await chromium.launch({ headless: true, args: ['--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] }); }
  catch (e) { rec('BLOCKED', 'ENV', 'chromium launch failed: ' + e.message); process.exit(2); }
  const errors = [];
  const attach = (page, tag) => {
    page.addInitScript(() => { window.__rsCsp = []; document.addEventListener('securitypolicyviolation', (e) => window.__rsCsp.push(e.violatedDirective + ' ' + e.blockedURI)); });
    page.on('console', (m) => { if (m.type() === 'error') errors.push(tag + ': ' + m.text()); });
    page.on('pageerror', (e) => errors.push(tag + ': ' + e));
    page.on('requestfailed', (r) => errors.push(tag + ': failed ' + r.url()));
    page.on('response', (r) => { if (r.status() >= 400) errors.push(tag + ': ' + r.status() + ' ' + r.url()); });
  };
  try {
    const ci = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const ip = await ci.newPage(); attach(ip, 'index');
    const ri = await ip.goto(BASE + '/index.html', { waitUntil: 'load', timeout: 25000 });
    await ip.waitForTimeout(500); await dismiss(ip);
    const h1 = await ip.locator('h1').count();
    rec(ri && ri.status() === 200 && h1 === 1 ? 'PASS' : 'FAIL', 'A1', 'index status=' + (ri ? ri.status() : 0) + ' h1=' + h1);
    const cp = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await cp.newPage(); attach(page, 'playground');
    const rp = await page.goto(BASE + '/playground.html', { waitUntil: 'load', timeout: 30000 });
    let booted = true;
    try { await page.waitForFunction(() => document.documentElement.dataset.rsReady === 'true', null, { timeout: 30000 }); } catch (e) { booted = false; }
    await page.waitForTimeout(400); await dismiss(page);
    if (booted) {
      const missing = await page.evaluate((ids) => ids.filter((id) => !document.getElementById(id)), IDS);
      const info = await page.evaluate(() => ({ vp: !!document.querySelector('#viewportContainer.rs-viewport'), presets: document.querySelectorAll('#presetSelect option').length, params: document.querySelectorAll('#paramDeckContainer input, #paramDeckContainer select').length, charts: document.querySelectorAll('#telemetryChartsContainer canvas').length, chart: typeof Chart }));
      const ok = missing.length === 0 && info.vp && info.presets >= 4 && info.params >= 58 && info.charts >= 5 && info.chart === 'function';
      rec(ok ? 'PASS' : 'FAIL', 'A2', 'missing=' + JSON.stringify(missing) + ' info=' + JSON.stringify(info));
    } else rec('FAIL', 'A2', 'boot timeout');
    const targets = ['/static/js/vendor/chart.umd.min.js','/static/js/vendor/three/three.module.min.js','/static/wasm/rocket_sim.js','/static/wasm/rocket_sim_bg.wasm'];
    const vp = [];
    for (const t of targets) {
      const r = await page.request.get(BASE + t);
      const ct = (await r.headerValue('content-type')) || '';
      const wantWasm = t.endsWith('.wasm');
      if (r.status() !== 200 || (wantWasm ? !ct.includes('application/wasm') : !ct.includes('javascript'))) vp.push(t + ' ' + r.status() + ' ' + ct);
    }
    if (booted && (await page.evaluate(() => typeof Chart)) !== 'function') vp.push('Chart missing');
    rec(vp.length === 0 ? 'PASS' : 'FAIL', 'A3', vp.join('; ') || 'vendor+wasm ok');
    let webgl = false;
    try { webgl = await page.evaluate(() => { try { const c = document.createElement('canvas'); const gl = c.getContext('webgl2'); if (!gl) return false; const e = gl.getExtension('WEBGL_lose_context'); if (e) e.loseContext(); return true; } catch (e) { return false; } }); } catch (e) { webgl = false; }
    try {
      await mode(page, '1d'); await page.waitForSelector('.rs-tape', { timeout: 8000 });
      const tape = await page.evaluate(() => { const t = document.querySelector('.rs-tape'); return t ? { svg: t.tagName.toLowerCase() === 'svg', role: t.getAttribute('role'), labelled: !!t.getAttribute('aria-labelledby'), title: !!t.querySelector('title'), desc: !!t.querySelector('desc') } : null; });
      const t0 = (await clock(page)) || 0;
      await page.click('#playPauseBtn'); await page.waitForTimeout(1800);
      const t1 = await clock(page);
      const nan = await page.evaluate(() => document.body.innerText.includes('NaN'));
      const ok = tape && tape.svg && tape.role === 'img' && tape.labelled && tape.title && tape.desc && Number.isFinite(t1) && t1 > t0 + 0.05 && !nan;
      rec(ok ? 'PASS' : 'FAIL', 'A4', 't0=' + t0 + ' t1=' + t1 + ' tape=' + JSON.stringify(tape));
    } catch (e) { rec('FAIL', 'A4', e.message); }
    try {
      await mode(page, '2d'); await page.waitForSelector('.rs-canvas-2d', { timeout: 8000 }); await page.waitForTimeout(350);
      const c2 = await page.evaluate(() => { const c = document.querySelector('.rs-canvas-2d'); return c ? { w: c.width, h: c.height, nan: document.body.innerText.includes('NaN') } : null; });
      rec(c2 && c2.w > 0 && c2.h > 0 && !c2.nan ? 'PASS' : 'FAIL', 'A5', JSON.stringify(c2));
    } catch (e) { rec('FAIL', 'A5', e.message); }
    if (!booted) rec('FAIL', 'A6', 'boot failed');
    else if (!webgl) rec('BLOCKED', 'A6', 'WebGL2 unavailable in headless environment');
    else {
      try {
        await page.click('#modeBtn3d');
        await page.waitForFunction(() => document.documentElement.dataset.rsMode === '3d' && !!document.querySelector('#viewportContainer canvas'), null, { timeout: 15000 });
        await page.waitForTimeout(500);
        const c3 = await page.evaluate(() => { const c = document.querySelector('#viewportContainer canvas'); return { found: !!c, w: c ? c.width : 0, h: c ? c.height : 0, opts: Array.from(document.querySelectorAll('#cameraSelect option')).map((o) => o.value) }; });
        const ok = c3.found && c3.w > 0 && c3.h > 0 && ['pad','orbit','earth','vehicle'].every((x) => c3.opts.includes(x));
        if (ok) { await page.select_option('#cameraSelect', 'orbit'); await page.waitForTimeout(500); }
        rec(ok && await page.evaluate(() => document.documentElement.dataset.rsMode === '3d') ? 'PASS' : 'FAIL', 'A6', JSON.stringify(c3));
      } catch (e) { rec('FAIL', 'A6', e.message); }
    }
    try {
      if ((await page.evaluate(() => document.documentElement.dataset.rsPaused)) === 'true') { await page.click('#playPauseBtn'); await page.waitForTimeout(350); }
      const seq = webgl ? ['1d','2d','3d','1d'] : ['1d','2d','1d']; const times = [];
      for (const m of seq) { await mode(page, m); await page.waitForTimeout(320); times.push(await clock(page)); }
      const valid = times.every((x) => Number.isFinite(x));
      const mono = valid && times.every((x, i) => i === 0 || x >= times[i - 1] - 0.02);
      if ((await page.evaluate(() => document.documentElement.dataset.rsPaused)) !== 'true') { await page.click('#playPauseBtn'); await page.waitForTimeout(250); }
      const paused = await page.evaluate(() => document.documentElement.dataset.rsPaused === 'true');
      const ok = valid && mono && times[times.length - 1] > times[0] + 0.05 && paused;
      rec(ok ? (webgl ? 'PASS' : 'BLOCKED') : 'FAIL', 'A7', 'times=' + JSON.stringify(times));
    } catch (e) { rec('FAIL', 'A7', e.message); }
    try {
      const before = errors.length;
      await page.click('#mcOpenBtn'); await page.waitForSelector('#mcDrawer:not([hidden])', { timeout: 6000 });
      if (await page.locator('#mcRuns').count()) await page.fill('#mcRuns', '20');
      if (await page.locator('#mcSeed').count()) await page.fill('#mcSeed', '0');
      await page.click('#mcRunBtn');
      await page.waitForFunction(() => { const t = document.querySelector('#mcStatsTable tbody'); if (!t) return false; const txt = t.innerText || ''; if (/NaN|Infinity/i.test(txt)) return false; const nums = (txt.match(/-?\d+(?:[.,]\d+)?(?:[eE][+-]?\d+)?/g) || []).map((s) => Number(s.replace(',', '.'))).filter(Number.isFinite); return t.querySelectorAll('tr').length >= 5 && nums.length >= 5; }, null, { timeout: 90000 });
      const stats = await page.evaluate(() => { const t = document.querySelector('#mcStatsTable'); return { rows: t.querySelectorAll('tbody tr').length, text: t.innerText }; });
      const hist = await page.evaluate(() => { const c = document.querySelector('#mcHistogramCanvas'); if (!c || !c.width || !c.height) return { ok: false }; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return { ok: n > 20, painted: n }; });
      const low = stats.text.toLowerCase();
      const ok = stats.rows >= 5 && ['p5','p50','p95'].every((k) => low.includes(k)) && hist.ok && errors.length === before;
      rec(ok ? 'PASS' : 'FAIL', 'A8', 'rows=' + stats.rows + ' hist=' + JSON.stringify(hist));
    } catch (e) { rec('FAIL', 'A8', e.message); }
    try {
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => { const d = document.querySelector('#mcDrawer'); return !d || d.hidden; }, null, { timeout: 4000 });
      await page.click('#settingsBtn');
      await page.waitForFunction(() => { const s = document.getElementById('settingsModal'); return s && !s.hidden; }, null, { timeout: 5000 });
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => { const s = document.getElementById('settingsModal'); return !s || s.hidden; }, null, { timeout: 4000 });
      rec('PASS', 'A9', 'Escape closed mcDrawer and settingsModal');
    } catch (e) { rec('FAIL', 'A9', e.message); }
    const csp = [];
    for (const pg of [ip, page]) { try { csp.push(...(await pg.evaluate(() => window.__rsCsp || []))); } catch (e) {} }
    const all = errors.concat(csp.map((v) => 'csp: ' + v));
    rec(all.length === 0 ? 'PASS' : 'FAIL', 'A10', all.length === 0 ? 'zero errors' : all.slice(0, 4).join('; '));
    try {
      const ov = []; let bad = false;
      for (const [label, pg] of [['index', ip], ['playground', page]]) {
        for (const [w, h] of [[1440, 900], [320, 800]]) {
          await pg.setViewportSize({ width: w, height: h }); await pg.waitForTimeout(450);
          const m = await pg.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, bsw: document.body.scrollWidth, iw: window.innerWidth }));
          ov.push(label + '@' + w + '=' + JSON.stringify(m));
          if (!(m.sw <= m.cw && m.bsw <= m.iw + 1)) bad = true;
        }
      }
      rec(bad ? 'FAIL' : 'PASS', 'A11', ov.join('; '));
    } catch (e) { rec('FAIL', 'A11', e.message); }
  } finally { if (browser) await browser.close(); }
  const bad = results.some((r) => r !== 'PASS');
  console.log('SUMMARY ' + results.filter((r) => r === 'PASS').length + ' pass, ' + results.filter((r) => r === 'FAIL').length + ' fail, ' + results.filter((r) => r === 'BLOCKED').length + ' blocked');
  process.exit(bad ? 1 : 0);
})();
"""


def node_runtime():
    node = shutil.which("node")
    if not node:
        return None
    env = os.environ.copy()
    npm = shutil.which("npm")
    if npm:
        try:
            root = subprocess.run([npm, "root", "-g"], capture_output=True, text=True, timeout=30).stdout.strip()
            if root:
                env["NODE_PATH"] = root + os.pathsep + env.get("NODE_PATH", "")
        except Exception:  # noqa: BLE001
            pass
    try:
        probe = subprocess.run(
            [node, "-e", "require('playwright'); process.exit(0)"],
            env=env, capture_output=True, text=True, timeout=30,
        )
    except Exception:  # noqa: BLE001
        return None
    return (node, env) if probe.returncode == 0 else None


def run_node_fallback(base):
    rt = node_runtime()
    if not rt:
        record("BLOCKED", "ENV", "no Python or Node Playwright runtime available")
        return 2
    node, env = rt
    env = dict(env)
    env["RS_BASE"] = base
    tmp = Path(tempfile.mkdtemp(prefix="rs-gate-"))
    try:
        script = tmp / "gate.cjs"
        script.write_text(NODE_FALLBACK_JS, encoding="utf-8")
        proc = subprocess.run([node, str(script)], env=env, text=True)
        return proc.returncode
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def main():
    global HEADERS
    HEADERS = parse_headers()
    if not HEADERS:
        record("BLOCKED", "ENV", "could not parse _headers")
        return 2
    server = None
    try:
        server, port, thread = start_server()
        base = f"http://127.0.0.1:{port}"
        have_py = True
        try:
            import playwright.sync_api  # noqa: F401
        except Exception:  # noqa: BLE001
            have_py = False
        if have_py:
            rc = run_python_gate(base)
        else:
            rc = run_node_fallback(base)
    finally:
        if server is not None:
            server.shutdown()
            server.server_close()
    if rc == 0:
        counts = {s: sum(1 for r in RESULTS if r[0] == s) for s in ("PASS", "FAIL", "BLOCKED")}
        if counts["FAIL"] or counts["BLOCKED"]:
            rc = 2 if counts["BLOCKED"] and not counts["FAIL"] else 1
        print(f"SUMMARY pass={counts['PASS']} fail={counts['FAIL']} blocked={counts['BLOCKED']}", flush=True)
    return rc


if __name__ == "__main__":
    sys.exit(main())
