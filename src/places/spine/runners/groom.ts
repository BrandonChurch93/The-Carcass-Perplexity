import * as THREE from 'three';
import { NOISE_GLSL, RIG_GLSL, RIG_UNIFORMS_GLSL } from '../shared/glsl';
import { BONES_GLSL, CARCASS_WIND_GLSL, LIGHT_GLSL } from './material';

export function tuftGeometry(guards: number, guardSpans: number, wool: number, woolSpans: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const own: number[] = [];
  const index: number[] = [];
  const unit = (v: number): number => v - Math.floor(v);
  for (let h = 0; h <= guards + wool; h++) {
    const kind = h < guards ? 0 : h < guards + wool ? 1 : 2;
    const sides = kind === 2 ? 5 : 3;
    const spans = kind === 2 ? 2 : kind === 1 ? woolSpans : guardSpans;
    const base = positions.length / 3;
    const k = h + 1;
    for (let s = 0; s <= spans; s++) {
      const arc = s / spans;
      const radius = kind === 2 ? ([0.27, 1, 0.12][s] ?? 0) : 1;
      for (let side = 0; side < sides; side++) {
        const angle = (side / sides + unit(0.317 * k)) * 2 * Math.PI;
        positions.push(Math.cos(angle) * radius, arc, Math.sin(angle) * radius);
        own.push(unit(k * 0.6180339887), unit(k * 0.7548776662), unit(k * 0.5698402910), kind);
      }
    }
    for (let s = 0; s < spans; s++) for (let side = 0; side < sides; side++) {
      const a = base + s * sides + side;
      const b = base + s * sides + (side + 1) % sides;
      index.push(a, a + sides, b, b, a + sides, b + sides);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('aStrand', new THREE.Float32BufferAttribute(own, 4));
  g.setIndex(index);
  return g;
}

export const PELT_VERTEX = /* glsl */ `
attribute vec3 aRoot;
attribute vec3 aCtrl;
attribute vec3 aTip;
attribute vec4 aCard;
attribute vec4 aLockBones;
attribute vec4 aStrand;
attribute vec4 aFiberFrame;
${RIG_GLSL}
${LIGHT_GLSL}
${BONES_GLSL}
#ifdef CARCASS_GROOM
${CARCASS_WIND_GLSL}
#endif
varying vec3 vLight;
varying vec4 vFiber;
varying vec4 vPelt;
varying float vLobe;

vec3 unitOr(vec3 v, vec3 fallback) {
  float lenSq = dot(v, v);
  return lenSq > 1e-10 ? v * inversesqrt(lenSq) : fallback;
}

void main() {
  #ifdef CARCASS_GROOM
  mat4 bone = modelMatrix;
  #else
  mat4 bone = modelMatrix * boneOf(aLockBones.xyz);
  #endif
  vec3 r = (bone * vec4(aRoot, 1.0)).xyz;
  vec3 c = (bone * vec4(aCtrl, 1.0)).xyz;
  vec3 e = (bone * vec4(aTip, 1.0)).xyz;
  vec3 n = unitOr(mat3(bone) * aFiberFrame.xyz, vec3(0.0, 1.0, 0.0));
  vec3 toLens = unitOr(cameraPosition - r, n);
  float visibleFace = smoothstep(-0.66, -0.48, dot(n, toLens));
  bool crystal = aStrand.w > 1.5;
  float shortHair = step(0.5, aStrand.w);
  float seed = aCard.y;
  float j = fract(seed * 17.371 + aStrand.x);
  float h = fract(seed * 7.339 + aStrand.y);
  float k = fract(seed * 5.181 + aStrand.z);
  float weather = aFiberFrame.w;
  float crust = smoothstep(0.41, 0.81, weather + 0.37 * aFiberFrame.y) * aCard.w;
  #ifdef CAVE_TUFT_PELT
  crust = smoothstep(0.38, 0.88, weather + 0.51 * aFiberFrame.y) * aCard.w;
  #endif
  if (visibleFace < 0.001 || (crystal && (crust < 0.48 || j < 0.29 || aFiberFrame.y < -0.08))) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  float size = length(modelMatrix[0].xyz);
  vec3 flow = e - r;
  float span = max(length(flow), 0.007);
  vec3 across = unitOr(cross(flow, n), unitOr(cross(n, vec3(0.0, 0.0, 1.0)), vec3(1.0, 0.0, 0.0)));
  float w = max(aCard.x * size, 0.002);
  float groupBend = sin(dot(aRoot, vec3(10.3, -12.7, 14.2)) + weather * 5.1);
  float matBend = span * (0.28 * groupBend + 0.26 * (2.0 * j - 1.0));
  float drift = (2.0 * h - 1.0) * (0.32 + 0.23 * (1.0 - crust)) * span;
  float loft = span * mix(0.03, 0.24, j) * (1.0 - 0.57 * crust);
  float loose = smoothstep(0.76, 0.98, k) * (1.0 - shortHair);
  #ifdef CARCASS_GROOM
  float reach = mix(mix(0.47, 0.94, k) + 0.10 * loose, mix(0.29, 0.56, k), shortHair);
  reach *= 1.0 - 0.19 * crust;
  #else
  float reach = mix(mix(0.30, 0.59, k) + 0.26 * loose, mix(0.23, 0.48, k), shortHair);
  reach *= 1.0 - 0.26 * crust;
  #endif
  vec3 p0 = r + across * ((2.0 * j - 1.0) * w * 0.95) - n * 0.001;
  vec3 p1 = mix(r, c, 0.92) + n * (loft + w * j) - across * (0.42 * matBend + 0.32 * drift);
  vec3 p2 = mix(c, e, 0.54) + across * (matBend + 0.72 * drift) + n * (loft * (0.10 + j) + 0.50 * w * shortHair);
  vec3 p3 = e + across * (0.20 * matBend - 0.64 * drift) + n * (loft * (j - 0.64) + span * 0.15 * loose);
  #ifdef CARCASS_GROOM
  float above = r.y - groundY(r);
  float free = smoothstep(0.012, 0.11, above) * (1.0 - 0.68 * crust) * aCard.w * (1.0 - 0.62 * shortHair);
  vec2 gale = carcassWind(r, 0.50 + 0.22 * h);
  vec3 force = uWind.xyz * (0.43 * gale.x + 0.06 * gale.y - 0.07)
             + vec3(-uWind.z * 0.07 * gale.y, (0.13 + 0.07 * loose) * gale.x + 0.06 * gale.y, uWind.x * 0.07 * gale.y);
  p1 += span * free * force * 0.08;
  p2 += span * free * force * 0.40;
  p3 += span * free * force;
  #endif

  // The strand and the frost are in the skin's frame, independent of the lens.
  float arc = position.y;
  float t = crystal ? 0.22 + 0.20 * k : arc * reach;
  float s = 1.0 - t;
  vec3 center = s * s * s * p0 + 3.0 * s * s * t * p1 + 3.0 * s * t * t * p2 + t * t * t * p3;
  vec3 direction = 3.0 * (s * s * (p1 - p0) + 2.0 * s * t * (p2 - p1) + t * t * (p3 - p2));
  #ifdef CAVE_TUFT_PELT
  // Each loose end curves out over the next lock, independent of its guide.
  float waveRate = 9.2 + 8.6 * j;
  float waveAt = waveRate * t + 6.283 * h;
  float waviness = w * (0.46 + 1.30 * j) * (1.0 - 0.57 * crust);
  vec3 wander = across * sin(waveAt) + n * (0.30 * cos(waveAt));
  center += t * waviness * wander;
  direction += waviness * (wander + t * waveRate * (across * cos(waveAt) - n * (0.30 * sin(waveAt))));
  #endif
  vec3 tangent = unitOr(direction, across);
  vec3 orthogonal = unitOr(across - tangent * dot(across, tangent), unitOr(cross(tangent, n), across));
  vec3 radialUp = cross(orthogonal, tangent);
  vec3 view = (viewMatrix * vec4(center, 1.0)).xyz;
  float pixel = 2.0 * max(-view.z, 0.012) / (projectionMatrix[1][1] * 2160.0);
  float taper = mix(1.0 - 0.94 * smoothstep(0.22, 1.0, arc), 1.0 - 0.85 * arc * arc, shortHair);
  float ownRadius = w * mix(0.039 + 0.038 * j, 0.086 + 0.058 * h, shortHair) * taper;
  #ifdef CAVE_TUFT_PELT
  ownRadius *= mix(0.66 + 0.17 * k, 1.06, shortHair);
  #else
  ownRadius *= mix(1.22, 1.16, shortHair);
  #endif
  float radius = max(ownRadius, 0.43 * pixel);
  vec3 radial = position.x * orthogonal + position.z * radialUp;
  center.y = max(center.y, groundY(center) + 0.003 + 0.002 * k);
  vec3 p = center + radial * radius;
  if (crystal) {
    // Low, irregular ice grains grow into the fibers, with their long edge along the mat.
    float grain = w * mix(0.12, 0.37, j * j) * (0.82 + 0.37 * crust);
    #ifdef CARCASS_GROOM
    grain *= 1.42;
    #endif
    float scallop = 0.88 + 0.23 * sin(19.0 * j + 7.3 * position.x + 3.4 * position.z + 11.0 * arc);
    center += n * (0.09 * w + 0.15 * grain);
    vec3 uneven = orthogonal * position.x + radialUp * position.z * (0.23 + 0.33 * h);
    p = center + grain * (scallop * uneven + (arc - 0.44) * (0.75 + 1.22 * k) * tangent);
    radial = unitOr(uneven + (arc - 0.5) * tangent * 1.8, radialUp);
  }
  vec3 lightNormal = unitOr(n * (crystal ? 0.49 : 0.88) + radial * (crystal ? 0.83 : 0.21), n);
  float cavity = mix(0.59, 1.0, smoothstep(0.02, 0.69, crystal ? 0.60 : arc));
  float floorShade = mix(0.66, 1.0, smoothstep(0.012, 0.13, center.y - groundY(center)));
  vLight = runnerLight(center, lightNormal) * (cavity * floorShade / 3.14159265);
  float halfAngle = dot(tangent, unitOr(KEY_DIR + toLens, n));
  vLobe = pow(max(0.0, 1.0 - halfAngle * halfAngle), 12.0) * (0.32 + 0.68 * max(dot(n, KEY_DIR), 0.0));
  vFiber = vec4(arc, h, visibleFace * (crystal ? 1.0 : min(1.0, ownRadius / radius)), dot(radial, toLens));
  vPelt = vec4(crust, aCard.w, weather, aStrand.w);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

export const PELT_FRAGMENT = /* glsl */ `
${RIG_UNIFORMS_GLSL}
${NOISE_GLSL}
uniform vec4 uTone;
varying vec3 vLight;
varying vec4 vFiber;
varying vec4 vPelt;
varying float vLobe;
void main() {
  float arc = vFiber.x;
  float j = vFiber.y;
  float du = fwidth(arc);
  float salt = vnoise(vec2(arc * (7.0 + 8.0 * j) + 32.0 * j, j * 35.0 + 13.0));
  salt = mix(salt, 0.5, smoothstep(0.025, 0.12, du));
  float nodule = step(1.5, vPelt.w);
  float wool = step(0.5, vPelt.w) - nodule;
  float frost = smoothstep(0.29, 0.85, vPelt.x + 0.46 * (salt - 0.50) + 0.12 * (j - 0.50)) * (0.58 + 0.38 * wool);
  frost *= smoothstep(0.10, 0.38, arc) * (1.0 - 0.54 * smoothstep(0.62, 0.98, arc));
  #ifdef CARCASS_GROOM
  vec3 hair = mix(vec3(0.31, 0.28, 0.23), vec3(0.69, 0.63, 0.53), smoothstep(0.06, 0.95, arc));
  hair *= mix(uTone.rgb, vec3(1.0), 0.6);
  #else
  vec3 hair = mix(uTone.rgb, vec3(dot(uTone.rgb, vec3(0.29, 0.54, 0.17))), 0.63)
            * mix(vec3(0.60, 0.55, 0.48), vec3(0.86, 0.83, 0.75), smoothstep(0.02, 0.85, arc));
  frost = max(frost, smoothstep(0.43, 0.88, vPelt.x + 0.26 * (salt - 0.5)) * (0.45 + 0.55 * wool)
                   * smoothstep(0.08, 0.23, arc) * (1.0 - smoothstep(0.48, 0.89, arc)));
  #endif
  hair *= (0.75 + 0.37 * j) * (0.77 + 0.25 * vPelt.z + 0.18 * salt) * mix(1.0, 0.90, wool);
  hair = mix(hair, vec3(0.058, 0.044, 0.036), smoothstep(0.10, 0.83, 1.0 - vPelt.y) * (0.49 + 0.30 * salt));
  vec3 ice = mix(vec3(0.48, 0.54, 0.63), vec3(0.89, 0.92, 0.95), 0.14 + 0.68 * salt);
  vec3 base = mix(hair, ice, max(frost, nodule));
  float gleam = vLobe * (0.037 + 0.047 * nodule * salt) * (0.48 + 0.52 * max(vFiber.w, 0.0));
  vec3 radiance = vLight * (base + gleam * vec3(0.84, 0.87, 1.0));
  float opacity = vFiber.z * mix(1.0 - smoothstep(0.84, 1.01, arc), 1.0, nodule);
  if (opacity < 0.022) discard;
  gl_FragColor = vec4(radiance * (1.0 - uSolo), opacity);
}`;
