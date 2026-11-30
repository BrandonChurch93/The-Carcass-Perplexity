import { SEA, bearingOf, lerp, rimRadius, smooth } from '../land';
import { BUSHES, RIM_WADER, SEEDLINGS, bushAt } from '../shared/anchors';
import { BENCH_ATLAS_SIZE, CRUST_HEIGHT, GRAVEL_HEIGHT } from './bench-data';

export const BENCH_AREAS = [
  [-28.5, 24, 9.6, 7.8],
  [-32.8, 1.8, 7.4, 9.4],
] as const;

export const benchOut = (x: number, z: number): number => Math.hypot(x, z) - rimRadius(bearingOf(x, z));

export function benchCoverage(x: number, z: number): number {
  let coverage = 0;
  for (const [cx, cz, rx, rz] of BENCH_AREAS) {
    if (Math.abs(x - cx) > rx || Math.abs(z - cz) > rz) continue;
    coverage = Math.max(coverage, 1 - smooth((Math.hypot((x - cx) / rx, (z - cz) / rz) - 0.63) / 0.37));
  }
  if (!coverage) return 0;
  return coverage * smooth((benchOut(x, z) - 0.04) / 0.55);
}

// Both the displaced mesh and the fine material read these same world-space projections.
const uvA = (x: number, z: number): [number, number] => [
  (0.86 * x + 0.51 * z + 0.38 * Math.sin(0.46 * z + 0.13 * x) + 0.13 * Math.sin(1.2 * x - 0.63 * z)) / 2.3 + 0.47,
  (-0.51 * x + 0.86 * z + 0.41 * Math.sin(0.37 * x - 0.22 * z) + 0.17 * Math.sin(0.91 * z + 0.4 * x)) / 2.3,
];
const uvB = (x: number, z: number): [number, number] => [
  (0.48 * x - 0.877 * z + 0.21 * Math.sin(0.78 * z - 0.11 * x)) / 1.35,
  (0.877 * x + 0.48 * z + 0.24 * Math.sin(0.67 * x + 0.37 * z)) / 1.35 + 0.17,
];
function dust(x: number, z: number, h: number): number {
  const drift = 0.48 + 0.14 * Math.sin(0.84 * x + 0.66 * z + 1.5 * Math.sin(0.25 * z))
    + 0.15 * Math.sin(-1.03 * x + 1.67 * z + 1.3 * Math.sin(0.71 * x + 1.02 * z));
  return smooth((drift + 0.66 * (0.52 - h) - 0.38) / 0.34);
}

export const BENCH_GLSL = /* glsl */ `
vec2 benchCrust(vec2 p) {
  return vec2(
    (0.86 * p.x + 0.51 * p.y + 0.38 * sin(0.46 * p.y + 0.13 * p.x) + 0.13 * sin(1.2 * p.x - 0.63 * p.y)) / 2.3 + 0.47,
    (-0.51 * p.x + 0.86 * p.y + 0.41 * sin(0.37 * p.x - 0.22 * p.y) + 0.17 * sin(0.91 * p.y + 0.4 * p.x)) / 2.3);
}
vec2 benchGravel(vec2 p) {
  return vec2(
    (0.48 * p.x - 0.877 * p.y + 0.21 * sin(0.78 * p.y - 0.11 * p.x)) / 1.35,
    (0.877 * p.x + 0.48 * p.y + 0.24 * sin(0.67 * p.x + 0.37 * p.y)) / 1.35 + 0.17);
}
float benchDust(vec2 p, float h) {
  float drift = 0.48 + 0.14 * sin(0.84 * p.x + 0.66 * p.y + 1.5 * sin(0.25 * p.y))
    + 0.15 * sin(-1.03 * p.x + 1.67 * p.y + 1.3 * sin(0.71 * p.x + 1.02 * p.y));
  return smoothstep(0.38, 0.72, drift + 0.66 * (0.52 - h));
}
`;

const crust = Uint8Array.from(atob(CRUST_HEIGHT), (c) => c.charCodeAt(0));
const gravel = Uint8Array.from(atob(GRAVEL_HEIGHT), (c) => c.charCodeAt(0));
function height(data: Uint8Array, u: number, v: number): number {
  const n = BENCH_ATLAS_SIZE;
  const x = (u - Math.floor(u)) * n - 0.5;
  const y = (Math.ceil(v) - v) * n - 0.5;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const wrap = (k: number): number => (k + n) % n;
  const read = (i: number, j: number): number => data[wrap(j) * n + wrap(i)] as number;
  return lerp(lerp(read(ix, iy), read(ix + 1, iy), x - ix), lerp(read(ix, iy + 1), read(ix + 1, iy + 1), x - ix), y - iy) / 255;
}

export function benchDustAt(x: number, z: number): number {
  return dust(x, z, height(crust, ...uvA(x, z)));
}

const ROOTS: [number, number][] = [
  ...BUSHES.map((_, i) => bushAt(i)),
  ...SEEDLINGS.map(([x, z]): [number, number] => [x, z]),
];

export function benchClearance(x: number, z: number): number {
  const feet = smooth((Math.hypot(x - RIM_WADER.x, z - RIM_WADER.z) - 1.6) / 1.1);
  const body = smooth((Math.hypot((x + 28.4) / 3.1, (z - 22.9) / 1.1) - 0.83) / 0.58);
  let roots = 1;
  for (const [rx, rz] of ROOTS) {
    if (Math.abs(x - rx) > 1.5 || Math.abs(z - rz) > 1.5) continue;
    roots *= smooth((Math.hypot(x - rx, z - rz) - 0.65) / 0.85);
  }
  return feet * body * roots * smooth((benchOut(x, z) - 0.30) / 0.64);
}

export function benchRelief(x: number, z: number, base: number, blend: number): number {
  const clearance = benchClearance(x, z);
  if (clearance <= 0) return 0;
  const skin = height(crust, ...uvA(x, z));
  const sediment = dust(x, z, skin);
  const stones = height(gravel, ...uvB(x, z));
  const dry = smooth((base - SEA - 0.17) / 0.27);
  // The crust stands on a broad tread. Dissolution cuts into its low places, and gritty infill
  // partly bridges those cuts; the highs are not a field of separate, round protrusions.
  const cut = smooth((0.51 - skin) / 0.27);
  let lip = 0;
  let paving = 0;
  if (z > -3.9 && z < 5.5 && x > -35) {
    // Two short faults split the west lip into unequal, slanting pieces. Only the face of
    // the tread breaks: both seams feather out long before the roots or the pit silhouette.
    const along = smooth((z + 3.9) / 1.8) * smooth((5.5 - z) / 2.3);
    const broken = 0.10 * Math.sin(z * 3.2 + 0.4) + 0.05 * Math.sin(z * 6.7 - x * 2.1);
    const a = x + 31.78 + 0.23 * z + broken;
    const b = x + 33.65 - 0.16 * z - 0.63 * broken;
    const joint = (d: number, throwM: number): number =>
      throwM * (smooth((d + 0.12) / 0.23) - smooth((d - 0.32) / 0.81) - 0.43 * (1 - smooth(Math.abs(d) / 0.14)));
    lip = along * (joint(a, 0.10) + joint(b, 0.076));
  }
  let rounds = 1;
  if (-33.1 < x && x < -30.45 && -3.33 < z && z < 0.95) {
    // The surface beneath the near plume cracked across the old courses. The breaks run in two directions, end
    // within the same plate, and have a grit-filled floor rather than a groove carried across the whole bench.
    const flat = smooth((x + 33.1) / 0.7) * smooth((-30.45 - x) / 0.55) * smooth((z + 3.33) / 0.57) * smooth((0.95 - z) / 0.60);
    const run = (u: number, v: number, reach: number): number => {
      const along = 1 - smooth((Math.abs(u) - reach * 0.62) / (reach * 0.38));
      const low = 1 - smooth(Math.abs(v) / 0.14);
      const slat = smooth((v + 0.02) / 0.14) * (1 - smooth((v - 0.19) / 0.37));
      return along * (0.047 * slat - low * (0.047 - 0.022 * sediment));
    };
    const u = x + 31.83, v = z + 1.24;
    paving = flat * (run(u + 0.29 * v, v - 0.46 * u + 0.051 * Math.sin(8.4 * u + 2.2 * v), 1.12)
      + run(v - 0.41 * u + 0.59, u + 0.32 * v - 0.31 + 0.055 * Math.sin(6.4 * v), 0.96));
    rounds -= 0.67 * flat;
  }
  return blend * dry * clearance * (lip + paving + rounds * (-0.057 * cut * (1 - 0.66 * sediment) + 0.032 * (skin - 0.48)) + 0.039 * (stones - 0.44) * sediment);
}
