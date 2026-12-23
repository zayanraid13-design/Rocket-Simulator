#!/usr/bin/env python3
"""Slice 5 gate: curriculum levels, shortcuts modal, non-blocking Monte Carlo, cancel, canvas height."""
import json, re, sys, threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HEADERS = {}
RESULTS = []
CSP_HOOK = "window.__rsCspViolations=[];document.addEventListener('securitypolicyviolation',e=>window.__rsCspViolations.push((e.violatedDirective||'')+' '+(e.blockedURI||'')));"
PROBE_JS = """() => new Promise((resolve) => {
  const lat = [], gaps = [], btn = document.createElement('button'); btn.type = 'button'; btn.hidden = true;
  let t0 = 0, last = performance.now(), n = 0;
  btn.addEventListener('click', () => lat.push(performance.now() - t0)); document.body.appendChild(btn);
  const tick = () => {
    const now = performance.now(); gaps.push(now - last); last = now; t0 = performance.now(); btn.click(); n += 1;
    if (n < 6) setTimeout(tick, 25);
    else { btn.remove(); resolve({ maxLat: Math.max(...lat), maxGap: Math.max(...gaps.slice(1)), n }); }
  };
  tick();
})"""
MC_DONE_JS = r"""() => {
  const bar = document.getElementById('mcProgressBar'), rows = document.querySelectorAll('#mcStatsTable tbody tr');
  if (rows.length < 5) return false;
  const text = document.querySelector('#mcStatsTable').innerText || '';
  if (/NaN|Infinity/i.test(text)) return false;
  const nums = (text.match(/-?\d+(?:[.,]\d+)?(?:[eE][+-]?\d+)?/g) || []).map((s) => Number(s.replace(',', '.'))).filter(Number.isFinite);
  const v = bar ? Number(bar.value) : 0, m = bar ? Number(bar.max) : 0;
  return nums.length >= 5 && (!bar || v >= 120 || (m > 0 && v >= m));
}"""
MC_WATCH_JS = """() => {
  window.__mc = { last: null, changes: 0, vals: [] };
  const bar = document.getElementById('mcProgressBar'), txt = document.getElementById('mcProgressText');
  const push = () => { const v = bar ? Number(bar.value) : -1, key = v + '|' + (txt ? txt.textContent : '');
    if (window.__mc.last !== key) { window.__mc.last = key; window.__mc.changes += 1; window.__mc.vals.push(v); } };
  push(); const mo = new MutationObserver(push);
  if (txt) mo.observe(txt, { childList: true, characterData: true, subtree: true });
  if (bar) mo.observe(bar, { attributes: true });
  window.__mc.mo = mo; window.__mc.timer = setInterval(push, 12);
}"""
def record(ok, aid, detail):
    RESULTS.append("PASS" if ok else "FAIL")
    print(("PASS" if ok else "FAIL"), aid, detail, flush=True)


def parse_headers():
    out, hf = {}, ROOT / "_headers"
    if not hf.exists():
        return out
    for line in hf.read_text(encoding="utf-8").splitlines():
        if line.startswith((" ", "\t")) and ":" in line:
            name, value = line.strip().split(":", 1)
            out[name.strip()] = value.strip()
    return out


class GateServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


class GateHandler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".wasm": "application/wasm", ".js": "text/javascript",
                      ".mjs": "text/javascript", ".json": "application/json", ".css": "text/css",
                      ".svg": "image/svg+xml", ".html": "text/html", ".png": "image/png"}

    def log_message(self, fmt, *args):
        return

    def end_headers(self):
        for name, value in HEADERS.items():
            self.send_header(name, value)
        super().end_headers()


def start_server():
    server = GateServer(("127.0.0.1", 0), partial(GateHandler, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, server.server_address[1]


def attach(page, errs):
    page.on("pageerror", lambda e: errs.append("pageerror:" + str(e)[:120]))
    page.on("console", lambda m: errs.append("console:" + m.text[:120]) if m.type == "error" else None)
    page.on("requestfailed", lambda r: errs.append("reqfail:" + r.url[-70:]))


def dismiss_layers(page):
    for _ in range(6):
        if page.evaluate("() => document.querySelectorAll('.modal:not([hidden]), .drawer:not([hidden])').length") == 0:
            return
        page.keyboard.press("Escape")
        page.wait_for_timeout(150)


def has_export(src, name):
    if re.search(r"export\s+(?:async\s+)?(?:function|const|let|var|class)\s+" + name + r"\b", src):
        return True
    return any(re.search(r"\b" + name + r"\b", m.group(1)) for m in re.finditer(r"export\s*\{([^}]*)\}", src, re.S))


def check_static():
    try:
        lic = (ROOT / "LICENSE").read_text(encoding="utf-8")
        terms = (ROOT / "terms.html").read_text(encoding="utf-8")
        own = "Copyright (c) 2026 Zayan Raid"
        ok = own in lic and own in terms and bool(re.search(r"all rights reserved", lic, re.I)) and bool(re.search(r"all rights reserved", terms, re.I))
        record(ok, "S1", f"license={own in lic} terms={own in terms}")
        tpn = (ROOT / "THIRD_PARTY_NOTICES.md").read_text(encoding="utf-8")
        record(all(x in tpn for x in ("Three.js", "Chart.js", "MIT")), "S2", f"notices_len={len(tpn)}")
        worker = (ROOT / "static" / "js" / "mc-worker.js").read_text(encoding="utf-8")
        code = re.sub(r"/\*[\s\S]*?\*/", "", re.sub(r"//[^\n]*", "", worker))
        bad = re.findall(r"\b(?:window|document)\b", code)
        record(not bad, "S3", f"worker_dom_refs={bad[:5] or 'none'}")
        cur = (ROOT / "static" / "js" / "curriculum.js").read_text(encoding="utf-8")
        miss_cur = [n for n in ("LEVELS", "getLevel", "setLevel", "isParamVisible", "getLevelConfig") if not has_export(cur, n)]
        record(not miss_cur, "S4", f"curriculum_exports_missing={miss_cur or 'none'}")
        sc = (ROOT / "static" / "js" / "shortcuts.js").read_text(encoding="utf-8")
        miss_sc = [n for n in ("registerShortcuts", "initGlobalShortcuts") if not has_export(sc, n)]
        record(not miss_sc, "S5", f"shortcuts_exports_missing={miss_sc or 'none'}")
    except OSError as exc:
        record(False, "S0", f"static read error: {exc}")


def run_browser(base):
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
        errors = []
        try:
            for target in ("index", "playground"):
                ctx = browser.new_context(viewport={"width": 1440, "height": 900})
                ctx.add_init_script(CSP_HOOK)
                ctx.set_default_timeout(15000)
                page = ctx.new_page()
                attach(page, errors)
                if target == "index":
                    page.goto(base + "/index.html", wait_until="load", timeout=30000)
                    page.wait_for_function("() => document.querySelectorAll('#globalLevelSelect option').length === 5")
                    fresh = page.evaluate("() => ({ lvl: document.documentElement.getAttribute('data-level'), sel: document.getElementById('globalLevelSelect').value, stored: localStorage.getItem('rs-level') })")
                    record(fresh["lvl"] == "ks3" and fresh["sel"] == "ks3" and fresh["stored"] in (None, "ks3"), "L1", f"fresh={fresh}")
                    dismiss_layers(page)
                    page.click("#settingsBtn")
                    page.wait_for_selector("#settingsModal:not([hidden]) #settingsLevelSelect", timeout=8000)
                    s_lvl = page.eval_on_selector("#settingsLevelSelect", "el => el.value")
                    record(s_lvl == "ks3", "L2", f"settingsLevelSelect={s_lvl}")
                    page.keyboard.press("Escape")
                    page.wait_for_function("() => { const m = document.getElementById('settingsModal'); return !m || m.hidden; }", timeout=5000)
                    page.select_option("#globalLevelSelect", "a-level")
                    page.wait_for_function("() => document.documentElement.getAttribute('data-level') === 'a-level'", timeout=5000)
                    sync1 = page.evaluate("() => ({ lvl: document.documentElement.getAttribute('data-level'), stored: localStorage.getItem('rs-level') })")
                    page.click("#settingsBtn")
                    page.wait_for_selector("#settingsModal:not([hidden]) #settingsLevelSelect", timeout=8000)
                    s_after = page.eval_on_selector("#settingsLevelSelect", "el => el.value")
                    record(sync1["lvl"] == "a-level" and sync1["stored"] == "a-level" and s_after == "a-level", "L3", f"sync={sync1} settings={s_after}")
                    page.select_option("#settingsLevelSelect", "gcse-higher")
                    page.wait_for_function("() => document.documentElement.getAttribute('data-level') === 'gcse-higher'", timeout=5000)
                    sync2 = page.evaluate("() => ({ lvl: document.documentElement.getAttribute('data-level'), stored: localStorage.getItem('rs-level'), sel: document.getElementById('globalLevelSelect').value })")
                    record(sync2 == {"lvl": "gcse-higher", "stored": "gcse-higher", "sel": "gcse-higher"}, "L4", f"reverse_sync={sync2}")
                    ctx.close()
                    continue
                page.goto(base + "/playground.html", wait_until="load", timeout=40000)
                page.wait_for_function("() => document.documentElement.dataset.rsReady === 'true'", timeout=35000)
                page.wait_for_timeout(600)
                dismiss_layers(page)
                vis = "Array.from(document.querySelectorAll('#paramDeckContainer .rs-param')).filter((el) => !el.hidden && el.getClientRects().length > 0)"
                rows_ks3 = page.evaluate("() => " + vis + ".map((el) => Number(el.getAttribute('data-param-row'))).sort((a, b) => a - b)")
                record(rows_ks3 == [1, 3, 19, 45], "C1", f"ks3_visible={rows_ks3}")
                page.keyboard.press("Shift+Slash")
                page.wait_for_selector("#shortcutsModal:not([hidden])", timeout=5000)
                slist = page.eval_on_selector("#shortcutsList", "el => (el.innerText || '').trim()")
                record(len(slist) > 20 and "Alt" in slist, "C2", f"shortcuts_list_len={len(slist)}")
                page.keyboard.press("Escape")
                page.wait_for_function("() => { const m = document.getElementById('shortcutsModal'); return !m || m.hidden; }", timeout=5000)
                page.focus("#rs-param-1")
                page.keyboard.press("Shift+Slash")
                page.wait_for_timeout(250)
                still_hidden = page.evaluate("() => { const m = document.getElementById('shortcutsModal'); return !m || m.hidden; }")
                record(still_hidden, "C3", f"input_guard={still_hidden}")
                page.evaluate("() => { if (document.activeElement) document.activeElement.blur(); }")
                page.select_option("#globalLevelSelect", "university")
                page.wait_for_function("() => " + vis + ".length === 58", timeout=5000)
                rows_uni = page.evaluate("() => " + vis + ".map((el) => Number(el.getAttribute('data-param-row'))).sort((a, b) => a - b)")
                record(len(rows_uni) == 58, "C4", f"university_visible={len(rows_uni)}")
                page.select_option("#globalLevelSelect", "ks3")
                page.wait_for_function("() => " + vis + ".length === 4", timeout=5000)
                page.click("#mcOpenBtn")
                page.wait_for_selector("#mcDrawer:not([hidden])", timeout=5000)
                page.fill("#mcRuns", "120"); page.fill("#mcSeed", "0")
                if page.locator('#mcMetric option[value="apoapsis"]').count():
                    page.select_option("#mcMetric", "apoapsis")
                canvas_h = page.evaluate("() => { const c = document.getElementById('mcCanvas'); return c ? c.getBoundingClientRect().height : -1; }")
                record(canvas_h >= 320, "M0", f"mcCanvas_height={canvas_h}")
                page.evaluate(MC_WATCH_JS)
                page.click("#mcRunBtn")
                probe = page.evaluate(PROBE_JS)
                record(probe["maxLat"] < 100 and probe["maxGap"] < 100, "M1", f"probe={json.dumps(probe)}")
                page.wait_for_function(MC_DONE_JS, timeout=300000)
                prog = page.evaluate("() => { clearInterval(window.__mc.timer); const b = document.getElementById('mcProgressBar'); return { changes: window.__mc.changes, vals: window.__mc.vals, final: b ? Number(b.value) : null }; }")
                distinct = sorted(set(prog["vals"]))
                record(prog["changes"] >= 2 and len(distinct) >= 2, "M2", f"progress_changes={prog['changes']} distinct={distinct[:10]}")
                stats_txt = page.eval_on_selector("#mcStatsTable", "el => el.innerText || ''")
                record(bool(re.search(r"\d", stats_txt)) and not re.search(r"NaN|Infinity", stats_txt), "M3", f"stats_text_len={len(stats_txt)}")
                page.fill("#mcRuns", "500"); page.fill("#mcSeed", "1")
                page.click("#mcRunBtn")
                page.wait_for_function("() => { const b = document.getElementById('mcCancelBtn'), bar = document.getElementById('mcProgressBar'); const v = Number(bar ? bar.value : 0), m = Number(bar ? bar.max : 0); return !!b && !b.disabled && v > 0 && (m > 0 ? v < m : true); }", timeout=60000)
                page.click("#mcCancelBtn")
                page.wait_for_function("() => { const r = document.getElementById('mcRunBtn'), c = document.getElementById('mcCancelBtn'); return !!r && !r.disabled && !!c && c.disabled; }", timeout=5000)
                snap_js = "() => ({ v: document.getElementById('mcProgressBar').value, t: document.getElementById('mcProgressText').textContent, s: document.getElementById('mcStatus') ? document.getElementById('mcStatus').textContent : '' })"
                snap1 = page.evaluate(snap_js)
                page.wait_for_timeout(700)
                snap2 = page.evaluate(snap_js)
                record(snap1["v"] == snap2["v"] and snap1["t"] == snap2["t"] and "Running" not in snap2["s"], "M4", f"after_cancel={snap2}")
                csp = page.evaluate("() => window.__rsCspViolations || []")
                record(not errors and not csp, "G1", f"errs={errors[:4] or 'none'} csp={csp[:4] or 'none'}")
                ctx.close()
        finally:
            browser.close()


def main():
    global HEADERS
    HEADERS = parse_headers()
    check_static()
    if not HEADERS:
        record(False, "ENV", "could not parse _headers")
    else:
        server = None
        try:
            server, port = start_server()
            try:
                run_browser(f"http://127.0.0.1:{port}")
            except ImportError:
                print("BLOCKED ENV playwright not installed", flush=True)
                print("SUMMARY pass=0 fail=0 blocked=1", flush=True)
                return 2
        except Exception as exc:  # noqa: BLE001
            record(False, "GATE", f"unexpected gate error: {exc}")
        finally:
            if server is not None:
                server.shutdown(); server.server_close()
    fails = RESULTS.count("FAIL")
    print(f"SUMMARY pass={RESULTS.count('PASS')} fail={fails} blocked=0", flush=True)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
