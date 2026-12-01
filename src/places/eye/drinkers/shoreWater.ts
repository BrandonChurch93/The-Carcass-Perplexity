import type { BufferGeometry } from 'three';
import { REPLANT_SECONDS } from './acting';
import { REST } from './body.data';
import { footfalls, wadeOf, type Drinker } from './herd';
import type { Solved, V3 } from './skeleton';

/** Shared with the vertex deformation. It lets contact follow the actual muzzle rather than the tip of its skeleton. */
export const MUZZLE = { origin: [0.0, 3.6, 1.52], axis: [0.0, -0.1075, 0.9942], length: 0.744, forward: 0.16 } as const;

const smooth = (a: number, b: number, v: number): number => {
  const u = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

interface CapVertex { rest: V3; forward: number }
type CapEdge = [number, number];
interface LipContact { point: V3; depth: number; freeboard: number }
type LipSlice = (matrices: Float32Array) => LipContact | undefined;

/** Where a planted shin, rather than its buried hoof, pierces the water. */
export function shinAtSurface(m: Float32Array, leg: number): V3 | undefined {
  const segment = (bone: number, name: string): V3 => {
    const rest = REST[name] as V3;
    const x = rest[0] * (leg % 2 === 0 ? 1 : -1);
    const y = rest[1];
    const z = rest[2];
    const n = bone * 12;
    const world = (r: number): number => (m[n + r] as number) * x + (m[n + r + 1] as number) * y + (m[n + r + 2] as number) * z + (m[n + r + 3] as number);
    return [world(0), world(4), world(8)];
  };
  const cannon = 12 + 4 * leg;
  const low = segment(cannon + 1, leg < 2 ? 'hfet' : 'ffet');
  const high = segment(cannon, leg < 2 ? 'hock' : 'carpus');
  if (high[1] <= 0 || low[1] > 0) return undefined;
  const u = -low[1] / (high[1] - low[1]);
  return [low[0] + u * (high[0] - low[0]), 0, low[2] + u * (high[2] - low[2])];
}

/** Slice the fully head-weighted front of the mid mesh at the surface of the lake. */
export function makeLipSlice(geometry: BufferGeometry): LipSlice {
  const p = geometry.getAttribute('position');
  const bones = geometry.getAttribute('aBones');
  const weights = geometry.getAttribute('aWeights');
  const index = geometry.getIndex();
  if (!index) throw new Error('The lip slice needs the indexed drinker mesh');
  const ids = new Map<number, number>();
  const cap: CapVertex[] = [];
  const ay = MUZZLE.axis[1];
  const az = MUZZLE.axis[2];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const yy = y - MUZZLE.origin[1];
    const zz = z - MUZZLE.origin[2];
    const along = ay * yy + az * zz;
    const h = along / MUZZLE.length;
    if (h < 0.67) continue;
    let headed = 0;
    for (let k = 0; k < 4; k++) {
      if (bones.getComponent(i, k) === 7) headed += weights.getComponent(i, k);
    }
    if (headed < 0.9999) continue;
    const fat = 0.24 * Math.exp(-(((h - 0.12) / 0.24) ** 2)) - 0.08 * Math.exp(-(((h - 0.5) / 0.2) ** 2)) + 0.22 * smooth(0.6, 1.0, h);
    const tip = MUZZLE.forward * smooth(0.25, 1.0, h);
    ids.set(i, cap.length);
    cap.push({ rest: [x + fat * x, y + fat * (yy - along * ay) + ay * tip, z + fat * (zz - along * az) + az * tip], forward: h });
  }
  const edges: CapEdge[] = [];
  const seen = new Set<number>();
  for (let i = 0; i < index.count; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = ids.get(index.getX(i + j));
      const b = ids.get(index.getX(i + (j + 1) % 3));
      if (a === undefined || b === undefined) continue;
      const key = Math.min(a, b) * cap.length + Math.max(a, b);
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push([a, b]);
    }
  }
  const offset = 7 * 12;
  const world = (m: Float32Array, r: number, x: number, y: number, z: number): number => {
    const j = offset + r * 4;
    return (m[j] as number) * x + (m[j + 1] as number) * y + (m[j + 2] as number) * z + (m[j + 3] as number);
  };
  return (m) => {
    let low = Infinity;
    let high = -Infinity;
    const levels = cap.map(({ rest: [x, y, z] }) => {
      const v = world(m, 1, x, y, z);
      low = Math.min(low, v);
      high = Math.max(high, v);
      return v;
    });
    if (low >= 0 || high < 0) return undefined;
    let x = 0;
    let z = 0;
    let sum = 0;
    for (const [i, j] of edges) {
      const iy = levels[i] as number;
      const jy = levels[j] as number;
      if ((iy < 0) === (jy < 0)) continue;
      const a = cap[i] as CapVertex;
      const b = cap[j] as CapVertex;
      const u = -iy / (jy - iy);
      const at: V3 = [a.rest[0] + (b.rest[0] - a.rest[0]) * u, a.rest[1] + (b.rest[1] - a.rest[1]) * u, a.rest[2] + (b.rest[2] - a.rest[2]) * u];
      // Intersections nearer the lip carry more weight than intersections back along the jaw.
      const crosses = smooth(0, 0.009, Math.min(Math.abs(iy), Math.abs(jy)));
      const w = crosses * (0.02 + smooth(0.67, 1.0, a.forward + (b.forward - a.forward) * u) ** 2);
      x += w * world(m, 0, ...at);
      z += w * world(m, 2, ...at);
      sum += w;
    }
    return sum > 0 ? { point: [x / sum, 0, z / sum], depth: -low, freeboard: high } : undefined;
  };
}

export interface ShoreContact { x: number; z: number; time: number; span: number; strength: number }

const SHORE_SHINS = [2, 2, 0, 2] as const;

/** Bake the handful of contacts once, from the same poses as the draw. Playback never depends on the prior frame. */
export function bakeShoreContacts(
  herd: readonly Drinker[], start: number, end: number, lip: LipSlice,
  at: (d: Drinker, t: number) => Solved, ground: (x: number, z: number) => number,
  wet: (x: number, z: number) => boolean,
): ShoreContact[] {
  const taps: ShoreContact[] = [];
  const append = (t: number, p: V3, strength: number, span: number): void => {
    if (t >= start && t <= end && wet(p[0], p[2])) taps.push({ time: t, x: p[0], z: p[2], strength, span });
  };
  const tick = 1 / 24;
  for (const [index, d] of herd.entries()) {
    if (d.shoreBeat !== 'watch') {
      const surface = (t: number): LipContact | undefined => d.down(t) > 0.75 ? lip(at(d, t).matrices) : undefined;
      let previous = false;
      let last = -Infinity;
      for (let i = Math.ceil(start / tick); i <= Math.floor(end / tick); i++) {
        const t = i * tick;
        const now = surface(t);
        if (now && !previous && t - last >= 0.32) {
          let left = t - tick;
          let right = t;
          for (let j = 0; j < 6; j++) {
            const probe = (left + right) * 0.5;
            if (surface(probe)) right = probe;
            else left = probe;
          }
          append(right, (surface(right) ?? now).point, d.shoreBeat === 'calf' ? 0.37 : 0.54, 2.2);
          last = right;
        } else if (now && t - last >= 0.64 + 0.26 * d.own) {
          append(t, now.point, d.shoreBeat === 'calf' ? 0.20 : 0.29, 2.2);
          last = t;
        }
        previous = now !== undefined;
      }
    }
    const foothold = (leg: number, t: number, strength: number): void => {
      const pose = at(d, t);
      const p = pose.hooves[leg] as V3;
      const floor = Math.max(wadeOf(d), ground(p[0], p[2]));
      if (floor < -0.02 && p[1] - floor < 0.03 * d.build.size) {
        append(t, shinAtSurface(pose.matrices, leg) ?? p, strength * (1 - 0.33 * smooth(0.17, 0.38, -floor)), 2.8);
      }
    };
    // Standing legs shed faint rings instead of carrying the whole wave train when they move.
    const leg = SHORE_SHINS[index];
    if (leg !== undefined) {
      const every = 0.96 + 0.38 * d.own;
      const phase = every * d.own;
      for (let i = Math.ceil((start - phase) / every); i * every + phase <= end; i++) {
        const t = i * every + phase;
        const pose = at(d, t);
        const p = pose.hooves[leg] as V3;
        const floor = Math.max(wadeOf(d), ground(p[0], p[2]));
        if (floor >= -0.02 || p[1] - floor >= 0.025 * d.build.size) continue;
        const shin = shinAtSurface(pose.matrices, leg);
        if (shin) append(t, shin, 0.16, 1.65);
      }
    }
    for (const move of d.moves ?? []) foothold(move.leg, move.at + REPLANT_SECONDS, 0.64);
    if (!d.gait) continue;
    let was = footfalls(d, start);
    for (let i = Math.ceil(start / tick); i <= Math.floor(end / tick); i++) {
      const t = i * tick;
      const feet = footfalls(d, t);
      for (const [leg, f] of feet.entries()) {
        if ((was[leg]?.stands ?? 0) >= 0 || f.stands < 0 || f.pace < 0.12) continue;
        let left = t - tick;
        let right = t;
        for (let j = 0; j < 7; j++) {
          const probe = (left + right) * 0.5;
          if ((footfalls(d, probe)[leg]?.stands ?? -1) >= 0) right = probe;
          else left = probe;
        }
        foothold(leg, right, 0.20 + 0.22 * f.pace);
      }
      was = feet;
    }
  }
  return taps.sort((a, b) => b.time - a.time);
}

export function shoreContactStrength(contact: ShoreContact, age: number): number {
  return contact.strength * smooth(0.012, 0.16, age) * (1 - smooth(contact.span - 0.52, contact.span, age));
}

export function shoreLipStrength(lip: LipContact, size: number, inWater: number): number {
  return 1.25 * smooth(0, 0.055 * size, lip.depth) * smooth(0, 0.035 * size, lip.freeboard) * smooth(0.2, 0.42, inWater);
}
