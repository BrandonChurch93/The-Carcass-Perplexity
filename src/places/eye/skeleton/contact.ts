import type * as THREE from 'three';
import { dryMineralGeometry } from '../land/dryMineral';
import { lipAt } from '../land/height';
import { foldDryRib } from './foldRibs';
import { SCALE, type Seat } from './place';
import { ribGrowth, type CrustScale } from './ribGrowth';

type Point = [number, number, number];
export type Lock = { points: Point[]; radius: number };

const STEP = 0.006;
const X = -1.2;
const Z = -0.5;
const W = 490;
const H = 230;
const blend = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function hash(a: number, b: number, c: number): number {
  const s = Math.sin(83.75 * a + 127.3 * b + 42.69 * c) * 43758.5453;
  return s - Math.floor(s);
}

/** A coarse height raster of actual support triangles in the bones' own coordinates. */
function surface(geometry: THREE.BufferGeometry, local: (x: number, y: number, z: number) => Point, roof: number): (x: number, z: number, pad?: number) => number {
  const p = geometry.getAttribute('position') as THREE.BufferAttribute;
  const ix = geometry.getIndex() as THREE.BufferAttribute;
  const points = Array.from({ length: p.count }, (_, i): Point => {
    const [x, y, z] = local(p.getX(i), p.getY(i), p.getZ(i));
    return [(x - X) / STEP, y, (z - Z) / STEP];
  });
  const grid = new Float32Array(W * H).fill(-1);
  for (let i = 0; i < ix.count; i += 3) {
    const a = points[ix.getX(i)]!;
    const b = points[ix.getX(i + 1)]!;
    const c = points[ix.getX(i + 2)]!;
    if (Math.max(a[1], b[1], c[1]) > roof) continue;
    const bx = b[0] - a[0], bz = b[2] - a[2], cx = c[0] - a[0], cz = c[2] - a[2];
    const det = bx * cz - bz * cx;
    if (Math.abs(det) < 1e-6) continue;
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
    const x1 = Math.min(W - 1, Math.floor(Math.max(a[0], b[0], c[0])));
    const z0 = Math.max(0, Math.floor(Math.min(a[2], b[2], c[2])));
    const z1 = Math.min(H - 1, Math.floor(Math.max(a[2], b[2], c[2])));
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const u = x + 0.5 - a[0], v = z + 0.5 - a[2];
      const s = (u * cz - v * cx) / det, t = (bx * v - bz * u) / det;
      if (s < -0.025 || t < -0.025 || s + t > 1.025) continue;
      const y = a[1] + s * (b[1] - a[1]) + t * (c[1] - a[1]);
      const at = z * W + x;
      grid[at] = Math.max(grid[at]!, y);
    }
  }
  return (x, z, pad = 0) => {
    const tx = Math.floor((x - X) / STEP);
    const tz = Math.floor((z - Z) / STEP);
    let y = -1;
    for (let j = Math.max(0, tz - pad); j <= Math.min(H - 1, tz + pad); j++) {
      for (let i = Math.max(0, tx - pad); i <= Math.min(W - 1, tx + pad); i++) y = Math.max(y, grid[j * W + i]!);
    }
    return y;
  };
}

export function settleDryBones(geometry: THREE.BufferGeometry, seat: Seat, sunk: number): { locks: Lock[]; scales: CrustScale[] } {
  const dryRock = dryMineralGeometry();
  const floorAt = surface(dryRock, (x, y, z) => [
    ((x - seat.x) * seat.along[0] + (z - seat.z) * seat.along[1]) / SCALE,
    y / SCALE + sunk,
    ((x - seat.x) * seat.toCamera[0] + (z - seat.z) * seat.toCamera[1]) / SCALE,
  ], 1);
  dryRock.dispose();
  const margin = (x: number, z: number): number => {
    const u = seat.x + SCALE * (x * seat.along[0] + z * seat.toCamera[0]);
    const w = seat.z + SCALE * (x * seat.along[1] + z * seat.toCamera[1]);
    return Math.hypot(u, w) - lipAt(Math.atan2(u, -w));
  };
  const p = geometry.getAttribute('position') as THREE.BufferAttribute;
  const ix = geometry.getIndex() as THREE.BufferAttribute;
  const parent = Uint16Array.from({ length: p.count }, (_, i) => i);
  const a = geometry.getAttribute('aBone') as THREE.BufferAttribute;
  const root = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]!]!;
      i = parent[i]!;
    }
    return i;
  };
  for (let i = 0; i < ix.count; i += 3) {
    const a = root(ix.getX(i)), b = root(ix.getX(i + 1)), c = root(ix.getX(i + 2));
    parent[b] = a;
    parent[c] = a;
  }
  const members = new Map<number, number[]>();
  for (let i = 0; i < p.count; i++) {
    const k = root(i);
    const m = members.get(k);
    if (m) m.push(i);
    else members.set(k, [i]);
  }
  const deposits: Point[] = [];
  for (const [id, part] of members) {
    let x0 = 2, x1 = -2, z0 = 2, z1 = -2, ymax = -1, ymin = 2;
    for (const i of part) {
      x0 = Math.min(x0, p.getX(i)); x1 = Math.max(x1, p.getX(i));
      z0 = Math.min(z0, p.getZ(i)); z1 = Math.max(z1, p.getZ(i));
      ymin = Math.min(ymin, p.getY(i)); ymax = Math.max(ymax, p.getY(i));
    }
    const mx = 0.5 * (x0 + x1);
    const rib = mx > -0.34 && mx < 0.52 && z0 < -0.095 && z1 - z0 > 0.19 && ymax > 0.15;
    const brokenRib = part.length >= 44 && part.length < 184 && (part.length - 2) % 7 === 0
      && mx > -0.34 && mx < 0.52 && z0 < -0.072 && z1 - z0 > 0.058 && ymax > 0.148;
    const shoulder = mx > -0.24 && mx < -0.15 && z0 > -0.11 && z1 > 0.06 && ymax > 0.18;
    const low = ymax < 0.096 && ymin < 0.041;
    if (!rib && !brokenRib && !shoulder && !low) continue;
    // The ribs wander individually. Their feet sink before the crown; keep the spine and backward ends still.
    const slump = 0.24 + 0.22 * hash(id, 3, 8);
    const lean = (hash(id, 4, 7) - 0.47) * 0.12;
    if (rib || shoulder || low) for (const i of part) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const inside = blend(0.79, 1.17, margin(x, z));
      if (inside <= 0) continue;
      const rock = Math.max(sunk, floorAt(x, z, 1));
      if (rib) {
        const forward = blend(z0 + 0.02, z0 + 0.22, z);
        const crown = Math.max(0, y - 0.049);
        const foot = blend(0.12, 0.25, z) * (1 - blend(0.025, 0.075, y - rock));
        const tuck = 0.022 + 0.025 * hash(id, 2, 5);
        p.setXYZ(i, x + lean * inside * forward * blend(0.015, 0.15, y), y - inside * (slump * crown * (0.62 + 0.38 * forward) + tuck * foot), z);
      } else if (shoulder) {
        p.setY(i, y - 0.044 * inside * blend(0.074, 0.16, y));
      } else {
        const sink = (0.009 + 0.009 * hash(id, 2, 4)) * inside;
        p.setY(i, y - sink * (0.65 + 0.35 * blend(0, 0.026, rock - sunk)));
      }
    }
    if (rib) deposits.push(...foldDryRib(p, part, floorAt, margin, sunk));
    if (rib || brokenRib) {
      for (const i of part) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const dry = blend(1.22, 1.62, margin(x, z));
        // The shafts weather on land. Keep the colour and shade at the waterward cut.
        const contact = 1.0 - blend(0.010, 0.091, y - Math.max(sunk, floorAt(x, z, 1)));
        a.setW(i, dry * (0.74 + 0.26 * contact));
      }
    }
  }
  p.needsUpdate = true;
  const boneAt = surface(geometry, (x, y, z) => [x, y, z], 0.164);
  const anchors = [
    [-0.79, 0.33], [-0.52, 0.36], [-0.31, 0.24], [-0.15, 0.30], [-0.04, 0.18],
    [0.09, 0.25], [0.23, 0.31], [0.37, 0.35], [0.56, 0.29], [0.75, 0.20], [1.00, 0.29],
  ] as const;
  const locks: Lock[] = [];
  for (let k = 0; k < anchors.length; k++) {
    const [ax, az] = anchors[k]!;
    const yaw = -0.72 + 1.8 * hash(k, 4, 1);
    const length = 0.105 + 0.125 * hash(k, 4, 4);
    for (let blade = 0; blade < 15; blade++) {
      const lengthen = length * (0.38 + 0.73 * hash(k, blade, 9));
      const control: Point[] = [];
      let crossing = false;
      for (let j = 0; j <= 12; j++) {
        const t = j / 12;
        const bow = Math.sin(Math.PI * t);
        const angle = yaw + 1.4 * (hash(k, blade, 3) - 0.5) * t + 0.25 * Math.sin(t * 7.8 + blade * 0.7);
        const side = (hash(k, blade, 8) - 0.5) * (0.037 + 0.038 * t);
        const x = ax + Math.sin(angle) * lengthen * t + side;
        const z = az + Math.cos(angle) * lengthen * t + 0.033 * bow + 0.036 * (hash(k, blade, 6) - 0.5);
        if (margin(x, z) < 1.02) break;
        const rock = Math.max(sunk, floorAt(x, z, 1));
        const bone = boneAt(x, z, blade % 3 === 0 ? 1 : 0);
        const drape = bone - rock;
        const seats = drape > 0.005 && drape < 0.086 && t > 0.04 && t < 0.92;
        const contact = seats ? blend(0, 0.21, t) * (1 - blend(0.78, 1.0, t)) : 0;
        const y = rock + contact * drape + bow * (0.001 + 0.007 * hash(k, blade, 5)) + (j ? 0.003 : -0.004);
        control.push([x, y, z]);
        crossing ||= contact > 0.6;
      }
      if (control.length > 7 && (crossing || blade < 8)) {
        const radius = 0.0024 + 0.0064 * hash(k, blade, 7) ** 2.0;
        locks.push({ points: control, radius });
      }
    }
  }
  const growth = ribGrowth(deposits, floorAt, boneAt, margin, sunk);
  return { locks: locks.concat(growth.roots), scales: growth.scales };
}
