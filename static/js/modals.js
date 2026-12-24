// Layer manager: modal and drawer stack with inert background, focus trap, Escape and [data-modal-close].
const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'summary',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

const stack = [];
const savedInert = new Map();

function focusableIn(container) {
  return Array.from(container.querySelectorAll(FOCUSABLE)).filter(
    (el) => !el.hasAttribute('hidden') && el.getClientRects().length > 0
  );
}

function layerElement(id) {
  return document.getElementById(id);
}

function setBackgroundInert(active) {
  const children = Array.from(document.body.children);
  if (active) {
    for (const child of children) {
      if (child.dataset.layerOwned === 'true' || child.hasAttribute('data-layer')) continue;
      if (!savedInert.has(child)) savedInert.set(child, child.inert === true);
      child.inert = true;
    }
  } else {
    for (const [child, wasInert] of savedInert.entries()) {
      if (child.isConnected) child.inert = wasInert;
    }
    savedInert.clear();
  }
}

function topEntry() {
  return stack.length ? stack[stack.length - 1] : null;
}

function onKeydown(event) {
  const entry = topEntry();
  if (!entry) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    close(entry.id, 'escape');
    return;
  }
  if (event.key !== 'Tab') return;
  const items = focusableIn(entry.el);
  if (!items.length) {
    event.preventDefault();
    entry.el.focus();
    return;
  }
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  if (event.shiftKey) {
    if (active === first || !entry.el.contains(active)) {
      event.preventDefault();
      last.focus();
    }
  } else if (active === last || !entry.el.contains(active)) {
    event.preventDefault();
    first.focus();
  }
}

function onClick(event) {
  const closer = event.target.closest('[data-modal-close]');
  if (!closer) return;
  const layer = closer.closest('[data-layer]');
  if (layer && layer.id) close(layer.id, 'button');
}

let listenersBound = false;
function bindGlobalListeners() {
  if (listenersBound) return;
  listenersBound = true;
  document.addEventListener('keydown', onKeydown, true);
  document.addEventListener('click', onClick);
}

function open(id, opener, options = {}) {
  const el = typeof id === 'string' ? layerElement(id) : id;
  if (!el || !el.id) return false;
  if (isOpen(el.id)) return true;
  bindGlobalListeners();
  const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const entry = {
    id: el.id,
    el,
    opener: opener instanceof HTMLElement ? opener : previous,
    onDismiss: typeof options.onDismiss === 'function' ? options.onDismiss : null,
  };
  stack.push(entry);
  el.hidden = false;
  el.dataset.layer = 'open';
  setBackgroundInert(true);
  document.body.classList.add('rs-layer-open');
  const dialog = el.querySelector('[role="dialog"]') || el;
  if (dialog && !dialog.hasAttribute('tabindex')) dialog.setAttribute('tabindex', '-1');
  const items = focusableIn(dialog);
  const preferred = dialog.querySelector('[data-autofocus]');
  (preferred || items[0] || dialog).focus({ preventScroll: true });
  return true;
}

function close(id, reason = 'programmatic') {
  const index = stack.findIndex((entry) => entry.id === id);
  if (index === -1) return false;
  const [entry] = stack.splice(index, 1);
  entry.el.hidden = true;
  delete entry.el.dataset.layer;
  const top = topEntry();
  if (top) {
    setBackgroundInert(true);
    const dialog = top.el.querySelector('[role="dialog"]') || top.el;
    const items = focusableIn(dialog);
    (items[0] || dialog).focus({ preventScroll: true });
  } else {
    setBackgroundInert(false);
    document.body.classList.remove('rs-layer-open');
  }
  if (entry.opener && entry.opener.isConnected) {
    entry.opener.focus({ preventScroll: true });
  }
  if (entry.onDismiss) entry.onDismiss(entry.id, reason);
  return true;
}

function closeTop(reason = 'programmatic') {
  const entry = topEntry();
  if (!entry) return false;
  return close(entry.id, reason);
}

function top() {
  const entry = topEntry();
  return entry ? entry.id : null;
}

function isOpen(id) {
  return stack.some((entry) => entry.id === id);
}

export const Layers = Object.freeze({ open, close, closeTop, top, isOpen });
