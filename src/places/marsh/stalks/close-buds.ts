import * as THREE from 'three';
import type { Context } from '../shared/context';
import { NOISE_GLSL, RIG_GLSL } from '../shared/glsl';
import { lineAt, type Wild } from './stands';

/** A sealed head shares the centreline of the trunk that carries it. */
export interface ClosedBud {
  stem: Wild;
  length: number;
  azimuth: number;
}

const VERTEX = /* glsl */ `
attribute vec3 aHusk;
attribute vec4 aBract;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vHusk;
varying vec4 vBract;
void main() {
  vWorld = position;
  vNormal = normal;
  vHusk = aHusk;
  vBract = aBract;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vHusk;
varying vec4 vBract;
${NOISE_GLSL}
${RIG_GLSL}
void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(cameraPosition - vWorld);
  vec3 husk = vHusk * vec3(1.0, 0.42, 1.0);
  float brush = vnoise3(husk * vec3(11.0, 4.0, 11.0) + vBract.w * 14.0);
  float run = vnoise3(husk * vec3(5.0, 7.0, 5.0) + vBract.w * 27.0);
  float pore = vnoise3(husk * vec3(47.0, 22.0, 47.0) + vBract.w * 7.0);
  float fibre = vnoise3(husk * vec3(36.0, 5.0, 36.0) + vBract.w * 16.0 + 0.65 * brush);
  float ridge = vBract.x * smoothstep(0.3, 0.8, brush * 0.60 + run * 0.40);
  float damp = smoothstep(0.41, 0.79, run * 0.60 + brush * 0.28 + pore * 0.12);
  float thin = vBract.x * smoothstep(0.33, 0.98, vBract.y);
  vec3 wine = mix(vec3(0.060, 0.010, 0.009), vec3(0.165, 0.034, 0.022), brush * 0.57 + 0.25 * vBract.w + 0.18 * run);
  wine = mix(wine, vec3(0.120, 0.048, 0.027), min(vBract.z, 1.0) * (0.46 + 0.38 * brush));
  wine *= (0.69 + 0.36 * fibre) * (0.87 + 0.23 * pore) * (1.0 - 0.20 * damp);
  wine += ridge * vec3(0.039, 0.016, 0.012);
  float root = smoothstep(-0.11, 0.48, vHusk.y);
  float occ = mix(0.51, 0.98, root) * mix(0.83, 1.0, smoothstep(0.04, 0.84, vBract.y));
  float mineral = smoothstep(0.71, 0.91, pore) * smoothstep(0.52, 0.83, brush) * (0.25 + 0.75 * ridge);
  wine += mineral * vec3(0.42, 0.30, 0.24);
  float collar = smoothstep(1.1, 1.8, vBract.z);
  float chips = vnoise3(vHusk * vec3(83.0, 79.0, 83.0) + 31.0 * vBract.w);
  float cracked = vnoise3(vHusk * vec3(19.0, 19.0, 19.0) + 13.0 * vBract.w);
  float lip = 1.0 - smoothstep(0.035, 0.16, abs(vHusk.y + 0.048 + 0.11 * (cracked - 0.5)));
  float nearRind = smoothstep(0.36, 0.74, 0.60 * cracked + 0.24 * pore + 0.16 * lip);
  vec3 oldFibre = mix(vec3(0.058, 0.026, 0.014), vec3(0.146, 0.074, 0.039), brush * 0.29 + 0.27 * fibre + 0.44 * cracked);
  vec3 rind = mix(oldFibre, vec3(0.32, 0.25, 0.20), nearRind * (0.24 + 0.47 * lip + 0.16 * chips));
  rind *= (0.75 + 0.47 * chips) * (0.86 + 0.25 * pore);
  wine = mix(wine, oldFibre, (1.0 - smoothstep(-0.04, 0.14, vHusk.y)) * 0.84);
  wine = mix(wine, rind, collar);
  float rough = mix(0.92, 0.54, damp * (0.35 + 0.55 * fibre + 0.10 * ridge));
  vec3 c = rigShade(vWorld, n, v, wine, mix(rough, 0.90 - 0.25 * damp, collar), mix(occ, 0.74 + 0.13 * nearRind, collar));
  c += wine * vec3(1.0, 0.43, 0.33) * skyIrradiance(-n) * (0.11 * thin * occ / 3.14159);
  gl_FragColor = vec4(rigOut(c), 1.0);
}`;

const lerp = THREE.MathUtils.lerp;
const ramp = THREE.MathUtils.smoothstep;
const tau = Math.PI * 2;

export function closedBudMesh(ctx: Context, buds: readonly ClosedBud[]): THREE.Mesh {
  const p: number[] = [];
  const local: number[] = [];
  const seams: number[] = [];
  const ix: number[] = [];

  for (const { stem, length, azimuth } of buds) {
    const { R, seed } = stem;
    const end = new THREE.Vector3(...lineAt(stem, 1));
    const axis = end.clone().sub(new THREE.Vector3(...lineAt(stem, 0.97))).normalize();
    const u = new THREE.Vector3(Math.cos(azimuth), 0, Math.sin(azimuth));
    u.addScaledVector(axis, -u.dot(axis)).normalize();
    const v = new THREE.Vector3().crossVectors(axis, u);
    const h = length * 0.276;
    const phase = seed * 54.7;
    const radius = (s: number): number => {
      const t = THREE.MathUtils.clamp(s, 0, 1);
      const hilt = lerp(0.14, 1.0, ramp(s, -0.24, 0.11));
      return Math.max(0.009, (0.50 + 1.46 * t) * Math.pow(1 - t, 0.65) * hilt);
    };
    const point = (a: number, s: number, extra: number, curl: number, press: number, dry: number, tint: number): void => {
      const t = Math.max(0, s);
      const rib = 0.5 + 0.5 * Math.sin(9 * a + phase + 1.6 * t + 0.46 * Math.sin(3 * a + 5 * t));
      const flute = 0.092 * (Math.pow(rib, 3) - 0.30) * ramp(t, 0.04, 0.25) * (1 - 0.82 * ramp(t, 0.73, 1));
      const r = radius(s) * (1.0 + 0.13 * Math.sin(a + phase) + 0.072 * Math.sin(3 * a + phase * 0.41 + 3 * t) + flute) + extra;
      const rx = r * Math.cos(a);
      const ry = r * Math.sin(a);
      const dx = rx + 1.23 * t * t;
      const dy = ry + 0.21 * t * t * Math.sin(phase);
      p.push(
        end.x + axis.x * (h * s - 0.24 * R) + (u.x * dx + v.x * dy) * R,
        end.y + axis.y * (h * s - 0.24 * R) + (u.y * dx + v.y * dy) * R,
        end.z + axis.z * (h * s - 0.24 * R) + (u.z * dx + v.z * dy) * R,
      );
      local.push(rx + 2.0 * seed, s, ry - 3.0 * seed);
      seams.push(curl, press, dry, tint);
    };
    // The inside of every overlap is a continuous closed volume.
    const core = p.length / 3;
    const coreRows = 31;
    const around = 64;
    for (let j = 0; j <= coreRows; j++) {
      const s = lerp(-0.21, 1, j / coreRows);
      for (let i = 0; i < around; i++) point((i / around) * tau, s, 0, 0, 0.42, 0, seed);
      if (j < coreRows) for (let i = 0; i < around; i++) {
        const a = core + j * around + i;
        const b = core + j * around + ((i + 1) % around);
        ix.push(a, b, a + around, b, b + around, a + around);
      }
    }
    const top = p.length / 3;
    point(0, 1.003, -0.009, 0, 0.64, 0, seed);
    const ring = core + coreRows * around;
    for (let i = 0; i < around; i++) ix.push(ring + i, ring + ((i + 1) % around), top);

    // The outer sheath starts inside the trunk and follows the wet bark up to the bracts.
    // Unequal scales lie into the husk rather than ending at a level cut across its foot.
    const collars = 7;
    for (let k = 0; k < collars; k++) {
      const mold = 0.5 + 0.5 * Math.sin(k * 31.37 + phase);
      const hue = 0.5 + 0.5 * Math.sin(k * 23.41 + phase * 0.72);
      const a0 = (k / collars) * tau + 0.17 * (hue - 0.5) + phase;
      const start = p.length / 3;
      const rows = 16;
      const sides = 9;
      for (let j = 0; j <= rows; j++) {
        const t = j / rows;
        for (let i = 0; i <= sides; i++) {
          const f = (2 * i) / sides - 1;
          const wedge = (1.0 - f * f);
          const rag = Math.sin(11 * f + phase + 5 * k) * 0.012 + Math.sin(27 * f - 3 * k) * 0.008;
          const s = lerp(-0.40 + 0.18 * mold, 0.09 + 0.15 * hue, t) - 0.075 * t * t * Math.abs(f) + rag;
          const a = a0 + (0.80 - 0.47 * ramp(t, 0.24, 1.0)) * f + 0.14 * t * t * (hue - 0.5);
          const shoulder = ramp(t, 0.04, 0.52) * (1.0 - ramp(t, 0.51, 0.98));
          const outside = lerp(0.48, radius(s) + 0.015, ramp(t, 0.31, 0.95));
          point(a, s, outside - radius(s) + shoulder * (0.10 + 0.20 * wedge + 0.085 * mold - 0.06 * Math.max(0, f) + 0.64 * rag), shoulder * wedge, t, 2, hue);
        }
        if (j >= rows) continue;
        for (let i = 0; i < sides; i++) {
          const a = start + j * (sides + 1) + i;
          const d = a + sides + 1;
          ix.push(a, a + 1, d, a + 1, d + 1, d);
        }
      }
    }

    const bracts = 8;
    for (let k = 0; k < bracts + 3; k++) {
      const dry = k >= bracts;
      const mold = 0.5 + 0.5 * Math.sin(k * 39.43 + phase);
      const hue = 0.5 + 0.5 * Math.sin(k * 19.21 + phase * 0.63);
      const turn = phase + (dry ? (k - bracts) / 3 : k / bracts) * tau + 0.25 * (mold - 0.5);
      const foot = dry ? lerp(-0.19, -0.11, hue) : lerp(-0.16, 0.015, mold);
      const finish = dry ? lerp(0.26, 0.44, mold) : lerp(0.82, 1.010, hue);
      const sweep = lerp(0.12, 0.36, mold);
      const half = dry ? lerp(0.26, 0.54, hue) : lerp(0.62, 0.81, hue);
      const row = 26;
      const side = 12;
      const first = p.length / 3;
      for (let j = 0; j <= row; j++) {
        const t = j / row;
        const width = (0.79 + 0.21 * ramp(t, 0.0, 0.35)) * lerp(1.0, 0.075, ramp(t, 0.46, 1.0));
        for (let i = 0; i <= side; i++) {
          const f = (2 * i) / side - 1;
          const s = lerp(foot, finish, t) - 0.085 * Math.pow(Math.abs(f), 1.7) * t * t;
          const a = turn + sweep * t * t + half * width * f + 0.05 * Math.sin(13 * t + hue * 5.0) * f;
          const bed = ramp(t, 0, 0.18);
          const bury = ramp(t, 0.90, 1.0);
          const lip = ramp(f, 0.0, 1.0) * (0.65 + 0.35 * Math.sin(t * 13 + mold * 16));
          const swell = (0.061 + 0.063 * lip + 0.026 * (1 - f * f)) * bed * (1.0 - 0.83 * bury);
          const under = 0.066 * (1 - bed) + 0.067 * ramp(-f, 0.30, 1.0);
          point(a, s, swell - under + (dry ? 0.058 * bed : 0), lip * bed * (1 - bury), bed, dry ? 1 : 0, hue);
        }
        if (j >= row) continue;
        for (let i = 0; i < side; i++) {
          const a = first + j * (side + 1) + i;
          const d = a + side + 1;
          ix.push(a, a + 1, d, a + 1, d + 1, d);
        }
      }
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('aHusk', new THREE.Float32BufferAttribute(local, 3));
  g.setAttribute('aBract', new THREE.Float32BufferAttribute(seams, 4));
  g.setIndex(ix);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { ...ctx.rig.uniforms },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
  }));
}
