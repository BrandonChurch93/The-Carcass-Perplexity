// Spindrift: the wind takes the tops off the heaviest crests and carries them down the sea as torn smoke. Each card is born on a crest of the
// swell (it climbs to it from where it was dealt, in the vertex shader, by the swell's own slope), is carried off with the wind, lifts and
// sinks, and thins to nothing; then it is dealt a new place. All of it from the time alone. Drawn in a square of sea before the lens.
import * as THREE from 'three';
import { RIG_GLSL, RIG_UNIFORMS_GLSL } from '../shared/glsl';
import { SWELL_GLSL } from './shaders';
import { rand } from './spray';

const VERTEX = /* glsl */ `
${RIG_GLSL}
uniform vec2 uWind;
uniform vec4 uOpenSea;
uniform vec4 uField;
uniform vec2 uGale;
attribute vec4 aSeed;
varying vec2 vUv;
varying vec4 vLook;
varying vec3 vLight;
varying vec3 vBack;
varying vec2 vAir;
varying vec2 vCrest;
${SWELL_GLSL}
void main() {
  float life = 1.5 + 1.5 * aSeed.z;
  float clock = uTime / life + aSeed.w;
  float turn = floor(clock);
  float age = (clock - turn) * life;
  float born = uTime - age;
  // A new place each life, somewhere in the square that goes with the lens.
  vec2 pb = fract(aSeed.xy + turn * vec2(0.618, 0.7549)) * uField.z;
  pb += uField.z * floor((uField.xy - pb) / uField.z + 0.5);
  vec2 off = abs(pb - uField.xy) / (0.5 * uField.z);
  // Up the slope to the crest, as it stood when the card was born.
  vec2 g;
  float h = swellAt(pb, born, 0.5, 0.9, 2.4, g);
  pb += g * min(34.0, 7.0 / max(length(g), 1e-4));
  h = swellAt(pb, born, 0.5, 0.9, 2.4, g);
  pb += g * min(24.0, 4.0 / max(length(g), 1e-4));
  h = swellAt(pb, born, 0.5, 0.9, 2.4, g);
  vec4 land = landAt(pb);
  float calm = smoothstep(0.2, 4.5, -land.r);
  h *= calm * uOpenSea.w;
  pb += swellPush(pb, born, 0.5, 0.9, 2.4) * calm * uOpenSea.w;
  float crest = smoothstep(uGale.x, uGale.x + 1.3, h);
  // Off with the wind: the newly torn lip stretches as it accelerates, then folds across the wind in a drifting eddy.
  float gone = age - 0.45 * (1.0 - exp(-age / 0.45));
  float lift = 0.3 + 1.3 * aSeed.z;
  float rise = lift * (1.0 - exp(-age / 0.5)) - 0.22 * age * age;
  vec2 side = vec2(-uWind.y, uWind.x);
  float eddy = dot(pb, vec2(0.053, -0.072)) + 6.2832 * aSeed.w;
  float phase = eddy + age * 2.2;
  float curl = 1.8 * (sin(phase) - sin(eddy) - 2.2 * age * cos(eddy) * exp(-age));
  float curlRate = 3.96 * (cos(phase) - cos(eddy) * (1.0 - age) * exp(-age));
  vec2 carried = pb + uWind * (15.0 * gone) + side * curl;
  vec3 at = vec3(carried.x, h + 0.25 + rise, carried.y);
  float alpha = smoothstep(0.0, 0.12, age) * pow(1.0 - age / life, 1.4) * crest * (1.0 - smoothstep(0.7, 1.0, max(off.x, off.y)));
  float root = 0.0;
  float above = 0.0;
  vec2 wetSlope = vec2(0.0);
  if (alpha >= 0.006) {
    // Dense spindrift is the thin skin being peeled off a moving crested surface, not a cloud born at the old crest's absolute height.
    // Use the same long-wave filter and horizontal displacement as the underlying mesh. As the skin tears away only its thin trail lifts.
    float waveBed = landAt(carried).r;
    float fromEye = length(carried - cameraPosition.xz);
    float waveSize = fromEye * 0.02 + 0.1;
    float waterKeep = uOpenSea.w * smoothstep(0.2, 4.5, -waveBed);
    vec2 below = carried - swellPush(carried, uTime, waveSize, 0.5, 1.3) * waterKeep;
    float water = swellAt(below, uTime, waveSize, 0.5, 1.3, g) * waterKeep;
    float clearance = at.y - water;
    float peel = 1.0 - smoothstep(0.46, 1.34, age);
    float skin = 0.34 + 0.29 * max(rise, 0.0);
    at.y -= max(clearance - skin, 0.0) * peel;
    // A lifted plume disperses; it still catches light, but cannot keep the silhouette or density of the wet crest underneath it.
    alpha *= mix(1.0, 0.27, smoothstep(0.75, 3.4, at.y - water));
    // The closest torn fringe follows the crest's tangent, not the camera plane. Keep its wet root in reach before the trailing film opens.
    root = 1.0 - smoothstep(55.0, 92.0, fromEye);
    float hold = (1.0 - smoothstep(0.68, 1.08, age)) * root;
    float head = 0.055 + 0.055 * exp(-2.1 * age);
    at.y -= max(at.y - water - head, 0.0) * hold;
    above = at.y - water;
    wetSlope = g * waterKeep;
  }
  vec4 centre = viewMatrix * vec4(at, 1.0);
  // Airflow strains the torn lip in its local flight plane. The loft moves its centre but does not stand the film on end.
  vec2 drift = uWind * (15.0 * (1.0 - exp(-age / 0.45))) + side * curlRate;
  vec2 strain = drift + 3.1 * uWind;
  vec3 flight = normalize(vec3(strain.x, 0.72 * lift * exp(-age / 0.5) - 0.19 * age, strain.y));
  vec4 next = viewMatrix * vec4(at + 2.0 * flight, 1.0);
  vec2 way = (next.xy * (centre.z / min(next.z, -1.0)) - centre.xy) * 0.5;
  float across = length(way);
  vec2 along = across > 0.03 ? way / across : vec2(1.0, 0.0);
  // Near the lens a card is a wisp, not a stroke across the picture: its size goes with its range.
  float range = -centre.z;
  float size = (0.6 + 0.7 * aSeed.x) * (0.5 + 1.3 * age) * clamp(range / 120.0, 0.2, 1.0);
  float loose = smoothstep(0.12, 0.95, age);
  float seenSide = smoothstep(0.04, 0.65, across);
  float drawn = 1.0 + mix(1.48, 0.72, loose) * min(across, 1.0);
  float wide = mix(1.0, mix(0.51, 0.82, loose), seenSide);
  vec2 offset = (along * position.x * drawn + vec2(-along.y, along.x) * position.y * wide) * size;
  centre.xy += offset;
  vec3 air = at + (vec4(offset, 0.0, 0.0) * viewMatrix).xyz;
  // The torn film is sampled in the moving air mass, across the wind and vertically, not in billboard UVs.
  vec3 local = air - at;
  vAir = vec2(dot(local.xz, uWind), dot(local.xz, side) + local.y * 0.73) * 0.24;
  vCrest = vec2(above + local.y - dot(wetSlope, local.xz), root);
  vUv = position.xy;
  alpha *= smoothstep(12.0, 60.0, range) * uGale.y * 0.64;
  vLook = vec4(alpha, aSeed.w * 17.0 + turn * 0.37, age / life, seenSide);
  float sun = sunAt(at, land);
  vec3 sunCool = mix(uSunColour, vec3(dot(uSunColour, vec3(0.3333))), 0.6);
  vLight = (skyIrradiance(vec3(0.0, 1.0, 0.0)) * (0.5 + 0.7 * land.g) + sunCool * 0.6 * sun) / 3.14159;
  // Spray between the lens and the light burns: warm where the low sun stands behind it, silver under the break.
  vec3 ray = normalize(at - cameraPosition);
  vBack = uSunColour * pow(max(dot(ray, uSunDir), 0.0), 3.0) * sun * 0.4 + skyRadiance(uSkyBreak) * pow(max(dot(ray, uSkyBreak), 0.0), 3.0) * 0.3 * land.g;
  if (alpha < 0.004) centre = vec4(0.0, 0.0, 1e6, 1.0);
  gl_Position = projectionMatrix * centre;
}`;

const FRAGMENT = /* glsl */ `
precision highp float;
${RIG_UNIFORMS_GLSL}
uniform sampler2D tFoam;
varying vec2 vUv;
varying vec4 vLook;
varying vec3 vLight;
varying vec3 vBack;
varying vec2 vAir;
varying vec2 vCrest;
void main() {
  vec2 seed = vLook.y * vec2(3.1, 7.3);
  // One hooked fringe with density in its wet end and an increasingly open, curling trail. No round solid heads.
  vec4 t = texture2D(tFoam, vAir * vec2(0.72, 1.15) + seed + vec2(-0.23, 0.17) * vLook.z);
  vec4 fine = texture2D(tFoam, vAir.yx * vec2(-1.7, 2.1) + seed.yx + vec2(0.29, -0.41) * vLook.z);
  float turn = sin(vLook.y * 3.7) * vLook.w;
  float trail = 0.5 - 0.5 * vUv.x;
  float bend = (0.58 * trail * trail - 0.19) * turn;
  vec2 q = vec2(vUv.x - 0.09 * vLook.w, (vUv.y - bend) * mix(1.0, 1.61 - 0.42 * trail, vLook.w));
  float r2 = dot(q, q);
  float fold = 0.86 * (t.r - 0.5) + 0.38 * (fine.g - 0.5);
  float veil = 1.0 - smoothstep(0.05, 1.25, r2 + 0.38 * fold);
  float body = 1.0 - smoothstep(0.04, 0.78, r2 + fold);
  float strings = smoothstep(0.24, 0.79 + 0.13 * vLook.z, 0.55 * t.g + 0.45 * fine.r + 0.16 * vUv.x * vLook.w);
  body = 0.26 * veil + 0.72 * body * strings;
  float touching = smoothstep(-0.11, 0.018, vCrest.x);
  float lifted = smoothstep(0.08, 0.25, vCrest.x + 0.13 * trail);
  body *= mix(1.0, touching * (1.0 - lifted), vCrest.y);
  body *= 1.0 - smoothstep(0.55, 1.0, max(abs(vUv.x), abs(vUv.y)));
  float alpha = clamp(body * vLook.x, 0.0, 1.0) * (1.0 - uSolo);
  vec3 col = vec3(0.95, 0.96, 0.96) * (vLight * (0.5 + 0.4 * fine.a) + vBack * (0.7 + 0.6 * strings));
  gl_FragColor = vec4(col * alpha, alpha);
}`;

export class Spindrift {
  readonly mesh: THREE.Mesh;
  private readonly geometry: THREE.InstancedBufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  /** x, z of the middle of the square the cards are dealt in, its side in metres. */
  readonly field = new THREE.Vector4(0, 0, 340, 0);
  /** Metres a crest must stand over the level sea before the wind takes its top, and how thick the spray is (0 none). */
  readonly gale = new THREE.Vector2(2.9, 0);

  constructor(count: number, uniforms: Record<string, THREE.IUniform>) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const seed = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) for (let k = 0; k < 4; k++) seed[i * 4 + k] = rand(9100 + k, i);
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
    g.instanceCount = count;
    this.geometry = g;
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { ...uniforms, uField: { value: this.field }, uGale: { value: this.gale } },
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
