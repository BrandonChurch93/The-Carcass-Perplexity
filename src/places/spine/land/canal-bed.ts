import { vnoise } from './height';

export const bedEase = (lo: number, hi: number, x: number): number => {
  const u = Math.max(0, Math.min(1, (x - lo) / (hi - lo)));
  return u * u * (3 - 2 * u);
};

// Small outcrops of the right toe: (d, l), half-spans, exposed height, strike.
// Scattered in clumps; the walk and the amber run remain open to their left.
export const TOE_SHARDS = [
  [199.33, 1.11, 0.088, 0.053, 0.022, -0.48],
  [199.59, 1.35, 0.20, 0.115, 0.055, 0.46],
  [199.87, 1.17, 0.063, 0.034, 0.014, -0.78],
  [200.26, 1.59, 0.30, 0.17, 0.076, -0.36],
  [200.43, 1.31, 0.079, 0.061, 0.027, 0.82],
  [200.68, 1.63, 0.064, 0.036, 0.017, 0.51],
  [201.37, 1.82, 0.21, 0.13, 0.052, -0.93],
  [201.52, 1.61, 0.081, 0.051, 0.021, 0.12],
  [202.20, 2.01, 0.29, 0.16, 0.077, 0.41],
  [202.62, 1.73, 0.09, 0.055, 0.025, -0.69],
] as const;

// Metres along/across the canal, the two half-spans, rise and strike of a
// splinter. The stone crowns are just above the pack, not a row of loose props.
const SPLINTERS: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
  [195.88, 2.64, 0.64, 0.29, 0.14, -0.47],
  [196.31, 2.15, 0.39, 0.16, 0.095, 0.54],
  [196.65, 2.48, 0.82, 0.43, 0.27, 0.71],
  [197.18, 2.92, 0.36, 0.19, 0.14, -0.37],
  [197.91, 1.46, 0.56, 0.28, 0.19, -0.42],
  [198.17, 2.07, 0.47, 0.23, 0.18, -0.29],
  [198.36, 2.77, 0.26, 0.15, 0.10, 0.89],
  [199.16, 2.56, 0.41, 0.21, 0.13, -0.65],
  [199.42, 1.32, 0.41, 0.23, 0.14, 0.74],
  [199.6, 2.04, 0.53, 0.24, 0.16, 0.54],
  [200.15, 1.8, 0.56, 0.34, 0.30, -0.65],
  [200.47, 2.42, 0.38, 0.17, 0.12, -0.35],
  [200.75, 1.54, 0.67, 0.32, 0.19, -0.36],
  [201.81, 2.39, 0.85, 0.53, 0.29, 0.44],
  [202.36, 2.98, 0.45, 0.29, 0.16, -0.31],
  [203.34, 1.96, 0.34, 0.18, 0.12, 0.9],
  [205.65, 2.9, 1.04, 0.53, 0.31, -0.56],
  [206.22, 2.36, 0.39, 0.24, 0.13, 0.75],
  [207.82, 2.47, 0.24, 0.17, 0.13, 1.26],
  [208.24, -3.59, 0.71, 0.37, 0.22, -0.56],
  [208.32, 2.69, 0.50, 0.31, 0.22, -0.23],
  [208.75, 3.68, 0.61, 0.36, 0.20, 0.3],
  [209.12, -3.15, 0.39, 0.24, 0.13, 0.66],
  [209.73, 3.23, 0.55, 0.35, 0.25, 0.71],
  [210.12, -3.82, 0.8, 0.43, 0.23, 0.82],
  [211.17, -3.22, 0.62, 0.41, 0.21, 0.5],
  [213.07, 3.72, 0.82, 0.49, 0.26, 0.7],
  [213.25, -3.85, 0.71, 0.44, 0.22, -0.73],
  [215.56, -5.26, 1.08, 0.57, 0.35, 0.54],
  [215.91, 4.78, 0.86, 0.43, 0.24, -0.69],
  [217.95, -4.6, 0.46, 0.25, 0.18, 0.22],
  [220.35, 5.45, 1.21, 0.59, 0.34, 0.35],
  [221.51, -5.68, 1.25, 0.78, 0.39, 0.5],
];

/** Extra bed relief and the exposed stone / lee pocket masks on its surface. */
export function canalBed(d: number, l: number, w: number, rise: number): readonly [number, number, number] {
  const reach = bedEase(193.5, 195.4, d) * (1 - bedEase(201.6, 203.0, d));
  const advance = l > 0 ? reach * 0.5 : 0;
  const bank = bedEase(l < 0 ? 2.65 : 1.35 - advance, l < 0 ? 4.1 : 2.3 - advance, Math.abs(l));
  const deep = bedEase(0.04, 0.52, rise);
  const along = d + 0.68 * l + 1.95 * vnoise(d * 0.31, l * 0.42 + 12.4);
  const across = l - 0.52 * vnoise(d * 0.41 + 5.2, l * 0.18);
  // Wind loads the wallward shoulder and scours a sharper trough on the ice side.
  const load = bedEase(0.27, 0.77, vnoise(along * 0.71, across * 0.84))
    * (0.55 + 0.45 * vnoise(d * 0.33 - 13.2, l * 0.94));
  const scour = bedEase(0.49, 0.68, vnoise(along * 0.72 + 2.81, across * 1.1));
  const chips = vnoise(d * 3.2 + 56.7, l * 3.7) - 0.5;
  const apron = reach * bedEase(1.12, 1.94, l) * (1 - bedEase(3.25, 3.90, l));
  const gravel = vnoise(2.8 * d - 1.3 * l, 2.8 * l + 1.3 * d + 9.7);
  const settle = bedEase(0.46, 0.84, gravel) - 0.24 * bedEase(0.44, 0.19, gravel);
  const lee = Math.max(0, scour - load * 1.2);
  const pack = (0.075 + 0.22 * deep) * (load - 0.39 * scour - 0.09)
    + (0.036 + 0.03 * deep) * chips + 0.073 * apron * settle;
  let stone = 0;
  let exposed = 0;
  let pocket = 0;
  for (const [sd, sl, a, b, y, az] of SPLINTERS) {
    const dx = d - sd;
    const dz = l - sl;
    if (Math.abs(dx) > a * 1.6 + 0.35 || Math.abs(dz) > a * 0.8 + b * 1.6) continue;
    const sn = Math.sin(az), cs = Math.cos(az);
    const u = (cs * dx + sn * dz) / a, v = (cs * dz - sn * dx) / b;
    const edge = Math.max(0.83 * Math.abs(u + 0.19 * v), Math.abs(v - 0.14 * u),
      0.64 * u + 0.72 * v, -0.84 * u + 0.59 * v, 0.76 * u - 0.53 * v);
    const crest = 0.84 + 0.24 * u - 0.21 * v - 0.22 * Math.abs(v + 0.32 * u);
    const shoulder = (1 - bedEase(0.5, 1.14, edge)) * Math.max(0, crest);
    const face = 1 - bedEase(0.73, 1.07, edge + chips * 0.15 - 0.12 * v);
    if (shoulder * y > stone) {
      stone = shoulder * y;
      exposed = face * bedEase(0.018, 0.08, stone);
    }
    pocket = Math.max(pocket, bedEase(0.76, 1.07, edge) * (1 - bedEase(1.07, 1.46, edge)) * (0.53 - 0.34 * u - 0.25 * v));
  }
  for (const [sd, sl, a, b, , az] of TOE_SHARDS) {
    const x = d - sd, y = l - sl;
    if (Math.abs(x) > a + b + 0.18 || Math.abs(y) > a + b + 0.18) continue;
    const c = Math.cos(az), s = Math.sin(az);
    const edge = Math.hypot((c * x + s * y) / (a + 0.12), (c * y - s * x) / (b + 0.094));
    pocket = Math.max(pocket, 0.92 * (1 - bedEase(0.45, 1.0, edge)));
  }
  const r = bank * bedEase(0.0, 0.32, 1 - Math.abs(l) / w);
  return [r * (pack + stone - 0.062 * pocket), r * exposed, r * Math.max(pocket, lee * 0.43, 0.30 * apron * bedEase(0.49, 0.22, gravel))];
}

// Short ledges sloughed out of the left wall, embedded in its apron of snow.
const TOE_CHIPS: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
  [204.42, 3.08, 0.25, 0.11, 0.064, -0.63],
  [205.22, 3.17, 0.29, 0.11, 0.073, 0.27],
  [205.91, 2.98, 0.20, 0.09, 0.055, -0.47],
  [206.44, 3.24, 0.37, 0.16, 0.095, 0.61],
  [207.48, 3.09, 0.27, 0.15, 0.086, 1.04],
  [209.31, 3.71, 0.56, 0.22, 0.125, -0.44],
];

/** A draw-only snow apron: its lift, exposed stone and self-shadow in metres of canal coordinates. */
export function canalToe(d: number, l: number, w: number): readonly [number, number, number] {
  const gate = bedEase(202.5, 204.45, d) * (1 - bedEase(209.8, 214.25, d));
  if (l >= -2.32 || gate === 0) return [0, 0, 0];
  const side = -l;
  const shuffled = vnoise(d * 1.36 + 1.83, side * 0.82 + 6.7);
  const edge = 2.41 + 0.23 * vnoise(d * 0.81 + 27.3, 19.1) + 0.17 * vnoise(d * 2.88 + 10.7, 3.2);
  const foot = bedEase(edge, edge + 0.46, side);
  const deposits = bedEase(0.22, 0.83, vnoise(d * 1.8 - 4.9, side * 3.4 + 2.61));
  const crumble = vnoise(d * 6.8 + 7.4, side * 9.1 - 8.3);
  const wall = 0.78 * w + 0.09 + (shuffled - 0.5) * 0.17;
  const toeShade = bedEase(wall - 0.14, wall + 0.14, side) * (0.55 + 0.38 * shuffled);
  let stone = 0, rock = 0, shadow = 0;
  for (const [ad, al, a, b, h, az] of TOE_CHIPS) {
    if (Math.abs(d - ad) > a + b || Math.abs(side - al) > a + b) continue;
    const x = d - ad, y = side - al, ca = Math.cos(az), sa = Math.sin(az);
    const u = (x * ca + y * sa) / a, v = (y * ca - x * sa) / b;
    const cut = Math.max(Math.abs(v + 0.12 * u), Math.abs(u - 0.23 * v), 0.71 * u + 0.79 * v);
    const lump = (1 - bedEase(0.41, 1.0, cut)) * h * Math.max(0, 0.78 + 0.27 * u + 0.16 * v);
    if (lump > stone) {
      stone = lump;
      rock = (1 - bedEase(0.48 + 0.09 * crumble, 0.79, cut)) * bedEase(0.012, 0.046, lump);
    }
    shadow = Math.max(shadow, bedEase(0.58, 0.91, cut) * (1 - bedEase(0.92, 1.21, cut)) * (0.37 - 0.18 * v));
  }
  const drift = 0.050 + 0.073 * shuffled + 0.060 * deposits + 0.024 * (crumble - 0.5);
  return [gate * (foot * drift + stone), gate * rock, gate * Math.max(toeShade, shadow)];
}
