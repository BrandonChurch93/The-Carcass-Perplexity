import { BufferAttribute, type BufferGeometry } from 'three';
import { REST } from './body.data';
import type { V3 } from './skeleton';

const ramp = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const joints = ['n0', 'n1', 'n2', 'n3', 'head', 'tip'] as const;
const axes = joints.slice(0, -1).map((name, i): V3 => {
  const a = REST[name] as V3;
  const b = REST[joints[i + 1] as string] as V3;
  return [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
});

/** Bends between adjacent bones in the drawn pose, not the clock that asks the animal to drink. */
export function neckFlex(bones: Float32Array): [number, number, number, number] {
  const tilt = axes.map(([x, y, z], i): number => {
    const at = (i + 3) * 12;
    const project = (k: number): number => (bones[at + k] as number) * x + (bones[at + k + 1] as number) * y + (bones[at + k + 2] as number) * z;
    return Math.atan2(project(4), Math.hypot(project(0), project(8)));
  });
  const bend = (k: number): number => ramp(0.025, k === 3 ? 0.70 : 0.42, Math.abs((tilt[k] as number) - (tilt[k + 1] as number)));
  return [bend(0), bend(1), bend(2), bend(3)];
}

/** The low camera reveals old grooves baked across the neck. Remove those from the rest mesh before skinning. */
export function shoreNeck(source: BufferGeometry): BufferGeometry {
  const output = source.clone();
  const old = source.getAttribute('position');
  const previousNormals = source.getAttribute('normal');
  const oldShade = source.getAttribute('aShade');
  const bones = source.getAttribute('aBones');
  const weights = source.getAttribute('aWeights');
  const indices = source.getIndex();
  if (!indices) return output;

  const neighbours = Array.from({ length: old.count }, () => new Set<number>());
  for (let i = 0; i < indices.count; i += 3) {
    const a = indices.getX(i);
    const b = indices.getX(i + 1);
    const c = indices.getX(i + 2);
    neighbours[a]?.add(b).add(c);
    neighbours[b]?.add(a).add(c);
    neighbours[c]?.add(a).add(b);
  }
  const coordinates = new Float32Array(old.array);
  const filtered = coordinates.slice();
  const next = filtered.slice();
  const mask = new Float32Array(old.count);
  const active: number[] = [];
  for (let i = 0; i < old.count; i++) {
    const y = old.getY(i);
    const z = old.getZ(i);
    const along = 0.9407 * (y - 2.02) + 0.3393 * (z - 0.95);
    const neck = ramp(0.11, 0.44, along) * (1 - ramp(1.51, 1.79, along)) * ramp(0.58, 0.78, z + 0.35 * (y - 2));
    if (neck <= 0) continue;
    let headed = 0;
    for (let k = 0; k < 4; k++) if (bones.getComponent(i, k) === 7) headed += weights.getComponent(i, k);
    mask[i] = neck * (1 - ramp(0.18, 0.90, headed));
    if ((mask[i] as number) > 0) active.push(i);
  }

  // The backward half of each pass keeps the neck's gross diameter and taper while damping short bumps.
  for (let step = 0; step < 10; step++) {
    const gain = step % 2 === 0 ? 0.52 : -0.51;
    for (const i of active) {
      const near = neighbours[i];
      if (!near || near.size === 0) continue;
      for (let axis = 0; axis < 3; axis++) {
        const at = 3 * i + axis;
        const value = filtered[at] as number;
        let average = 0;
        for (const j of near) average += filtered[3 * j + axis] as number;
        next[at] = value + gain * (average / near.size - value);
      }
    }
    for (const i of active) filtered.set(next.subarray(3 * i, 3 * i + 3), 3 * i);
  }
  for (const i of active) {
    const amount = mask[i] as number;
    for (let k = 3 * i; k < 3 * i + 3; k++) {
      const a = coordinates[k] as number;
      coordinates[k] = a + amount * ((filtered[k] as number) - a);
    }
  }

  output.setAttribute('position', new BufferAttribute(coordinates, 3));
  output.computeVertexNormals();
  const normals = output.getAttribute('normal');
  const shade = output.getAttribute('aShade');
  for (let i = 0; i < old.count; i++) {
    const x = previousNormals.getX(i);
    const y = previousNormals.getY(i);
    const z = previousNormals.getZ(i);
    const amount = mask[i] as number;
    if (amount <= 0) {
      normals.setXYZ(i, x, y, z);
      continue;
    }
    const xx = normals.getX(i);
    const yy = normals.getY(i);
    const zz = normals.getZ(i);
    const sign = x * xx + y * yy + z * zz < 0 ? -1 : 1;
    normals.setXYZ(i, x + amount * (sign * xx - x), y + amount * (sign * yy - y), z + amount * (sign * zz - z));
    const ambient = oldShade.getY(i);
    shade.setY(i, ambient + 0.65 * amount * (1 - ambient));
  }
  return output;
}
