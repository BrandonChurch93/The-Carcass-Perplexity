import type { Foot, V3 } from './animal';

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const fade = (a: number, b: number, v: number): number => {
  const p = clamp((v - a) / (b - a), 0, 1);
  return p * p * (3 - 2 * p);
};
const window = (t: number, a: number, b: number, c: number, d: number): number =>
  fade(a, b, t) * (1 - fade(c, d, t));

// These are the isolated steps and reach visible in the two close views, relative to each view's key.
export const surveyLoad = (t: number): number => window(t, -0.2, -0.025, 1.64, 1.767);
export const rimLoad = (t: number): number => window(t, 0, 0.13, 0.90, 1.00);
export const reachBrace = (t: number): number => window(t, 1.633, 1.943, 2.027, 2.367);

// Unload before the heel rises, but don't fake a touch when the foot is still there in the air.
export function walkRelease(phase: number, duty: number, lift: number, k: number, lead: number): number {
  return Math.max(fade(duty - lead, duty + 0.012, phase) * (1 - fade(0.978, 1, phase)), fade(0.003 * k, 0.025 * k, lift));
}

export interface BodyLoad {
  hips: V3;
  breast: V3;
  knees: V3[];
  hipRoll: number;
  chestRoll: number;
}

/** Body skin only. The legs holding it up are the very same solved legs the gait and water use. */
export function bearingLoad(
  k: number, gait: number, brace: number, feet: readonly Foot[], unloaded: readonly number[],
  fore: V3, side: V3, bones: Float32Array,
): BodyLoad {
  const caught = feet.map((p) => p.lift > 0.002 ? 0 : window(p.since, 0, 0.082, 0.146, 0.35));
  const off = unloaded.map((u, j) => u * (1 - 0.86 * caught[j]!));
  const weight = off.map((u, j) => 0.065 + (1 - u) ** 1.6 + 1.9 * caught[j]!);
  const shift = (a: number, b: number): { x: number; z: number; bank: number } => {
    const bank = (weight[b]! - weight[a]!) / (weight[a]! + weight[b]!);
    const x = 0.5 * bank * (feet[b]!.x - feet[a]!.x);
    const z = 0.5 * bank * (feet[b]!.z - feet[a]!.z);
    return { x, z, bank };
  };
  const rear = shift(0, 2);
  const front = shift(1, 3);
  const rearCatch = Math.max(caught[0]!, caught[2]!);
  const frontCatch = Math.max(caught[1]!, caught[3]!);
  const rearFree = Math.max(off[0]!, off[2]!);
  const frontFree = Math.max(off[1]!, off[3]!);
  const carry = (x: number): number => gait * clamp(x, -0.16 * k, 0.16 * k);
  const hips: V3 = [carry(0.79 * rear.x + 0.15 * front.x), -gait * k * (0.040 * rearFree + 0.115 * rearCatch), carry(0.79 * rear.z + 0.15 * front.z)];
  const breast: V3 = [carry(0.72 * front.x + 0.20 * rear.x), -gait * k * (0.036 * frontFree + 0.073 * frontCatch + 0.034 * rearCatch), carry(0.72 * front.z + 0.20 * rear.z)];
  let hipRoll = -0.065 * k * gait * rear.bank;
  let chestRoll = -0.063 * k * gait * front.bank;
  // For a long reach, load the forward-most planted forefoot before the neck sweeps ahead.
  const frontAt = (j: number): number => {
    const p = feet[j]!;
    return p.x * fore[0] + p.z * fore[2];
  };
  const leading = frontAt(1) > frontAt(3) ? 1 : 3;
  const trailing = leading === 1 ? 3 : 1;
  const lead = feet[leading]!.lift <= 0.006 ? leading : trailing;
  if (brace > 0) {
    const p = feet[lead]!;
    const gapX = p.x - (bones[6]! + bones[12]!) / 2;
    const gapZ = p.z - (bones[8]! + bones[14]!) / 2;
    const along = clamp(gapX * fore[0] + gapZ * fore[2] + 0.076 * k, 0.036 * k, 0.15 * k) * brace;
    const across = clamp(gapX * side[0] + gapZ * side[2], -0.18 * k, 0.18 * k) * 0.72 * brace;
    const bx = fore[0] * along + side[0] * across;
    const bz = fore[2] * along + side[2] * across;
    breast[0] += bx;
    breast[1] -= 0.098 * k * brace;
    breast[2] += bz;
    hips[0] -= 0.12 * bx;
    hips[2] -= 0.12 * bz;
    chestRoll -= 0.035 * k * brace * clamp(across / (0.075 * k * brace), -1, 1);
    hipRoll *= 1 - 0.5 * brace;
  }
  const knees = feet.map((p, j): V3 => {
    const own = j < 2 ? -1 : 1;
    const bank = j % 2 === 0 ? rear.bank : front.bank;
    const bearing = Math.max(0, own * bank);
    const flex = (1 - fade(0.003 * k, 0.024 * k, p.lift)) * k
      * (gait * (0.089 * caught[j]! + 0.035 * bearing) + (j === lead ? 0.071 * brace : 0));
    const hip = (1 + j) * 3;
    const knee = (5 + j) * 3;
    const x = bones[knee]! - 0.5 * (bones[hip]! + p.x);
    const z = bones[knee + 2]! - 0.5 * (bones[hip + 2]! + p.z);
    const l = Math.hypot(x, z) || 1;
    return [x * flex / l, -0.27 * flex, z * flex / l];
  });
  return { hips, breast, knees, hipRoll, chestRoll };
}
