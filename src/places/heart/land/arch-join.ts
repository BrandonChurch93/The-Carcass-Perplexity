import * as THREE from 'three';
import { MOUTH } from '../layout';
import { inArch } from './height';

// Leave a little room for the vessel's crown. Only the upper east join needs a
// closer cut; the other edges keep the vessel's existing overlap.
const ARCH = 1.03;
export const inWallArch = (x: number, y: number, z: number): boolean => inArch(x, y, z, ARCH);

export function atEastCrown(p: THREE.BufferAttribute, a: number, b: number, c: number): boolean {
  const x = Math.min(p.getX(a), p.getX(b), p.getX(c));
  const y = Math.min(p.getY(a), p.getY(b), p.getY(c));
  return x > MOUTH.x + MOUTH.width * 0.13 && y > MOUTH.floor + (MOUTH.height - 10) * 0.42;
}

type Vertex = [number, number, number, number, number, number, number, number];
const TANGENTS = Array.from({ length: 41 }, (_, i) => {
  const phi = i * Math.PI / 80;
  return [Math.cos(phi) ** 1.2, Math.sin(phi) ** 1.2] as const;
});

/** Recover the wall portions outside the arch without changing the original wall or the vessel. */
export function clipEastCrown(source: THREE.BufferGeometry, removed: readonly number[]): THREE.BufferGeometry {
  const p = source.getAttribute('position');
  const n = source.getAttribute('aSlope');
  const land = source.getAttribute('aLand');
  const position: number[] = [], slope: number[] = [], values: number[] = [], index: number[] = [];
  const read = (i: number): Vertex => [p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), land.getX(i), land.getY(i)];
  const write = (polygon: readonly Vertex[]): void => {
    if (polygon.length < 3) return;
    const at = position.length / 3;
    for (const [x, y, z, nx, ny, nz, sky, flow] of polygon) {
      position.push(x, y, z);
      slope.push(nx, ny, nz);
      values.push(sky, flow);
    }
    for (let j = 1; j + 1 < polygon.length; j++) index.push(at, at + j, at + j + 1);
  };
  // Work inward through the tangent planes of the superellipse, keeping each piece outside one plane.
  // The cut stays conservatively outside the opening rather than joining two points with a chord through it.
  for (let i = 0; i < removed.length; i += 3) {
    let inner = [read(removed[i]!), read(removed[i + 1]!), read(removed[i + 2]!)];
    for (const [tx, ty] of TANGENTS) {
      if (inner.length < 3) break;
      const distance = inner.map(([x, y]) => tx * (x - MOUTH.x) / (MOUTH.width / 2) + ty * (y - MOUTH.floor - 0.7) / (MOUTH.height - 10) - ARCH);
      if (distance.every((d) => d <= 0)) continue;
      if (distance.every((d) => d >= 0)) { write(inner); break; }
      const outside: Vertex[] = [], remainder: Vertex[] = [];
      for (let j = 0; j < inner.length; j++) {
        const k = (j + 1) % inner.length;
        const a = inner[j]!, b = inner[k]!, da = distance[j]!, db = distance[k]!;
        if (da >= 0) outside.push(a);
        if (da <= 0) remainder.push(a);
        if (da * db < 0) {
          const t = da / (da - db);
          const at = a.map((v, component) => v + (b[component]! - v) * t) as Vertex;
          outside.push(at);
          remainder.push(at);
        }
      }
      write(outside);
      inner = remainder;
    }
  }
  const clip = new THREE.BufferGeometry();
  clip.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  clip.setAttribute('aSlope', new THREE.Float32BufferAttribute(slope, 3));
  clip.setAttribute('aLand', new THREE.Float32BufferAttribute(values, 2));
  clip.setIndex(index);
  return clip;
}
