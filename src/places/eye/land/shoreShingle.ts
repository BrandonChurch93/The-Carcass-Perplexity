import * as THREE from 'three';
import type { Context } from '../shared/context';
import { NOISE_GLSL, RIG_GLSL } from '../shared/glsl';
import { BAY } from './height';
import { LOD_GLSL, WARM_GLSL } from './lod';

/** Only the exposed socket uses this finish. The old shore registration carries on through the shallow water, untouched. */
export const SHINGLE_GLSL = /* glsl */ `
uniform vec4 uShoreBay;
void shoreShingle(vec3 p, vec3 ground, float face, inout Rock k) {
  vec2 q = p.xz - uShoreBay.xy;
  vec2 bay = vec2(dot(q, uShoreBay.zw), dot(q, vec2(-uShoreBay.w, uShoreBay.z)));
  float local = (1.0 - smoothstep(86.0, 182.0, dot(q, q))) * (1.0 - smoothstep(0.26, 0.65, face));
  float edge = smoothstep(0.003, 0.028, p.y);
  if (local * edge <= 0.0) return;
  // Fine silt follows the wash between scattered cobbles. Leave the pores and amber scraps in the original layer.
  vec2 flow = vec2(bay.x + 0.28 * bay.y, bay.y - 0.18 * bay.x);
  float silt = 0.65 * vnoise(flow / vec2(0.88, 0.32) + 7.2) + 0.35 * vnoise(flow / vec2(0.29, 0.14) - 4.1);
  float wash = 0.62 * vnoise(flow / vec2(0.39, 0.56) - 3.8) + 0.38 * vnoise(flow / vec2(0.12, 0.19) + 6.7);
  float wet = 1.0 - smoothstep(0.025, 0.091, p.y + 0.049 * (wash - 0.5));
  float fines = smoothstep(0.46, 0.72, silt);
  vec2 tilt = vec2(0.827, 0.562);
  vec2 turn = vec2(dot(q, tilt), dot(q, vec2(-tilt.y, tilt.x)));
  vec2 span = vec2(3.4, 1.91);
  vec2 uv = turn / span + vec2(0.43, 0.29);
  float level = AT(1672.0, 3.4) + 0.55;
  float h = textureLod(tShorePH, uv, level).r;
  vec3 slab = textureLod(tShoreP, uv, level).rgb;
  float shoulder = smoothstep(0.37, 0.65, h) * (1.0 - 0.79 * fines);
  float mixed = local * edge;
  float grey = dot(slab, vec3(0.32, 0.55, 0.13));
  vec3 chalk = mix(slab, vec3(grey) * vec3(0.96, 1.0, 1.04), mix(0.52, 0.83, wet));
  // Wet crowns and finer pockets have opposite tones, so the bank does not read as one straight dark stripe.
  chalk *= mix(1.32, 0.57, wet) * mix(0.77, 1.14, wash);
  float matte = smoothstep(0.1, 0.47, h) * fines;
  vec3 pockets = mix(k.albedo, vec3(dot(k.albedo, vec3(0.32, 0.55, 0.13))), 0.59 * matte);
  pockets *= mix(0.88, 1.16, matte * (1.0 - wet)) * mix(1.0, 0.80, matte * wet);
  k.albedo = mix(k.albedo, mix(pockets, chalk, 0.69 * shoulder), mixed);
  vec2 dh = vec2(textureLod(tShorePH, uv + vec2(0.012 / span.x, 0.0), level).r,
                 textureLod(tShorePH, uv + vec2(0.0, 0.012 / span.y), level).r) - h;
  dh = dh.x * tilt + dh.y * vec2(-tilt.y, tilt.x);
  vec3 slope = normalize(ground - vec3(dh.x, 0.0, dh.y) * 2.3);
  k.normal = normalize(mix(k.normal, slope, mixed * shoulder * 0.67));
  k.rough = mix(k.rough, mix(0.95, 0.75, wet), mixed * (0.29 + 0.54 * shoulder));
  k.occ *= 1.0 - 0.21 * mixed * (0.5 + 0.5 * wet) * (1.0 - smoothstep(0.11, 0.49, h));
}
`;

const CHIP_VERTEX = /* glsl */ `
attribute vec3 aChip;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vChip;
void main() {
  vWorld = position;
  vNormal = normal;
  vChip = aChip;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const CHIP_FRAGMENT = /* glsl */ `
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vChip;
uniform sampler2D tFace;
uniform sampler2D tFaceNh;
${NOISE_GLSL}
${RIG_GLSL}
${LOD_GLSL}
${WARM_GLSL}
void main() {
  takeLod(dFdx(vWorld), dFdy(vWorld));
  vec3 p = vWorld;
  vec3 n = normalize(vNormal);
  vec3 v = normalize(cameraPosition - p);
  vec2 uv = (p.xz + p.y * vec2(0.53, -0.69)) / 0.48 + vChip.y * 6.73;
  float lod = AT(1024.0, 0.48) + 0.34;
  vec3 skin = textureLod(tFace, uv, lod).rgb;
  vec3 lean = textureLod(tFaceNh, uv, lod).rgb;
  n = normalize(n + 1.06 * vec3(lean.r - 0.5, 0.0, lean.g - 0.5));
  float lee = smoothstep(0.02, 0.69, vChip.x);
  float field = 0.65 * vnoise(p.xz * 8.8 + p.y * 9.0) + 0.35 * vnoise(p.xz * 35.0 + p.y * 41.0);
  float wet = 1.0 - smoothstep(0.023, 0.084, p.y + 0.036 * (field - 0.5));
  float grey = dot(skin, vec3(0.31, 0.56, 0.13));
  vec3 mineral = mix(vec3(0.24, 0.245, 0.242), vec3(0.62, 0.58, 0.51), vChip.y);
  float scuff = smoothstep(0.29, 0.63, field + 0.21 * (lean.b - 0.5));
  mineral *= (0.47 + 1.75 * grey) * (0.71 + 0.47 * lean.b) * mix(0.79, 1.20, scuff);
  mineral *= mix(vec3(0.87, 0.98, 1.07), vec3(1.08, 1.0, 0.88), vChip.z);
  mineral *= mix(vec3(1.0), warmSide(n), mix(0.50, 0.17, wet));
  mineral *= mix(0.66, 1.0, lee) * mix(1.0, 0.63, wet);
  float occ = mix(0.57, 0.98, lee) * (0.85 + 0.15 * lean.b);
  vec3 c = rigShade(p, n, v, mineral, mix(0.95, 0.74, wet), occ) + rigBounce(p, n, mineral) * (0.58 + 0.21 * lee);
  if (beyondNear(p)) discard;
  gl_FragColor = vec4(rigOut(c), 1.0);
}`;

const fromBay = (ahead: number, aside: number): [number, number] =>
  [BAY.x + BAY.fx * ahead - BAY.fz * aside, BAY.z + BAY.fz * ahead + BAY.fx * aside];

/** Heights of the real socket triangles around the bay, not the analytic surface that they approximate. */
function socketSeat(socket: THREE.BufferGeometry): (x: number, z: number) => number {
  const pos = socket.getAttribute('position');
  const ix = socket.getIndex();
  if (ix === null) throw new Error('The shore socket requires indexed triangles');
  type Tri = { x: number; z: number; y: number; ax: number; az: number; ay: number; bx: number; bz: number; by: number; inv: number };
  const local: Tri[] = [];
  for (let i = 0; i < ix.count; i += 3) {
    const ca = ix.getX(i);
    const x = pos.getX(ca);
    const y = pos.getY(ca);
    const z = pos.getZ(ca);
    if (Math.abs(y) > 7 || (x - BAY.x) ** 2 + (z - BAY.z) ** 2 > 26 ** 2) continue;
    const cb = ix.getX(i + 1);
    const cc = ix.getX(i + 2);
    const ax = pos.getX(cb) - x, az = pos.getZ(cb) - z, ay = pos.getY(cb) - y;
    const bx = pos.getX(cc) - x, bz = pos.getZ(cc) - z, by = pos.getY(cc) - y;
    const det = ax * bz - bx * az;
    if (Math.abs(det) < 1e-9) continue;
    local.push({ x, y, z, ax, az, ay, bx, bz, by, inv: 1 / det });
  }
  return (x, z) => {
    for (const t of local) {
      const dx = x - t.x;
      const dz = z - t.z;
      const a = (dx * t.bz - dz * t.bx) * t.inv;
      const b = (dz * t.ax - dx * t.az) * t.inv;
      if (a >= -1e-6 && b >= -1e-6 && a + b <= 1.000001) return t.y + a * t.ay + b * t.by;
    }
    return -1;
  };
}

const SITES: readonly (readonly [number, number, number])[] = [
  [4.00, -2.31, 0.20], [4.33, -0.81, 0.11], [4.70, -1.08, 0.17], [4.97, -2.37, 0.13],
  [5.36, -1.99, 0.19], [5.51, -1.68, 0.12], [5.49, -0.64, 0.135], [5.94, -2.45, 0.15],
  [6.11, -1.55, 0.135], [6.16, -1.26, 0.095], [6.64, -2.41, 0.16], [6.85, -2.04, 0.105],
  [7.26, -2.56, 0.115], [7.86, -3.06, 0.089], [8.10, -3.42, 0.065], [8.26, -3.94, 0.060],
];

/** Worn fragments with buried edges. Not even the base of a stone enters the flooded part of the socket. */
export function shoreChipGeometry(socket: THREE.BufferGeometry, rand: () => number): THREE.BufferGeometry {
  const seat = socketSeat(socket);
  const xyz: number[] = [];
  const chip: number[] = [];
  const index: number[] = [];
  const kept: { ahead: number; aside: number; radius: number }[] = [];
  const put = (ahead: number, aside: number, r: number): void => {
    const [x, z] = fromBay(ahead, aside);
    const low = seat(x, z);
    if (low < 0.015 || kept.some(s => Math.hypot(ahead - s.ahead, aside - s.aside) < 0.69 * (r + s.radius))) return;
    for (let j = 0; j < 12; j++) {
      const ang = j * Math.PI / 6;
      if (seat(x + 1.18 * r * Math.cos(ang), z + 1.18 * r * Math.sin(ang)) < 0.012) return;
    }
    const n = 7 + Math.floor(rand() * 6);
    const yaw = Math.PI * 2 * rand();
    const width = 0.52 + 0.40 * rand();
    const height = (0.19 + 0.23 * rand()) * r;
    const lith = 0.19 + 0.70 * rand();
    const temper = rand();
    const outline = Array.from({ length: n }, (_, j) => ({ angle: (j + 0.39 * (rand() - 0.5)) * 2 * Math.PI / n, bite: 0.78 + 0.34 * rand() }));
    const off = (rand() - 0.5) * 0.29;
    const dip = 0.18 + 0.14 * rand();
    const loops: readonly (readonly [number, number])[] = [[0.94, -0.39], [1, 0.18], [0.81, 0.64], [0.47, 0.92], [0.16, 0.99]];
    const verts: number[] = [];
    const attr: number[] = [];
    let clear = true;
    for (const [rim, up] of loops) {
      for (const d of outline) {
        const u = Math.cos(d.angle) * rim * d.bite + Math.max(0, up) * off;
        const v = Math.sin(d.angle) * rim * d.bite * width;
        const [px, pz] = fromBay(ahead + r * (u * Math.cos(yaw) - v * Math.sin(yaw)), aside + r * (u * Math.sin(yaw) + v * Math.cos(yaw)));
        const raised = up + Math.max(0, up) * (dip * u + 0.14 * Math.sin(d.angle * 3.0 + yaw));
        const py = seat(px, pz) + height * raised;
        if (py <= 0.006) clear = false;
        verts.push(px, py, pz);
        attr.push(Math.max(0, raised), lith, temper);
      }
    }
    if (clear === false) return;
    const [tx, tz] = fromBay(ahead + r * off * Math.cos(yaw), aside + r * off * Math.sin(yaw));
    const first = xyz.length / 3;
    const cap = first + n * loops.length;
    kept.push({ ahead, aside, radius: r });
    xyz.push(...verts, tx, seat(tx, tz) + height, tz);
    chip.push(...attr, 1, lith, temper);
    for (let k = 0; k < loops.length - 1; k++) {
      for (let j = 0; j < n; j++) {
        const a = first + k * n + j;
        const b = first + k * n + (j + 1) % n;
        index.push(a, a + n, b, b, a + n, b + n);
      }
    }
    for (let j = 0; j < n; j++) index.push(cap - n + j, cap, cap - n + (j + 1) % n);
  };
  for (const [a, b, r] of SITES) put(a, b, r);
  for (let i = 0; i < 224; i++) {
    const [a, b, r] = SITES[Math.floor(rand() * SITES.length)] as readonly [number, number, number];
    const angle = rand() * Math.PI * 2;
    const offset = 0.13 + 0.49 * rand() ** 1.4;
    put(a + Math.cos(angle) * offset, b + Math.sin(angle) * offset, 0.014 + Math.min(0.082, r * 0.66) * rand() ** 2.2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute('aChip', new THREE.Float32BufferAttribute(chip, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

export function createShoreChips(ctx: Context, socket: THREE.BufferGeometry, sheets: Record<string, THREE.IUniform>, depth: string): { mesh: THREE.Mesh; dispose: () => void } {
  const rng = ctx.rng('shore-shingle');
  const geometry = shoreChipGeometry(socket, () => rng.next());
  const material = new THREE.ShaderMaterial({
    uniforms: { ...ctx.rig.uniforms, tFace: sheets.tFace as THREE.IUniform, tFaceNh: sheets.tFaceNh as THREE.IUniform },
    vertexShader: CHIP_VERTEX, fragmentShader: CHIP_FRAGMENT,
  });
  material.userData.depthFragment = depth;
  return { mesh: new THREE.Mesh(geometry, material), dispose: () => { geometry.dispose(); material.dispose(); } };
}
