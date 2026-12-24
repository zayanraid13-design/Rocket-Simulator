#!/usr/bin/env python3
"""Regression checks for the v1.1.1 quiz/equations audit fixes."""
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RESULTS = []


def record(ok, name, detail=""):
    RESULTS.append(bool(ok))
    print(("PASS" if ok else "FAIL"), name, detail, flush=True)


NODE_PROBE = r"""
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const root = process.env.RS_TEST_ROOT;
const load = (file) => import(pathToFileURL(path.join(root, 'static/js', file)).href);
const out = [];
const check = (name, ok, detail = '') => out.push({ name, ok: !!ok, detail: String(detail) });
const near = (a, b, tol = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
try {
  const { parseStudentAnswer: P } = await load('quiz-parser.js');
  const accepts = [
    ['parser.neg-power', '-2^2', '1', -4],
    ['parser.neg-exponent', '2^-2', '1', 0.25],
    ['parser.paren-neg-power', '(-2)^2', '1', 4],
    ['parser.right-assoc', '2^3^2', '1', 512],
    ['parser.unicode-minus', '\u22122.5', '1', -2.5],
    ['parser.percent', '50%', '1', 0.5],
    ['parser.deg', '90 deg', 'deg', Math.PI / 2],
    ['parser.rad-to-deg', '\u03c0/2 rad', 'deg', Math.PI / 2],
    ['parser.unit-speed', '7.784 m s^-1', 'm/s', 7.784],
    ['parser.paren-unit-speed', '9.8 (m/s^2)', 'm/s^2', 9.8],
    ['parser.paren-unit-power', '3 (m/s)^2', 'm^2/s^2', 3],
    ['parser.math-parentheses', '2(3+4)', '1', 14],
  ];
  for (const [name, raw, unit, want] of accepts) {
    let r = null;
    try { r = P(raw, unit); } catch (err) { check(name, false, 'threw ' + err.message); continue; }
    const ok = r && r.ok === true && near(r.siValue, want);
    check(name, ok, JSON.stringify(r) + ' want=' + want);
  }
  const rejects = [
    ['parser.reject-syntax', 'abc', '1', 'syntax'],
    ['parser.reject-unknown-unit', '3.8 Km/s', 'm/s', 'unknown-unit'],
    ['parser.reject-unit-mismatch', '7.784 kg m/s', 'm/s', 'unit-mismatch'],
    ['parser.reject-div-zero', '1/0', '1', 'range'],
    ['parser.reject-exponent-limit', '2^65', '1', 'range'],
  ];
  for (const [name, raw, unit, code] of rejects) {
    let r = null;
    try { r = P(raw, unit); } catch (err) { check(name, false, 'threw ' + err.message); continue; }
    check(name, r && r.ok === false && r.errorCode === code, JSON.stringify(r));
  }
  const grade = await load('quiz-engine-grade.js');
  check('grade.siFactor-deg', near(grade.siFactor('deg'), Math.PI / 180), grade.siFactor('deg'));
  check('grade.siFactor-degree-symbol', near(grade.siFactor('\u00b0'), Math.PI / 180), grade.siFactor('\u00b0'));
  check('grade.siFactor-percent', near(grade.siFactor('%'), 0.01), grade.siFactor('%'));
  check('grade.siFactor-rad', grade.siFactor('rad') === 1, grade.siFactor('rad'));
  const qDeg = { kind: 'numeric', expected: { value: 90, siValue: 90 * grade.siFactor('deg'), unit: 'deg', display: '90' }, tolerance: { mode: 'rel', rel: 0.005 } };
  const rDeg = grade.evaluateNumeric(qDeg, '90 deg');
  check('grade.deg-answer', rDeg && rDeg.ok && rDeg.correct, JSON.stringify(rDeg));
  const qPct = { kind: 'numeric', expected: { value: 50, siValue: 50 * grade.siFactor('%'), unit: '%', display: '50' }, tolerance: { mode: 'rel', rel: 0.005 } };
  const rPct = grade.evaluateNumeric(qPct, '50%');
  check('grade.percent-answer', rPct && rPct.ok && rPct.correct, JSON.stringify(rPct));
  const { createQuizEngine } = await load('quiz-engine.js');
  const { CONCEPTS } = await load('quiz-templates.js');
  const eng = createQuizEngine(20241224);
  const qn = eng.nextQuestion({ level: 'ks3', topic: 'all', difficulty: 1, templateId: 'speed_avg' });
  const ans = qn ? (qn.expected.unit === '1' ? String(qn.expected.value) : qn.expected.value + ' ' + qn.expected.unit) : '';
  const rn = qn ? eng.gradeAnswer(qn, ans) : null;
  check('engine.numeric-roundtrip', rn && rn.ok && rn.correct, JSON.stringify(rn && { ok: rn.ok, correct: rn.correct, ans }));
  const cid = CONCEPTS[0] && CONCEPTS[0].id;
  const qc = eng.nextQuestion({ level: 'university', topic: 'all', difficulty: 1, templateId: cid });
  const rc = qc ? eng.gradeAnswer(qc, qc.answerKey) : null;
  check('engine.concept-roundtrip', rc && rc.ok && rc.correct, JSON.stringify(rc && { ok: rc.ok, correct: rc.correct }));
  const der = rc && rc.derivation ? rc.derivation : {};
  check('derivation.concept-why-key', der.whyKey === (qc && qc.whyKey) && typeof der.whyKey === 'string', der.whyKey);
  check('derivation.concept-no-duplicate-step', Array.isArray(der.steps) && der.steps.length === 0, JSON.stringify(der.steps));
} catch (err) {
  out.push({ name: 'probe.fatal', ok: false, detail: String(err && err.stack ? err.stack : err) });
}
console.log('__RESULT__' + JSON.stringify(out));
"""


def main():
    node = shutil.which("node")
    if not node:
        record(False, "env.node", "node executable not found")
        return 1
    env = dict(os.environ)
    env["RS_TEST_ROOT"] = str(ROOT)
    env["PYTHONUTF8"] = "1"
    try:
        proc = subprocess.run(
            [node, "--input-type=module", "-e", NODE_PROBE], cwd=str(ROOT), env=env,
            capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=120,
        )
    except Exception as exc:  # noqa: BLE001
        record(False, "node.probe", f"run error: {exc}")
        return 1
    line = next((x for x in proc.stdout.splitlines() if x.startswith("__RESULT__")), "")
    if proc.returncode != 0 or not line:
        record(False, "node.probe", f"rc={proc.returncode} out={(proc.stdout or proc.stderr)[-300:]}")
    else:
        for item in json.loads(line[len("__RESULT__"):]):
            record(item["ok"], item["name"], item["detail"])
    for rel in (
        "static/js/quiz-engine.js",
        "static/js/quiz-engine-build.js",
        "static/js/quiz-parser-eval.js",
        "static/js/quiz-engine-grade.js",
        "static/js/quiz-ui-view.js",
    ):
        lines = len((ROOT / rel).read_text(encoding="utf-8").splitlines())
        record(lines <= 285, "loc." + rel, f"lines={lines}")
    eq = (ROOT / "static/js/equations-data.js").read_text(encoding="utf-8").splitlines()[0]
    record("30 symbols" in eq, "equations.comment", eq[:80])
    view = (ROOT / "static/js/quiz-ui-view.js").read_text(encoding="utf-8")
    marker = "export function repaint(q, res) {"
    repaint = view[view.index(marker):] if marker in view else ""
    record("input.value = draft" in repaint and "radio.checked = true" in repaint, "repaint.preserves-draft", "M-07")
    fails = RESULTS.count(False)
    print(f"SUMMARY pass={RESULTS.count(True)} fail={fails}", flush=True)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
