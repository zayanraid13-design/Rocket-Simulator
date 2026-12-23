#!/usr/bin/env python3
"""Unit and browser gate for Rocket Simulator Slice 4B (procedural quiz).

Serves the project root on an ephemeral 127.0.0.1 port with explicit .wasm MIME and the locked
headers parsed from `_headers`. Runs Node unit assertions on quiz-parser.js and quiz-engine.js,
then a Playwright browser gate on questions.html (Python Playwright preferred, Node fallback).
Reports PASS, FAIL or BLOCKED per assertion. Exit 0 only when every assertion passes.
"""

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import urllib.error
import urllib.request
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
JS_DIR = ROOT / "static" / "js"
HEADERS_FILE = ROOT / "_headers"
HEADERS = {}
RESULTS = []
LOCALE_INFO = {"keys": [], "feedback": {}}

CSP_HOOK = """
window.__rsCspViolations = [];
document.addEventListener('securitypolicyviolation', (e) => {
  window.__rsCspViolations.push((e.violatedDirective || '') + ' ' + (e.blockedURI || ''));
});
"""

LEVELS = ["ks3", "gcse-foundation", "gcse-higher", "a-level", "university"]
LEVEL_TOPICS = {
    "ks3": ["motion", "forces", "energy", "ratio"],
    "gcse-foundation": ["motion", "forces", "energy", "rocket"],
    "gcse-higher": ["motion", "forces", "energy", "orbits"],
    "a-level": ["mechanics", "orbits", "rocket", "atmosphere"],
    "university": ["propulsion", "orbits", "atmosphere", "stability"],
}
ALL_TOPICS = sorted({t for items in LEVEL_TOPICS.values() for t in items})
TEMPLATE_TAGS = {
    "speed_avg": [["ks3", "motion"], ["gcse-foundation", "motion"], ["gcse-higher", "motion"]],
    "distance_from_speed": [["ks3", "motion"]],
    "weight_gravity": [["ks3", "forces"], ["gcse-foundation", "forces"], ["gcse-higher", "forces"]],
    "resultant_force": [["ks3", "forces"], ["gcse-foundation", "forces"]],
    "kinetic_energy": [["ks3", "energy"], ["gcse-foundation", "energy"], ["gcse-higher", "energy"]],
    "gpe_calc": [["ks3", "energy"]],
    "ratio_mixture": [["ks3", "ratio"]],
    "scale_model": [["ks3", "ratio"]],
    "thrust_force": [["gcse-foundation", "forces"], ["gcse-higher", "forces"]],
    "work_done": [["gcse-foundation", "energy"]],
    "unit_speed_convert": [["gcse-foundation", "motion"]],
    "pressure_force_area": [["gcse-foundation", "forces"]],
    "suvat_velocity": [["gcse-higher", "motion"]],
    "momentum_collision": [["gcse-higher", "forces"]],
    "power_energy_time": [["gcse-higher", "energy"]],
    "orbital_period": [["gcse-higher", "orbits"], ["a-level", "orbits"]],
    "suvat_displacement": [["a-level", "mechanics"]],
    "projectile_range": [["a-level", "mechanics"]],
    "circular_orbit_speed": [["a-level", "orbits"]],
    "gravity_force": [["a-level", "orbits"]],
    "hohmann_delta_v": [["a-level", "orbits"], ["university", "orbits"]],
    "kepler_period": [["a-level", "orbits"], ["university", "orbits"]],
    "us76_scale_height": [["a-level", "atmosphere"], ["university", "atmosphere"]],
    "tsiolkovsky_dv": [["university", "propulsion"]],
    "staging_dv": [["university", "propulsion"]],
    "isp_mass_flow": [["university", "propulsion"]],
    "vis_viva_speed": [["university", "orbits"]],
    "static_margin": [["university", "stability"]],
    "quaternion_rotation": [["university", "stability"]],
    "heat_flux": [["university", "atmosphere"]],
    "j2_nodal_rate": [["university", "orbits"]],
    "nozzle_thrust": [["university", "propulsion"]],
}
CONCEPT_TAGS = {
    "concept_newton_third": [["ks3", "forces"], ["gcse-foundation", "forces"], ["gcse-higher", "forces"]],
    "concept_energy_transfer": [["ks3", "energy"], ["gcse-foundation", "energy"], ["gcse-higher", "energy"]],
    "concept_mass_weight": [["ks3", "forces"], ["gcse-foundation", "forces"]],
    "concept_thrust_direction": [["gcse-foundation", "rocket"], ["gcse-higher", "forces"]],
    "concept_orbit_fall": [["gcse-higher", "orbits"], ["a-level", "orbits"]],
    "concept_tsiolkovsky_massratio": [["a-level", "rocket"], ["university", "propulsion"]],
    "concept_maxq_altitude": [["a-level", "atmosphere"], ["university", "atmosphere"]],
    "concept_static_margin_sign": [["university", "stability"]],
}

STATIC_UI_KEYS = [
    "quiz.pageTitle", "quiz.title", "quiz.lead", "quiz.level.label", "quiz.topic.label",
    "quiz.difficulty.label", "quiz.level.all", "quiz.level.ks3", "quiz.level.gcse-foundation",
    "quiz.level.gcse-higher", "quiz.level.a-level", "quiz.level.university", "quiz.topic.all",
    "quiz.topic.ks3.motion", "quiz.topic.ks3.forces", "quiz.topic.ks3.energy", "quiz.topic.ks3.ratio",
    "quiz.topic.gcse-foundation.motion", "quiz.topic.gcse-foundation.forces",
    "quiz.topic.gcse-foundation.energy", "quiz.topic.gcse-foundation.rocket",
    "quiz.topic.gcse-higher.motion", "quiz.topic.gcse-higher.forces",
    "quiz.topic.gcse-higher.energy", "quiz.topic.gcse-higher.orbits",
    "quiz.topic.a-level.mechanics", "quiz.topic.a-level.orbits", "quiz.topic.a-level.rocket",
    "quiz.topic.a-level.atmosphere", "quiz.topic.university.propulsion", "quiz.topic.university.orbits",
    "quiz.topic.university.atmosphere", "quiz.topic.university.stability",
    "quiz.difficulty.1", "quiz.difficulty.2", "quiz.difficulty.3", "quiz.teachers.title",
    "quiz.teachers.lead", "quiz.teachers.useLevel", "quiz.question.title", "quiz.kind.numeric",
    "quiz.kind.concept", "quiz.meta.level", "quiz.meta.topic", "quiz.meta.difficulty",
    "quiz.answer.label", "quiz.answer.placeholder", "quiz.choices.legend", "quiz.actions.submit",
    "quiz.actions.hint", "quiz.actions.next", "quiz.actions.reset", "quiz.palette.label",
    "quiz.palette.insert", "quiz.format.round", "quiz.format.unit", "quiz.hint.label",
    "quiz.feedback.correct", "quiz.feedback.magnitude", "quiz.feedback.invalid", "quiz.feedback.unit",
    "quiz.feedback.answer", "quiz.derive.title", "quiz.derive.final", "quiz.derive.colStep",
    "quiz.derive.colExpr", "quiz.derive.colResult", "quiz.derive.why", "quiz.stats.title",
    "quiz.stats.score", "quiz.stats.streak", "quiz.stats.attempts", "quiz.stats.accuracy",
    "quiz.stats.scoreValue", "quiz.stats.streakValue", "quiz.stats.accuracyValue",
    "quiz.announce.new", "quiz.announce.correct", "quiz.announce.wrong", "quiz.announce.invalid",
    "quiz.empty",
]
FROZEN_IDS = [
    "quizLevelFilter", "quizTopicFilter", "quizPrompt", "quizSymbolPalette", "quizAnswerInput",
    "quizSubmitBtn", "quizHintBtn", "quizNextBtn", "quizFeedback", "quizDerivation", "quizScore",
    "quizStreak", "equationsBtn", "equationsDrawer", "liveRegion",
]
PALETTE_SYMBOLS = ["Δ", "Isp", "μ", "π", "√", "×10^", "°"]


def record(status, aid, detail):
    detail = " ".join(str(detail).split())
    RESULTS.append((status, aid, detail))
    print(f"{status} {aid} {detail}", flush=True)


def parse_headers():
    if not HEADERS_FILE.exists():
        return {}
    out = {}
    for line in HEADERS_FILE.read_text(encoding="utf-8").splitlines():
        if line.startswith((" ", "\t")) and ":" in line:
            name, value = line.strip().split(":", 1)
            out[name.strip()] = value.strip()
    return out


class GateServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


class GateHandler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".wasm": "application/wasm",
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".json": "application/json",
        ".css": "text/css",
        ".svg": "image/svg+xml",
        ".html": "text/html",
        ".png": "image/png",
    }

    def log_message(self, fmt, *args):
        return

    def end_headers(self):
        for name, value in HEADERS.items():
            self.send_header(name, value)
        super().end_headers()


def start_server():
    handler = partial(GateHandler, directory=str(ROOT))
    server = GateServer(("127.0.0.1", 0), handler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, port, thread


def header_problems(got_headers):
    got = {str(k).lower(): str(v) for k, v in got_headers.items()}
    problems = []
    for name, want in HEADERS.items():
        val = got.get(name.lower())
        if val is None:
            problems.append("missing " + name)
        elif val.strip() != want.strip():
            problems.append("mismatch " + name)
    return problems


def fetch_url(url):
    try:
        with urllib.request.urlopen(url, timeout=15) as resp:
            body = resp.read()
            return resp.status, dict(resp.headers), len(body)
    except urllib.error.HTTPError as exc:
        return exc.code, dict(exc.headers or {}), 0
    except Exception as exc:  # noqa: BLE001
        return 0, {"error": str(exc)}, 0


NODE_UNIT_JS = r'''
import { pathToFileURL } from 'node:url';

const JS_DIR = __JS_DIR__;
const LEVELS = __LEVELS__;
const LEVEL_TOPICS = __LEVEL_TOPICS__;
const TEMPLATE_TAGS = __TEMPLATE_TAGS__;
const CONCEPT_TAGS = __CONCEPT_TAGS__;
const STATIC_KEYS = __STATIC_KEYS__;

const mode = process.argv[2] || 'unit';
const importJs = (file) => import(pathToFileURL(JS_DIR + '/' + file).href);
const sig = (q) => JSON.stringify([q.kind, q.templateId || q.conceptId, q.promptKey, q.promptVars || null, q.expected ? q.expected.value : null, q.expected ? q.expected.unit : null, q.options ? q.options.map((o) => o.textKey).join('|') : null]);
const checks = [];
const uniq = (arr) => Array.from(new Set(arr));
function check(name, ok, detail) {
  checks.push({ name, ok: !!ok, detail: String(detail === undefined ? '' : detail).slice(0, 700) });
}
function failList(label, list) { check(label, list.length === 0, list.length ? list.slice(0, 8).join('; ') : 'ok'); }

async function main() {
  if (mode === 'sigs') {
    const seed = JSON.parse(process.env.RS_SEED_JSON || '42');
    const count = Math.max(1, parseInt(process.env.RS_COUNT || '20', 10));
    const { createQuizEngine } = await importJs('quiz-engine.js');
    const eng = createQuizEngine(seed);
    const out = [];
    for (let i = 0; i < count; i += 1) out.push(sig(eng.nextQuestion({ level: 'all', topic: 'all', difficulty: 1 })));
    console.log('__SIGS__' + JSON.stringify(out));
    return;
  }
  let enQuiz = null;
  try {
    const mod = await importJs('locales/en.js');
    enQuiz = mod.default || mod.enQuiz || mod.en || {};
  } catch (err) {
    enQuiz = null;
  }
  check('locale.export', !!enQuiz && Object.keys(enQuiz).length > 0, enQuiz ? Object.keys(enQuiz).length + ' keys' : 'missing locales/en.js');
  if (enQuiz) {
    const missingStatic = STATIC_KEYS.filter((k) => typeof enQuiz[k] !== 'string' || !enQuiz[k].trim());
    failList('locale.static-keys', missingStatic.map((k) => 'missing ' + k));
    const missingTpl = [];
    for (const id of Object.keys(TEMPLATE_TAGS)) {
      for (const suffix of ['prompt', 'hint', 'derive1', 'derive2']) {
        const k = 'quiz.tpl.' + id + '.' + suffix;
        if (typeof enQuiz[k] !== 'string' || !enQuiz[k].trim()) missingTpl.push(k);
      }
    }
    for (const id of Object.keys(CONCEPT_TAGS)) {
      for (const suffix of ['prompt', 'optA', 'optB', 'optC', 'why']) {
        const k = 'quiz.concept.' + id + '.' + suffix;
        if (typeof enQuiz[k] !== 'string' || !enQuiz[k].trim()) missingTpl.push(k);
      }
    }
    failList('locale.template-concept-keys', missingTpl.map((k) => 'missing ' + k));
    check('locale.invalid-message', enQuiz['quiz.feedback.invalid'] === 'Check formatting/units and try again', JSON.stringify(enQuiz['quiz.feedback.invalid']));
  }
  let DECL = {};
  try {
    const tm = await importJs('quiz-templates.js');
    const num = tm.NUMERIC_TEMPLATES || [];
    const con = tm.CONCEPTS || [];
    const tIssues = [];
    if (num.length !== 32) tIssues.push('numeric count ' + num.length);
    if (con.length !== 8) tIssues.push('concept count ' + con.length);
    for (const id of Object.keys(TEMPLATE_TAGS)) if (!num.some((t) => t.id === id)) tIssues.push('missing numeric ' + id);
    for (const id of Object.keys(CONCEPT_TAGS)) if (!con.some((t) => t.id === id)) tIssues.push('missing concept ' + id);
    const scanTags = (item, planTable) => {
      const pairs = (item.tags || []).map((x) => [x.level, x.topic]);
      if (!pairs.length) tIssues.push(item.id + ' no tags');
      for (const [lv, tp] of pairs) {
        if (!LEVELS.includes(lv) || !LEVEL_TOPICS[lv] || !LEVEL_TOPICS[lv].includes(tp)) tIssues.push(item.id + ' bad tag ' + lv + '/' + tp);
      }
      const plan = planTable[item.id] || [];
      for (const [lv, tp] of plan) if (!pairs.some((p) => p[0] === lv && p[1] === tp)) tIssues.push(item.id + ' missing plan tag ' + lv + '/' + tp);
      DECL[item.id] = pairs;
    };
    for (const item of num) scanTags(item, TEMPLATE_TAGS);
    for (const item of con) scanTags(item, CONCEPT_TAGS);
    for (const level of LEVELS) {
      if (!num.some((item) => (item.tags || []).some((x) => x.level === level))) tIssues.push('no numeric at ' + level);
      if (!con.some((item) => (item.tags || []).some((x) => x.level === level))) tIssues.push('no concept at ' + level);
    }
    check('templates.declared-tags', tIssues.length === 0, tIssues.slice(0, 8).join('; ') || '32 numeric, 8 concepts');
  } catch (err) {
    check('templates.declared-tags', false, 'import failed: ' + err.message);
  }
  if (!Object.keys(DECL).length) DECL = Object.assign({}, TEMPLATE_TAGS, CONCEPT_TAGS);

  let P = null;
  try {
    const mod = await importJs('quiz-parser.js');
    check('parser.export', typeof mod.parseStudentAnswer === 'function', typeof mod.parseStudentAnswer);
    P = mod.parseStudentAnswer;
  } catch (err) {
    check('parser.export', false, 'import failed: ' + err.message);
  }
  if (P) {
    const validCode = (r) => r && r.ok === true && Number.isFinite(r.value) && Number.isFinite(r.siValue) && typeof r.unit === 'string' && r.unit.length > 0 && r.errorCode === null;
    const validFail = (r) => r && r.ok === false && r.value === null && r.siValue === null && r.unit === null && ['syntax', 'unknown-unit', 'unit-mismatch', 'range'].includes(r.errorCode);
    const accepts = [
      ['plain', '7.784', '1', 7.784], ['fraction', '3/10', '1', 0.3], ['frac macro', '\\frac{3}{10}', '1', 0.3],
      ['sci caret', '3 × 10^4', '1', 30000], ['two pi', '2π', '1', 2 * Math.PI], ['sqrt', '√9', '1', 3],
      ['2 sqrt', '2sqrt(9)', '1', 6], ['percent', '50%', '1', 0.5], ['right power', '2^3^2', '1', 512],
      ['comma thousands', '1,234.5', '1', 1234.5], ['sci e', '1.2e4', '1', 12000], ['sci x', '1.2 x 10^4', '1', 12000],
      ['sci times', '1.2 × 10^4', '1', 12000], ['sci star', '1.2*10^4', '1', 12000], ['sci neg', '1.2e-3', '1', 0.0012],
      ['unicode minus', '−2.5', '1', -2.5], ['arabic digits', '٣٠', '1', 30],
      ['m/s', '7.784 m/s', 'm/s', 7.784], ['m s^-1', '7.784 m s^-1', 'm/s', 7.784], ['sup minus', '7.784 m s⁻¹', 'm/s', 7.784],
      ['ms alias', '7.784 ms^-1', 'm/s', 7.784], ['dot unit', '7.784 m·s⁻¹', 'm/s', 7.784], ['tight km/s', '3.8km/s', 'm/s', 3800],
      ['km s^-1', '3.8 km s^-1', 'm/s', 3800], ['comma m/s', '7,784 m/s', 'm/s', 7784], ['kPa to Pa', '35 kPa', 'Pa', 35000],
      ['kN/m^2', '35 kN/m^2', 'Pa', 35000], ['min', '2.5 min', 's', 150], ['ms', '3.8 ms', 's', 0.0038],
      ['g to kg', '12 g', 'kg', 0.012], ['MN', '2.5 MN', 'N', 2500000], ['MPa', '8 MPa', 'Pa', 8000000],
      ['cm', '50 cm', 'm', 0.5], ['mg', '2 mg', 'kg', 0.000002], ['GHz', '1.5 GHz', 'Hz', 1500000000],
      ['u prefix', '5 µm', 'm', 0.000005], ['mu prefix', '5 μm', 'm', 0.000005], ['m/s2', '9.8 m/s2', 'm/s^2', 9.8],
      ['m/s²', '9.8 m/s²', 'm/s^2', 9.8], ['m/s^2', '9.8 m/s^2', 'm/s^2', 9.8], ['density unit', '1.225 kg/m^3', 'kg/m^3', 1.225],
      ['momentum unit', '4200 kg m/s', 'kg*m/s', 4200], ['newton', '26000 N', 'N', 26000], ['kN', '26 kN', 'N', 26000],
      ['kPa expected', '35 kPa', 'kPa', 35000], ['MPa expected', '3.5 MPa', 'MPa', 3500000],
      ['deg expected', '90 deg', 'deg', Math.PI / 2], ['degree symbol', '180°', 'rad', Math.PI],
      ['rad to deg expected', 'π/2 rad', 'deg', Math.PI / 2], ['bare deg', '90', 'deg', Math.PI / 2],
      ['dimensionless deg', '180 deg', '1', Math.PI], ['sci with unit', '1.2e4 m', 'm', 12000],
      ['trim whitespace', '  3.8 km/s  ', 'm/s', 3800], ['percent ratio', '30%', '1', 0.3],
    ];
    const badAccept = [];
    for (const [label, raw, unit, want] of accepts) {
      let r = null;
      try { r = P(raw, unit); } catch (err) { badAccept.push(label + ' threw ' + err.message); continue; }
      if (!validCode(r) || Math.abs(r.siValue - want) > Math.max(1e-6, Math.abs(want) * 1e-4)) {
        badAccept.push(label + ' got ' + JSON.stringify(r) + ' want si=' + want);
      }
    }
    failList('parser.accepts', badAccept);
    const rejects = [
      ['malformed comma', '2,5', '1', ['syntax']], ['bad group comma', '7,78 m/s', 'm/s', ['syntax']],
      ['abc', 'abc', '1', ['syntax']], ['trailing op', '3 +', '1', ['syntax']], ['unbalanced', '(2+3', '1', ['syntax']],
      ['double dot', '2..5', '1', ['syntax']], ['bad caret unit', '7.784 m/s^', 'm/s', ['syntax']],
      ['bare unit', 'm/s', 'm/s', ['syntax']], ['delta equals', 'Δv = 3.8 km/s', 'm/s', ['syntax', 'unknown-unit', 'unit-mismatch']],
      ['empty', '   ', '1', ['syntax']], ['too long', '1'.repeat(257), '1', ['syntax']],
      ['control char', '3\u0007', '1', ['syntax']], ['non string', 123, '1', ['syntax']],
      ['m s-1 no caret', '7.784 m s-1', 'm/s', ['syntax', 'unknown-unit']],
      ['unit addition', '7.784 m/s + 3', 'm/s', ['syntax', 'unit-mismatch', 'unknown-unit']],
      ['Km case', '3.8 Km/s', 'm/s', ['unknown-unit']], ['unknown unit', '35 kN/zz', 'Pa', ['unknown-unit']],
      ['wrong dimension', '7.784 kg m/s', 'm/s', ['unit-mismatch']], ['missing unit', '7.784', 'm/s', ['unit-mismatch']],
      ['missing N unit', '42', 'N', ['unit-mismatch']], ['wrong unit', '35 kPa', 'm/s', ['unit-mismatch']],
      ['overflow', '1e999', '1', ['range']], ['divide zero', '1/0', '1', ['range']],
      ['sqrt negative', 'sqrt(-1)', '1', ['range']], ['zero negative power', '0^-1', '1', ['range']],
      ['exponent limit', '2^65', '1', ['range']],
    ];
    const badReject = [];
    for (const [label, raw, unit, codes] of rejects) {
      let r = null;
      try { r = P(raw, unit); } catch (err) { badReject.push(label + ' threw ' + err.message); continue; }
      if (!validFail(r) || !codes.includes(r.errorCode)) badReject.push(label + ' got ' + JSON.stringify(r) + ' want ' + codes.join('/'));
    }
    failList('parser.rejects', badReject);
    const codeOf = (raw, unit) => { try { return P(raw, unit).errorCode; } catch (err) { return 'throw'; } };
    const c1 = codeOf('abc', '1'); const c2 = codeOf('3.8 Km/s', 'm/s'); const c3 = codeOf('7.784 kg m/s', 'm/s'); const c4 = codeOf('1/0', '1');
    check('parser.error-codes-distinct', c1 === 'syntax' && c2 === 'unknown-unit' && c3 === 'unit-mismatch' && c4 === 'range', [c1, c2, c3, c4].join(','));
  }

  let createQuizEngine = null;
  try {
    const mod = await importJs('quiz-engine.js');
    createQuizEngine = mod.createQuizEngine;
    check('engine.export', typeof createQuizEngine === 'function', typeof createQuizEngine);
  } catch (err) {
    check('engine.export', false, 'import failed: ' + err.message);
  }
  if (typeof createQuizEngine !== 'function') {
    console.log('__RESULT__' + JSON.stringify(checks));
    return;
  }
  const ph = (text) => Array.from(String(text || '').matchAll(/\{(\w+)\}/g)).map((m) => m[1]);
  function varIssues(prefix, key, vars) {
    if (!enQuiz) return [];
    const text = enQuiz[key];
    if (typeof text !== 'string') return [prefix + ' missing locale ' + key];
    const need = ph(text);
    const have = vars && typeof vars === 'object' ? Object.keys(vars) : [];
    const missing = need.filter((n) => !have.includes(n));
    return missing.length ? [prefix + ' missing vars {' + missing.join(',') + '} for ' + key] : [];
  }
  function questionIssues(q, label) {
    const out = [];
    if (!q || typeof q !== 'object') return [label + ' null question'];
    if (q.kind === 'numeric') {
      if (!q.promptKey || !q.hintKey || !q.formatKey || !q.derive1Key || !q.derive2Key || !q.finalKey) out.push(label + ' missing keys');
      if (enQuiz) {
        out.push(...varIssues(label + '.prompt', q.promptKey, q.promptVars));
        out.push(...varIssues(label + '.hint', q.hintKey, q.hintVars));
        out.push(...varIssues(label + '.format', q.formatKey, q.formatVars));
        out.push(...varIssues(label + '.derive1', q.derive1Key, q.derive1Vars));
        out.push(...varIssues(label + '.derive2', q.derive2Key, q.derive2Vars));
        out.push(...varIssues(label + '.final', q.finalKey, q.finalVars));
      }
      const e = q.expected;
      if (!e || !Number.isFinite(e.value) || !Number.isFinite(e.siValue) || typeof e.unit !== 'string' || !e.unit || typeof e.display !== 'string' || !e.display) out.push(label + ' bad expected ' + JSON.stringify(e));
      const t = q.tolerance;
      if (!t || !['rel', 'sf', 'abs'].includes(t.mode)) out.push(label + ' bad tolerance ' + JSON.stringify(t));
    } else if (q.kind === 'concept') {
      if (!q.promptKey) out.push(label + ' missing promptKey');
      if (enQuiz) out.push(...varIssues(label + '.prompt', q.promptKey, q.promptVars));
      if (q.hintKey && enQuiz) out.push(...varIssues(label + '.hint', q.hintKey, q.hintVars));
      if (q.formatKey && enQuiz) out.push(...varIssues(label + '.format', q.formatKey, q.formatVars));
      if (q.derive1Key && enQuiz) out.push(...varIssues(label + '.derive1', q.derive1Key, q.derive1Vars));
      if (q.derive2Key && enQuiz) out.push(...varIssues(label + '.derive2', q.derive2Key, q.derive2Vars));
      if (!Array.isArray(q.options) || q.options.length !== 3) out.push(label + ' options ' + JSON.stringify(q.options));
      else {
        const keys = q.options.map((o) => o.key).join('');
        if (keys !== 'ABC') out.push(label + ' option keys ' + keys);
        for (const o of q.options) if (enQuiz && (typeof enQuiz[o.textKey] !== 'string' || !enQuiz[o.textKey])) out.push(label + ' option key ' + o.textKey);
      }
      if (!['A', 'B', 'C'].includes(q.answerKey)) out.push(label + ' answerKey ' + q.answerKey);
    } else out.push(label + ' kind ' + q.kind);
    return out;
  }
  const numericAnswer = (q) => (q.expected.unit === '1' ? String(q.expected.value) : String(q.expected.value) + ' ' + q.expected.unit);
  const wrongNumericAnswer = (q) => {
    const w = String(Math.abs(Number(q.expected.value)) + 98765.4321);
    return q.expected.unit === '1' ? w : w + ' ' + q.expected.unit;
  };
  const api = createQuizEngine(12345);
  check('engine.api', api && ['nextQuestion', 'gradeAnswer', 'getStats', 'resetSession'].every((m) => typeof api[m] === 'function'), api ? Object.keys(api).join(',') : 'null');

  try {
    const e1 = createQuizEngine(424242);
    const e2 = createQuizEngine(424242);
    const e3 = createQuizEngine(424243);
    const l1 = []; const l2 = []; const l3 = [];
    for (let i = 0; i < 20; i += 1) {
      const f = { level: 'all', topic: 'all', difficulty: 1 };
      l1.push(sig(e1.nextQuestion(f))); l2.push(sig(e2.nextQuestion(f))); l3.push(sig(e3.nextQuestion(f)));
    }
    check('engine.determinism', l1.join('|') === l2.join('|') && l1.join('|') !== l3.join('|'), 'same=' + (l1.join('|') === l2.join('|')) + ' diff=' + (l1.join('|') !== l3.join('|')));
  } catch (err) { check('engine.determinism', false, err.message); }

  const forcedIssues = [];
  const gradeIssues = [];
  const envIssues = [];
  let forcedCount = 0;
  let seedCounter = 1000;
  for (const id of Object.keys(TEMPLATE_TAGS)) {
    for (const level of LEVELS) {
      seedCounter += 1;
      try {
        const eng = createQuizEngine(seedCounter);
        const q = eng.nextQuestion({ level, topic: 'all', difficulty: 1, templateId: id });
        forcedCount += 1;
        if (!q || q.kind !== 'numeric' || q.templateId !== id || q.level !== level) {
          forcedIssues.push(id + '@' + level + ' got ' + JSON.stringify(q && { kind: q.kind, templateId: q.templateId, level: q.level }));
          continue;
        }
        envIssues.push(...questionIssues(q, id + '@' + level));
        const good = eng.gradeAnswer(q, numericAnswer(q));
        if (!good || !good.ok || !good.correct || good.errorCode !== 'none' || good.feedbackKey !== 'quiz.feedback.correct' || !good.stats || good.stats.attempts !== 1 || good.stats.correct !== 1 || good.stats.streak !== 1 || !good.derivation || !Array.isArray(good.derivation.steps) || good.derivation.steps.length < 2 || good.derivation.finalKey !== q.finalKey) {
          gradeIssues.push(id + '@' + level + ' correct ' + JSON.stringify(good && { ok: good.ok, correct: good.correct, errorCode: good.errorCode, stats: good.stats }));
          continue;
        }
        const eWrong = createQuizEngine(seedCounter);
        const q2 = eWrong.nextQuestion({ level, topic: 'all', difficulty: 1, templateId: id });
        const wrong = eWrong.gradeAnswer(q2, wrongNumericAnswer(q2));
        if (!wrong || !wrong.ok || wrong.correct !== false || wrong.errorCode !== 'magnitude' || wrong.feedbackKey !== 'quiz.feedback.magnitude' || wrong.stats.attempts !== 1 || wrong.stats.correct !== 0 || wrong.stats.streak !== 0 || !wrong.derivation) {
          gradeIssues.push(id + '@' + level + ' wrong ' + JSON.stringify(wrong && { ok: wrong.ok, correct: wrong.correct, errorCode: wrong.errorCode, stats: wrong.stats }));
          continue;
        }
        const eBad = createQuizEngine(seedCounter);
        const q3 = eBad.nextQuestion({ level, topic: 'all', difficulty: 1, templateId: id });
        const before = JSON.stringify(eBad.getStats());
        const bad = eBad.gradeAnswer(q3, 'abc $$');
        const after = JSON.stringify(eBad.getStats());
        if (!bad || bad.ok !== false || bad.correct !== false || bad.errorCode !== 'syntax' || bad.expected !== null || bad.derivation !== null || bad.feedbackKey !== 'quiz.feedback.invalid' || before !== after || bad.stats.attempts !== 0) {
          gradeIssues.push(id + '@' + level + ' invalid ' + JSON.stringify(bad && { ok: bad.ok, errorCode: bad.errorCode, exp: bad.expected, stats: bad.stats }));
        }
      } catch (err) { forcedIssues.push(id + '@' + level + ' threw ' + err.message); }
    }
  }
  check('engine.forced-numeric', forcedIssues.length === 0 && forcedCount === Object.keys(TEMPLATE_TAGS).length * LEVELS.length, forcedCount + ' forced; ' + (forcedIssues.slice(0, 6).join('; ') || 'ok'));
  check('engine.forced-numeric-vars', envIssues.length === 0, envIssues.slice(0, 8).join('; ') || 'ok');
  check('engine.forced-numeric-grading', gradeIssues.length === 0, gradeIssues.slice(0, 8).join('; ') || 'ok');

  const conceptIssues = [];
  const conceptGradeIssues = [];
  const conceptVars = [];
  let conceptCount = 0;
  for (const id of Object.keys(CONCEPT_TAGS)) {
    for (const level of LEVELS) {
      seedCounter += 1;
      try {
        const eng = createQuizEngine(seedCounter);
        const q = eng.nextQuestion({ level, topic: 'all', difficulty: 1, templateId: id });
        conceptCount += 1;
        if (!q || q.kind !== 'concept' || q.conceptId !== id || q.level !== level) {
          conceptIssues.push(id + '@' + level + ' got ' + JSON.stringify(q && { kind: q.kind, conceptId: q.conceptId, level: q.level }));
          continue;
        }
        conceptVars.push(...questionIssues(q, id + '@' + level));
        const good = eng.gradeAnswer(q, q.answerKey);
        const dWhyKey = good && good.derivation ? (good.derivation.whyKey || (good.derivation.steps && good.derivation.steps[0] && good.derivation.steps[0].key)) : null;
        const dWhyVars = good && good.derivation ? (good.derivation.whyKey ? good.derivation.whyVars : (good.derivation.steps && good.derivation.steps[0] && good.derivation.steps[0].vars)) : null;
        if (!good || !good.ok || !good.correct || good.errorCode !== 'none' || good.feedbackKey !== 'quiz.feedback.correct' || good.stats.attempts !== 1 || good.stats.correct !== 1 || good.stats.streak !== 1 || !good.derivation || !dWhyKey || !enQuiz?.[dWhyKey]) {
          conceptGradeIssues.push(id + '@' + level + ' correct ' + JSON.stringify(good && { ok: good.ok, correct: good.correct, errorCode: good.errorCode, stats: good.stats, why: dWhyKey }));
          continue;
        }
        conceptVars.push(...varIssues(id + '@' + level + '.why', dWhyKey, dWhyVars));
        const eWrong = createQuizEngine(seedCounter);
        const q2 = eWrong.nextQuestion({ level, topic: 'all', difficulty: 1, templateId: id });
        const wrongKey = ['A', 'B', 'C'].find((k) => k !== q2.answerKey);
        const wrong = eWrong.gradeAnswer(q2, wrongKey);
        if (!wrong || !wrong.ok || wrong.correct !== false || wrong.errorCode !== 'magnitude' || wrong.feedbackKey !== 'quiz.feedback.magnitude' || wrong.stats.attempts !== 1 || wrong.stats.correct !== 0 || wrong.stats.streak !== 0 || !wrong.derivation) {
          conceptGradeIssues.push(id + '@' + level + ' wrong ' + JSON.stringify(wrong && { ok: wrong.ok, correct: wrong.correct, errorCode: wrong.errorCode, stats: wrong.stats }));
          continue;
        }
        const eBad = createQuizEngine(seedCounter);
        const q3 = eBad.nextQuestion({ level, topic: 'all', difficulty: 1, templateId: id });
        const bad = eBad.gradeAnswer(q3, 'D');
        if (!bad || bad.ok !== false || bad.correct !== false || bad.errorCode !== 'syntax' || bad.expected !== null || bad.derivation !== null || bad.feedbackKey !== 'quiz.feedback.invalid' || bad.stats.attempts !== 0 || bad.stats.streak !== 0) {
          conceptGradeIssues.push(id + '@' + level + ' invalid ' + JSON.stringify(bad && { ok: bad.ok, errorCode: bad.errorCode, stats: bad.stats }));
        }
      } catch (err) { conceptIssues.push(id + '@' + level + ' threw ' + err.message); }
    }
  }
  check('engine.forced-concepts', conceptIssues.length === 0 && conceptCount === Object.keys(CONCEPT_TAGS).length * LEVELS.length, conceptCount + ' forced; ' + (conceptIssues.slice(0, 6).join('; ') || 'ok'));
  check('engine.forced-concept-vars', conceptVars.length === 0, conceptVars.slice(0, 8).join('; ') || 'ok');
  check('engine.forced-concept-grading', conceptGradeIssues.length === 0, conceptGradeIssues.slice(0, 8).join('; ') || 'ok');

  const poolIssues = [];
  const poolVars = [];
  const poolDetail = [];
  for (let li = 0; li < LEVELS.length; li += 1) {
    const level = LEVELS[li];
    const allowedTopics = LEVEL_TOPICS[level];
    const taggedTemplates = Object.keys(TEMPLATE_TAGS).filter((id) => (DECL[id] || []).some(([lv]) => lv === level));
    const taggedConcepts = Object.keys(CONCEPT_TAGS).filter((id) => (DECL[id] || []).some(([lv]) => lv === level));
    try {
      const eng = createQuizEngine(700 + li * 17);
      const qs = [];
      for (let i = 0; i < 40; i += 1) qs.push(eng.nextQuestion({ level, topic: 'all', difficulty: 1 }));
      const sigs = qs.map(sig);
      if (new Set(sigs).size !== sigs.length) poolIssues.push(level + ' repeat in 40');
      const conceptN = qs.filter((q) => q.kind === 'concept').length;
      const share = conceptN / 40;
      if (share < 0.10 || share > 0.35) poolIssues.push(level + ' concept share ' + share.toFixed(2));
      const seenT = uniq(qs.filter((q) => q.kind === 'numeric').map((q) => q.templateId));
      const seenC = uniq(qs.filter((q) => q.kind === 'concept').map((q) => q.conceptId));
      for (const q of qs) {
        if (q.level !== level) poolIssues.push(level + ' wrong q.level ' + q.level);
        if (!allowedTopics.includes(q.topic)) poolIssues.push(level + ' wrong topic ' + q.topic);
        if (q.kind === 'numeric') {
          if (!DECL[q.templateId]?.some(([lv, tp]) => lv === level && tp === q.topic)) poolIssues.push(level + ' untagged ' + q.templateId + '/' + q.topic);
        } else if (q.kind === 'concept') {
          if (!DECL[q.conceptId]?.some(([lv, tp]) => lv === level && tp === q.topic)) poolIssues.push(level + ' untagged concept ' + q.conceptId + '/' + q.topic);
        }
        poolVars.push(...questionIssues(q, level + '.' + (q.templateId || q.conceptId)));
      }
      const missT = taggedTemplates.filter((id) => !seenT.includes(id));
      const missC = taggedConcepts.filter((id) => !seenC.includes(id));
      if (missT.length) poolIssues.push(level + ' missing templates ' + missT.join(','));
      if (missC.length) poolIssues.push(level + ' missing concepts ' + missC.join(','));
      poolDetail.push(level + ':n=' + (40 - conceptN) + ',c=' + conceptN);
      const recent = eng.getStats().recent;
      if (!Array.isArray(recent) || recent.length > 64) poolIssues.push(level + ' recent len ' + (recent && recent.length));
    } catch (err) { poolIssues.push(level + ' threw ' + err.message); }
  }
  check('engine.pools-levels', poolIssues.length === 0, poolDetail.join(' ') + ' | ' + (poolIssues.slice(0, 8).join('; ') || 'ok'));
  check('engine.pools-vars', poolVars.length === 0, poolVars.slice(0, 8).join('; ') || 'ok');

  try {
    const eng = createQuizEngine(909);
    const tq = [];
    for (let i = 0; i < 12; i += 1) tq.push(eng.nextQuestion({ level: 'gcse-higher', topic: 'orbits', difficulty: 1 }));
    const badT = tq.filter((q) => q.level !== 'gcse-higher' || q.topic !== 'orbits' || !(DECL[q.templateId] || DECL[q.conceptId])?.some(([lv, tp]) => lv === 'gcse-higher' && tp === 'orbits'));
    check('engine.topic-filter', badT.length === 0 && tq.length === 12, badT.length ? JSON.stringify(badT[0] && { l: badT[0].level, t: badT[0].topic, id: badT[0].templateId || badT[0].conceptId }) : 'ok');
    const fb = createQuizEngine(910);
    const qb1 = fb.nextQuestion({ level: 'bogus', topic: 'all', difficulty: 1 });
    const qb2 = fb.nextQuestion({ level: 'ks3', topic: 'bogus', difficulty: 1 });
    const qb3 = fb.nextQuestion();
    check('engine.filter-fallbacks', !!qb1 && LEVELS.includes(qb1.level) && !!qb2 && qb2.level === 'ks3' && LEVEL_TOPICS.ks3.includes(qb2.topic) && !!qb3 && LEVELS.includes(qb3.level), JSON.stringify([qb1 && qb1.level, qb2 && qb2.level + '/' + qb2.topic, qb3 && qb3.level]));
    const e70 = createQuizEngine(911);
    const sigs70 = [];
    for (let i = 0; i < 70; i += 1) sigs70.push(sig(e70.nextQuestion({ level: 'all', topic: 'all', difficulty: 1 })));
    let dupWin = 0;
    for (let start = 0; start + 64 <= sigs70.length; start += 1) {
      const w = sigs70.slice(start, start + 64);
      if (new Set(w).size !== 64) dupWin += 1;
    }
    const st70 = e70.getStats();
    check('engine.no-repeat-64', dupWin === 0 && st70.recent.length <= 64, 'dupWindows=' + dupWin + ' recent=' + st70.recent.length);
    const eStat = createQuizEngine(912);
    const sq = eStat.nextQuestion({ level: 'ks3', topic: 'all', difficulty: 1 });
    const sq2 = eStat.nextQuestion({ level: 'ks3', topic: 'all', difficulty: 1 });
    const okStat = sq.kind === 'concept' ? eStat.gradeAnswer(sq, sq.answerKey) : eStat.gradeAnswer(sq, numericAnswer(sq));
    const wrongStat = sq2.kind === 'concept' ? eStat.gradeAnswer(sq2, ['A', 'B', 'C'].find((k) => k !== sq2.answerKey)) : eStat.gradeAnswer(sq2, wrongNumericAnswer(sq2));
    const st = eStat.getStats();
    check('engine.stats', okStat.ok && wrongStat.ok && st.attempts === 2 && st.correct === 1 && st.streak === 0 && Math.abs(st.accuracy - 0.5) < 1e-9 && st.last && st.last.level === 'ks3', JSON.stringify({ a: st.attempts, c: st.correct, s: st.streak, acc: st.accuracy, last: st.last }));
    const reset = eStat.resetSession();
    const stR = eStat.getStats();
    check('engine.reset-session', !!reset && stR.attempts === 0 && stR.correct === 0 && stR.streak === 0 && Array.isArray(stR.recent) && stR.recent.length === 0 && (typeof stR.seed === 'string' || typeof stR.seed === 'number'), JSON.stringify({ a: stR.attempts, c: stR.correct, s: stR.streak, recent: stR.recent.length }));
  } catch (err) {
    check('engine.filters-stats', false, 'threw ' + err.message);
  }
  console.log('__RESULT__' + JSON.stringify(checks));
}
main().catch((err) => {
  console.log('__RESULT__' + JSON.stringify([{ name: 'unit.fatal', ok: false, detail: String(err && err.stack ? err.stack : err).slice(0, 700) }]));
});
'''

NODE_STORAGE_JS = r'''
import { pathToFileURL } from 'node:url';
const JS_DIR = __JS_DIR__;
const checks = [];
function check(name, ok, detail) { checks.push({ name, ok: !!ok, detail: String(detail === undefined ? '' : detail).slice(0, 500) }); }
function makeStore(initial) {
  const map = new Map(Object.entries(initial || {}));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}
try {
  const session = makeStore({ 'rs-quiz-session': '{broken json' });
  const local = makeStore({});
  globalThis.window = { sessionStorage: session, localStorage: local, dispatchEvent() {}, addEventListener() {} };
  const { createQuizEngine } = await import(pathToFileURL(JS_DIR + '/quiz-engine.js').href);
  const eng0 = createQuizEngine();
  const q0 = eng0.nextQuestion({ level: 'ks3', topic: 'all', difficulty: 1 });
  const raw0 = session.getItem('rs-quiz-session');
  check('storage.corrupt-recovers', !!q0 && raw0 !== null && raw0 !== '{broken json', raw0 ? raw0.slice(0, 90) : 'null');
  let s0 = null;
  try { s0 = JSON.parse(raw0); } catch (err) { s0 = null; }
  check('storage.session-valid-json', !!s0 && typeof s0 === 'object' && s0.v === 1 && s0.attempts === 0 && s0.correct === 0 && s0.streak === 0, raw0 ? raw0.slice(0, 120) : 'null');
  for (let i = 0; i < 40; i += 1) eng0.nextQuestion({ level: 'all', topic: 'all', difficulty: 1 });
  const raw1 = session.getItem('rs-quiz-session');
  let s1 = null;
  try { s1 = JSON.parse(raw1); } catch (err) { s1 = null; }
  check('storage.session-schema', !!s1 && s1.v === 1 && (typeof s1.seed === 'string' || typeof s1.seed === 'number') && typeof s1.seq === 'number' && typeof s1.filters === 'object' && s1.filters !== null && Array.isArray(s1.recent) && s1.recent.length <= 64, s1 ? Object.keys(s1).join(',') + ' recent=' + s1.recent.length : 'bad');
  check('storage.session-size', typeof raw1 === 'string' && raw1.length <= 4096, raw1 ? raw1.length + ' bytes' : 'null');
  session.setItem('rs-quiz-session', JSON.stringify({ v: 1, seed: 'zz', attempts: -5 }));
  const eng2 = createQuizEngine();
  const q2 = eng2.nextQuestion({ level: 'all', topic: 'all', difficulty: 1 });
  const st2 = eng2.getStats();
  check('storage.invalid-shape-recovers', !!q2 && st2.attempts === 0 && st2.correct === 0 && st2.streak === 0 && (typeof st2.seed === 'string' || typeof st2.seed === 'number'), JSON.stringify({ a: st2.attempts, seed: st2.seed }));
  for (let i = 0; i < 70; i += 1) eng2.nextQuestion({ level: 'all', topic: 'all', difficulty: 1 });
  const raw3 = session.getItem('rs-quiz-session');
  let s3 = null;
  try { s3 = JSON.parse(raw3); } catch (err) { s3 = null; }
  check('storage.recent-cap', !!s3 && Array.isArray(s3.recent) && s3.recent.length <= 64 && typeof raw3 === 'string' && raw3.length <= 4096, s3 ? 'recent=' + s3.recent.length + ' bytes=' + raw3.length : 'bad');
  globalThis.window.sessionStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
  let blockedOk = false;
  let blockedErr = '';
  try {
    const e3 = createQuizEngine(7);
    const qb = e3.nextQuestion({ level: 'ks3', topic: 'all', difficulty: 1 });
    const ans = qb.kind === 'concept' ? qb.answerKey : String(qb.expected.value) + (qb.expected.unit === '1' ? '' : ' ' + qb.expected.unit);
    const gb = e3.gradeAnswer(qb, ans);
    blockedOk = !!qb && gb.ok && gb.correct && gb.stats.attempts === 1;
  } catch (err) { blockedErr = err.message; }
  check('storage.blocked-memory-fallback', blockedOk, blockedErr || 'ok');
} catch (err) {
  check('storage.fatal', false, String(err && err.stack ? err.stack : err).slice(0, 500));
}
console.log('__RESULT__' + JSON.stringify(checks));
'''

NODE_LOCALE_JS = r'''
import { pathToFileURL } from 'node:url';
const JS_DIR = __JS_DIR__;
const files = [
  ['locales/en.js', 'default'],
];
const keys = {};
for (const [file, name] of files) {
  try {
    const mod = await import(pathToFileURL(JS_DIR + '/' + file).href);
    const obj = (mod[name] || Object.values(mod)[0]) || {};
    for (const [k, v] of Object.entries(obj)) if (typeof v === 'string') keys[k] = v;
  } catch (err) { /* missing file reported by unit phase */ }
}
const feedback = {
  invalid: keys['quiz.feedback.invalid'] || '', unit: keys['quiz.feedback.unit'] || '',
  magnitude: keys['quiz.feedback.magnitude'] || '', correct: keys['quiz.feedback.correct'] || '',
};
const tags = { numeric: {}, concept: {} };
try {
  const tm = await import(pathToFileURL(JS_DIR + '/quiz-templates.js').href);
  for (const item of (tm.NUMERIC_TEMPLATES || [])) tags.numeric[item.id] = (item.tags || []).map((x) => [x.level, x.topic]);
  for (const item of (tm.CONCEPTS || [])) tags.concept[item.id] = (item.tags || []).map((x) => [x.level, x.topic]);
} catch (err) { /* unit phase reports template contract failures */ }
console.log('__LOCALE__' + JSON.stringify({ keys: Object.keys(keys), feedback, tags }));
'''

ORACLE_JS = r'''
import { pathToFileURL } from 'node:url';
const base = process.env.RS_JS_DIR;
const { createQuizEngine } = await import(pathToFileURL(base + '/quiz-engine.js').href);
const seed = JSON.parse(process.env.RS_SEED_JSON);
const filters = JSON.parse(process.env.RS_FILTERS_JSON || '{}');
const count = Math.max(1, parseInt(process.env.RS_COUNT || '1', 10));
const eng = createQuizEngine(seed);
let q = null;
for (let i = 0; i < count; i += 1) q = eng.nextQuestion(filters);
process.stdout.write(JSON.stringify(q));
'''


def run_node(node, script, args=(), env_extra=None, timeout=90):
    env = os.environ.copy()
    if env_extra:
        for k, v in env_extra.items():
            env[k] = str(v)
    return subprocess.run(
        [node, str(script), *args], capture_output=True, text=True,
        encoding="utf-8", errors="replace", env=env, timeout=timeout,
    )


def parse_prefixed(text, prefix):
    for line in reversed(str(text or "").splitlines()):
        if line.startswith(prefix):
            try:
                return json.loads(line[len(prefix):])
            except Exception:  # noqa: BLE001
                return None
    return None


def emit_checks(checks, prefix="U-"):
    if not checks:
        record("FAIL", prefix + "RUN", "node script returned no checks")
        return
    for item in checks:
        aid = prefix + str(item.get("name", "?")).upper()
        record("PASS" if item.get("ok") else "FAIL", aid, item.get("detail", ""))


def declared_tags():
    tags = LOCALE_INFO.get("tags") or {}
    out = {}
    for table in ("numeric", "concept"):
        for tid, pairs in (tags.get(table) or {}).items():
            out[tid] = [list(p) for p in pairs]
    return out or {**TEMPLATE_TAGS, **CONCEPT_TAGS}


def load_locale_info(tmp, node):
    try:
        script = tmp / "quiz_locale.mjs"
        script.write_text(NODE_LOCALE_JS.replace("__JS_DIR__", json.dumps(str(JS_DIR).replace("\\", "/"))), encoding="utf-8")
        proc = run_node(node, script)
        info = parse_prefixed(proc.stdout, "__LOCALE__")
        if info:
            LOCALE_INFO.update(info)
        return info
    except Exception:  # noqa: BLE001
        return None


def unit_phase(tmp):
    node = shutil.which("node")
    if not node:
        record("BLOCKED", "U-ENV", "node executable not found")
        return
    script = tmp / "quiz_unit.mjs"
    body = NODE_UNIT_JS
    for key, value in (
        ("__JS_DIR__", json.dumps(str(JS_DIR).replace("\\", "/"))), ("__LEVELS__", json.dumps(LEVELS)),
        ("__LEVEL_TOPICS__", json.dumps(LEVEL_TOPICS)), ("__TEMPLATE_TAGS__", json.dumps(TEMPLATE_TAGS)),
        ("__CONCEPT_TAGS__", json.dumps(CONCEPT_TAGS)), ("__STATIC_KEYS__", json.dumps(STATIC_UI_KEYS)),
    ):
        body = body.replace(key, value)
    script.write_text(body, encoding="utf-8")
    try:
        proc = run_node(node, script, ["unit"], timeout=120)
        res = parse_prefixed(proc.stdout, "__RESULT__")
        if res is None:
            record("FAIL", "U-RUN", f"no result rc={proc.returncode} stderr={proc.stderr[-300:]!r} stdout={proc.stdout[-200:]!r}")
        else:
            emit_checks(res)
    except Exception as exc:  # noqa: BLE001
        record("FAIL", "U-RUN", f"unit script error: {str(exc).splitlines()[0]}")
    try:
        env1 = {"RS_SEED_JSON": json.dumps(424242), "RS_COUNT": "20"}
        p1 = run_node(node, script, ["sigs"], env1)
        p2 = run_node(node, script, ["sigs"], env1)
        p3 = run_node(node, script, ["sigs"], {"RS_SEED_JSON": json.dumps(424243), "RS_COUNT": "20"})
        s1 = parse_prefixed(p1.stdout, "__SIGS__")
        s2 = parse_prefixed(p2.stdout, "__SIGS__")
        s3 = parse_prefixed(p3.stdout, "__SIGS__")
        ok = bool(s1 and s2 and s3 and len(s1) == 20 and s1 == s2 and s1 != s3)
        record("PASS" if ok else "FAIL", "U-ENGINE.DETERMINISM-CROSS", f"len={len(s1) if s1 else 0} same={s1 == s2} diff={s1 != s3}")
    except Exception as exc:  # noqa: BLE001
        record("FAIL", "U-ENGINE.DETERMINISM-CROSS", f"error: {str(exc).splitlines()[0]}")
    try:
        sscript = tmp / "quiz_storage.mjs"
        sscript.write_text(NODE_STORAGE_JS.replace("__JS_DIR__", json.dumps(str(JS_DIR).replace("\\", "/"))), encoding="utf-8")
        sproc = run_node(node, sscript, timeout=90)
        sres = parse_prefixed(sproc.stdout, "__RESULT__")
        if sres is None:
            record("FAIL", "U-STORAGE-RUN", f"no result rc={sproc.returncode} stderr={sproc.stderr[-300:]!r}")
        else:
            emit_checks(sres)
    except Exception as exc:  # noqa: BLE001
        record("FAIL", "U-STORAGE-RUN", f"storage script error: {str(exc).splitlines()[0]}")


def static_checks():
    required = [
        JS_DIR / "quiz-parser.js", JS_DIR / "quiz-engine.js", JS_DIR / "quiz-templates.js",
        JS_DIR / "locales" / "en.js", ROOT / "questions.html", ROOT / "static" / "css" / "quiz.css",
    ]
    missing = [str(p.relative_to(ROOT)).replace("\\", "/") for p in required if not p.exists()]
    ui_files = sorted(JS_DIR.glob("quiz-ui*.js"))
    if not ui_files:
        missing.append("static/js/quiz-ui*.js")
    record("PASS" if not missing else "FAIL", "S-FILES", "missing=" + (", ".join(missing) if missing else "none"))
    targets = sorted(
        list(JS_DIR.glob("quiz-parser*.js")) + list(JS_DIR.glob("quiz-engine*.js"))
        + list(JS_DIR.glob("quiz-templates*.js")) + ui_files
        + [ROOT / "questions.html", ROOT / "static" / "css" / "quiz.css"]
    )
    targets = [p for p in targets if p.exists()]
    over = []
    for p in targets:
        n = len(p.read_text(encoding="utf-8").splitlines())
        if n >= 300:
            over.append(f"{str(p.relative_to(ROOT)).replace(chr(92), '/')}:{n}")
    record("PASS" if targets and not over else "FAIL", "S-LOC", f"files={len(targets)} over={over or 'none'}")
    scan = targets + [p for p in [JS_DIR / "locales" / "en.js"] if p.exists()]
    common = [
        ("em-dash", re.compile(r"\u2014|&mdash;")),
        ("raw-hex", re.compile(r"(?<!&)#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?\b")),
        ("gradient", re.compile(r"(?:linear|radial|conic)-gradient", re.I)),
        ("box-shadow", re.compile(r"box-shadow", re.I)),
        ("backdrop-filter", re.compile(r"backdrop-filter", re.I)),
        ("pill-9999px", re.compile(r"9999px")),
        ("console.log", re.compile(r"console\.log")),
        ("alert(", re.compile(r"alert\(")),
        ("localhost", re.compile(r"localhost")),
        ("innerHTML", re.compile(r"innerHTML")),
        ("javascript-url", re.compile(r"javascript:", re.I)),
        ("banned-word", re.compile(r"\b(?:Supercharge|Unleash|Elevate|Seamless|Revolutionize|game-changer|cutting-edge|delve|unlock)\b", re.I)),
    ]
    html_only = [
        ("inline-script", re.compile(r"<script\b(?![^>]*\bsrc=)", re.I)),
        ("inline-handler", re.compile(r"\son[a-z]+\s*=", re.I)),
    ]
    hits = []
    for p in scan:
        text = p.read_text(encoding="utf-8")
        rel = str(p.relative_to(ROOT)).replace("\\", "/")
        patterns = common + (html_only if p.suffix == ".html" else [])
        for i, line in enumerate(text.splitlines(), start=1):
            for name, rx in patterns:
                if rx.search(line):
                    hits.append(f"{rel}:{i}:{name}")
    record("PASS" if scan and not hits else "FAIL", "S-BANS", f"hits={hits[:10] or 'none'}")
    css_path = ROOT / "static" / "css" / "quiz.css"
    css = css_path.read_text(encoding="utf-8") if css_path.exists() else ""
    record("PASS" if "var(--font-math)" in css else "FAIL", "S-CSS-MATH", "quiz.css --font-math=" + str("var(--font-math)" in css))
    html_path = ROOT / "questions.html"
    html = html_path.read_text(encoding="utf-8") if html_path.exists() else ""
    link_ok = ("/static/css/quiz.css" in html and re.search(r"src=\"/static/js/quiz-ui[^\"]*\.js\"", html) is not None
               and "src=\"/static/js/shell.js\"" in html and "type=\"module\"" in html)
    record("PASS" if link_ok else "FAIL", "S-HTML-LINKS", "quiz.css=" + str("/static/css/quiz.css" in html) + " ui=" + str(bool(ui_files)) + " shell=" + str("src=\"/static/js/shell.js\"" in html))
    keys = set(LOCALE_INFO.get("keys") or [])
    used = set(re.findall(r"data-i18n(?:-[a-z]+)?=\"([^\"]+)\"", html))
    for p in ui_files:
        txt = p.read_text(encoding="utf-8")
        used.update(re.findall(r"['\"](quiz\.[a-z0-9_.-]*[a-z0-9])['\"]", txt))
    miss_keys = sorted(k for k in used if k not in keys)
    ok_i18n = bool(keys) and not miss_keys and bool(used)
    record("PASS" if ok_i18n else "FAIL", "S-I18N", f"used={len(used)} localeKeys={len(keys)} missing={miss_keys[:10] or 'none'}")


class ErrorCollector:
    def __init__(self):
        self.console = []
        self.page = []
        self.failed = []
        self.http = []
        self.csp = []

    def attach(self, page, label):
        page.add_init_script(CSP_HOOK)
        page.on("console", lambda m: self.console.append(f"{label}: {m.text}") if m.type == "error" else None)
        page.on("pageerror", lambda e: self.page.append(f"{label}: {e}"))
        page.on("requestfailed", lambda r: self.failed.append(f"{label}: {r.url} {r.failure}"))
        page.on("response", lambda r: self.http.append(f"{label}: {r.status} {r.url}") if r.status >= 400 else None)

    def sample_csp(self, page, label):
        try:
            for item in page.evaluate("() => window.__rsCspViolations || []"):
                self.csp.append(f"{label}: csp {item}")
        except Exception:  # noqa: BLE001
            pass

    def all(self):
        return self.console + self.page + self.failed + self.http + self.csp


READY_JS = (
    "() => { const p = document.getElementById('quizPrompt'); const i = document.getElementById('quizAnswerInput');"
    " return !!p && p.textContent.trim().length > 0 && !!i && document.querySelectorAll('#quizSymbolPalette button').length >= 7; }"
)


def dismiss_layers(page):
    for _ in range(3):
        try:
            count = page.evaluate("() => document.querySelectorAll('.modal:not([hidden]), .drawer:not([hidden])').length")
        except Exception:  # noqa: BLE001
            return
        if count == 0:
            return
        page.keyboard.press("Escape")
        page.wait_for_timeout(150)


def wait_ready(page, timeout=15000):
    try:
        page.wait_for_function(READY_JS, timeout=timeout)
    except Exception:  # noqa: BLE001
        pass
    page.wait_for_timeout(180)
    dismiss_layers(page)


def make_oracle(node, oracle_script):
    def oracle(seed, filters, count=1):
        if not node:
            return None
        try:
            proc = run_node(node, oracle_script, env_extra={
                "RS_JS_DIR": str(JS_DIR).replace("\\", "/"),
                "RS_SEED_JSON": json.dumps(seed),
                "RS_FILTERS_JSON": json.dumps(filters),
                "RS_COUNT": str(count),
            })
            text = proc.stdout.strip()
            return json.loads(text) if text else None
        except Exception:  # noqa: BLE001
            return None
    return oracle


def get_session(page):
    raw = page.evaluate("() => { try { return sessionStorage.getItem('rs-quiz-session'); } catch (e) { return null; } }")
    if not raw:
        return None
    try:
        return json.loads(raw)
    except Exception:  # noqa: BLE001
        return None


def oracle_current(page, level, oracle):
    sess = get_session(page)
    if not sess:
        return None
    seed = sess.get("seed")
    try:
        seq = max(1, int(sess.get("seq", 1)))
    except Exception:  # noqa: BLE001
        seq = 1
    filters = {"level": level, "topic": "all", "difficulty": 1}
    try:
        dom = page.evaluate("() => { const d = document.documentElement.dataset; return { tpl: d.rsQuizTemplate || '', kind: d.rsQuizKind || '' }; }")
    except Exception:  # noqa: BLE001
        dom = {"tpl": "", "kind": ""}
    cands = []
    for c in (seq, seq + 1, seq - 1, 1):
        if c >= 1 and c not in cands:
            cands.append(c)
    for c in cands:
        q = oracle(seed, filters, c)
        if not q:
            continue
        qid = q.get("templateId") or q.get("conceptId")
        if (not dom["tpl"] or qid == dom["tpl"]) and (not dom["kind"] or q.get("kind") == dom["kind"]):
            return q
    return oracle(seed, filters, seq)


def pick_choice(page, idx):
    loc = page.locator("#quizChoices input[type=radio]").nth(idx)
    try:
        loc.check(timeout=3000)
    except Exception:  # noqa: BLE001
        loc.check(force=True, timeout=3000)


def correct_input_text(q):
    e = q.get("expected") or {}
    unit = e.get("unit") or "1"
    return str(e.get("value")) if unit == "1" else f"{e.get('value')} {unit}"


def answer_correct(page, q):
    if q.get("kind") == "concept":
        pick_choice(page, ["A", "B", "C"].index(q.get("answerKey", "A")))
    else:
        page.fill("#quizAnswerInput", correct_input_text(q))
    page.click("#quizSubmitBtn")
    page.wait_for_function("() => { const b = document.getElementById('quizNextBtn'); return b && !b.disabled; }", timeout=7000)


def next_question_ui(page):
    page.click("#quizNextBtn")
    try:
        page.wait_for_function("() => { const b = document.getElementById('quizNextBtn'); return b && b.disabled; }", timeout=4000)
    except Exception:  # noqa: BLE001
        pass
    page.wait_for_timeout(180)


def ensure_kind(page, level, oracle, want_dim=False, max_steps=8):
    for _ in range(max_steps):
        q = oracle_current(page, level, oracle)
        if not q:
            return None
        if q.get("kind") == "numeric":
            unit = (q.get("expected") or {}).get("unit")
            if (not want_dim) or unit not in ("1", "deg", "rad"):
                return q
        answer_correct(page, q)
        next_question_ui(page)
    return None


def tag_table(q):
    return TEMPLATE_TAGS if q.get("kind") == "numeric" else CONCEPT_TAGS


def run_python_gate(base, tmp, node):
    from playwright.sync_api import sync_playwright

    errors = ErrorCollector()
    oracle_script = tmp / "oracle.mjs"
    oracle_script.write_text(ORACLE_JS, encoding="utf-8")
    oracle = make_oracle(node, oracle_script)
    with sync_playwright() as pw:
        try:
            browser = pw.chromium.launch(headless=True, args=[
                "--enable-webgl", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
            ])
        except Exception as exc:  # noqa: BLE001
            record("BLOCKED", "ENV", f"chromium launch failed: {exc}")
            return 2
        try:
            # ---------- B: base page ----------
            try:
                ctx = browser.new_context(viewport={"width": 1440, "height": 900})
                page = ctx.new_page()
                page.set_default_timeout(10000)
                errors.attach(page, "questions")
                resp = page.goto(base + "/questions.html", wait_until="load", timeout=35000)
                wait_ready(page)
                hprobs = header_problems(resp.all_headers()) if resp else ["no response"]
                info = page.evaluate("""(ids) => {
                  const missing = ids.filter((id) => !document.getElementById(id));
                  const deriv = document.getElementById('quizDerivation');
                  const next = document.getElementById('quizNextBtn');
                  const submit = document.getElementById('quizSubmitBtn');
                  return {
                    missing, h1: document.querySelectorAll('h1').length,
                    footerLinks: document.querySelectorAll('.site-footer a[href]').length,
                    skip: !!document.querySelector('.skip-link'), header: !!document.querySelector('.topbar'),
                    footer: !!document.querySelector('.site-footer'),
                    levelOpts: Array.from(document.querySelectorAll('#quizLevelFilter option')).map((o) => o.value),
                    topicOpts: Array.from(document.querySelectorAll('#quizTopicFilter option')).map((o) => o.value),
                    palette: Array.from(document.querySelectorAll('#quizSymbolPalette button')).map((b) => (b.dataset.insert || b.textContent || '').trim()),
                    derivHidden: deriv ? deriv.hidden : null, derivEmpty: deriv ? (deriv.textContent || '').trim() === '' : null,
                    nextDisabled: next ? next.disabled : null, submitDisabled: submit ? submit.disabled : null,
                    quizCss: !!document.querySelector('link[href*="/static/css/quiz.css"]'),
                    prompt: ((document.getElementById('quizPrompt') || {}).textContent || '').trim(),
                  };
                }""", FROZEN_IDS)
                ok_b1 = (resp is not None and resp.status == 200 and not hprobs and info["h1"] == 1
                         and info["skip"] and info["header"] and info["footer"] and info["footerLinks"] >= 8)
                record("PASS" if ok_b1 else "FAIL", "B1",
                       f"status={resp.status if resp else 0} headers={hprobs or 'ok'} h1={info['h1']} footerLinks={info['footerLinks']} chrome={info['skip']}/{info['header']}/{info['footer']}")
                record("PASS" if not info["missing"] else "FAIL", "B2", f"missingIds={info['missing'] or 'none'}")
                ok_b3 = (info["levelOpts"] == ["all"] + LEVELS and bool(info["topicOpts"]) and info["topicOpts"][0] == "all"
                         and info["palette"] == PALETTE_SYMBOLS and info["derivHidden"] is True and bool(info["prompt"])
                         and info["nextDisabled"] is True and info["submitDisabled"] is False and info["quizCss"])
                record("PASS" if ok_b3 else "FAIL", "B3",
                       f"levelOpts={info['levelOpts']} palette={info['palette']} derivHidden={info['derivHidden']} nextDisabled={info['nextDisabled']} submitDisabled={info['submitDisabled']} quizCss={info['quizCss']}")
                errors.sample_csp(page, "questions")
                ctx.close()
            except Exception as exc:  # noqa: BLE001
                record("FAIL", "B1", f"base page error: {str(exc).splitlines()[0]}")
                record("FAIL", "B2", "not reached")
                record("FAIL", "B3", "not reached")

            # ---------- F1/F2: level pages ----------
            level_samples = {}
            for prefix, level in (("F1", "gcse-foundation"), ("F2", "gcse-higher")):
                want_topics = ["all"] + LEVEL_TOPICS[level]
                issues = []
                seen = []
                for _ in range(2):
                    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
                    page = ctx.new_page()
                    page.set_default_timeout(10000)
                    errors.attach(page, prefix.lower())
                    try:
                        resp = page.goto(base + "/questions.html?level=" + level, wait_until="load", timeout=35000)
                        wait_ready(page)
                        hprobs = header_problems(resp.all_headers()) if resp else ["no response"]
                        if not resp or resp.status != 200 or hprobs:
                            issues.append(f"load status={resp.status if resp else 0} headers={hprobs}")
                        got = page.evaluate("""() => ({
                          level: document.getElementById('quizLevelFilter').value,
                          topics: Array.from(document.querySelectorAll('#quizTopicFilter option')).map((o) => o.value),
                          prompt: ((document.getElementById('quizPrompt') || {}).textContent || '').trim(),
                          dlevel: document.documentElement.dataset.rsQuizLevel || '',
                          dtpl: document.documentElement.dataset.rsQuizTemplate || '',
                        })""")
                        if got["level"] != level:
                            issues.append(f"select={got['level']}")
                        if not got["topics"] or got["topics"][0] != "all" or sorted(got["topics"]) != sorted(want_topics):
                            issues.append(f"topics={got['topics']}")
                        if not got["prompt"]:
                            issues.append("empty prompt")
                        if got["dlevel"] and got["dlevel"] != level:
                            issues.append(f"dataset level={got['dlevel']}")
                        q = oracle_current(page, level, oracle)
                        if not q:
                            issues.append("oracle null")
                        else:
                            qid = q.get("templateId") or q.get("conceptId")
                            tags = declared_tags().get(qid, [])
                            if q.get("level") != level:
                                issues.append(f"q.level={q.get('level')}")
                            if not any(lv == level and tp == q.get("topic") for lv, tp in tags):
                                issues.append(f"untagged {qid}/{q.get('topic')}")
                            if got["dtpl"] and got["dtpl"] != qid:
                                issues.append(f"dataset template={got['dtpl']} oracle={qid}")
                            if q.get("kind") == "numeric" and not isinstance((q.get("expected") or {}).get("siValue"), (int, float)):
                                issues.append("non-numeric expected")
                            seen.append(qid)
                        errors.sample_csp(page, prefix.lower())
                    except Exception as exc:  # noqa: BLE001
                        issues.append(str(exc).splitlines()[0])
                    finally:
                        ctx.close()
                level_samples[level] = seen
                record("PASS" if not issues else "FAIL", prefix, f"level={level} samples={seen} issues={issues[:6] or 'none'}")
            gf_ids = {i for i, tags in list(TEMPLATE_TAGS.items()) + list(CONCEPT_TAGS.items()) if any(lv == "gcse-foundation" for lv, _ in tags)}
            gh_ids = {i for i, tags in list(TEMPLATE_TAGS.items()) + list(CONCEPT_TAGS.items()) if any(lv == "gcse-higher" for lv, _ in tags)}
            record("PASS" if gf_ids != gh_ids and set(LEVEL_TOPICS["gcse-foundation"]) != set(LEVEL_TOPICS["gcse-higher"]) else "FAIL",
                   "F-POOLS", f"gfPool={len(gf_ids)} ghPool={len(gh_ids)} gfTopics={LEVEL_TOPICS['gcse-foundation']} ghTopics={LEVEL_TOPICS['gcse-higher']}")

            # ---------- F3: unknown level fallback ----------
            try:
                ctx = browser.new_context(viewport={"width": 1440, "height": 900})
                page = ctx.new_page()
                page.set_default_timeout(10000)
                errors.attach(page, "bogus")
                resp = page.goto(base + "/questions.html?level=bogus", wait_until="load", timeout=35000)
                wait_ready(page)
                got = page.evaluate("""() => ({
                  level: document.getElementById('quizLevelFilter').value,
                  topics: Array.from(document.querySelectorAll('#quizTopicFilter option')).map((o) => o.value),
                  prompt: ((document.getElementById('quizPrompt') || {}).textContent || '').trim(),
                  dlevel: document.documentElement.dataset.rsQuizLevel || '',
                })""")
                q = oracle_current(page, "all", oracle)
                issues = []
                if not resp or resp.status != 200:
                    issues.append(f"status={resp.status if resp else 0}")
                if got["level"] != "all":
                    issues.append(f"select={got['level']}")
                if not got["topics"] or got["topics"][0] != "all":
                    issues.append(f"topics={got['topics']}")
                if not got["prompt"]:
                    issues.append("empty prompt")
                if got["dlevel"] and got["dlevel"] not in LEVELS:
                    issues.append(f"dataset level={got['dlevel']}")
                if not q or q.get("level") not in LEVELS:
                    issues.append("oracle question missing")
                record("PASS" if not issues else "FAIL", "F3", f"level={got['level']} topics={got['topics']} issues={issues[:6] or 'none'}")
                errors.sample_csp(page, "bogus")
                ctx.close()
            except Exception as exc:  # noqa: BLE001
                record("FAIL", "F3", f"bogus level error: {str(exc).splitlines()[0]}")

            # ---------- F4: level filter change ----------
            try:
                ctx = browser.new_context(viewport={"width": 1440, "height": 900})
                page = ctx.new_page()
                page.set_default_timeout(10000)
                errors.attach(page, "levelchange")
                page.goto(base + "/questions.html?level=gcse-foundation", wait_until="load", timeout=35000)
                wait_ready(page)
                page.select_option("#quizLevelFilter", "gcse-higher")
                try:
                    page.wait_for_function("() => Array.from(document.querySelectorAll('#quizTopicFilter option')).some((o) => o.value === 'orbits')", timeout=5000)
                except Exception:  # noqa: BLE001
                    pass
                page.wait_for_timeout(220)
                got = page.evaluate("""() => ({
                  level: document.getElementById('quizLevelFilter').value,
                  topics: Array.from(document.querySelectorAll('#quizTopicFilter option')).map((o) => o.value),
                  prompt: ((document.getElementById('quizPrompt') || {}).textContent || '').trim(),
                  dlevel: document.documentElement.dataset.rsQuizLevel || '',
                  dtpl: document.documentElement.dataset.rsQuizTemplate || '',
                })""")
                sess = get_session(page) or {}
                issues = []
                want_topics = ["all"] + LEVEL_TOPICS["gcse-higher"]
                if got["level"] != "gcse-higher":
                    issues.append(f"select={got['level']}")
                if not got["topics"] or got["topics"][0] != "all" or sorted(got["topics"]) != sorted(want_topics):
                    issues.append(f"topics={got['topics']}")
                if (sess.get("filters") or {}).get("level") != "gcse-higher":
                    issues.append(f"session filters={sess.get('filters')}")
                if got["dlevel"] and got["dlevel"] != "gcse-higher":
                    issues.append(f"dataset level={got['dlevel']}")
                if got["dtpl"]:
                    tags = declared_tags().get(got["dtpl"]) or []
                    if not any(lv == "gcse-higher" for lv, _ in tags):
                        issues.append(f"untagged dataset template {got['dtpl']}")
                if not got["prompt"]:
                    issues.append("empty prompt")
                record("PASS" if not issues else "FAIL", "F4", f"topics={got['topics']} dtpl={got['dtpl']} issues={issues[:6] or 'none'}")
                errors.sample_csp(page, "levelchange")
                ctx.close()
            except Exception as exc:  # noqa: BLE001
                record("FAIL", "F4", f"level change error: {str(exc).splitlines()[0]}")

            # ---------- Main interaction flow ----------
            try:
                ctx = browser.new_context(viewport={"width": 1440, "height": 900})
                page = ctx.new_page()
                page.set_default_timeout(10000)
                errors.attach(page, "flow")
                page.goto(base + "/questions.html?level=gcse-higher", wait_until="load", timeout=35000)
                wait_ready(page)
                level = "gcse-higher"
                qn = ensure_kind(page, level, oracle, want_dim=False)
                if not qn:
                    record("FAIL", "P1", "no numeric question available for palette test")
                else:
                    pal = page.evaluate("() => Array.from(document.querySelectorAll('#quizSymbolPalette button')).map((b) => (b.dataset.insert || b.textContent || '').trim())")
                    pal_issues = []
                    if pal != PALETTE_SYMBOLS:
                        pal_issues.append(f"buttons={pal}")
                    for i, sym in enumerate(PALETTE_SYMBOLS):
                        try:
                            page.fill("#quizAnswerInput", "12")
                            page.evaluate("() => { const el = document.getElementById('quizAnswerInput'); el.focus(); el.setSelectionRange(1, 1); }")
                            page.locator("#quizSymbolPalette button").nth(i).click()
                            res = page.evaluate("() => { const el = document.getElementById('quizAnswerInput'); return { value: el.value, focused: document.activeElement === el }; }")
                            if res["value"] != "1" + sym + "2":
                                pal_issues.append(f"{sym}:{res['value']!r}")
                            elif not res["focused"]:
                                pal_issues.append(f"{sym}:not focused")
                        except Exception as exc:  # noqa: BLE001
                            pal_issues.append(f"{sym}:{str(exc).splitlines()[0]}")
                    record("PASS" if not pal_issues else "FAIL", "P1", f"issues={pal_issues[:6] or 'none'}")

                    # V1: invalid submission
                    try:
                        before = page.evaluate("() => ({ score: document.getElementById('quizScore').innerText, streak: document.getElementById('quizStreak').innerText })")
                        sess_before = get_session(page) or {}
                        page.fill("#quizAnswerInput", "abc")
                        page.click("#quizSubmitBtn")
                        page.wait_for_timeout(180)
                        v1 = page.evaluate("""() => {
                          const fb = document.getElementById('quizFeedback');
                          const d = document.getElementById('quizDerivation');
                          const n = document.getElementById('quizNextBtn');
                          const dyn = ['quizDerivationSteps', 'quizDerivationFinal', 'quizDerivationWhy', 'quizDerivationDysBody']
                            .map((id) => document.getElementById(id)).filter(Boolean)
                            .map((el) => (el.textContent || '').trim()).filter(Boolean).join(' ');
                          return { fb: (fb.textContent || '').trim(), derivHidden: d ? d.hidden : null, dynText: dyn,
                                   derivText: d ? (d.textContent || '').trim() : null,
                                   score: document.getElementById('quizScore').innerText,
                                   streak: document.getElementById('quizStreak').innerText,
                                   nextDisabled: n ? n.disabled : null };
                        }""")
                        sess_after = get_session(page) or {}
                        exp_invalid = LOCALE_INFO["feedback"].get("invalid") or "Check formatting/units and try again"
                        exp_display = str(((qn.get("expected") or {}).get("display")) or "")
                        leaked = bool(exp_display) and (exp_display in v1["fb"] or exp_display in (v1["dynText"] or "") or exp_display in (v1["derivText"] or ""))
                        ok_v1 = (v1["fb"] == exp_invalid and v1["derivHidden"] is True and v1["dynText"] == ""
                                 and not leaked
                                 and v1["score"] == before["score"] and v1["streak"] == before["streak"]
                                 and v1["nextDisabled"] is True
                                 and sess_before.get("attempts") == sess_after.get("attempts"))
                        record("PASS" if ok_v1 else "FAIL", "V1",
                               f"feedback={v1['fb']!r} derivHidden={v1['derivHidden']} dynEmpty={v1['dynText'] == ''} leaked={leaked} statsSame={v1['score'] == before['score']} nextDisabled={v1['nextDisabled']} attempts={sess_after.get('attempts')}")
                    except Exception as exc:  # noqa: BLE001
                        record("FAIL", "V1", f"error: {str(exc).splitlines()[0]}")

                    qd = ensure_kind(page, level, oracle, want_dim=True)
                    if not qd:
                        record("FAIL", "V2", "no dimensional numeric question available")
                        record("FAIL", "V3", "not reached")
                        record("FAIL", "V4", "not reached")
                        record("FAIL", "V5", "not reached")
                    else:
                        try:
                            before = page.evaluate("() => ({ score: document.getElementById('quizScore').innerText, streak: document.getElementById('quizStreak').innerText })")
                            sess_before = get_session(page) or {}
                            page.fill("#quizAnswerInput", "7")
                            page.click("#quizSubmitBtn")
                            page.wait_for_timeout(180)
                            v2 = page.evaluate("""() => ({
                              fb: (document.getElementById('quizFeedback').textContent || '').trim(),
                              hidden: document.getElementById('quizDerivation').hidden,
                              score: document.getElementById('quizScore').innerText, streak: document.getElementById('quizStreak').innerText,
                              nextDisabled: document.getElementById('quizNextBtn').disabled,
                            })""")
                            sess_after = get_session(page) or {}
                            exp_unit = LOCALE_INFO["feedback"].get("unit") or ""
                            exp_invalid = LOCALE_INFO["feedback"].get("invalid") or ""
                            ok_v2 = (bool(exp_unit) and v2["fb"] == exp_unit and v2["fb"] != exp_invalid
                                     and v2["hidden"] is True and v2["score"] == before["score"]
                                     and v2["streak"] == before["streak"] and v2["nextDisabled"] is True
                                     and sess_before.get("attempts") == sess_after.get("attempts"))
                            record("PASS" if ok_v2 else "FAIL", "V2",
                                   f"feedback={v2['fb']!r} expected={exp_unit!r} distinctFromInvalid={v2['fb'] != exp_invalid} derivHidden={v2['hidden']} statsSame={v2['score'] == before['score']} attempts={sess_after.get('attempts')}")
                        except Exception as exc:  # noqa: BLE001
                            record("FAIL", "V2", f"error: {str(exc).splitlines()[0]}")
                        try:
                            page.fill("#quizAnswerInput", "7 zz")
                            page.click("#quizSubmitBtn")
                            page.wait_for_timeout(180)
                            v3 = page.evaluate("() => ({ fb: (document.getElementById('quizFeedback').textContent || '').trim(), hidden: document.getElementById('quizDerivation').hidden })")
                            exp_invalid = LOCALE_INFO["feedback"].get("invalid") or "Check formatting/units and try again"
                            record("PASS" if v3["fb"] == exp_invalid and v3["hidden"] is True else "FAIL", "V3", f"feedback={v3['fb']!r} derivHidden={v3['hidden']}")
                        except Exception as exc:  # noqa: BLE001
                            record("FAIL", "V3", f"error: {str(exc).splitlines()[0]}")
                        # V4: valid wrong answer
                        try:
                            qw = oracle_current(page, level, oracle) or qd
                            e = qw.get("expected") or {}
                            wrong_val = abs(float(e.get("value", 0))) + 98765.4321
                            wrong_text = str(wrong_val) if e.get("unit") == "1" else f"{wrong_val} {e.get('unit')}"
                            sess_before = get_session(page) or {}
                            page.fill("#quizAnswerInput", wrong_text)
                            page.click("#quizSubmitBtn")
                            page.wait_for_function("() => { const b = document.getElementById('quizNextBtn'); return b && !b.disabled; }", timeout=7000)
                            page.wait_for_timeout(120)
                            v4 = page.evaluate("""() => {
                              const d = document.getElementById('quizDerivation');
                              return { fb: (document.getElementById('quizFeedback').innerText || '').trim(),
                                       derivHidden: d.hidden, derivText: d.innerText || '',
                                       dys: !!d.querySelector('.dys-table'), math: !!d.querySelector('.math'),
                                       score: document.getElementById('quizScore').innerText,
                                       streak: document.getElementById('quizStreak').innerText,
                                       nextEnabled: !document.getElementById('quizNextBtn').disabled,
                                       submitDisabled: document.getElementById('quizSubmitBtn').disabled };
                            }""")
                            sess_after = get_session(page) or {}
                            exp_mag = LOCALE_INFO["feedback"].get("magnitude") or ""
                            display = str(e.get("display") or "")
                            text_all = v4["derivText"] + " " + v4["fb"]
                            ok_v4 = (bool(exp_mag) and exp_mag in v4["fb"] and v4["derivHidden"] is False
                                     and bool(v4["derivText"].strip()) and v4["dys"] and v4["math"]
                                     and (not display or display in text_all or str(e.get("value")) in text_all)
                                     and sess_after.get("attempts") == sess_before.get("attempts", 0) + 1
                                     and sess_after.get("correct") == sess_before.get("correct", 0)
                                     and sess_after.get("streak") == 0
                                     and v4["nextEnabled"] and v4["submitDisabled"]
                                     and str(sess_after.get("correct")) in v4["score"]
                                     and str(sess_after.get("attempts")) in v4["score"]
                                     and str(sess_after.get("streak")) in v4["streak"])
                            record("PASS" if ok_v4 else "FAIL", "V4",
                                   f"fb={v4['fb'][:70]!r} derivHidden={v4['derivHidden']} dys={v4['dys']} math={v4['math']} attempts={sess_after.get('attempts')} streak={sess_after.get('streak')} nextEnabled={v4['nextEnabled']} submitDisabled={v4['submitDisabled']}")
                        except Exception as exc:  # noqa: BLE001
                            record("FAIL", "V4", f"error: {str(exc).splitlines()[0]}")
                        # V5: correct answer on next question
                        try:
                            next_question_ui(page)
                            qc = oracle_current(page, level, oracle)
                            if not qc:
                                record("FAIL", "V5", "oracle null for next question")
                            else:
                                sess_before = get_session(page) or {}
                                answer_correct(page, qc)
                                page.wait_for_timeout(120)
                                v5 = page.evaluate("""() => ({
                                  fb: (document.getElementById('quizFeedback').innerText || '').trim(),
                                  derivHidden: document.getElementById('quizDerivation').hidden,
                                  derivText: document.getElementById('quizDerivation').innerText || '',
                                  score: document.getElementById('quizScore').innerText,
                                  streak: document.getElementById('quizStreak').innerText,
                                  nextEnabled: !document.getElementById('quizNextBtn').disabled,
                                })""")
                                sess_after = get_session(page) or {}
                                exp_cor = LOCALE_INFO["feedback"].get("correct") or ""
                                ok_v5 = (bool(exp_cor) and exp_cor in v5["fb"] and v5["derivHidden"] is False
                                         and bool(v5["derivText"].strip())
                                         and sess_after.get("attempts") == sess_before.get("attempts", 0) + 1
                                         and sess_after.get("correct") == sess_before.get("correct", 0) + 1
                                         and sess_after.get("streak") == sess_before.get("streak", 0) + 1
                                         and v5["nextEnabled"]
                                         and str(sess_after.get("correct")) in v5["score"]
                                         and str(sess_after.get("attempts")) in v5["score"]
                                         and str(sess_after.get("streak")) in v5["streak"])
                                record("PASS" if ok_v5 else "FAIL", "V5",
                                       f"kind={qc.get('kind')} fb={v5['fb'][:60]!r} attempts={sess_after.get('attempts')} correct={sess_after.get('correct')} streak={sess_after.get('streak')} nextEnabled={v5['nextEnabled']}")
                        except Exception as exc:  # noqa: BLE001
                            record("FAIL", "V5", f"error: {str(exc).splitlines()[0]}")

                # D1: equations drawer on quiz page
                try:
                    page.click("#equationsBtn")
                    page.wait_for_selector("#equationsDrawer:not([hidden])", timeout=6000)
                    d = page.evaluate("""() => {
                      const el = document.getElementById('equationsDrawer');
                      if (!el) return { ok: false };
                      const s = Array.from(el.querySelectorAll('[data-eq-section]'));
                      const f = s[0];
                      const open = !!(f && (f.hasAttribute('open') || f.getAttribute('aria-expanded') === 'true' || (f.tagName === 'DETAILS' && f.open) || f.querySelector('[aria-expanded="true"]')));
                      return { ok: true, dialog: !!el.querySelector('[role="dialog"]'), n: s.length, open };
                    }""")
                    page.keyboard.press("Escape")
                    closed = False
                    try:
                        page.wait_for_selector("#equationsDrawer[hidden]", state="attached", timeout=4000)
                        closed = True
                    except Exception:  # noqa: BLE001
                        closed = bool(page.evaluate("() => { const d = document.getElementById('equationsDrawer'); return !d || d.hidden === true; }"))
                    ok_d = bool(d.get("ok") and d.get("dialog") and d.get("n") == 14 and d.get("open") and closed)
                    record("PASS" if ok_d else "FAIL", "D1", f"dialog={d.get('dialog')} sections={d.get('n')} firstOpen={d.get('open')} escClosed={closed}")
                except Exception as exc:  # noqa: BLE001
                    record("FAIL", "D1", f"drawer error: {str(exc).splitlines()[0]}")
                errors.sample_csp(page, "flow")
                ctx.close()
            except Exception as exc:  # noqa: BLE001
                record("FAIL", "FLOW", f"browser flow error: {str(exc).splitlines()[0]}")

            # ---------- Overflow at 320 and 1440 ----------
            for oid, path in (("O1", "/questions.html?level=gcse-foundation"), ("O2", "/questions.html?level=gcse-higher")):
                bad = []
                measured = []
                for width, height in ((320, 640), (1440, 900)):
                    ctx = browser.new_context(viewport={"width": width, "height": height})
                    pg = ctx.new_page()
                    pg.set_default_timeout(10000)
                    errors.attach(pg, f"{oid.lower()}{width}")
                    try:
                        resp = pg.goto(base + path, wait_until="load", timeout=35000)
                        wait_ready(pg, timeout=12000)
                        pg.wait_for_timeout(300)
                        data = pg.evaluate("() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, bsw: document.body.scrollWidth, iw: window.innerWidth, h1: document.querySelectorAll('h1').length })")
                        measured.append(f"{width}:sw={data['sw']}/cw={data['cw']}/bsw={data['bsw']}/iw={data['iw']}")
                        if not resp or resp.status != 200 or data["h1"] < 1:
                            bad.append(f"{width}px status={resp.status if resp else 0} h1={data['h1']}")
                        if data["sw"] > data["cw"] or data["bsw"] > data["iw"]:
                            bad.append(f"{width}px overflow")
                    except Exception as exc:  # noqa: BLE001
                        bad.append(f"{width}px error {str(exc).splitlines()[0]}")
                    errors.sample_csp(pg, f"{oid.lower()}{width}")
                    ctx.close()
                record("PASS" if not bad else "FAIL", oid, f"{path} {'; '.join(measured)} {bad or 'ok'}")

            # ---------- H: error aggregate + direct HTTP ----------
            all_errs = errors.all()
            record("PASS" if not all_errs else "FAIL", "H1", f"console/page/request/http/csp errors={len(all_errs)} {all_errs[:6] or 'none'}")
            try:
                paths = ["/questions.html", "/static/css/quiz.css", "/static/js/quiz-parser.js", "/static/js/quiz-engine.js", "/static/js/locales/en.js"]
                paths += [f"/static/js/{p.name}" for p in sorted(JS_DIR.glob("quiz-ui*.js"))]
                problems = []
                for path in paths:
                    status, hdrs, size = fetch_url(base + path)
                    if status != 200:
                        problems.append(f"{path} status={status}")
                    problems.extend(f"{path} {p}" for p in header_problems(hdrs))
                record("PASS" if not problems else "FAIL", "H2", f"direct http problems={problems or 'none'}")
            except Exception as exc:  # noqa: BLE001
                record("FAIL", "H2", f"direct http error: {str(exc).splitlines()[0]}")
        finally:
            try:
                browser.close()
            except Exception:  # noqa: BLE001
                pass
    return 0


NODE_FALLBACK_JS = r'''
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const BASE = process.env.RS_BASE;
const JS_DIR = process.env.RS_JS_DIR;
const LOCALE = JSON.parse(process.env.RS_LOCALE || '{}');
const FROZEN = JSON.parse(process.env.RS_FROZEN || '[]');
const PALETTE = ['Δ', 'Isp', 'μ', 'π', '√', '×10^', '°'];
const results = [];
const rec = (st, id, d) => { results.push(st); console.log(st + ' ' + id + ' ' + String(d).replace(/\s+/g, ' ')); };
const CSP = "window.__rsCspViolations=[];document.addEventListener('securitypolicyviolation',(e)=>window.__rsCspViolations.push((e.violatedDirective||'')+' '+(e.blockedURI||'')));";
(async () => {
  let browser;
  try { browser = await chromium.launch({ headless: true }); }
  catch (e) { rec('BLOCKED', 'ENV', 'chromium launch failed: ' + e.message); console.log('SUMMARY pass=0 fail=0 blocked=1'); process.exit(2); }
  const { createQuizEngine } = await import(pathToFileURL(JS_DIR + '/quiz-engine.js').href);
  const oracle = (seed, level, count) => { const e = createQuizEngine(seed); let q = null; for (let i = 0; i < Math.max(1, count); i += 1) q = e.nextQuestion({ level, topic: 'all', difficulty: 1 }); return q; };
  const errs = [];
  const attach = (pg, label) => {
    pg.addInitScript(CSP);
    pg.on('console', (m) => { if (m.type() === 'error') errs.push(label + ': ' + m.text()); });
    pg.on('pageerror', (e) => errs.push(label + ': ' + e.message));
    pg.on('requestfailed', (r) => errs.push(label + ': failed ' + r.url()));
    pg.on('response', (r) => { if (r.status() >= 400) errs.push(label + ': ' + r.status() + ' ' + r.url()); });
  };
  const cspOf = async (pg, label) => { try { for (const it of await pg.evaluate(() => window.__rsCspViolations || [])) errs.push(label + ': csp ' + it); } catch (e) {} };
  const ready = async (pg) => { try { await pg.waitForFunction(() => { const p = document.getElementById('quizPrompt'); return !!p && p.textContent.trim().length > 0 && document.querySelectorAll('#quizSymbolPalette button').length >= 7; }, null, { timeout: 12000 }); } catch (e) {} await pg.waitForTimeout(220); };
  const session = async (pg) => { const raw = await pg.evaluate(() => { try { return sessionStorage.getItem('rs-quiz-session'); } catch (e) { return null; } }); try { return JSON.parse(raw); } catch (e) { return null; } };
  const currentQ = async (pg, level) => {
    const s = await session(pg);
    if (!s) return null;
    const dom = await pg.evaluate(() => { const d = document.documentElement.dataset; return { tpl: d.rsQuizTemplate || '', kind: d.rsQuizKind || '' }; });
    const seq = Math.max(1, Number(s.seq) || 1);
    const cands = [seq, seq + 1, seq - 1, 1].filter((n, i, a) => n >= 1 && a.indexOf(n) === i);
    for (const c of cands) {
      const q = oracle(s.seed, level, c);
      const qid = q && (q.templateId || q.conceptId);
      if (q && (!dom.tpl || qid === dom.tpl) && (!dom.kind || q.kind === dom.kind)) return q;
    }
    return oracle(s.seed, level, seq);
  };
  const answerCorrect = async (pg, q) => {
    if (q.kind === 'concept') { await pg.locator('#quizChoices input[type=radio]').nth(['A', 'B', 'C'].indexOf(q.answerKey)).check(); }
    else { const t = q.expected.unit === '1' ? String(q.expected.value) : q.expected.value + ' ' + q.expected.unit; await pg.fill('#quizAnswerInput', t); }
    await pg.click('#quizSubmitBtn');
    await pg.waitForFunction(() => !document.getElementById('quizNextBtn').disabled, null, { timeout: 7000 });
  };
  const nextQ = async (pg) => { await pg.click('#quizNextBtn'); try { await pg.waitForFunction(() => document.getElementById('quizNextBtn').disabled, null, { timeout: 4000 }); } catch (e) {} await pg.waitForTimeout(180); };
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    ctx.setDefaultTimeout(10000);
    const pg = await ctx.newPage(); attach(pg, 'questions');
    const resp = await pg.goto(BASE + '/questions.html', { waitUntil: 'load', timeout: 35000 }); await ready(pg);
    const info = await pg.evaluate((ids) => ({
      missing: ids.filter((id) => !document.getElementById(id)), h1: document.querySelectorAll('h1').length,
      levelOpts: Array.from(document.querySelectorAll('#quizLevelFilter option')).map((o) => o.value),
      pal: Array.from(document.querySelectorAll('#quizSymbolPalette button')).map((b) => (b.dataset.insert || b.textContent || '').trim()),
      hidden: document.getElementById('quizDerivation') ? document.getElementById('quizDerivation').hidden : null,
      nextDisabled: document.getElementById('quizNextBtn') ? document.getElementById('quizNextBtn').disabled : null,
    }), FROZEN);
    rec(resp && resp.status() === 200 && info.h1 === 1 && !info.missing.length ? 'PASS' : 'FAIL', 'B1', 'status=' + (resp ? resp.status() : 0) + ' h1=' + info.h1 + ' missing=' + JSON.stringify(info.missing));
    rec(info.hidden && info.nextDisabled && info.pal.length === 7 ? 'PASS' : 'FAIL', 'B2', 'hidden=' + info.hidden + ' nextDisabled=' + info.nextDisabled + ' palette=' + JSON.stringify(info.pal));
    for (const [prefix, level, wantTopics] of [['F1', 'gcse-foundation', ['all', 'motion', 'forces', 'energy', 'rocket']], ['F2', 'gcse-higher', ['all', 'motion', 'forces', 'energy', 'orbits']]]) {
      const c2 = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const p2 = await c2.newPage(); attach(p2, prefix);
      try {
        const r2 = await p2.goto(BASE + '/questions.html?level=' + level, { waitUntil: 'load', timeout: 35000 }); await ready(p2);
        const got = await p2.evaluate(() => ({ v: document.getElementById('quizLevelFilter').value, topics: Array.from(document.querySelectorAll('#quizTopicFilter option')).map((o) => o.value), prompt: (document.getElementById('quizPrompt').textContent || '').trim() }));
        const q = await currentQ(p2, level);
        const ok = r2 && r2.status() === 200 && got.v === level && JSON.stringify(got.topics.slice().sort()) === JSON.stringify(wantTopics.slice().sort()) && got.prompt.length > 0 && !!q && q.level === level;
        rec(ok ? 'PASS' : 'FAIL', prefix, 'v=' + got.v + ' topics=' + JSON.stringify(got.topics) + ' q=' + JSON.stringify(q && { l: q.level, t: q.topic, id: q.templateId || q.conceptId }));
        if (prefix === 'F2' && q) {
          let qn = q;
          for (let step = 0; step < 8 && qn.kind !== 'numeric'; step += 1) { await answerCorrect(p2, qn); await nextQ(p2); qn = await currentQ(p2, level); }
          const palIssues = [];
          for (let i = 0; i < 7; i += 1) {
            await p2.fill('#quizAnswerInput', '12');
            await p2.evaluate(() => { const el = document.getElementById('quizAnswerInput'); el.focus(); el.setSelectionRange(1, 1); });
            await p2.locator('#quizSymbolPalette button').nth(i).click();
            const val = await p2.evaluate(() => document.getElementById('quizAnswerInput').value);
            if (val !== '1' + PALETTE[i] + '2') palIssues.push(PALETTE[i] + '->' + val);
          }
          rec(!palIssues.length ? 'PASS' : 'FAIL', 'P1', JSON.stringify(palIssues));
          const before = await p2.evaluate(() => ({ score: document.getElementById('quizScore').innerText, streak: document.getElementById('quizStreak').innerText, s: sessionStorage.getItem('rs-quiz-session') }));
          await p2.fill('#quizAnswerInput', 'abc'); await p2.click('#quizSubmitBtn'); await p2.waitForTimeout(180);
          const inv = await p2.evaluate(() => ({ fb: (document.getElementById('quizFeedback').innerText || '').trim(), hidden: document.getElementById('quizDerivation').hidden, score: document.getElementById('quizScore').innerText, streak: document.getElementById('quizStreak').innerText, s: sessionStorage.getItem('rs-quiz-session'), next: document.getElementById('quizNextBtn').disabled }));
          rec(inv.fb === LOCALE.invalid && inv.hidden && inv.score === before.score && inv.streak === before.streak && inv.s === before.s && inv.next ? 'PASS' : 'FAIL', 'V1', JSON.stringify({ fb: inv.fb, hidden: inv.hidden, next: inv.next }));
          let qd = qn;
          for (let step = 0; step < 8; step += 1) { if (qd.kind === 'numeric' && qd.expected.unit !== '1' && qd.expected.unit !== 'deg' && qd.expected.unit !== 'rad') break; await answerCorrect(p2, qd); await nextQ(p2); qd = await currentQ(p2, level); }
          if (qd.kind !== 'numeric' || qd.expected.unit === '1' || qd.expected.unit === 'deg' || qd.expected.unit === 'rad') { rec('FAIL', 'V2', 'no dimensional numeric question'); }
          else {
            const b2 = await p2.evaluate(() => ({ s: sessionStorage.getItem('rs-quiz-session') }));
            await p2.fill('#quizAnswerInput', '7'); await p2.click('#quizSubmitBtn'); await p2.waitForTimeout(180);
            const um = await p2.evaluate(() => ({ fb: (document.getElementById('quizFeedback').innerText || '').trim(), hidden: document.getElementById('quizDerivation').hidden, s: sessionStorage.getItem('rs-quiz-session'), next: document.getElementById('quizNextBtn').disabled }));
            rec(LOCALE.unit && um.fb === LOCALE.unit && um.fb !== LOCALE.invalid && um.hidden && um.s === b2.s && um.next ? 'PASS' : 'FAIL', 'V2', JSON.stringify({ fb: um.fb, hidden: um.hidden }));
            const sBeforeWrong = await session(p2);
            await p2.fill('#quizAnswerInput', String(Math.abs(Number(qd.expected.value)) + 98765.4321) + ' ' + qd.expected.unit); await p2.click('#quizSubmitBtn');
            try { await p2.waitForFunction(() => !document.getElementById('quizNextBtn').disabled, null, { timeout: 7000 }); } catch (e) {}
            await p2.waitForTimeout(120);
            const wr = await p2.evaluate(() => ({ fb: (document.getElementById('quizFeedback').innerText || '').trim(), deriv: !document.getElementById('quizDerivation').hidden, derivText: document.getElementById('quizDerivation').innerText || '', dys: !!document.querySelector('#quizDerivation .dys-table'), math: !!document.querySelector('#quizDerivation .math'), score: document.getElementById('quizScore').innerText, streak: document.getElementById('quizStreak').innerText, next: !document.getElementById('quizNextBtn').disabled }));
            const sAfter = await session(p2);
            const okW = wr.fb.includes(LOCALE.magnitude) && wr.deriv && wr.derivText.trim() && wr.dys && wr.math && wr.next && sAfter && sBeforeWrong && sAfter.attempts === sBeforeWrong.attempts + 1 && sAfter.correct === sBeforeWrong.correct && sAfter.streak === 0;
            rec(okW ? 'PASS' : 'FAIL', 'V4', JSON.stringify({ fb: wr.fb.slice(0, 60), deriv: wr.deriv, dys: wr.dys, math: wr.math, attempts: sAfter && sAfter.attempts, streak: sAfter && sAfter.streak }));
            await nextQ(p2);
            const qc = await currentQ(p2, level);
            if (!qc) { rec('FAIL', 'V5', 'oracle null'); }
            else {
              const sBefore = await session(p2);
              await answerCorrect(p2, qc); await p2.waitForTimeout(120);
              const cInfo = await p2.evaluate(() => ({ fb: (document.getElementById('quizFeedback').innerText || '').trim(), deriv: !document.getElementById('quizDerivation').hidden, score: document.getElementById('quizScore').innerText, streak: document.getElementById('quizStreak').innerText, next: !document.getElementById('quizNextBtn').disabled }));
              const sNow = await session(p2);
              const okC = cInfo.fb.includes(LOCALE.correct) && cInfo.deriv && sNow && sBefore && sNow.attempts === sBefore.attempts + 1 && sNow.correct === sBefore.correct + 1 && sNow.streak === sBefore.streak + 1 && cInfo.score.includes(String(sNow.correct)) && cInfo.streak.includes(String(sNow.streak)) && cInfo.next;
              rec(okC ? 'PASS' : 'FAIL', 'V5', JSON.stringify({ fb: cInfo.fb.slice(0, 50), sBefore: sBefore && { a: sBefore.attempts, c: sBefore.correct, s: sBefore.streak }, sNow: sNow && { a: sNow.attempts, c: sNow.correct, s: sNow.streak } }));
            }
          }
        }
      } catch (e) { rec('FAIL', prefix, 'page error: ' + e.message.split('\n')[0]); }
      await cspOf(p2, prefix); await c2.close();
    }
    try {
      const c3 = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const p3 = await c3.newPage(); attach(p3, 'bogus');
      const r3 = await p3.goto(BASE + '/questions.html?level=bogus', { waitUntil: 'load', timeout: 35000 }); await ready(p3);
      const v3 = await p3.evaluate(() => document.getElementById('quizLevelFilter').value);
      rec(r3 && r3.status() === 200 && v3 === 'all' ? 'PASS' : 'FAIL', 'F3', 'level=' + v3);
      await cspOf(p3, 'bogus'); await c3.close();
    } catch (e) { rec('FAIL', 'F3', e.message.split('\n')[0]); }
    try {
      await pg.click('#equationsBtn'); await pg.waitForSelector('#equationsDrawer:not([hidden])', { timeout: 6000 });
      const d = await pg.evaluate(() => { const el = document.getElementById('equationsDrawer'); const s = Array.from(el.querySelectorAll('[data-eq-section]')); const f = s[0]; return { dialog: !!el.querySelector('[role=dialog]'), n: s.length, open: !!(f && (f.open || f.getAttribute('aria-expanded') === 'true')) }; });
      await pg.keyboard.press('Escape'); let closed = false; try { await pg.waitForSelector('#equationsDrawer[hidden]', { state: 'attached', timeout: 4000 }); closed = true; } catch (e) {}
      rec(d.dialog && d.n === 14 && d.open && closed ? 'PASS' : 'FAIL', 'D1', JSON.stringify(d) + ' closed=' + closed);
    } catch (e) { rec('FAIL', 'D1', e.message.split('\n')[0]); }
    await cspOf(pg, 'questions'); await ctx.close();
    for (const [id, path] of [['O1', '/questions.html?level=gcse-foundation'], ['O2', '/questions.html?level=gcse-higher']]) {
      const bad = [];
      for (const [w, h] of [[320, 640], [1440, 900]]) {
        const c4 = await browser.newContext({ viewport: { width: w, height: h } }); const p4 = await c4.newPage(); attach(p4, id + w);
        try {
          const rp = await p4.goto(BASE + path, { waitUntil: 'load', timeout: 35000 }); await ready(p4);
          const d = await p4.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, bsw: document.body.scrollWidth, iw: window.innerWidth, h1: document.querySelectorAll('h1').length }));
          if (!rp || rp.status() !== 200 || d.h1 < 1) bad.push(w + ' status=' + (rp ? rp.status() : 0) + ' h1=' + d.h1);
          if (d.sw > d.cw || d.bsw > d.iw) bad.push(w + ' overflow sw=' + d.sw + ' cw=' + d.cw);
        } catch (e) { bad.push(w + ' err ' + e.message.split('\n')[0]); }
        await cspOf(p4, id + w); await c4.close();
      }
      rec(!bad.length ? 'PASS' : 'FAIL', id, path + ' ' + (bad.join('; ') || 'ok'));
    }
  } catch (e) { rec('FAIL', 'GATE', 'node fallback error: ' + e.message.split('\n')[0]); }
  rec(!errs.length ? 'PASS' : 'FAIL', 'H1', 'errors=' + errs.length + ' ' + errs.slice(0, 5).join(' | '));
  await browser.close();
  const pass = results.filter((r) => r === 'PASS').length, fail = results.filter((r) => r === 'FAIL').length, blocked = results.filter((r) => r === 'BLOCKED').length;
  console.log('SUMMARY pass=' + pass + ' fail=' + fail + ' blocked=' + blocked);
  process.exit(fail ? 1 : (blocked || !pass ? 2 : 0));
})();
'''

def run_node_fallback(base, tmp, node):
    if not node:
        record("BLOCKED", "ENV", "no Node runtime for fallback")
        return 2
    env = os.environ.copy()
    npm = shutil.which("npm")
    if npm:
        try:
            root = subprocess.run([npm, "root", "-g"], capture_output=True, text=True, timeout=30).stdout.strip()
            if root:
                env["NODE_PATH"] = root + os.pathsep + env.get("NODE_PATH", "")
        except Exception:  # noqa: BLE001
            pass
    try:
        probe = subprocess.run([node, "-e", "require('playwright'); process.exit(0)"], capture_output=True, text=True, env=env, timeout=30)
    except Exception:  # noqa: BLE001
        probe = None
    if probe is None or probe.returncode != 0:
        record("BLOCKED", "ENV", "no Playwright runtime (Python and Node both unavailable)")
        return 2
    env.update({
        "RS_BASE": base,
        "RS_JS_DIR": str(JS_DIR),
        "RS_LOCALE": json.dumps(LOCALE_INFO.get("feedback", {})),
        "RS_FROZEN": json.dumps(FROZEN_IDS),
    })
    script = tmp / "gate4b.cjs"
    script.write_text(NODE_FALLBACK_JS, encoding="utf-8")
    proc = subprocess.run([node, str(script)], env=env, text=True, encoding="utf-8", errors="replace")
    return proc.returncode


def main():
    global HEADERS
    HEADERS = parse_headers()
    if not HEADERS:
        record("BLOCKED", "ENV", "could not parse _headers")
        return 2
    tmp = Path(tempfile.mkdtemp(prefix="rs-quiz-gate-"))
    server = None
    try:
        server, port, thread = start_server()
        base = f"http://127.0.0.1:{port}"
        node = shutil.which("node")
        if node:
            info = load_locale_info(tmp, node)
            if info:
                fb = info.get("feedback") or {}
                record("PASS" if fb.get("invalid") else "FAIL", "S-LOCALE-MERGE",
                       f"mergedKeys={len(info.get('keys') or [])} feedback={sorted(fb.keys())}")
            else:
                record("FAIL", "S-LOCALE-MERGE", "could not read locale tables via node")
        else:
            record("BLOCKED", "U-ENV", "node executable not found")
        static_checks()
        unit_phase(tmp)
        have_py = True
        try:
            import playwright.sync_api  # noqa: F401
        except Exception:  # noqa: BLE001
            have_py = False
        if have_py:
            run_python_gate(base, tmp, node)
            counts = {s: sum(1 for r in RESULTS if r[0] == s) for s in ("PASS", "FAIL", "BLOCKED")}
            print(f"SUMMARY pass={counts['PASS']} fail={counts['FAIL']} blocked={counts['BLOCKED']}", flush=True)
            if counts["FAIL"]:
                return 1
            if counts["BLOCKED"] or counts["PASS"] == 0:
                return 2
            return 0
        rc = run_node_fallback(base, tmp, node)
        if rc != 0 or not RESULTS:
            print(f"SUMMARY node-fallback rc={rc}", flush=True)
        return rc
    except Exception as exc:  # noqa: BLE001
        record("FAIL", "GATE", f"unexpected gate error: {exc}")
        print("SUMMARY pass=0 fail=1 blocked=0", flush=True)
        return 1
    finally:
        if server is not None:
            server.shutdown()
            server.server_close()
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
