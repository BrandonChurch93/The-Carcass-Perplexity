import * as THREE from 'three';
import type { Context } from '../shared/context';
import { NOISE_GLSL, RIG_GLSL } from '../shared/glsl';
import { vnoise } from '../shared/noise';
import { smooth } from '../layout';
import { bonesSeat } from '../skeleton/place';
import { lipAt } from './height';
import { LOD_GLSL } from './lod';

const VERT = /* glsl */ `
attribute vec3 aRock;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vRock;
void main() {
  vWorld = position;
  vNormal = normal;
  vRock = aRock;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const FRAG = /* glsl */ `
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vRock;
uniform sampler2D tFace;
uniform sampler2D tFaceNh;
${NOISE_GLSL}
${RIG_GLSL}
${LOD_GLSL}
// Angular carbonate grains sit in pores and melt into the surrounding matrix at a distance.
vec2 grainEdge(vec2 p) {
  vec2 g = floor(p);
  vec2 f = fract(p);
  float closest = 4.0;
  float tint = 0.0;
  for (int j = 0; j <= 1; ++j) {
    for (int i = 0; i <= 1; ++i) {
      vec2 cell = vec2(float(i), float(j));
      vec2 seed = g + cell;
      float k = hash12(seed + 6.7);
      vec2 di = f - cell - (vec2(k, hash12(seed + vec2(1.7, 3.3))) - 0.5) * 0.62;
      float d = max(abs(di.x) * (0.81 + 0.44 * k), abs(di.y + di.x * (k - 0.46))) + 0.15 * abs(di.x + di.y);
      d *= 1.0 + 0.65 * k;
      if (d < closest) {
        closest = d;
        tint = k;
      }
    }
  }
  return vec2(closest, tint);
}
void main() {
  takeLod(dFdx(vWorld), dFdy(vWorld));
  vec3 p = vWorld;
  vec3 g = normalize(vNormal);
  vec3 v = normalize(cameraPosition - p);
  float fw = smoothstep(-9.6, -6.8, gLod);
  vec3 w = pow(abs(g), vec3(5.0));
  w /= w.x + w.y + w.z;
  w = max(w - 0.16, 0.0);
  w /= w.x + w.y + w.z;
  float lev = AT(1024.0, 0.65);
  vec3 q = p + vRock.y * vec3(7.2, 11.4, -4.1);
  vec3 skin = vec3(0.0);
  vec3 bend = vec3(0.0);
  float grain = 0.0;
  if (w.x > 0.0) {
    vec2 at = q.zy / 0.65 + 0.17;
    vec3 m = textureLod(tFaceNh, at, lev).rgb;
    skin += w.x * textureLod(tFace, at, lev).rgb;
    grain += w.x * m.b;
    bend += w.x * vec3(0.0, m.g - 0.5, m.r - 0.5);
  }
  if (w.y > 0.0) {
    vec2 at = q.xz / 0.65 + 0.58;
    vec3 m = textureLod(tFaceNh, at, lev).rgb;
    skin += w.y * textureLod(tFace, at, lev).rgb;
    grain += w.y * m.b;
    bend += w.y * vec3(m.r - 0.5, 0.0, m.g - 0.5);
  }
  if (w.z > 0.0) {
    vec2 at = q.xy / 0.65 + 0.31;
    vec3 m = textureLod(tFaceNh, at, lev).rgb;
    skin += w.z * textureLod(tFace, at, lev).rgb;
    grain += w.z * m.b;
    bend += w.z * vec3(m.r - 0.5, m.g - 0.5, 0.0);
  }
  vec3 n = normalize(g + 1.75 * bend);
  float flecks = vnoise(p.xz * 43.0 + p.y * 68.0);
  float small = vnoise(p.xz * 113.0 + p.y * 131.0);
  float cavity = smoothstep(0.49, 0.85, flecks * 0.69 + 0.31 * small) * (1.0 - smoothstep(0.39, 0.61, grain));
  cavity *= mix(1.0, 0.45, fw);
  float lee = smoothstep(0.006, 0.061, vRock.x);
  float mottling = 0.48 * vnoise(p.xz * 4.1 + p.y * 2.7) + 0.37 * vnoise(p.xz * 23.0 + p.y * 36.0) + 0.15 * vnoise(p.xz * 53.0 + p.y * 22.0);
  float skinY = dot(skin, vec3(0.30, 0.55, 0.15));
  vec3 chalk = mix(vec3(0.34, 0.32, 0.24), vec3(0.61, 0.59, 0.49), smoothstep(0.18, 0.82, vRock.y * 0.64 + 0.22 * mottling + 0.14 * lee));
  chalk *= (0.44 + 0.72 * (skinY / 0.36)) * (0.58 + 0.51 * grain);
  vec3 ferric = vec3(0.27, 0.162, 0.065) * (0.57 + 1.15 * grain);
  float stain = smoothstep(0.35, 0.70, mottling) * mix(0.54, 0.21, lee) + 0.31 * (1.0 - lee);
  float fineSinter = smoothstep(0.48, 0.71, mottling + 0.34 * (grain - 0.5)) * lee;
  chalk = mix(chalk, vec3(0.60, 0.57, 0.46) * (0.54 + 0.72 * grain), 0.36 * fineSinter);
  float fissure = 1.0 - smoothstep(0.016, 0.063, abs(vnoise(p.xz * 11.2 + vec2(p.y * 8.0, p.y * 19.0)) - 0.55));
  chalk = mix(chalk, ferric, stain);
  float visibleGrain = 1.0 - smoothstep(-7.9, -5.65, gLod);
  if (visibleGrain > 0.0) {
    vec2 at = p.xz + vec2(0.64, 0.88) * p.y;
    at = vec2(at.x + 0.49 * at.y, at.y - 0.49 * at.x) * 63.0;
    vec2 grit = grainEdge(at);
    float grainMask = (1.0 - smoothstep(0.12, 0.28 + 0.09 * fw, grit.x)) * visibleGrain;
    float leeGrit = smoothstep(0.22, 0.64, mottling + 0.22 * grain) * grainMask;
    vec3 sand = mix(vec3(0.29, 0.26, 0.18), vec3(0.71, 0.66, 0.54), smoothstep(0.22, 0.79, grit.y));
    chalk = mix(chalk, sand, 0.58 * leeGrit);
    cavity = max(cavity, grainMask * (1.0 - smoothstep(0.04, 0.21, grit.y)) * 0.48);
  }
  chalk *= (1.0 - 0.59 * cavity) * (1.0 - 0.27 * fissure * (1.0 - 0.70 * fw));
  float open = clamp((0.42 + 0.58 * lee) * (1.0 - 0.56 * cavity) * (0.57 + 0.43 * vRock.z), 0.1, 1.0);
  float wet = (1.0 - smoothstep(0.006, 0.054, vRock.x + 0.017 * (mottling - 0.5))) * (0.4 + 0.6 * mottling);
  vec3 c = rigShade(p, n, v, chalk * (1.0 - 0.17 * wet), mix(0.93, 0.72, wet), open);
  c += 0.11 * wet * rigGlint(p, n, v, 0.5);
  if (beyondNear(p)) discard;
  gl_FragColor = vec4(rigOut(c), 1.0);
}`;

type Stone = {
  /** The measured frame of the bones, metres, u along the spine and w toward dry ground. */
  u: number; w: number; span: number; width: number;
  /** The split face is larger and lower on the wet side of each stone. */
  y: number; turn: number; tint: number; shape: number;
};
const SUPPORTS: Stone[] = [
  { u: -2.24, w: -0.13, span: 0.29, width: 0.21, y: 0.042, turn: 0.12, tint: 0.55, shape: 7 },
  { u: -1.84, w: 0.58, span: 0.39, width: 0.30, y: 0.062, turn: 0.42, tint: 0.68, shape: 8 },
  { u: -1.34, w: -0.23, span: 0.31, width: 0.25, y: 0.059, turn: -0.24, tint: 0.47, shape: 9 },
  { u: -0.48, w: -0.42, span: 0.28, width: 0.21, y: 0.075, turn: 0.25, tint: 0.68, shape: 11 },
  { u: -0.12, w: 0.70, span: 0.45, width: 0.32, y: 0.043, turn: -0.16, tint: 0.42, shape: 12 },
  { u: 0.74, w: -0.35, span: 0.45, width: 0.24, y: 0.081, turn: -0.09, tint: 0.71, shape: 13 },
  { u: 1.34, w: -0.14, span: 0.34, width: 0.29, y: 0.059, turn: -0.32, tint: 0.66, shape: 14 },
  { u: 2.06, w: -0.36, span: 0.29, width: 0.17, y: 0.059, turn: -0.38, tint: 0.67, shape: 17 },
  { u: 2.54, w: 0.03, span: 0.18, width: 0.12, y: 0.031, turn: 0.33, tint: 0.53, shape: 21 },
];
const BED: Stone[] = [
  { u: -1.71, w: 0.51, span: 0.58, width: 0.34, y: 0.021, turn: 0.21, tint: 0.60, shape: 33 },
  { u: -0.50, w: 0.18, span: 0.52, width: 0.36, y: 0.021, turn: -0.32, tint: 0.66, shape: 34 },
  { u: 0.37, w: 0.49, span: 0.55, width: 0.31, y: 0.023, turn: 0.33, tint: 0.61, shape: 35 },
  { u: 1.46, w: 0.14, span: 0.59, width: 0.35, y: 0.021, turn: -0.41, tint: 0.54, shape: 40 },
  { u: 2.23, w: 0.11, span: 0.27, width: 0.16, y: 0.012, turn: 0.36, tint: 0.51, shape: 42 },
];

const hash = (i: number, s: number): number => {
  const q = Math.sin(67.17 * i + 129.71 * s) * 43758.5453;
  return q - Math.floor(q);
};
const RINGS = [0.84, 1, 0.96, 0.84, 0.74, 0.59, 0.44, 0.3, 0.15];
const FALL = [0, 0.12, 0.42, 0.77, 0.83, 0.88, 0.93, 0.97, 0.99];

/** Worn oolitic blocks rise through low eroded crusts, apart from the lake's analytic lip. */
export function dryMineralGeometry(): THREE.BufferGeometry {
  const seat = bonesSeat();
  const m = (u: number, w: number): [number, number] => [seat.x + u * seat.along[0] + w * seat.toCamera[0], seat.z + u * seat.along[1] + w * seat.toCamera[1]];
  const fromLip = (x: number, z: number): number => Math.hypot(x, z) - lipAt(Math.atan2(x, -z));
  const pos: number[] = [];
  const form: number[] = [];
  const index: number[] = [];
  const stones = [...BED, ...SUPPORTS];
  // Partly eroded fragments and granules break up what would otherwise be a row along the water.
  for (let i = 0; i < 108; i++) {
    const owner = SUPPORTS[Math.floor(hash(i, 2) * SUPPORTS.length)] as Stone;
    const a = hash(i, 3) * 2 * Math.PI;
    const r = 0.55 + 1.25 * hash(i, 4);
    const u = owner.u + Math.cos(a) * owner.span * r;
    const w = owner.w + Math.sin(a) * owner.width * r + 0.13 * hash(i, 8);
    const fringe = 1 - 0.43 * smooth(1.9, 2.8, u);
    const rad = (0.019 + 0.081 * hash(i, 5) ** 1.7) * fringe;
    if (fromLip(...m(u, w)) < 0.73 + 2.3 * rad) continue;
    stones.push({ u, w, span: rad, width: rad * (0.57 + 0.4 * hash(i, 6)), y: (0.009 + 0.034 * hash(i, 7) ** 1.6) * fringe, turn: a, tint: 0.22 + 0.61 * hash(i, 9), shape: 61 + i });
  }
  for (const s of stones) {
    const start = pos.length / 3;
    const cuts = s.span > 0.2 ? 43 : 11;
    const turn = s.turn;
    const yaw = s.shape * 0.28;
    const loops = s.span > 0.2 ? RINGS.length : 5;
    const facets = 5 + (s.shape % 3);
    const base = -0.026;
    const write = (u: number, w: number, h: number, open: number): void => {
      const uu = s.u + u * Math.cos(turn) - w * Math.sin(turn);
      let ww = s.w + u * Math.sin(turn) + w * Math.cos(turn);
      let [x, z] = m(uu, ww);
      // Keep the whole stone landward of the analytic lip. Only its protruding corners should need adjustment.
      for (let j = 0; j < 2; j++) {
        const dry = fromLip(x, z);
        if (dry > 1.14) break;
        ww += (1.17 - dry) / 1.6;
        [x, z] = m(uu, ww);
      }
      pos.push(x, Math.max(base, h), z);
      form.push(Math.max(base, h), s.tint, open);
    };
    for (let ring = 0; ring < loops; ring++) {
      const level = loops === RINGS.length ? ring : Math.min(RINGS.length - 1, ring * 2);
      const edge = RINGS[level] as number;
      const height = FALL[level] as number;
      for (let i = 0; i < cuts; i++) {
        const a = i * Math.PI * 2 / cuts;
        const ch = Math.cos(a);
        const sh = Math.sin(a);
        const k = (a + yaw) * facets / (2 * Math.PI);
        const polygon = Math.cos(Math.PI / facets) / Math.cos((k - Math.floor(k) - 0.5) * 2 * Math.PI / facets);
        const worn = polygon * (0.95 + 0.11 * Math.sin(3 * a + yaw) + 0.064 * Math.sin(5 * a - yaw) + 0.057 * Math.sin(7 * a + yaw * 2.3));
        const split = 1 - 0.31 * smooth(-0.34, 0.16, Math.cos(2.1 * a + yaw)) * smooth(0.31, 0.82, height);
        const scar = 0.78 + 0.27 * vnoise(ch * 2.7 + yaw, sh * 3.1 + ring * 0.43);
        const du = ch * edge * s.span * worn * split + 0.095 * s.span * height;
        const dw = sh * edge * s.width * worn * scar + 0.18 * s.width * height;
        const tilt = s.y * (0.13 * du / s.span - 0.17 * dw / s.width);
        const pore = smooth(0.47, 0.80, vnoise(du * 21.7 + yaw, dw * 25.4 - yaw)) * Math.min(s.y * 0.25, 0.021) * smooth(0, 0.9, height);
        const crev = smooth(0.40, 0.78, vnoise(du * 8.3 + yaw, dw * 11.3 + yaw)) * Math.min(s.y * 0.22, 0.016);
        const wear = (1 - smooth(0.41, 0.83, height)) * (vnoise(du * 36.0 + yaw, dw * 29.0 + yaw * 3.0) - 0.58) * 0.024;
        const h = base + height * (s.y - base + tilt) - pore - height * crev + wear;
        write(du, dw, h, 0.69 + 0.31 * scar - 0.45 * pore / 0.018);
      }
    }
    for (let ring = 0; ring < loops - 1; ring++) {
      for (let i = 0; i < cuts; i++) {
        const a = start + ring * cuts + i;
        const b = start + ring * cuts + (i + 1) % cuts;
        index.push(a, a + cuts, b, b, a + cuts, b + cuts);
      }
    }
    const centre = pos.length / 3;
    write(0.095 * s.span, 0.18 * s.width, 0.91 * s.y, 0.95);
    for (let i = 0; i < cuts; i++) {
      const ring = start + (loops - 1) * cuts;
      index.push(ring + i, centre, ring + (i + 1) % cuts);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('aRock', new THREE.Float32BufferAttribute(form, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

export function createDryMineral(ctx: Context, sheets: Record<string, THREE.IUniform>, depth: string): { mesh: THREE.Mesh; dispose: () => void } {
  const geometry = dryMineralGeometry();
  const material = new THREE.ShaderMaterial({
    uniforms: { ...ctx.rig.uniforms, tFace: sheets.tFace as THREE.IUniform, tFaceNh: sheets.tFaceNh as THREE.IUniform },
    vertexShader: VERT, fragmentShader: FRAG,
  });
  material.userData.depthFragment = depth;
  const mesh = new THREE.Mesh(geometry, material);
  return { mesh, dispose: () => { geometry.dispose(); material.dispose(); } };
}
