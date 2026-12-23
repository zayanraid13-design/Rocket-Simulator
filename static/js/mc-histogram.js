// Flat 2D histogram for Monte Carlo samples using theme tokens, no soft visual effects.

function edgeLabel(value) {
  if (!Number.isFinite(value)) return '-';
  const magnitude = Math.abs(value);
  if (magnitude >= 1000) return value.toExponential(2);
  if (magnitude >= 100) return value.toFixed(1);
  return value.toPrecision(4);
}

export function drawHistogram(canvas, samples, tokens) {
  if (!canvas) return false;
  const dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);
  const cssW = Math.max(1, Math.round(canvas.clientWidth || 480));
  const cssH = Math.max(1, Math.round(canvas.clientHeight || 180));
  const width = Math.round(cssW * dpr);
  const height = Math.round(cssH * dpr);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  let ctx = null;
  try {
    ctx = canvas.getContext('2d');
  } catch (err) {
    ctx = null;
  }
  if (!ctx) return false;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const theme = tokens && typeof tokens === 'object' ? tokens : {};
  const background = theme.field || theme.surface || theme.bg || '';
  const barColor = theme.accent || theme.chart1 || theme.ink || '';
  const axisColor = theme.borderStrong || theme.border || theme.muted || '';
  const textColor = theme.muted || theme.ink || '';
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, cssW, cssH);
  } else {
    ctx.clearRect(0, 0, cssW, cssH);
  }
  const pad = { top: 10, right: 10, bottom: 22, left: 34 };
  const plotW = Math.max(1, cssW - pad.left - pad.right);
  const plotH = Math.max(1, cssH - pad.top - pad.bottom);
  const values = [];
  if (samples) {
    for (let i = 0; i < samples.length; i += 1) {
      const value = Number(samples[i]);
      if (Number.isFinite(value)) values.push(value);
    }
  }
  ctx.strokeStyle = axisColor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad.left + 0.5, pad.top + 0.5);
  ctx.lineTo(pad.left + 0.5, pad.top + plotH + 0.5);
  ctx.lineTo(pad.left + plotW + 0.5, pad.top + plotH + 0.5);
  ctx.stroke();
  if (!values.length) return false;
  let min = values[0];
  let max = values[0];
  for (let i = 1; i < values.length; i += 1) {
    if (values[i] < min) min = values[i];
    if (values[i] > max) max = values[i];
  }
  const span = max - min;
  const binCount = Math.max(4, Math.min(12, Math.round(Math.sqrt(values.length)) || 4));
  const counts = new Array(binCount).fill(0);
  for (let i = 0; i < values.length; i += 1) {
    let index = Math.floor(binCount / 2);
    if (span > 0) index = Math.min(binCount - 1, Math.floor(((values[i] - min) / span) * binCount));
    counts[index] += 1;
  }
  let peak = 0;
  for (let i = 0; i < counts.length; i += 1) if (counts[i] > peak) peak = counts[i];
  const gap = 1;
  const binWidth = plotW / binCount;
  ctx.fillStyle = barColor;
  for (let i = 0; i < binCount; i += 1) {
    if (!counts[i] || !peak) continue;
    const barHeight = Math.max(1, Math.round((counts[i] / peak) * (plotH - 2)));
    const x = Math.round(pad.left + i * binWidth + gap);
    const w = Math.max(1, Math.round(binWidth - gap * 2));
    ctx.fillRect(x, Math.round(pad.top + plotH - barHeight), w, barHeight);
  }
  ctx.fillStyle = textColor;
  ctx.font = '10px ui-monospace, monospace';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'start';
  ctx.fillText(edgeLabel(min), pad.left, pad.top + plotH + 6);
  ctx.textAlign = 'right';
  ctx.fillText(edgeLabel(max), pad.left + plotW, pad.top + plotH + 6);
  ctx.textAlign = 'start';
  return true;
}
