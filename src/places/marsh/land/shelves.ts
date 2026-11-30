// Dry-side terraces on the establishing view's mid-distance and far flats. This changes only the drawable land mesh;
// the signed shore, its maps, water meshes, and the rig's ground are not changed.
import { EYE, F, R, smooth } from '../shared/anchors';
import { fbm } from './field';

type Slot = [ahead: number, right: number, halfSpan: number, halfDepth: number, turn: number, height: number, rimSide: number];

// Measured in metres from the establishing view, lengths across the basin. Passages between separate shelves
// stay open. Some pans have an upstream wall, some are drained through one end, and some only leave a heel.
const SLOTS: Slot[] = [
  [87, 13, 11, 6.0, -0.26, 0.61, 0.44],
  [96, 47, 14, 7.3, 0.19, 0.74, -0.84],
  [114, 30, 14, 7.5, 0.32, 0.53, 0.42],
  [120, 80, 15, 8.7, -0.14, 0.82, 0.76],
  [134, 48, 16, 8.8, 0.42, 0.74, -0.55],
  [151, 24, 16, 8.3, -0.13, 0.93, 0.26],
  [150, 84, 19, 10.5, 0.23, 1.02, 0.53],
  [169, 42, 17, 9.8, 0.1, 0.89, -0.28],
  [173, 111, 21, 10.8, -0.43, 1.1, 0.64],
  [181, 70, 21, 10.7, -0.24, 0.86, -0.69],
  [202, 80, 17, 7.7, 0.32, 0.88, 0.52],
  [223, 13, 17, 10.8, 0.16, 0.88, 0.38],
  [218, 57, 27, 15.8, 0.31, 1.21, 0.12],
  [210, 127, 24, 13.1, -0.27, 1.15, -0.5],
  [237, 91, 23, 13.8, -0.28, 0.92, 0.39],
  [251, 152, 24, 15.4, -0.13, 1.22, -0.8],
  [281, 43, 30, 16, 0.36, 1.55, -0.39],
  [302, 111, 32, 21, 0.23, 1.57, 0.52],
  [316, 12, 23, 23, -0.32, 1.16, 0.57],
  [345, 67, 35, 20, 0.09, 1.80, -0.60],
  [333, 193, 31, 21, -0.34, 1.52, -0.68],
  [365, 94, 36, 22, 0.13, 1.31, 0.55],
  [388, 169, 36, 23, 0.18, 2.10, -0.25],
  [413, 232, 39, 26, -0.22, 1.81, 0.50],
  [414, 130, 38, 24, -0.16, 1.66, -0.73],
  [455, 250, 39, 24, -0.25, 1.6, 0.51],
  [475, 305, 51, 29, 0.22, 1.9, -0.63],
  [492, 126, 33, 23, -0.11, 1.42, 0.53],
  [542, 336, 52, 31, -0.23, 2.05, -0.66],
  [572, 250, 43, 26, 0.29, 1.66, 0.56],
  [635, 292, 57, 30, -0.14, 1.91, -0.47],
];

const SHAPES = SLOTS.map(([d, l, span, depth, turn, height, side], i) => {
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  return { d, l, c, s, height, side, salt: 13.7 * i, invU: 1 / span, invV: 1 / depth,
    reachD: 1.26 * (Math.abs(s) * span + c * depth), reachL: 1.26 * (c * span + Math.abs(s) * depth) };
});

/** Lift in metres, mineral riser blend and wet floor blend. Null keeps the original mesh vertex and shading. */
export type ShelfPoint = [lift: number, rim: number, pan: number];

export function shelfPoint(x: number, z: number, base: number, cell: number, shore: (x: number, z: number) => number): ShelfPoint | null {
  const dx = x - EYE[0];
  const dz = z - EYE[1];
  const d = dx * F[0] + dz * F[1];
  if (d < 65 || d > 690 || base <= 0.015 || base >= 0.32) return null;
  const l = dx * R[0] + dz * R[1];
  if (l < -19 || l > 408) return null;
  let limit = -1;
  let lift = 0;
  let rim = 0;
  let pan = 0;
  for (const shape of SHAPES) {
    const a = d - shape.d;
    const b = l - shape.l;
    if (Math.abs(a) >= shape.reachD || Math.abs(b) >= shape.reachL) continue;
    const u = (b * shape.c + a * shape.s) * shape.invU;
    const v = (a * shape.c - b * shape.s) * shape.invV;
    const reach = u * u + v * v;
    if (reach >= 1.56) continue;
    if (limit < 0) {
      const here = shore(x, z);
      if (here <= 2.45) return null;
      // Protect the whole fan of triangles that shares this vertex, not just the signed shore at its centre.
      // At coarse LOD, probe the cell midpoints too so a narrow creek does not slip under a raised triangle.
      const halfSteps = cell > 1 ? 2 : 1;
      let nearest = here;
      for (let iz = -halfSteps; iz <= halfSteps; iz++) for (let ix = -halfSteps; ix <= halfSteps; ix++) {
        if (ix || iz) nearest = Math.min(nearest, shore(x + cell * ix / halfSteps, z + cell * iz / halfSteps));
      }
      const clear = Math.max(1.2, 0.85 + cell / (halfSteps * 1.4));
      limit = smooth(clear, clear + 1.1, nearest) * smooth(2.45, 4.6, here) * smooth(0.32, 0.21, base) * smooth(65, 72, d);
    }
    if (limit <= 0) return null;
    const drift = fbm(3.4 * u + v + shape.salt, 4.8 * v - 0.9 * u, 3);
    const notch = fbm(8.2 * u - 1.3 * v, 5.6 * v + shape.salt, 2);
    // The edge bends into short scoops. Its foot runs into a shoulder of weathered salt rather than a hard outer curve.
    const rho = Math.sqrt(reach) + 0.31 * (drift - 0.5) + 0.15 * (notch - 0.5) + 0.11 * u * v;
    const apron = smooth(1.22, 0.97, rho) * smooth(0.35, 0.77, rho);
    const scarp = smooth(0.43, 0.77, rho) * smooth(1.13, 0.89, rho);
    const broken = smooth(-0.46, 0.16, shape.side * v + 0.39 * u + 0.95 * (notch - 0.5));
    const gap = smooth(0.15, 0.46, 0.64 * drift + 0.36 * notch);
    const step = (0.33 * apron + 0.67 * scarp * broken) * gap;
    // The pan itself is a scoured low surface inside the mineral heel, with a breach instead of an all-round collar.
    const wet = smooth(0.91, 0.53, rho + 0.08 * u) * smooth(0.19, 0.46, 0.63 * drift + 0.37 * notch) * (1 - 0.62 * step);
    lift = Math.max(lift, shape.height * step);
    rim = Math.max(rim, Math.min(1, step * (0.9 + 0.29 * notch)));
    pan = Math.max(pan, wet);
  }
  if (!(limit > 0) || Math.max(rim, pan) < 0.001) return null;
  const scoop = Math.min(0.083, Math.max(0, base - 0.032)) * pan;
  return [limit * (lift - scoop), limit * rim, limit * pan];
}
