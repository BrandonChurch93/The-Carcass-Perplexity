import type { Rng } from '../../../core/rng';

type V = [number, number, number];
type Fork = { p: V; t: V; u: number };
export const LOCK_SEGMENTS = 8;

export interface LockStrand {
  a: V;
  b: V;
  c: V;
  bow: V;
  radius: number;
  aspect: number;
  tone: number;
  film: number;
  u0: number;
  u1: number;
  slack: number;
  drip: boolean;
}

const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V): V => mul(a, 1 / (Math.hypot(...a) || 1));
const UP: V = [0, 1, 0];

function branchFrame(t: V): [V, V] {
  const sideways = unit(cross(t, Math.abs(t[1]) > 0.94 ? [1, 0, 0] : UP));
  return [sideways, unit(cross(sideways, t))];
}

function junction(s: number): number {
  const t = Math.round(s * LOCK_SEGMENTS) / LOCK_SEGMENTS;
  return t + (0.36 / (2 * Math.PI)) * Math.sin(2 * Math.PI * t);
}

function locus(q: LockStrand, s: number): Fork {
  const k = s * (1 - s);
  const p = add(q.a, add(mul(q.b, s), add(mul(q.c, s * s), mul(q.bow, 16 * k * k))));
  const t = unit(add(q.b, add(mul(q.c, 2 * s), mul(q.bow, 32 * k * (1 - 2 * s)))));
  return { p, t, u: q.u0 + (q.u1 - q.u0) * s };
}

export function wetLocks(
  along: (s: number) => Fork,
  pathLength: number,
  start: number,
  tall: number,
  scale: number,
  tone: number,
  rng: Rng,
  floor: (x: number, z: number) => number,
  emit: (q: LockStrand) => void,
): void {
  const limit = pathLength * (1 - start);
  const end = (p: V): V => [p[0], Math.max(p[1], floor(p[0], p[2]) + 0.017), p[2]];
  for (let d = rng.range(0.008, 0.045) * tall; d < limit + 0.012 * tall; d += rng.range(0.053, 0.115) * tall) {
    const s = Math.min(0.995, start + d / pathLength);
    const pivot = along(s);
    const [side, over] = branchFrame(pivot.t);
    const skirt = rng.range(-1, 1);
    const elliptic = rng.range(-0.34, 0.42);
    const hang = 1 + 0.42 * Math.sin(d * 27 / tall + 4.1 * skirt);
    const lock = tall * scale * rng.range(0.087, 0.22) * (1.13 - 0.44 * s);
    const n = 4 + rng.int(5);
    const strands: LockStrand[] = [];
    for (let k = 0; k < n; k++) {
      const on = along(Math.min(0.999, Math.max(start, s + rng.range(-0.022, 0.019) * tall / pathLength)));
      const span = lock * rng.range(0.72, 1.35);
      const offset = (k - 0.5 * (n - 1)) / n;
      const out = skirt * 0.41 + offset * rng.range(0.24, 0.82) + rng.range(-0.23, 0.23);
      const arch = 0.18 + elliptic + rng.range(-0.12, 0.15);
      const hook = k === 0 && hang > 1.22 ? 0.21 : 0;
      const fall = (rng.range(0.14, 0.47) + 0.23 * s * s) * hang + hook;
      const goal = end(add(on.p, mul(add(add(mul(pivot.t, 0.84 - hook), mul(side, out)), add(mul(over, 0.35 * elliptic), mul(UP, -fall))), span)));
      const heading = unit(add(add(mul(on.t, 0.75), mul(side, out * 0.97)), add(mul(over, rng.range(-0.18, 0.24)), mul(UP, arch))));
      const b = mul(heading, span * rng.range(0.91, 1.25));
      const heft = k === 0 ? rng.range(0.78, 1) : rng.next();
      const q: LockStrand = {
        a: on.p, b, c: sub(sub(goal, on.p), b), bow: mul(add(mul(side, rng.range(-0.15, 0.17)), mul(over, rng.range(-0.10, 0.15))), span),
        radius: tall * (0.00075 + 0.0052 * heft ** 2.25), aspect: rng.range(0.52, 1.04),
        tone: Math.min(1, Math.max(0, tone + rng.range(-0.29, 0.27))), film: rng.range(0.08, 0.87),
        u0: on.u, u1: on.u + span / tall * 0.72, slack: -1, drip: k === 0 && heft > 0.36,
      };
      emit(q);
      strands.push(q);
      if (heft < 0.46 || rng.next() < 0.58) continue;
      const sprout = locus(q, junction(rng.range(0.34, 0.74)));
      const arc = span * rng.range(0.2, 0.59);
      const lateral = rng.range(-0.54, 0.54);
      const hanging = rng.next() < 0.39;
      const seek = end(add(sprout.p, mul(add(add(mul(sprout.t, hanging ? 0.27 : 0.68), mul(side, lateral)), mul(UP, hanging ? -1.05 : -0.33)), arc)));
      const b2 = mul(add(add(mul(sprout.t, 0.65), mul(side, lateral * 1.5)), mul(UP, rng.range(-0.28, 0.28))), arc);
      emit({ a: sprout.p, b: b2, c: sub(sub(seek, sprout.p), b2), bow: mul(side, arc * rng.range(-0.21, 0.25)),
        radius: tall * rng.range(0.00047, 0.0013), aspect: 0.91,
        tone: Math.min(1, q.tone + rng.range(-0.1, 0.15)), film: hanging ? 0.93 : rng.range(0.12, 0.62),
        u0: sprout.u, u1: sprout.u + arc / tall * 0.9, slack: rng.range(0, 6.283), drip: hanging });
    }

    // Water strings connect nearby filaments. Their ends share the wind coordinates of the two sides.
    for (let k = 0; k < 2; k++) {
      if (rng.next() < 0.28) continue;
      const a = locus(strands[rng.int(n)] as LockStrand, junction(rng.range(0.34, 0.81)));
      const z = locus(strands[rng.int(n)] as LockStrand, junction(rng.range(0.43, 0.91)));
      const delta = sub(z.p, a.p);
      const len = Math.hypot(...delta);
      if (len < tall * 0.009 || len > tall * 0.051) continue;
      const b = add(delta, mul(UP, -len * rng.range(0.66, 1.47)));
      emit({ a: a.p, b, c: sub(delta, b), bow: mul(side, len * rng.range(-0.15, 0.15)),
        radius: tall * rng.range(0.00029, 0.00054), aspect: 0.95, tone: 0.47 + 0.36 * rng.next(), film: 1.35,
        u0: a.u, u1: z.u, slack: -1, drip: false });
    }
  }
}
