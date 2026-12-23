// Playground simulation loop: fixed-step stepping, trail sampling, events, audio, charts and status hooks.
import { SLOT, FLAG, flagOn, eventSentence } from './renderer-contract.js';
import { announce } from './shell.js';
import { AudioFX } from './audio.js';
import { t } from './i18n.js';

export function createLoop(app) {
  let raf = 0;
  let lastChart = 0;

  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  function schedule() {
    if (!raf && !app.paused && !app.terminal && app.sim && app.renderer) {
      raf = requestAnimationFrame(tick);
    }
  }

  function tick(now) {
    raf = 0;
    const sim = app.sim;
    const renderer = app.renderer;
    if (app.paused || app.terminal || !sim || !renderer) return;
    const substeps = Math.min(400, Math.max(1, Math.round(2 * app.warp)));
    if (!(sim.step(substeps) > 0)) return;
    const f = sim.snapshot(app.frame);
    if (!f) return;
    app.trail.observe(f);
    for (const row of sim.drainEvents()) {
      app.events.push(row);
      AudioFX.event(row.code);
      const line = eventSentence(row, f);
      if (line) announce(line);
    }
    const landed = flagOn(f, FLAG.LANDED);
    const crashed = flagOn(f, FLAG.CRASHED);
    if (landed || crashed) {
      app.terminal = true;
      app.paused = true;
      app.updatePlayButton();
      app.setStatus(landed ? 'pg.end.landed' : 'pg.end.crashed');
      announce(t(landed ? 'pg.end.landed' : 'pg.end.crashed'));
    }
    renderer.render(f, { events: app.events, paused: app.terminal ? true : app.paused, warp: app.warp });
    AudioFX.setFlight({
      engineOn: flagOn(f, FLAG.ENGINE),
      throttle: f[SLOT.throttle],
      rho: f[SLOT.rho],
      speed: Math.hypot(f[SLOT.vx], f[SLOT.vy], f[SLOT.vz]),
    });
    if (now - lastChart >= 250) {
      lastChart = now;
      if (app.charts) app.charts.update();
      if (app.updateTelemetry) app.updateTelemetry(f);
    }
    app.syncHooks(f);
    if (!app.terminal) schedule();
  }

  return { stop, schedule };
}
