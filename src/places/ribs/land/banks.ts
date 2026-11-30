import * as THREE from 'three';
import { noise2, smooth } from './noise';

export interface Bank {
  x: number;
  z: number;
  size: number;
  yaw: number;
  lift: number;
}

function rim(a: number): number {
  return 1 + 0.18 * Math.sin(3 * a + 1) + 0.11 * Math.sin(7 * a + 2.3) + 0.05 * Math.sin(13 * a);
}

export function bankHeight(bank: Bank, x: number, z: number, tide: number): number {
  const c = Math.cos(bank.yaw), s = Math.sin(bank.yaw);
  const dx = x - bank.x, dz = z - bank.z;
  const u = (dx * c - dz * s) / 2.2, v = dx * s + dz * c;
  const r = Math.hypot(u, v) / (bank.size * rim(Math.atan2(v, u)));
  const mantle = smooth(1.06, 0.43, r);
  if (mantle === 0) return tide - 0.068;
  const lanes = noise2(1.64 * x + 0.41 * z + 7.2, 2.73 * z - 1.09 * x);
  const pockets = noise2(4.98 * x - 1.73 * z, 4.37 * z + 1.19 * x + 16.1);
  const crust = smooth(0.39, 0.72, 0.68 * lanes + 0.32 * pockets);
  const silt = 0.089 + bank.lift * 0.34 + (0.047 + bank.lift * 0.52) * crust;
  const runnel = smooth(0.25, 0.63, r) * smooth(0.52, 0.79, 0.63 * pockets + 0.37 * (1 - lanes));
  return tide - 0.068 + mantle * (silt - 0.051 * runnel);
}

export function bankGeometry(banks: readonly Bank[], lens: readonly number[], tide: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  for (const b of banks) {
    const first = positions.length / 3;
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
    const near = smooth(62, 15, Math.hypot(b.x - (lens[0] as number), b.z - (lens[2] as number)));
    const rows = Math.min(26, Math.ceil(8 + 8 * near * b.size));
    const cols = Math.min(54, Math.ceil(15 + 16 * near * b.size));
    // Resolve the dry islands along a staggered grid rather than giving a repeated mound one polygonal rim.
    const width = 2.93 * b.size, depth = 1.34 * b.size;
    const row = cols + 1;
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        const offset = i > 0 && i < cols ? (j % 2) * 0.5 - 0.25 : 0;
        const a = (2 * (i + offset) / cols - 1) * width;
        const d = (2 * j / rows - 1) * depth;
        const x = b.x + a * c + d * s, z = b.z - a * s + d * c;
        positions.push(x, bankHeight(b, x, z, tide), z);
      }
      if (j === 0) continue;
      for (let i = 0; i < cols; i++) {
        const a = first + (j - 1) * row + i, d = a + row;
        if ([a, a + 1, d, d + 1].every((k) => (positions[3 * k + 1] as number) < tide - 0.059)) continue;
        if (j % 2 === 0) indices.push(a, d, d + 1, a, d + 1, a + 1);
        else indices.push(a, d, a + 1, a + 1, d, d + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
