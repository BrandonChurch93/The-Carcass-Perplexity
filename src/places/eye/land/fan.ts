import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import type { Context } from '../shared/context';
import { NOISE_GLSL, RIG_GLSL } from '../shared/glsl';
import { vnoise } from '../shared/noise';
import { smooth } from '../layout';
import { axisOf, onAxis, streamAcross } from './height';
import { LOD_GLSL } from './lod';
import { ATLAS_BANK_SEATS, bankFoot, FAN_BANK_SEATS, onDryRightBank, type BankHeight } from './wideBank';

const VERTEX = /* glsl */ `
attribute vec3 aStone;
attribute vec3 aLocal;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vStone;
varying vec3 vLocal;
void main() {
  vWorld = position;
  vNormal = normal;
  vStone = aStone;
  vLocal = aLocal;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const FRAGMENT = /* glsl */ `
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vStone;
varying vec3 vLocal;
uniform sampler2D tFace;
uniform sampler2D tFaceNh;
${NOISE_GLSL}
${RIG_GLSL}
${LOD_GLSL}
void main() {
  takeLod(dFdx(vWorld), dFdy(vWorld));
  vec3 p = vWorld;
  vec3 n = normalize(vNormal);
  vec3 v = normalize(cameraPosition - p);
  vec3 w = pow(abs(n), vec3(4.0));
  w /= w.x + w.y + w.z;
  w = max(w - 0.16, 0.0);
  w /= w.x + w.y + w.z;
  vec3 skin = vec3(0.0);
  vec3 bent = vec3(0.0);
  float pore = 0.0;
  vec3 q = p + vec3(9.5, -3.2, 15.7) * vStone.y;
  float tile = 2.7;
  float lev = AT(1024.0, tile);
  if (w.x > 0.0) {
    vec2 t = q.zy / tile;
    vec3 h = textureLod(tFaceNh, t, lev).rgb;
    skin += textureLod(tFace, t, lev).rgb * w.x;
    bent += vec3(0.0, h.g - 0.5, h.r - 0.5) * w.x;
    pore += h.b * w.x;
  }
  if (w.y > 0.0) {
    vec2 t = q.xz / tile + 0.34;
    vec3 h = textureLod(tFaceNh, t, lev).rgb;
    skin += textureLod(tFace, t, lev).rgb * w.y;
    bent += vec3(h.r - 0.5, 0.0, h.g - 0.5) * w.y;
    pore += h.b * w.y;
  }
  if (w.z > 0.0) {
    vec2 t = q.xy / tile + 0.73;
    vec3 h = textureLod(tFaceNh, t, lev).rgb;
    skin += textureLod(tFace, t, lev).rgb * w.z;
    bent += vec3(h.r - 0.5, h.g - 0.5, 0.0) * w.z;
    pore += h.b * w.z;
  }
  n = normalize(n + 1.55 * bent);
  float ash = dot(skin, vec3(0.31, 0.55, 0.14)) / 0.34;
  vec3 albedo = mix(vec3(0.27, 0.28, 0.29), vec3(0.68, 0.66, 0.62), vStone.y);
  albedo *= 0.37 + 0.94 * ash;
  // Scarred faces have discontinuous hairline faults. Iron and silt creep up their breaks rather than striping the whole rock.
  float oxide = vnoise(p.xz * 0.63 + p.y * vec2(0.44, 0.31)) * 0.66 + vnoise(p.xz * 1.7 - p.y * 0.44) * 0.34;
  float scar = 0.68 * vnoise(q.zy * 1.04 + q.x * 0.43) + 0.32 * vnoise(q.xy * 5.4 + q.z * 0.71);
  float plane = (vLocal.y + 0.21 * vLocal.x - 0.32 * vLocal.z) * (0.51 + 0.36 * vStone.y) + 0.50 * (scar - 0.5) + 0.41 * (oxide - 0.5) + 0.31 * vStone.y;
  float split = (1.0 - smoothstep(0.012, 0.045, abs(plane - 0.35))) * smoothstep(0.39, 0.79, scar) * smoothstep(0.31, 0.67, oxide);
  float grain = smoothstep(0.23, 0.63, pore);
  albedo *= (0.70 + 0.43 * oxide + 0.22 * (scar - 0.5)) * (0.73 + 0.29 * grain) * (1.0 - 0.44 * split);
  float rind = smoothstep(0.55, 0.76, oxide) * smoothstep(0.38, 0.62, pore) * smoothstep(-0.1, 0.7, vStone.x);
  albedo = mix(albedo, vec3(0.38, 0.34, 0.27) * (0.56 + 0.72 * ash), 0.50 * rind);
  float foot = smoothstep(-0.18, 0.77, vStone.x);
  float film = smoothstep(0.7, 0.3, vStone.x) * smoothstep(0.36, 0.69, vnoise(p.xz * 2.4 + p.y * 0.9));
  albedo = mix(albedo, vec3(0.15, 0.14, 0.10) * (0.8 + 0.4 * ash), 0.35 * film);
  // The new lower receiver sheds warmer limestone chips; the upper gravel remains cooler.
  albedo *= mix(vec3(1.0), vec3(1.29, 1.15, 1.02), float(vStone.z < 0.0));
  float wet = abs(vStone.z) * smoothstep(0.8, 0.1, vStone.x + 0.17 * ash);
  albedo *= mix(1.0, 0.46, wet);
  float occ = (0.31 + 0.69 * foot) * (0.69 + 0.31 * grain) * (1.0 - 0.31 * split);
  vec3 c = rigShade(p, n, v, clamp(albedo, 0.0, 0.9), mix(0.86, 0.53, wet), occ);
  gl_FragColor = vec4(rigOut(c), 1.0);
}`;

const fract = (x: number): number => x - Math.floor(x);
const hash = (a: number, b: number): number => fract(Math.sin(a * 127.1 + b * 311.7) * 43758.5453);

/** Parallel fracture planes above an irregular perimeter, with a narrow damaged bevel below the bedding face. */
function chip(key: number, fine = false, splitBench = false): THREE.BufferGeometry {
  const points: THREE.Vector3[] = [];
  const sides = 5 + Math.floor(hash(key, 1) * 4);
  const turn = hash(key, 2) * Math.PI * 2;
  const leanX = 0.28 * (hash(key, 4) - 0.5);
  const leanZ = 0.37 * (hash(key, 5) - 0.5);
  for (let side = 0; side < sides; side++) {
    const angle = turn + (side + 0.27 * (hash(key, 11 + side) - 0.5)) * Math.PI * 2 / sides;
    const span = 0.78 + 0.28 * hash(key, 23 + side);
    const x = Math.cos(angle) * span;
    const z = Math.sin(angle) * span;
    const split = 0.11 + 0.13 * hash(key, 37 + side);
    const shoulder = 0.40 + 0.26 * hash(key, 49 + side);
    const heave = leanX * x + leanZ * z;
    points.push(new THREE.Vector3(0.78 * x, -0.52 - 0.1 * hash(key, 58 + side), 0.78 * z));
    points.push(new THREE.Vector3(x, shoulder - split + heave, z));
    points.push(new THREE.Vector3((1 - split) * x, shoulder + heave, (1 - split) * z));
  }
  const hull = new ConvexGeometry(points);
  if (!fine) return hull;

  // Subdivide the largest plates before weathering them. Displacement depends on position, never the face, so the facets still meet.
  const coarse = hull.getAttribute('position');
  const verts: number[] = [];
  const normals: number[] = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const edgeB = new THREE.Vector3();
  const edgeC = new THREE.Vector3();
  const n = new THREE.Vector3();
  const one = new THREE.Vector3();
  const two = new THREE.Vector3();
  const three = new THREE.Vector3();
  const base = new THREE.Vector3();
  const work = new THREE.Vector3();
  const smoothN = new THREE.Vector3();
  const tiers = splitBench ? 7 : 4;
  function locate(p: THREE.Vector3, j: number, k: number): void {
    p.copy(a).addScaledVector(edgeB, j / tiers).addScaledVector(edgeC, k / tiers);
    const coarseBite = vnoise(p.x * 3.1 + key * 2.4 + p.y * 2.0, p.z * 3.1 + p.y);
    const weather = vnoise(p.x * 7.5 + p.y * 3.7, p.z * 7.5 + key * 4.9 - p.y * 2.0);
    work.set(p.x, 0.46 + p.y * 0.8, p.z).normalize();
    const bite = 0.125 * (coarseBite - 0.56) + 0.055 * (weather - 0.56);
    p.addScaledVector(work, bite);
    if (splitBench) {
      const wear = smooth(0.08, 0.43, p.y);
      const crack = p.x * 0.72 + p.z * 0.48 + 0.27 * (coarseBite - 0.5) - 0.13;
      const cut = (1 - smooth(0.015, 0.22, Math.abs(crack))) * smooth(0.31, 0.71, weather);
      p.y += wear * (0.17 * (coarseBite - 0.5) - 0.16 * cut);
    }
  }
  function triangle(u: THREE.Vector3, v: THREE.Vector3, w: THREE.Vector3): void {
    n.subVectors(v, u).cross(work.subVectors(w, u)).normalize().lerp(base, 0.48).normalize();
    for (const p of [u, v, w]) {
      verts.push(p.x, p.y, p.z);
      const rim = 0.10 + 0.25 * smooth(0.65, 0.97, Math.hypot(p.x, p.z));
      smoothN.set(p.x, p.y * 2.2, p.z).normalize().lerp(n, 1 - rim).normalize();
      normals.push(smoothN.x, smoothN.y, smoothN.z);
    }
  }
  for (let i = 0; i < coarse.count; i += 3) {
    a.fromBufferAttribute(coarse, i);
    b.fromBufferAttribute(coarse, i + 1);
    c.fromBufferAttribute(coarse, i + 2);
    edgeB.subVectors(b, a);
    edgeC.subVectors(c, a);
    base.copy(edgeB).cross(edgeC).normalize();
    for (let j = 0; j < tiers; j++) {
      for (let k = 0; k < tiers - j; k++) {
        locate(one, j, k);
        locate(two, j + 1, k);
        locate(three, j, k + 1);
        triangle(one, two, three);
        if (k + j >= tiers - 1) continue;
        locate(one, j + 1, k + 1);
        triangle(one, three, two);
      }
    }
  }
  hull.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geometry;
}

type Seat = { x: number; z: number; radius: number; wet: number; fixed: boolean; packed?: boolean; wedgeLift?: number; talus?: boolean };

export function createFanScree(ctx: Context, sheets: Record<string, THREE.IUniform>, ground: BankHeight, receiver: BankHeight, talusTop: BankHeight, depth: string): { mesh: THREE.Mesh; shade: THREE.InstancedMesh; dispose: () => void } {
  const material = new THREE.ShaderMaterial({
    uniforms: { ...ctx.rig.uniforms, tFace: sheets.tFace as THREE.IUniform, tFaceNh: sheets.tFaceNh as THREE.IUniform },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
  });
  material.userData.depthFragment = depth;
  const seats: Seat[] = [];
  const place = (along: number, across: number, radius: number, wet: number, fixed: boolean): void => {
    const [x, z] = onAxis(along, across);
    seats.push({ x, z, radius, wet, fixed });
  };

  // A size-sorted apron: large plates are stranded high, finer children spill down the slide paths into damp gravel.
  const drifts = [
    [113, 27, 43, 24, 260, 2.1],
    [80, 34, 44, 30, 234, 1.9],
    [49, 29, 21, 23, 145, 1.3],
    [45, 58, 38, 29, 245, 2.4],
    [22, 48, 11, 23, 140, 1.1],
    [53, 2, 23, 27, 184, 1.2],
    [105, -30, 34, 22, 146, 1.6],
    [54, -34, 31, 22, 157, 1.4],
    [23, 25, 9, 32, 122, 0.8],
    [32, 12, 14, 15, 120, 0.96],
  ];
  let key = 0;
  for (const [a, c, aSpan, cSpan, count, coarse] of drifts as [number, number, number, number, number, number][]) {
    for (let i = 0; i < count; i++, key++) {
      const angle = hash(key, 11) * 2 * Math.PI;
      const d = Math.sqrt(hash(key, 12));
      const along = a + aSpan * d * Math.sin(angle);
      const across = c + cSpan * d * Math.cos(angle) - 0.23 * (along - a);
      const run = Math.abs(across - streamAcross(along));
      const size = 0.15 + coarse * hash(key, 13) ** 2.1 * (1 - 0.4 * d);
      if (along < 16 || along > 141 || run < 2.3 + size || (along > 88 && Math.abs(across) < 5.5 + size)) continue;
      const lobe = 0.58 * vnoise(along / 7.5 + 17, (across + 0.23 * along) / 4.9 + 3) + 0.42 * vnoise(along / 3.3, across / 2.5 + 8);
      if (lobe < 0.41 && hash(key, 14) < 0.86) continue;
      place(along, across, size, smooth(8, 3, run) * 0.85, false);
    }
  }
  // Fractured bench toes and partly drowned stones, not boulders resting on top of the apron.
  for (const [a, c, s] of [
    [118, 29, 4.2], [115, 25, 3.2], [108, 30, 3.6], [103, 27, 2.8], [102, 34, 3.4], [98, 42, 4.1], [94, 34, 3.1], [93, 47, 4.9],
    [85, 31, 2.8], [76, 41, 3.4], [73, 55, 3.7], [69, 49, 2.7], [65, 64, 4.6], [61, 59, 3.0],
    [58, 55, 3.9], [55, 48, 3.8], [52, 72, 5.2], [50, 66, 3.1], [50, 52, 3.7], [48, 44, 2.6],
    [43, 57, 4.8], [42, 51, 3.9], [41, 46, 2.9], [37, 64, 4.3], [35, 38, 2.5], [34, 54, 2.7],
    [32, 48, 3.0], [29, 61, 3.5], [26, 43, 2.1], [23, 42, 1.5], [21, 54, 2.3], [38, 22, 1.7], [31, 13, 1.6], [25, 19, 1.4], [26, 5, 0.9],
    [93, -39, 3.0], [89, -31, 2.3], [73, -38, 2.6], [65, -16, 1.7], [57, -44, 2.3],
  ] as [number, number, number][]) {
    place(a, c, s, smooth(8, 3, Math.abs(c - streamAcross(a))) * 0.9, true);
  }
  for (let i = 0; i < 98; i++) {
    const along = 8 + (i + 0.6 * hash(i, 16)) * 1.38;
    const side = hash(i, 17) > 0.43 ? 1 : -1;
    const radius = 0.26 + (0.7 + 0.9 * smooth(21, 105, along)) * hash(i, 18) ** 1.7;
    const off = 2.1 + 1.2 * smooth(48, 82, along) + 0.77 * radius + 0.9 * hash(i, 19);
    place(along, streamAcross(along) + side * off, radius, 0.9, false);
  }
  // The lower edge sheds flakes into two interrupted trains. Start beneath the parent, then let a
  // few smaller chips escape downhill. Keep the original seats' order and variation unchanged.
  const boulders = [...FAN_BANK_SEATS, ...ATLAS_BANK_SEATS.map(([a, c]) => [a, c, 2.05] as const)];
  boulders.forEach(([a, c, r], k) => {
    const [x, z] = onAxis(a, c);
    const foot = bankFoot(receiver, x, z, r);
    const slope = Math.hypot(foot.gx, foot.gz);
    if (slope < 0.2) return;
    const dx = -foot.gx / slope;
    const dz = -foot.gz / slope;
    const side = hash(k + 900, 52) < 0.5 ? -1 : 1;
    const placePacked = (reach: number, across: number, radius: number, wet: number): void => {
      const wx = x + reach * dx - across * dz;
      const wz = z + reach * dz + across * dx;
      if (onDryRightBank(wx, wz)) seats.push({ x: wx, z: wz, radius, wet, fixed: false, packed: true });
    };
    // One or two load-bearing flakes interrupt the outline; smaller scree spills round them.
    if (k === FAN_BANK_SEATS.length) {
      // Fitted between the receiver and the exposed downhill face of the upper buff atlas block.
      const [wx, wz] = onAxis(87.10, 36.10);
      seats.push({ x: wx, z: wz, radius: r * 0.31, wet: 0.38, fixed: false, packed: true, wedgeLift: 0.235 });
    } else {
      placePacked(r * 0.79, r * 0.28 * side, r * 0.19, 0.38);
    }
    placePacked(r * 0.94, r * 0.47 * side, r * 0.126, 0.20);
    for (let j = 0; j < 22; j++) {
      const key = k * 31 + j + 1100;
      const fold = j % 2 ? -1 : 1;
      const t = hash(key, 51);
      const reach = r * (0.44 + 0.83 * t);
      const across = r * (fold * (0.21 + 0.23 * t) + 0.47 * (hash(key, 52) - 0.5));
      const radius = (0.10 + 0.52 * (1 - 0.60 * t) * hash(key, 53) ** 1.45) * (0.85 + 0.12 * r);
      placePacked(reach, across, radius, (0.08 + 0.41 * hash(key, 54)) * (1 - 0.48 * t));
    }
  });
  // Load-bearing flakes are embedded in the new beds. Finer children collect in short drifts below them.
  // Append after the old seats so the choices of shape and tone above cannot change.
  const bedChip = (a: number, c: number, radius: number, wet: number, wedgeLift?: number): void => {
    const [x, z] = onAxis(a, c);
    seats.push({ x, z, radius, wet, fixed: false, packed: true, talus: true, wedgeLift });
  };
  bedChip(88.38, 35.91, 0.76, 0.36, 0.042);
  bedChip(87.27, 35.90, 0.55, 0.43, 0.032);
  bedChip(86.39, 35.70, 0.44, 0.27);
  bedChip(79.84, 32.62, 0.48, 0.31, 0.053);
  bedChip(78.86, 32.46, 0.44, 0.40, 0.035);
  bedChip(78.17, 32.33, 0.28, 0.45);
  const deposits = [
    [87.62, 35.37, 1.61, 0.61, 23],
    [79.22, 32.49, 1.39, 0.44, 21],
  ] as const;
  deposits.forEach(([a, c, broad, down, count], lane) => {
    for (let j = 0; j < count; j++) {
      const i = 1700 + lane * 97 + j;
      const r = Math.sqrt(hash(i, 55));
      const angle = 2 * Math.PI * hash(i, 56);
      const u = r * Math.cos(angle), v = r * Math.sin(angle);
      bedChip(a + broad * u, c + down * v - 0.15 * u,
        0.096 + 0.39 * (1 - 0.47 * r) * hash(i, 57) ** 1.45,
        0.08 + 0.50 * hash(i, 58) * (1 - 0.47 * r));
    }
  });
  const templates = Array.from({ length: 25 }, (_, i) => chip(i + 1));
  const heroes = Array.from({ length: 24 }, (_, i) => chip(37 + i, true));
  const pos: number[] = [];
  const nor: number[] = [];
  const tone: number[] = [];
  const local: number[] = [];
  const normalMatrix = new THREE.Matrix3();
  const dummy = new THREE.Object3D();
  const v = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const grade = new THREE.Vector3();
  const tilt = new THREE.Quaternion();
  const shade = ctx.rig.contactDiscs(seats.filter((s) => s.radius >= 0.84).length);
  let shadow = 0;
  seats.forEach((s, i) => {
    const [a, c] = axisOf(s.x, s.z);
    const fit = onDryRightBank(s.x, s.z) && FAN_BANK_SEATS.some(([fa, fc, r]) => Math.abs(a - fa) < 0.12 && Math.abs(c - fc) < 0.12 && Math.abs(s.radius - r) < 0.09);
    const forms = s.fixed ? heroes : templates;
    const form = Math.floor(hash(i, 21) * forms.length);
    const weathered = s.fixed && fit && Math.abs(a - 94) < 0.09 ? chip(37 + form, true, true) : undefined;
    const template = weathered ?? (forms[form] as THREE.BufferGeometry);
    const p = template.getAttribute('position');
    const n = template.getAttribute('normal');
    const e = Math.max(0.55, s.radius * 0.75);
    const bed = s.packed || fit ? bankFoot(s.talus ? talusTop : receiver, s.x, s.z, s.radius) : undefined;
    const oldY = s.packed ? 0 : ground(s.x, s.z);
    const y = s.packed && bed ? bed.y : bed ? THREE.MathUtils.clamp(bed.y, oldY - 0.25 * s.radius, oldY + 0.06 * s.radius) : oldY;
    const gx = bed?.gx ?? (ground(s.x + e, s.z) - ground(s.x - e, s.z)) / (2 * e);
    const gz = bed?.gz ?? (ground(s.x, s.z + e) - ground(s.x, s.z - e)) / (2 * e);
    const lean = s.fixed ? 0.84 : 0.5;
    const flat = s.packed ? 0.52 + 0.21 * hash(i, 26) : s.fixed ? 0.62 + 0.24 * hash(i, 26) : 0.37 + 0.35 * hash(i, 26);
    const slope = Math.min(1.4, Math.hypot(gx, gz));
    const sink = s.packed ? 0.13 + 0.07 * slope + (s.talus ? 0.036 : 0) : 0.07 + 0.1 * hash(i, 25) + 0.23 * slope + (fit ? 0.079 : 0);
    dummy.position.set(s.x, y - s.radius * sink + (s.wedgeLift ?? 0), s.z);
    const yaw = hash(i, 22) * Math.PI * 2;
    const jitterX = 0.34 * (hash(i, 23) - 0.5);
    const jitterZ = 0.38 * (hash(i, 24) - 0.5);
    if (bed) {
      // Align the broad bedding face with the receiver instead of canting its downhill edge up.
      const lay = s.packed ? 0.77 : s.fixed ? 0.51 : 0.62;
      grade.set(-gx * lay, 1, -gz * lay).normalize();
      dummy.rotation.set(jitterX * 0.5, yaw, jitterZ * 0.5, 'XZY');
      dummy.quaternion.premultiply(tilt.setFromUnitVectors(up, grade));
    } else {
      dummy.rotation.set(Math.atan(gz) * lean + jitterX, yaw, -Math.atan(gx) * lean + jitterZ, 'XZY');
    }
    dummy.scale.set(s.radius * (1.05 + 0.34 * hash(i, 29)), s.radius * flat, s.radius * (0.64 + 0.44 * hash(i, 28)));
    dummy.updateMatrix();
    normalMatrix.getNormalMatrix(dummy.matrix);
    for (let j = 0; j < p.count; j++) {
      v.fromBufferAttribute(p, j).applyMatrix4(dummy.matrix);
      normal.fromBufferAttribute(n, j).applyNormalMatrix(normalMatrix);
      pos.push(v.x, v.y, v.z);
      nor.push(normal.x, normal.y, normal.z);
      tone.push(p.getY(j) + 0.24, 0.12 + 0.78 * hash(i, 27), s.talus && c < 33.7 ? -s.wet : s.wet);
      local.push(p.getX(j) * dummy.scale.x, p.getY(j) * dummy.scale.y, p.getZ(j) * dummy.scale.z);
    }
    weathered?.dispose();
    if (s.radius >= 0.84) {
      ctx.rig.setDisc(shade, shadow++, s.x, s.z, 1.15 * s.radius, 0.44, 1.28, dummy.rotation.y);
    }
  });
  for (const g of templates) g.dispose();
  for (const g of heroes) g.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geometry.setAttribute('aStone', new THREE.Float32BufferAttribute(tone, 3));
  geometry.setAttribute('aLocal', new THREE.Float32BufferAttribute(local, 3));
  const mesh = new THREE.Mesh(geometry, material);
  return { mesh, shade, dispose: () => { geometry.dispose(); material.dispose(); } };
}
   205
