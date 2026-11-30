// What the gale and the frost cut into the crest at a size the wide mesh cannot hold: sastrugi in the snow, and the broken edges of the
// rock that stands out of it. It is added to the ground only in the fine field of the crest (meshes.ts), clear of the trail and of the
// dead one, so that everything placed on the layout's ground still stands on it.
import { first, frameAt } from '../ridge';
import { CARCASS, CARCASS_S, trail, WIND } from '../shared/anchors';
import { slab, vnoise } from './height';

const hash = (x: number, y: number): number => {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const FIELD_FROM = first.s - 700;
export const FIELD_TO = first.s - 330;
export const FIELD_WIDE = 45;

/** One set of sastrugi: lanes along the gale, each cut into tongues of no two lengths, a steep nose into the wind and a long tail down it. */
function tongues(a: number, w: number, wide: number, long: number, seed: number): number {
  const ka = a / wide + 0.9 * (vnoise(w / (4.5 * long) + seed, a / (3 * wide)) - 0.5);
  const k = Math.floor(ka);
  const f = ka - k;
  const t = w / (long * (0.6 + 0.9 * hash(k, seed + 3))) + 7.3 * hash(k, seed + 11) + 0.5 * (vnoise(a / (2.7 * wide), w / (2.1 * long) + seed) - 0.5);
  const m = Math.floor(t);
  const g = t - m;
  const stands = Math.max(0, hash(k * 7 + seed, m) - 0.22) / 0.78;
  const across = smooth(0, 0.5 + 0.3 * hash(k + seed, m * 3), (1 - Math.abs(2 * f - 1)) * (1 - 0.55 * g));
  return stands * across * smooth(0, 0.07, g) * Math.pow(1 - g, 1.25);
}

// Few buried plates, mostly on the stormward side, between the saddle and its first rise.
const STONES = [
  [36.5, -9.0, 3.35, 1.50, 1.71, 0.61],
  [40.9, -7.4, 1.54, 0.69, 0.60, -0.18],
  [50.8, -8.4, 3.24, 1.66, 1.57, -0.47],
  [52.1, -13.1, 3.44, 1.12, 1.16, 0.28],
  [56.0, -12.4, 1.66, 0.75, 0.58, 0.86],
  [64.2, -5.9, 1.70, 0.72, 0.72, -0.69],
  [68.6, -10.1, 2.72, 0.91, 0.86, 0.30],
  [19.5, 10.3, 1.73, 0.66, 0.57, -0.50],
  [21.7, 15.1, 1.26, 0.55, 0.53, 0.72],
  [36.0, 17.4, 2.4, 0.91, 0.64, 0.14],
] as const;
const spots = STONES.map(([ahead, l, wide, thick, high, turn]) => {
  const s = CARCASS_S + ahead;
  const f = frameAt(s);
  return { s, l, wide, thick, high, ca: Math.cos(turn), sa: Math.sin(turn), x: f.x + f.nx * l, z: f.z + f.nz * l };
});
const zero: readonly [number, number, number] = [0, 0, 0];
const [wx, , wz] = WIND;

/** A rendered pile above the saddle, with rock exposure and lee shadow; it never alters the layout's collision/route height. */
function saddleDetail(s: number, l: number, x: number, z: number, path: number): readonly [number, number, number] {
  const ahead = s - CARCASS_S;
  if (ahead <= 11 || ahead >= 95 || path <= 3.1 || l <= -27 || l >= 31
    || (x - CARCASS[0]) ** 2 + (z - CARCASS[2]) ** 2 <= 13 ** 2) return zero;
  const reach = smooth(11, 19, ahead) * (1 - smooth(73, 95, ahead))
    * smooth(3.1, 5.7, path) * smooth(-27, -20, l) * (1 - smooth(25, 31, l));
  let stone = 0, rock = 0, tail = 0, gap = 0;
  for (const p of spots) {
    if (Math.abs(s - p.s) > 9 || Math.abs(l - p.l) > 12) continue;
    const u = x - p.x, v = z - p.z;
    const a = (p.ca * u + p.sa * v) / p.wide;
    const b = (-p.sa * u + p.ca * v) / p.thick;
    const edge = Math.max(Math.abs(0.91 * a + 0.25 * b), Math.abs(b - 0.10 * a), 0.71 * a + 0.67 * b, -0.70 * a - 0.61 * b);
    const h = (1 - smooth(0.44, 1.10, edge)) * p.high * Math.max(0.14, 0.88 + 0.26 * a - 0.16 * b - 0.21 * Math.abs(a - 0.30 * b));
    if (h > stone) {
      const chip = vnoise(x * 3.2 + 6.1, z * 2.9 - 2.4);
      const edgeRock = edge + 0.20 * (chip - 0.5) + 0.08 * b;
      stone = h;
      rock = (1 - smooth(0.52, 0.82, edgeRock)) * smooth(0.09, 0.41, h);
    }
    const down = (wx * u + wz * v) / (3.6 * p.wide), across = (-wz * u + wx * v);
    if (down > -0.06 && down < 1.0) {
      const k = Math.max(0, down);
      const bend = 0.30 * (vnoise(p.x * 0.28 + down * 2.0, p.z * 0.27) - 0.5) + 0.26 * k;
      const shoulder = smooth(-0.05, 0.12, down) * Math.pow(1 - k, 1.56)
        * (1 - smooth(0.18, 1.0, Math.abs(across - bend) / (p.thick * (1.76 - 0.9 * k))));
      tail = Math.max(tail, p.high * 0.76 * shoulder);
    }
    gap = Math.max(gap, (1 - smooth(0.11, 0.45, Math.abs(edge - 1.0))) * p.high * (0.14 + 0.05 * Math.max(-1, Math.min(1, a - b))));
  }
  return [reach * (Math.max(stone, tail) - 0.54 * gap), reach * rock, reach * (0.85 * tail - 1.25 * gap)];
}

function saddleRibs(s: number, l: number, x: number, z: number, path: number): number {
  const ahead = s - CARCASS_S;
  if (ahead <= 14 || ahead >= 78 || path <= 3.1 || path >= 19) return 0;
  const centre = l < 0 ? 42 : 23;
  const w = (ahead - centre) / (l < 0 ? 24 : 11);
  const u = (l - (l < 0 ? -9.3 : 13.7)) / (l < 0 ? 6.4 : 10.5);
  const patch = (1 - smooth(0.30, 1, w * w + u * u)) * smooth(3.1, 5.4, path);
  if (patch === 0) return 0;
  const a = wz * x - wx * z, v = wx * x + wz * z;
  const q = a / 2.35 + 0.36 * (vnoise(a / 7.1, v / 12.6 + 1.1) - 0.5);
  const k = Math.floor(q), p = q - k;
  const n = vnoise(k * 2.9 + 2, 3.7);
  const v0 = v / (7.9 + 9.1 * n) + 3.4 * n;
  const t = v0 - Math.floor(v0);
  const rim = smooth(0.12, 0.47, p) * (1 - smooth(0.53, 0.85, p));
  const runnel = smooth(0, 0.10, t) * Math.pow(1 - t, 1.3);
  return patch * (rim * runnel * (0.42 + 0.58 * n) - 0.09);
}

/** Metres added to the ground at (x, z), ridge coordinates (s, l), the rock it lays bare (0 to 1), and how far the snow stands over or under the middle of its relief. */
export function driftAt(s: number, l: number, x: number, z: number): { y: number; rock: number; snow: number } {
  const edge = Math.min(smooth(0, 9, s - FIELD_FROM), smooth(0, 9, FIELD_TO - s), smooth(0, 7, FIELD_WIDE - Math.abs(l)));
  const path = Math.abs(l - trail(s));
  const clear = edge * smooth(1.0, 3.6, path) * smooth(3.6, 7.5, Math.hypot(x - CARCASS[0], z - CARCASS[2]));
  if (clear <= 0) return { y: 0, rock: 0, snow: 0 };
  // The rock, as height.ts has it, with the edges of its slabs as steep as this mesh can cut them.
  const near = Math.min(path, Math.max(0, Math.hypot(s - CARCASS_S - 14, l - 16) - 36));
  const free = smooth(2.5, l > 0 ? 16 : 30, near);
  const out = Math.abs(l);
  const patch = smooth(0.4, 0.58, vnoise(x / 58 + 11.3, z / 58 + 4.1));
  const steep = 0.9 * smooth(16, 70, out) * (0.5 + 0.5 * smooth(0.22, 0.48, vnoise(x / 150 + 2.2, z / 150 + 8.8)));
  const small = 0.85 * smooth(0.52, 0.66, vnoise(x / 19 + 3.7, z / 19 + 9.4));
  const where = free * Math.max(patch, small, steep);
  const u = 0.82 * x + 0.57 * z;
  const v = -0.57 * x + 0.82 * z;
  const broad = 7 * slab(u, v, 40, 14, 3, 3.2) + 3.6 * slab(u + 0.4 * v, v, 14, 6, 5, 2.8);
  const cut = 7 * slab(u, v, 40, 14, 3, 0.45) + 3.6 * slab(u + 0.4 * v, v, 14, 6, 5, 0.4);
  const stands = smooth(0.5, 2.6, where * (broad + 1.5 * (vnoise(x / 6.5 + 2.1, z / 6.5) - 0.5) + 2 * (1 - Math.abs(2 * vnoise(x / 23, z / 23) - 1)) - 0.6));
  const blocks = stands * (1.5 * slab(u + 0.3 * v, v, 5.2, 2.3, 17, 0.3) + 0.5 * slab(u, v - 0.2 * u, 1.9, 1.1, 23, 0.25));
  const rock = where * (cut - broad) + blocks;
  // The snow: two sets of sastrugi a little turned against each other, none where the wind has polished the pack and none on the rock.
  const a = 0.98 * x - 0.2 * z;
  const w = 0.2 * x + 0.98 * z;
  const a2 = 0.94 * x - 0.34 * z;
  const w2 = 0.34 * x + 0.94 * z;
  const field = 0.25 + 0.75 * smooth(0.3, 0.62, vnoise(x / 37 + 9.2, z / 37 + 1.4));
  const snow = (1 - stands) * (field * Math.max(0.75 * tongues(a, w, 3.1, 11, 1), 0.48 * tongues(a2, w2, 1.7, 6, 5)) + 0.09 * tongues(a, w, 0.8, 2.6, 9));
  const [pile, exposed, deposit] = saddleDetail(s, l, x, z, path);
  const ribs = saddleRibs(s, l, x, z, path);
  return {
    y: clear * (rock + snow + pile + 0.82 * ribs),
    rock: clear * Math.max(stands, exposed),
    snow: clear * ((1 - stands) * (snow - 0.12 + 0.55 * ribs) + 0.55 * deposit),
  };
}
