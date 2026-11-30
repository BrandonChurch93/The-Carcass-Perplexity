import { BufferGeometry, Float32BufferAttribute } from 'three';
import { bedEase } from './canal-bed';
import { vnoise } from './height';

// World loci of the posed prone runner. This affects the drawn bed only.
const BED = [
  [76.70, 77.69, 46.32, 47.29],
  [77.01, 77.65, 47.30, 47.88],
] as const;
const bellyTurn = [Math.cos(2.396), Math.sin(2.396)] as const;
const pawTurn = [Math.cos(2.640), Math.sin(2.640)] as const;

function frostAt(x: number, z: number, base: number): readonly [number, number] {
  const grit = vnoise(x * 32.1, z * 28.7 + 5.3);
  const [bc, bs] = bellyTurn;
  const bx = x - 77.186, bz = z - 46.812;
  const along = bx * bc + bz * bs, side = bz * bc - bx * bs;
  const belly = Math.hypot(along / 0.53, (side + 0.019 * along - 0.11 * along * along) / 0.196);
  const brokenRim = bedEase(0.41, 0.77, belly) * (1 - bedEase(0.76, 1.0, belly))
    * bedEase(0.27, 0.74, 0.63 * grit + 0.37 * vnoise(x * 6.4, z * 7.3));
  const press = (1 - bedEase(0.27, 0.87, belly)) * (0.33 + 0.23 * grit);

  const [pc, ps] = pawTurn;
  const px = x - 77.327, pz = z - 47.590;
  const u = (px * pc + pz * ps) / 0.236;
  const v = (pz * pc - px * ps) / 0.188;
  const clump = 0.074 * (vnoise(x * 14.2 + 8.1, z * 13.8) - 0.5);
  const r = Math.hypot(u + 0.16 * v * v, v);
  const berm = 1 - bedEase(0.35, 0.98, r + clump * bedEase(0.35, 0.82, r));
  const cap = Math.max(0, 0.4933 - base - 0.0012 * grit);
  const spill = bedEase(0.53, 0.82, r) * (1 - bedEase(0.82, 1.04, r))
    * bedEase(-0.54, 0.29, u + 0.58 * v) * bedEase(0.29, 0.69, grit);
  const white = Math.max(0.62 * berm + 0.19 * berm * grit + 0.38 * spill, press + 0.61 * brokenRim);
  return [cap * berm + 0.005 * brokenRim, white];
}

/** Refine the existing triangles in place before raising a pressed frost lip. */
export function refineProneBed(g: BufferGeometry): void {
  const p = g.getAttribute('position'), uv = g.getAttribute('uv'), n = g.getAttribute('normal');
  const h = g.getAttribute('aHalf'), b = g.getAttribute('aBed');
  const src = g.getIndex();
  if (!src) return;
  const pos = Array.from(p.array), nor = Array.from(n.array), tex = Array.from(uv.array);
  const half = Array.from(h.array), bed = Array.from(b.array), frost = new Array<number>(p.count).fill(0);
  const index: number[] = [];
  const N = 22;
  for (let k = 0; k < src.count; k += 3) {
    const a = src.getX(k), c = src.getX(k + 1), d = src.getX(k + 2);
    const ax = p.getX(a), cx = p.getX(c), dx = p.getX(d);
    const az = p.getZ(a), cz = p.getZ(c), dz = p.getZ(d);
    const x0 = Math.min(ax, cx, dx), x1 = Math.max(ax, cx, dx);
    const z0 = Math.min(az, cz, dz), z1 = Math.max(az, cz, dz);
    if (!BED.some(([lo, hi, near, far]) => x0 < hi && x1 > lo && z0 < far && z1 > near)) {
      index.push(a, c, d);
      continue;
    }
    const grid: number[][] = [];
    for (let i = 0; i <= N; i++) {
      const row: number[] = [];
      grid.push(row);
      for (let j = 0; j <= N - i; j++) {
        const u = i / N, v = j / N, w = 1 - u - v;
        const mix = (ar: number, br: number, cr: number): number => w * ar + u * br + v * cr;
        const x = mix(ax, cx, dx), y = mix(p.getY(a), p.getY(c), p.getY(d)), z = mix(az, cz, dz);
        const [raise, crust] = frostAt(x, z, y);
        const nx = mix(n.getX(a), n.getX(c), n.getX(d)), ny = mix(n.getY(a), n.getY(c), n.getY(d));
        const nz = mix(n.getZ(a), n.getZ(c), n.getZ(d));
        const e = 0.006;
        const gx = (frostAt(x + e, z, y)[0] - frostAt(x - e, z, y)[0]) / (2 * e);
        const gz = (frostAt(x, z + e, y)[0] - frostAt(x, z - e, y)[0]) / (2 * e);
        row.push(pos.length / 3);
        pos.push(x, y + raise, z);
        nor.push(nx - ny * gx, ny, nz - ny * gz);
        tex.push(mix(uv.getX(a), uv.getX(c), uv.getX(d)), mix(uv.getY(a), uv.getY(c), uv.getY(d)));
        half.push(mix(h.getX(a), h.getX(c), h.getX(d)));
        bed.push(mix(b.getX(a), b.getX(c), b.getX(d)), mix(b.getY(a), b.getY(c), b.getY(d)));
        frost.push(crust);
      }
    }
    for (let i = 0; i < N; i++) {
      const row = grid[i] as number[], next = grid[i + 1] as number[];
      for (let j = 0; j < N - i; j++) {
        index.push(row[j] as number, next[j] as number, row[j + 1] as number);
        if (j + i < N - 1) index.push(next[j] as number, next[j + 1] as number, row[j + 1] as number);
      }
    }
  }
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new Float32BufferAttribute(tex, 2));
  g.setAttribute('aHalf', new Float32BufferAttribute(half, 1));
  g.setAttribute('aBed', new Float32BufferAttribute(bed, 2));
  g.setAttribute('aFrost', new Float32BufferAttribute(frost, 1));
  g.setIndex(index);
}
