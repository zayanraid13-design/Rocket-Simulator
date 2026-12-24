#!/usr/bin/env python3
"""Browser regression: quiz language repaint keeps drafts and concept choices (v1.1.1)."""
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RESULTS = []


def record(ok, name, detail=""):
    RESULTS.append(bool(ok))
    print(("PASS" if ok else "FAIL"), name, detail, flush=True)


class QuietHandler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".json": "application/json",
        ".css": "text/css",
        ".svg": "image/svg+xml",
        ".wasm": "application/wasm",
    }

    def log_message(self, fmt, *args):
        return


class GateServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


READY = (
    "() => { const p = document.getElementById('quizPrompt');"
    " const i = document.getElementById('quizAnswerInput');"
    " return !!p && p.textContent.trim().length > 0 && !!i"
    " && document.querySelectorAll('#quizSymbolPalette button').length >= 7; }"
)


def main():
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("BLOCKED playwright not installed", flush=True)
        print("SUMMARY pass=0 fail=0 blocked=1", flush=True)
        return 2
    server = None
    errors = []
    try:
        server = GateServer(("127.0.0.1", 0), partial(QuietHandler, directory=str(ROOT)))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_address[1]}"
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True)
            ctx = browser.new_context(viewport={"width": 1280, "height": 800})
            ctx.set_default_timeout(20000)
            page = ctx.new_page()
            page.on("pageerror", lambda e: errors.append("pageerror:" + str(e)[:140]))
            page.on("console", lambda m: errors.append("console:" + m.text[:140]) if m.type == "error" else None)
            page.goto(base + "/questions.html?level=ks3", wait_until="load", timeout=30000)
            page.wait_for_function(READY, timeout=20000)
            for _ in range(4):
                if page.evaluate("() => document.querySelectorAll('.modal:not([hidden]), .drawer:not([hidden])').length") == 0:
                    break
                page.keyboard.press("Escape")
                page.wait_for_timeout(120)

            def kind():
                return page.evaluate("() => document.documentElement.dataset.rsQuizKind || ''")

            def advance():
                current = kind()
                if current == "numeric":
                    unit = page.evaluate("() => document.documentElement.dataset.rsQuizUnit || '1'")
                    page.fill("#quizAnswerInput", "0" if unit in ("", "1") else "0 " + unit)
                    page.click("#quizSubmitBtn")
                elif current == "concept":
                    page.locator("#quizChoices input[type=radio]").first.check()
                    page.click("#quizSubmitBtn")
                page.wait_for_function(
                    "() => ['correct','wrong'].includes(document.documentElement.dataset.rsQuizState || '')",
                    timeout=5000,
                )
                page.click("#quizNextBtn")
                page.wait_for_function("() => document.documentElement.dataset.rsQuizState === 'new'", timeout=5000)
                page.wait_for_timeout(60)

            numeric_found = False
            for _ in range(30):
                if kind() == "numeric":
                    numeric_found = True
                    break
                advance()
            record(numeric_found, "repaint.numeric-found", kind())
            if numeric_found:
                page.fill("#quizAnswerInput", "123.5")
                page.evaluate("async () => { const m = await import('/static/js/i18n.js'); m.setLang('fr'); }")
                page.wait_for_function("() => document.documentElement.getAttribute('data-lang') === 'fr'", timeout=5000)
                draft = page.eval_on_selector("#quizAnswerInput", "el => el.value")
                record(draft == "123.5", "repaint.numeric-draft-preserved", f"draft={draft!r}")

            concept_found = False
            for _ in range(40):
                if kind() == "concept":
                    concept_found = True
                    break
                advance()
            record(concept_found, "repaint.concept-found", kind())
            if concept_found:
                page.locator("#quizChoices input[type=radio]").first.check()
                chosen = page.evaluate(
                    "() => { const r = document.querySelector('#quizChoices input[name=\"quizChoice\"]:checked');"
                    " return r ? r.value : ''; }"
                )
                page.click("#quizSubmitBtn")
                page.wait_for_function(
                    "() => ['correct','wrong'].includes(document.documentElement.dataset.rsQuizState || '')",
                    timeout=5000,
                )
                page.evaluate("async () => { const m = await import('/static/js/i18n.js'); m.setLang('ar'); }")
                page.wait_for_function("() => document.documentElement.getAttribute('data-lang') === 'ar'", timeout=5000)
                after_choice = page.evaluate(
                    "() => { const r = document.querySelector('#quizChoices input[name=\"quizChoice\"]:checked');"
                    " return r ? r.value : ''; }"
                )
                state_after = page.evaluate("() => document.documentElement.dataset.rsQuizState || ''")
                record(bool(chosen) and after_choice == chosen, "repaint.concept-choice-preserved",
                       f"chosen={chosen} after={after_choice}")
                record(state_after in ("correct", "wrong"), "repaint.state-preserved", state_after)
            record(not errors, "repaint.no-errors", "; ".join(errors[:4]))
            ctx.close()
            browser.close()
    except Exception as exc:  # noqa: BLE001
        record(False, "repaint.gate", f"{type(exc).__name__}: {exc}")
    finally:
        if server is not None:
            server.shutdown()
            server.server_close()
    fails = RESULTS.count(False)
    print(f"SUMMARY pass={RESULTS.count(True)} fail={fails} blocked=0", flush=True)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
