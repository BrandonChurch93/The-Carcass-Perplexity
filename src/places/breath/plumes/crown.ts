import type { Rng } from '../../../core/rng';

type V = [number, number, number];

export interface CrownKnot {
  p: V;
  radius: number;
  u: number;
}

export interface CrownStalk {
  knots: CrownKnot[];
  phase: number;
  seed: number;
}

interface Ridge extends CrownStalk {
  flatten: number;
}

export interface CrownPoint {
  p: V;
  n: V;
  weave: [number, number, number, number];
  u: number;
  phase: number;
}

export interface CrownContact {
  x: number;
  z: number;
  radius: number;
  stretch: number;
  yaw: number;
  strength: number;
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V): V => {
  const d = Math.hypot(...a) || 1;
  return [a[0] / d, a[1] / d, a[2] / d];
};

const CELL = 0.0063;
const PAD = 0.042;
const STALK_FLARE = [1.29, 1.21, 1.12, 0.95, 0.75, 0.39];
const TETS: ReadonlyArray<readonly [number, number, number, number]> = [[0, 1, 3, 7], [0, 3, 2, 7], [0, 2, 6, 7], [0, 6, 4, 7], [0, 4, 5, 7], [0, 5, 1, 7]];

/** One low, branching volume. Positive distances are outside; every route into the rock shares the stalks' surface. */
export function buildCrown(origin: V, tall: number, stalks: CrownStalk[], floor: (x: number, z: number) => number, rng: Rng): { points: CrownPoint[]; index: number[]; contacts: CrownContact[] } {
  const local = (p: V): V => [(p[0] - origin[0]) / tall, (p[1] - origin[1]) / tall, (p[2] - origin[2]) / tall];
  const world = (p: V): V => [origin[0] + p[0] * tall, origin[1] + p[1] * tall, origin[2] + p[2] * tall];
  const ground = (x: number, z: number): number => (floor(origin[0] + x * tall, origin[2] + z * tall) - origin[1]) / tall;
  const ridges: Ridge[] = [];
  const contacts: CrownContact[] = [];
  for (const s of stalks) {
    const copies = s.knots.map((k) => ({ ...k, p: local(k.p), radius: k.radius / tall }));
    const first = copies[0] as CrownKnot;
    // The upper envelope settles inside the living stem before its last join, not at a flat ring.
    const up = copies.map((k, i) => ({ ...k, radius: k.radius * (STALK_FLARE[i] ?? 0.39) }));
    const dx = first.p[0] * 0.53;
    const dz = first.p[2] * 0.53;
    const sock = { p: [dx, ground(dx, dz) - rng.range(0.025, 0.045), dz] as V, radius: first.radius * rng.range(1.19, 1.57), u: 0 };
    ridges.push({ ...s, flatten: 0.95, knots: [sock, ...up] });
  }

  const run = (from: V, angle: number, dist: number, radius: number, bend: number, seed: number, limbs: number): CrownKnot[] => {
    const knots: CrownKnot[] = [];
    for (let i = 0; i <= limbs; i++) {
      const t = i / limbs;
      const bearing = angle + bend * t + 0.19 * Math.sin(seed + t * 6.1) * t;
      const x = from[0] + Math.cos(bearing) * dist * t;
      const z = from[2] + Math.sin(bearing) * dist * t;
      const rock = ground(x, z);
      const wriggle = 0.004 * Math.sin(seed * 2.1 + t * 16.0) * t;
      const y = mix(from[1], rock + 0.026 * (1 - t) ** 2 - 0.023 * t ** 4 + wriggle, clamp(t * 3.7));
      const r = radius * (0.13 + 0.87 * (1 - t) ** 1.1) * (1 + 0.13 * Math.sin(seed * 2 + t * 11.1));
      knots.push({ p: [x, y, z], radius: r, u: 0 });
    }
    return knots;
  };
  const bearing = rng.range(0, 2 * Math.PI);
  for (let i = 0; i < 8; i++) {
    const angle = bearing + i * 0.7854 + rng.range(-0.39, 0.39);
    const x = Math.cos(angle) * rng.range(0.014, 0.055);
    const z = Math.sin(angle) * rng.range(0.014, 0.055);
    const radius = rng.range(0.028, 0.059);
    const from: V = [x, ground(x, z) + rng.range(0.006, 0.027), z];
    const reach = rng.range(0.14, 0.31);
    const seed = rng.range(0, 90);
    const main = run(from, angle, reach, radius, rng.range(-0.47, 0.47), seed, 8);
    ridges.push({ knots: main, phase: 0, flatten: rng.range(0.60, 0.87), seed });
    const a = main[1] as CrownKnot;
    const b = main[5] as CrownKnot;
    const mid = world([mix(a.p[0], b.p[0], 0.47), 0, mix(a.p[2], b.p[2], 0.47)]);
    const dx = b.p[0] - a.p[0];
    const dz = b.p[2] - a.p[2];
    const shade = radius * 0.63;
    contacts.push({ x: mid[0], z: mid[2], radius: shade * tall, stretch: clamp(Math.hypot(dx, dz) / shade * 0.65, 1, 4.5), yaw: Math.atan2(-dz, dx), strength: 0.39 + 0.14 * Math.sin(seed) ** 2 });
    if (i % 3 === 1) continue;
    const fork = main[2 + rng.int(3)] as CrownKnot;
    const out = angle + (i % 2 === 0 ? -1 : 1) * rng.range(0.48, 1.03);
    ridges.push({ knots: run(fork.p, out, reach * rng.range(0.37, 0.72), radius * rng.range(0.35, 0.62), rng.range(-0.6, 0.6), seed + 13, 6), phase: 0, flatten: 0.65, seed: seed + 13 });
  }

  const lo: V = [Infinity, Infinity, Infinity];
  const hi: V = [-Infinity, -Infinity, -Infinity];
  for (const { knots } of ridges) for (const { p, radius } of knots) {
    for (const k of [0, 1, 2] as const) {
      lo[k] = Math.min(lo[k], p[k] - 1.32 * radius - PAD - CELL);
      hi[k] = Math.max(hi[k], p[k] + 1.32 * radius + PAD + CELL);
    }
  }
  const [nx, ny, nz] = hi.map((h, i) => 1 + Math.ceil((h - (lo[i] as number)) / CELL)) as V;
  const slab = nx * ny;
  const length = slab * nz;
  const field = new Float32Array(length).fill(PAD);
  const route = new Float32Array(length).fill(PAD);
  const owners = new Uint8Array(length);
  const pointAt = (at: number): V => [lo[0] + (at % nx) * CELL, lo[1] + (Math.floor(at / nx) % ny) * CELL, lo[2] + Math.floor(at / slab) * CELL];
  const lower = (x: number, i: number): number => Math.floor((x - (lo[i] as number)) / CELL);
  const upper = (x: number, i: number): number => Math.ceil((x - (lo[i] as number)) / CELL);

  ridges.forEach(({ knots, flatten, seed }, owner) => {
    const touched: number[] = [];
    for (let j = 1; j < knots.length; j++) {
      const a = knots[j - 1] as CrownKnot;
      const b = knots[j] as CrownKnot;
      const delta = sub(b.p, a.p);
      const [dx, dy, dz] = delta;
      const den = dot(delta, delta) || 1;
      const pad = 1.32 * Math.max(a.radius, b.radius) + PAD;
      const [al, bl, cl] = a.p.map((q, k) => lower(Math.min(q, b.p[k] as number) - pad, k)) as V;
      const [ah, bh, ch] = a.p.map((q, k) => upper(Math.max(q, b.p[k] as number) + pad, k)) as V;
      const side = unit(cross(delta, Math.abs(dy) < 0.89 * Math.sqrt(den) ? [0, 1, 0] : [1, 0, 0]));
      const up = unit(cross(side, delta));
      for (let z = cl; z <= ch; z++) for (let y = bl; y <= bh; y++) {
        const qy = lo[1] + y * CELL - a.p[1];
        const qz = lo[2] + z * CELL - a.p[2];
        const row = z * slab + y * nx;
        for (let x = al; x <= ah; x++) {
          const at = row + x;
          const qx = lo[0] + x * CELL - a.p[0];
          const t = clamp((qx * dx + qy * dy + qz * dz) / den);
          const ex = qx - t * dx;
          const ey = qy - t * dy;
          const ez = qz - t * dz;
          const d = Math.sqrt(ex * ex + ey * ey / (flatten * flatten) + ez * ez);
          const r = mix(a.radius, b.radius, t);
          if (d > r * 1.27 + PAD || d - r * 1.27 > (route[at] as number)) continue;
          const s = ex * side[0] + ey * side[1] + ez * side[2];
          const v = ex * up[0] + ey * up[1] + ez * up[2];
          const around = Math.atan2(v, s);
          const along = (j + t) / knots.length;
          const rope = 1 + 0.105 * Math.sin(5 * around + seed + 2.4 * Math.sin(4.3 * along + seed)) + 0.052 * Math.sin(9 * around + 2.1 * seed - 6.1 * along);
          const f = d - r * rope;
          if (f >= (route[at] as number)) continue;
          if (route[at] === fieldPad) touched.push(at);
          route[at] = f;
        }
      }
    }
    for (const at of touched) {
      const before = field[at] as number;
      const f = route[at] as number;
      const p = pointAt(at);
      const join = mix(0.0185, 0.008, clamp((p[1] - 0.03) * 5));
      const overlap = Math.max(0, join - Math.abs(before - f)) / join;
      field[at] = Math.min(before, f) - 0.25 * join * overlap * overlap;
      if (f < before) owners[at] = owner;
      route[at] = fieldPad;
    }
  });

  const points: CrownPoint[] = [];
  const index: number[] = [];
  const seen = new Map<number, number>();
  const gradient = (a: number): V => [(field[a + 1] as number) - (field[a - 1] as number), (field[a + nx] as number) - (field[a - nx] as number), (field[a + slab] as number) - (field[a - slab] as number)];
  function edge(a: number, b: number): number {
    const key = Math.min(a, b) * length + Math.max(a, b);
    const known = seen.get(key);
    if (known !== undefined) return known;
    const fa = field[a] as number;
    const fb = field[b] as number;
    const t = clamp(fa / (fa - fb));
    const ap = pointAt(a);
    const bp = pointAt(b);
    const p: V = [mix(ap[0], bp[0], t), mix(ap[1], bp[1], t), mix(ap[2], bp[2], t)];
    const ga = gradient(a);
    const gb = gradient(b);
    const n = unit([mix(ga[0], gb[0], t), mix(ga[1], gb[1], t), mix(ga[2], gb[2], t)]);
    const ridge = ridges[owners[Math.abs(fa) < Math.abs(fb) ? a : b] as number] as Ridge;
    let best = Infinity;
    let along = 0;
    let around = 0;
    let u = 0;
    for (let j = 1; j < ridge.knots.length; j++) {
      const g = ridge.knots[j - 1] as CrownKnot;
      const h = ridge.knots[j] as CrownKnot;
      const delta = sub(h.p, g.p);
      const q = sub(p, g.p);
      const w = clamp(dot(q, delta) / (dot(delta, delta) || 1));
      const out: V = [q[0] - w * delta[0], q[1] - w * delta[1], q[2] - w * delta[2]];
      const distance = dot(out, out);
      if (distance >= best) continue;
      best = distance;
      const tangent = unit(delta);
      const side = unit(cross(delta, Math.abs(tangent[1]) < 0.89 ? [0, 1, 0] : [1, 0, 0]));
      const over = cross(side, tangent);
      around = 0.5 + Math.atan2(dot(out, over), dot(out, side)) / (2 * Math.PI);
      along = Math.hypot(g.p[0], g.p[1], g.p[2]) + Math.hypot(...delta) * w;
      u = mix(g.u, h.u, w);
    }
    const at = points.length;
    points.push({ p: world(p), n, u, phase: ridge.phase, weave: [along * tall, around, ridge.seed, mix(0.87, 0.57, clamp(u * 4.4))] });
    seen.set(key, at);
    return at;
  }
  function triangle(a: number, b: number, c: number): void {
    const pa = points[a] as CrownPoint;
    const pb = points[b] as CrownPoint;
    const pc = points[c] as CrownPoint;
    const d = cross(sub(pb.p, pa.p), sub(pc.p, pa.p));
    if (dot(d, pa.n) + dot(d, pb.n) + dot(d, pc.n) >= 0) index.push(a, b, c);
    else index.push(a, c, b);
  }
  const jumps = [0, 1, nx, nx + 1, slab, slab + 1, slab + nx, slab + nx + 1];
  for (let z = 0; z + 1 < nz; z++) for (let y = 0; y + 1 < ny; y++) for (let x = 0; x + 1 < nx; x++) {
    const at = z * slab + y * nx + x;
    let mask = 0;
    for (let k = 0; k < 8; k++) if ((field[at + (jumps[k] as number)] as number) < 0) mask |= 1 << k;
    if (mask === 0 || mask === 255) continue;
    for (const tet of TETS) {
      const inside: number[] = [];
      const outside: number[] = [];
      for (const k of tet) (mask & (1 << k) ? inside : outside).push(at + (jumps[k] as number));
      if (inside.length === 0 || inside.length === 4) continue;
      if (inside.length === 2) {
        const [a, b] = inside as [number, number];
        const [c, d] = outside as [number, number];
        const ac = edge(a, c);
        const ad = edge(a, d);
        const bc = edge(b, c);
        const bd = edge(b, d);
        triangle(ac, ad, bd);
        triangle(ac, bd, bc);
      } else {
        const [one, many] = inside.length === 1 ? [inside, outside] : [outside, inside];
        const a = one[0] as number;
        triangle(edge(a, many[0] as number), edge(a, many[1] as number), edge(a, many[2] as number));
      }
    }
  }
  return { points, index, contacts };
}

// Distance arrays are float32; use their exact sentinel when recording touched cells.
const fieldPad = Math.fround(PAD);
