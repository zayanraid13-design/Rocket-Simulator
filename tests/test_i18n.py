#!/usr/bin/env python3
"""Locale parity, placeholder, banned-copy and metadata checks for all 20 locales."""
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ALLOW_FILE = ROOT / "tests" / "i18n_same_as_english.json"
RESULTS = []


def record(ok, name, detail):
    status = "PASS" if ok else "FAIL"
    RESULTS.append(status)
    print(f"{status} {name} {detail}", flush=True)


NODE_SCRIPT = r"""
const base = import.meta.url;
const ORDER = ['en','es','fr','tr','el','it','de','pt','nl','zh','pl','ru','hi','ur','syl','ar','id','si','ga','cy'];
const RTL = new Set(['ur','ar']);
const issues = {};
const sample = {};
const add = (cat, msg) => {
  issues[cat] = (issues[cat] || 0) + 1;
  if (!sample[cat]) sample[cat] = [];
  if (sample[cat].length < 8) sample[cat].push(msg);
};
const allow = new Set(JSON.parse(process.env.RS_ALLOW || '[]'));
const banned = /\u2014|&mdash;|127\.0\.0\.1|localhost|\b(?:supercharge|unleash|elevate|seamless|revolutioni[sz]e|game-changer|cutting-edge|delve|unlock)\b|lorem ipsum|built with ai/i;
const emoji = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;
const ph = (s) => (s.match(/\{(\w+)\}/g) || []).sort().join(',');
try {
  const enMod = await import(new URL('./static/js/locales/en.js', base));
  const en = enMod.default || {};
  const enKeys = Object.keys(en);
  if (enKeys.length !== 1287) add('en', 'key-count ' + enKeys.length);
  for (const k of enKeys) {
    if (typeof en[k] !== 'string' || !en[k].trim()) add('en', 'empty ' + k);
    if (typeof en[k] === 'string' && banned.test(en[k])) add('en', 'banned ' + k);
    if (typeof en[k] === 'string' && emoji.test(en[k])) add('en', 'emoji ' + k);
  }
  let idx;
  try {
    idx = await import(new URL('./static/js/locales-index.js', base));
  } catch (err) {
    add('meta', 'locales-index import failed: ' + String(err && err.message ? err.message : err));
  }
  if (idx) {
    const langs = idx.LANGUAGES || [];
    const codes = langs.map((x) => x && x.code);
    if (codes.join(',') !== ORDER.join(',')) add('meta', 'order ' + codes.join(','));
    for (const item of langs) {
      if (!item || typeof item.label !== 'string' || !item.label.trim()) add('meta', 'label ' + (item && item.code));
      const want = RTL.has(item && item.code) ? 'rtl' : 'ltr';
      if (!item || item.dir !== want) add('meta', 'dir ' + (item && item.code) + '=' + (item && item.dir));
    }
    const tables = idx.LOCALE_TABLES || {};
    const tkeys = Object.keys(tables);
    if (tkeys.length !== 20 || ORDER.some((c) => !(c in tables))) add('tables', 'codes ' + tkeys.join(','));
    for (const code of ORDER) {
      if (code === 'en') continue;
      const table = tables[code];
      if (!table || typeof table !== 'object') { add('keys', code + ':missing'); continue; }
      const keys = Object.keys(table);
      const missing = enKeys.filter((k) => !(k in table));
      const extra = keys.filter((k) => !(k in en));
      if (missing.length) add('keys', code + ':missing=' + missing.slice(0, 3).join(','));
      if (extra.length) add('keys', code + ':extra=' + extra.slice(0, 3).join(','));
      for (const k of enKeys) {
        const v = table[k];
        if (typeof v !== 'string' || !v.trim()) { add('empty', code + ':' + k); continue; }
        if (ph(v) !== ph(en[k])) add('placeholders', code + ':' + k);
        if (banned.test(v) || emoji.test(v)) add('banned', code + ':' + k);
        if (v === en[k] && /[A-Za-z]/.test(en[k]) && !allow.has(k)) add('identical', code + ':' + k);
      }
    }
  }
  console.log('__I18N__' + JSON.stringify({ issues, sample }));
} catch (err) {
  console.log('__I18N__' + JSON.stringify({ fatal: String(err && err.stack ? err.stack : err), issues, sample }));
}
"""


def main():
    allow = []
    try:
        allow = json.loads(ALLOW_FILE.read_text(encoding="utf-8"))
        if not isinstance(allow, list) or any(not isinstance(x, str) for x in allow):
            raise ValueError("allowlist must be a JSON list of key strings")
    except Exception as exc:  # noqa: BLE001
        record(False, "i18n.allowlist", f"cannot read {ALLOW_FILE.name}: {exc}")
        allow = []
    node = shutil.which("node")
    if not node:
        record(False, "i18n.node", "node executable not found")
    else:
        env = dict(os.environ)
        env["PYTHONUTF8"] = "1"
        env["RS_ALLOW"] = json.dumps(allow)
        try:
            proc = subprocess.run(
                [node, "--input-type=module", "-e", NODE_SCRIPT], cwd=str(ROOT), env=env,
                capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=120,
            )
            line = next((x for x in proc.stdout.splitlines() if x.startswith("__I18N__")), "")
            if proc.returncode != 0 or not line:
                record(False, "i18n.node", f"rc={proc.returncode} err={(proc.stderr or proc.stdout)[-200:]}")
            else:
                data = json.loads(line[len("__I18N__"):])
                if data.get("fatal"):
                    record(False, "i18n.fatal", data["fatal"][:220].replace("\n", " "))
                issues = data.get("issues") or {}
                sample = data.get("sample") or {}
                cats = [
                    ("i18n.en", ["en"]),
                    ("i18n.meta", ["meta", "tables"]),
                    ("i18n.keys", ["keys"]),
                    ("i18n.empty", ["empty"]),
                    ("i18n.placeholders", ["placeholders"]),
                    ("i18n.banned", ["banned"]),
                    ("i18n.identical", ["identical"]),
                ]
                for name, keys in cats:
                    count = sum(issues.get(k, 0) for k in keys)
                    detail = "none"
                    if count:
                        vals = []
                        for k in keys:
                            vals.extend(sample.get(k, []))
                        detail = f"count={count} " + "; ".join(vals[:4])
                    if name == "i18n.identical" and count:
                        detail += f" (allowlist={len(allow)})"
                    record(count == 0, name, detail)
        except Exception as exc:  # noqa: BLE001
            record(False, "i18n.node", f"run error: {exc}")
    fails = RESULTS.count("FAIL")
    print(f"SUMMARY pass={RESULTS.count('PASS')} fail={fails} blocked=0", flush=True)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
