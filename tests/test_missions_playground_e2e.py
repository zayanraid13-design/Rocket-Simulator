#!/usr/bin/env python3
"""Slice 5B E2E gate: progressive playground, fast Monte Carlo, mission controls, quiz sync and visual sweep."""
import re, sys, threading, time
from functools import partial; from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer; from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent; RESULTS = []
NO_TUTORIAL = "try{localStorage.setItem('rs-tutorial-seen','on');}catch(e){}"; BLUR = "() => { if (document.activeElement) document.activeElement.blur(); }"
READY_PG = "() => document.documentElement.dataset.rsReady === 'true'"; LIGHT = "() => document.documentElement.setAttribute('data-theme', 'light')"
READY_MS = "() => { const p = document.getElementById('missionTunePanel'); return !!p && p.querySelectorAll('.ms-tune-row').length === 58; }"
def record(ok, aid, detail):
    tag = "PASS" if ok else "FAIL"; RESULTS.append(tag); print(tag, aid, detail, flush=True)
class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".wasm": "application/wasm", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".html": "text/html; charset=utf-8"}
    def log_message(self, fmt, *args): return
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()
def start_server():
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=str(ROOT)))
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, f"http://127.0.0.1:{server.server_address[1]}"
def open_page(browser, base, path, ready=None, timeout=30000):
    ctx = browser.new_context(viewport={"width": 1280, "height": 900})
    ctx.add_init_script(NO_TUTORIAL)
    page = ctx.new_page(); page.set_default_timeout(8000)
    errs = []
    page.on("pageerror", lambda e: errs.append("pageerror:" + str(e)[:120]))
    page.on("console", lambda m: errs.append("console:" + m.text[:120]) if m.type == "error" else None)
    page.goto(base + path, wait_until="load", timeout=timeout)
    if ready: page.wait_for_function(ready, timeout=timeout)
    return ctx, page, errs
def dismiss(page):
    for _ in range(6):
        if page.evaluate("() => document.querySelectorAll('.modal:not([hidden]), .drawer:not([hidden])').length") == 0: return
        page.keyboard.press("Escape"); page.wait_for_timeout(160)
def test_playground(browser, base):
    ctx, page, errs = open_page(browser, base, "/playground.html", ready=READY_PG)
    try:
        page.wait_for_timeout(300); dismiss(page)
        vis = "Array.from(document.querySelectorAll('#paramDeckContainer .rs-param')).filter((el) => !el.hidden && el.getClientRects().length > 0)"
        total, ks3 = page.evaluate("() => [document.querySelectorAll('#paramDeckContainer .rs-param').length, " + vis + ".length]")
        record(total == 58 and 0 < ks3 <= 6, "P1.ks3-rows", f"total={total} visible={ks3}")
        page.select_option("#globalLevelSelect", "university")
        page.wait_for_function("() => " + vis + ".length === 58", timeout=5000)
        page.select_option("#globalLevelSelect", "ks3")
        page.wait_for_function("() => " + vis + ".length <= 6", timeout=5000)
        page.click("#deckShowAllToggle")
        page.wait_for_function("() => " + vis + ".length === 58", timeout=5000)
        shown = page.evaluate("() => [" + vis + ".length, document.getElementById('deckShowAllToggle').getAttribute('aria-pressed')]")
        page.click("#deckShowAllToggle")
        page.wait_for_function("() => " + vis + ".length <= 6", timeout=5000)
        record(shown == [58, "true"], "P2.live-filter", f"uni=58 showAll={shown}")
        page.click("#pgTabMc")
        mc = page.evaluate("() => [document.getElementById('pgPanelMc').hidden, document.getElementById('pgPanelTelemetry').hidden, document.querySelectorAll('#playgroundWorkspaceTabs .pg-tab').length]")
        page.click("#pgTabEquations")
        eq = page.evaluate("() => [document.getElementById('pgPanelEquations').hidden, document.getElementById('pgPanelMc').hidden]")
        page.click("#pgTabTelemetry")
        tel = page.evaluate("() => [document.getElementById('pgPanelTelemetry').hidden, document.getElementById('pgTelemetrySummary').dataset.telMode, document.querySelectorAll('#pgTelemetryList .spec-row').length]")
        record(mc == [False, True, 3] and eq == [False, True] and tel[0] is False and tel[1] == "plain" and tel[2] >= 4, "P3.workspace-tabs", f"mc={mc} eq={eq} tel={tel}")
        page.select_option("#globalLevelSelect", "a-level")
        page.wait_for_timeout(200)
        full = page.evaluate("() => [document.getElementById('pgTelemetrySummary').dataset.telMode, document.getElementById('pgTelemetryList').innerText]")
        page.select_option("#globalLevelSelect", "ks3")
        page.wait_for_timeout(150)
        record(full[0] == "full" and "ECI" in full[1], "P4.telemetry-level", f"mode={full[0]}")
        page.evaluate(BLUR)
        before = page.evaluate("() => document.documentElement.dataset.rsPaused")
        page.keyboard.press("Space")
        page.wait_for_function("() => document.documentElement.dataset.rsPaused === 'false'", timeout=5000)
        page.wait_for_timeout(400)
        t_after = page.evaluate("() => Number(document.documentElement.dataset.rsTime)")
        page.keyboard.press("Space")
        page.wait_for_function("() => document.documentElement.dataset.rsPaused === 'true'", timeout=5000)
        record(before == "true" and t_after > 0, "P5.space", f"t={t_after}")
        m0 = page.evaluate("() => document.documentElement.dataset.rsMode")
        page.keyboard.press("v")
        page.wait_for_function("(m) => document.documentElement.dataset.rsMode !== m", arg=m0, timeout=5000)
        m1 = page.evaluate("() => document.documentElement.dataset.rsMode")
        record(m1 != m0, "P6.v-cycle", f"{m0}->{m1}")
        page.focus("#rs-param-1")
        page.keyboard.type("v r")
        page.wait_for_timeout(150)
        g = page.evaluate("() => [document.documentElement.dataset.rsMode, document.documentElement.dataset.rsPaused]")
        page.focus("#presetSelect")
        page.keyboard.press("v")
        page.wait_for_timeout(150)
        g2 = page.evaluate("() => [document.documentElement.dataset.rsMode, document.documentElement.dataset.rsPaused]")
        record(g == [m1, "true"] and g2 == [m1, "true"], "P7.input-guard", f"input={g} select={g2}")
        page.click("#mcOpenBtn")
        page.wait_for_selector("#mcDrawer:not([hidden])", timeout=5000)
        page.fill("#mcRuns", "120"); page.fill("#mcSeed", "0")
        if page.locator('#mcMetric option[value="apoapsis"]').count(): page.select_option("#mcMetric", "apoapsis")
        t0 = time.monotonic(); elapsed = 0.0; stats = ""; mc_ok = False
        page.click("#mcRunBtn")
        try:
            page.wait_for_function("() => { const rows = document.querySelectorAll('#mcStatsTable tbody tr'); const bar = document.getElementById('mcProgressBar'); const v = bar ? Number(bar.value) : 0, m = bar ? Number(bar.max) : 0; return rows.length >= 5 && (!bar || v >= 120 || (m > 0 && v >= m)); }", timeout=16000)
            elapsed = time.monotonic() - t0
            stats = page.eval_on_selector("#mcStatsTable", "el => el.innerText || ''")
            mc_ok = elapsed < 15.0 and bool(re.search(r"\d", stats)) and "NaN" not in stats
        except Exception:  # noqa: BLE001
            elapsed = time.monotonic() - t0
        record(mc_ok, "P8.mc-120", f"seconds={elapsed:.2f} stats_ok={bool(stats)}")
        record(not errs, "P9.errors", f"errs={errs[:3] or 'none'}")
    finally:
        ctx.close()
def test_missions(browser, base):
    ctx, page, errs = open_page(browser, base, "/missions.html", ready="() => { const p = document.getElementById('missionTunePanel'); return !!p && p.querySelectorAll('.ms-tune-row').length === 58 && p.dataset.tuneLevel === 'ks3'; }", timeout=15000)
    try:
        page.wait_for_timeout(200); dismiss(page)
        vis = "Array.from(document.querySelectorAll('#missionTunePanel .ms-tune-row')).filter((el) => !el.hidden && el.getClientRects().length > 0)"
        rows58, vis_ks3 = page.evaluate("() => [document.querySelectorAll('#missionTunePanel .ms-tune-row').length, " + vis + ".length]")
        cards = page.evaluate("() => [document.querySelectorAll('#missionCards .ms-card').length, Array.from(document.querySelectorAll('#missionCards .ms-level-badge')).every((e) => e.textContent.trim().length > 0)]")
        live = page.evaluate("() => ['missionThrottleSlider', 'missionPitchSlider', 'missionStageBtn'].every((id) => !!document.getElementById(id))")
        record(rows58 == 58 and 0 < vis_ks3 <= 6 and cards == [4, True] and live, "M1.controls", f"rows={rows58} visible={vis_ks3} cards={cards} live={live}")
        page.select_option("#globalLevelSelect", "university")
        page.wait_for_function("() => " + vis + ".length === 58", timeout=5000)
        page.select_option("#globalLevelSelect", "ks3")
        page.wait_for_function("() => " + vis + ".length <= 6", timeout=5000)
        record(page.evaluate("() => " + vis + ".length") <= 6, "M2.tune-level", "university=58 ks3<=6")
        page.evaluate("() => { const el = document.querySelector('[data-tune-slider=\"45\"]'); el.value = '8.5'; el.dispatchEvent(new Event('input', {bubbles: true})); if (document.activeElement) document.activeElement.blur(); }")
        page.click("#missionRunBtn")
        page.wait_for_function("() => document.documentElement.dataset.rsPaused === 'false' && (document.getElementById('missionTunePanel').dataset.lastApplied || '').includes('45=8.5')", timeout=10000)
        page.wait_for_function("() => Number(document.documentElement.dataset.rsTime) > 0", timeout=5000)
        page.evaluate(BLUR)
        page.keyboard.press("Space")
        page.wait_for_function("() => document.documentElement.dataset.rsPaused === 'true'", timeout=5000)
        calls0 = page.evaluate("() => Number(document.documentElement.dataset.rsStageCalls || 0)")
        page.keyboard.press("s")
        page.wait_for_timeout(120)
        after = page.evaluate("() => [Number(document.documentElement.dataset.rsStageCalls || 0), document.querySelector('[data-tune-slider=\"45\"]').value, document.getElementById('missionTunePanel').dataset.lastApplied || '']")
        record(after[0] == calls0 + 1 and abs(float(after[1]) - 8.5) < 1e-6 and "45=8.5" in after[2], "M3.tune-stage", f"calls={after[0]} val={after[1]}")
        page.click("#missionResetBtn")
        page.wait_for_timeout(150)
        page.select_option("#missionSelect", "booster_pinpoint")
        page.wait_for_function("() => document.documentElement.dataset.rsMission === 'booster_pinpoint'", timeout=5000)
        page.click("#missionRunBtn")
        page.wait_for_function("() => ['running', 'done'].includes(document.documentElement.dataset.rsState)", timeout=15000)
        page.wait_for_timeout(700)
        page.wait_for_function("() => Number(document.documentElement.dataset.rsTime) > 25", timeout=15000)
        snap = page.evaluate("() => [Number(document.documentElement.dataset.rsTime), (document.getElementById('missionStatus') || {}).innerText || '', document.getElementById('missionResult').hidden ? '' : (document.getElementById('msFailed').textContent || '')]")
        bad = re.search(r"not deployed|target orbit|deploy", snap[1] + " " + snap[2], re.I)
        record(snap[0] > 25 and not bad, "M4.booster-run", f"t={snap[0]} status={snap[1][:70]!r} failed={snap[2][:60]!r}")
        page.click("#missionResetBtn")
        page.wait_for_timeout(120)
        record(not errs, "M5.errors", f"errs={errs[:3] or 'none'}")
    finally:
        ctx.close()
def test_quiz(browser, base):
    ctx, page, errs = open_page(browser, base, "/questions.html", ready="() => { const p = document.getElementById('quizPrompt'); return !!p && p.textContent.trim().length > 0; }", timeout=15000)
    try:
        page.wait_for_timeout(200); dismiss(page)
        init = page.evaluate("() => [document.getElementById('quizLevelFilter').value, document.getElementById('globalLevelSelect').value, document.documentElement.dataset.level, document.getElementById('quizNextBtn').disabled, document.getElementById('quizSubmitBtn').disabled]")
        record(init == ["ks3", "ks3", "ks3", True, False], "Q1.default", f"init={init}")
        page.select_option("#quizLevelFilter", "gcse-higher")
        page.wait_for_function("() => document.documentElement.dataset.level === 'gcse-higher' && document.getElementById('globalLevelSelect').value === 'gcse-higher'", timeout=5000)
        q1 = page.evaluate("() => [document.getElementById('quizLevelFilter').value, document.documentElement.dataset.rsQuizLevel]")
        page.select_option("#globalLevelSelect", "a-level")
        page.wait_for_function("() => document.getElementById('quizLevelFilter').value === 'a-level' && document.documentElement.dataset.rsQuizLevel === 'a-level'", timeout=5000)
        q2 = page.evaluate("() => [document.getElementById('quizLevelFilter').value, document.getElementById('globalLevelSelect').value, document.documentElement.dataset.rsQuizLevel]")
        record(q1 == ["gcse-higher", "gcse-higher"] and q2 == ["a-level", "a-level", "a-level"], "Q2.sync", f"q1={q1} q2={q2}")
        page.evaluate(BLUR)
        h0 = page.evaluate("() => document.getElementById('quizHint').hidden")
        page.keyboard.press("Shift+H"); page.wait_for_timeout(130)
        h1 = page.evaluate("() => [document.getElementById('quizHint').hidden, document.getElementById('quizHint').textContent.trim().length > 0]")
        page.keyboard.press("Shift+H"); page.wait_for_timeout(110)
        page.keyboard.press("h"); page.wait_for_timeout(110)
        h_end = page.evaluate("() => document.getElementById('quizHint').hidden")
        record(h0 and h1 == [False, True] and h_end, "Q3.hint-shortcut", f"hidden={h0}/{h1[0]}/{h_end}")
        kind = page.evaluate("() => document.documentElement.dataset.rsQuizKind")
        prompt0 = page.evaluate("() => document.getElementById('quizPrompt').textContent.trim()")
        if kind == "concept":
            choice = page.locator("#quizChoices input[type=radio]").first
            choice.check()
            choice.focus()
            page.keyboard.press("Enter")
            page.wait_for_function("() => ['correct', 'wrong'].includes(document.documentElement.dataset.rsQuizState)", timeout=5000)
        else:
            fmt = page.eval_on_selector("#quizFormat", "el => el.textContent || ''")
            m = re.search(r"in ([^.]*?)\.", fmt)
            unit = "" if ("plain number" in fmt or "ratio" in fmt or not m) else m.group(1)
            for ans in [f"12345.6789 {unit}".strip(), "7" + (" " + unit if unit else ""), "1"]:
                page.fill("#quizAnswerInput", ans); page.focus("#quizAnswerInput"); page.keyboard.press("Enter"); page.wait_for_timeout(180)
                if page.evaluate("() => document.documentElement.dataset.rsQuizState") in ("correct", "wrong"): break
        st1 = page.evaluate("() => [document.documentElement.dataset.rsQuizState, document.getElementById('quizDerivation').hidden]")
        page.evaluate(BLUR)
        page.keyboard.press("Shift+D"); page.wait_for_timeout(130)
        d1 = page.evaluate("() => document.getElementById('quizDerivation').hidden")
        page.keyboard.press("Shift+D"); page.wait_for_timeout(130)
        page.keyboard.press("d"); page.wait_for_timeout(110)
        d_end = page.evaluate("() => document.getElementById('quizDerivation').hidden")
        record(st1[0] in ("correct", "wrong") and st1[1] is False and d1 and d_end is False, "Q4.answer-derivation", f"answered={st1[0]} deriv={st1[1]}/{d1}/{d_end}")
        page.evaluate(BLUR)
        page.keyboard.press("n")
        page.wait_for_function("(p) => document.getElementById('quizPrompt').textContent.trim() !== p", arg=prompt0, timeout=5000)
        nxt = page.evaluate("() => [document.documentElement.dataset.rsQuizState, document.getElementById('quizNextBtn').disabled]")
        record(nxt == ["new", True], "Q5.next", f"next={nxt}")
        record(not errs, "Q6.errors", f"errs={errs[:3] or 'none'}")
    finally:
        ctx.close()
MEASURE_JS = """() => {
  const vw = window.innerWidth, clipped = [];
  const sels = '.topbar .brand, .topbar .topbar-tools > *, #globalLevelSelect, #settingsBtn, .modal:not([hidden]) .modal-card,'
    + ' .modal:not([hidden]) .modal-head > *, .modal:not([hidden]) .modal-head button, .modal:not([hidden]) .modal-foot .btn,'
    + ' .drawer:not([hidden]) .drawer-panel, #playgroundWorkspaceTabs .pg-tab, #missionCards .ms-card, #missionTunePanel, #missionLiveControls';
  for (const el of document.querySelectorAll(sels)) {
    if (el.closest('[hidden]')) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    if (r.left < -1.5 || r.right > vw + 1.5) clipped.push(((el.id || el.className || el.tagName) + '').slice(0, 36) + ':' + Math.round(r.left) + '-' + Math.round(r.right));
  }
  const se = document.scrollingElement || document.documentElement;
  return {sw: Math.max(se.scrollWidth, document.body ? document.body.scrollWidth : 0), vw, clipped: clipped.slice(0, 6)};
}"""
def sweep_check(page, label, bad):
    m = page.evaluate(MEASURE_JS)
    if m["sw"] > m["vw"] + 1 or m["clipped"]:
        bad.append(f"{label}:sw={m['sw']}/{m['vw']}:clip={m['clipped']}")
def test_visual(browser, base):
    bad = []
    ctx = browser.new_context(viewport={"width": 1280, "height": 900})
    ctx.add_init_script(NO_TUTORIAL)
    page = ctx.new_page()
    try:
        for width in (320, 768, 1200, 1920):
            page.set_viewport_size({"width": width, "height": 900})
            page.goto(base + "/index.html", wait_until="load", timeout=30000)
            page.wait_for_timeout(200); dismiss(page); page.evaluate(LIGHT); page.wait_for_timeout(80)
            sweep_check(page, f"light@{width}:index", bad)
            page.click("#settingsBtn"); page.wait_for_selector("#settingsModal:not([hidden])", timeout=5000); page.wait_for_timeout(140)
            sweep_check(page, f"light@{width}:settings", bad)
            page.keyboard.press("Escape"); page.wait_for_timeout(180); page.evaluate(BLUR)
            page.keyboard.press("Shift+Slash"); page.wait_for_selector("#shortcutsModal:not([hidden])", timeout=5000); page.wait_for_timeout(140)
            sweep_check(page, f"light@{width}:shortcuts", bad)
            page.keyboard.press("Escape"); page.wait_for_timeout(180)
            page.goto(base + "/playground.html", wait_until="load", timeout=30000)
            page.wait_for_function(READY_PG, timeout=30000); dismiss(page); page.wait_for_timeout(200)
            page.evaluate(LIGHT); page.wait_for_timeout(90)
            sweep_check(page, f"light@{width}:playground", bad)
            page.click("#pgTabMc"); page.wait_for_timeout(140)
            sweep_check(page, f"light@{width}:pg-mc-tab", bad)
            page.goto(base + "/missions.html", wait_until="load", timeout=30000)
            page.wait_for_function(READY_MS, timeout=10000); dismiss(page); page.wait_for_timeout(180)
            page.evaluate(LIGHT); page.wait_for_timeout(90)
            sweep_check(page, f"light@{width}:missions", bad)
        modes = [("light", "off", "default"), ("dark", "off", "default"), ("light", "on", "default"), ("dark", "off", "deuteranopia"), ("dark", "on", "deuteranopia")]
        for width in (320, 1920):
            page.set_viewport_size({"width": width, "height": 900})
            for path in ("/index.html", "/playground.html", "/missions.html"):
                page.goto(base + path, wait_until="load", timeout=30000)
                if path.endswith("playground.html"):
                    page.wait_for_function(READY_PG, timeout=30000); dismiss(page)
                elif path.endswith("missions.html"):
                    page.wait_for_function(READY_MS, timeout=10000); dismiss(page)
                page.wait_for_timeout(180); dismiss(page)
                for mode in modes:
                    page.evaluate("(m) => { const r = document.documentElement; r.setAttribute('data-theme', m[0]); r.setAttribute('data-hc', m[1]); r.setAttribute('data-colorblind', m[2]); }", list(mode))
                    page.wait_for_timeout(90)
                    sweep_check(page, f"{mode[0]}/{mode[1]}/{mode[2]}@{width}:{path}", bad)
        record(not bad, "V1.sweep", f"issues={bad[:6] or 'none'} total={len(bad)}")
    finally:
        ctx.close()
def run_section(name, fn, browser, base):
    try:
        fn(browser, base)
    except Exception as exc:  # noqa: BLE001
        record(False, name + ".gate", str(exc).splitlines()[0][:180])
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
            browser = pw.chromium.launch(headless=True, args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
            try:
                run_section("playground", test_playground, browser, base)
                run_section("missions", test_missions, browser, base)
                run_section("quiz", test_quiz, browser, base)
                run_section("visual", test_visual, browser, base)
            finally:
                browser.close()
    except Exception as exc:  # noqa: BLE001
        record(False, "GATE", str(exc).splitlines()[0][:180])
    finally:
        server.shutdown(); server.server_close()
    fails = RESULTS.count("FAIL")
    print(f"SUMMARY pass={RESULTS.count('PASS')} fail={fails} blocked=0", flush=True)
    return 1 if fails else 0
if __name__ == "__main__":
    sys.exit(main())
