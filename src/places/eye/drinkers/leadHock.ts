import { BufferAttribute, type BufferGeometry } from 'three';
import { REST } from './body.data';
import type { V3 } from './skeleton';

const ramp = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const bell = (x: number, at: number, width: number): number => Math.exp(-(((x - at) / width) ** 2));

// Height, centre across and along the animal, and the two radii of the local section.
// The point of the hock is broad over several stations, rather than ending at the gaskin mesh seam.
const sections = [
  [0.16, 0.219, -0.950, 0.088, 0.098],
  [0.25, 0.221, -0.979, 0.063, 0.065],
  [0.39, 0.225, -1.010, 0.056, 0.058],
  [0.54, 0.227, -1.040, 0.056, 0.058],
  [0.65, 0.227, -1.065, 0.060, 0.065],
  [0.75, 0.226, -1.083, 0.072, 0.086],
  [0.85, 0.227, -1.086, 0.086, 0.113],
  [0.94, 0.229, -1.052, 0.083, 0.121],
  [1.03, 0.232, -0.958, 0.083, 0.127],
  [1.13, 0.237, -0.858, 0.097, 0.148],
  [1.23, 0.244, -0.786, 0.114, 0.171],
] as const;

type Station = (typeof sections)[number];
type Component = 1 | 2 | 3 | 4;
const slope = (a: Station, b: Station, k: Component): number => (b[k] - a[k]) / (b[0] - a[0]);
const tangent = (a: number, b: number): number => a * b <= 0 ? 0 : 2 * (a * b) / (a + b);

function sectionAt(y: number): [number, number, number, number] {
  const i = sections.findIndex((knot) => y < knot[0]) - 1;
  const a = sections[i] ?? sections[0], b = sections[i + 1] ?? sections[1];
  const prev = sections[i - 1], next = sections[i + 2];
  const span = b[0] - a[0];
  const t = (y - a[0]) / span;
  const t2 = t * t, t3 = t2 * t;
  const fit = (k: Component): number => {
    const d = slope(a, b, k);
    const m = prev ? tangent(slope(prev, a, k), d) : d;
    const n = next ? tangent(d, slope(b, next, k)) : d;
    return (2 * t3 - 3 * t2 + 1) * a[k] + (t3 - 2 * t2 + t) * span * m
      + (-2 * t3 + 3 * t2) * b[k] + (t3 - t2) * span * n;
  };
  return [fit(1), fit(2), fit(3), fit(4)];
}

/** Rest-space fitted offsets. Stock position, normals, skin weights and shade stay intact for the reflected pass. */
export function leadHock(source: BufferGeometry): BufferGeometry {
  const fitted = source.clone();
  const p = source.getAttribute('position');
  const n = source.getAttribute('normal');
  const position = new Float32Array(p.array);
  const shift = new Float32Array(p.count * 3);
  const turn = new Float32Array(shift.length);
  const blend = new Float32Array(p.count);
  const active: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const band = ramp(0.10, 0.151, Math.abs(x)) * (1 - ramp(-0.76, -0.64, z))
      * ramp(0.17, 0.31, y) * (1 - ramp(1.045, 1.22, y));
    if (band <= 0) continue;
    const [cx, cz, rx, rz] = sectionAt(y);
    const dx = (Math.abs(x) - cx) / rx, dz = (z - cz) / rz;
    const radius = Math.max(0.1, Math.hypot(dx, dz));
    const ux = dx / radius, uz = dz / radius;
    const heel = 0.44 + 0.40 * bell(y, 0.93, 0.17);
    // The long cord is part of the contour. Keep residuals from the stock shape so the two forms do not become machined ovals.
    const along = ramp(0.21, 0.36, y) * (1 - ramp(0.87, 1.08, y));
    const cord = along * (0.007 * bell(uz, -0.56 + 0.16 * (y - 0.6), 0.23) * ramp(0.2, 0.78, ux)
      + 0.004 * bell(ux, -0.29, 0.35) * ramp(0.49, 0.99, -uz));
    const k = 3 * i;
    shift[k] = band * Math.sign(x) * ux * (rx * heel * (1 - radius) + cord);
    shift[k + 2] = band * uz * (rz * heel * (1 - radius) + cord);
    position[k] = x + (shift[k] as number);
    position[k + 2] = z + (shift[k + 2] as number);
    blend[i] = band * (0.58 + 0.30 * bell(y, 0.94, 0.22));
    active.push(i);
  }
  fitted.setAttribute('position', new BufferAttribute(position, 3));
  fitted.computeVertexNormals();
  const newNormal = fitted.getAttribute('normal');
  for (const i of active) {
    const x = n.getX(i), y = n.getY(i), z = n.getZ(i);
    const u = newNormal.getX(i), v = newNormal.getY(i), w = newNormal.getZ(i);
    const sign = x * u + y * v + z * w < 0 ? -1 : 1;
    const k = 3 * i;
    const amount = blend[i] as number;
    turn[k] = amount * (sign * u - x);
    turn[k + 1] = amount * (sign * v - y);
    turn[k + 2] = amount * (sign * w - z);
  }
  for (const name of Object.keys(source.attributes)) fitted.setAttribute(name, source.getAttribute(name));
  fitted.setIndex(source.getIndex());
  fitted.setAttribute('aHockShift', new BufferAttribute(shift, 3));
  fitted.setAttribute('aHockTurn', new BufferAttribute(turn, 3));
  return fitted;
}

const axis = (from: string, to: string): V3 => {
  const a = REST[from] as V3, b = REST[to] as V3;
  return [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
};
const gaskin = axis('stifle', 'hock');
const cannon = axis('hock', 'hfet');

/** Compression at the hock comes from the solved bone axes on that side. */
export function hindFlex(bones: Float32Array, side: 0 | 1): number {
  const turn = (bone: number, [x, y, z]: V3): V3 => {
    const base = (bone + 4 * side) * 12;
    const r = (i: number): number => (bones[base + i] as number) * x * (1 - 2 * side)
      + (bones[base + i + 1] as number) * y + (bones[base + i + 2] as number) * z;
    return [r(0), r(4), r(8)];
  };
  const a = turn(11, gaskin), b = turn(12, cannon);
  const cos = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b));
  return ramp(0.13, 1.03, Math.acos(Math.max(-1, Math.min(1, cos))));
}
