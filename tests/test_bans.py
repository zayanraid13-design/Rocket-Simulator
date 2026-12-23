#!/usr/bin/env python3
"""Banned-pattern scans for shipped browser assets, Rust sources, sitemap and robots."""
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RESULTS = []
PRUNE = {".git", "target", "node_modules", "__pycache__", "graph", ".venv", "venv"}
PAGES = [
    "index.html", "playground.html", "missions.html", "rocketry-guide.html",
    "orbital-guide.html", "questions.html", "download.html", "privacy.html",
    "terms.html", "404.html",
]
HEX_ALLOWED = {"static/css/tokens.css", "static/css/palette-modes.css", "static/favicon.svg", "static/og-card.svg"}
EMOJI = re.compile("[\U0001F000-\U0001FAFF\u2600-\u27BF\uFE0F]")


def record(ok, name, detail):
    status = "PASS" if ok else "FAIL"
    RESULTS.append(status)
    print(f"{status} {name} {detail}", flush=True)


def walk(base):
    if not base.exists():
        return []
    out = []
    for cur, dirs, files in os.walk(base):
        dirs[:] = [d for d in dirs if d not in PRUNE and not d.startswith("graphify-out")]
        for fname in files:
            out.append(Path(cur) / fname)
    return sorted(out)


def rel(path):
    return path.relative_to(ROOT).as_posix()


def read(path):
    return path.read_text(encoding="utf-8", errors="replace")


def line_of(text, pos):
    return text.count("\n", 0, pos) + 1


def scan(files, pattern, flags=0, skip=()):
    rx = re.compile(pattern, flags)
    hits = []
    for path in files:
        r = rel(path)
        if r in skip:
            continue
        text = read(path)
        for m in rx.finditer(text):
            hits.append(f"{r}:{line_of(text, m.start())}:{m.group(0)[:24]!r}")
            if len(hits) >= 10:
                return hits
    return hits


def check(name, files, pattern, flags=0, skip=()):
    hits = scan(files, pattern, flags, skip)
    record(not hits, name, "hits=" + ("; ".join(hits[:5]) if hits else "none"))


def main():
    html = [ROOT / name for name in PAGES]
    missing = [name for name in PAGES if not (ROOT / name).is_file()]
    record(not missing, "bans.pages", f"missing={missing or 'none'}")
    html = [p for p in html if p.is_file()]
    css = sorted((ROOT / "static" / "css").glob("*.css"))
    js = [p for p in walk(ROOT / "static" / "js") if p.suffix == ".js" and "vendor" not in p.parts]
    rust = [p for p in walk(ROOT / "rust-engine") if p.suffix == ".rs"]
    misc = [ROOT / "sitemap.xml", ROOT / "robots.txt"]
    misc = [p for p in misc if p.is_file()]
    all_text = html + css + js + rust + misc
    web = html + css + js

    check("bans.emdash", all_text, r"\u2014|&mdash;")
    emoji_hits = []
    for path in all_text:
        text = read(path)
        m = EMOJI.search(text)
        if m:
            emoji_hits.append(f"{rel(path)}:{line_of(text, m.start())}:U+{ord(m.group(0)):04X}")
            if len(emoji_hits) >= 10:
                break
    record(not emoji_hits, "bans.emoji", "hits=" + ("; ".join(emoji_hits[:5]) if emoji_hits else "none"))
    check("bans.loopback", all_text, r"127\.0\.0\.1|localhost")
    check("bans.rawhex", html + css + js, r"(?<!&)#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?\b", skip=HEX_ALLOWED)
    check("bans.inline-script", html, r"""<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?</script>""", re.I)
    check("bans.inline-style", html, r"""<[^>]+\sstyle\s*=""")
    check("bans.inline-handler", html, r"""<[^>]+\son[a-z]+\s*=""", re.I)
    check("bans.href-hash", html, r"""href\s*=\s*["']#["']""")
    ext_html = (
        r"""<(?:script|img|iframe|source|video|audio|embed|object)[^>]+(?:src|href)\s*=\s*["']https?://"""
        r"""|<link(?![^>]*\brel\s*=\s*["'](?:canonical|alternate)["'])[^>]+href\s*=\s*["']https?://"""
        r"""|<use[^>]+href\s*=\s*["']https?://|url\(\s*["']?https?://"""
    )
    check("bans.external-html", html, ext_html, re.I)
    check("bans.external-css", css, r"""@import\s+(?:url\()?\s*["']?https?://|url\(\s*["']?https?://""", re.I)
    check("bans.external-js", js, r"""\bfrom\s+["']https?://|\bimport\s*\(\s*["']https?://""", re.I)
    check("bans.cdn", web, r"googleapis|gstatic|jsdelivr|unpkg|cdnjs|cloudflareinsights|google-analytics|googletagmanager|fonts\.google|bootstrapcdn|tailwindcss", re.I)
    check("bans.console-alert", html + js + rust, r"console\.log|\balert\s*\(")
    check("bans.cliche", html + js + css + rust, r"\b(?:supercharge|unleash|elevate|seamless|revolutioni[sz]e|game-changer|cutting-edge|delve|unlock)\b", re.I)
    check("bans.lorem", all_text, r"lorem ipsum|built with ai", re.I)
    check("bans.not-it-is", html + js + css + rust, r"\bit is not\b[^.\n]{0,120}\bit is\b", re.I)
    check("bans.icon-libs", web, r"Lucide|Heroicons|sparkle", re.I)
    check("bans.css-effects", css, r"(?:linear|radial|conic)-gradient|box-shadow|backdrop-filter|9999px", re.I)
    check("bans.css-zindex", css, r"z-index\s*:\s*-?\d")
    check("bans.css-hover", css, r"[^{}]*:hover[^{}]*\{[^{}]*(?:transform|scale|opacity)\s*:", re.I)
    check("bans.css-physical", css, r"(?:margin|padding|border)-(?:left|right)\s*:|(?<![\w-])(?:left|right)\s*:\s*[^;]+|text-align\s*:\s*(?:left|right)\b", re.I)
    check("bans.css-fonts", css, r"\b(?:Inter|Geist|Space Grotesk)\b")
    radius_hits = []
    tok_ok = re.compile(r"^(?:0|1px|2px|var\(--r-[0-2]\))$")
    for path in css:
        text = read(path)
        for m in re.finditer(r"border(?:-[a-z-]+)?-radius\s*:\s*([^;}]+)", text):
            parts = [t for t in re.split(r"[\s/]+", m.group(1).strip()) if t]
            if any(not tok_ok.match(t) for t in parts):
                radius_hits.append(f"{rel(path)}:{line_of(text, m.start())}:{m.group(1).strip()[:24]}")
    record(not radius_hits, "bans.css-radius", "hits=" + ("; ".join(radius_hits[:5]) if radius_hits else "none"))

    fails = RESULTS.count("FAIL")
    print(f"SUMMARY pass={RESULTS.count('PASS')} fail={fails} blocked=0", flush=True)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
