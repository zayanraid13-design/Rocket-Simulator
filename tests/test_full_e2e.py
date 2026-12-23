#!/usr/bin/env python3
"""Playwright end-to-end smoke gate for Rocket Simulator v1.0.0."""
import json
import re
import sys
import threading
import urllib.request
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGES = [
    "/index.html", "/playground.html", "/missions.html", "/rocketry-guide.html",
    "/orbital-guide.html", "/questions.html", "/download.html", "/privacy.html",
    "/terms.html", "/404.html",
]
RESULTS = []


def record(ok, name, detail):
    status = "PASS" if ok else "FAIL"
    RESULTS.append(status)
    print(f"{status} {name} {detail}", flush=True)


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".wasm": "application/wasm", ".js": "text/javascript", ".mjs": "text/javascript",
        ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml",
        ".html": "text/html; charset=utf-8",
    }

    def log_message(self, fmt, *args):
        return

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def send_error(self, code, message=None, explain=None):
        page = ROOT / "404.html"
        if code == 404 and page.is_file() and not getattr(self, "_in_err", False):
            self._in_err = True
            try:
                body = page.read_bytes()
                self.send_response(404)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                if self.command != "HEAD":
                    self.wfile.write(body)
                return
            except OSError:
                pass
            finally:
                self._in_err = False
        super().send_error(code, message, explain)


def start_server():
    handler = partial(Handler, directory=str(ROOT))
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, f"http://127.0.0.1:{server.server_address[1]}"


def make_page(ctx, errs):
    page = ctx.new_page()
    page.on("pageerror", lambda e: errs.append("pageerror:" + str(e)[:140]))
    page.on("console", lambda m: errs.append("console:" + m.text[:140]) if m.type == "error" else None)
    page.on("requestfailed", lambda r: errs.append("reqfail:" + r.url[-90:]))
    return page


def dismiss_layers(page):
    for _ in range(6):
        if page.evaluate("() => document.querySelectorAll('.modal:not([hidden]), .drawer:not([hidden])').length") == 0:
            return
        page.keyboard.press("Escape")
        page.wait_for_timeout(180)


def check_pages(browser, base):
    issues, errors = [], []
    ctx = browser.new_context()
    for path in ["/"] + PAGES:
        errs = []
        page = make_page(ctx, errs)
        try:
            resp = page.goto(base + path, wait_until="load", timeout=20000)
            page.wait_for_timeout(250)
            counts = page.evaluate("({h1: document.querySelectorAll('h1').length, fl: document.querySelectorAll('footer.site-footer .footer-links a').length})")
            status = resp.status if resp else 0
            if status != 200:
                issues.append(f"{path}:status={status}")
            if counts["h1"] != 1:
                issues.append(f"{path}:h1={counts['h1']}")
            if counts["fl"] != 8:
                issues.append(f"{path}:footer={counts['fl']}")
            if errs:
                errors.extend(f"{path}:{e}" for e in errs[:2])
        except Exception as exc:  # noqa: BLE001
            issues.append(f"{path}:{str(exc).splitlines()[0][:100]}")
        finally:
            page.close()
    ctx.close()
    record(not issues and not errors, "e2e.pages", f"issues={issues[:5] or 'none'} errs={errors[:4] or 'none'}")


def check_404(browser, base):
    ctx = browser.new_context()
    errs = []
    css_status = []
    page = make_page(ctx, errs)
    page.on("response", lambda r: css_status.append(r.status) if r.url.endswith(("tokens.css", "layout.css", "legal.css", "components-core.css")) else None)
    try:
        resp = page.goto(base + "/nonexistent/deep/path", wait_until="load", timeout=20000)
        page.wait_for_timeout(150)
        errs[:] = [e for e in errs if not (e.startswith("console:Failed to load resource") and "status of 404" in e)]
        sheets = page.evaluate("document.styleSheets.length")
        h1 = page.evaluate("document.querySelectorAll('h1').length")
        ok = resp is not None and resp.status == 404 and sheets > 0 and h1 >= 1 and not errs and css_status and all(s == 200 for s in css_status)
        record(bool(ok), "e2e.404", f"status={resp.status if resp else 0} sheets={sheets} h1={h1} css={css_status[:4]} errs={errs[:2] or 'none'}")
    except Exception as exc:  # noqa: BLE001
        record(False, "e2e.404", str(exc).splitlines()[0][:160])
    finally:
        ctx.close()


def check_rtl(browser, base):
    bad = []
    for code, want_dir in (("ur", "rtl"), ("ar", "rtl"), ("de", "ltr"), ("en", "ltr")):
        ctx = browser.new_context()
        ctx.add_init_script("try{localStorage.setItem('rs-lang', %s)}catch(e){}" % json.dumps(code))
        page = ctx.new_page()
        try:
            page.goto(base + "/index.html", wait_until="load", timeout=20000)
            page.wait_for_timeout(200)
            got = page.evaluate("({dir: document.documentElement.getAttribute('dir'), lang: document.documentElement.getAttribute('lang'), dl: document.documentElement.getAttribute('data-lang')})")
            if got["dir"] != want_dir or got["lang"] != code or got["dl"] != code:
                bad.append(f"{code}:{got}")
        except Exception as exc:  # noqa: BLE001
            bad.append(f"{code}:{str(exc).splitlines()[0][:80]}")
        finally:
            ctx.close()
    record(not bad, "e2e.rtl", f"problems={bad or 'none'}")


def check_switch(browser, base):
    ctx = browser.new_context()
    errs = []
    page = make_page(ctx, errs)
    try:
        page.goto(base + "/index.html", wait_until="load", timeout=20000)
        page.wait_for_timeout(250)
        dismiss_layers(page)
        page.evaluate("window.__lc = 0; window.addEventListener('rs:langchange', () => { window.__lc += 1; });")
        before = page.locator('[data-i18n="nav.playground"]').first.text_content()
        page.select_option("#langSelect", "fr", timeout=15000)
        page.wait_for_timeout(400)
        fr = page.evaluate("({lang: document.documentElement.getAttribute('lang'), dir: document.documentElement.getAttribute('dir'), events: window.__lc})")
        after = page.locator('[data-i18n="nav.playground"]').first.text_content()
        page.select_option("#langSelect", "ur", timeout=15000)
        page.wait_for_timeout(400)
        ur = page.evaluate("({lang: document.documentElement.getAttribute('lang'), dir: document.documentElement.getAttribute('dir')})")
        ok = fr["lang"] == "fr" and fr["dir"] == "ltr" and fr["events"] >= 1 and after != before and (after or "").strip() != "" and ur["lang"] == "ur" and ur["dir"] == "rtl" and not errs
        record(bool(ok), "e2e.lang-switch", f"fr={fr} before={before!r} after={after!r} ur={ur} errs={errs[:2] or 'none'}")
    except Exception as exc:  # noqa: BLE001
        record(False, "e2e.lang-switch", str(exc).splitlines()[0][:160])
    finally:
        ctx.close()


def check_checksum(browser, base):
    ctx = browser.new_context()
    errs = []
    page = make_page(ctx, errs)
    try:
        page.goto(base + "/download.html", wait_until="load", timeout=20000)
        page.wait_for_function(
            "() => { const el = document.querySelector('#checksumValue'); return !!el && /^[0-9a-fA-F]{64}$/.test((el.textContent || '').trim()); }",
            timeout=15000,
        )
        value = page.locator("#checksumValue").text_content().strip()
        visible = page.is_visible("#checksumValue")
        fallback_hidden = not page.is_visible("#checksumFallback")
        status = (page.locator("#checksumStatus").text_content() or "").strip()
        with urllib.request.urlopen(base + "/RocketSim-Offline.zip", timeout=20) as resp:
            zip_status = resp.status
        ok = re.fullmatch(r"[0-9a-fA-F]{64}", value) is not None and visible and fallback_hidden and bool(status) and zip_status == 200 and not errs
        record(bool(ok), "e2e.checksum", f"hex={len(value)} visible={visible} fallbackHidden={fallback_hidden} status={status[:40]!r} zip={zip_status} errs={errs[:2] or 'none'}")
    except Exception as exc:  # noqa: BLE001
        record(False, "e2e.checksum", str(exc).splitlines()[0][:160])
    finally:
        ctx.close()


def check_overflow(browser, base):
    bad = []
    ctx = browser.new_context()
    page = ctx.new_page()
    try:
        for width in (320, 1440):
            page.set_viewport_size({"width": width, "height": 900})
            for path in PAGES:
                try:
                    page.goto(base + path, wait_until="load", timeout=20000)
                    page.wait_for_timeout(120)
                    m = page.evaluate("({sw: Math.max(document.documentElement.scrollWidth, document.body ? document.body.scrollWidth : 0), cw: document.documentElement.clientWidth})")
                    if m["sw"] > m["cw"]:
                        bad.append(f"{width}:{path}:{m['sw']}>{m['cw']}")
                except Exception as exc:  # noqa: BLE001
                    bad.append(f"{width}:{path}:{str(exc).splitlines()[0][:60]}")
    finally:
        ctx.close()
    record(not bad, "e2e.overflow", f"problems={bad[:8] or 'none'}")


def main():
    try:
        from playwright.sync_api import sync_playwright
    except Exception:  # noqa: BLE001
        print("BLOCKED E2E playwright is not installed", flush=True)
        print("SUMMARY pass=0 fail=0 blocked=1", flush=True)
        return 2
    server, base = start_server()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(
                headless=True,
                args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
            )
            try:
                check_pages(browser, base)
                check_404(browser, base)
                check_rtl(browser, base)
                check_switch(browser, base)
                check_checksum(browser, base)
                check_overflow(browser, base)
            finally:
                browser.close()
    except Exception as exc:  # noqa: BLE001
        record(False, "e2e.run", str(exc).splitlines()[0][:180])
    finally:
        server.shutdown()
        server.server_close()
    fails = RESULTS.count("FAIL")
    print(f"SUMMARY pass={RESULTS.count('PASS')} fail={fails} blocked=0", flush=True)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
