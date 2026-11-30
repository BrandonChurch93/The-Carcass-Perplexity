// The close feeder's catch. The opaque body and the clear films are separate:
// the films must not order or occlude the silhouette of the catch.
import * as THREE from 'three';
import { NOISE_GLSL, RIG_GLSL } from '../shared/glsl';
import type { Spray } from '../sea/spray';
import type { TuftPull } from './body';

type Point = [number, number, number];
type Uniforms = Record<string, THREE.IUniform>;
const clamp = (x: number): number => Math.max(0, Math.min(1, x));
const ramp = (a: number, b: number, t: number): number => {
  const v = clamp((t - a) / (b - a));
  return v * v * (3 - 2 * v);
};
const pulse = (a: number, b: number, c: number, d: number, t: number): number => ramp(a, b, t) * (1 - ramp(c, d, t));
const lerp = (a: number, b: number, v: number): number => a + (b - a) * v;
const seed = (n: number): number => {
  const h = Math.sin(1.47 + n * 93.819) * 19751.761;
  return h - Math.floor(h);
};
const GRIP_X = 0.036;
const GRIP_Y = -0.047;
const GRIP_NEAR = 0.040;
const WRAP = [
  [[-0.108, 0.020, 0.048], [-0.058, -0.005, 0.067], [-0.014, -0.029, 0.073]],
  [[-0.112, -0.117, 0.019], [-0.062, -0.100, 0.048], [-0.012, -0.084, 0.066]],
] as const;
const RELEASE = 0.225;
const PREY_RINGS = 39;
const PREY_SIDES = 12;
const DOWN = 16;
const ACROSS = 8;
const TAU = Math.PI * 2;
const point = (): Point => [0, 0, 0];

// Hard shell plates articulate at unlike intervals. The neck under the two
// gripping strands is smooth; the short terminal plates follow a soft taper.
const HINGES = [0.172, 0.290, 0.438, 0.561, 0.670, 0.765, 0.851, 0.928, 1.020];
function hingeAt(s: number): number {
  for (let j = 1; j < HINGES.length; j++) {
    const a = HINGES[j - 1] as number;
    const b = HINGES[j] as number;
    if (s < b || j === HINGES.length - 1) return j - 1 + (s - a) / (b - a);
  }
  return 0;
}
const round = (t: number): number => Math.sqrt(clamp(t) * (2 - clamp(t)));

const VERTEX = /* glsl */ `
attribute vec3 aSkin;
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vSkin;
void main() {
  vWorld = position;
  vN = normal;
  vSkin = aSkin;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const PREY = /* glsl */ `
precision highp float;
${NOISE_GLSL}
${RIG_GLSL}
uniform float uPool;
uniform float uShellForm;
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vSkin;
void main() {
  float r = vSkin.x;
  float s = vSkin.y;
  float groove = pow(0.5 + 0.5 * cos(6.283 * vSkin.z + 0.16 * sin(r * 6.283)), 5.0);
  float grain = vnoise(vec2(r * 9.0 + 8.1, s * 28.0));
  float worn = vnoise(vec2(r * 4.0 + 1.2, s * 14.0));
  float belly = 0.5 + 0.5 * sin(r * 6.283 + 0.4);
  vec3 ochre = mix(vec3(0.16, 0.070, 0.036), vec3(0.32, 0.155, 0.087), belly);
  vec3 clay = vec3(0.089, 0.055, 0.035);
  vec3 shell = mix(clay, ochre, smoothstep(0.07, 0.29, s));
  shell *= (0.88 + 0.22 * grain) * (1.0 - 0.22 * groove * smoothstep(0.09, 0.22, s));
  vec3 n = normalize(vN);
  vec3 view = normalize(cameraPosition - vWorld);
  float rough = 0.20 + 0.19 * worn;
  float film = 0.0;
  if (uShellForm > 0.0) {
    // Exposed laminae catch water; the seams and the underside stay darker.
    float band = 0.5 + 0.5 * sin(r * 6.283 + s * 6.0);
    float fringe = smoothstep(0.10, 0.30, s) * (1.0 - 0.55 * smoothstep(0.70, 0.96, s));
    float ridges = (1.0 - groove) * fringe;
    vec3 plate = mix(vec3(0.18, 0.074, 0.048), vec3(0.365, 0.177, 0.124), 0.22 + 0.56 * band + 0.14 * grain);
    vec3 collar = mix(vec3(0.078, 0.058, 0.043), vec3(0.143, 0.112, 0.081), grain);
    shell = mix(shell, mix(collar, plate, smoothstep(0.11, 0.32, s)) * (0.76 + 0.24 * ridges + 0.10 * worn), uShellForm);
    float drops = vnoise(vec2(r * 11.0 + 4.6, s * 23.0));
    film = uShellForm * smoothstep(0.39, 0.71, 0.72 * drops + 0.28 * band)
      * (0.34 + 0.66 * ridges) * smoothstep(-0.15, 0.42, n.y + 0.15 * band);
    rough = mix(rough, 0.163, film);
  }
  vec3 lit = rigShade(vWorld, n, view, shell, rough, 1.0);
  if (film > 0.0) {
    vec3 reflected = reflect(-view, n);
    float grazing = pow(1.0 - clamp(dot(n, view), 0.0, 1.0), 3.0);
    float opening = weatherAperture(reflected, 0.42);
    lit += skyRadiance(reflected) * film * (0.026 + 0.066 * grazing + 0.056 * opening);
  }
  if (vWorld.y < uPool + 0.009) discard;
  gl_FragColor = vec4(rigOut(lit), 1.0);
}`;

const FILM = /* glsl */ `
precision highp float;
${NOISE_GLSL}
${RIG_GLSL}
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vSkin;
void main() {
  vec3 crossAt = cross(dFdx(vWorld), dFdy(vWorld));
  float u = vSkin.x;
  float v = vSkin.y;
  // Zero before the lift, then an asymmetric slit grows out from the thinnest part.
  float split = clamp(vN.y, 0.0, 1.0);
  float phase = vN.z;
  float fold = vnoise(vec2(3.7 * u + phase * 4.1, 3.0 * v - phase * 11.0));
  float lips = (0.12 + 0.27 * sin(u * 4.1 + phase * 2.3)) * (1.0 - split);
  float seam = abs(v - (0.46 + lips));
  float hole = (seam - 0.56 * split * (0.78 + 0.28 * fold)) + 0.47 * pow(abs(u), 2.5) * split * (1.0 - split);
  float torn = mix(1.0, smoothstep(-0.028, 0.011, hole), smoothstep(0.0, 0.12, split));
  float rim = exp(-78.0 * abs(hole - 0.016)) * smoothstep(0.02, 0.19, split);
  float strand = pow(0.5 + 0.5 * sin(u * 17.0 + 8.0 * fold), 6.0);
  float edgeAt = abs(u) + 0.11 * fold;
  float edge = 1.0 - smoothstep(0.70, 0.98, edgeAt);
  float bead = smoothstep(0.73, 0.87, edgeAt) * (1.0 - smoothstep(0.87, 0.97, edgeAt)) * (0.45 + 0.55 * fold);
  float lace = smoothstep(0.27, 0.44, fold + (0.30 * abs(2.0 * v - 1.0) + 0.15 * strand));
  float cover = max(edge * lace, 0.80 * bead) * torn * vSkin.z * (1.0 - uSolo);
  vec3 view = normalize(cameraPosition - vWorld);
  vec3 n = dot(crossAt, crossAt) > 1e-18 ? normalize(crossAt) : view;
  n *= dot(n, view) < 0.0 ? -1.0 : 1.0;
  vec3 reflected = reflect(-view, n);
  reflected.y = abs(reflected.y);
  float glance = pow(1.0 - clamp(dot(n, view), 0.0, 1.0), 3.0);
  vec3 sky = skyRadiance(reflected);
  vec3 froth = skyIrradiance(vec3(0.0, 1.0, 0.0)) / 3.14159;
  float thick = clamp(0.12 + 0.27 * glance + 0.42 * rim + 0.39 * bead + 0.28 * strand, 0.0, 0.9);
  float alpha = cover * thick;
  if (cover < 0.006) discard;
  gl_FragColor = vec4(rigOut(0.95 * sky * glance + (1.14 + 0.60 * rim + 0.60 * bead) * froth) * alpha, alpha);
}`;

function lattice(rows: number, cols: number, copies: number, fragmentShader: string, uniforms: Uniforms, transparent = false) {
  const geometry = new THREE.BufferGeometry();
  const count = (rows + 1) * (cols + 1) * copies;
  const pos = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const normal = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const skin = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const index = [];
  for (let i = 0; i < copies; i++) for (let j = 0; j < rows; j++) for (let k = 0; k < cols; k++) {
    const a = i * (rows + 1) * (cols + 1) + j * (cols + 1) + k;
    index.push(a, a + 1, a + cols + 2, a, a + cols + 2, a + cols + 1);
  }
  geometry.setAttribute('position', pos);
  geometry.setAttribute('normal', normal);
  geometry.setAttribute('aSkin', skin);
  geometry.setIndex(index);
  geometry.setDrawRange(0, 0);
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX, fragmentShader, uniforms, transparent, depthWrite: !transparent,
    side: THREE.DoubleSide, blending: transparent ? THREE.CustomBlending : THREE.NormalBlending,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  // The parts register controls the parent group. These children have no separate solo switch.
  mesh.visible = false;
  const draw = (n: number): void => {
    mesh.visible = n > 0;
    geometry.setDrawRange(0, rows * cols * 6 * n);
    if (n > 0) for (const attr of [pos, normal, skin]) attr.needsUpdate = true;
  };
  return { mesh, pos, normal, skin, draw, dispose: () => { geometry.dispose(); material.dispose(); } };
}

// Two pools of film draw up on different schedules, each at surveyed local offsets from the crown.
const THREADS = [
  { strand: 0, early: -0.245, torn: 0.045, late: 0.225, foot: [0.40, 0.21], broad: 0.21 },
  { strand: 2, early: -0.192, torn: 0.15, late: 0.39, foot: [-0.49, 0.24], broad: 0.33 },
  { strand: 3, early: -0.15, torn: 0.255, late: 0.51, foot: [-0.17, 0.53], broad: 0.27 },
  { strand: 2, early: 0.79, torn: 0.992, late: 1.20, foot: [-0.42, 0.30], broad: 0.24 },
  { strand: 3, early: 0.87, torn: 1.106, late: 1.37, foot: [-0.02, 0.38], broad: 0.29 },
] as const;

export class FeedingPull {
  private readonly prey;
  private readonly film;
  readonly meshes;
  readonly tuft: TuftPull = { pin: Array.from({ length: 4 }, point), wrap: WRAP.map((row) => row.map(point)), end: Array.from({ length: 4 }, point), grip: 0, drain: 0, fan: 0 };
  private x = 0;
  private z = 0;
  private laterX = 0;
  private laterZ = 0;
  private rx = 1;
  private rz = 0;
  private t = 0;

  constructor(private readonly pool: number, uniforms: Uniforms) {
    this.prey = lattice(PREY_RINGS, PREY_SIDES, 1, PREY, { ...uniforms, uPool: { value: pool }, uShellForm: { value: 0 } });
    this.film = lattice(DOWN, ACROSS, THREADS.length, FILM, uniforms, true);
    this.film.mesh.renderOrder = 5;
    this.meshes = [this.prey.mesh, this.film.mesh] as const;
  }

  private into(p: Point, right: number, y: number, near: number, later = false): Point {
    p[0] = (later ? this.laterX : this.x) + this.rx * right - this.rz * near;
    p[1] = this.pool + y;
    p[2] = (later ? this.laterZ : this.z) + this.rz * right + this.rx * near;
    return p;
  }

  private pinch(t: number, out: Point): Point {
    const lift = ramp(-0.34, 0.025, t);
    const strain = ramp(0.015, RELEASE, t);
    return this.into(out, 0.16 + 0.075 * lift + 0.060 * strain, -0.20 + 0.625 * lift + 0.073 * strain, 0.10 + 0.067 * lift - 0.08 * strain);
  }

  private off(out: Point, p: Point, right: number, up: number, near: number): Point {
    out[0] = p[0] + this.rx * right - this.rz * near;
    out[1] = p[1] + up;
    out[2] = p[2] + this.rz * right + this.rx * near;
    return out;
  }

  private drainAt(strand: number, t: number, out: Point): Point {
    if (strand === 0) return this.off(out, this.pinch(t, point()), GRIP_X, GRIP_Y, GRIP_NEAR);
    const later = t > 0.65;
    const split = strand === 2;
    const lift = later ? ramp(0.78, 1.04, t) : ramp(-0.235, -0.01, t);
    const ease = later ? ramp(1.08, 1.37, t) : ramp(0.27, 0.53, t);
    return this.into(out, (split ? -0.38 : -0.095) + 0.08 * lift - 0.068 * ease,
      -0.042 + lift * (later ? 0.30 : split ? 0.32 : 0.26) - 0.288 * ease,
      (split ? 0.25 : 0.49) - 0.14 * lift + 0.075 * ease, later);
  }

  /** The shot's crown neighbourhood, fixed from the key, not from a previous frame. */
  place(t: number, x: number, z: number, rightX: number, rightZ: number, laterX: number, laterZ: number): TuftPull {
    this.t = t;
    this.x = x;
    this.z = z;
    this.laterX = laterX;
    this.laterZ = laterZ;
    this.rx = rightX;
    this.rz = rightZ;
    const p = this.pinch(t, point());
    // One curls down across the near surface; the other takes the far edge from under the collar.
    this.off(this.tuft.pin[0] as Point, p, GRIP_X, GRIP_Y, GRIP_NEAR);
    this.off(this.tuft.pin[1] as Point, p, 0.035, -0.066, 0.020);
    for (const [i, row] of WRAP.entries()) for (const [j, [right, up, near]] of row.entries()) {
      this.off(this.tuft.wrap[i]?.[j] as Point, p, right, up, near);
    }
    for (let k = 2; k < 4; k++) this.drainAt(k, t, this.tuft.pin[k] as Point);
    this.tuft.grip = pulse(-0.63, -0.34, RELEASE, 0.42, t);
    this.tuft.drain = Math.max(pulse(-0.48, -0.245, 0.44, 0.64, t), pulse(0.67, 0.79, 1.24, 1.48, t));
    this.tuft.fan = pulse(-1.12, -0.32, 0.99, 1.67, t);
    return this.tuft;
  }

  hide(): void {
    this.prey.draw(0);
    this.film.draw(0);
  }

  draw(): void {
    const t = this.t;
    const origin = this.off(point(), this.tuft.end[0] as Point, -GRIP_X, -GRIP_Y, -GRIP_NEAR);
    if (t >= -0.34 && t < 0.73) {
      const free = Math.max(0, t - RELEASE);
      const at = free > 0 ? this.pinch(RELEASE, point()) : origin;
      const curl = pulse(-0.17, 0.07, 0.19, 0.53, t);
      const wriggle = Math.sin(16 * t - 0.6);
      const x = at[0] + this.rx * free * (0.29 - 0.23 * free) + this.rz * free * 0.12;
      const y = at[1] + (0.18 - 4.9 * free) * free;
      const z = at[2] + this.rz * free * (0.29 - 0.23 * free) - this.rx * free * 0.12;
      if (y < this.pool) this.prey.draw(0);
      else {
        const { pos, normal, skin } = this.prey;
        // The weight first folds across the grip, then the tail sweeps down in a
        // second bend. Leave the original contour and surface at the fall.
        const form = pulse(-0.34, -0.18, RELEASE - 0.04, RELEASE + 0.126, t);
        this.prey.mesh.material.uniforms.uShellForm!.value = form;
        const line = (s: number): Point => {
          // Thick through the first bend, long in the tail. The tail unrolls a fraction after release.
          let side = 0.065 * s + (0.43 + 0.039 * curl) * s * s - (0.24 + 0.019 * curl + 0.025 * wriggle) * s ** 5
            + 0.13 * free * s * s;
          let drop = 0.49 * s - (0.31 + 0.12 * curl) * s ** 5;
          let deep = 0.047 * s + 0.060 * s * s * Math.sin(3.8 * s - 4.0 * t);
          if (form > 0) {
            const bend = form * ramp(0.165, 0.34, s);
            side = lerp(side, 0.065 * s + (0.62 + 0.032 * wriggle) * s * s - 0.37 * s ** 4 - 0.095 * s ** 6 + 0.035 * s ** 14, bend);
            drop = lerp(drop, 0.54 * s - 0.53 * s ** 3 + (0.401 + 0.02 * wriggle) * s ** 7, bend);
            deep += bend * 0.072 * s * s * Math.sin(6 * s + 2 * t);
          }
          return [x + this.rx * side - this.rz * deep, y - drop, z + this.rz * side + this.rx * deep];
        };
        const c = new THREE.Vector3();
        const along = new THREE.Vector3();
        const eye = new THREE.Vector3(-this.rz, 0, this.rx);
        const n = new THREE.Vector3();
        const b = new THREE.Vector3();
        const v = new THREE.Vector3();
        for (let i = 0; i <= PREY_RINGS; i++) {
          const s = i / PREY_RINGS;
          const a = line(Math.max(0, s - 0.004));
          const d = line(Math.min(1, s + 0.004));
          along.set(d[0] - a[0], d[1] - a[1], d[2] - a[2]).normalize();
          c.fromArray(line(s));
          n.crossVectors(along, eye).normalize();
          b.crossVectors(along, n).normalize();
          const joint = 6.4 * s + 0.18 * Math.sin(11.4 * s + 1.1) + 0.13 * Math.sin(23.4 * s - 0.8);
          const seam = (0.5 + 0.5 * Math.cos(TAU * joint)) ** 6;
          const taper = 0.047 + 0.011 * Math.sin(Math.PI * s) - 0.033 * s ** 3 + 0.006 * Math.sin(18.0 * s + 1.1);
          const radius = taper * (1 - (0.10 + 0.14 * s) * seam * ramp(0.12, 0.27, s))
            * ramp(0, 0.046, s) * (1 - ramp(0.87, 1.0, s));
          for (let k = 0; k <= PREY_SIDES; k++) {
            const u = k / PREY_SIDES;
            const angle = u * TAU;
            const j = i * (PREY_SIDES + 1) + k;
            let back = radius;
            let phase = joint;
            if (form > 0) {
              const hinge = ramp(0.157, 0.228, s);
              const skew = hinge * (0.012 * Math.sin(angle + 6.2 * s) + 0.007 * Math.sin(2 * angle - 4.8 * s));
              const at = hingeAt(s + skew);
              const seam = (0.5 + 0.5 * Math.cos(TAU * at)) ** 5;
              const flank = 1 + hinge * (0.082 * Math.cos(2 * angle + 3.2 * s) + 0.046 * Math.sin(3 * angle - 4.4 * s));
              const plate = (0.052 + 0.011 * Math.sin(s * 6.2 + 0.45) - 0.030 * s ** 2.3)
                * flank * (1 - (0.14 + 0.07 * s) * hinge * seam);
              const body = plate * round(s / 0.067) * round((1 - s) / 0.069);
              const shape = 1 - 0.96 * pulse(0.043, 0.072, 0.15, 0.196, s);
              back = lerp(radius, body, form * shape);
              phase = lerp(joint, at, form * hinge);
            }
            v.copy(n).multiplyScalar(Math.cos(angle)).addScaledVector(b, Math.sin(angle));
            normal.setXYZ(j, v.x, v.y, v.z);
            v.multiplyScalar(back).add(c);
            pos.setXYZ(j, v.x, v.y, v.z);
            skin.setXYZ(j, u, s, phase);
          }
        }
        if (form > 0) {
          // Light follows the raised lips of the plates. Radial normals would
          // leave them looking painted onto a smooth piece of rubber.
          const row = PREY_SIDES + 1;
          const diff = (out: THREE.Vector3, a: number, b: number): void => {
            out.set(pos.getX(a) - pos.getX(b), pos.getY(a) - pos.getY(b), pos.getZ(a) - pos.getZ(b));
          };
          for (let i = 1; i < PREY_RINGS; i++) for (let k = 0; k <= PREY_SIDES; k++) {
            const j = i * row + k;
            diff(n, i * row + (k + 1) % PREY_SIDES, i * row + (k + PREY_SIDES - 1) % PREY_SIDES);
            diff(b, j + row, j - row);
            c.crossVectors(n, b).normalize();
            v.set(normal.getX(j), normal.getY(j), normal.getZ(j)).lerp(c, form).normalize();
            normal.setXYZ(j, v.x, v.y, v.z);
          }
        }
        this.prey.draw(1);
      }
    } else this.prey.draw(0);

    let active = 0;
    const { pos, normal, skin } = this.film;
    for (const f of THREADS) {
      const top = this.tuft.end[f.strand] as Point;
      if (t < f.early || t > f.late || top[1] < this.pool + 0.018) continue;
      const foot = this.into(point(), f.foot[0], 0.010, f.foot[1], f.early > 0.65);
      const split = ramp(f.torn, f.late - 0.010, t);
      const strength = pulse(f.early, f.early + 0.07, f.late - 0.095, f.late, t);
      for (let i = 0; i <= DOWN; i++) {
        const v = i / DOWN;
        const hang = Math.sin(v * Math.PI);
        const pull = (1 - v) ** 1.24;
        const y = lerp(foot[1], top[1], pull);
        const w = f.broad * (0.09 + 0.52 * v + 0.39 * hang) * (1 - split * (0.18 + 0.61 * hang));
        for (let k = 0; k <= ACROSS; k++) {
          const u = 2 * k / ACROSS - 1;
          const ripple = Math.sin(7.7 * u + 4.0 * v - 18 * t + 2.2 * f.strand);
          const side = w * (u + 0.30 * hang + 0.15 * ripple * hang);
          const deep = w * (0.53 * u + 0.24 * ripple * hang) - 0.08 * hang;
          const j = active * (DOWN + 1) * (ACROSS + 1) + i * (ACROSS + 1) + k;
          pos.setXYZ(j, lerp(foot[0], top[0], pull) + this.rx * side - this.rz * deep,
            y + (0.042 * ripple - 0.043 * u * u) * hang, lerp(foot[2], top[2], pull) + this.rz * side + this.rx * deep);
          normal.setXYZ(j, 0, split, f.torn);
          skin.setXYZ(j, u, v, strength);
        }
      }
      active++;
    }
    this.film.draw(active);
  }

  /** Droplets are born at the thinning film, then own their velocity and land independently. */
  drops(spray: Spray, ground: (x: number, z: number) => number): void {
    for (let i = 0; i < THREADS.length; i++) {
      const f = THREADS[i] as (typeof THREADS)[number];
      const foot = this.into(point(), f.foot[0], 0.01, f.foot[1], f.early > 0.65);
      for (let n = 0; n < 7; n++) {
        const k = 127 + i * 67 + n * 7;
        const born = f.torn + 0.018 + 0.117 * seed(k);
        const age = this.t - born;
        if (age < 0 || age > 0.59) continue;
        const top = this.drainAt(f.strand, born, point());
        const link = 0.26 + 0.65 * seed(k + 1);
        const x = lerp(foot[0], top[0], link);
        const z = lerp(foot[2], top[2], link);
        const y = lerp(foot[1], top[1], link);
        const slip = (seed(k + 2) - 0.60) * 1.36;
        const spread = (seed(k + 3) - 0.25) * 0.63;
        const up = (seed(k + 4) - 0.42) * 1.45;
        const vx = this.rx * slip - this.rz * spread;
        const vz = this.rz * slip + this.rx * spread;
        const fallAt = (up + Math.sqrt(Math.max(0, up * up + 19.6 * (y - this.pool)))) / 9.8;
        const rr = 0.004 + 0.011 * seed(k + 5) ** 2;
        if (age < fallAt) {
          const by = y + (up - 4.9 * age) * age;
          spray.put(x + vx * age, by, z + vz * age, rr, 0.66 * ramp(0, 0.045, age) * ramp(0, 0.050, by - this.pool), seed(k + 6), 0, -(1.05 + 0.62 * Math.abs(up - 9.8 * age)));
        } else if (n % 2 === 0 && age - fallAt < 0.29) {
          const bx = x + vx * fallAt;
          const bz = z + vz * fallAt;
          const wetAge = age - fallAt;
          if (ground(bx, bz) < this.pool) spray.put(bx, this.pool + 0.012, bz, 0.013 + 0.26 * wetAge,
            0.23 * pulse(0, 0.032, 0.134, 0.29, wetAge), seed(k + 6), 0, -100.22);
        }
      }
    }
    const age = this.t - RELEASE;
    const top = this.pinch(RELEASE, point());
    const falls = (0.18 + Math.sqrt(0.18 ** 2 + 19.6 * (top[1] - this.pool - 0.28))) / 9.8;
    const since = age - falls;
    const bx = top[0] + 0.19 * this.rx + 0.04 * this.rz;
    const bz = top[2] + 0.19 * this.rz - 0.04 * this.rx;
    if (since > 0 && since < 0.45 && ground(bx, bz) < this.pool) {
      spray.put(bx, this.pool + 0.012, bz, 0.035 + since * 0.46, 0.45 * pulse(0, 0.047, 0.18, 0.45, since), 0.41, 0, -100.22);
    }
  }

  dispose(): void {
    this.prey.dispose();
    this.film.dispose();
  }
}
