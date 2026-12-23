// Mission runner: fixed-step WASM telemetry streaming, grading accumulator, rAF loop and mission stop rules.
import { Sim } from './sim-bridge.js';
import { SLOT, FLAG } from './renderer-contract.js';
import { createAccumulator } from './missions-grading.js';
import { BOOSTER_MECO_STATE } from './missions-data.js';

export const WARP = 100;
const SUBSTEP_CAP = 256;
const PRECISION_ALT_M = 400;
const PRECISION_STEPS = 16;

// SHA-256 over the 18 IEEE-754 little-endian f64 state values. Skipped when WebCrypto is unavailable.
export async function verifyMecoHash() {
  if (!(globalThis.crypto && globalThis.crypto.subtle && globalThis.crypto.subtle.digest)) {
    return { ok: true, skipped: true, hex: '' };
  }
  try {
    const bytes = new ArrayBuffer(BOOSTER_MECO_STATE.values.length * 8);
    const dv = new DataView(bytes);
    BOOSTER_MECO_STATE.values.forEach((v, i) => dv.setFloat64(i * 8, v, true));
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    const hex = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
    return { ok: hex === BOOSTER_MECO_STATE.sha256, skipped: false, hex };
  } catch (err) {
    return { ok: false, skipped: false, hex: '' };
  }
}

export function createRunner(hooks = {}) {
  let sim = null;
  let acc = null;
  let mission = null;
  let raf = 0;
  let lastNow = 0;
  let accTime = 0;
  let active = false;
  let paused = false;
  let precision = false;
  let runToken = 0;
  const frame = new Float64Array(64);

  function cancelRaf() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  function stopLoop() {
    cancelRaf();
    active = false;
    paused = false;
  }

  function destroy() {
    runToken += 1;
    stopLoop();
    if (sim) {
      try { sim.destroy(); } catch (err) { /* handle already released */ }
      sim = null;
    }
    acc = null;
    mission = null;
    precision = false;
  }

  async function start(missionDef, pairs, params) {
    destroy();
    const token = ++runToken;
    const canceled = () => ({ ok: false, canceled: true });
    if (missionDef.loadState) {
      const check = await verifyMecoHash();
      if (token !== runToken) return canceled();
      if (!check.ok) return { ok: false, error: 'missions.status.hashFail' };
    }
    let created = null;
    try {
      created = await Sim.create(pairs, 0);
    } catch (err) {
      return { ok: false, error: 'missions.status.loadFail' };
    }
    if (token !== runToken) {
      try { created.destroy(); } catch (err) { /* already released */ }
      return canceled();
    }
    if (missionDef.loadState) {
      const rc = created.loadState(BOOSTER_MECO_STATE.values);
      if (rc !== 0) {
        try { created.destroy(); } catch (err) { /* already released */ }
        return { ok: false, error: 'missions.status.stateFail' };
      }
    }
    sim = created;
    mission = missionDef;
    acc = createAccumulator(missionDef, params);
    accTime = 0;
    lastNow = 0;
    precision = false;
    active = true;
    paused = false;
    raf = requestAnimationFrame(tick);
    return { ok: true };
  }

  function finish() {
    stopLoop();
    if (acc && typeof hooks.onDone === 'function') hooks.onDone(acc.result(), acc);
  }

  function togglePause() {
    if (!active || !sim) return false;
    paused = !paused;
    if (paused) cancelRaf();
    else {
      lastNow = 0;
      raf = requestAnimationFrame(tick);
    }
    return paused;
  }

  function command(cmd, value = 0) {
    if (!active || !sim) return -5;
    return sim.command(cmd, Number(value) || 0);
  }

  function isActive() {
    return active && !!sim;
  }

  function isDone(f, events, rc) {
    const flags = Math.trunc(f[SLOT.flags]);
    const has = (code) => events.some((ev) => ev.code === code);
    return rc <= 0
      || (flags & FLAG.TERMINAL) !== 0
      || (flags & FLAG.CRASHED) !== 0
      || (mission.stop === 'seco' && has(7))
      || (mission.stop === 'alt50' && f[SLOT.alt] >= 50000)
      || (mission.stop === 'landing' && (has(12) || has(13)));
  }

  function consume(f, rc) {
    acc.push(f);
    const events = sim.drainEvents();
    acc.onEvents(events);
    if (typeof hooks.onTick === 'function') hooks.onTick(f, acc, false);
    return { events, done: isDone(f, events, rc) };
  }

  function tick(now) {
    raf = 0;
    if (!active || paused || !sim || !acc) return;
    const dtWall = lastNow ? Math.min(Math.max(now - lastNow, 0), 100) : 16;
    lastNow = now;
    accTime = Math.min(accTime + (dtWall / 1000) * WARP, SUBSTEP_CAP / 120);
    const substeps = Math.min(SUBSTEP_CAP, Math.floor(accTime / (1 / 120)));
    if (substeps < 1) {
      raf = requestAnimationFrame(tick);
      return;
    }
    accTime -= substeps / 120;
    let done = false;
    if (precision) {
      // Fine substeps near the pad keep the last pre-impact frame close to touchdown for R25 grading.
      const steps = Math.min(substeps, PRECISION_STEPS);
      for (let i = 0; i < steps && !done; i += 1) {
        const rc = sim.step(1);
        const f = sim.snapshot(frame);
        if (!f) {
          done = rc <= 0;
          break;
        }
        done = consume(f, rc).done;
      }
    } else {
      const rc = sim.step(substeps);
      const f = sim.snapshot(frame);
      if (!f) {
        if (rc <= 0) { finish(); return; }
        raf = requestAnimationFrame(tick);
        return;
      }
      const res = consume(f, rc);
      done = res.done;
      if (mission.stop === 'landing' && !done && f[SLOT.alt] < PRECISION_ALT_M) precision = true;
    }
    if (done) {
      finish();
      return;
    }
    raf = requestAnimationFrame(tick);
  }

  return { start, stop: destroy, togglePause, command, isActive };
}
