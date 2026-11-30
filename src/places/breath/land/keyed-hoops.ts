import * as THREE from 'three';
import { RAD, lerp, sat, smooth } from '../land';
import { ARCHES, brim, shaftRadius } from './arches';
import { noise3 } from './ribs';

type Cut = readonly [from: number, to: number, expose: number, height: number, shift: number, cap: number];
const CUTS: readonly (readonly Cut[])[] = [
  [[152, 223.7, 0.92, 1.10, 0.38, 0.3], [224.9, 315.2, 1.1, 1.03, 0.2, -0.2], [317.4, 347.8, 1.13, 0.89, -0.43, 0.8], [349.1, 362.1, 0.84, 0.92, -0.35, -0.6], [365.8, 398.5, 1.06, 1.09, 0.14, 0.4], [399.7, 429, 0.88, 1.21, -0.46, -0.3], [432.4, 454.7, 0.76, 1.28, 0.18, 0.8]],
  [[151, 246.4, 0.77, 0.86, 0.10, 0.9], [247.9, 306.8, 0.97, 0.92, -0.37, 0.4], [307.4, 355.2, 0.85, 0.77, 0.07, -0.4], [356.6, 385.5, 1.19, 1.05, 0.35, 0.7], [386.5, 429, 1.06, 1.09, -0.33, 0.2], [431.9, 453.6, 0.74, 1.02, -0.47, 0.7]],
  [[155, 226.5, 0.88, 1.12, 0.2, 0.2], [230.3, 299.5, 1.05, 1.12, 0.45, -0.7], [300.3, 343.6, 0.82, 1.03, -0.36, 0.7], [345.6, 371.5, 1.16, 1.12, 0.29, -0.3], [372.4, 427, 0.74, 0.88, -0.36, -0.7], [430.7, 448.2, 0.64, 0.83, 0.25, 0.6]],
  [[153, 261.8, 0.91, 1.03, 0.49, -0.6], [263, 317, 0.91, 0.98, 0.28, 0.6], [318.9, 391, 0.89, 0.96, -0.46, -0.6], [391.8, 431, 0.74, 1.1, 0.16, 0.4]],
  [[156, 268, 0.84, 1.04, 0.16, -0.1], [269.6, 364.8, 0.86, 0.92, -0.31, 0.8], [370, 429, 0.91, 1.16, 0.64, -0.7]],
  [[155, 251.4, 0.62, 0.96, 0.2, -0.6], [253, 311, 0.92, 1.06, 0.44, 0.4], [313, 426, 0.76, 1.13, -0.22, 0.6]],
];

// Profile breaks give the exposed face a shoulder and a retreating underside. The back half is buried.
const PROFILES = [
  [[-1.00, 0.12], [-0.92, 0.51], [-0.60, 0.88], [-0.07, 1.0], [0.53, 0.82], [1.0, 0.50], [1.02, -0.16], [0.65, -0.70], [0.19, -0.91], [-0.34, -1.0], [-0.69, -0.82], [-0.91, -0.43]],
  [[-1.00, 0.01], [-0.89, 0.52], [-0.63, 0.84], [-0.12, 1.0], [0.55, 0.96], [0.98, 0.51], [1.02, -0.18], [0.85, -0.52], [0.33, -0.91], [-0.17, -1.0], [-0.48, -0.72], [-0.80, -0.38]],
  [[-0.98, 0.07], [-0.94, 0.42], [-0.74, 0.73], [-0.20, 0.98], [0.47, 0.95], [1.0, 0.56], [1.09, -0.11], [0.71, -0.53], [0.24, -0.86], [-0.20, -1.0], [-0.57, -0.8], [-0.92, -0.48]],
] as const;

interface Seat { degree: number; centre: number; radius: number; out: number; half: number; laid: number; seed: number; socket: number; cleft: number }
const high = [1.24, 1.17, 1.29, 1.19, 1.26, 1.33] as const;
const wide = [2.06, 1.86, 1.89, 1.57, 1.38, 1.25] as const;

function seatAt(tier: number, cut: Cut, degree: number): Seat {
  const arc = ARCHES[tier]!;
  const cuts = CUTS[tier]!;
  const d = Math.min(cut[1], Math.max(cut[0], degree));
  const seed = arc.seed * 11.83 + 2.39 * cuts.indexOf(cut);
  const phase = sat((d - arc.from) / (arc.to - arc.from));
  const s = d * RAD * 32;
  const drift = noise3(s * 0.126, arc.seed * 0.6, 9.3);
  const tilt = cut[4] * (0.54 + 0.46 * smooth((d - cut[0]) / (cut[1] - cut[0])));
  const centre = arc.y + (tier === 0 ? 0.32 : 0.21) + 0.50 * 0.61 ** tier * (brim(d) - 0.5)
    + arc.drop * (phase - 0.5) - 0.72 * arc.sag * Math.sin(Math.PI * phase)
    + 0.75 * arc.wave[0] * Math.sin(arc.wave[1] * d * RAD + arc.wave[2]) + 0.37 * drift + tilt;
  const laid = smooth(Math.min(d - cuts[0]![0], cuts[cuts.length - 1]![1] - d) / (tier === 0 ? 22 : 17));
  // Different portions are still keyed into hanging blocks of wall, rather than projecting the same amount all the way round.
  const key = smooth((noise3(s * 0.108 + 5, arc.seed * 1.7, 14.3) + 0.16) / 0.9);
  const hollow = smooth((noise3(s * 0.24, arc.seed, 19.4) - 0.36) / 0.41);
  // The two beds meeting the rising northeast buttress have roots that pass behind its face. A different bed catches each one,
  // so neither finishes in a blunt cap perched in front of the wall. Between the roots the broken mineral still stands proud.
  const keyed = (tier === 1 && cut[1] === 429) || (tier === 2 && cut[1] === 427);
  const terminal = keyed ? smooth(1 - (cut[1] - d) / (tier === 1 ? 6.1 : 5.0)) : 0;
  const pocket = keyed ? smooth(1 - Math.abs(d - (tier === 1 ? 415.8 : 419.6)) / (tier === 1 ? 2.1 : 1.8)) : 0;
  const socket = terminal + 0.57 * pocket;
  // Exposed lips at these north clefts were dry, squared-off ends over dark slots.
  // Leave each break open but take the projecting tips back into its existing wall.
  const end = tier === 0 && cut[1] === 398.5 ? 3.1 : tier === 1 && cut[1] === 385.5 ? 3.6 : 0;
  const start = tier === 0 && cut[0] === 365.8 ? 3.6 : tier === 0 && cut[0] === 399.7 ? 3.8
    : tier === 1 && cut[0] === 386.5 ? 4.65 : 0;
  // At least one complete collar of triangles is behind the wall, not a shallower exposed end cap.
  const bury = (distance: number, length: number): number => length > 0 ? 1 - smooth((distance - 0.75) / (length - 0.75)) : 0;
  const cleft = Math.max(bury(cut[1] - d, end), bury(d - cut[0], start));
  const out = wide[tier]! * cut[2] * (0.84 + 0.26 * drift - 0.27 * key - 0.14 * hollow) * laid * (1 - 0.43 * socket);
  const half = high[tier]! * cut[3] * (0.87 + 0.2 * noise3(s * 0.18, seed, 4.6) + 0.12 * key);
  const radius = shaftRadius(d * RAD, centre) + 0.40 + 1.12 * (1 - laid) + 0.32 * key + 0.54 * socket;
  return { degree: d, centre, radius, out, half, laid, seed, socket, cleft };
}

const wrapped = (d: number): number => d < 150 ? d + 360 : d;
const wallSeats = new Map<number, Seat[]>();

/** Mineral immediately behind the exposed segments, and their local ceiling shadow. */
export function keyedAt(degree: number, y: number): { bond: number; shade: number } {
  let seats = wallSeats.get(degree);
  if (!seats) {
    const d = wrapped(degree);
    seats = [];
    for (let tier = 0; tier < CUTS.length; tier++) {
      const cut = CUTS[tier]!.find(([a, b]) => a - 0.48 < d && d < b + 0.48);
      if (!cut) continue;
      seats.push(seatAt(tier, cut, d));
    }
    wallSeats.set(degree, seats);
  }
  let bond = 0;
  let shade = 0;
  for (const s of seats) {
    const fade = 1 - smooth(Math.abs(wrapped(degree) - s.degree) / 0.48);
    const down = (s.centre - y) / s.half;
    const collar = 1 - smooth((Math.abs(down + 0.08) - 0.47) / 1.22);
    const under = smooth((down - 0.38) / 0.45) * (1 - smooth((down - 0.9) / 2.5));
    bond = Math.max(bond, fade * collar * (0.31 + 0.69 * smooth(s.out / 2.0)) * (0.43 + 0.57 * s.laid));
    shade = Math.max(shade, fade * under * s.laid * smooth(s.out * (1 - s.cleft) / 1.8));
  }
  return { bond, shade };
}

export function keyedSeat(degree: number, tier: number): [number, number, number] | null {
  const d = wrapped(degree);
  const cut = CUTS[tier]?.find(([a, b]) => a + 0.38 < d && d < b - 0.38);
  if (!cut) return null;
  const q = seatAt(tier, cut, d);
  if (q.out < 0.5) return null;
  const r = q.radius - 0.53 * q.out;
  return [Math.sin(d * RAD) * r, q.centre + 0.93 * q.half, -Math.cos(d * RAD) * r];
}

/** Wedge a loose flake on the actual mineral crown, not its idealized placement height. */
export function fitHoopFragment(flake: THREE.BufferGeometry, hoop: THREE.Mesh): boolean {
  const p = flake.getAttribute('position');
  const v = new THREE.Vector3();
  flake.computeBoundingBox();
  const bounds = flake.boundingBox!;
  const underside = lerp(bounds.min.y, bounds.max.y, 0.56);
  const ray = new THREE.Raycaster(undefined, new THREE.Vector3(0, -1, 0), 0, 11);
  let clearance = Infinity;
  for (let i = 0; i < p.count; i += 7) {
    v.fromBufferAttribute(p, i);
    if (Math.hypot(v.x, v.z) >= shaftRadius(Math.atan2(v.x, -v.z), v.y) + 0.02) return true;
    if (v.y > underside) continue;
    ray.ray.origin.copy(v).y += 4;
    const below = ray.intersectObject(hoop)[0];
    if (!below) continue;
    clearance = Math.min(clearance, v.y - below.point.y);
    if (clearance < -0.035) return true;
  }
  if (!Number.isFinite(clearance)) return false;
  flake.translate(0, -clearance - 0.055, 0);
  return true;
}

/** Indexed mineral with bevels on the weathered skin and independently shaded fracture ends. */
export function buildKeyedHoop(tier: number, wallRadius?: (bearing: number, y: number) => number): THREE.BufferGeometry {
  const position: number[] = [];
  const uv: number[] = [];
  const occ: number[] = [];
  const indices: number[] = [];
  const seams: [number, number][] = [];
  const n = PROFILES[0].length;
  for (const [id, cut] of CUTS[tier]!.entries()) {
    const from = cut[0];
    const to = cut[1];
    const rows = Math.max(7, Math.ceil((to - from) * RAD * 32 / (tier <= 1 ? 0.22 : tier <= 3 ? 0.35 : 0.5)));
    const start = occ.length;
    for (let i = 0; i <= rows; i++) {
      const t = i / rows;
      const q = seatAt(tier, cut, lerp(from, to, t));
      const s = q.degree * RAD * 32;
      const sign = t < 0.5 ? 1 : -1;
      const nearEnd = 1 - smooth(Math.min(t, 1 - t) * (to - from) / 1.05);
      const spanShape = noise3(s * 0.257, q.seed, 10.6);
      const plate = PROFILES[(tier + id) % PROFILES.length]!;
      // Short flakes climb onto the wall at the crown. No corresponding rise along the lower edge.
      const rise = tier === 0 ? 0.82 * smooth(1 - Math.abs(q.degree - 393.8) / 5.8)
        + 0.65 * smooth(1 - Math.abs(q.degree - 409.5) / 5.1)
        : 0.24 * smooth((spanShape - 0.14) / 0.51);
      for (let j = 0; j <= n; j++) {
        const [w, h] = plate[j % n]!;
        const silt = noise3(s * 0.84 + q.seed, w * 2.9, h * 2.8);
        const splinter = noise3(s * 1.83 + q.seed, w * 2.3, h * 3.1);
        const narrow = 1 - 0.12 * nearEnd;
        const rr = q.radius + (w < 0 ? q.out : 2.19) * w * narrow + 0.13 * silt + 0.055 * splinter;
        const climb = rise * Math.max(0, h) * (0.44 + 0.56 * smooth((w + 0.82) / 1.5));
        // One crown runs up into a higher seam while its underside thins; the lower join dips along its own shear plane.
        const step = q.socket * ((tier === 1 ? 0.24 : -0.21) + 0.23 * Math.max(0, -h) + 0.16 * splinter);
        const y = q.centre + (h + 0.07 * spanShape * w) * q.half * narrow + climb + 0.13 * silt + 0.08 * splinter + step;
        const shear = nearEnd * (sign * 0.13 + cut[5] * (0.37 * h + 0.29 * w) + 0.17 * silt) + q.socket * (0.18 * h + 0.14 * splinter);
        const bearing = q.degree * RAD + shear / Math.max(8, rr);
        // Leave the rock already inside the wall where it is; remove only the raised part of this lip.
        const r = q.cleft && wallRadius ? lerp(rr, Math.max(rr, wallRadius(bearing, y) + 0.28), q.cleft) : rr;
        position.push(Math.sin(bearing) * r, y, -Math.cos(bearing) * r);
        // The second coordinate measures burial, not height: mineral on a wet root differs from the exposed fresh face.
        uv.push(s, 0.5 + 0.46 * w);
        const light = 0.68 + 0.24 * h - 0.20 * smooth((w + 0.06) / 0.66) + 0.13 * silt;
        occ.push(Math.max(0.18, light));
      }
      const a = start + i * (n + 1);
      seams.push([a, a + n]);
      if (i < rows) {
        for (let j = 0; j < n; j++) {
          const k = a + j;
          const l = k + n + 1;
          indices.push(k, l, k + 1, k + 1, l, l + 1);
        }
      }
    }
    for (const end of [0, 1]) {
      const fromRing = start + end * rows * (n + 1);
      const cap = occ.length;
      const centre = new THREE.Vector3();
      for (let j = 0; j < n; j++) {
        const k = fromRing + j;
        const p = new THREE.Vector3().fromArray(position, 3 * k);
        centre.addScaledVector(p, 1 / n);
        position.push(p.x, p.y, p.z);
        uv.push(uv[2 * k]!, uv[2 * k + 1]!);
        occ.push(0.79 * occ[k]!);
      }
      position.push(centre.x, centre.y, centre.z);
      uv.push(uv[2 * fromRing]!, 0.49);
      occ.push(0.51);
      for (let j = 0; j < n; j++) {
        const next = (j + 1) % n;
        if (end) indices.push(cap + n, cap + next, cap + j);
        else indices.push(cap + n, cap + j, cap + next);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('occ', new THREE.Float32BufferAttribute(occ, 1));
  g.setIndex(indices);
  g.computeVertexNormals();
  const norms = g.getAttribute('normal');
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  for (const [i, j] of seams) {
    a.fromBufferAttribute(norms, i).add(b.fromBufferAttribute(norms, j)).normalize();
    norms.setXYZ(i, a.x, a.y, a.z);
    norms.setXYZ(j, a.x, a.y, a.z);
  }
  g.computeBoundingSphere();
  return g;
}
