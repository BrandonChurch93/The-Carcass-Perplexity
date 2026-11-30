// What the brine does round a wallower: drops that swell under the belly and the chin and fall, the ring each makes, and the rings that
// leave a leg or a muzzle standing in the brine. Every instance is a pure function of the seconds.
import * as THREE from 'three';
import type { Context } from '../shared/context';
import { NOISE_GLSL, RIG_GLSL } from '../shared/glsl';
import type { Stood } from './animal';
import type { Mire } from './mire';

export const DROPS = 12;
const FOOT_RINGS = 4;
const BODY_RINGS_OUT = 3;
const PER = DROPS * 2 + 4 * FOOT_RINGS + 2 + BODY_RINGS_OUT;

const VERTEX = /* glsl */ `
attribute vec4 iA;
attribute vec4 iB;
varying vec3 vWorld;
varying vec2 vAt;
varying vec4 vB;
varying float vSize;
varying vec3 vRight;
void main() {
  vB = iB;
  vSize = iA.w;
  vec3 world;
  if (iB.x < 0.5) {
    // A drop: a streak as long as it falls while the shutter is open, and the thread it draws out behind it. It faces the lens.
    vec3 toCam = cameraPosition - iA.xyz;
    vRight = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
    float hw = iA.w * 0.5;
    float top = hw + iB.z;
    float bottom = -hw - iB.y;
    float y = mix(bottom, top, position.y * 0.5 + 0.5);
    vAt = vec2(position.x * hw, y);
    world = iA.xyz + vRight * position.x * hw + vec3(0.0, y, 0.0);
  } else {
    vRight = vec3(1.0, 0.0, 0.0);
    vAt = position.xy;
    world = iA.xyz + vec3(position.x, 0.0, position.y) * iA.w;
  }
  vWorld = world;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vWorld;
varying vec2 vAt;
varying vec4 vB;
varying float vSize;
varying vec3 vRight;
${NOISE_GLSL}
${RIG_GLSL}
void main() {
  vec3 v = normalize(cameraPosition - vWorld);
  if (vB.x < 0.5) {
    float hw = vSize * 0.5;
    // The body of the drop, drawn out down its fall, and the thread above it, thinning as it goes up.
    float yy = vAt.y - clamp(vAt.y, -vB.y, 0.0);
    float bank = step(0.5, vB.w);
    float up = clamp(vAt.y / max(vB.z, 1e-4), 0.0, 1.0);
    float lateral = vAt.x - bank * (up * (1.0 - up)) * hw * 0.46 * sin(17.0 * up + vB.w * 11.0);
    float body = length(vec2(lateral, yy)) / hw;
    // (Broad where it leaves the hide, a hair in its middle, and broad again where it runs into the drop.)
    float neck = mix(0.3 + 0.4 * pow(1.0 - up, 4.0) + 0.5 * pow(up, 5.0), 0.12 + 0.32 * pow(1.0 - up, 4.0) + 0.32 * pow(up, 6.0), bank);
    float thread = abs(lateral) / (hw * neck);
    float d = min(body, vAt.y > 0.0 ? thread : 9.0);
    if (d > 1.0) discard;
    float ux = clamp(lateral / hw, -1.0, 1.0);
    vec3 n = normalize(vRight * ux + v * sqrt(max(0.0, 1.0 - ux * ux)) + vec3(0.0, 0.25, 0.0));
    // (Mud and not water: it is dark against the lit sheet behind it, with one small light down its side.)
    vec3 c = rigShade(vWorld, n, v, mix(vec3(0.07, 0.021, 0.015), vec3(0.025, 0.008, 0.005), bank), mix(0.36, 0.50, bank), mix(1.0, 0.76, bank));
    // (Under the belly it hangs before mud as dark as itself: the wet of it is what is seen, the sky standing in a line down it.)
    c += skyIrradiance(vec3(0.0, 1.0, 0.0)) / 3.14159 * skyOpen(vWorld) * mix(vec3(0.13, 0.055, 0.042), vec3(0.042, 0.019, 0.014), bank) * smoothstep(0.7, 0.95, 1.0 - abs(ux + 0.4));
    gl_FragColor = vec4(rigOut(c), mix(1.0, 0.74 + 0.23 * (1.0 - smoothstep(0.45, 1.0, d)), bank));
    return;
  }
  float r = length(vAt);
  if (vB.x > 2.5) {
    // Only a sleeve of displaced brine at the loaded pad. Broader wake and reflection remain with the brine.
    float tear = vnoise(vAt * 3.8 + vB.w * 13.7);
    float at = r + 0.09 * (tear - 0.5);
    float dip = 1.0 - smoothstep(0.35, 0.69, at);
    float rim = smoothstep(0.34, 0.62, at) * (1.0 - smoothstep(0.65, 1.0, at)) * smoothstep(0.2, 0.63, tear);
    float a = clamp(vB.y, 0.0, 1.0) * (0.53 * dip + 0.32 * rim) * (1.0 - uSolo);
    if (a < 0.004) discard;
    vec3 sky = skyIrradiance(vec3(0.0, 1.0, 0.0)) * skyOpen(vWorld) / 3.14159;
    vec3 c = mix(vec3(0.023, 0.006, 0.005), vec3(0.072, 0.031, 0.024), rim) * sky;
    gl_FragColor = vec4(rigOut(c), a);
    return;
  }
  if (vB.x > 1.5) {
    // Mud a foot has lifted: a brown cloud under the top of the brine, torn at its edge.
    float blot = fbm(vAt * 2.3 + vB.w * 7.0);
    float cloud = clamp(vB.y, 0.0, 1.0) * (1.0 - smoothstep(0.2, 0.95, r + 0.6 * (blot - 0.5))) * smoothstep(0.3, 0.6, blot) * (1.0 - uSolo);
    if (cloud < 0.004) discard;
    gl_FragColor = vec4(rigOut(vec3(0.06, 0.027, 0.02) * (0.7 + 0.6 * blot)) * (1.0 - uSolo), cloud);
    return;
  }
  // A ring on the brine: a crest that shows more of the sky and the trough inside it that shows less.
  // The brine is thick as oil: its rings are broad and low, a swell and not a line, and uneven round their run.
  float w = min(vB.z * 2.3, 0.085);
  float round_ = vnoise(vec2(atan(vAt.y, vAt.x) * 1.6, vB.w * 9.0));
  float wob = 0.07 * (round_ - 0.5);
  float crest = exp(-pow((r - 0.8 + wob) / w, 2.0));
  float trough = exp(-pow((r - 0.8 + wob + 2.0 * w) / (1.3 * w), 2.0));
  float skim = pow(1.0 - clamp(v.y, 0.0, 1.0), 3.0);
  vec3 sky = skyRadiance(normalize(vec3(-v.x, abs(v.y) + 0.25, -v.z))) * skyOpen(vWorld);
  // A dark wet edge, not a white one: the trough shows the dark of the brine, and the crest only a little more of the sky than the brine about it does.
  vec3 c = mix(vec3(0.028, 0.008, 0.007), vec3(0.05, 0.016, 0.013) + sky * (0.012 + 0.03 * skim), crest / max(crest + trough, 1e-4));
  // Broken arcs, never a whole ring: the brine carries a swell only where the body pushed it, and loses it within a turn.
  float arc = smoothstep(0.42, 0.68, vnoise(vec2(atan(vAt.y, vAt.x) * 1.1 + vB.w * 3.7, vB.w * 5.0 + 2.0)));
  float a = clamp(vB.y, 0.0, 1.0) * clamp(crest * 0.3 + trough * 0.42, 0.0, 1.0) * (0.35 + 0.75 * round_) * arc * (1.0 - smoothstep(0.9, 1.0, r)) * (1.0 - uSolo);
  if (a < 0.004) discard;
  gl_FragColor = vec4(rigOut(c) * (1.0 - uSolo), a);
}`;

const fract = (v: number): number => v - Math.floor(v);

export class Wet {
  readonly mesh: THREE.Mesh;
  private readonly a: Float32Array;
  private readonly b: Float32Array;
  private readonly attrA: THREE.InstancedBufferAttribute;
  private readonly attrB: THREE.InstancedBufferAttribute;
  /** For each drop: along, across, period, phase, width, where (0 belly, 1 chin). */
  private readonly drops: Float32Array;
  private readonly material: THREE.ShaderMaterial;

  constructor(
    private readonly ctx: Context,
    count: number,
  ) {
    const rng = ctx.rng('wallowers-wet');
    const n = count * PER;
    this.a = new Float32Array(n * 4);
    this.b = new Float32Array(n * 4);
    this.drops = new Float32Array(count * DROPS * 6);
    for (let i = 0; i < count * DROPS; i++) {
      const chin = i % DROPS >= DROPS - 4 ? 1 : 0;
      this.drops.set([rng.range(-1, 1), rng.range(-1, 1), rng.range(1.5, 4.2), rng.next(), rng.range(0.012, 0.02), chin], i * 6);
    }
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.attrA = new THREE.InstancedBufferAttribute(this.a, 4);
    this.attrB = new THREE.InstancedBufferAttribute(this.b, 4);
    this.attrA.setUsage(THREE.DynamicDrawUsage);
    this.attrB.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('iA', this.attrA);
    geometry.setAttribute('iB', this.attrB);
    geometry.instanceCount = n;
    this.material = new THREE.ShaderMaterial({
      uniforms: { ...ctx.rig.uniforms },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  private put(o: number, x: number, y: number, z: number, size: number, kind: number, p1: number, p2: number, seed: number): void {
    this.a[o] = x;
    this.a[o + 1] = y;
    this.a[o + 2] = z;
    this.a[o + 3] = size;
    this.b[o] = kind;
    this.b[o + 1] = p1;
    this.b[o + 2] = p2;
    this.b[o + 3] = seed;
  }

  /**
   * The drops and rings of animal `i`, standing as `stood` at `seconds`. `alive` 0 leaves it dry. One caked in mud does not drip: `drips` false.
   * One that stands in a wallow drips onto its local sheet, and the mud leaves its belly in strings: `strings` true.
   */
  set(i: number, stood: Stood, k: number, seconds: number, alive = 1, drips = true, floor = -1e9, strings = false, mire?: Mire, padLoads?: THREE.Vector4): void {
    const land = this.ctx.rig.land;
    const fx = Math.cos(stood.yaw);
    const fz = -Math.sin(stood.yaw);
    let o = i * PER * 4;
    for (let j = 0; j < DROPS; j++) {
      const q = (i * DROPS + j) * 6;
      const along = this.drops[q] as number;
      const across = this.drops[q + 1] as number;
      const period = this.drops[q + 2] as number;
      const width = (this.drops[q + 4] as number) * (0.6 + 0.4 * k);
      const chin = (this.drops[q + 5] as number) > 0.5;
      const from = chin ? stood.muzzle : stood.belly;
      const x = from.x + fx * along * (chin ? 0.18 : 1.15) * k - fz * across * (chin ? 0.25 : 0.32) * k;
      const z = from.z + fz * along * (chin ? 0.18 : 1.15) * k + fx * across * (chin ? 0.25 : 0.32) * k;
      const y0 = from.y + (chin ? 0.02 : 0.1 * along * along + (strings ? 0.02 : 0)) * k;
      const brine = land.shore(x, z) < 0;
      const pool = mire?.waterAt(x, z);
      const level = Math.max(brine ? 0 : land.height(x, z), mire ? (pool ?? -1e9) : floor);
      const drop = y0 - level;
      const seed = this.drops[q + 3] as number;
      const c = fract(seconds / period + seed);
      if (mire) {
        const bead = width * (chin ? 0.86 : 1.13);
        const grow = chin ? 0.36 : 0.57 + 0.22 * seed;
        const tail = Math.max(0, Math.min((chin ? 0.02 + 0.06 * seed : 0.074 + 0.20 * seed) * k, drop - 3 * bead));
        const t = Math.max(0, (c - grow) * period);
        const hit = Math.sqrt(Math.max(0, (2 * (drop - tail - bead)) / 9.0));
        this.put(o, 0, -1000, 0, 0, 0, 0, 0, 0);
        this.put(o + 4, 0, -1000, 0, 0, 1, 0, 0.05, 0);
        if (alive > 0.5 && drips && drop > 0.05) {
          if (c < grow) {
            const g = c / grow;
            const reach = tail * g * (0.32 + 0.68 * g);
            this.put(o, x, y0 - reach, z, bead * (0.18 + 0.82 * g), 0, 0.30 * bead * g, reach, 1 + seed);
          } else if (t < hit) {
            const remaining = Math.max(0, 1 - t / (0.057 + 0.035 * seed));
            const y = y0 - tail - 4.5 * t * t;
            this.put(o, x, y, z, bead, 0, Math.min(0.038, Math.max(0, Math.min(y - level - bead, 0.072 * t))), tail * remaining * remaining, 1 + seed);
          } else if (pool !== undefined || brine) {
            const age = (t - hit) / (0.42 + 0.27 * seed);
            if (age < 1) this.put(o + 4, x, level + 0.004, z, (0.026 + 0.19 * Math.sqrt(age)) * Math.sqrt(k), 1, 0.38 * (1 - age) ** 2, 0.054, j * 1.7);
          }
        }
        o += 8;
        continue;
      }
      const SWELL = strings && !chin ? 0.86 : 0.3;
      // A string: it is drawn out of the belly slowly, hangs with its bead, and parts.
      const long = strings && !chin ? Math.min((0.14 + 0.3 * seed) * k, drop - 0.03) : 0;
      if (alive < 0.5 || !drips || drop < 0.06) {
        this.put(o, 0, -1000, 0, 0, 0, 0, 0, 0);
        this.put(o + 4, 0, -1000, 0, 0, 1, 0, 0.05, 0);
      } else if (c < SWELL) {
        // It gathers and hangs.
        const g = c / SWELL;
        const out = Math.max(0, long) * Math.min(1, g / 0.35) ** 2 * (0.85 + 0.15 * g);
        this.put(o, x, y0 - width * 0.5 * g - out, z, width * (0.35 + 0.65 * g) * (long > 0 ? 2.3 : 1), 0, width * 0.3 * g, long > 0 ? out : 0.012, 0);
        this.put(o + 4, 0, -1000, 0, 0, 1, 0, 0.05, 0);
      } else {
        const t = (c - SWELL) * period;
        const fall = Math.max(0.02, drop - Math.max(0, long));
        const hit = Math.sqrt((2 * fall) / 9.0);
        if (t < hit) {
          const speed = 9.0 * t;
          // The brine is thick: it draws a thread behind it that parts a tenth of a second on.
          const thread = Math.max(Math.min(0.5 * 9.0 * t * t, 0.14), Math.max(0, long)) * Math.max(0, 1 - t / 0.16);
          this.put(o, x, y0 - Math.max(0, long) - 0.5 * 9.0 * t * t, z, width * (long > 0 ? 2.3 : 1), 0, speed / 120, thread, 0);
          this.put(o + 4, 0, -1000, 0, 0, 1, 0, 0.05, 0);
        } else {
          const age = Math.min(1, (t - hit) / Math.max(0.2, (1 - SWELL) * period - hit));
          this.put(o, 0, -1000, 0, 0, 0, 0, 0, 0);
          if (brine) this.put(o + 4, x, level + 0.004, z, 0.03 + 0.3 * Math.sqrt(age), 1, 0.45 * (1 - age) * (1 - age), 0.06, j);
          else this.put(o + 4, 0, -1000, 0, 0, 1, 0, 0.05, 0);
        }
      }
      o += 8;
    }
    // The legs: a ring that hugs each one where it stands in the brine, and slow rings going out from it, harder as the foot is set down.
    for (let l = 0; l < 4; l++) {
      const foot = stood.feet[l] as (typeof stood.feet)[number];
      const wade = alive > 0.5 && land.shore(foot.x, foot.z) < -0.02;
      for (let r = 0; r < FOOT_RINGS; r++) {
        if (!wade) this.put(o, 0, -1000, 0, 0, 1, 0, 0.05, 0);
        else if (r === 0) {
          const pressure = padLoads?.getComponent(l) ?? 0;
          if (pressure > 0) this.put(o, foot.x + fx * 0.064 * k, 0.004, foot.z + fz * 0.064 * k, (0.25 + 0.15 * pressure) * k, 3, 0.65 * Math.sqrt(pressure), 0, i * 4.2 + l);
          else this.put(o, 0, -1000, 0, 0, 1, 0, 0.05, 0);
        }
        else if (r === 3) this.put(o, foot.x + fx * 0.1 * k, 0.003, foot.z + fz * 0.1 * k, 0.8 * k, 2, 0.62, 0, l * 3.1 + i * 1.7);
        else {
          // Each goes out in its own time and dies before it has gone a pace: no two rings of a leg keep step.
          const every = 1.9 + 0.5 * r + 0.23 * l;
          const turn = seconds / every + r * 0.41 + l * 0.27 + i * 0.37;
          const age = fract(turn);
          // A swell leaves a leg only while it moves: where nothing moves there is no ring.
          const moving = Math.min(1, foot.lift / (0.04 * k));
          this.put(o, foot.x, 0.004, foot.z, (0.4 + 1.25 * age) * k, 1, 0.95 * moving * (1 - age) * (1 - age), 0.07 / (0.4 + 1.25 * age), l + r * 7 + Math.floor(turn) * 0.37);
        }
        o += 4;
      }
    }
    // The muzzle, raking the surface.
    for (let r = 0; r < 2; r++) {
      const m = stood.muzzle;
      const near = alive > 0.5 && land.shore(m.x, m.z) < -0.02 && m.y < 0.45 * k;
      const turn = seconds / (1.6 + 0.5 * r) + r * 0.5 + i * 0.61;
      const age = fract(turn);
      if (near && r === 0) this.put(o, m.x + fx * 0.2 * k, 0.004, m.z + fz * 0.2 * k, (0.3 + 1.0 * age) * k, 1, 0.4 * (1 - age) * (1 - age), 0.05 / (0.3 + 1.0 * age), 40 + r + Math.floor(turn) * 0.41);
      else this.put(o, 0, -1000, 0, 0, 1, 0, 0.05, 0);
      o += 4;
    }
    // One that lies in the brine to the back: the swell it makes as it breathes and shifts goes out from the whole of it.
    const sunk = alive > 0.5 && land.shore(stood.x, stood.z) < -0.05 && stood.belly.y < -0.12 * k;
    for (let r = 0; r < BODY_RINGS_OUT; r++) {
      // The swell leaves it as it rolls: one every three seconds or so, each to its own time, gone within a length of it.
      const turn = seconds / (2.6 + 0.6 * r) + r * 0.37 + i * 0.23;
      const age = fract(turn);
      const size = (1.3 + 1.9 * age) * k;
      if (sunk && r === 0) this.put(o, stood.x, 0.004, stood.z, size, 1, 0.6 * (1 - age) * (1 - age), 0.07 / (1.3 + 1.9 * age), 60 + r + Math.floor(turn) * 0.53);
      // And the mud it has stirred up off the bed hangs in the brine about it: it lies in a brown cloud, not on a clean sheet.
      else if (sunk && r === 1) this.put(o, stood.x, 0.003, stood.z, 1.75 * k, 2, 0.7, 0, 70 + i * 1.3);
      else this.put(o, 0, -1000, 0, 0, 1, 0, 0.05, 0);
      o += 4;
    }
  }

  touch(): void {
    this.attrA.needsUpdate = true;
    this.attrB.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
