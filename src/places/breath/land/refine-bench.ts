import * as THREE from 'three';
import { FINE, eastShoulder, lerp, westTreads } from '../land';
import { benchClearance, benchCoverage, benchOut } from './bench';
import { trimWestLip } from './rim-fragments';

const SUB = 3;

export function refineBench(g: THREE.BufferGeometry, cells: number, deep: Uint8Array, heightAt: (x: number, z: number) => number): (x: number, z: number) => number {
  const base = g.getAttribute('position') as THREE.BufferAttribute;
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  const pos = Array.from(base.array);
  const coords = Array.from(uv.array);
  const fine = new Uint8Array(cells * cells);
  const W = cells + 1;
  const fineW = cells * SUB + 1;
  const cellSize = FINE.size / cells;
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const x = FINE.minX + (i + 0.5) * cellSize;
      const z = FINE.minZ + (j + 0.5) * cellSize;
      if (westTreads.needsMesh(x, z) || eastShoulder.needsMesh(x, z) || (benchCoverage(x, z) > 0.05 && benchOut(x, z) > 0.50 && benchClearance(x, z) > 0.07)) fine[j * cells + i] = 1;
    }
  }
  const refined = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < cells && j < cells && fine[j * cells + i] === 1;
  const allIndices: number[] = [];
  const subIndices = new Map<number, number>();
  const addVertex = (x: number, y: number, z: number, u: number, v: number): number => {
    const index = pos.length / 3;
    pos.push(x, y, z);
    coords.push(u, v);
    return index;
  };
  const subKey = (i: number, j: number): number => j * fineW + i;
  const lookup = (i: number, j: number): number => {
    if (i % SUB === 0 && j % SUB === 0) return (j / SUB) * W + i / SUB;
    const found = subIndices.get(subKey(i, j));
    if (found !== undefined) return found;
    const ix = Math.floor(i / SUB);
    const iz = Math.floor(j / SUB);
    const u = i / SUB - ix;
    const v = j / SUB - iz;
    const a = iz * W + ix;
    const x = lerp(base.getX(a), base.getX(u > 0 ? a + 1 : a), u);
    const z = lerp(base.getZ(a), base.getZ(v > 0 ? a + W : a), v);
    let y: number;
    if (u === 0 && (!refined(ix - 1, iz) || !refined(ix, iz))) {
      y = lerp(base.getY(a), base.getY(a + W), v);
    } else if (v === 0 && (!refined(ix, iz - 1) || !refined(ix, iz))) {
      y = lerp(base.getY(a), base.getY(a + 1), u);
    } else {
      y = heightAt(x, z);
    }
    const index = addVertex(x, y, z, i / (fineW - 1), 1 - j / (fineW - 1));
    subIndices.set(subKey(i, j), index);
    return index;
  };
  const edge = (i: number, j: number, di: number, dj: number): number[] =>
    Array.from({ length: SUB - 1 }, (_, k) => lookup(i + (k + 1) * di, j + (k + 1) * dj));
  // At a fine/coarse boundary split the adjoining coarse edge without changing its original plane.
  const fan = (a: number, b: number, c: number, ring: number[]): void => {
    if (deep[a] || deep[b] || deep[c]) return;
    if (ring.length === 3) { allIndices.push(a, b, c); return; }
    const mid = addVertex(
      (base.getX(a) + base.getX(b) + base.getX(c)) / 3,
      (base.getY(a) + base.getY(b) + base.getY(c)) / 3,
      (base.getZ(a) + base.getZ(b) + base.getZ(c)) / 3,
      (uv.getX(a) + uv.getX(b) + uv.getX(c)) / 3,
      (uv.getY(a) + uv.getY(b) + uv.getY(c)) / 3,
    );
    for (let i = 0; i < ring.length; i++) allIndices.push(mid, ring[i] as number, ring[(i + 1) % ring.length] as number);
  };
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const a = j * W + i;
      const b = a + W;
      const c = b + 1;
      const d = a + 1;
      const x = i * SUB;
      const z = j * SUB;
      if (refined(i, j) && !(deep[a] || deep[b] || deep[c] || deep[d])) {
        for (let sz = 0; sz < SUB; sz++) {
          for (let sx = 0; sx < SUB; sx++) {
            const q = lookup(x + sx, z + sz);
            const r = lookup(x + sx, z + sz + 1);
            const s = lookup(x + sx + 1, z + sz + 1);
            const t = lookup(x + sx + 1, z + sz);
            allIndices.push(q, r, t, r, s, t);
          }
        }
      } else {
        const left = refined(i - 1, j);
        const top = refined(i, j - 1);
        const bottom = refined(i, j + 1);
        const right = refined(i + 1, j);
        if (!left && !top && !bottom && !right) {
          if (!(deep[a] || deep[b] || deep[d])) allIndices.push(a, b, d);
          if (!(deep[b] || deep[c] || deep[d])) allIndices.push(b, c, d);
          continue;
        }
        fan(a, b, d, [a, ...(left ? edge(x, z, 0, 1) : []), b, d, ...(top ? edge(x + SUB, z, -1, 0) : [])]);
        fan(b, c, d, [b, ...(bottom ? edge(x, z + SUB, 1, 0) : []), c, ...(right ? edge(x + SUB, z + SUB, 0, -1) : []), d]);
      }
    }
  }
  const trimmed = trimWestLip(pos, coords, allIndices);
  g.deleteAttribute('normal');
  const drawn = new THREE.Float32BufferAttribute(pos, 3);
  g.setAttribute('position', drawn);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(coords, 2));
  g.setIndex(trimmed);
  return (x, z) => {
    const gx = (x - FINE.minX) / cellSize;
    const gz = (z - FINE.minZ) / cellSize;
    const i = Math.floor(gx);
    const j = Math.floor(gz);
    if (i < 0 || j < 0 || i >= cells || j >= cells) return heightAt(x, z);
    let u = gx - i;
    let v = gz - j;
    let a = j * W + i;
    let b = a + W;
    let c = b + 1;
    let d = a + 1;
    if (refined(i, j) && !(deep[a] || deep[b] || deep[c] || deep[d])) {
      const sx = Math.floor(u * SUB);
      const sz = Math.floor(v * SUB);
      u = u * SUB - sx;
      v = v * SUB - sz;
      a = lookup(i * SUB + sx, j * SUB + sz);
      b = lookup(i * SUB + sx, j * SUB + sz + 1);
      c = lookup(i * SUB + sx + 1, j * SUB + sz + 1);
      d = lookup(i * SUB + sx + 1, j * SUB + sz);
    }
    const [ha, hb, hc, hd] = [drawn.getY(a), drawn.getY(b), drawn.getY(c), drawn.getY(d)];
    return u + v <= 1 ? ha + u * (hd - ha) + v * (hb - ha) : hc + (1 - u) * (hb - hc) + (1 - v) * (hd - hc);
  };
}
