import type { V3 } from './animal';

const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const length = (a: V3): number => Math.hypot(...a);
const scaled = (a: V3, t: number): V3 => [a[0] * t, a[1] * t, a[2] * t];
const along = (a: V3, b: V3, t: number): V3 => [a[0] + b[0] * t, a[1] + b[1] * t, a[2] + b[2] * t];
const unit = (a: V3): V3 => scaled(a, 1 / (length(a) || 1));

/** Flex the loaded leg above its metatarsus rather than sweeping the whole lower leg. The hock can travel on the
 * sphere about the fixed ankle only so far as the two upper bones can reach. They then meet on their usual knee side. */
export function bearingHock(hip: V3, knee: V3, hock: V3, ankle: V3, femur: number, tibia: number, meta: number, settle: number): [V3, V3] | null {
  const up = minus(hip, ankle);
  const d = length(up);
  if (d < 1e-5) return null;
  const axis = scaled(up, 1 / d);
  const stock = unit(minus(hock, ankle));
  let aim = unit(along(scaled(stock, 1 - settle), [0, 1, 0], settle));
  // Keep a little bend in the upper leg even at the edge of its reach.
  const reach = (femur + tibia) * 0.9997;
  const least = (d * d + meta * meta - reach * reach) / (2 * d * meta);
  if (least >= 1) return null;
  const coincident = dot(aim, axis);
  if (coincident < least) {
    const across = unit(along(aim, axis, -coincident));
    aim = along(scaled(axis, least), across, Math.sqrt(1 - least * least));
  }
  const lower = along(ankle, aim, meta);
  const leg = minus(lower, hip);
  const span = length(leg);
  if (span < 1e-5 || span <= Math.abs(femur - tibia)) return null;
  const line = scaled(leg, 1 / span);
  const old = minus(knee, hip);
  const side = along(old, line, -dot(old, line));
  if (length(side) < 1e-5) return null;
  const at = (femur * femur - tibia * tibia + span * span) / (2 * span);
  const bend = Math.sqrt(Math.max(0, femur * femur - at * at));
  return [along(along(hip, line, at), unit(side), bend), lower];
}
