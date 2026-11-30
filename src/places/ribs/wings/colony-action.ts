import { aimHeadAt, headInPlace, type Pose } from './body';
import type { Stance } from './roost';

const fract = (n: number): number => n - Math.floor(n);
const smooth = (a: number, b: number, x: number): number => {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** Finite gestures across the 3.5-second approach, with unlike timing, attack and recovery for each animal. */
export function perchAction(t: number, seed: number, delay = 0): number {
  const k = fract(seed * 19.31);
  const q = fract(seed * 163.81);
  const r = fract(seed * 69.28);
  const pulse = (x: number, strength: number): number =>
    strength * smooth(0, 0.34 + 0.24 * q, x) * (1 - smooth(0.62 + 0.26 * k, 1.20 + 0.39 * q, x));
  return Math.max(
    pulse(t - (2.4 * k - 0.6) - delay, 0.66 + 0.34 * r),
    pulse(t - (1.5 + 1.8 * q) - delay, 0.58 + 0.42 * (1 - r)),
  );
}

/** Let the pelvis lead the gesture. The far sail and the head follow, but the ankle targets never move. */
export function perchWeight(p: Pose, stance: Stance, t: number): void {
  const k = fract(p.seed * 59.17);
  const q = fract(p.seed * 83.71);
  const r = fract(p.seed * 137.91);
  const press = perchAction(t, p.seed);
  const neck = perchAction(t, p.seed, 0.09 + 0.08 * q);
  const near = perchAction(t, p.seed, 0.11 + 0.08 * q);
  const far = perchAction(t, p.seed, 0.24 + 0.12 * r);
  if (press + neck + near + far === 0) return;

  const reach = k < 0.30;
  const yield0 = k > 0.30 && k < 0.65;
  const fan = !reach && !yield0 && stance !== 1;
  const side = q < 0.5 ? 1 : -1;
  const lead = side < 0 ? 1 : 0;
  const follow = 1 - lead;
  const stand = stance === 2;
  const head = headInPlace(p);
  const sy = Math.sin(p.yaw);
  const cy = Math.cos(p.yaw);
  // First the joints give and the hips move over the bearing foot. A low animal has less height to give.
  const ahead = (reach ? 0.16 : yield0 ? -0.095 : 0.085) * press * p.size;
  const across = side * (stand ? 0.14 : 0.081) * press * p.size;
  p.x += sy * ahead - cy * across;
  p.z += cy * ahead + sy * across;
  p.y -= (stand ? 0.22 + 0.07 * r : stance === 1 ? 0.063 : 0.11 + 0.045 * r) * p.size * press;
  p.pitch += (reach ? 0.23 : yield0 ? -0.09 : 0.12) * press;
  p.roll -= side * (0.065 + 0.07 * r) * press;
  p.yaw -= side * (0.035 + 0.035 * r) * press;

  // Then it reaches along the ledge, draws back from a neighbour, or opens a sail and counterbalances.
  const forward = (reach ? 0.32 : yield0 ? -0.17 : 0.06) * neck * p.size;
  const aside = side * (yield0 ? -0.11 : 0.17) * neck * p.size;
  head[0] += sy * forward - cy * aside;
  head[1] += (reach ? -0.22 : yield0 ? 0.17 : 0.14) * neck * p.size;
  head[2] += cy * forward + sy * aside;
  aimHeadAt(p, head);
  p.headPitch += (reach ? -0.2 : yield0 ? 0.27 : -0.13) * neck;
  p.headYaw += side * (yield0 ? -0.31 : 0.24) * neck;
  p.rise += (reach ? -0.31 : yield0 ? 0.19 : 0.09) * neck;
  p.sail += (fan ? 0.15 : yield0 ? -0.12 : 0.068) * near - (fan ? 0.043 : 0.038) * far;
  const near0 = p.open[lead] as number;
  const far0 = p.open[follow] as number;
  p.open[lead] = Math.max(0, Math.min(1.45, near0 * (1 - 0.52 * near) + near * (fan ? 0.84 + 0.25 * r : reach ? 0.19 : 0.034)));
  p.open[follow] = Math.max(0, Math.min(1.45, far0 * (1 - 0.50 * far) + far * (fan ? 0.24 + 0.23 * r : 0.03)));
  if (p.tuck) {
    p.tuck[lead] = Math.max(0.02, Math.min(1, (p.tuck[lead] as number) + (fan ? -0.64 : yield0 ? 0.23 : -0.12) * near));
    p.tuck[follow] = Math.max(0.02, Math.min(1, (p.tuck[follow] as number) + (fan ? -0.27 : 0.19) * far));
  }
  if (p.drape) {
    // The loaded flank closes against the body. Slack runs into the other hem a moment after the pelvis yields.
    p.drape[lead] = Math.max(0.06, (p.drape[lead] as number) * (1 - (fan ? 0.71 : 0.48) * near));
    p.drape[follow] = Math.min(1.14, (p.drape[follow] as number) + (fan ? 0.23 : 0.48 + 0.19 * r) * far);
  }
}
