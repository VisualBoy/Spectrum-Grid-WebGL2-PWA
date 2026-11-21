/**
 * Procedural camera motion math ported from Klak.Motion (BrownianMotion + SmoothFollow).
 * Zero-GC scalar spring channels and 2D Simplex Fractional Brownian Motion.
 */

export interface SpringChannel {
  value: number;
  velocity: number;
}

export function createSpringChannel(initial = 0): SpringChannel {
  return { value: initial, velocity: 0 };
}

const TWO_PI = Math.PI * 2.0;

export function wrapPi(angle: number): number {
  let a = (angle + Math.PI) % TWO_PI;
  if (a < 0) a += TWO_PI;
  return a - Math.PI;
}

/**
 * Critically damped spring solver (Klak.Motion.SmoothFollow.Interpolator.DampedSpring).
 */
export function stepDampedSpring(
  ch: SpringChannel,
  target: number,
  speed: number,
  dt: number
): number {
  if (speed <= 0) return ch.value;
  const clampedDt = Math.min(0.08, Math.max(0.0, dt));
  const n1 = ch.velocity - (ch.value - target) * (speed * speed * clampedDt);
  const n2 = 1.0 + speed * clampedDt;
  ch.velocity = n1 / (n2 * n2);
  ch.value += ch.velocity * clampedDt;
  return ch.value;
}

/**
 * Shortest-arc critically damped angular spring solver in [-PI, PI].
 * Supports continuous endless linear rotation as well as shortest-path return to 0.
 */
export function stepAngularDampedSpring(
  ch: SpringChannel,
  target: number,
  speed: number,
  dt: number
): number {
  if (speed <= 0) return ch.value;
  const clampedDt = Math.min(0.08, Math.max(0.0, dt));
  const diff = wrapPi(ch.value - target);
  const n1 = ch.velocity - diff * (speed * speed * clampedDt);
  const n2 = 1.0 + speed * clampedDt;
  ch.velocity = n1 / (n2 * n2);
  ch.value = wrapPi(ch.value + ch.velocity * clampedDt);
  return ch.value;
}

// Fast 2D Simplex Noise (Gustavson / Ashima algorithm, zero allocations)
const F2 = 0.5 * (Math.sqrt(3.0) - 1.0);
const G2 = (3.0 - Math.sqrt(3.0)) / 6.0;

function mod289Scalar(x: number): number {
  return x - Math.floor(x * (1.0 / 289.0)) * 289.0;
}

function permuteScalar(x: number): number {
  return mod289Scalar((x * 34.0 + 1.0) * x);
}

function fract(x: number): number {
  return x - Math.floor(x);
}

/**
 * Returns 2D simplex noise in approximately [-1, 1].
 */
export function snoise2D(vx: number, vy: number): number {
  const s = (vx + vy) * F2;
  const ix = Math.floor(vx + s);
  const iy = Math.floor(vy + s);

  const t = (ix + iy) * G2;
  const X0 = ix - t;
  const Y0 = iy - t;
  const x0 = vx - X0;
  const y0 = vy - Y0;

  const i1 = x0 > y0 ? 1 : 0;
  const j1 = x0 > y0 ? 0 : 1;

  const x1 = x0 - i1 + G2;
  const y1 = y0 - j1 + G2;
  const x2 = x0 - 1.0 + 2.0 * G2;
  const y2 = y0 - 1.0 + 2.0 * G2;

  const ii = mod289Scalar(ix);
  const jj = mod289Scalar(iy);

  const p0 = permuteScalar(permuteScalar(jj) + ii);
  const p1 = permuteScalar(permuteScalar(jj + j1) + ii + i1);
  const p2 = permuteScalar(permuteScalar(jj + 1.0) + ii + 1.0);

  let n0 = 0.0;
  let t0 = 0.5 - x0 * x0 - y0 * y0;
  if (t0 > 0) {
    t0 *= t0;
    const gx0 = 2.0 * fract(p0 * (1.0 / 41.0)) - 1.0;
    const gy0 = Math.abs(gx0) - 0.5;
    const ox0 = Math.floor(gx0 + 0.5);
    const gx0c = gx0 - ox0;
    const norm0 = 1.79284291400159 - 0.85373472095314 * (gx0c * gx0c + gy0 * gy0);
    n0 = t0 * t0 * norm0 * (gx0c * x0 + gy0 * y0);
  }

  let n1 = 0.0;
  let t1 = 0.5 - x1 * x1 - y1 * y1;
  if (t1 > 0) {
    t1 *= t1;
    const gx1 = 2.0 * fract(p1 * (1.0 / 41.0)) - 1.0;
    const gy1 = Math.abs(gx1) - 0.5;
    const ox1 = Math.floor(gx1 + 0.5);
    const gx1c = gx1 - ox1;
    const norm1 = 1.79284291400159 - 0.85373472095314 * (gx1c * gx1c + gy1 * gy1);
    n1 = t1 * t1 * norm1 * (gx1c * x1 + gy1 * y1);
  }

  let n2 = 0.0;
  let t2 = 0.5 - x2 * x2 - y2 * y2;
  if (t2 > 0) {
    t2 *= t2;
    const gx2 = 2.0 * fract(p2 * (1.0 / 41.0)) - 1.0;
    const gy2 = Math.abs(gx2) - 0.5;
    const ox2 = Math.floor(gx2 + 0.5);
    const gx2c = gx2 - ox2;
    const norm2 = 1.79284291400159 - 0.85373472095314 * (gx2c * gx2c + gy2 * gy2);
    n2 = t2 * t2 * norm2 * (gx2c * x2 + gy2 * y2);
  }

  return 70.0 * (n0 + n1 + n2);
}

/**
 * Multi-octave Fractional Brownian Motion (normalized by 0.75 per Klak.Motion.BrownianMotion).
 */
export function fbm2D(x: number, y: number, octaves = 2): number {
  const n = Math.max(0, Math.min(3, Math.round(octaves)));
  if (n === 0) return 0.0;
  let px = x;
  let py = y;
  let f = 0.0;
  let w = 0.5;
  let norm = 0.0;
  for (let i = 0; i < n; i++) {
    f += w * snoise2D(px, py);
    norm += w;
    px *= 2.0;
    py *= 2.0;
    w *= 0.5;
  }
  return f / Math.max(1e-4, norm);
}

export function setQuatAxisX(out: Float64Array, rad: number): void {
  const h = rad * 0.5;
  out[0] = Math.sin(h);
  out[1] = 0;
  out[2] = 0;
  out[3] = Math.cos(h);
}

export function setQuatAxisY(out: Float64Array, rad: number): void {
  const h = rad * 0.5;
  out[0] = 0;
  out[1] = Math.sin(h);
  out[2] = 0;
  out[3] = Math.cos(h);
}

export function setQuatAxisZ(out: Float64Array, rad: number): void {
  const h = rad * 0.5;
  out[0] = 0;
  out[1] = 0;
  out[2] = Math.sin(h);
  out[3] = Math.cos(h);
}

export function mulQuat(out: Float64Array, a: Float64Array, b: Float64Array): void {
  const ax = a[0],
    ay = a[1],
    az = a[2],
    aw = a[3];
  const bx = b[0],
    by = b[1],
    bz = b[2],
    bw = b[3];
  out[0] = aw * bx + ax * bw + ay * bz - az * by;
  out[1] = aw * by - ax * bz + ay * bw + az * bx;
  out[2] = aw * bz + ax * by - ay * bx + az * bw;
  out[3] = aw * bw - ax * bx - ay * by - az * bz;
}

export function normalizeQuat(q: Float64Array): void {
  const len = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  q[0] /= len;
  q[1] /= len;
  q[2] /= len;
  q[3] /= len;
}

export function rotateVec3ByQuat(
  out: Float64Array,
  q: Float64Array,
  vx: number,
  vy: number,
  vz: number
): void {
  const qx = q[0],
    qy = q[1],
    qz = q[2],
    qw = q[3];
  const tx = 2.0 * (qy * vz - qz * vy);
  const ty = 2.0 * (qz * vx - qx * vz);
  const tz = 2.0 * (qx * vy - qy * vx);
  out[0] = vx + qw * tx + (qy * tz - qz * ty);
  out[1] = vy + qw * ty + (qz * tx - qx * tz);
  out[2] = vz + qw * tz + (qx * ty - qy * tx);
}

