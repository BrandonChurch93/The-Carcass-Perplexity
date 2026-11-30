import { BONES, HIP, TOES, TOE_STEPS, aimHeadAt, headInPlace, inPlace, type Foot, type Pose } from './body';
import type { At, Step } from './gait';

const fract = (x: number): number => x - Math.floor(x);
const clamp = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number): number => {
  const u = clamp((x - a) / (b - a));
  return u * u * (3 - 2 * u);
};
const mix = (a: number, b: number, u: number): number => a + (b - a) * u;

type Bed = (x: number, z: number) => number;

/** Survey the splayed pads from a print on the bed, not from the frame or from the translated ankle. */
export function tidePads(at: At, size: number, bed: Bed): [number, number, number][][] {
  return TOES.map(([off, length]) => {
    const dx = Math.sin(at.yaw + off);
    const dz = Math.cos(at.yaw + off);
    return TOE_STEPS.slice(1).map((u) => {
      const x = at.x + dx * length * size * u;
      const z = at.z + dz * length * size * u;
      return [x, bed(x, z), z];
    });
  });
}

/** Roll on the forepads, carry clear, then lower to the next surveyed print. Both prints are fixed in the place. */
export function tideStep(foot: Foot, old: Pick<Step, 'carry' | 'roll'>, from: At, to: At, size: number, bed: Bed, weight: number): number {
  const u = old.carry;
  const flying = u > 0;
  const carry = smooth(0.065, 0.95, u);
  const arc = Math.sin(Math.PI * u) ** 0.94;
  const peel = 0.54 * (flying ? 1 - smooth(0.035, 0.24, u) : smooth(0.26, 1, old.roll));
  const toeUp = 0.23 * smooth(0.56, 0.81, u) * (1 - smooth(0.83, 1, u));
  const yaw = mix(from.yaw, to.yaw, carry);
  const x0 = mix(from.x, to.x, carry);
  const z0 = mix(from.z, to.z, carry);
  const heel = 0.25 * size * (1 - Math.cos(peel));
  const lift = size * (0.58 * arc + 0.25 * Math.sin(peel));
  const y0 = mix(bed(from.x, from.z), bed(to.x, to.z), carry);
  foot.x = mix(foot.x, x0 + Math.sin(yaw) * heel, weight);
  foot.z = mix(foot.z, z0 + Math.cos(yaw) * heel, weight);
  foot.y = mix(foot.y, y0 + BONES.ankle * size + lift, weight);
  foot.yaw = mix(foot.yaw, yaw, weight);
  foot.droop = mix(foot.droop, peel + 0.27 * arc - toeUp, weight);
  const front = flying ? u < 0.5 ? 1 - smooth(0.076, 0.22, u) : smooth(0.875, 0.997, u) : 1;
  const rear = front * (1 - smooth(0.02, 0.29, peel)) * (1 - 0.80 * smooth(0.03, 0.15, toeUp));
  if (front > 0) {
    foot.pads = tidePads(flying && u >= 0.5 ? to : from, size, bed);
    foot.padWeight = [weight * front, weight * rear];
  }
  return foot.y - y0 - BONES.ankle * size;
}

/** Settle the pelvis over the loaded print before the leg reaches its anatomical limit, rather than shorten the ankle target. */
export function tideReach(p: Pose, weight: number): void {
  const span = (BONES.thigh + BONES.shank) * 0.992 * p.size;
  let give = 0;
  for (let leg = 0; leg < 2; leg++) {
    const hip = inPlace(p, [HIP[0], HIP[1], leg === 0 ? HIP[2] : -HIP[2]]);
    const foot = p.feet[leg] as Foot;
    const side = Math.hypot(hip[0] - foot.x, hip[2] - foot.z);
    const rise = Math.sqrt(Math.max(0.15 * span * span, span * span - side * side));
    give = Math.max(give, hip[1] - foot.y - rise);
  }
  if (give <= 0) return;
  const head = headInPlace(p);
  p.y -= weight * Math.min(0.24 * p.size, give);
  aimHeadAt(p, head);
}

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
