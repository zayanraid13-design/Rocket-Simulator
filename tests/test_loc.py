#!/usr/bin/env python3
"""Line-cap and locale-shape checks for Rocket Simulator Slice 4C."""
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PRUNE = {".git", "target", "node_modules", "__pycache__", "graph", ".venv", "venv"}
CAP_EXT = {".rs", ".css", ".js", ".html", ".py"}
LOCALE_CODES = [
    "en", "es", "fr", "tr", "el", "it", "de", "pt", "nl", "zh",
    "pl", "ru", "hi", "ur", "syl", "ar", "id", "si", "ga", "cy",
]
EXEMPT_FILES = {"static/icons.svg", "static/og-card.svg"}
EXEMPT_PREFIX = (
    "static/js/vendor/", "static/js/locales/", "static/wasm/", "tests/fixtures/",
)
LEGACY_TESTS = {
    "tests/test_browser_gate.py", "tests/test_slice4a_gate.py", "tests/test_quiz_gate.py",
}
RESULTS = []


def record(ok, name, detail):
    status = "PASS" if ok else "FAIL"
    RESULTS.append(status)
    print(f"{status} {name} {detail}", flush=True)


def walk():
    for base, dirs, files in os.walk(ROOT):
        dirs[:] = [d for d in dirs if d not in PRUNE and not d.startswith("graphify-out")]
        for fname in files:
            yield Path(base) / fname


def rel(path):
    return path.relative_to(ROOT).as_posix()


def check_cap():
    over = []
    count = 0
    missing = []
    for path in walk():
        if path.suffix.lower() not in CAP_EXT:
            continue
        r = rel(path)
        if r in EXEMPT_FILES or r.startswith(EXEMPT_PREFIX) or r in LEGACY_TESTS:
            continue
        count += 1
        try:
            lines = len(path.read_text(encoding="utf-8", errors="replace").splitlines())
        except OSError as exc:
            missing.append(f"{r}:{exc}")
            continue
        if lines >= 300:
            over.append(f"{r}:{lines}")
    record(count > 0 and not over and not missing, "loc.cap",
           f"files={count} over={over[:12] or 'none'} err={missing[:4] or 'none'}")


NODE_SHAPE = r"""
const codes = JSON.parse(process.env.RS_CODES || '[]');
const out = {};
for (const code of codes) {
  try {
    const url = new URL('./static/js/locales/' + code + '.js', import.meta.url);
    const mod = await import(url);
    const table = mod.default;
    const keys = Object.keys(mod);
    const ok = !!table && typeof table === 'object' && !Array.isArray(table)
      && Object.keys(table).length > 0
      && Object.values(table).every((v) => typeof v === 'string')
      && keys.length === 1 && keys[0] === 'default';
    out[code] = { ok, keys: table ? Object.keys(table).length : 0 };
  } catch (err) {
    out[code] = { ok: false, error: String(err && err.message ? err.message : err) };
  }
}
console.log('__SHAPE__' + JSON.stringify(out));
"""


def check_locales():
    locdir = ROOT / "static" / "js" / "locales"
    names = sorted(p.stem for p in locdir.glob("*.js")) if locdir.is_dir() else []
    record(names == sorted(LOCALE_CODES), "locales.files",
           f"count={len(names)} got={names}")
    shape_bad = []
    for code in LOCALE_CODES:
        path = locdir / f"{code}.js"
        if not path.exists():
            shape_bad.append(code + ":missing")
            continue
        text = path.read_text(encoding="utf-8")
        stripped = text.strip()
        if not stripped.startswith("export default {") or not stripped.endswith("};"):
            shape_bad.append(code + ":wrapper")
        if re.search(r"^\s*import\b", text, re.M):
            shape_bad.append(code + ":import")
        if re.search(r"\bfunction\s*\(|=>", text):
            shape_bad.append(code + ":function")
        if re.search(r"^\s*export\s+(?!default\b)", text, re.M):
            shape_bad.append(code + ":named-export")
    record(not shape_bad, "locales.shape", f"issues={shape_bad[:10] or 'none'}")
    node = shutil.which("node")
    if not node:
        record(False, "locales.node", "node executable not found")
        return
    env = dict(os.environ)
    env["PYTHONUTF8"] = "1"
    env["RS_CODES"] = json.dumps(LOCALE_CODES)
    try:
        proc = subprocess.run(
            [node, "--input-type=module", "-e", NODE_SHAPE], cwd=str(ROOT), env=env,
            capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=120,
        )
    except Exception as exc:  # noqa: BLE001
        record(False, "locales.node", f"run error: {exc}")
        return
    line = next((x for x in proc.stdout.splitlines() if x.startswith("__SHAPE__")), "")
    if proc.returncode != 0 or not line:
        record(False, "locales.node", f"rc={proc.returncode} err={(proc.stderr or proc.stdout)[-200:]}")
        return
    data = json.loads(line[len("__SHAPE__"):])
    bad = [c for c in LOCALE_CODES if not data.get(c, {}).get("ok")]
    detail = bad[:8] or "none"
    if bad:
        detail = [c + ":" + str(data.get(c, {}).get("error", "not-string-values")) for c in bad[:8]]
    record(not bad, "locales.node", f"locales={len(data)} bad={detail}")


def main():
    check_cap()
    check_locales()
    fails = RESULTS.count("FAIL")
    print(f"SUMMARY pass={RESULTS.count('PASS')} fail={fails} blocked=0", flush=True)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
