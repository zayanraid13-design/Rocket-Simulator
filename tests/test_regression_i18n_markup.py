#!/usr/bin/env python3
"""Regression checks for v1.1.1 i18n, markup, legal copy, ARIA and owned UI fixes."""
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ORIGIN = "https://rocket-simulator.zayanraid13.workers.dev"
PAGES = [
    "index.html", "playground.html", "missions.html", "questions.html", "rocketry-guide.html",
    "orbital-guide.html", "download.html", "privacy.html", "terms.html", "404.html",
]
KEY_PAGES = ["index.html", "playground.html", "missions.html", "questions.html", "rocketry-guide.html",
             "orbital-guide.html", "download.html", "privacy.html", "terms.html", "404.html"]
CODES = ["en", "es", "fr", "tr", "el", "it", "de", "pt", "nl", "zh", "pl", "ru", "hi", "ur", "syl", "ar", "id", "si", "ga", "cy"]
NEW_KEYS = [
    "privacy.key.level", "home.pageTitle", "pg.pageTitle", "guide.rk.pageTitle", "guide.ob.pageTitle",
    "nav.primary", "quiz.filters.label", "mc.progressLabel", "settings.level.hint", "settings.accessibility",
    "shortcuts.group.global", "shortcuts.group.playground", "shortcuts.group.missions", "shortcuts.group.quiz",
    "shortcuts.g.list", "shortcuts.g.close", "shortcuts.g.level", "shortcuts.g.theme", "shortcuts.g.settings",
    "shortcuts.g.equations", "shortcuts.g.home", "shortcuts.g.playground", "shortcuts.g.missions",
    "shortcuts.g.questions", "shortcuts.pg.playPause", "shortcuts.pg.reset", "shortcuts.pg.stage",
    "shortcuts.pg.warpDown", "shortcuts.pg.warpUp", "shortcuts.pg.view", "shortcuts.pg.montecarlo",
    "shortcuts.pg.showAll", "shortcuts.ms.launchPause", "shortcuts.ms.reset", "shortcuts.ms.stage",
    "shortcuts.ms.throttleUp", "shortcuts.ms.throttleDown", "shortcuts.ms.pitchDown", "shortcuts.ms.pitchUp",
    "shortcuts.quiz.submit", "shortcuts.quiz.next", "shortcuts.quiz.hint", "shortcuts.quiz.derivation",
    "guide.rk.fig4.title", "guide.rk.fig4.desc", "guide.ob.fig4.title", "guide.ob.fig4.desc",
    "mc.canceled", "missions.controls.title", "home.kicker", "home.start", "home.levelNote", "home.ctaMissions",
    "home.guides.title", "home.level.ks3.desc", "home.level.gcse-foundation.desc",
    "home.level.gcse-higher.desc", "home.level.a-level.desc", "home.level.university.desc",
]
RESULTS = []


def record(ok, name, detail=""):
    RESULTS.append(ok)
    print(("PASS " if ok else "FAIL ") + name + (" " + detail if detail else ""), flush=True)


def read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


def load_locales():
    script = (
        "import { LOCALE_TABLES } from './static/js/locales-index.js';"
        "console.log(JSON.stringify(LOCALE_TABLES));"
    )
    proc = subprocess.run(["node", "--input-type=module", "-e", script], cwd=str(ROOT),
                          capture_output=True, text=True, encoding="utf-8", timeout=120)
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr[-300:])
    return json.loads(proc.stdout)


def check_origins():
    bad = []
    for page in PAGES:
        text = read(page)
        if "https://workers.dev" in text:
            bad.append(page + ":bare-workers-dev")
    for page in PAGES:
        if page == "404.html":
            text = read(page)
            if "rel=\"canonical\"" in text or "og:url" in text:
                bad.append("404:has-canonical")
            continue
        text = read(page)
        canon = ORIGIN + ("/" if page == "index.html" else "/" + page)
        if f'rel="canonical" href="{canon}"' not in text:
            bad.append(page + ":canonical")
        if f'property="og:url" content="{canon}"' not in text:
            bad.append(page + ":og-url")
        if text.count(f'content="{ORIGIN}/static/og-card.png"') < 2:
            bad.append(page + ":og-image")
    sm = read("sitemap.xml")
    if "https://workers.dev" in sm or sm.count("<url>") != 9 or f"<loc>{ORIGIN}/</loc>" not in sm:
        bad.append("sitemap")
    if f"Sitemap: {ORIGIN}/sitemap.xml" not in read("robots.txt"):
        bad.append("robots")
    record(not bad, "reg.origin", "bad=" + (",".join(bad) if bad else "none"))


def check_markup(en):
    bad = []
    for page in KEY_PAGES:
        text = read(page)
        if not re.search(r"<title[^>]*data-i18n=\"[^\"]+\"", text):
            bad.append(page + ":title-i18n")
        if text.count('data-i18n-aria="nav.primary"') != 1 or 'aria-label="Primary"' in text:
            bad.append(page + ":nav-aria")
        if re.search(r"aria-label=\"(?!.*data-i18n-aria)", text):
            bad.append(page + ":bare-aria-label")
        ids = set(re.findall(r'\bid="([^"]+)"', text))
        for m in re.finditer(r'aria-(?:labelledby|describedby|controls)="([^"]+)"', text):
            for ref in m.group(1).split():
                if ref not in ids:
                    bad.append(page + ":bad-idref:" + ref)
        for m in re.finditer(r'data-i18n(?:-aria|-title|-placeholder|-html)?="([^"]+)"', text):
            if m.group(1) not in en:
                bad.append(page + ":missing-key:" + m.group(1))
    idx = read("index.html")
    for k in ["home.kicker", "home.start", "home.levelNote", "home.ctaMissions", "home.guides.title",
              "home.level.ks3.desc", "home.level.gcse-foundation.desc", "home.level.gcse-higher.desc",
              "home.level.a-level.desc", "home.level.university.desc"]:
        if f'data-i18n="{k}"' not in idx:
            bad.append("index:" + k)
    if 'data-i18n-aria="level.label"' not in idx or idx.count('data-i18n-aria="level.label"') < 2:
        bad.append("index:level-aria")
    if 'data-i18n="home.ctaPrimary"' not in idx:
        bad.append("index:ctaPrimary")
    if 'aria-label="Question filters"' in read("questions.html") or 'data-i18n-aria="quiz.filters.label"' not in read("questions.html"):
        bad.append("questions:filters-aria")
    if 'aria-label="Monte Carlo progress"' in read("playground.html") or 'data-i18n-aria="mc.progressLabel"' not in read("playground.html"):
        bad.append("playground:progress-aria")
    if "msControlsTitle" in read("missions.html") or 'data-i18n-aria="missions.controls.title"' not in read("missions.html"):
        bad.append("missions:controls-label")
    if '<meta name="description"' not in read("404.html"):
        bad.append("404:description")
    rk = read("rocketry-guide.html")
    ob = read("orbital-guide.html")
    for k in ["guide.rk.s1.title", "guide.rk.s2.title", "guide.rk.s3.title", "guide.rk.s4.title", "guide.rk.s5.title",
              "guide.rk.fig4.title", "guide.rk.fig4.desc"]:
        if f'data-i18n="{k}"' not in rk:
            bad.append("rocketry-guide:" + k)
    for k in ["guide.ob.s1.title", "guide.ob.s2.title", "guide.ob.s3.title", "guide.ob.s4.title",
              "guide.ob.fig4.title", "guide.ob.fig4.desc"]:
        if f'data-i18n="{k}"' not in ob:
            bad.append("orbital-guide:" + k)
    record(not bad, "reg.markup", "bad=" + (",".join(bad[:8]) if bad else "none"))


def check_legal(en, tables):
    bad = []
    dn, s6, s10 = en["download.note"], en["terms.s6.b"], en["terms.s10.b"]
    if "MIT Licence" in dn or "CC BY" in s6 or "CC BY" in s10:
        bad.append("en:stale-licence")
    terms = read("terms.html")
    for key, value in [("terms.s6.b", s6), ("terms.s10.b", s10)]:
        if f'data-i18n="{key}">{value}</p>' not in terms:
            bad.append("terms:" + key)
    if "data-i18n=\"download.note\">" + dn not in read("download.html") or "MIT Licence" in read("download.html"):
        bad.append("download:note")
    if "https://github.com/zayanraid13-design/Rocket-Simulator/releases" not in read("download.html"):
        bad.append("download:releases-link")
    if f'href="https://github.com"' in read("download.html"):
        bad.append("download:generic-link")
    if f"{ORIGIN}" not in read("privacy.html"):
        bad.append("privacy:origin")
    if "https://github.com/zayanraid13-design/Rocket-Simulator" not in read("privacy.html"):
        bad.append("privacy:repo-link")
    stale = re.compile(r"CC BY|MIT Licence|MIT License|MIT-Lizenz|licence MIT|licencia MIT|licença MIT|Licencja MIT", re.I)
    for code in CODES:
        row = tables[code]
        for key in ("download.note", "terms.s6.b", "terms.s10.b"):
            if stale.search(row[key]):
                bad.append(f"{code}:{key}:stale")
        for key in ("download.note", "terms.s6.b"):
            if "THIRD_PARTY_NOTICES.md" not in row[key]:
                bad.append(f"{code}:{key}:notices")
        for key in ("terms.s6.b", "terms.s10.b"):
            if "Copyright (c) 2026 Zayan Raid" not in row[key]:
                bad.append(f"{code}:{key}:copyright")
        if "https://github.com/zayanraid13-design/Rocket-Simulator" not in row["terms.s10.b"]:
            bad.append(f"{code}:terms.s10.b:url")
        if "https://github.com/zayanraid13-design/Rocket-Simulator" not in row["privacy.s8.b"]:
            bad.append(f"{code}:privacy.s8.b:url")
    record(not bad, "reg.legal", "bad=" + (",".join(bad[:8]) if bad else "none"))


def check_locales(tables):
    bad = []
    for code in CODES:
        row = tables.get(code)
        if not isinstance(row, dict):
            bad.append(code + ":missing")
            continue
        if len(row) != 1287:
            bad.append(f"{code}:count={len(row)}")
        missing = [k for k in NEW_KEYS if k not in row]
        if missing:
            bad.append(f"{code}:missing={missing[:3]}")
    record(not bad, "reg.locales", "bad=" + (",".join(bad[:8]) if bad else "none"))


def check_js(en):
    bad = []
    modals = read("static/js/modals.js")
    if "'summary'" not in modals.split("].join(',')")[0]:
        bad.append("modals:summary")
    home = read("static/js/home.js")
    m = re.search(r"rs:levelchange[\s\S]{0,320}?selectTeacherTab\(level\)", home)
    if not m:
        bad.append("home:teacher-sync")
    missions = read("static/js/missions.js")
    for needle in ["app.live.reset", "throttle !== 100", "pitch !== 0", "shortcuts.group.missions"]:
        if needle not in missions:
            bad.append("missions:" + needle)
    if "description: 'Launch or pause" in missions:
        bad.append("missions:hardcoded-shortcut")
    mc = read("static/js/mission-controls.js")
    if "reset," not in mc or "throttle = 100;" not in mc:
        bad.append("mission-controls:reset")
    sc = read("static/js/shortcuts.js")
    for needle in ["descriptionKey", "shortcuts.group.global", "t(titleKey)", "t(item.descriptionKey)"]:
        if needle not in sc:
            bad.append("shortcuts:" + needle)
    for path in ["static/js/playground-panels.js", "static/js/quiz-ui.js"]:
        text = read(path)
        if "description: '" in text or "descriptionKey" not in text:
            bad.append(path + ":shortcut")
    sv = read("static/js/settings-view.js")
    for needle in ['data-i18n="settings.level.hint"', 'data-i18n="settings.accessibility"',
                   'data-i18n-aria="settings.device"', 'data-i18n-aria="settings.title"']:
        if needle not in sv:
            bad.append("settings-view:" + needle)
    if "aria-label=" in sv:
        bad.append("settings-view:hardcoded-aria")
    ti = read("static/js/theme-init.js")
    if "SUPPORTED_LANGS" not in ti or "SUPPORTED_LANGS.indexOf(lang) === -1" not in ti:
        bad.append("theme-init:lang-guard")
    for k in ["settings.level.hint", "settings.accessibility", "mc.canceled", "privacy.key.level"]:
        if k not in en:
            bad.append("en:" + k)
    for path in ["static/js/locales/en.js"]:
        pass
    record(not bad, "reg.js", "bad=" + (",".join(bad[:8]) if bad else "none"))


def main():
    tables = load_locales()
    en = tables["en"]
    record(len(en) == 1287, "reg.en-count", f"en={len(en)}")
    check_origins()
    check_markup(en)
    check_legal(en, tables)
    check_locales(tables)
    check_js(en)
    fails = RESULTS.count(False)
    print(f"SUMMARY pass={RESULTS.count(True)} fail={fails} blocked=0", flush=True)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
