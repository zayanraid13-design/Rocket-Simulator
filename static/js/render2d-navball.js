// Navball attitude inset and shared attitude math: horizon, pitch ladder, body symbol and TVC needles.
// Quaternion slots 21..24 are scalar-first [w, x, y, z] for body to inertial.

export function bodyAxis(frame, ox, oy, oz) {
  const w = frame[21];
  const x = frame[22];
  const y = frame[23];
  const z = frame[24];
  const xx = x * x;
  const yy = y * y;
  const zz = z * z;
  const wx = w * x;
  const wy = w * y;
  const wz = w * z;
  const xy = x * y;
  const xz = x * z;
  const yz = y * z;
  const r00 = 1 - 2 * (yy + zz);
  const r01 = 2 * (xy - wz);
  const r02 = 2 * (xz + wy);
  const r10 = 2 * (xy + wz);
  const r11 = 1 - 2 * (xx + zz);
  const r12 = 2 * (yz - wx);
  const r20 = 2 * (xz - wy);
  const r21 = 2 * (yz + wx);
  const r22 = 1 - 2 * (xx + yy);
  return [
    r00 * ox + r01 * oy + r02 * oz,
    r10 * ox + r11 * oy + r12 * oz,
    r20 * ox + r21 * oy + r22 * oz,
  ];
}

function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function unit(v) {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-9 ? [v[0] / l, v[1] / l, v[2] / l] : [1, 0, 0];
}

// Pitch (nose above local horizon) and roll (body right wing from local horizontal) in radians.
export function attitudeAngles(frame) {
  const r = [frame[12], frame[13], frame[14]];
  const up = unit(r);
  const nose = bodyAxis(frame, 1, 0, 0);
  const pitch = Math.asin(Math.max(-1, Math.min(1, dot(nose, up))));
  const right = bodyAxis(frame, 0, 1, 0);
  let ref = cross(up, [0, 0, 1]);
  if (Math.hypot(ref[0], ref[1], ref[2]) < 1e-6) ref = cross(up, [1, 0, 0]);
  const refN = unit(ref);
  const fwd = unit(cross(up, refN));
  const k = dot(right, up);
  const rh = [right[0] - up[0] * k, right[1] - up[1] * k, right[2] - up[2] * k];
  const roll = Math.atan2(dot(rh, fwd), dot(rh, refN));
  return { pitch, roll };
}

export function drawNavball(ctx, size, frame, colors, gimbalLimitRad = 0.15) {
  const c = size / 2;
  const rad = c - 2;
  ctx.save();
  ctx.clearRect(0, 0, size, size);
  ctx.beginPath();
  ctx.arc(c, c, rad, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = colors.field;
  ctx.fillRect(0, 0, size, size);
  const { pitch, roll } = attitudeAngles(frame);
  const shift = (pitch / (Math.PI / 2)) * rad;
  ctx.translate(c, c);
  ctx.rotate(roll);
  ctx.fillStyle = colors.earth;
  ctx.fillRect(-size, shift, size * 2, size * 2);
  ctx.strokeStyle = colors.earthLine;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-size, shift);
  ctx.lineTo(size, shift);
  ctx.stroke();
  ctx.strokeStyle = colors.muted;
  ctx.lineWidth = 1;
  const pxPerDeg = rad / 90;
  for (let d = -80; d <= 80; d += 10) {
    if (d === 0) continue;
    const y = shift - d * pxPerDeg;
    if (Math.abs(y) > rad) continue;
    const half = Math.abs(d) % 30 === 0 ? rad * 0.45 : rad * 0.24;
    ctx.beginPath();
    ctx.moveTo(-half, y);
    ctx.lineTo(half, y);
    ctx.stroke();
  }
  ctx.restore();
  // Fixed body symbol: wings with a center notch.
  ctx.save();
  ctx.translate(c, c);
  ctx.strokeStyle = colors.accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-rad * 0.5, 0);
  ctx.lineTo(-rad * 0.16, 0);
  ctx.lineTo(0, rad * 0.24);
  ctx.lineTo(rad * 0.16, 0);
  ctx.lineTo(rad * 0.5, 0);
  ctx.stroke();
  // TVC needles from gimbal pitch (slot 46) and yaw (slot 47) scaled by the vehicle gimbal limit.
  const lim = Number.isFinite(gimbalLimitRad) && gimbalLimitRad > 0 ? gimbalLimitRad : 0.15;
  const gp = Math.max(-1, Math.min(1, frame[46] / lim));
  const gy = Math.max(-1, Math.min(1, frame[47] / lim));
  ctx.strokeStyle = colors.warning;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, rad * 0.66, 0, Math.PI * 2);
  ctx.stroke();
  const nx = gy * rad * 0.62;
  const ny = -gp * rad * 0.62;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(nx, ny - 4);
  ctx.lineTo(nx, ny + 4);
  ctx.moveTo(nx - 4, ny);
  ctx.lineTo(nx + 4, ny);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = colors.borderStrong;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(c, c, rad, 0, Math.PI * 2);
  ctx.stroke();
}
