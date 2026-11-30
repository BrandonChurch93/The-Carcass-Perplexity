import { aimHeadAt, headInPlace, type Pose } from './body';

const fract = (x: number): number => x - Math.floor(x);
const clamp = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number): number => {
  const u = clamp((x - a) / (b - a));
  return u * u * (3 - 2 * u);
};

/** A small monotone offset to the world-time gait. Each of these animals accelerates through its own bout. */
export function wideStride(t: number, age: number, seed: number): number {
  const u = Math.max(0, age - 0.055);
  if (u === 0) return t;
  const k = fract(seed * 71.83);
  const q = fract(seed * 138.47);
  const travel = Math.min(u, 6.4);
  return t + smooth(0, 0.75, u) * ((0.26 * k - 0.13) * travel + 0.17 * Math.sin(travel * (0.52 + 0.21 * q)));
}

/** Load the foot already on the bed. The shoulder and neck follow, each at a lag, without sliding the ankle target. */
export function wideWeight(p: Pose, age: number, moving: number, left: number, right: number, watch: number): void {
  const u = age - 0.055;
  if (u <= 0) return;
  const k = fract(p.seed * 61.73);
  const q = fract(p.seed * 166.23);
  const r = fract(p.seed * 143.59);
  const live = smooth(0, 0.83 + 0.34 * r, u);
  const support = Math.max(left + right, 0.01);
  const loaded = (left - right) / support;
  const slow = (0.7 + 0.31 * k) * u + q * 7.2;
  const lean = 0.66 * loaded + (0.36 - 0.22 * Math.abs(loaded)) * Math.sin(slow);
  const settle = 0.5 + 0.5 * Math.sin(slow + 0.63 * Math.sin(u * (0.44 + 0.21 * r) + k));
  const yield0 = (0.05 + 0.08 * settle + 0.056 * Math.abs(loaded)) * live * Math.min(1, 0.7 + 0.29 * support);
  const ahead = (0.11 * moving - 0.115 * settle + 0.02 * Math.cos(slow)) * live * p.size;
  const across = lean * (0.17 + 0.045 * moving) * live * p.size;
  const sy = Math.sin(p.yaw);
  const cy = Math.cos(p.yaw);
  const head = headInPlace(p);
  p.x += sy * ahead - cy * across;
  p.z += cy * ahead + sy * across;
  p.y -= yield0 * p.size;
  p.roll -= 0.17 * lean * live;
  p.pitch += (0.09 * moving - 0.066 * settle) * live - 0.072 * watch;

  // Keep the reach itself on the pool. The head can trail sideways and the folded sail settles later than the hips.
  const lag = Math.sin(slow - 0.27 - 0.31 * r);
  const turn = ((0.20 * lag - 0.09 * loaded) * live + (k < 0.5 ? -0.27 : 0.27) * watch) * p.size;
  head[0] -= sy * 0.18 * watch * p.size;
  head[1] += 0.79 * watch * p.size;
  head[2] -= cy * 0.18 * watch * p.size;
  head[0] -= cy * turn;
  head[2] += sy * turn;
  aimHeadAt(p, head);
  p.headPitch += 0.45 * watch;
  p.headYaw += 0.14 * lag * live + (k < 0.5 ? -0.33 : 0.33) * watch;
  p.sail += (0.055 + 0.07 * moving) * Math.sin(slow - 0.49) * live;
  const opening = smooth(0.17, 0.92, 0.43 + 0.57 * lag) * live * (0.12 + 0.17 * q);
  p.open[k < 0.5 ? 0 : 1] += opening;
}
