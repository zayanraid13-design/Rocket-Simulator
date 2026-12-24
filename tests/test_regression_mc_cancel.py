#!/usr/bin/env python3
"""Regression gate: Monte Carlo Cancel stops blocked workers at once and the next run is fast."""
import re
import sys
import threading
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RESULTS = []


def record(ok, name, detail):
    RESULTS.append("PASS" if ok else "FAIL")
    print(("PASS" if ok else "FAIL"), name, detail, flush=True)


class TestServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map, ".wasm": "application/wasm",
        ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json",
        ".css": "text/css", ".svg": "image/svg+xml", ".html": "text/html", ".png": "image/png",
    }

    def log_message(self, fmt, *args):
        return


def start_server():
    server = TestServer(("127.0.0.1", 0), partial(Handler, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, server.server_address[1]


def static_checks():
    worker = (ROOT / "static" / "js" / "mc-worker.js").read_text(encoding="utf-8")
    code = re.sub(r"/\*[\s\S]*?\*/", "", re.sub(r"//[^\n]*", "", worker))
    bad = re.findall(r"\b(?:window|document)\b", code)
    record(not bad, "S1-worker-dom", f"refs={bad[:5] or 'none'}")
    panel = (ROOT / "static" / "js" / "mc-panel.js").read_text(encoding="utf-8")
    ok = "t('mc.canceled')" in panel and "setStatus('Canceled.')" not in panel
    record(ok, "S2-canceled-i18n", "localized cancel status")
    pool = (ROOT / "static" / "js" / "mc-pool.js").read_text(encoding="utf-8")
    record(".terminate()" in pool and "resetSlots" in pool, "S3-pool-terminate", "cancel resets workers")


def dismiss_layers(page):
    for _ in range(6):
        if page.evaluate("() => document.querySelectorAll('.modal:not([hidden]), .drawer:not([hidden])').length") == 0:
            return
        page.keyboard.press("Escape")
        page.wait_for_timeout(120)


IDLE_JS = "() => { const r = document.getElementById('mcRunBtn'), c = document.getElementById('mcCancelBtn'); return !!r && !r.disabled && !!c && c.disabled; }"
SNAP_JS = """() => {
  const b = document.getElementById('mcProgressBar'), t = document.getElementById('mcProgressText');
  const s = document.getElementById('mcStatus'), tbl = document.getElementById('mcStatsTable');
  const rows = tbl ? tbl.querySelectorAll('tbody tr').length : 0;
  return { v: b ? Number(b.value) : -1, txt: t ? t.textContent : '', status: s ? s.textContent : '',
    table: tbl ? tbl.innerText : '', rows };
}"""


def snap(page):
    return page.evaluate(SNAP_JS)


def finite_table(snapshot):
    table = snapshot["table"]
    return snapshot["rows"] >= 5 and bool(re.search(r"\d", table)) and not re.search(r"NaN|Infinity", table)


def set_inputs(page, runs, seed):
    page.fill("#mcRuns", str(runs))
    page.fill("#mcSeed", str(seed))
    if page.locator('#mcMetric option[value="apoapsis"]').count():
        page.select_option("#mcMetric", "apoapsis")


def cancel_click(page, limit_ms=1500):
    start = time.monotonic()
    page.click("#mcCancelBtn")
    page.wait_for_function(IDLE_JS, timeout=3000)
    elapsed = (time.monotonic() - start) * 1000
    record(elapsed < limit_ms, f"C-cancel-latency-{int(elapsed)}ms", f"limit={limit_ms}ms")
    return elapsed


def short_run(page, seed, limit_ms=4000):
    set_inputs(page, 6, seed)
    start = time.monotonic()
    page.click("#mcRunBtn")
    page.wait_for_function(IDLE_JS, timeout=20000)
    elapsed = (time.monotonic() - start) * 1000
    page.wait_for_timeout(120)
    after = snap(page)
    ok = elapsed < limit_ms and after["v"] == 6 and finite_table(after)
    record(ok, f"R-short-run-{seed}-{int(elapsed)}ms", f"limit={limit_ms}ms v={after['v']} rows={after['rows']}")
    return elapsed


def browser_checks(base):
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            headless=True, args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
        )
        errors = []
        try:
            ctx = browser.new_context(viewport={"width": 1280, "height": 900})
            ctx.set_default_timeout(20000)
            page = ctx.new_page()
            page.on("pageerror", lambda e: errors.append("pageerror:" + str(e)[:120]))
            page.on("console", lambda m: errors.append("console:" + m.text[:120]) if m.type == "error" else None)
            page.on("requestfailed", lambda r: errors.append("reqfail:" + r.url[-70:]))
            page.goto(base + "/playground.html", wait_until="load", timeout=40000)
            page.wait_for_function("() => document.documentElement.dataset.rsReady === 'true'", timeout=35000)
            page.wait_for_timeout(600)
            dismiss_layers(page)
            page.click("#mcOpenBtn")
            page.wait_for_selector("#mcDrawer:not([hidden])", timeout=5000)

            # Cancel mid-run after a first progress chunk; next short run must not wait on stale workers.
            set_inputs(page, 200, 0)
            page.click("#mcRunBtn")
            page.wait_for_function(
                "() => Number(document.getElementById('mcProgressBar').value) > 0", timeout=20000
            )
            cancel_click(page)
            s1 = snap(page)
            page.wait_for_timeout(700)
            s2 = snap(page)
            record(
                s1["v"] == s2["v"] and s1["txt"] == s2["txt"] and "Running" not in s2["status"] and bool(s2["status"]),
                "C-progress-frozen", f"v={s2['v']} status={s2['status']!r}",
            )
            short_run(page, 3)

            # Cancel during a fresh run, then cancel again immediately while the pool re-warms.
            set_inputs(page, 200, 1)
            page.click("#mcRunBtn")
            page.wait_for_timeout(120)
            cancel_click(page)
            set_inputs(page, 120, 2)
            page.click("#mcRunBtn")
            page.wait_for_timeout(60)
            cancel_click(page)
            r1 = snap(page)
            page.wait_for_timeout(600)
            r2 = snap(page)
            record(r1["v"] == r2["v"] and "Running" not in r2["status"], "C-repeat-cancel-stable", f"v={r2['v']}")
            short_run(page, 5)

            page.wait_for_timeout(300)
            record(not errors, "G-errors", f"errs={errors[:4] or 'none'}")
            ctx.close()
        finally:
            browser.close()


def main():
    static_checks()
    server, port = start_server()
    try:
        browser_checks(f"http://127.0.0.1:{port}")
    finally:
        server.shutdown()
        server.server_close()
    fails = RESULTS.count("FAIL")
    print(f"SUMMARY pass={RESULTS.count('PASS')} fail={fails} blocked=0", flush=True)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
