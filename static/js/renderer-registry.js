// Renderer registry: lazy-loads only the selected renderer and falls back cleanly when a mode cannot start.
import { Trail, readTheme } from './renderer-contract.js';

const CAMERAS_3D = ['pad', 'orbit', 'earth', 'vehicle'];

const LOADERS = {
  '1d': () => import('./render1d.js'),
  '2d': () => import('./render2d.js'),
  '3d': () => import('./render3d.js'),
};

export function supportedModes() {
  return ['1d', '2d', '3d'];
}

function fail(options, reason, mode) {
  if (options && typeof options.onFallback === 'function') options.onFallback(reason, mode);
  return null;
}

function mount3D(mod, el, options) {
  el.replaceChildren();
  el.classList.add('rs-viewport');
  el.setAttribute('data-mode', '3d');
  const trail = options.trail || new Trail();
  const ctx = {
    trail,
    vehicle: options.vehicle,
    stageCount: options.stageCount || 3,
    getThemeTokens: typeof options.getThemeTokens === 'function' ? options.getThemeTokens : readTheme,
    onFallback: (reason) => {
      if (typeof options.onFallback === 'function') options.onFallback(reason, '3d');
    },
  };
  let instance = null;
  try {
    instance = mod.create3DRenderer();
    instance.mount(el, ctx);
  } catch (err) {
    return fail(options, 'init-failed', '3d');
  }
  let paused = false;
  return {
    mode: '3d',
    views: () => CAMERAS_3D.slice(),
    setView(id) {
      try { instance.setCamera(id); } catch (err) { /* invalid camera ignored */ }
    },
    setPaused(value) { paused = !!value; },
    render(frame, meta = {}) {
      instance.render(frame, { paused, events: meta.events });
    },
    resize() {
      try { instance.resize(); } catch (err) { /* resize skipped */ }
    },
    destroy() {
      try { instance.unmount(); } catch (err) { /* already unmounted */ }
    },
  };
}

function stale(options) {
  return typeof options.isCurrent === 'function' && !options.isCurrent();
}

export async function mountRenderer(mode, el, sim, options = {}) {
  const loader = LOADERS[mode];
  if (!loader || !el) return fail(options, 'init-failed', mode);
  let mod = null;
  try {
    mod = await loader();
  } catch (err) {
    mod = null;
  }
  // A newer mode request may have landed while the module was loading. Leave its DOM untouched.
  if (stale(options)) return null;
  if (mod && typeof mod.create3DRenderer === 'function') return mount3D(mod, el, options);
  if (!mod || typeof mod.mount !== 'function') return fail(options, 'init-failed', mode);
  el.replaceChildren();
  el.classList.add('rs-viewport');
  el.setAttribute('data-mode', mode);
  const trail = options.trail || new Trail();
  try {
    return mod.mount(el, sim, Object.assign({}, options, { trail, mode }));
  } catch (err) {
    return fail(options, 'init-failed', mode);
  }
}
