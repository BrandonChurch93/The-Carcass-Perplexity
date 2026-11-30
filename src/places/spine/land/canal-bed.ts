import { vnoise } from './height';

export const bedEase = (lo: number, hi: number, x: number): number => {
  const u = Math.max(0, Math.min(1, (x - lo) / (hi - lo)));
  return u * u * (3 - 2 * u);
};

// Metres along/across the canal, the two half-spans, rise and strike of a
// splinter. The stone crowns are just above the pack, not a row of loose props.
const SPLINTERS: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
  [199.6, 2.04, 0.53, 0.24, 0.16, 0.54],
  [200.15, 1.8, 0.56, 0.34, 0.30, -0.65],
  [200.47, 2.42, 0.38, 0.17, 0.12, -0.35],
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
  const bank = bedEase(l < 0 ? 2.65 : 1.35, l < 0 ? 4.1 : 2.3, Math.abs(l));
  const deep = bedEase(0.04, 0.52, rise);
  const along = d + 0.68 * l + 1.95 * vnoise(d * 0.31, l * 0.42 + 12.4);
  const across = l - 0.52 * vnoise(d * 0.41 + 5.2, l * 0.18);
  // Wind loads the wallward shoulder and scours a sharper trough on the ice side.
  const load = bedEase(0.27, 0.77, vnoise(along * 0.71, across * 0.84))
    * (0.55 + 0.45 * vnoise(d * 0.33 - 13.2, l * 0.94));
  const scour = bedEase(0.49, 0.68, vnoise(along * 0.72 + 2.81, across * 1.1));
  const chips = vnoise(d * 3.2 + 56.7, l * 3.7) - 0.5;
  const lee = Math.max(0, scour - load * 1.2);
  const pack = (0.075 + 0.22 * deep) * (load - 0.39 * scour - 0.09)
    + (0.036 + 0.03 * deep) * chips;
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
  const r = bank * bedEase(0.0, 0.32, 1 - Math.abs(l) / w);
  return [r * (pack + stone - 0.062 * pocket), r * exposed, r * Math.max(pocket, lee * 0.43)];
}
