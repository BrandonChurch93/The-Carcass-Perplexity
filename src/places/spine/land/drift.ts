// Draw-only relief on the fine crest: snow caught in pockets and frost-split crowns
// rising through it. The trail and bed of the carcass keep their layout support.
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

// A broad drift breaks around individual crowns rather than running along an
// axis. Neighbouring pockets overlap; their varied strikes never line up.
function pockets(x: number, z: number): readonly [number, number] {
  const px = x / 7.6, pz = z / 7.6;
  const i = Math.floor(px), j = Math.floor(pz);
  let crown = 0, scour = 0;
  for (let a = i - 1; a <= i + 1; a++) {
    for (let b = j - 1; b <= j + 1; b++) {
      const id = hash(a * 7 + 11, b * 3 + 2);
      if (id < 0.24) continue;
      const u = px - a - (0.13 + 0.74 * hash(a + 43, b - 19));
      const v = pz - b - (0.13 + 0.74 * hash(a - 21, b + 13));
      if (u * u + v * v > 1.21) continue;
      const turn = 6.2831853 * hash(a - 7, b * 2 + 29);
      const cs = Math.cos(turn), sn = Math.sin(turn);
      const p = (cs * u + sn * v) / (0.42 + 0.31 * id);
      const q = (cs * v - sn * u) / (0.31 + 0.21 * hash(a + 17, b + 65));
      const drift = Math.hypot(p, q) + 0.20 * p + 0.13 * q;
      crown = Math.max(crown, (1 - smooth(0.08, 1.17, drift)) * (0.35 + 0.95 * id));
      const lip = Math.hypot(p + 0.18, q - 0.16);
      scour = Math.max(scour, smooth(0.52, 0.89, lip) * (1 - smooth(0.94, 1.43, lip))
        * smooth(-0.46, 0.3, q - 0.2 * p) * (0.28 + 0.58 * id));
    }
  }
  return [crown, scour];
}

/** Metres added to the ground at (x, z), ridge coordinates (s, l), the rock it lays bare (0 to 1), and how far the snow stands over or under the middle of its relief. */
export function driftAt(s: number, l: number, x: number, z: number): { y: number; rock: number; snow: number } {
  const edge = Math.min(smooth(0, 9, s - FIELD_FROM), smooth(0, 9, FIELD_TO - s), smooth(0, 7, FIELD_WIDE - Math.abs(l)));
  const path = Math.abs(l - trail(s));
  const clear = edge * smooth(1.0, 3.6, path) * smooth(3.6, 7.5, Math.hypot(x - CARCASS[0], z - CARCASS[2]));
  if (clear <= 0) return { y: 0, rock: 0, snow: 0 };
  // Leave the wide bed where it is. Expose broken crowns above it; do not
  // subtract sub-mesh steps, which turn into alternating triangular fins.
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
  const stands = smooth(0.5, 2.6, where * (broad + 1.5 * (vnoise(x / 6.5 + 2.1, z / 6.5) - 0.5) + 2 * (1 - Math.abs(2 * vnoise(x / 23, z / 23) - 1)) - 0.6));
  const [crown, scour] = pockets(x, z);
  const stone = slab(u - 0.23 * v, v + 0.2 * u, 4.9, 3.8, 17, 0.87);
  const head = smooth(0.35, 0.93, crown + 0.62 * stone);
  const exposedHead = stands * head;
  const rock = stands * (0.46 * stone + 0.52 * head);
  const field = 0.42 + 0.58 * smooth(0.24, 0.72, vnoise(x / 19 + 9.2, z / 19 + 1.4));
  const load = vnoise(0.09 * x + 0.044 * z + 6.1, 0.069 * z - 0.03 * x) - 0.5;
  const snow = (1 - stands) * (0.84 * field * crown + 0.40 * load - 0.49 * scour);
  const [pile, exposed, deposit] = saddleDetail(s, l, x, z, path);
  return {
    y: clear * (rock + snow + pile),
    rock: clear * Math.max(0.72 * stands + 0.28 * exposedHead, exposed),
    snow: clear * (snow - 0.17 * scour + 0.55 * deposit),
  };
}
