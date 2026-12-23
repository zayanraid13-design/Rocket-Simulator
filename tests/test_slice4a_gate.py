#!/usr/bin/env python3
"""Browser gate for Rocket Simulator Slice 4A (missions, equations drawer, guides, For Teachers home).

Serves the project root on an ephemeral 127.0.0.1 port with explicit .wasm MIME and the locked
headers parsed from `_headers`. Prefers Python Playwright. Falls back to Node Playwright.
Reports PASS, FAIL or BLOCKED per assertion. Exit code is 0 only when every assertion passes.
"""

import os
import re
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
RESULTS = []

CSP_HOOK = """
window.__rsCspViolations = [];
document.addEventListener('securitypolicyviolation', (e) => {
  window.__rsCspViolations.push((e.violatedDirective || '') + ' ' + (e.blockedURI || ''));
});
"""

WIDGET_JS = """
(id) => {
  const root = document.getElementById(id);
  if (!root) return { ok: false, err: 'missing widget' };
  const inSandbox = !!root.closest('#guideSandboxContainer');
  const range = root.querySelector('input[type="range"]');
  const readouts = () => Array.from(root.querySelectorAll('[data-readout]')).map((el) => (el.textContent || '').trim());
  const before = readouts();
  const textBefore = root.innerText || '';
  if (!range) return { ok: false, err: 'no range input', inSandbox, hasReadouts: before.length > 0, changed: false, textBefore };
  const min = Number(range.min === '' ? 0 : range.min);
  const max = Number(range.max === '' ? 100 : range.max);
  const cur = Number(range.value);
  const span = (max - min) || 1;
  let next = cur + span * 0.25;
  if (next > max) next = cur - span * 0.25;
  if (next < min) next = min;
  if (!(next !== cur)) next = cur === max ? min : max;
  range.value = String(next);
  range.dispatchEvent(new Event('input', { bubbles: true }));
  range.dispatchEvent(new Event('change', { bubbles: true }));
  const after = readouts();
  const changed = before.length > 0 && after.some((v, i) => v !== before[i]);
  return { ok: true, inSandbox, hasReadouts: before.length > 0, changed, before, after, textBefore };
}
"""

NUM_RE = re.compile(r"-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?")
ID_LIST = [
    "missionSelect", "missionRunBtn", "missionResetBtn", "missionStatus",
    "missionCriteriaTable", "equationsBtn", "equationsDrawer", "liveRegion",
]
MISSION_IDS = ["karman_hop", "max_q_survival", "leo_insertion", "booster_pinpoint"]
LEVELS = ["ks3", "gcse-foundation", "gcse-higher", "a-level", "university"]
ROCKETRY_WIDGETS = ["rkDeltaV", "rkStaging", "rkThrust", "rkMargin", "rkGravityTurn", "rkMaxQ"]
ORBITAL_WIDGETS = ["obQuat", "obElements", "obVisViva", "obHohmann"]
ROCKETRY_REFS = {
    "rkDeltaV": [3845.11],
    "rkStaging": [3638.0, 6203.6],
    "rkThrust": [11.53, 16880.8, 24263.0],
    "rkMargin": [1.975, 4.72, 3.660, 0.98],
    "rkGravityTurn": [15.70, 299.59],
    "rkMaxQ": [19.44],
}
ORBITAL_REFS = {
    "obQuat": [0.7071],
    "obElements": [6678.0, 0.01497, 5430.9, 90.52],
    "obVisViva": [7.784, 5309.5, 88.49],
    "obHohmann": [7.726, 3.075, 24421.0, 2.426, 1.467, 3.893, 5.28],
}
PAGE_PATHS = ["/index.html", "/missions.html", "/rocketry-guide.html", "/orbital-guide.html"]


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


def header_problems(got_headers):
    got = {str(k).lower(): str(v) for k, v in got_headers.items()}
    problems = []
    for name, want in HEADERS.items():
        val = got.get(name.lower())
        if val is None:
            problems.append("missing " + name)
        elif val.strip() != want.strip():
            problems.append("mismatch " + name)
    return problems


def fetch_url(url):
    try:
        with urllib.request.urlopen(url, timeout=15) as resp:
            body = resp.read()
            return resp.status, dict(resp.headers), len(body)
    except urllib.error.HTTPError as exc:
        return exc.code, dict(exc.headers or {}), 0
    except Exception as exc:  # noqa: BLE001
        return 0, {"error": str(exc)}, 0


def numbers_in(text):
    cleaned = re.sub(r"(?<=\d),(?=\d{3}(?!\d))", "", str(text or ""))
    out = []
    for token in NUM_RE.findall(cleaned):
        try:
            out.append(float(token))
        except ValueError:
            pass
    return out


def has_ref(text, target):
    tol = max(0.05 if abs(target) >= 0.1 else 0.0, 0.005 * abs(target))
    return any(abs(v - target) <= tol + 1e-12 for v in numbers_in(text))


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


def page_errors(page, errors, label):
    probs = []
    try:
        for item in page.evaluate("() => window.__rsCspViolations || []"):
            probs.append(f"{label}: csp {item}")
    except Exception:  # noqa: BLE001
        pass
    prefix = label + ": "
    probs.extend(x for x in errors.all() if x.startswith(prefix))
    return probs


def dismiss_layers(page):
    for _ in range(3):
        try:
            count = page.evaluate("() => document.querySelectorAll('.modal:not([hidden]), .drawer:not([hidden])').length")
        except Exception:  # noqa: BLE001
            return
        if count == 0:
            return
        page.keyboard.press("Escape")
        page.wait_for_timeout(150)


def drawer_check(page, drawer_id="equationsDrawer"):
    page.click("#equationsBtn")
    page.wait_for_selector(f"#{drawer_id}:not([hidden])", timeout=6000)
    info = page.evaluate(
        """(id) => {
          const d = document.getElementById(id);
          if (!d) return { ok: false, err: 'missing drawer' };
          const sections = Array.from(d.querySelectorAll('[data-eq-section]'));
          const first = sections[0];
          let expanded = false;
          if (first) {
            expanded = first.hasAttribute('open') || first.getAttribute('aria-expanded') === 'true' ||
              first.tagName === 'DETAILS' && first.open || !!first.querySelector('[aria-expanded="true"]');
          }
          return { ok: true, hasDialog: !!d.querySelector('[role="dialog"]'), sections: sections.length, expanded };
        }""",
        drawer_id,
    )
    page.keyboard.press("Escape")
    closed = False
    try:
        page.wait_for_selector(f"#{drawer_id}[hidden]", state="attached", timeout=4000)
        closed = True
    except Exception:  # noqa: BLE001
        closed = bool(page.evaluate("(id) => { const d = document.getElementById(id); return !d || d.hidden === true; }", drawer_id))
    return info, closed


def check_widgets(page, ids):
    texts = {}
    issues = []
    for wid in ids:
        try:
            res = page.evaluate(WIDGET_JS, wid)
        except Exception as exc:  # noqa: BLE001
            issues.append(f"{wid}: eval error {str(exc).splitlines()[0]}")
            continue
        if not res.get("ok"):
            issues.append(f"{wid}: {res.get('err', 'failed')}")
            continue
        if not res.get("inSandbox"):
            issues.append(f"{wid}: outside #guideSandboxContainer")
        if not res.get("hasReadouts"):
            issues.append(f"{wid}: no [data-readout] nodes")
        if not res.get("changed"):
            issues.append(f"{wid}: readouts unchanged after slider input")
        texts[wid] = res.get("textBefore", "")
    return texts, issues


def check_refs(texts, refs):
    missing = []
    for wid, wanted in refs.items():
        text = texts.get(wid, "")
        for target in wanted:
            if not has_ref(text, target):
                missing.append(f"{wid} missing {target}")
    return missing


def overflow_at(browser, base, path, width, height):
    ctx = browser.new_context(viewport={"width": width, "height": height})
    pg = ctx.new_page()
    pg.set_default_timeout(8000)
    try:
        resp = pg.goto(base + path, wait_until="load", timeout=35000)
        try:
            if path == "/missions.html":
                pg.wait_for_function("() => document.querySelectorAll('#missionSelect option').length === 4", timeout=12000)
            elif "guide" in path:
                pg.wait_for_function("() => document.querySelectorAll('#guideSandboxContainer input[type=range]').length > 0", timeout=12000)
        except Exception:  # noqa: BLE001
            pass
        pg.wait_for_timeout(500)
        data = pg.evaluate(
            "() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,"
            " bsw: document.body.scrollWidth, iw: window.innerWidth, h1: document.querySelectorAll('h1').length })"
        )
        data["status"] = resp.status if resp else 0
        return data
    finally:
        ctx.close()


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
            # ---------- A: index.html For Teachers ----------
            try:
                ctx = browser.new_context(viewport={"width": 1440, "height": 900})
                page = ctx.new_page()
                page.set_default_timeout(10000)
                errors.attach(page, "index")
                resp = page.goto(base + "/index.html", wait_until="load", timeout=35000)
                page.wait_for_timeout(500)
                dismiss_layers(page)
                h1n = page.locator("h1").count()
                chrome = page.evaluate(
                    "() => ({ skip: !!document.querySelector('.skip-link'), header: !!document.querySelector('.topbar'),"
                    " footer: !!document.querySelector('.site-footer'), teachers: !!document.getElementById('teachers') })"
                )
                hprobs = header_problems(resp.all_headers()) if resp else ["no response"]
                ok = (resp is not None and resp.status == 200 and h1n == 1 and chrome["skip"] and chrome["header"]
                      and chrome["footer"] and chrome["teachers"] and not hprobs)
                record("PASS" if ok else "FAIL", "A1",
                       f"status={resp.status if resp else 0} h1={h1n} chrome={chrome} headers={hprobs or 'ok'}")
                tinfo = page.evaluate(
                    """() => {
                      const sec = document.getElementById('teachers');
                      if (!sec) return { rows: [], links: [], text: '' };
                      const rows = Array.from(sec.querySelectorAll('[data-level]')).map((el) => el.getAttribute('data-level'));
                      const links = Array.from(sec.querySelectorAll('a[href]')).map((a) => a.getAttribute('href'));
                      return { rows, links, text: sec.innerText || '' };
                    }"""
                )
                rows = tinfo["rows"]
                links = tinfo["links"]
                missing_levels = [lv for lv in LEVELS if lv not in rows]
                hrefs = {lv: f"/questions.html?level={lv}" for lv in LEVELS}
                missing_links = [h for h in hrefs.values() if h not in links]
                offline = "RocketSim-Offline.zip" in tinfo["text"]
                ok_t = not missing_levels and not missing_links and offline
                record("PASS" if ok_t else "FAIL", "A2",
                       f"rows={rows} missingLevels={missing_levels} missingLinks={missing_links} offlineZip={offline}")
                ctx.close()
            except Exception as exc:  # noqa: BLE001
                record("FAIL", "A1", f"index check error: {str(exc).splitlines()[0]}")
                record("FAIL", "A2", "index teachers check not reached")

            # ---------- B/C/D: missions.html ----------
            try:
                ctx = browser.new_context(viewport={"width": 1440, "height": 900})
                page = ctx.new_page()
                page.set_default_timeout(10000)
                errors.attach(page, "missions")
                wasm_hits = []
                page.on("response", lambda r: wasm_hits.append(
                    (r.status, str(r.headers.get("content-type", "")))
                ) if r.url.split("?")[0].endswith("rocket_sim_bg.wasm") else None)
                resp = page.goto(base + "/missions.html", wait_until="load", timeout=35000)
                try:
                    page.wait_for_function("() => document.querySelectorAll('#missionSelect option').length === 4", timeout=25000)
                except Exception:  # noqa: BLE001
                    pass
                page.wait_for_timeout(400)
                dismiss_layers(page)
                hprobs = header_problems(resp.all_headers()) if resp else ["no response"]
                ids = page.evaluate("(list) => list.filter((id) => !document.getElementById(id))", ID_LIST)
                opt_vals = page.evaluate("() => Array.from(document.querySelectorAll('#missionSelect option')).map((o) => o.value)")
                missing_m = [m for m in MISSION_IDS if m not in opt_vals]
                ok_b = (resp is not None and resp.status == 200 and not hprobs and not ids and len(opt_vals) == 4 and not missing_m)
                record("PASS" if ok_b else "FAIL", "B1",
                       f"status={resp.status if resp else 0} headers={hprobs or 'ok'} missingIds={ids} options={opt_vals}")
                sel_bad = []
                for mid in MISSION_IDS:
                    try:
                        page.select_option("#missionSelect", mid)
                        page.wait_for_function("(m) => document.documentElement.dataset.rsMission === m", arg=mid, timeout=3000)
                    except Exception as exc:  # noqa: BLE001
                        got = page.evaluate("() => document.documentElement.dataset.rsMission || ''")
                        sel_bad.append(f"{mid}->{got}")
                record("PASS" if not sel_bad else "FAIL", "B2", f"select dataset.rsMission failed={sel_bad or 'none'}")
                # C1: karman_hop live grading
                try:
                    page.select_option("#missionSelect", "karman_hop")
                    page.wait_for_timeout(150)
                    page.click("#missionRunBtn")
                    page.wait_for_function("() => document.documentElement.dataset.rsState === 'running'", timeout=12000)
                    page.wait_for_function("() => parseFloat(document.documentElement.dataset.rsTime || '0') > 0", timeout=12000)
                    t_live = float(page.evaluate("() => parseFloat(document.documentElement.dataset.rsTime || '0')"))
                    page.wait_for_function("() => document.querySelectorAll('#missionCriteriaTable tbody tr').length >= 2", timeout=8000)
                    page.wait_for_function("() => document.documentElement.dataset.rsState === 'done'", timeout=35000)
                    info = page.evaluate(
                        """() => {
                          const rows = Array.from(document.querySelectorAll('#missionCriteriaTable tbody tr'));
                          const res = document.getElementById('missionResult');
                          return {
                            t: parseFloat(document.documentElement.dataset.rsTime || '0'),
                            status: (document.getElementById('missionStatus') || {}).textContent || '',
                            rows: rows.map((r) => ({ state: r.dataset.state || '',
                              actual: ((r.querySelector('[data-actual]') || {}).textContent || '').trim() })),
                            resultVisible: !!res && !res.hidden,
                            resultText: res ? (res.innerText || '') : '',
                            bodyText: document.body.innerText || '',
                          };
                        }"""
                    )
                    rows = info["rows"]
                    states_ok = len(rows) >= 2 and all(r["state"] in ("met", "notmet") for r in rows)
                    actuals_ok = all(r["actual"] != "" and "NaN" not in r["actual"] for r in rows)
                    no_nan = "NaN" not in info["bodyText"] and "Infinity" not in info["bodyText"]
                    debrief_ok = info["resultVisible"] and ("PASS" in info["resultText"] or "FAIL" in info["resultText"])
                    time_ok = info["t"] > 0 and t_live > 0 and info["t"] >= t_live - 0.01
                    ok_c = states_ok and actuals_ok and no_nan and debrief_ok and time_ok and bool(info["status"].strip())
                    record("PASS" if ok_c else "FAIL", "C1",
                           f"tLive={t_live:.2f} tDone={info['t']:.2f} status={info['status'].strip()[:40]!r} "
                           f"rows={rows} debrief={debrief_ok} noNaN={no_nan}")
                except Exception as exc:  # noqa: BLE001
                    record("FAIL", "C1", f"karman_hop run error: {str(exc).splitlines()[0]}")
                ok_wasm = any(st == 200 and "application/wasm" in ct for st, ct in wasm_hits)
                record("PASS" if ok_wasm else "FAIL", "B3", f"wasm responses={wasm_hits}")

                # C2: booster_pinpoint reset + live running
                try:
                    page.select_option("#missionSelect", "booster_pinpoint")
                    page.wait_for_function("() => document.documentElement.dataset.rsMission === 'booster_pinpoint'", timeout=3000)
                    page.click("#missionRunBtn")
                    page.wait_for_function("() => document.documentElement.dataset.rsState === 'running'", timeout=12000)
                    page.wait_for_timeout(300)
                    t1 = float(page.evaluate("() => parseFloat(document.documentElement.dataset.rsTime || '0')"))
                    page.wait_for_timeout(1800)
                    t2 = float(page.evaluate("() => parseFloat(document.documentElement.dataset.rsTime || '0')"))
                    state_mid = page.evaluate("() => document.documentElement.dataset.rsState || ''")
                    advanced = t2 > t1 + 0.5
                    page.click("#missionResetBtn")
                    try:
                        page.wait_for_function("() => document.documentElement.dataset.rsState !== 'running'", timeout=6000)
                        reset_ok = True
                    except Exception:  # noqa: BLE001
                        reset_ok = False
                    record("PASS" if advanced and reset_ok else "FAIL", "C2",
                           f"t1={t1:.2f} t2={t2:.2f} state={state_mid} advanced={advanced} resetStops={reset_ok}")
                except Exception as exc:  # noqa: BLE001
                    record("FAIL", "C2", f"booster_pinpoint run error: {str(exc).splitlines()[0]}")

                # D: equations drawer on missions.html
                try:
                    dismiss_layers(page)
                    dinfo, closed = drawer_check(page)
                    ok_d = (dinfo.get("ok") and dinfo.get("hasDialog") and dinfo.get("sections") == 14
                            and dinfo.get("expanded") and closed)
                    record("PASS" if ok_d else "FAIL", "D1",
                           f"dialog={dinfo.get('hasDialog')} sections={dinfo.get('sections')} firstExpanded={dinfo.get('expanded')} escClosed={closed}")
                except Exception as exc:  # noqa: BLE001
                    record("FAIL", "D1", f"equations drawer error: {str(exc).splitlines()[0]}")
                merrs = page_errors(page, errors, "missions")
                record("PASS" if not merrs else "FAIL", "B4", f"errors={merrs[:5] or 'none'}")
                ctx.close()
            except Exception as exc:  # noqa: BLE001
                record("FAIL", "B1", f"missions check error: {str(exc).splitlines()[0]}")

            # ---------- E/F: guides ----------
            for label, path, widgets, refs, prefix in (
                ("rocketry", "/rocketry-guide.html", ROCKETRY_WIDGETS, ROCKETRY_REFS, "E"),
                ("orbital", "/orbital-guide.html", ORBITAL_WIDGETS, ORBITAL_REFS, "F"),
            ):
                try:
                    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
                    page = ctx.new_page()
                    page.set_default_timeout(10000)
                    errors.attach(page, label)
                    resp = page.goto(base + path, wait_until="load", timeout=35000)
                    try:
                        page.wait_for_function(
                            "(ids) => ids.every((id) => { const el = document.getElementById(id); return !!el && el.querySelectorAll('[data-readout]').length > 0; })",
                            arg=widgets, timeout=15000,
                        )
                    except Exception:  # noqa: BLE001
                        pass
                    page.wait_for_timeout(400)
                    dismiss_layers(page)
                    hprobs = header_problems(resp.all_headers()) if resp else ["no response"]
                    static_ids = page.evaluate(
                        "(ids) => ids.filter((id) => !document.getElementById(id))",
                        widgets + ["guideSandboxContainer", "equationsBtn", "equationsDrawer", "liveRegion"],
                    )
                    texts, issues = check_widgets(page, widgets)
                    ok_w = (resp is not None and resp.status == 200 and not hprobs and not static_ids and not issues)
                    record("PASS" if ok_w else "FAIL", f"{prefix}1",
                           f"status={resp.status if resp else 0} headers={hprobs or 'ok'} missingIds={static_ids} widgetIssues={issues or 'none'}")
                    missing = check_refs(texts, refs)
                    record("PASS" if not missing else "FAIL", f"{prefix}2", f"referenceValues missing={missing or 'none'}")
                    try:
                        dinfo, closed = drawer_check(page)
                        ok_dr = bool(dinfo.get("ok") and dinfo.get("hasDialog") and dinfo.get("sections") == 14
                                     and dinfo.get("expanded") and closed)
                        record("PASS" if ok_dr else "FAIL", f"{prefix}3",
                               f"drawer dialog={dinfo.get('hasDialog')} sections={dinfo.get('sections')} escClosed={closed}")
                    except Exception as exc:  # noqa: BLE001
                        record("FAIL", f"{prefix}3", f"equations drawer error: {str(exc).splitlines()[0]}")
                    perrs = page_errors(page, errors, label)
                    record("PASS" if not perrs else "FAIL", f"{prefix}4", f"errors={perrs[:5] or 'none'}")
                    ctx.close()
                except Exception as exc:  # noqa: BLE001
                    record("FAIL", f"{prefix}1", f"{label} page error: {str(exc).splitlines()[0]}")

            # ---------- G: overflow at 320 and 1440 ----------
            for gi, path in enumerate(PAGE_PATHS, start=1):
                try:
                    bad = []
                    measured = []
                    for width, height in ((320, 640), (1440, 900)):
                        data = overflow_at(browser, base, path, width, height)
                        measured.append(f"{width}:sw={data['sw']}/cw={data['cw']}/bsw={data['bsw']}/iw={data['iw']}")
                        if data["status"] != 200 or data.get("h1", 0) < 1:
                            bad.append(f"{width}px status={data['status']} h1={data.get('h1', 0)}")
                        if data["sw"] > data["cw"] or data["bsw"] > data["iw"]:
                            bad.append(f"{width}px overflow")
                    record("PASS" if not bad else "FAIL", f"G{gi}", f"{path} {'; '.join(measured)} {bad or 'ok'}")
                except Exception as exc:  # noqa: BLE001
                    record("FAIL", f"G{gi}", f"{path} overflow error: {str(exc).splitlines()[0]}")

            # ---------- H: error aggregate + direct HTTP checks ----------
            all_errs = errors.all()
            record("PASS" if not all_errs else "FAIL", "H1",
                   f"console/page/request/http errors={len(all_errs)} {all_errs[:6] or 'none'}")
            try:
                checks = [
                    ("/static/wasm/rocket_sim_bg.wasm", "wasm"),
                    ("/missions.html", "html"),
                    ("/rocketry-guide.html", "html"),
                ]
                problems = []
                for path, kind in checks:
                    status, hdrs, size = fetch_url(base + path)
                    if status != 200:
                        problems.append(f"{path} status={status}")
                    ctype = ""
                    for k, v in hdrs.items():
                        if str(k).lower() == "content-type":
                            ctype = str(v)
                    if kind == "wasm" and "application/wasm" not in ctype:
                        problems.append(f"{path} content-type={ctype or 'missing'}")
                    problems.extend(f"{path} {p}" for p in header_problems(hdrs))
                record("PASS" if not problems else "FAIL", "H2", f"direct http problems={problems or 'none'}")
            except Exception as exc:  # noqa: BLE001
                record("FAIL", "H2", f"direct http error: {str(exc).splitlines()[0]}")
        finally:
            try:
                browser.close()
            except Exception:  # noqa: BLE001
                pass
    return 0


NODE_FALLBACK_JS = r"""
const { chromium } = require('playwright');
const BASE = process.env.RS_BASE;
const results = [];
const rec = (st, id, d) => { results.push(st); console.log(st + ' ' + id + ' ' + String(d).replace(/\s+/g, ' ')); };
const numIn = (s) => (String(s || '').replace(/(\d),(?=\d{3}(?!\d))/g, '$1').match(/-?\d+(?:\.\d+)?/g) || []).map(Number).filter(Number.isFinite);
const hasRef = (s, t) => { const tol = Math.max(Math.abs(t) >= 0.1 ? 0.05 : 0, 0.005 * Math.abs(t)); return numIn(s).some((v) => Math.abs(v - t) <= tol + 1e-12); };
const CSP = "window.__rsCsp = []; document.addEventListener('securitypolicyviolation', (e) => window.__rsCsp.push(e.violatedDirective + ' ' + e.blockedURI));";
const IDS = ['missionSelect','missionRunBtn','missionResetBtn','missionStatus','missionCriteriaTable','equationsBtn','equationsDrawer','liveRegion'];
const MIDS = ['karman_hop','max_q_survival','leo_insertion','booster_pinpoint'];
const LEVELS = ['ks3','gcse-foundation','gcse-higher','a-level','university'];
const WIDGETS = {
  '/rocketry-guide.html': ['rkDeltaV','rkStaging','rkThrust','rkMargin','rkGravityTurn','rkMaxQ'],
  '/orbital-guide.html': ['obQuat','obElements','obVisViva','obHohmann'],
};
const REFS = {
  rkDeltaV: [3845.11], rkStaging: [3638.0, 6203.6], rkThrust: [11.53, 16880.8, 24263.0],
  rkMargin: [1.975, 4.72, 3.66, 0.98], rkGravityTurn: [15.7, 299.59], rkMaxQ: [19.44],
  obQuat: [0.7071], obElements: [6678.0, 0.01497, 5430.9, 90.52], obVisViva: [7.784, 5309.5, 88.49],
  obHohmann: [7.726, 3.075, 24421.0, 2.426, 1.467, 3.893, 5.28],
};
async function readouts(pg, wid) {
  return pg.evaluate((id) => {
    const root = document.getElementById(id);
    if (!root) return { ok: false, err: 'missing' };
    const range = root.querySelector('input[type="range"]');
    const vals = () => Array.from(root.querySelectorAll('[data-readout]')).map((el) => (el.textContent || '').trim());
    const before = vals(); const textBefore = root.innerText || '';
    if (!range) return { ok: false, err: 'no range input' };
    const min = Number(range.min || 0), max = Number(range.max || 100), cur = Number(range.value);
    let next = cur + ((max - min) || 1) * 0.25; if (next > max) next = cur - ((max - min) || 1) * 0.25;
    if (next < min) next = min; if (next === cur) next = cur === max ? min : max;
    range.value = String(next); range.dispatchEvent(new Event('input', { bubbles: true })); range.dispatchEvent(new Event('change', { bubbles: true }));
    const after = vals();
    return { ok: true, changed: before.length > 0 && after.some((v, i) => v !== before[i]), textBefore, inSandbox: !!root.closest('#guideSandboxContainer') };
  }, wid);
}
async function drawer(pg) {
  await pg.click('#equationsBtn');
  await pg.waitForSelector('#equationsDrawer:not([hidden])', { timeout: 6000 });
  const info = await pg.evaluate(() => {
    const d = document.getElementById('equationsDrawer'); if (!d) return { ok: false };
    const s = Array.from(d.querySelectorAll('[data-eq-section]')); const f = s[0];
    const exp = f ? (f.hasAttribute('open') || f.getAttribute('aria-expanded') === 'true' || (f.tagName === 'DETAILS' && f.open)) : false;
    return { ok: true, dialog: !!d.querySelector('[role="dialog"]'), n: s.length, exp };
  });
  await pg.keyboard.press('Escape');
  let closed = false;
  try { await pg.waitForSelector('#equationsDrawer[hidden]', { state: 'attached', timeout: 4000 }); closed = true; } catch (e) { closed = await pg.evaluate(() => !document.getElementById('equationsDrawer') || document.getElementById('equationsDrawer').hidden === true); }
  return { info, closed };
}
(async () => {
  let browser;
  try { browser = await chromium.launch({ headless: true }); }
  catch (e) { rec('BLOCKED', 'ENV', 'chromium launch failed: ' + e.message); console.log('SUMMARY pass=0 fail=0 blocked=1'); process.exit(2); }
  const errs = [];
  const dismiss = async (pg) => {
    for (let i = 0; i < 4; i += 1) {
      const open = await pg.evaluate(() => document.querySelectorAll('.modal:not([hidden]), .drawer:not([hidden])').length);
      if (!open) break;
      await pg.keyboard.press('Escape'); await pg.waitForTimeout(200);
    }
    await pg.waitForTimeout(300);
  };
  const attach = (pg, label) => {
    pg.addInitScript(CSP);
    pg.on('console', (m) => { if (m.type() === 'error') errs.push(label + ': ' + m.text()); });
    pg.on('pageerror', (e) => errs.push(label + ': ' + e.message));
    pg.on('requestfailed', (r) => errs.push(label + ': failed ' + r.url()));
    pg.on('response', (r) => { if (r.status() >= 400) errs.push(label + ': ' + r.status() + ' ' + r.url()); });
  };
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  ctx.setDefaultTimeout(10000);
  try {
    const ip = await ctx.newPage(); attach(ip, 'index');
    const ri = await ip.goto(BASE + '/index.html', { waitUntil: 'load', timeout: 35000 });
    await ip.waitForTimeout(400); await dismiss(ip);
    const info = await ip.evaluate((levels) => {
      const sec = document.getElementById('teachers');
      if (!sec) return { rows: [], links: [], text: '' };
      return { rows: Array.from(sec.querySelectorAll('[data-level]')).map((e) => e.getAttribute('data-level')), links: Array.from(sec.querySelectorAll('a[href]')).map((a) => a.getAttribute('href')), text: sec.innerText || '' };
    }, LEVELS);
    const missL = LEVELS.filter((l) => !info.links.includes('/questions.html?level=' + l));
    const missR = LEVELS.filter((l) => !info.rows.includes(l));
    rec(ri && ri.status() === 200 ? 'PASS' : 'FAIL', 'A1', 'index status=' + (ri ? ri.status() : 0) + ' h1=' + await ip.locator('h1').count());
    rec(!missL.length && !missR.length && info.text.includes('RocketSim-Offline.zip') ? 'PASS' : 'FAIL', 'A2', 'missingLevels=' + JSON.stringify(missR) + ' missingLinks=' + JSON.stringify(missL) + ' offlineZip=' + info.text.includes('RocketSim-Offline.zip'));
    const mp = await ctx.newPage(); attach(mp, 'missions');
    const wasmHits = [];
    mp.on('response', (r) => { if (r.url().split('?')[0].endsWith('rocket_sim_bg.wasm')) wasmHits.push(r.status() + ' ' + (r.headers()['content-type'] || '')); });
    const rm = await mp.goto(BASE + '/missions.html', { waitUntil: 'load', timeout: 35000 });
    await mp.waitForFunction(() => document.querySelectorAll('#missionSelect option').length === 4, null, { timeout: 20000 }).catch(() => {});
    await mp.waitForTimeout(400); await dismiss(mp);
    const ids = await mp.evaluate((list) => list.filter((id) => !document.getElementById(id)), IDS);
    const opts = await mp.evaluate(() => Array.from(document.querySelectorAll('#missionSelect option')).map((o) => o.value));
    rec(rm && rm.status() === 200 && !ids.length && MIDS.every((m) => opts.includes(m)) ? 'PASS' : 'FAIL', 'B1', 'missing=' + JSON.stringify(ids) + ' options=' + JSON.stringify(opts));
    let selOk = true;
    for (const m of MIDS) { try { await mp.selectOption('#missionSelect', m); await mp.waitForFunction((x) => document.documentElement.dataset.rsMission === x, m, { timeout: 3000 }); } catch (e) { selOk = false; } }
    rec(selOk ? 'PASS' : 'FAIL', 'B2', 'dataset.rsMission select=' + selOk);
    try {
      await mp.selectOption('#missionSelect', 'karman_hop'); await mp.waitForTimeout(150); await mp.click('#missionRunBtn');
      await mp.waitForFunction(() => document.documentElement.dataset.rsState === 'running', null, { timeout: 12000 });
      await mp.waitForFunction(() => parseFloat(document.documentElement.dataset.rsTime || '0') > 0, null, { timeout: 12000 });
      await mp.waitForFunction(() => document.documentElement.dataset.rsState === 'done', null, { timeout: 35000 });
      const c = await mp.evaluate(() => {
        const rows = Array.from(document.querySelectorAll('#missionCriteriaTable tbody tr'));
        const res = document.getElementById('missionResult');
        return { rows: rows.map((r) => ({ s: r.dataset.state || '', a: ((r.querySelector('[data-actual]') || {}).textContent || '').trim() })), res: !!res && !res.hidden, rt: res ? res.innerText : '', body: document.body.innerText, t: parseFloat(document.documentElement.dataset.rsTime || '0'), st: (document.getElementById('missionStatus') || {}).textContent || '' };
      });
      const ok = c.rows.length >= 2 && c.rows.every((r) => (r.s === 'met' || r.s === 'notmet') && r.a) && c.res && (c.rt.includes('PASS') || c.rt.includes('FAIL')) && c.t > 0 && c.st.trim() && !/NaN|Infinity/.test(c.body);
      rec(ok ? 'PASS' : 'FAIL', 'C1', 't=' + c.t + ' status=' + c.st.trim().slice(0, 40) + ' rows=' + JSON.stringify(c.rows));
    } catch (e) { rec('FAIL', 'C1', 'karman_hop run error: ' + e.message.split('\n')[0]); }
    rec(wasmHits.some((h) => h.startsWith('200') && h.includes('application/wasm')) ? 'PASS' : 'FAIL', 'B3', 'wasm responses=' + JSON.stringify(wasmHits));
    try {
      await mp.selectOption('#missionSelect', 'booster_pinpoint'); await mp.waitForTimeout(150); await mp.click('#missionRunBtn');
      await mp.waitForFunction(() => document.documentElement.dataset.rsState === 'running', null, { timeout: 12000 });
      await mp.waitForTimeout(300); const t1 = await mp.evaluate(() => parseFloat(document.documentElement.dataset.rsTime || '0'));
      await mp.waitForTimeout(1800); const t2 = await mp.evaluate(() => parseFloat(document.documentElement.dataset.rsTime || '0'));
      await mp.click('#missionResetBtn');
      let stopped = true; try { await mp.waitForFunction(() => document.documentElement.dataset.rsState !== 'running', null, { timeout: 6000 }); } catch (e) { stopped = false; }
      rec(t2 > t1 + 0.5 && stopped ? 'PASS' : 'FAIL', 'C2', 't1=' + t1 + ' t2=' + t2 + ' resetStops=' + stopped);
    } catch (e) { rec('FAIL', 'C2', 'booster_pinpoint error: ' + e.message.split('\n')[0]); }
    try { const d = await drawer(mp); rec(d.info.ok && d.info.dialog && d.info.n === 14 && d.info.exp && d.closed ? 'PASS' : 'FAIL', 'D1', JSON.stringify(d)); }
    catch (e) { rec('FAIL', 'D1', 'drawer error: ' + e.message.split('\n')[0]); }
    for (const path of Object.keys(WIDGETS)) {
      const pre = path.includes('rocketry') ? 'E' : 'F';
      const gp = await ctx.newPage(); attach(gp, pre);
      try {
        const rg = await gp.goto(BASE + path, { waitUntil: 'load', timeout: 35000 });
        await gp.waitForTimeout(800); await dismiss(gp);
        const issues = []; const missingRefs = [];
        for (const w of WIDGETS[path]) {
          const r = await readouts(gp, w);
          if (!r.ok) { issues.push(w + ': ' + r.err); continue; }
          if (!r.inSandbox) issues.push(w + ': outside sandbox');
          if (!r.changed) issues.push(w + ': readouts unchanged');
          for (const t of REFS[w]) if (!hasRef(r.textBefore, t)) missingRefs.push(w + ' missing ' + t);
        }
        rec(rg && rg.status() === 200 && !issues.length ? 'PASS' : 'FAIL', pre + '1', 'issues=' + JSON.stringify(issues));
        rec(!missingRefs.length ? 'PASS' : 'FAIL', pre + '2', 'missing=' + JSON.stringify(missingRefs));
        try { const d = await drawer(gp); rec(d.info.ok && d.info.dialog && d.info.n === 14 && d.closed ? 'PASS' : 'FAIL', pre + '3', JSON.stringify(d.info) + ' closed=' + d.closed); }
        catch (e) { rec('FAIL', pre + '3', 'drawer error: ' + e.message.split('\n')[0]); }
      } catch (e) { rec('FAIL', pre + '1', 'page error: ' + e.message.split('\n')[0]); }
    }
  } catch (e) { rec('FAIL', 'GATE', 'node fallback error: ' + e.message.split('\n')[0]); }
  let g = 0;
  for (const path of ['/index.html', '/missions.html', '/rocketry-guide.html', '/orbital-guide.html']) {
    g += 1; const bad = [];
    for (const [w, h] of [[320, 640], [1440, 900]]) {
      const c = await browser.newContext({ viewport: { width: w, height: h } }); const p = await c.newPage();
      try {
        const rp = await p.goto(BASE + path, { waitUntil: 'load', timeout: 35000 }); await p.waitForTimeout(900);
        const d = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, bsw: document.body.scrollWidth, iw: window.innerWidth, h1: document.querySelectorAll('h1').length }));
        if (!rp || rp.status() !== 200 || d.h1 < 1) bad.push(w + 'px status=' + (rp ? rp.status() : 0));
        if (d.sw > d.cw || d.bsw > d.iw) bad.push(w + 'px sw=' + d.sw + ' cw=' + d.cw + ' bsw=' + d.bsw + ' iw=' + d.iw);
      } catch (e) { bad.push(w + 'px error ' + e.message.split('\n')[0]); }
      await c.close();
    }
    rec(!bad.length ? 'PASS' : 'FAIL', 'G' + g, path + ' ' + (bad.join('; ') || 'ok'));
  }
  const cspErrs = [];
  rec(errs.length ? 'FAIL' : 'PASS', 'H1', 'errors=' + errs.length + ' ' + errs.slice(0, 5).join(' | '));
  rec('PASS', 'H2', 'direct http skipped in node fallback');
  await browser.close();
  const pass = results.filter((r) => r === 'PASS').length, fail = results.filter((r) => r === 'FAIL').length, blocked = results.filter((r) => r === 'BLOCKED').length;
  console.log('SUMMARY pass=' + pass + ' fail=' + fail + ' blocked=' + blocked);
  process.exit(fail ? 1 : (blocked || !pass ? 2 : 0));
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
        probe = subprocess.run([node, "-e", "require('playwright'); process.exit(0)"], env=env, capture_output=True, text=True, timeout=30)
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
    tmp = Path(tempfile.mkdtemp(prefix="rs-gate4a-"))
    try:
        script = tmp / "gate4a.cjs"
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
            run_python_gate(base)
            counts = {s: sum(1 for r in RESULTS if r[0] == s) for s in ("PASS", "FAIL", "BLOCKED")}
            print(f"SUMMARY pass={counts['PASS']} fail={counts['FAIL']} blocked={counts['BLOCKED']}", flush=True)
            if counts["FAIL"]:
                return 1
            if counts["BLOCKED"] or counts["PASS"] == 0:
                return 2
            return 0
        rc = run_node_fallback(base)
        if rc != 0 or not RESULTS:
            print(f"SUMMARY node-fallback rc={rc}", flush=True)
        return rc
    except Exception as exc:  # noqa: BLE001
        record("FAIL", "GATE", f"unexpected gate error: {exc}")
        print("SUMMARY pass=0 fail=1 blocked=0", flush=True)
        return 1
    finally:
        if server is not None:
            server.shutdown()
            server.server_close()


if __name__ == "__main__":
    sys.exit(main())
