// One that leaves the flats before the wall: it dips, shifts off one foot, then levers out of its last toe print on the first downstroke.
// Both its body and the separate timing of the feet are poses from the time alone.
import type { Flying, LaunchFeet } from './flier';
import { footOf } from './flier';

export interface Leaver {
  /** Where it stands, and the ground there. */
  x: number;
  z: number;
  bed: number;
  /** The way it leaves (0 along z) and the speed it comes to, metres a second. */
  yaw: number;
  speed: number;
  /** The launch cue in seconds of the place. The last toe leaves at cue + PUSH. */
  t: number;
  size: number;
  seed: number;
  /** A brief offset for the two middle silhouettes crossing in the lens. */
  sailSettle: number;
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How fast it gathers way, metres a second each second, and what it leaves the ground with. */
const GATHER = 12;
const OFF = 1.5;
/** The push: the legs go straight under it in this long, and only then do the feet leave. */
const PUSH = 0.14;

/** Metres gone along its way, `tau` seconds from the launch cue. */
export const gone = (l: Leaver, tau: number): number => {
  if (tau <= 0) return 0;
  const full = (l.speed - OFF) / GATHER;
  return tau < full ? OFF * tau + 0.5 * GATHER * tau * tau : OFF * full + 0.5 * GATHER * full * full + l.speed * (tau - full);
};

/** The pose of a leaver at `seconds`, into `out`. Returns the time from its launch cue. */
export const leaving = (l: Leaver, seconds: number, out: Flying): number => {
  const tau = seconds - l.t;
  // The dip before the lift, and the lean ahead with it.
  const dip = smooth(-0.75, -0.16, tau) * (1 - smooth(-0.04, PUSH, tau));
  const onGround = Math.min(tau, PUSH);
  const legsDown = (t: number): number => 1 - 0.3 * smooth(-0.75, -0.16, t) * (1 - smooth(-0.04, PUSH, t)) + 0.1 * smooth(-0.04, PUSH, t);
  const pitchAt = (t: number): number => 0.1 - 0.24 * smooth(-0.75, -0.16, t) * (1 - smooth(-0.04, PUSH, t)) + 0.5 * smooth(-0.02, 0.3, t) * (1 - 0.8 * smooth(0.35, 1.5, t));
  const pitch = pitchAt(tau);
  // On the ground its feet hold their place under it: the shoulders stand where the legs and the lean put them.
  const foot = footOf(legsDown(onGround));
  const lean = pitchAt(onGround);
  const stand = -(foot[0] * Math.sin(lean) + foot[1] * Math.cos(lean)) * l.size;
  const air = Math.max(0, tau - PUSH);
  // It keeps low: a wing's length over the water and no more, until it is well away.
  const rise = (0.75 + 0.55 * l.seed) * l.size * (1 - Math.exp(-air * 2.2)) + 0.3 * air + 0.25 * Math.sin(air * (1.1 + 0.6 * l.seed) + l.seed * 9) * smooth(0.5, 1.5, air);
  // Shifting its weight while it waits: it rocks, each in its own time.
  const rock = tau < 0 ? 0.03 * Math.sin(seconds * (1.3 + 0.9 * l.seed) + l.seed * 30) * (1 - dip) : 0;
  const d = gone(l, tau);
  out.x = l.x + Math.sin(l.yaw) * d;
  out.z = l.z + Math.cos(l.yaw) * d;
  out.y = l.bed + stand + rise;
  out.yaw = l.yaw;
  out.pitch = pitch + rock;
  out.roll = 0.06 * Math.sin(seconds * (0.8 + 0.5 * l.seed) + l.seed * 17) * smooth(0.3, 1.2, tau);
  out.size = l.size;
  out.tone = 0.66 + 0.2 * l.seed;
  // The sails come out and up as it dips; the first stroke down is the push, and the strokes slow as it gathers way.
  out.drawn = 1 - smooth(-0.6, -0.08, tau);
  out.deep = smooth(-0.6, -0.05, tau);
  out.stroke = tau < 0 ? -0.5 * (1 - smooth(-0.6, 0, tau)) : (7.2 + 3.8 * l.seed) * tau + 3.4 * (1 - Math.exp(-tau * 1.6)) + 6.283 * ((l.seed * 7.3) % 1) * smooth(0.15, 1.1, tau);
  out.neck = 0.55 - 0.4 * smooth(-0.3, 0.15, tau) + 0.25 * smooth(0.8, 2.2, tau);
  out.legs = tau < PUSH ? legsDown(tau) : 1.1 * (1 - smooth(PUSH, 0.75 + 0.3 * l.seed, tau));
  return tau;
};

/** Once only, find both toe prints on the very bed on which the flyer stands. */
export function launchPrints(l: Leaver, bed: (x: number, z: number) => number): LaunchFeet {
  const sy = Math.sin(l.yaw);
  const cy = Math.cos(l.yaw);
  const foot = (leg: number): LaunchFeet[number] => {
    const bears = leg === (l.seed < 0.5 ? 0 : 1);
    const left = (leg === 0 ? 1 : -1) * (0.172 + 0.024 * l.seed) * l.size;
    const ahead = (-0.215 + (bears ? 0.025 : -0.095) + 0.046 * (l.seed - 0.5)) * l.size;
    const x = l.x + sy * ahead - cy * left;
    const z = l.z + cy * ahead + sy * left;
    return { print: [x, bed(x, z), z], hold: 1, heel: 0.11, legs: 1, splay: 0, trail: 0 };
  };
  return [foot(0), foot(1)];
}

/** Hold the last toe until the original lift cue; the unloaded side has already started its fold. */
export function launchLegs(l: Leaver, tau: number, legs: number, feet: LaunchFeet): LaunchFeet | undefined {
  if (tau >= 1.12) return undefined;
  for (let i = 0; i < feet.length; i++) {
    const foot = feet[i] as LaunchFeet[number];
    const bears = i === (l.seed < 0.5 ? 0 : 1);
    const release = bears ? PUSH : -0.030 + 0.042 * l.seed;
    foot.hold = 1 - smooth(release, release + (bears ? 0.112 : 0.147), tau);
    foot.heel = 0.11 + (bears ? 0.48 : 0.36) * smooth(release - 0.18, release + 0.018, tau);
    const flying = 1 - smooth(0.69, 1.12, tau);
    const fold = smooth(release - (bears ? 0.012 : 0.028), release + (bears ? 0.25 : 0.17) + 0.064 * l.seed, tau) * flying;
    const trail = bears ? 0.64 + 0.10 * l.seed : 0.36 + 0.12 * l.seed;
    foot.legs = legs + (trail - legs) * fold;
    foot.trail = (bears ? 0.57 : 0.79) * smooth(release + 0.01, release + (bears ? 0.25 : 0.17), tau) * flying;
    foot.splay = (bears ? 0.038 : 0.053) * flying;
  }
  return feet;
}

/** Separate first strokes after the set without changing the trajectory or the body ride. */
export const launchSails = (l: Leaver, tau: number): number =>
  (l.seed < 0.32 ? -1.03 - 0.48 * l.seed : 0.31 + 0.52 * l.seed) * smooth(0.025, 0.18, tau) * (1 - smooth(0.47, 1.18, tau))
  + l.sailSettle * smooth(0.46, 0.97, tau) * (1 - smooth(1.72, 2.30, tau));
