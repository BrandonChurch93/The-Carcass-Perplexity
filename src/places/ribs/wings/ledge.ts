// Find the top of a real triangle under a perch. This is a CPU setup query, never a mesh or terrain change.
import * as THREE from 'three';
import { TOES, TOE_STEPS } from './body';
import type { Roosting } from './roost';

export type RockTop = (x: number, z: number, from: number, down: number) => number | null;
export type RockFoot = [number, number, number, number];
const TAU = 2 * Math.PI;

/** The colony crag is a radial sheet with a duplicated seam and horizontal rows. Only one pair of columns brackets a vertical ray. */
export function rockTop(geometry: THREE.BufferGeometry, cx: number, cz: number): RockTop | null {
  const at = geometry.getAttribute('position');
  const index = geometry.getIndex();
  if (!at || !index || at.count < 8) return null;
  const low = at.getY(0);
  let width = 1;
  while (width < at.count && at.getY(width) === low) width++;
  const rows = at.count / width;
  if (width < 4 || rows < 2 || !Number.isInteger(rows) || index.count !== (rows - 1) * (width - 1) * 6) return null;
  const step = (at.getY((rows - 1) * width) - low) / (rows - 1);
  if (step <= 0) return null;

  return (x, z, from, down) => {
    let turn = Math.atan2(z - cz, x - cx) / TAU;
    if (turn < 0) turn += 1;
    const col = Math.min(width - 2, Math.floor(turn * (width - 1)));
    const first = Math.min(rows - 2, Math.floor((from - low) / step + 1e-4));
    const last = Math.max(0, Math.floor((from - down - low) / step) - 1);
    for (let row = first; row >= last; row--) {
      const i = (row * (width - 1) + col) * 6;
      let best: number | null = null;
      for (let k = i; k < i + 6; k += 3) {
        const a = index.getX(k);
        const b = index.getX(k + 1);
        const c = index.getX(k + 2);
        const ax = at.getX(a);
        const ay = at.getY(a);
        const az = at.getZ(a);
        const bx = at.getX(b) - ax;
        const by = at.getY(b) - ay;
        const bz = at.getZ(b) - az;
        const cx = at.getX(c) - ax;
        const cy = at.getY(c) - ay;
        const cz = at.getZ(c) - az;
        const up = bz * cx - bx * cz;
        // A vertical or down-facing wall is not a ledge. Allow the slightly sloped ends of beds.
        if (up <= 1e-8 || up < 0.23 * Math.hypot(by * cz - bz * cy, up, bx * cy - by * cx)) continue;
        const dx = x - ax;
        const dz = z - az;
        const f = (dz * cx - dx * cz) / up;
        const g = (bz * dx - bx * dz) / up;
        if (f < -1e-5 || g < -1e-5 || f + g > 1.00001) continue;
        const y = ay + by * f + cy * g;
        if (y <= from + 0.002 && y >= from - down && (best === null || y > best)) best = y;
      }
      if (best !== null) return best;
    }
    return null;
  };
}

/** An ankle and the pitch of its toes, solved on one bed rather than on the sill below it. */
export function rockFoot(top: RockTop, x: number, z: number, bed: number, yaw: number, size: number): RockFoot | null {
  const y = top(x, z, bed + 0.30 * size + 0.1, 0.6 * size + 0.2);
  if (y === null || Math.abs(y - bed) > 0.19 * size + 0.045) return null;
  const r = 0.26 * size;
  const toe = top(x + Math.sin(yaw) * r, z + Math.cos(yaw) * r, y + 0.23 * size + 0.045, 0.46 * size + 0.09);
  if (toe === null || Math.abs(toe - y) > 0.12 * size + 0.022) return null;
  return [x, y, z, Math.max(-0.33, Math.min(0.33, Math.atan2(y - toe, r)))];
}

/** Fit the near toe pads to the same bed as their ankle. Shorten or turn a toe in before following a lip onto a lower bed. */
export function rockPads(top: RockTop, ankle: RockFoot, yaw: number, size: number): ([number, number, number][] | null)[] {
  const [x, y, z, pitch] = ankle;
  const band = 0.12 * size + 0.023;
  return TOES.map(([off, length], toe) => {
    const reverse = toe === TOES.length - 1;
    const drop = reverse ? -0.4 * pitch : pitch;
    for (const shorten of [1, 0.88, 0.74, 0.62]) {
      for (const turn of reverse ? [off] : [off, off + (off < 0 ? 0.18 : -0.18)]) {
        const dx = Math.sin(yaw + turn);
        const dz = Math.cos(yaw + turn);
        const span = length * size * shorten * Math.cos(drop);
        const hits: [number, number, number][] = [];
        let last = y;
        for (const part of [0.2, TOE_STEPS[1], 0.6, TOE_STEPS[2], TOE_STEPS[3]]) {
          const ahead = span * part;
          const xx = x + ahead * dx;
          const zz = z + ahead * dz;
          const bed = y - ahead * Math.tan(drop);
          const hit = top(xx, zz, bed + band, 2 * band);
          if (hit === null || Math.abs(hit - last) > 0.055 * size + 0.016) break;
          if (part === TOE_STEPS[1] || part === TOE_STEPS[2] || part === TOE_STEPS[3]) hits.push([xx, hit, zz]);
          last = hit;
        }
        if (hits.length === 3) return hits;
      }
    }
    return null;
  });
}

const CONTACT_VERTEX = /* glsl */ `
attribute vec3 aContact;
varying vec3 vContact;
void main() {
  vContact = aContact;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;
const CONTACT_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vContact;
void main() {
  float r = length(vContact.xy);
  float px = fwidth(r);
  float falloff = 1.0 - smoothstep(0.04, 0.97, r);
  gl_FragColor = vec4(0.0, 0.0, 0.0, vContact.z * falloff * falloff * (1.0 - smoothstep(0.5, 1.75, px)));
}`;

/** A few small soft contact patches, undrawn off the roost shot. No camera-facing black discs or shadow across a gap. */
export function perchContacts(roosts: readonly Roosting[], top: RockTop | null): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const vertices: number[] = [];
  const fields: number[] = [];
  const indices: number[] = [];
  const width = 5;
  const drop = 0.14;
  const stamp = (x: number, y: number, z: number, yaw: number, side: number, fore: number, shade: number): void => {
    if (!top) return;
    const sy = Math.sin(yaw);
    const cy = Math.cos(yaw);
    const start = vertices.length / 3;
    const hit: (number | null)[] = [];
    for (let j = 0; j < width; j++) for (let i = 0; i < width; i++) {
      const u = 2 * i / (width - 1) - 1;
      const v = 2 * j / (width - 1) - 1;
      const xx = x - cy * side * u + sy * fore * v;
      const zz = z + sy * side * u + cy * fore * v;
      const h = top(xx, zz, y + drop, 2 * drop);
      hit.push(h);
      vertices.push(xx, (h ?? y) + 0.009, zz);
      fields.push(u, v, shade);
    }
    const triangle = (a: number, b: number, c: number): void => {
      const ia = hit[a];
      const ib = hit[b];
      const ic = hit[c];
      if (ia == null || ib == null || ic == null) return;
      if (Math.max(ia, ib, ic) - Math.min(ia, ib, ic) <= 0.095) indices.push(start + a, start + b, start + c);
    };
    for (let j = 0; j < width - 1; j++) for (let i = 0; i < width - 1; i++) {
      const a = j * width + i;
      triangle(a, a + width, a + 1);
      triangle(a + 1, a + width, a + width + 1);
    }
  };
  for (const s of roosts) {
    for (const i of [0, 1] as const) {
      const [x, y, z] = s.feet[i];
      const yaw = s.toes[i];
      const ahead = 0.11 * s.size;
      stamp(x + ahead * Math.sin(yaw), y, z + ahead * Math.cos(yaw), yaw, 0.22 * s.size, 0.40 * s.size, 0.57);
    }
    if (s.stance !== 2) stamp(s.x, s.y, s.z, s.yaw, 0.62 * s.size, (s.stance === 1 ? 1.02 : 0.75) * s.size, s.stance === 1 ? 0.52 : 0.35);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('aContact', new THREE.Float32BufferAttribute(fields, 3));
  geometry.setIndex(indices);
  geometry.setDrawRange(0, 0);
  const material = new THREE.ShaderMaterial({
    vertexShader: CONTACT_VERTEX, fragmentShader: CONTACT_FRAGMENT, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -1,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}
