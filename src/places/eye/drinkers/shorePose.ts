import { foreTransferAt, standPose, type Drinker, type Ground } from './herd';
import { keepMuzzle, solve, type Pose, type Solved } from './skeleton';

// Find the reach using the shore pose before the small transfer. A planted shore muzzle keeps that contact.
function reachAt(d: Drinker, t: number, ground: Ground, into: Float32Array): number {
  const low = d.down(t);
  if (low < 0.3 || d.level !== undefined) return 1;
  let lo = 0.6;
  let hi = 1.3;
  for (let i = 0; i < 12; i++) {
    const mid = 0.5 * (lo + hi);
    const muzzle = solve(d.build, { ...standPose(d, t, ground, mid), neck: [mid, mid, mid, mid, mid] }, into).muzzle;
    if (muzzle[1] > Math.max(0, ground(muzzle[0], muzzle[2])) - 0.04 * d.build.size) lo = mid;
    else hi = mid;
  }
  // A head on its way to or from the surface does not jump into its range of reach.
  const on = Math.min(1, Math.max(0, (low - 0.3) / 0.4));
  return 1 + (0.5 * (lo + hi) - 1) * on * on * (3 - 2 * on);
}

export function poseFor(d: Drinker, t: number, ground: Ground, into: Float32Array): Pose {
  return standPose(d, t, ground, reachAt(d, t, ground, into));
}

export function solvePose(d: Drinker, t: number, ground: Ground, into: Float32Array, anchor: Float32Array, transfer = true): Solved {
  const reach = reachAt(d, t, ground, into);
  const neutral = standPose(d, t, ground, reach);
  if (!transfer || !foreTransferAt(d, t)) return solve(d.build, neutral, into);
  const held = solve(d.build, neutral, anchor);
  const live = solve(d.build, standPose(d, t, ground, reach, true), into);
  return keepMuzzle(live, held);
}
