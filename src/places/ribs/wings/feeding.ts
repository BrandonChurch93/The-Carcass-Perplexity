// An action on planted feet: the loaded shoulder gives first, the neck stays on the pool until the pull, and the folded sails follow.
import { aimHeadAt, headInPlace, type Pose } from './body';

const smooth = (a: number, b: number, x: number): number => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
const pulse = (t: number, a: number, b: number, c: number, d: number): number => smooth(a, b, t) * (1 - smooth(c, d, t));

/** The two finite pool actions, in seconds from the feeding key. One close probe, then the tug that follows the shoulder. */
export const FEED_PULLS = [
  { start: -0.12, lean: -0.64, power: 0.94 },
  { start: 0.78, lean: 0.54, power: 1 },
] as const;

/** Water still held by the distal strands before the first pull drains back into the pool. */
export const attachedFilm = (t: number): number => pulse(t - FEED_PULLS[0].start, -0.035, 0.095, 0.18, 0.40);

/** Waders use the floor points already solved by the gait. Shift the pelvis, not the prints. */
export function weightFeed(p: Pose, t: number, hero: boolean, left: number, right: number): void {
  const support = Math.max(left + right, 0.001);
  const loadedSide = (left - right) / support;
  const counter = (p.seed - 0.5) * 0.62;
  const broad = hero ? pulse(t, -0.48, -0.13, 0.13, 0.40) : 0;
  const drive = hero ? pulse(t, 0.41, 0.70, 0.96, 1.24) : 0;
  const drag = hero ? pulse(t, 0.72, 1.03, 1.10, 1.46) : 0;
  const fold = hero ? pulse(t, 0.62, 0.96, 1.18, 1.61) : 0;
  const ease = hero ? pulse(t, 1.22, 1.48, 1.64, 1.85) : 0;
  const gather = hero ? 0 : pulse(t, -1.25 + counter, -0.74 + counter, -0.41 + counter, 0.25 + counter);
  const recover = hero ? 0 : pulse(t, 0.03 + counter, 0.47 + counter, 0.54 + counter, 1.18 + counter);
  if (broad + drive + drag + fold + ease + gather + recover === 0) return;

  const head = headInPlace(p);
  const s = Math.sin(p.yaw);
  const c = Math.cos(p.yaw);
  const floorWeight = 0.54 + 0.46 * Math.min(support * 0.72, 1);
  const side = (0.055 * broad + 0.13 * drive + 0.09 * gather) * (0.64 * loadedSide + 0.36 * (hero ? -1 : 1));
  const forward = (0.053 * broad + 0.091 * drive - 0.048 * ease - 0.064 * gather + 0.033 * recover) * floorWeight;
  p.x += p.size * (s * forward - c * side);
  p.z += p.size * (c * forward + s * side);
  p.y -= p.size * (0.05 * broad + 0.165 * drive + 0.043 * ease + 0.095 * gather - 0.056 * recover) * floorWeight;
  p.pitch += (0.018 * broad + 0.089 * drive - 0.038 * ease - 0.055 * gather + 0.026 * recover) * floorWeight;
  p.roll += -0.44 * side + 0.043 * fold - 0.028 * recover;
  // The tuft stays low while it is loaded; the pull trails a little out to one side rather than replaying its descent.
  head[0] += p.size * (-c * (0.12 * drag - 0.06 * ease) - s * (0.07 * drag + 0.045 * recover));
  head[1] += p.size * (0.045 * drag + 0.02 * ease - 0.054 * gather);
  head[2] += p.size * (s * (0.12 * drag - 0.06 * ease) - c * (0.07 * drag + 0.045 * recover));
  aimHeadAt(p, head);
  p.headPitch += 0.08 * drag - 0.05 * ease + 0.08 * gather;
  p.headYaw += 0.18 * drag - 0.08 * ease;
  p.sail += 0.11 * fold - 0.062 * ease + 0.055 * recover;
  p.open[0] = 0.09 * fold + 0.04 * gather;
  p.open[1] = 0.035 * fold + 0.075 * recover;
}
