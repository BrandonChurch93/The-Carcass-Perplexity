import { noise3 } from '../land/ribs';
import type { V3 } from './body';

type Lay = (line: readonly V3[], rings: number, sides: number, width: (t: number) => number, seed: number) => void;
const sat = (x: number): number => Math.max(0, Math.min(1, x));
const ease = (x: number): number => { const u = sat(x); return u * u * (3 - 2 * u); };

// Three meshes of tissue splay from the neck: a narrow long one along the bed, a torn-open one toward the lens, and a short curled one.
// The reach and turning lengths in each are independent so there is no fan of evenly spaced arcs.
// [bearing, reach, sideways bow, initial half-width, origin x, origin z]
const MATS = [
  [2.99, 1.56, -0.44, 0.019, -0.034, 0.010],
  [2.79, 1.13, 0.53, 0.014, -0.012, -0.025],
  [3.15, 0.92, -0.48, 0.010, 0.012, -0.047],
  [2.52, 1.33, 0.08, 0.021, -0.027, 0.030],
  [2.24, 1.02, -0.55, 0.015, -0.017, 0.043],
  [2.18, 0.76, 0.66, 0.011, 0.011, 0.024],
  [1.85, 0.91, 0.59, 0.018, 0.024, 0.030],
  [1.53, 1.22, -0.25, 0.012, 0.038, 0.016],
  [1.17, 0.69, 0.64, 0.010, 0.032, -0.016],
] as const;

export function makeTuft(root: V3, random: () => number, lay: Lay): void {
  type Strand = { line: V3[]; width(t: number): number };
  function strand(start: V3, angle: number, reach: number, bow: number, width0: number, seed: number, main: boolean): Strand {
    const width = (t: number): number => {
      // Pinched at the torn end; drag on the bed leaves alternating short flat lengths and knots, not round cord.
      const rootBlend = main ? 0.63 + 0.37 * ease(t / 0.12) : 0.78 + 0.22 * ease(t / 0.18);
      const necking = 0.83 + 0.28 * noise3(seed, t * 8.4, 3.3) + 0.21 * Math.sin(15.2 * t + seed) ** 2;
      return width0 * rootBlend * necking * (1 - 0.67 * t) * Math.sqrt(ease((1 - t) / (main ? 0.12 : 0.22)));
    };
    const steps = Math.max(5, Math.round(reach * (main ? 12 : 17)));
    let [x, , z] = start;
    const line: V3[] = [];
    const floor = (t: number): number => 0.0347 + 0.41 * width(t);
    const link = start[1] - floor(0);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const twitch = main ? 0.23 : 0.49;
      const snag = Math.sin(t * 20.1 + seed) * ease((t - 0.12) / 0.2) * ease((0.94 - t) / 0.24);
      const heading = angle + bow * Math.sin(3.7 * t - 0.28) + twitch * (0.62 * snag + 1.8 * noise3(seed, 6.2 * t, 2.2));
      // Only the short neck root and occasional knot stand clear. The rest cuts into the actual top triangles at its lower edge.
      const knot = (main ? 0.0055 : 0.0020) * Math.max(0, noise3(1.7 * seed, t * 8.1, 1.4)) ** 2 * ease(t / 0.1) * ease((1 - t) / 0.15);
      line.push([x, floor(t) + link * (1 - ease(t / (main ? 0.16 : 0.21))) + knot, z]);
      const step = reach * (0.89 + 0.21 * random()) / steps;
      x += Math.cos(heading) * step;
      z += Math.sin(heading) * step;
    }
    lay(line, Math.max(10, steps * 3), main ? 10 : 6, width, seed);
    return { line, width };
  }
  const branch = (parent: Strand, at: number, yaw: number, reach: number, bow: number, scale: number, j: number): Strand => {
    const n = parent.line.length - 1;
    const i = Math.max(1, Math.min(n - 1, Math.round(n * at)));
    const a = parent.line[i - 1] as V3;
    const b = parent.line[i] as V3;
    const c = parent.line[i + 1] as V3;
    const angle = Math.atan2(c[2] - a[2], c[0] - a[0]) + yaw;
    return strand([b[0], b[1] - 0.001, b[2]], angle, reach, bow, Math.max(0.0029, scale * parent.width(i / n)), j, false);
  };
  MATS.forEach(([angle, reach, bow, width, ox, oz], i) => {
    const seed = 2.1 + i * 12.9 + 3 * random();
    const a = strand([root[0] + ox, root[1] + 0.014 * (random() - 0.5), root[2] + oz], angle, reach, bow, width, seed, true);
    const side = i % 3 === 1 ? 1 : -1;
    const b = branch(a, 0.16 + 0.19 * random(), side * (0.46 + 0.64 * random()), 0.36 + 0.30 * random(), side * 0.63, 0.52, seed + 29);
    branch(a, 0.43 + 0.20 * random(), -side * (0.49 + 0.53 * random()), 0.17 + 0.35 * random(), -side * 0.75, 0.65, seed + 51);
    // Fine rooted fragments split in dense knots, with unbranched areas in between.
    if ([0, 3, 4, 6, 8].includes(i)) branch(b, 0.35 + 0.29 * random(), side * (0.50 + 0.44 * random()), 0.13 + 0.26 * random(), side * 0.51, 0.58, seed + 63);
    if ([1, 3, 6, 7].includes(i)) branch(a, 0.13 + 0.10 * random(), -side * (0.88 + 0.29 * random()), 0.24 + 0.17 * random(), side * 0.49, 0.26, seed + 77);
    if ([0, 2, 4, 5, 8].includes(i)) branch(a, 0.29 + 0.18 * random(), -side * (1.14 + 0.36 * random()), 0.15 + 0.15 * random(), side * 1.1, 0.43, seed + 91);
  });
}
