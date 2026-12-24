// Playground panels: preset bar, parameter deck, telemetry charts and Monte Carlo drawer wiring.
import { mountParamDeck } from './param-deck.js';
import { mountTelemetryCharts } from './telemetry-charts.js';
import { mountMonteCarloPanel } from './mc-panel.js';
import { readTheme } from './renderer-contract.js';
import { t } from './i18n.js';
import { announce } from './shell.js';
import { registerShortcuts } from './shortcuts.js';
import { initEquationsDrawer } from './equations-drawer.js';

const sendCommand = (action) => window.dispatchEvent(new CustomEvent('rs:command', { detail: { action } }));

export function presetLabel(preset) {
  if (!preset) return '';
  if (preset.builtin) return t(`presets.${preset.id}.name`);
  return preset.name;
}

export function fillPresetSelect(app) {
  if (!app.presetSelect || !app.presetStore) return;
  const items = app.presetStore.list();
  app.presetSelect.replaceChildren();
  for (const item of items) {
    const opt = document.createElement('option');
    opt.value = item.id;
    opt.textContent = presetLabel(item);
    app.presetSelect.appendChild(opt);
  }
  if (app.presetStore.get(app.presetId)) app.presetSelect.value = app.presetId;
}

export function switchPreset(app, id) {
  if (!app.sim || !app.presetStore || !app.presetStore.get(id)) return;
  app.loop.stop();
  app.paused = true;
  app.terminal = false;
  app.presetId = id;
  const res = app.presetStore.applyPreset(id, app.sim);
  app.trail.reset();
  app.events.length = 0;
  app.frame.fill(0);
  if (app.charts) app.charts.reset();
  if (res && res.ok === false) {
    app.setStatus('pg.loadfail');
    return;
  }
  app.refreshVehicle();
  if (app.deck) app.deck.syncFromSim();
  app.updatePlayButton();
  const label = presetLabel(app.presetStore.get(id));
  app.setStatus('pg.preset.changed', { preset: label });
  announce(t('pg.preset.changed', { preset: label }));
  app.remountStage();
  app.syncHooks();
}

export function setupPanels(app) {
  registerShortcuts('shortcuts.group.playground', [
    { keys: 'Space', descriptionKey: 'shortcuts.pg.playPause', handler: () => sendCommand('playpause') },
    { keys: 'r', descriptionKey: 'shortcuts.pg.reset', handler: () => sendCommand('reset') },
    { keys: 'b', descriptionKey: 'shortcuts.pg.stage', handler: () => sendCommand('stage') },
    { keys: '[', descriptionKey: 'shortcuts.pg.warpDown', handler: () => sendCommand('warpdown') },
    { keys: ']', descriptionKey: 'shortcuts.pg.warpUp', handler: () => sendCommand('warpup') },
    { keys: 'v', descriptionKey: 'shortcuts.pg.view', handler: () => sendCommand('cycleview') },
    { keys: 'Shift+M', descriptionKey: 'shortcuts.pg.montecarlo', handler: () => sendCommand('montecarlo') },
    { keys: 'a', descriptionKey: 'shortcuts.pg.showAll', handler: () => sendCommand('toggleshowall') },
  ]);
  initEquationsDrawer('#equationsBtn');
  fillPresetSelect(app);
  if (app.presetSelect) {
    app.presetSelect.addEventListener('change', () => switchPreset(app, app.presetSelect.value));
  }
  window.addEventListener('rs:presets-changed', () => {
    if (!app.presetStore.get(app.presetId) && app.presetStore.get('falcon9')) {
      app.presetId = 'falcon9';
      switchPreset(app, 'falcon9');
    }
    fillPresetSelect(app);
  });
  if (app.deckContainer) {
    app.deck = mountParamDeck(app.deckContainer, {
      schema: app.schema,
      sim: app.sim,
      presetStore: app.presetStore,
      onParamChange: () => app.onParamChange(),
    });
  }
  if (app.chartsContainer) {
    app.charts = mountTelemetryCharts(app.chartsContainer, { bridge: app.sim, getThemeTokens: readTheme });
  }
  if (app.mcDrawer) {
    app.mc = mountMonteCarloPanel(app.mcDrawer, { bridge: app.sim, schema: app.schema, getThemeTokens: readTheme });
    if (app.mcOpenBtn && app.mc && typeof app.mc.open === 'function') {
      app.mcOpenBtn.addEventListener('click', () => app.mc.open());
    }
  }
}
