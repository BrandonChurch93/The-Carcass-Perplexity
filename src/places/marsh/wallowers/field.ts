// The body of a mud-wallower as one signed distance field: ellipsoids and tapered limbs along its skeleton, melted into each other, with the
// slack folds of its hide pressed into the field itself. `nets.ts` takes the surface once; `body.ts` bends it by the bones.
// Rest pose of an adult of size 1, metres: x forward, y up, z to the right, the origin on the ground under the middle of the trunk.
import type { Box, Field } from './nets';

const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v));
const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export const BONES = 17;
export const PELVIS = 0;
export const BELLY = 1;
export const CHEST = 2;
export const NECK = 3;
export const HEAD = 4;
/** Leg l (LH, LF, RH, RF) has bones LEG + 3 l (upper), + 1 (lower), + 2 (foot). */
export const LEG = 5;
/** Where each leg stands under the trunk: x, and the side. The same as the gait's. */
export const LEG_AT: [number, number][] = [
  [-1.22, -1],
  [0.78, -1],
  [-1.22, 1],
  [0.78, 1],
];

export type V3 = [number, number, number];

export interface Skeleton {
  /** The joint each bone turns about, at rest. */
  joint: V3[];
  hip: V3[];
  knee: V3[];
  ankle: V3[];
  /** Where the feelers leave the lip, and which way, in the rest frame of the head. */
  lip: { at: V3; out: V3 }[];
  muzzle: V3;
  belly: V3;
}

interface Prim {
  /** 0 an ellipsoid (c, r, turned about z by `turn`), 1 a tapered limb from a to b. */
  kind: 0 | 1;
  bone: number;
  /** How far it melts into what was there, metres. */
  melt: number;
  a: V3;
  b: V3;
  ra: number;
  rb: number;
  cos: number;
  sin: number;
  leg: number;
  horn: number;
  cut: boolean;
}

const hash3 = (i: number, j: number, k: number, s: number): number => {
  let h = (Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1274126177) ^ Math.imul(s, 0x9e3779b1)) | 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};
export const noise3 = (x: number, y: number, z: number, s: number): number => {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const k = Math.floor(z);
  let u = x - i;
  let v = y - j;
  let w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const a = hash3(i, j, k, s) * (1 - u) + hash3(i + 1, j, k, s) * u;
  const b = hash3(i, j + 1, k, s) * (1 - u) + hash3(i + 1, j + 1, k, s) * u;
  const c = hash3(i, j, k + 1, s) * (1 - u) + hash3(i + 1, j, k + 1, s) * u;
  const d = hash3(i, j + 1, k + 1, s) * (1 - u) + hash3(i + 1, j + 1, k + 1, s) * u;
  return (a * (1 - v) + b * v) * (1 - w) + (c * (1 - v) + d * v) * w;
};

const ridge = (ph: number, sharp: number): number => Math.pow(Math.abs(Math.sin(Math.PI * ph)), sharp);

/** What `weigh` says of a point on the smooth skin: the two bones that carry it and the share of the first, how much of it is leg and horn,
 * how far the folds lift it along its normal (metres) and how deep in a fold it lies (1 on top, 0 in the crease). */
export interface Weighed {
  a: number;
  b: number;
  w: number;
  leg: number;
  horn: number;
  lift: number;
  fold: number;
}

/** Smooth bind on the close adult's shoulder where more than two bones meet. Scratch is reused between vertices. */
export interface CloseBind {
  bones: Float32Array;
  weights: Float32Array;
}

export interface Body {
  field: Field;
  box: Box;
  skeleton: Skeleton;
  /** For a point on the skin: the two bones that carry it and the share of the first. */
  weigh(x: number, y: number, z: number, out: Weighed, close?: CloseBind): void;
  /** How much of the sky a point on the smooth skin with normal n sees past the body itself and the mud it stands in, 0 to 1. */
  open(x: number, y: number, z: number, nx: number, ny: number, nz: number): number;
}

/** `young` 0 an adult, 1 a young one (a larger head, a rounder trunk, stubbier legs). `seed` gives each body its own folds. */
export function wallowerBody(young: number, seed: number, stuckStrands = 0): Body {
  const sd = Math.floor(seed * 9973);
  const prims: Prim[] = [];
  const hd = 1 + 0.24 * young;
  const lx = 1 - 0.1 * young;
  const ball = (bone: number, c: V3, r: V3, melt: number, turn = 0, cut = false): void => {
    prims.push({ kind: 0, bone, melt, a: c, b: r, ra: 0, rb: 0, cos: Math.cos(turn), sin: Math.sin(turn), leg: 0, horn: 0, cut });
  };
  const limb = (bone: number, a: V3, b: V3, ra: number, rb: number, melt: number, leg = 0, horn = 0): void => {
    prims.push({ kind: 1, bone, melt, a, b, ra, rb, cos: 1, sin: 0, leg, horn, cut: false });
  };

  // The trunk along its spine: a round rump, a belly that sags almost to the mud behind the middle, the back highest in a hump over the shoulders,
  // and from there a heavy head that hangs down to a broad blunt lip, with no neck to speak of.
  ball(PELVIS, [-1.5 * lx, 1.02, 0], [0.6, 0.6, 0.66], 0);
  ball(BELLY, [-0.55 * lx, 1.2, 0], [1.0, 0.6 + 0.06 * young, 0.76 + 0.06 * young], 0.3);
  ball(BELLY, [-0.15 * lx, 1.5, 0], [1.0, 0.52, 0.56], 0.3);
  ball(CHEST, [0.5 * lx, 1.28, 0], [0.84, 0.7, 0.74], 0.3);
  ball(CHEST, [0.3 * lx, 1.72, 0], [0.7, 0.4, 0.46], 0.3);
  for (const s of [-1, 1]) {
    // The haunch and the shoulder stand out from the flank over each leg.
    ball(PELVIS, [-1.26 * lx, 1.1, s * 0.5], [0.52, 0.5, 0.4], 0.2);
    ball(CHEST, [0.78 * lx, 1.12, s * 0.52], [0.46, 0.52, 0.38], 0.2);
  }
  ball(NECK, [1.1 * lx, 1.12, 0], [0.66 * hd, 0.68 * hd, 0.62 * hd], 0.3, -0.5);
  // The throat hangs in a dewlap between the forelegs and the jaw.
  ball(NECK, [1.2 * lx, 0.88, 0], [0.36 * hd, 0.28 * hd, 0.4 * hd], 0.2);
  if (stuckStrands) {
    // On the rising one the skin turns unbroken from the crown around the underside.
    ball(HEAD, [1.56 * lx, 0.67, -0.052], [0.61 * hd, 0.465 * hd, 0.532 * hd], 0.33, -0.86);
    ball(HEAD, [1.78 * lx, 0.34, 0.054], [0.28 * hd, 0.29 * hd, 0.405 * hd], 0.28, -0.72);
  } else {
    ball(HEAD, [1.5 * lx, 0.84, 0], [0.5 * hd, 0.52 * hd, 0.54 * hd], 0.24, -0.8);
    ball(HEAD, [1.74 * lx, 0.5, 0], [0.37 * hd, 0.44 * hd, 0.52 * hd], 0.16, -0.7);
    // The lip: a broad pad that overhangs the mouth.
    ball(HEAD, [1.86 * lx, 0.26, 0], [0.25 * hd, 0.23 * hd, 0.5 * hd], 0.1);
    // A brow with nothing under it.
    ball(HEAD, [1.68 * lx, 0.98, 0], [0.28 * hd, 0.15 * hd, 0.4 * hd], 0.14, -0.95);
  }

  const skeleton: Skeleton = {
    joint: [],
    hip: [],
    knee: [],
    ankle: [],
    lip: [],
    muzzle: [1.98 * lx, 0.16, 0],
    belly: [-0.5 * lx, 0.6, 0],
  };
  skeleton.joint[PELVIS] = [-1.25 * lx, 1.25, 0];
  skeleton.joint[BELLY] = [-0.35 * lx, 1.3, 0];
  skeleton.joint[CHEST] = [0.2 * lx, 1.3, 0];
  skeleton.joint[NECK] = [0.95 * lx, 1.16, 0];
  skeleton.joint[HEAD] = [1.3 * lx, 0.98, 0];
  const stub = 1 - 0.12 * young;
  LEG_AT.forEach(([x0, side], l) => {
    const hind = x0 < 0;
    const x = x0 * lx;
    // Folded as it stands: the thigh comes forward to a knee at the flank, the upper arm goes back to an elbow under the chest, and the shank and the forearm come down from there to the pad.
    const hip: V3 = [x + (hind ? -0.12 : 0.12), 0.98, side * 0.5];
    const knee: V3 = [x + (hind ? 0.2 : -0.16), 0.58 * stub, side * 0.63];
    const ankle: V3 = [x + 0.03, 0.14, side * 0.68];
    skeleton.hip.push(hip);
    skeleton.knee.push(knee);
    skeleton.ankle.push(ankle);
    const bone = LEG + 3 * l;
    skeleton.joint[bone] = hip;
    skeleton.joint[bone + 1] = knee;
    skeleton.joint[bone + 2] = ankle;
    const fat = 1 + 0.12 * young;
    // A leg and not a pillar: a thick arm under the hide of the trunk, a knee that stands out, a shin that narrows to the wrist, and the pad wider than the wrist.
    limb(bone, hip, knee, 0.4 * fat, 0.3 * fat, 0.2, 1);
    ball(bone + 1, [knee[0] + (hind ? 0.05 : -0.05), knee[1], knee[2]], [0.31 * fat, 0.25 * fat, 0.3 * fat], 0.08);
    prims[prims.length - 1]!.leg = 1;
    limb(bone + 1, knee, [ankle[0], 0.2, ankle[2]], 0.28 * fat, 0.235 * fat, 0.08, 1);
    // The hide is too wide for the limb: it has slid down and lies in a heavy roll over the wrist, and a lesser one above it.
    ball(bone + 1, [ankle[0] + (hind ? -0.04 : 0.05), 0.33, ankle[2] + side * 0.02], [0.31 * fat, 0.1, 0.3 * fat], 0.07);
    prims[prims.length - 1]!.leg = 1;
    ball(bone + 1, [ankle[0] - (hind ? -0.05 : 0.04), 0.5 * stub, ankle[2] - side * 0.02], [0.28 * fat, 0.07, 0.29 * fat], 0.08);
    prims[prims.length - 1]!.leg = 1;
    // A broad pad, and four blunt claws that splay from it.
    ball(bone + 2, [ankle[0] + 0.05, 0.1, ankle[2]], [0.35 * fat, 0.15, 0.32 * fat], 0.1);
    prims[prims.length - 1]!.leg = 1;
    for (let c = 0; c < 4; c++) {
      const f = (c - 1.5) / 1.5;
      const a: V3 = [ankle[0] + 0.3 * fat - 0.05 * f * f, 0.085, ankle[2] + f * 0.22 * fat];
      // Short and blunt, a hoof to each toe: long ones read as the fingers of a hand.
      const b: V3 = [a[0] + 0.13 - 0.04 * f * f, 0.045, a[2] + f * 0.07 + side * 0.02];
      limb(bone + 2, a, b, 0.082, 0.05, 0.03, 1, 1);
    }
  });

  // The feelers stand in a fringe round the under lip, from one corner of the mouth to the other.
  const FRINGE = 9;
  for (let f = 0; !stuckStrands && f < FRINGE; f++) {
    const u = f / (FRINGE - 1);
    const a = (u - 0.5) * 2.7;
    const r = 0.4 * hd;
    const at: V3 = [1.82 * lx + Math.cos(a) * 0.2 * hd, 0.2 - 0.05 * Math.cos(a), Math.sin(a) * r];
    // Splayed like the fingers of a hand: out from the lip and forward, then down.
    const down = 0.55 + 0.35 * hash3(f, 3, 1, sd);
    const out: V3 = [Math.cos(a) * 1.1 + 0.25, -down, Math.sin(a) * 1.15];
    const l = Math.hypot(out[0], out[1], out[2]);
    skeleton.lip.push({ at, out: [out[0] / l, out[1] / l, out[2] / l] });
  }

  const n = prims.length;
  const dist = new Float64Array(n);
  const near = new Float64Array(BONES);
  const closeOrder = Array.from({ length: BONES }, (_, i) => i);
  // A ball round each piece: far outside it the piece is measured from the ball, which costs a tenth of the true measure.
  const ballOf = new Float64Array(n * 4);
  prims.forEach((p, i) => {
    if (p.kind === 0) ballOf.set([p.a[0], p.a[1], p.a[2], Math.max(p.b[0], p.b[1], p.b[2])], i * 4);
    else ballOf.set([(p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2, (p.a[2] + p.b[2]) / 2, Math.hypot(p.a[0] - p.b[0], p.a[1] - p.b[1], p.a[2] - p.b[2]) / 2 + Math.max(p.ra, p.rb)], i * 4);
  });
  const measure = (x: number, y: number, z: number): void => {
    for (let i = 0; i < n; i++) {
      const p = prims[i] as Prim;
      const bx = x - (ballOf[i * 4] as number);
      const by = y - (ballOf[i * 4 + 1] as number);
      const bz = z - (ballOf[i * 4 + 2] as number);
      const br = (ballOf[i * 4 + 3] as number) + 0.7;
      const b2 = bx * bx + by * by + bz * bz;
      if (b2 > br * br) {
        dist[i] = Math.sqrt(b2) - br + 0.7;
        continue;
      }
      if (p.kind === 0) {
        const px = x - p.a[0];
        const py = y - p.a[1];
        const pz = z - p.a[2];
        const qx = (px * p.cos + py * p.sin) / p.b[0];
        const qy = (-px * p.sin + py * p.cos) / p.b[1];
        const qz = pz / p.b[2];
        const k0 = Math.sqrt(qx * qx + qy * qy + qz * qz);
        const k1 = Math.sqrt((qx / p.b[0]) ** 2 + (qy / p.b[1]) ** 2 + (qz / p.b[2]) ** 2);
        dist[i] = k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(p.b[0], p.b[1], p.b[2]);
      } else {
        const abx = p.b[0] - p.a[0];
        const aby = p.b[1] - p.a[1];
        const abz = p.b[2] - p.a[2];
        const t = clamp(((x - p.a[0]) * abx + (y - p.a[1]) * aby + (z - p.a[2]) * abz) / (abx * abx + aby * aby + abz * abz));
        dist[i] = Math.hypot(x - p.a[0] - abx * t, y - p.a[1] - aby * t, z - p.a[2] - abz * t) - (p.ra + (p.rb - p.ra) * t);
      }
    }
  };
  // What `base` leaves behind for the folds: how much of the skin here is leg, and how much horn.
  let legness = 0;
  let horn = 0;
  const base = (x: number, y: number, z: number): number => {
    measure(x, y, z);
    let d = 1e9;
    let dl = 1e9;
    let dh = 1e9;
    let dt = 1e9;
    for (let i = 0; i < n; i++) {
      const p = prims[i] as Prim;
      const v = dist[i] as number;
      if (p.cut) {
        const h = Math.max(p.melt - Math.abs(-v - d), 0) / p.melt;
        d = Math.max(d, -v) + h * h * p.melt * 0.25;
        continue;
      }
      if (p.melt > 0 && d < 1e8) {
        const h = Math.max(p.melt - Math.abs(v - d), 0) / p.melt;
        d = Math.min(d, v) - h * h * p.melt * 0.25;
      } else d = Math.min(d, v);
      if (p.horn) dh = Math.min(dh, v);
      else if (p.leg) dl = Math.min(dl, v);
      else dt = Math.min(dt, v);
    }
    legness = smooth(0.1, -0.06, dl - dt);
    horn = smooth(0.012, -0.012, dh - Math.min(dl, dt));
    return d;
  };

  const space = 1 + 0.5 * young;
  let fold = 1;
  const folds = (x: number, y: number, z: number): number => {
    const w1 = noise3(x * 1.1 + 3, y * 1.1, z * 1.1, sd) - 0.5;
    const w2 = noise3(x * 2.3 + 17, y * 2.3 + 5, z * 2.3, sd + 3) - 0.5;
    const w3 = noise3(x * 5.1, y * 5.1 + 9, z * 5.1, sd + 5) - 0.5;
    const trunk = (1 - legness) * (1 - horn);
    const side = clamp(Math.abs(z) / 0.6);
    const top = smooth(1.55, 1.95, y);
    let neck = smooth(0.8 * lx, 1.15 * lx, x) * (1 - smooth(1.75 * lx, 2.1 * lx, x));
    if (stuckStrands) neck *= 1 - smooth((1.06 + 0.23 * w2) * lx, (1.46 + 0.23 * w1) * lx, x);
    const flank = (1 - smooth(0.7 * lx, 1.2 * lx, x)) * smooth(-2.1 * lx, -1.6 * lx, x);
    // Heavy rolls of slack hide hang down the flank, slanting back as they fall, no two the same width.
    const r1 = ridge((x + 0.22 * (y - 1.2)) / (0.3 * space) + 2.6 * w1 + 1.1 * w2, 0.55);
    // Rings round the neck and the head, closer and deeper, deepest under the throat.
    const nx = (x - 1.0 * lx) * 0.94 - (y - 1.16) * 0.34;
    const r2 = ridge(nx / (0.23 * space) + 2.6 * w1 + 1.3 * w2, 0.5);
    // The hide is gathered like a sleeve round the root of each leg, and lies in rings down it.
    let sleeve = 0;
    let r3 = 1;
    for (let l = 0; l < 4; l++) {
      const h = skeleton.hip[l] as V3;
      const d = Math.hypot(x - h[0], (y - h[1] - 0.1) * 0.9, (z - h[2]) * 0.8);
      const near = Math.exp(-(d * d) / 0.34);
      const r = ridge(d / (0.19 * space) + 0.9 * w2 + 0.4 * w1, 0.55);
      sleeve += 0.055 * near * (r - 0.62);
      r3 = Math.min(r3, 1 - near * (1 - r));
    }
    const r4 = ridge(y / (0.125 * space) + 1.5 * w2 + 0.7 * w3 + 0.3 * Math.sin(x * 9 + z * 7), 0.55);
    const shin = legness * smooth(0.1, 0.3, y) * (1 - horn);
    // Not everywhere: a slack patch here, a tight one there.
    const gate = 0.25 + 0.75 * smooth(0.35, 0.6, noise3(x * 0.9 + 7, y * 0.9, z * 0.9 + 3, sd + 9));
    let h = 0;
    h += 0.05 * gate * trunk * flank * (0.45 + 0.55 * side) * (1 - 0.6 * top) * (r1 - 0.62);
    h += 0.045 * (0.5 + 0.5 * gate) * trunk * neck * (1 - 0.35 * top) * (r2 - 0.62);
    h += sleeve * (1 - horn) * (1 - 0.7 * legness * smooth(0.6, 0.3, y));
    h += 0.034 * shin * (r4 - 0.62);
    // Slow lumps: nothing on it is a clean ellipsoid.
    h += (0.09 * w1 + 0.04 * w2 + 0.012 * w3) * (1 - horn) * (1 - 0.6 * legness);
    // The belly hangs lower behind the middle.
    h += 0.07 * trunk * flank * smooth(1.0, 0.6, y) * (0.4 + noise3(x * 0.9, 1, z * 0.9, sd + 4));
    // The spine shows as a row of knobs down the back, and the hips as two corners over the hind legs.
    h += 0.006 * trunk * Math.exp(-(z * z) / 0.02) * smooth(1.5, 1.8, y) * (0.55 + 0.45 * Math.cos((x * Math.PI * 2) / 0.2)) * flank;
    h += 0.05 * Math.exp(-((x + 1.32 * lx) ** 2) / 0.07) * Math.exp(-((Math.abs(z) - 0.42) ** 2) / 0.03) * smooth(1.45, 1.75, y);
    // The flank is hollow between the last rib and the haunch.
    h -= 0.035 * Math.exp(-((x + 0.75 * lx) ** 2) / 0.1) * smooth(0.5, 0.8, Math.abs(z)) * Math.exp(-((y - 1.3) ** 2) / 0.12);
    fold = Math.min(1, 1 - gate * trunk * flank * (0.45 + 0.55 * side) * (1 - 0.6 * top) * (1 - r1), 1 - (0.5 + 0.5 * gate) * trunk * neck * (1 - r2), 1 - shin * 0.8 * (1 - r4), r3 + horn);
    return h;
  };

  const field: Field = (x, y, z) => base(x, y, z);

  // Seat each root a little inside the displaced skin, along a different underside ray.
  // A root row cut across the raised front would join the strands into a single crease.
  for (let i = 0; i < stuckStrands; i++) {
    const u = (i + 0.5) / stuckStrands;
    const axial = ((8 * i) % (stuckStrands + 2)) / (stuckStrands + 1);
    const x = (1.51 + 0.26 * axial + 0.045 * (hash3(i, 3, 5, sd) - 0.5)) * lx;
    const y0 = 0.65 - 0.78 * (x - 1.52 * lx);
    const z0 = -0.046 + 0.09 * u;
    const a = -1.18 + 2.32 * u + 0.11 * Math.sin(i * 2.77);
    const dy = -Math.cos(a);
    const dz = Math.sin(a);
    let inside = 0;
    let outside = 0.83 * hd;
    for (let j = 0; j < 14; j++) {
      const mid = (inside + outside) * 0.5;
      const y = y0 + mid * dy;
      const z = z0 + mid * dz;
      if (base(x, y, z) - folds(x, y, z) < -0.018) inside = mid;
      else outside = mid;
    }
    const y = y0 + inside * dy;
    const z = z0 + inside * dz;
    const e = 0.015;
    const out: V3 = [base(x + e, y, z) - base(x - e, y, z), base(x, y + e, z) - base(x, y - e, z), base(x, y, z + e) - base(x, y, z - e)];
    const len = Math.hypot(...out);
    skeleton.lip.push({ at: [x, y, z], out: [out[0] / len, out[1] / len, out[2] / len] });
  }

  return {
    field,
    box: { min: [-2.6, -0.08, -1.25], max: [2.85, 2.35, 1.25] },
    skeleton,
    open: (x, y, z, nx, ny, nz) => {
      // The field itself says what stands in the way: a step out along the normal that gains less distance than its length is a step toward skin.
      let hidden = 0;
      for (let i = 0; i < 4; i++) {
        const d = [0.06, 0.14, 0.3, 0.6][i] as number;
        // (The ground is taken a hand under the feet: a muzzle carried at the mud is not shut in a hole by it.)
        const v = Math.min(base(x + nx * d, y + ny * d, z + nz * d), y + ny * d + 0.05);
        hidden += ([0.3, 0.3, 0.25, 0.15][i] as number) * clamp((d - v) / d);
      }
      return 0.2 + 0.8 * clamp(1 - 1.5 * hidden);
    },
    weigh: (x, y, z, out, close) => {
      base(x, y, z);
      out.leg = legness;
      out.horn = horn;
      out.lift = folds(x, y, z);
      out.fold = fold;
      // The nearest piece of each bone; the two nearest bones share the point.
      near.fill(1e9);
      for (let i = 0; i < n; i++) {
        const p = prims[i] as Prim;
        if (p.cut) continue;
        const v = dist[i] as number;
        if (v < (near[p.bone] as number)) near[p.bone] = v;
      }
      let a = -1;
      let b = -1;
      let da = 1e9;
      let db = 1e9;
      for (let i = 0; i < BONES; i++) {
        const v = near[i] as number;
        if (v < da) {
          b = a;
          db = da;
          a = i;
          da = v;
        } else if (v < db) {
          b = i;
          db = v;
        }
      }
      if (b < 0) b = a;
      // A claw is carried by its foot alone, and the trunk's bones share more widely than a leg's.
      const span = a >= LEG || b >= LEG ? 0.16 : 0.34;
      out.a = a;
      out.b = b;
      out.w = horn > 0.5 ? 1 : 0.5 + 0.5 * smooth(0, span, db - da);
      if (close) {
        // A third bone does not take a half-weight in a single step. Its support fades
        // to zero at the seventh distance, so even the packed six slots don't snap on.
        closeOrder.sort((i, j) => (near[i] as number) - (near[j] as number) || i - j);
        const count = close.weights.length;
        const reach = Math.max(1e-4, Math.min(0.34, (near[closeOrder[count] as number] as number) - da));
        let total = 0;
        for (let i = 0; i < count; i++) {
          const bone = closeOrder[i] as number;
          const w = 1 - smooth(0, reach, (near[bone] as number) - da);
          close.bones[i] = bone;
          close.weights[i] = w;
          total += w;
        }
        for (let i = 0; i < count; i++) close.weights[i] = (close.weights[i] as number) / total;
      }
    },
  };
}
