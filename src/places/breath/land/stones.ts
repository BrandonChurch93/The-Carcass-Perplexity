// Loose stone on the shelf where a lens comes near: chips of the crust a thumb to a forearm long, lying in drifts, each a small solid of
// its own, bedded a third of its height in the rock. The shelf's shader gives the crust its relief; what stands clear of the crust and
// throws a shadow down the shelf has to be a thing, and these are.
import * as THREE from 'three';
import type { Rng } from '../../../core/rng';
import { RAD, SEA, rimRadius, bearingOf, eastShoulder, westTreads } from '../land';
import { bushAt } from '../shared/anchors';
import { BENCH_AREAS, benchClearance, benchCoverage, benchDustAt } from './bench';

/** Where the lenses stand near the ground: x, z, the bearing they look along (degrees). */
const LENSES: [number, number, number][] = [
  [-8.6, 31.2, 13],
  [-32.5, 5, 12],
  [-50.7, -19.5, 15],
  [-28.5, 28.3, 12],
];

export interface Stones {
  geometry: THREE.BufferGeometry;
  /** The ones big enough to throw a shadow the contact map can hold: x, z, radius, height. */
  shades: [number, number, number, number][];
}

/** `heightAt` is the drawn shelf; `stockAt` keeps old chip acceptance and its random sequence unchanged. */
export function scatter(
  rng: Rng, heightAt: (x: number, z: number) => number, stockAt: (x: number, z: number) => number,
  keepOff: [number, number, number][],
): Stones {
  // A chip a hand long has eighty faces; grit a thumb long has twenty, and is a few pixels from the nearest lens.
  const solid = (detail: number): [number, number, number][] => {
    const base = new THREE.IcosahedronGeometry(1, detail).getAttribute('position') as THREE.BufferAttribute;
    const out: [number, number, number][] = [];
    for (let i = 0; i < base.count; i++) out.push([base.getX(i), base.getY(i), base.getZ(i)]);
    return out;
  };
  const coarse = solid(0);
  const fine = solid(1);
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const occ: number[] = [];
  const shades: [number, number, number, number][] = [];
  const planes: [number, number, number, number][] = [];
  const at = new Float32Array(fine.length * 3);

  const lay = (x: number, z: number, long: number, bedded = false): void => {
    if (Math.hypot(x, z) < rimRadius(bearingOf(x, z)) + 0.6) return;
    for (const [kx, kz, kr] of keepOff) if (Math.hypot(x - kx, z - kz) < kr + (bedded ? long * 0.5 : 0)) return;
    const cover = benchCoverage(x, z);
    if (bedded && (cover < 0.35 || benchClearance(x, z) < 0.95)) return;
    const dirs = long > 0.065 ? fine : coarse;
    const count = dirs.length;
    const support = bedded ? heightAt : stockAt;
    const old = support(x, z);
    if (old < SEA + (bedded ? 0.24 : 0.12)) return;
    // Not on an edge: a stone there hangs in the air on one side.
    if (Math.abs(support(x + 0.3, z) - support(x - 0.3, z)) + Math.abs(support(x, z + 0.3) - support(x, z - 0.3)) > 0.22) return;
    const y0 = !bedded && (cover > 0 || westTreads.coverage(x, z) > 0 || eastShoulder.coverage(x, z) > 0) ? heightAt(x, z) : old;
    // A chip is a flat thing: as wide as it is long or a little less, a third to a half as thick. It is what a few breaks leave.
    const wide = long * rng.range(0.6, 0.95);
    const thick = long * rng.range(0.3, 0.55);
    planes.length = 0;
    for (let k = 0; k < 9; k++) {
      const a = rng.range(0, 2 * Math.PI);
      const e = rng.range(-1, 1);
      const s = Math.sqrt(1 - e * e);
      planes.push([s * Math.cos(a), e, s * Math.sin(a), rng.range(0.8, 1)]);
    }
    const yaw = rng.range(0, 2 * Math.PI);
    const tilt = rng.range(-0.3, 0.3);
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);
    const sink = thick * (bedded ? rng.range(0.48, 0.74) : rng.range(0.3, 0.62));
    if (bedded && long > 0.12) {
      // Spalled pieces retain one uneven planar cleavage, rather than a crown like a pebble.
      planes.push([0.15, 0.98, -0.13, 0.53], [0.83, 0.12, 0.54, 0.67]);
    }
    const seatX = bedded ? (heightAt(x + long * 0.5, z) - heightAt(x - long * 0.5, z)) / long : 0;
    const seatZ = bedded ? (heightAt(x, z + long * 0.5) - heightAt(x, z - long * 0.5)) / long : 0;
    for (let i = 0; i < count; i++) {
      const d = dirs[i] as [number, number, number];
      let r = 1;
      for (const [nx, ny, nz, far] of planes) {
        const along = d[0] * nx + d[1] * ny + d[2] * nz;
        if (along > 0.05) r = Math.min(r, far / along);
      }
      const px = d[0] * r * long * 0.5;
      const py = d[1] * r * thick * 0.5;
      const pz = d[2] * r * wide * 0.5;
      // Tilted about its long side, then turned.
      const ty = py * ct - pz * st;
      const tz = py * st + pz * ct;
      const dx = px * cy + tz * sy;
      const dz = -px * sy + tz * cy;
      at[i * 3] = x + dx;
      at[i * 3 + 1] = y0 + ty + thick * 0.5 - sink + seatX * dx + seatZ * dz;
      at[i * 3 + 2] = z + dz;
    }
    for (let i = 0; i < count; i += 3) {
      const ax = at[i * 3] as number;
      const ay = at[i * 3 + 1] as number;
      const az = at[i * 3 + 2] as number;
      const ux = (at[i * 3 + 3] as number) - ax;
      const uy = (at[i * 3 + 4] as number) - ay;
      const uz = (at[i * 3 + 5] as number) - az;
      const vx = (at[i * 3 + 6] as number) - ax;
      const vy = (at[i * 3 + 7] as number) - ay;
      const vz = (at[i * 3 + 8] as number) - az;
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l;
      ny /= l;
      nz /= l;
      for (let k = 0; k < 3; k++) {
        const j = (i + k) * 3;
        const yy = at[j + 1] as number;
        position.push(at[j] as number, yy, at[j + 2] as number);
        // Worn, not fresh broken: the light turns over an edge of it, and its top takes the sky.
        const rx = ((at[j] as number) - x) / long;
        const ry = (yy - (y0 + thick * 0.5 - sink)) / thick;
        const rz = ((at[j + 2] as number) - z) / wide;
        const rl = Math.hypot(rx, ry, rz) || 1;
        const facet = bedded && long > 0.12 ? 0.79 : 0.5;
        const mx = facet * nx + ((1 - facet) * rx) / rl;
        const my = facet * ny + ((1 - facet) * ry) / rl + 0.2;
        const mz = facet * nz + ((1 - facet) * rz) / rl;
        const ml = Math.hypot(mx, my, mz) || 1;
        normal.push(mx / ml, my / ml, mz / ml);
        uv.push((at[j] as number) + 3.7 * long, (at[j + 2] as number) + yy);
        // Where it meets the rock it is in its own shade and holds the damp.
        const cleft = bedded && -33.1 < x && x < -30.45 && -3.33 < z && z < 0.95;
        const grain = 0.5 + 0.5 * Math.sin(37.1 * x + 12.3 * z);
        occ.push((cleft ? 0.69 + 0.31 * grain : 1) * (0.72 + 0.28 * Math.min(1, Math.max(0, (yy - y0) / (0.6 * thick)))));
      }
    }
    if (long > 0.07) shades.push([x, z, 0.5 * wide, thick - sink]);
  };

  for (const [lx, lz, bearing] of LENSES) {
    const fx = Math.sin(bearing * RAD);
    const fz = -Math.cos(bearing * RAD);
    // Drifts: a few big chips with the small ones gathered round and down the shelf from them.
    // Only where the lens looks as it travels: a wedge that opens from some metres behind where it stands at its key.
    for (let c = 0; c < 64; c++) {
      const a = rng.range(-0.52, 0.52);
      const d = Math.sqrt(rng.range(9, 484));
      const cx = lx + fx * (d * Math.cos(a) - 6) - fz * d * Math.sin(a);
      const cz = lz + fz * (d * Math.cos(a) - 6) + fx * d * Math.sin(a);
      const spread = rng.range(0.35, 1.3);
      const big = Math.round(rng.range(2, 8));
      for (let i = 0; i < big; i++) {
        const b = rng.range(0, 2 * Math.PI);
        const e = spread * Math.sqrt(rng.next());
        lay(cx + Math.cos(b) * e, cz + Math.sin(b) * e, 0.06 + 0.17 * rng.next() ** 3);
      }
      // And one or two that lie alone.
      for (let i = 0; i < 2; i++) lay(cx + rng.range(-3, 3), cz + rng.range(-3, 3), rng.range(0.05, 0.14));
      for (let i = 0; i < 14; i++) {
        const b = rng.range(0, 2 * Math.PI);
        const e = 1.5 * spread * rng.next();
        lay(cx + Math.cos(b) * e, cz + Math.sin(b) * e, rng.range(0.018, 0.06));
      }
    }
  }
  // Grit gathers along the porous lows, not in evenly scattered dots over high plates.
  // This pass comes after the original scatter, so it cannot reshuffle chips at a different lens.
  for (const [cx, cz, rx, rz] of BENCH_AREAS) {
    let drifts = 0;
    for (let attempt = 0; attempt < 380 && drifts < 33; attempt++) {
      const x = cx + rx * rng.range(-0.86, 0.86);
      const z = cz + rz * rng.range(-0.86, 0.86);
      if (benchCoverage(x, z) < 0.55 || benchClearance(x, z) < 0.95) continue;
      const low = heightAt(x, z);
      if (low < SEA + 0.24) continue;
      const up = 0.25 * (heightAt(x - 0.48, z) + heightAt(x + 0.48, z) + heightAt(x, z - 0.48) + heightAt(x, z + 0.48));
      if (up - low + 0.03 * benchDustAt(x, z) < 0.017) continue;
      drifts++;
      const spread = rng.range(0.18, 0.59);
      const turn = rng.range(0, Math.PI);
      const c = Math.cos(turn);
      const s = Math.sin(turn);
      const stones = 10 + rng.int(9);
      for (let j = 0; j < stones; j++) {
        const a = rng.range(0, 2 * Math.PI);
        const r = spread * Math.sqrt(rng.next());
        const u = r * Math.cos(a);
        const v = 0.49 * r * Math.sin(a);
        const size = j < 2 ? rng.range(0.13, 0.29) : 0.025 + 0.117 * rng.next() ** 2.1;
        lay(x + c * u + s * v, z - s * u + c * v, size, true);
      }
    }
  }
  // Two short aprons catch pieces off the ledges: the run below the body and the split beside
  // the plume. Seat each chip on the lower half of its little neighbourhood, not on the ridge.
  const [rootX, rootZ] = bushAt(0);
  for (const [cx, cz, rx, rz, count] of [
    [-26.8, 24.5, 2.6, 0.50, 72],
    [rootX - 0.92, rootZ + 1.0, 0.88, 0.59, 46],
    [rootX + 0.31, rootZ + 1.65, 0.90, 0.42, 26],
    [rootX + 1.44, rootZ + 0.36, 0.43, 0.64, 48],
  ] as const) {
    for (let i = 0; i < count; i++) {
      const u = rng.range(-1, 1);
      const v = rng.range(-1, 1) * Math.sqrt(1 - u * u);
      let x = cx + rx * u;
      let z = cz + rz * v + 0.22 * Math.sin(3.8 * u);
      let low = heightAt(x, z);
      for (let j = 0; j < 3; j++) {
        const nextX = x + rng.range(-0.11, 0.11);
        const nextZ = z + rng.range(-0.11, 0.11);
        const y = heightAt(nextX, nextZ);
        if (y >= low) continue;
        x = nextX;
        z = nextZ;
        low = y;
      }
      lay(x, z, i < 7 ? rng.range(0.14, 0.32) : 0.03 + 0.14 * rng.next() ** 1.45, true);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normal), 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
  geometry.setAttribute('occ', new THREE.BufferAttribute(new Float32Array(occ), 1));
  geometry.computeBoundingSphere();
  return { geometry, shades };
}
