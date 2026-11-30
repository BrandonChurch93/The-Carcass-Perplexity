import * as THREE from 'three';
import { RIG_GLSL } from '../shared/glsl';

// The photographed left seep only. Separate masses of liquid lift from its uneven rim. Each
// carries its own delayed fold, and the drops sample the same rim at their instant of release.
const SIDES = 25;
const ROWS = 15;
const NUMBER = 8;
const DROPS = 13;
const TAU = Math.PI * 2;

const clamp = (x: number) => Math.max(0, Math.min(x, 1));
const smooth = (a: number, b: number, x: number) => {
  const y = clamp((x - a) / (b - a));
  return y * y * (3 - 2 * y);
};
const hash = (i: number) => {
  let n = Math.imul(i + 749, 0x9e3779b1);
  n = Math.imul(n ^ (n >>> 16), 0x85ebca6b);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
};

const sheets = Array.from({ length: NUMBER }, (_, i) => ({
  turn: TAU * (i + 0.40 * (hash(i + 7) - 0.5)) / NUMBER + 0.21,
  width: 0.32 + 0.18 * hash(i + 22),
  start: 0.061 + 0.134 * hash(i + 35),
  life: 0.282 + 0.186 * hash(i + 47),
  tall: 0.057 + 0.244 * hash(i + 68) ** 1.26,
  seek: 2 * hash(i + 81) - 1,
  seed: hash(i + 93),
}));

function surface(
  part: typeof sheets[number], across: number, height: number, age: number, point: THREE.Vector3,
): number {
  // The top curls on ahead of the base; as the web is stretched, low spans part before the higher fingers.
  const delay = 0.029 * across * part.seek + 0.021 * Math.sin(across * 2.1 + part.seed * TAU);
  const t = clamp((age - part.start - delay) / part.life);
  const roll = Math.pow(Math.sin(Math.PI * t), 1.22);
  const crest = Math.max(0, 1 - across * across);
  const shoulder = Math.pow(crest, 0.54 + 0.63 * part.seed) * (0.90 + 0.19 * Math.sin(across * 5.2 + part.seek * 2.9));
  const fold = Math.sin(across * 4.1 + height * 2.4 + part.seed * 11 + t * 2.2);
  const lap = 0.89 + 0.14 * Math.sin(across * 7.2 + part.seed * 19 - t * 3.0);
  const a = part.turn + across * part.width * (1 - 0.29 * height)
    + height * height * (0.22 * part.seek + 0.061 * fold);
  const shove = roll * Math.sin(Math.PI * Math.min(height / 0.56, 1));
  const r = 0.262 + 0.174 * t + 0.043 * across * part.seek
    + height * (0.044 + 0.092 * t) + roll * height * (0.052 * fold + 0.039 * shoulder)
    - 0.095 * roll * height ** 4 * (0.3 + 0.7 * shoulder)
    + 0.019 * roll * Math.sin(height * 7.5 + across * 3.2 + part.seed * 9) * height
    - 0.055 * shove * (0.7 + 0.3 * fold);
  const y = -0.006 + roll * (0.025 + part.tall * shoulder) * lap * height
    + 0.025 * roll * fold * Math.sin(height * Math.PI) + 0.049 * shove * (0.55 + 0.45 * fold);
  point.set(Math.cos(a) * r, y, Math.sin(a) * r);
  return t;
}

const FILM_VERTEX = /* glsl */ `
attribute vec4 aFilm;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec4 vFilm;
void main() {
  vec4 p = modelMatrix * vec4(position, 1.0);
  vWorld = p.xyz;
  vNormal = mat3(modelMatrix) * normal;
  vFilm = aFilm;
  gl_Position = projectionMatrix * viewMatrix * p;
}`;

const FILM_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D tGrain;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec4 vFilm;
${RIG_GLSL}
void main() {
  vec3 dx = dFdx(vWorld);
  vec3 dy = dFdy(vWorld);
  vec3 v = normalize(cameraPosition - vWorld);
  vec3 face = cross(dx, dy);
  vec3 patchNormal = face * inversesqrt(max(1e-20, dot(face, face)));
  vec3 smoothNormal = normalize(vNormal + vec3(0.0, 1e-7, 0.0));
  if (dot(patchNormal, smoothNormal) < 0.0) smoothNormal = -smoothNormal;
  vec3 n = normalize(mix(smoothNormal, patchNormal, 0.15));
  if (dot(n, v) < 0.0) n = -n;
  float edge = vFilm.x;
  float high = vFilm.y;
  float age = vFilm.z;
  float own = vFilm.w;
  vec2 uv = vec2(edge * 1.82 + own * 14.0, high * 1.23 + own * 9.0);
  vec2 txSize = vec2(textureSize(tGrain, 0));
  vec2 gx = dFdx(uv) * txSize;
  vec2 gy = dFdy(uv) * txSize;
  float level = 0.5 * log2(max(1.0, max(dot(gx, gx), dot(gy, gy))));
  vec4 g = textureLod(tGrain, uv, level);
  vec4 fine = textureLod(tGrain, uv * vec2(3.7, 4.1) + 0.13, level + 1.96);
  // Webs puncture before the curled lip: the material coordinates move with the fold, not the camera.
  float lip = smoothstep(0.91, 0.985, high + (g.r - 0.5) * 0.098);
  float strain = smoothstep(0.38, 0.81, age) * smoothstep(0.25, 0.77, high);
  float hole = smoothstep(0.45, 0.60, 0.69 * g.r + 0.31 * fine.g + 0.39 * strain - 0.16);
  float tether = smoothstep(0.77, 0.98, abs(edge) + 0.10 * (g.g - 0.5));
  float cover = (1.0 - tether) * (1.0 - hole * (1.0 - lip))
    * smoothstep(0.012, 0.092, high) * smoothstep(0.007, 0.11, age)
    * (1.0 - smoothstep(0.72, 0.992, age)) * smoothstep(0.0, 0.018, vWorld.y);
  if (cover < 0.004) discard;
  n = normalize(n + (fine.rgb - 0.5) * (0.065 + 0.14 * lip));
  float nv = clamp(dot(n, v), 0.0, 1.0);
  float graze = 1.0 - nv;
  float fres = 0.020 + mix(0.19, 0.53, lip) * pow(graze, 4.0);
  vec3 ray = reflect(-v, n);
  float open = skyOpen(vWorld);
  vec3 sky = skyRadiance(normalize(vec3(ray.x, max(ray.y, 0.0) + 0.024, ray.z)));
  vec3 light = mix(vec3(0.054, 0.021, 0.016) * uSkyZenith, sky, smoothstep(-0.08, 0.18, ray.y));
  light *= mix(vec3(0.91, 0.52, 0.46), vec3(1.0, 0.93, 0.89), lip);
  float pane = max(dot(ray, vec3(0.5075, 0.8374, 0.2030)), 0.0);
  float glean = smoothstep(0.956, 0.999, pane) * smoothstep(0.31, 0.69, g.r * 0.62 + fine.g * 0.38);
  light += uSkyZenith * (0.34 + 1.71 * lip) * glean * glean;
  float foot = 1.0 - smoothstep(0.11, 0.68, high + 0.15 * (g.r - 0.5));
  float thick = (0.10 + 0.49 * foot + 0.20 * lip) * (0.43 + 0.77 * g.g);
  vec3 through = exp(-vec3(0.90, 2.50, 2.96) * thick / max(nv, 0.28));
  float alpha = 1.0 - dot(through, vec3(0.22, 0.69, 0.09)) * (1.0 - fres);
  vec3 above = skyIrradiance(vec3(0.0, 1.0, 0.0)) * open / 3.14159;
  vec3 colour = mix(vec3(0.079, 0.022, 0.015), vec3(0.052, 0.009, 0.006), foot) * above;
  vec3 lit = colour * (1.0 - through) + light * fres;
  // Air drawn into the uneven lip scatters a little of the zenith, even where the web turns away from it.
  float glint = lip * smoothstep(0.31, 0.72, 0.57 * g.r + 0.43 * fine.b) * pow(graze, 2.0);
  lit += uSkyZenith * vec3(0.40, 0.33, 0.30) * glint * open;
  // Small pockets of trapped air on the thick fold. They scatter in clumps before the liquid falls back.
  float pockets = smoothstep(0.52, 0.73, 0.49 * fine.r + 0.51 * g.b) * foot * smoothstep(0.04, 0.24, high);
  lit += vec3(0.29, 0.229, 0.19) * above * pockets;
  gl_FragColor = vec4(rigOut(lit) * cover, cover * alpha);
}`;

const BEAD_VERTEX = /* glsl */ `
varying vec3 vWorld;
varying vec3 vNorm;
void main() {
  vec4 p = modelMatrix * instanceMatrix * vec4(position, 1.0);
  mat3 m = mat3(instanceMatrix);
  vNorm = normalize(m[0] * (normal.x / max(dot(m[0], m[0]), 1e-10)) +
    m[1] * (normal.y / max(dot(m[1], m[1]), 1e-10)) + m[2] * (normal.z / max(dot(m[2], m[2]), 1e-10)));
  vWorld = p.xyz;
  gl_Position = projectionMatrix * viewMatrix * p;
}`;

const BEAD_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vWorld;
varying vec3 vNorm;
${RIG_GLSL}
void main() {
  vec3 n = normalize(vNorm);
  vec3 v = normalize(cameraPosition - vWorld);
  vec3 ray = reflect(-v, n);
  float nv = clamp(dot(n, v), 0.0, 1.0);
  float open = skyOpen(vWorld);
  float front = smoothstep(0.925, 0.997, dot(ray, vec3(0.5075, 0.8374, 0.2030)));
  vec3 through = vec3(0.108, 0.022, 0.014) * skyIrradiance(n) * (open / 3.14159);
  vec3 light = skyRadiance(normalize(vec3(ray.x, abs(ray.y) + 0.024, ray.z)));
  gl_FragColor = vec4(rigOut(through + light * (vec3(1.0, 0.82, 0.78) * (0.015 + 0.15 * pow(1.0 - nv, 5.0)) + 0.75 * front * front)), 1.0);
}`;

export function createSmallSplash(uniforms: Record<string, THREE.IUniform>, x: number, z: number) {
  const vertices = NUMBER * (SIDES + 1) * (ROWS + 1);
  const positions = new THREE.BufferAttribute(new Float32Array(vertices * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const life = new THREE.BufferAttribute(new Float32Array(vertices * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const filmGeometry = new THREE.BufferGeometry();
  filmGeometry.setAttribute('position', positions);
  filmGeometry.setAttribute('aFilm', life);
  const index: number[] = [];
  for (let k = 0; k < NUMBER; k++) {
    for (let j = 0; j < ROWS; j++) {
      for (let i = 0; i < SIDES; i++) {
        const a = (k * (ROWS + 1) + j) * (SIDES + 1) + i;
        const b = a + SIDES + 1;
        index.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  filmGeometry.setIndex(index);
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader: FILM_VERTEX, fragmentShader: FILM_FRAGMENT, side: THREE.DoubleSide,
    forceSinglePass: true, transparent: true, depthWrite: false, toneMapped: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  const film = new THREE.Mesh(filmGeometry, material);
  film.frustumCulled = false;
  film.renderOrder = 1;
  const beadGeometry = new THREE.SphereGeometry(1, 10, 7);
  const beadMaterial = new THREE.ShaderMaterial({
    uniforms, vertexShader: BEAD_VERTEX, fragmentShader: BEAD_FRAGMENT, toneMapped: false,
  });
  const dropMesh = new THREE.InstancedMesh(beadGeometry, beadMaterial, NUMBER * DROPS);
  dropMesh.frustumCulled = false;
  dropMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const group = new THREE.Group();
  group.add(film, dropMesh);
  group.visible = false;

  const p = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion();
  const m = new THREE.Matrix4();
  const scale = new THREE.Vector3();
  const spray = sheets.flatMap((part, k) => Array.from({ length: DROPS }, (_, i) => {
    const j = k * DROPS + i;
    const edge = 1.64 * (hash(j + 178) - 0.5);
    const fan = hash(j + 259);
    const fling = part.start + (0.36 + 0.35 * fan) * part.life;
    surface(part, edge, 0.91 + 0.09 * hash(j + 452), fling, p);
    const theta = Math.atan2(p.z, p.x) + 0.74 * (hash(j + 528) - 0.5);
    const hvel = 0.27 + 1.36 * hash(j + 632) ** 1.6;
    const vvel = 0.34 + 1.91 * hash(j + 818) ** 1.85;
    return {
      t: fling, x: p.x + x, y: p.y, z: p.z + z,
      vx: Math.cos(theta) * hvel, vy: vvel, vz: Math.sin(theta) * hvel,
      r: 0.0017 + 0.0105 * hash(j + 937) ** 4.1,
    };
  }));

  return {
    group,
    setAge(age: number): void {
      group.visible = age > 0.015 && age < 0.92;
      if (!group.visible) return;
      let draw = 0;
      let vertex = 0;
      for (const part of sheets) {
        for (let j = 0; j <= ROWS; j++) {
          for (let i = 0; i <= SIDES; i++, vertex++) {
            const a = 2 * i / SIDES - 1;
            const h = j / ROWS;
            const u = surface(part, a, h, age, p);
            positions.setXYZ(vertex, p.x + x, p.y, p.z + z);
            life.setXYZW(vertex, a, h, u, part.seed);
          }
        }
      }
      for (const drop of spray) {
        const t = age - drop.t;
        if (t < 0) continue;
        const y = drop.y + drop.vy * t - 4.905 * t * t;
        if (y <= drop.r * -0.6) continue;
        p.set(drop.x + drop.vx * t, y, drop.z + drop.vz * t);
        direction.set(drop.vx, drop.vy - 9.81 * t, drop.vz);
        const speed = direction.length();
        q.setFromUnitVectors(up, direction.divideScalar(speed || 1));
        scale.set(drop.r, drop.r * (1 + 0.12 * speed), drop.r);
        m.compose(p, q, scale);
        dropMesh.setMatrixAt(draw++, m);
      }
      dropMesh.count = draw;
      dropMesh.instanceMatrix.needsUpdate = true;
      positions.needsUpdate = true;
      life.needsUpdate = true;
      filmGeometry.computeVertexNormals();
      film.visible = age < 0.68;
    },
    dispose(): void {
      filmGeometry.dispose();
      beadGeometry.dispose();
      beadMaterial.dispose();
      material.dispose();
    },
  };
}
