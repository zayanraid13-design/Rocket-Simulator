// Quaternion helpers for the 3D renderer: ECI to Three Y-up frame and body-to-world orientation.
export const OMEGA_E = 7.2921150e-5;
const S = Math.SQRT1_2;
// Rx(-90deg): ECI (x, y, z) maps to Three (x, z, -y).
const C_Q = [S, -S, 0, 0];
const C_INV = [S, S, 0, 0];
// Fixed basis taking body +X up to Three +Y and body +Y right to Three +X.
const M0 = [0, S, S, 0];

export function quatMul(a, b) {
  const aw = a[0];
  const ax = a[1];
  const ay = a[2];
  const az = a[3];
  const bw = b[0];
  const bx = b[1];
  const by = b[2];
  const bz = b[3];
  return [
    aw * bw - ax * bx - ay * by - az * bz,
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
  ];
}

export function quatNormalize(q) {
  const n = Math.hypot(q[0], q[1], q[2], q[3]);
  if (!(n > 1e-12) || !Number.isFinite(n)) return [1, 0, 0, 0];
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
}

// q_(I<-B) in inertial axes to Three world quaternion with body +X pointing along mesh +Y.
export function bodyQuatToThree(q) {
  const n = quatNormalize(q);
  const eci = quatMul(quatMul(C_Q, n), C_INV);
  return quatMul(eci, M0);
}

// ECI vector in meters to Three scene coordinates in kilometers.
export function eciToThree(x, y, z, out) {
  out[0] = x * 0.001;
  out[1] = z * 0.001;
  out[2] = -y * 0.001;
  return out;
}

export function eciDirectionToThree(x, y, z, out) {
  out[0] = x;
  out[1] = z;
  out[2] = -y;
  const n = Math.hypot(out[0], out[1], out[2]);
  if (!(n > 1e-12) || !Number.isFinite(n)) {
    out[0] = 0;
    out[1] = 1;
    out[2] = 0;
    return out;
  }
  out[0] /= n;
  out[1] /= n;
  out[2] /= n;
  return out;
}

export function finiteNum(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function clampNum(value, lo, hi) {
  return value < lo ? lo : value > hi ? hi : value;
}
