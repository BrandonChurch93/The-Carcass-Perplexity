import type { BufferGeometry } from 'three';
import { axisOf, landHeight, onAxis } from '../land/height';
import { PATCH } from '../land/meshes';
import { solve, type Build, type Pose, type Solved, type V3 } from './skeleton';

type Four = [number, number, number, number];
type SolePoint = { rest: V3; bones: Four; weights: Four };
type Surface = (x: number, z: number) => number | undefined;
type Footprint = { x: number; z: number; radius: number; strength: number; yaw: number; gap: number };

const clamp = (lo: number, hi: number, x: number): number => Math.min(hi, Math.max(lo, x));
const ramp = (lo: number, hi: number, x: number): number => {
  const t = clamp(0, 1, (x - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
};

/** The nearest movers and the stationary scout, in the broad gravel between the channel and the right shoulder. */
export const wideFitted = [6, 8, 14] as const;

/** The two actual land triangles under the dry-shore feet, not the continuous height function between mesh vertices. */
export function soleFloor(): Surface {
  const { along0, across0, cell } = PATCH;
  // Away from the patch's folded rim, the deep shelf and the higher outcrop; the herd stands inside this rectangle.
  const a0 = 12, a1 = 52, b0 = 169, b1 = 242;
  const width = a1 - a0 + 1;
  const grid = new Float32Array(width * (b1 - b0 + 1));
  for (let j = b0; j <= b1; j++) {
    for (let i = a0; i <= a1; i++) {
      const [x, z] = onAxis(along0 + i * cell, across0 + j * cell);
      grid[(j - b0) * width + i - a0] = Math.max(-0.6, landHeight(x, z));
    }
  }
  return (x, z) => {
    const [along, across] = axisOf(x, z);
    const u = (along - along0) / cell;
    const v = (across - across0) / cell;
    const i = Math.floor(u), j = Math.floor(v);
    if (i < a0 || i >= a1 || j < b0 || j >= b1) return;
    const dx = u - i, dz = v - j;
    const k = (j - b0) * width + i - a0;
    const b = grid[k + 1] as number, c = grid[k + width] as number;
    if (dx + dz <= 1) return (1 - dx - dz) * (grid[k] as number) + dx * b + dz * c;
    return (dx + dz - 1) * (grid[k + width + 1] as number) + (1 - dz) * b + (1 - dx) * c;
  };
}

/** The actual drawn undercut of each cloven hoof, retaining all four skin weights. */
export function solePoints(body: BufferGeometry): SolePoint[][] {
  const p = body.getAttribute('position');
  const skin = body.getAttribute('aBones');
  const weights = body.getAttribute('aWeights');
  const points: SolePoint[][] = [[], [], [], []];
  const four = (take: (column: number) => number): Four => [take(0), take(1), take(2), take(3)];
  for (let i = 0; i < p.count; i++) {
    const k = (skin.getX(i) - 13) / 4;
    if (!Number.isInteger(k) || k < 0 || k > 3 || p.getY(i) > 0.096) continue;
    points[k]?.push({ rest: [p.getX(i), p.getY(i), p.getZ(i)], bones: four((j) => skin.getComponent(i, j) * 12), weights: four((j) => weights.getComponent(i, j)) });
  }
  return points;
}

function draw(point: SolePoint, rig: Float32Array, row: number): number {
  const [x, y, z] = point.rest;
  let sum = 0;
  for (let k = 0; k < 4; k++) {
    const a = (point.bones[k] as number) + row;
    sum += (point.weights[k] as number) * ((rig[a] as number) * x + (rig[a + 1] as number) * y + (rig[a + 2] as number) * z + (rig[a + 3] as number));
  }
  return sum;
}

export function soleGap(samples: SolePoint[], rig: Float32Array, floor: Surface): number | undefined {
  let min = Infinity;
  for (const p of samples) {
    const y = floor(draw(p, rig, 0), draw(p, rig, 8));
    if (y !== undefined) min = Math.min(min, draw(p, rig, 4) - y);
  }
  return Number.isFinite(min) ? min : undefined;
}

/** The underfoot shadow in the rig's existing ground projection, located by the drawn sole rather than the IK pivot. */
export function soleFootprints(pose: Pose, rig: Float32Array, points: SolePoint[][], floor: Surface, size: number): (Footprint | undefined)[] {
  return points.map((set, k) => {
    const h = pose.hooves[k];
    if (!h || h.fold >= 0.19) return;
    let gap = Infinity;
    const soles: [number, number, number][] = [];
    for (const p of set) {
      const x = draw(p, rig, 0), z = draw(p, rig, 8);
      const y = floor(x, z);
      if (y === undefined || y <= 0.018) continue;
      const g = draw(p, rig, 4) - y;
      gap = Math.min(gap, g);
      soles.push([x, z, g]);
    }
    if (gap > 0.066) return;
    let x = 0, z = 0, norm = 0;
    for (const [wx, wz, g] of soles) {
      const w = 1 - ramp(0.009, 0.040, g - gap);
      x += w * wx;
      z += w * wz;
      norm += w;
    }
    if (norm <= 0) return;
    x /= norm;
    z /= norm;
    const support = floor(x, z);
    if (support === undefined) return;
    const strength = 0.98 * (1 - ramp(0.010, 0.066, gap)) * (1 - ramp(0.025, 0.19, h.fold)) * ramp(0.018, 0.095, support);
    if (strength <= 0) return;
    return { x, z, radius: 0.24 * size + 0.055, strength, yaw: Math.PI / 2 - pose.bearing, gap };
  });
}

/** Fit only a dry bearing sole. Swing, horizontal footfall, root pose and the original world step schedule do not change. */
export function seatSoles(build: Build, pose: Pose, into: Float32Array, points: SolePoint[][], floor: Surface): Solved {
  const c = Math.cos(pose.bearing), s = Math.sin(pose.bearing);
  const reach = 0.096 * build.size;
  const seated = [0, 0, 0, 0];
  for (const [k, h] of pose.hooves.entries()) {
    if (h.fold >= 0.28) continue;
    const [u, , v] = h.at;
    const x = pose.x - c * u + s * v, z = pose.z - s * u - c * v;
    const support = floor(x, z);
    if (support === undefined || support <= 0.018) continue;
    const f = floor(x + s * reach, z - c * reach), b = floor(x - s * reach, z + c * reach);
    const l = floor(x - c * reach, z - s * reach), r = floor(x + c * reach, z + s * reach);
    if (f === undefined || b === undefined || l === undefined || r === undefined) continue;
    const contact = (1 - ramp(0.014, 0.28, h.fold)) * ramp(0.018, 0.09, support);
    seated[k] = contact;
    const pitch = clamp(-0.23, 0.23, Math.atan2(b - f, 2 * reach));
    const roll = clamp(-0.16, 0.16, Math.atan2(l - r, 2 * reach));
    // Added only by the wide-shot fitter. The toes still hinge in their original direction on release.
    h.seat = [pitch * contact, roll * contact];
  }
  let rig = solve(build, pose, into);
  if (!seated.some((m) => m > 0)) return rig;
  for (let pass = 0; pass < 2; pass++) {
    let changed = false;
    for (const [k, h] of pose.hooves.entries()) {
      const g = seated[k] as number;
      if (g <= 0) continue;
      const gap = soleGap(points[k] as SolePoint[], rig.matrices, floor);
      if (gap === undefined) continue;
      const correction = clamp(-0.10, 0.10, -0.004 - gap) * (pass === 0 ? g : g ** 6);
      if (Math.abs(correction) < 0.0001) continue;
      h.at[1] += correction;
      changed = true;
    }
    if (!changed) break;
    rig = solve(build, pose, into);
  }
  return rig;
}
