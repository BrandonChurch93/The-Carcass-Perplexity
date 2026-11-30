import * as THREE from 'three';
import type { Rng } from '../../../core/rng';

export interface WrackFoot {
  x: number;
  z: number;
  size: number;
  bearing: number;
}

// Cast weed caught on the lee of an existing rock. Each blade curls, lies down into the film and lifts again at a fold.
// The knots are small; bare sediment and the open reflection lanes never get a scatter of free-standing ribbons.
export function castWrack(roots: readonly WrackFoot[], rng: Rng, high: (x: number, z: number) => number): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const shade: number[] = [];
  const index: number[] = [];
  const ROWS = 9;
  for (const root of roots) {
    const strands = 6 + rng.int(8);
    const reach = Math.min(root.size, 1.5);
    for (let j = 0; j < strands; j++) {
      const dir = root.bearing + rng.range(-0.95, 0.95);
      const dx = Math.cos(dir);
      const dz = Math.sin(dir);
      const off = reach * rng.range(-0.58, 0.58);
      const tip = reach * rng.range(0.37, 1.05);
      const base = reach * rng.range(0.36, 0.77);
      const width = Math.min(0.11, reach * rng.range(0.043, 0.13));
      const bow = reach * rng.range(-0.21, 0.21);
      const curve = rng.range(2.5, 6.9);
      const phase = rng.range(0, Math.PI * 2);
      const lift = Math.min(0.072, reach * rng.range(0.024, 0.096));
      const tone = rng.next();
      const first = pos.length / 3;
      for (let k = 0; k <= ROWS; k++) {
        const t = k / ROWS;
        const away = off + bow * Math.sin(curve * t) * t;
        const x = root.x + dx * (base + tip * t) - dz * away;
        const z = root.z + dz * (base + tip * t) + dx * away;
        const body = Math.sin(Math.PI * t) ** 0.57;
        const bent = lift * (0.28 + 0.72 * Math.sin(Math.PI * t + phase * 0.3) ** 2) * body;
        const y = high(x, z) + 0.003 + bent;
        const span = width * (0.06 + 0.94 * body) * (0.84 + 0.16 * Math.sin(15 * t + phase));
        const edge = span * Math.sin(t * 9 + phase) * 0.38;
        for (let w = -1; w <= 1; w++) {
          pos.push(x - dz * w * span, y + w * edge - Math.abs(w) * span * 0.19, z + dx * w * span);
          uv.push(w, tip * t);
          shade.push(tone);
        }
        if (k === 0) continue;
        for (let w = 0; w < 2; w++) {
          const a = first + (k - 1) * 3 + w;
          index.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aShade', new THREE.Float32BufferAttribute(shade, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
