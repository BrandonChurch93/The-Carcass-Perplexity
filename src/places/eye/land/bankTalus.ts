import * as THREE from 'three';
import type { Context } from '../shared/context';
import { NOISE_GLSL, RIG_GLSL } from '../shared/glsl';
import { vnoise } from '../shared/noise';
import { smooth } from '../layout';
import { axisOf, onAxis } from './height';
import { LOD_GLSL, WARM_GLSL } from './lod';
import { ROCK_GLSL } from './rock';
import type { BankHeight } from './wideBank';

const A0 = 74;
const C0 = 30.8;
const CELL = 0.105;
const COLS = 163;
const ROWS = 70;

// Each bed widens across the slide, with its crest keyed into the downhill face of the lodged block.
const BEDS = [
  [87.51, 36.03, 1.14, 0.79, 0.78, -0.18],
  [88.59, 36.01, 0.93, 0.68, 0.67, 0.09],
  [88.34, 36.34, 0.98, 0.45, 0.55, -0.09],
  [86.72, 35.51, 0.73, 0.61, 0.37, 0.27],
  [79.04, 32.93, 0.82, 0.61, 0.72, 0.20],
  [79.88, 32.74, 0.70, 0.43, 0.39, 0.10],
  [78.33, 32.48, 0.54, 0.36, 0.24, -0.31],
] as const;

const VERTEX = /* glsl */ `
attribute vec4 aBed;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec4 vBed;
void main() {
  vWorld = position;
  vNormal = normal;
  vBed = aBed;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const FRAGMENT = /* glsl */ `
varying vec3 vWorld;
varying vec3 vNormal;
varying vec4 vBed;
uniform sampler2D tFace;
uniform sampler2D tFaceNh;
uniform vec4 uBankAxis;
${NOISE_GLSL}
${RIG_GLSL}
${LOD_GLSL}
${WARM_GLSL}
${ROCK_GLSL}
vec3 bedding(vec2 at, out vec2 lean, out float grains) {
  vec2 a = mat2(0.91, 0.4146, -0.4146, 0.91) * at;
  vec2 b = mat2(0.48, -0.8773, 0.8773, 0.48) * at;
  vec3 fine = textureLod(tGravelNh, a / 7.2, AT(1024.0, 7.2)).rgb;
  vec3 plate = textureLod(tFaceNh, b / 2.65 + 0.31, AT(1024.0, 2.65)).rgb;
  vec3 grit = textureLod(tGravel, a / 7.2, AT(1024.0, 7.2)).rgb;
  vec3 face = textureLod(tFace, b / 2.65 + 0.31, AT(1024.0, 2.65)).rgb;
  float crowns = smoothstep(-0.12, 0.32, (vBed.y - 0.5) * 1.5 + 0.42 * plate.b - 0.53 * fine.b);
  lean = mix(mat2(0.91, -0.4146, 0.4146, 0.91) * (fine.xy - 0.5) * 2.48,
    mat2(0.48, 0.8773, -0.8773, 0.48) * (plate.xy - 0.5) * 2.05, crowns);
  grains = mix(fine.b, plate.b, crowns);
  grit *= mix(0.57, 1.0, smoothstep(0.17, 0.53, fine.b));
  return mix(grit * vec3(1.42, 1.43, 1.43), face * vec3(1.60, 1.58, 1.56), crowns);
}
void main() {
  takeLod(dFdx(vWorld), dFdy(vWorld));
  vec3 p = vWorld;
  vec3 underneath = vec3(p.x, p.y - vBed.x, p.z);
  gDx = dFdx(underneath);
  gDy = dFdy(underneath);
  vec3 g = normalize(vNormal);
  vec3 v = normalize(cameraPosition - p);
  vec3 w = pow(abs(g), vec3(4.0));
  w /= w.x + w.y + w.z;
  w = max(w - 0.12, 0.0);
  w /= w.x + w.y + w.z;
  vec3 vein = vec3(0.0);
  vec3 albedo = vec3(0.0);
  float grains = 0.0;
  vec2 lean;
  float h;
  if (w.x > 0.0) {
    albedo += bedding(p.zy, lean, h) * w.x;
    vein += vec3(0.0, lean.y, lean.x) * w.x;
    grains += h * w.x;
  }
  if (w.y > 0.0) {
    albedo += bedding(p.xz + 13.1, lean, h) * w.y;
    vein += vec3(lean.x, 0.0, lean.y) * w.y;
    grains += h * w.y;
  }
  if (w.z > 0.0) {
    albedo += bedding(p.xy - 17.9, lean, h) * w.z;
    vein += vec3(lean.x, lean.y, 0.0) * w.z;
    grains += h * w.z;
  }
  vec3 n = normalize(g + vein - g * dot(g, vein));
  float moisture = vBed.w * smoothstep(0.37, 0.69, vnoise(p.xz * 1.47 + p.y * 0.63));
  float open = (0.74 + 0.26 * smoothstep(0.15, 0.62, grains)) * vBed.z;
  albedo *= mix(1.0, 0.64, moisture);
  albedo *= (0.82 + 0.28 * vnoise(p.xz * 0.78 + p.y * 0.68 + 17.0)) * mix(vec3(1.0), warmSide(n), 0.30);
  float rough = mix(0.93, 0.50, moisture);
  // The thinning skirts are still the original gravel; their face lies in the receiver plane.
  float across = dot(p.xz - uBankAxis.xy, vec2(uBankAxis.w, -uBankAxis.z));
  float buff = smoothstep(34.1, 32.5, across);
  albedo *= mix(vec3(1.0), vec3(1.39, 1.22, 1.02), buff);
  float skirt = smoothstep(0.29, 0.013, vBed.x) * smoothstep(33.0, 34.2, across);
  if (skirt > 0.0) {
    vec3 base = normalize(cross(gDx, gDy));
    if (base.y < 0.0) base = -base;
    Rock gravel = rockAt(underneath, base, smoothstep(0.8, 0.52, base.y));
    albedo = mix(albedo, gravel.albedo, skirt);
    n = normalize(mix(n, gravel.normal, skirt));
    open = mix(open, gravel.occ, skirt);
    rough = mix(rough, gravel.rough, skirt);
  }
  vec3 c = rigShade(p, n, v, min(albedo, vec3(0.90)), rough, open);
  c += 0.09 * moisture * rigGlint(p, n, v, 0.40);
  if (beyondNear(p)) discard;
  gl_FragColor = vec4(rigOut(c), 1.0);
}`;

export function createBankTalus(ctx: Context, block: Record<string, THREE.IUniform>, rock: Record<string, THREE.IUniform>, axis: THREE.IUniform, ground: BankHeight, depth: string): {
  mesh: THREE.Mesh; top: BankHeight; dispose: () => void;
} {
  const ramp = (a: number, z: number, x: number): number => THREE.MathUtils.clamp((x - a) / (z - a), 0, 1);
  const p = new Float32Array(COLS * ROWS * 3);
  const b = new Float32Array(COLS * ROWS * 4);
  const ix: number[] = [];
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
    const a = A0 + i * CELL, c = C0 + j * CELL;
    const [x, z] = onAxis(a, c);
    const k = j * COLS + i;
    let height = 0;
    let fractures = 0;
    let trap = 0;
    for (let lane = 0; lane < BEDS.length; lane++) {
      const [ax, az, wide, reach, lift, yaw] = BEDS[lane]!;
      const dx = a - ax;
      if (Math.abs(dx) >= wide * 1.24 || Math.abs(az - c + yaw * dx) > 2.6) continue;
      const scallop = vnoise(a * 2.1 + lane * 7, c * 0.59 + 4.5);
      const joint = vnoise(a * 3.5 + c * 1.4 + lane, c * 4.9 + lane * 17.2);
      const u = Math.abs(dx / wide + 0.28 * (joint - 0.5));
      const v = (c - az - yaw * dx - 0.23 * (scallop - 0.5)) / reach;
      // Planar shoulders with asymmetrical breaks. The broad front starts from a flat contact bench,
      // then drops in angular pieces rather than rounding down into one smooth swell.
      const toe = ramp(-0.96, -0.35, v + 0.49 * dx / wide);
      const shoulder = ramp(0.92, 0.29, v);
      const side = ramp(1.04, 0.46, u + 0.19 * v);
      const fault = smooth(0.04, 0.14, Math.abs(dx * 0.72 - v * 0.21 + 0.22 * (scallop - 0.5)));
      const cap = Math.min(toe, shoulder, side);
      const lens = lift * cap * (0.96 - 0.20 * v + 0.16 * joint + 0.24 * fault);
      height = Math.max(height, lens) + 0.06 * Math.min(height, lens);
      fractures = Math.max(fractures, cap * (0.29 + 0.71 * smooth(0.31, 0.74, joint)));
      trap = Math.max(trap, cap * (1 - smooth(0.02, 0.25, v)) * (0.27 + 0.73 * (1 - fault)));
    }
    const granules = vnoise(a * 7.6 + 3.1, c * 9.2 + 7.2);
    const rough = 0.17 * (vnoise(a * 4.7 + c * 0.42 + 3.8, c * 5.2) - 0.47) + 0.052 * (granules - 0.5);
    const detail = height - 0.082 + smooth(0.025, 0.18, height) * rough;
    p.set([x, ground(x, z) + detail, z], k * 3);
    b.set([detail, fractures, 1.0, trap], k * 4);
  }
  // Omit the buried part of the fine grid, leaving one margin below the existing receiver.
  for (let j = 0; j < ROWS - 1; j++) for (let i = 0; i < COLS - 1; i++) {
    const k = j * COLS + i, next = k + COLS;
    const edge = Math.max(b[k * 4]!, b[(k + 1) * 4]!, b[next * 4]!, b[(next + 1) * 4]!);
    if (edge > -0.046) ix.push(k, k + 1, next, k + 1, next + 1, next);
  }
  // Bake the relief's small sky occlusion rather than darkening every exposed face of the deposit.
  for (let j = 2; j < ROWS - 2; j++) for (let i = 2; i < COLS - 2; i++) {
    const k = j * COLS + i;
    const y = p[k * 3 + 1]!;
    const across = (p[(k - 2 * COLS) * 3 + 1]! + p[(k + 2 * COLS) * 3 + 1]!) * 0.5;
    const along = (p[(k - 2) * 3 + 1]! + p[(k + 2) * 3 + 1]!) * 0.5;
    const hollow = Math.max(across, along) - y;
    b[k * 4 + 2] = 0.98 - 0.32 * smooth(0.030, 0.15, hollow);
    b[k * 4 + 3] = Math.min(1, b[k * 4 + 3]! * 0.6 + 0.50 * smooth(0.032, 0.15, hollow));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(p, 3));
  geometry.setAttribute('aBed', new THREE.BufferAttribute(b, 4));
  geometry.setIndex(ix);
  geometry.computeVertexNormals();
  const material = new THREE.ShaderMaterial({
    uniforms: { ...ctx.rig.uniforms, ...rock, uBankAxis: axis, tFace: block.tFace!, tFaceNh: block.tFaceNh! },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
  });
  material.userData.depthFragment = depth;
  const yAt = (k: number): number => p[k * 3 + 1]!;
  const top: BankHeight = (x, z) => {
    const [a, c] = axisOf(x, z);
    const u = (a - A0) / CELL, v = (c - C0) / CELL;
    const i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i >= COLS - 1 || j >= ROWS - 1) return ground(x, z);
    const s = u - i, t = v - j, k = j * COLS + i;
    const left = yAt(k + 1), right = yAt(k + COLS);
    const y = s + t <= 1 ? yAt(k) * (1 - s - t) + left * s + right * t
      : yAt(k + COLS + 1) * (s + t - 1) + left * (1 - t) + right * (1 - s);
    return Math.max(ground(x, z), y);
  };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.visible = false;
  return { mesh, top, dispose: () => { geometry.dispose(); material.dispose(); } };
}
