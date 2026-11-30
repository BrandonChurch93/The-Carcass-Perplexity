import { RIG_GLSL } from '../shared/glsl';
import { DOME_TEAR_GLSL } from './shaders';

export const DOME_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vLocal;
varying vec4 vLife;
uniform sampler2D tGrain;
uniform sampler2D tFilmBackdrop;
uniform vec4 uFilmRect;
uniform float uFilmBend;
${RIG_GLSL}
${DOME_TEAR_GLSL}

const vec3 EXTINCTION = vec3(0.76, 2.56, 3.2);
const vec3 FILM_KEY = vec3(0.3898, 0.8872, -0.2499);
float filmLod;

vec4 filmGrain(vec2 uv, float frequency) {
  return textureLod(tGrain, uv, filmLod + log2(frequency));
}

vec2 skinThickness(vec3 at, vec4 life) {
  vec2 meridian = at.xz / max(length(at.xz), 0.1);
  float lower = 1.0 - max(at.y, 0.0);
  float drain = filmGrain(meridian * 1.13 + vec2(at.y * 0.11, -at.y * 0.045 + uTime * 0.012) + life.y * 2.6, 1.3).r;
  float run = smoothstep(0.46, 0.78, drain);
  float foot = lower * lower * lower;
  return vec2(0.026 + 0.07 * (1.0 - life.x) + 0.22 * foot + (0.014 + 0.06 * foot) * run, run);
}

// Coverage, rolled bead and its adjoining thinning band for one moving skin front.
vec3 tornSkin(vec3 at, vec4 life, vec4 detail, float footprint) {
  float phase = life.w;
  if (phase <= 0.0) return vec3(1.0, 0.0, 0.0);
  vec3 from = tearOrigin(life.y);
  float a = tearAngle(at, from);
  float edge = tearGap(at, from, a, life) - tearFront(phase) + (detail.g - 0.5) * phase * phase * 0.16;
  float rag = tearRag(a, life.y);
  float weak = tearWeak(a, life.y);
  // Narrow tendrils of film reach back from a few positions; each fails as its local strain grows.
  float tether = smoothstep(0.58, 0.86, rag) * smoothstep(0.15, 0.44, phase) * (1.0 - smoothstep(0.53, 0.90, phase + 0.10 * detail.b));
  edge += phase * phase * (0.106 * rag + 0.046 * weak - 0.21 * tether);
  float width = min(0.018, 0.0025 + footprint * 0.62);
  float localAge = phase + rag * smoothstep(0.36, 0.82, phase) * 0.068;
  float cover = (1.0 - smoothstep(-width, width, edge)) * (1.0 - smoothstep(0.88, 0.997, localAge));
  // A neck only parts alongside the opening. A few drawn-out sections survive until their own strain breaks them.
  float neck = (1.0 - smoothstep(0.025, 0.24, abs(edge))) * smoothstep(0.15, 0.53, at.y);
  float opens = smoothstep(0.30, 0.53, phase + 0.11 * weak);
  float strain = weak + 0.19 * (detail.r - 0.5) + 0.10 * rag;
  float split = neck * opens * smoothstep(0.09, 0.56, strain);
  // After the first hole takes the load, the hanging spans snap at different heights.
  float drawn = smoothstep(0.48, 0.73, phase + 0.075 * strain) * smoothstep(0.13, 0.43, at.y);
  float bands = 0.48 * sin(a * 5.0 + at.y * 18.0 + life.y * 17.0)
    + 0.36 * sin(a * 9.0 - at.y * 11.0 - life.y * 39.0) + 0.16 * rag;
  float parted = smoothstep(0.34, 0.65, drawn + 0.19 * bands) * smoothstep(0.12, 0.66, bands + 0.42 * strain);
  split = max(split, parted);
  cover *= 1.0 - split;
  float rim = smoothstep(0.006, 0.15, phase) * exp(-abs(edge) * (53.0 - 24.0 * phase));
  rim *= (0.42 + 0.58 * detail.r) * (1.0 - smoothstep(0.52, 0.88, phase) * smoothstep(0.18, 0.62, detail.b));
  rim *= (1.0 - 0.92 * split) * (1.0 - 0.68 * smoothstep(0.46, 0.84, localAge) * smoothstep(0.4, 0.76, detail.g + 0.18 * rag));
  float thinning = smoothstep(0.002, 0.16, phase) * (1.0 - smoothstep(0.012, 0.15 + 0.035 * rag, abs(edge))) * (1.0 - 0.42 * rim);
  thinning = max(thinning, drawn * (1.0 - 0.54 * rim));
  return vec3(mix(1.0, cover, smoothstep(0.0, 0.014, phase)), rim, thinning);
}

float filmFresnel(float nv) {
  float g = 1.0 - nv;
  return 0.0204 + 0.49 * g * g * g * g * g;
}

vec3 filmLight(vec3 ray, float detail, float runs) {
  float horizon = ray.y + (detail - 0.5) * 0.055;
  vec3 cloud = skyRadiance(normalize(vec3(ray.x, max(ray.y, 0.0) + 0.015, ray.z)));
  vec3 water = vec3(0.061, 0.021, 0.015) * uSkyZenith;
  vec3 scrub = vec3(0.18, 0.155, 0.143) * uSkyZenith;
  vec3 field = mix(mix(water, scrub, smoothstep(-0.13, 0.028, horizon)), cloud, smoothstep(-0.015, 0.22, horizon));
  float key = max(dot(ray, FILM_KEY), 0.0);
  float diffuseWindow = smoothstep(0.64, 0.955, key);
  float silverWindow = smoothstep(0.966, 0.998, key);
  return field + uSkyZenith * (1.15 * diffuseWindow * diffuseWindow + 13.0 * silverWindow * silverWindow * silverWindow) * (1.0 - 0.48 * runs);
}

void main() {
  float footprint = max(length(dFdx(vLocal)), length(dFdy(vLocal)));
  vec3 faceRaw = cross(dFdx(vWorld), dFdy(vWorld));
  filmLod = log2(max(footprint * float(textureSize(tGrain, 0).x), 1.0));

  vec3 view = normalize(cameraPosition - vWorld);
  vec3 nearAt = normalize(vLocal);
  float wide = max(0.01, vLife.z * (0.35 + 0.65 * vLife.x));
  float tall = wide * (0.22 + 0.5 * vLife.x);
  vec3 ray = normalize(-view / vec3(wide, tall, wide));
  vec3 exitAt = nearAt - 2.0 * dot(ray, nearAt) * ray;
  // Through the skirt the exit ray reaches a ruffled waterline, not the hard edge of an ellipsoid cut in half.
  float abovePool = uFilmBend > 0.0 ? smoothstep(-0.105, 0.135, exitAt.y) : smoothstep(-0.055, 0.045, exitAt.y);
  vec3 farAt = normalize(vec3(exitAt.x, max(0.0, exitAt.y), exitAt.z) + vec3(0.0, 1e-5, 0.0));

  vec4 dN = filmGrain(nearAt.xz * 2.8 + vLife.y * 7.0 + nearAt.y * 0.22, 3.1);
  vec4 dF = filmGrain(farAt.xz * 2.8 + vLife.y * 7.0 + farAt.y * 0.22, 3.1);
  vec4 flecks = filmGrain(nearAt.xz * 11.5 + vLife.y * 13.0, 11.5);
  vec2 kN = skinThickness(nearAt, vLife);
  vec2 kF = skinThickness(farAt, vLife);
  vec3 front = tornSkin(nearAt, vLife, dN, footprint);
  vec3 back = tornSkin(farAt, vLife, dF, footprint);
  // The exit interface is part of the unbroken light path through the skin, never an independently visible rear panel.
  // Once the front is gone the existing framebuffer shows the live pool and far bank at their proper screen positions.
  back.x *= front.x * abovePool;
  front.x *= smoothstep(-0.02, 0.065, vLocal.y);
  kN.x *= 1.0 - 0.63 * front.z;
  kF.x *= 1.0 - max(0.49 * back.z, 0.43 * front.z);

  vec3 nN = normalize(vNormal);
  vec3 face = faceRaw * inversesqrt(max(dot(faceRaw, faceRaw), 1e-20));
  if (dot(face, nN) < 0.0) face = -face;
  nN = normalize(mix(nN, face, 0.12 * smoothstep(0.045, 0.7, vLife.w) + 0.1 * front.z) + vec3(dN.b - 0.5, 0.35 * (flecks.r - 0.5), dN.a - 0.5) * 0.052);
  float loosen = smoothstep(0.11, 0.65, vLife.w);
  vec3 curl = vec3(dF.b - 0.5, (dF.r - 0.5) * 0.14, dF.a - 0.5) * (0.033 + 0.35 * loosen * back.y);
  vec3 nF = normalize(-farAt / vec3(wide, tall, wide) + curl);
  float nvN = clamp(dot(nN, view), 0.0, 1.0);
  float nvF = clamp(dot(nF, view), 0.0, 1.0);

  vec3 tN = mix(vec3(1.0), exp(-EXTINCTION * (kN.x + 0.29 * front.y) / max(nvN, 0.28)), front.x);
  vec3 tF = mix(vec3(1.0), exp(-EXTINCTION * (kF.x + 0.2 * back.y) / max(nvF, 0.31)), back.x);
  float fN = front.x * filmFresnel(nvN) * (1.0 - 0.45 * front.z);
  float fF = back.x * filmFresnel(nvF) * 0.72 * (1.0 - 0.57 * front.z);
  vec3 through = tN * tF * (1.0 - fN) * (1.0 - fF);

  float open = skyOpen(vWorld);
  vec3 above = skyIrradiance(vec3(0.0, 1.0, 0.0)) * open / 3.14159;
  vec3 dirt = vec3(0.1, 0.028, 0.02) * above;
  vec3 lightN = filmLight(reflect(-view, nN), dN.r, kN.y) * fN;
  vec3 lightF = filmLight(reflect(-view, nF), dF.r, kF.y) * fF;
  vec3 lit = (lightN + (1.0 - fN) * tN * lightF) * mix(0.58, 1.0, open);
  lit += dirt * ((1.0 - tN.g) + tN.g * (1.0 - tF.g) * 0.52);
  vec4 runnels = vec4(0.5);
  float gather = 0.0;
  if (uFilmBend > 0.0) {
    // What drains is organized along meridians: a few uneven runnels, with quiet film between them.
    vec2 meridian = nearAt.xz / max(length(nearAt.xz), 0.12);
    runnels = filmGrain(meridian * 0.79 + vec2(0.047, 0.089) * nearAt.y + vLife.y * 3.17 + vec2(0.0, 0.009 * uTime), 5.4);
    gather = smoothstep(0.47, 0.66, 0.78 * runnels.g + 0.22 * kN.y);
  }
  float grit = smoothstep(0.61, 0.73, 0.37 * dN.g + 0.63 * flecks.g) * smoothstep(0.48, 0.68, flecks.r) * front.x;
  if (uFilmBend > 0.0) grit *= 0.13 + 0.87 * gather;
  lit += mix(vec3(0.07, 0.031, 0.017), vec3(0.24, 0.15, 0.1), flecks.g) * above * grit * (0.35 + 0.65 * (1.0 - nearAt.y));

  vec2 uv = (gl_FragCoord.xy - uFilmRect.xy) * uFilmRect.zw;
  float inPlate = smoothstep(0.0, 0.017, min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y)));
  float coverage = front.x + back.x;
  if (coverage < 0.008) discard;
  vec3 reflection = rigOut(lit);
  float alpha = 1.0 - dot(through, vec3(0.22, 0.69, 0.09));
  gl_FragColor = vec4(reflection, alpha);
  if (uFilmBend > 0.0 && inPlate > 0.0) {
    vec3 bends = front.x * (refract(-view, nN, 0.75) + view) * (1.0 + 2.1 * kN.x)
      - 0.64 * back.x * (refract(-view, nF, 0.75) + view) * (1.0 + 2.1 * kF.x);
    float loose = smoothstep(0.45, 0.72, vLife.w);
    vec2 shift = (mat3(viewMatrix) * bends).xy * uFilmBend * uFilmRect.zw * (1.0 - 0.61 * front.z) * (1.0 - loose * (1.0 - 0.54 * front.y) * 0.60);
    float wall = kN.x * front.x + kF.x * back.x;
    // Very low rays cross the far bank through the film. Small variations in the draining wall spread that horizon
    // vertically, while the rest of the pool remains legible through the cap. This only changes the intervening film.
    float waterline = (1.0 - smoothstep(0.055, 0.15, abs(view.y - 0.01))) * clamp(0.9 * front.x + 0.45 * back.x, 0.0, 1.0) * (1.0 - 0.71 * front.z);
    vec2 smears = (runnels.rb - 0.5) * vec2(0.19, 1.15);
    smears += vec2(dN.g - dF.b, 2.0 * (dN.b - dF.g)) * (0.085 * gather);
    smears *= waterline;
    vec2 seen = uv + (shift + smears * uFilmRect.zw * uFilmBend) * inPlate;
    vec2 scatter = vec2(0.56, 1.0) * uFilmRect.zw * uFilmBend * (0.05 + 0.55 * wall);
    vec3 incident = textureLod(tFilmBackdrop, clamp(seen, 0.0, 1.0), 0.0).rgb * 0.54;
    incident += textureLod(tFilmBackdrop, clamp(seen + scatter, 0.0, 1.0), 0.0).rgb * 0.23;
    incident += textureLod(tFilmBackdrop, clamp(seen - scatter, 0.0, 1.0), 0.0).rgb * 0.23;
    if (waterline > 0.002) {
      // Integrate a low ray across the uneven back wall rather than stippling the entire skirt.
      vec2 spread = vec2(0.09, 0.23 + 0.16 * runnels.r) * uFilmRect.zw * uFilmBend;
      vec3 blurred = textureLod(tFilmBackdrop, clamp(seen, 0.0, 1.0), 0.0).rgb * 0.20;
      blurred += (textureLod(tFilmBackdrop, clamp(seen + spread, 0.0, 1.0), 0.0).rgb
        + textureLod(tFilmBackdrop, clamp(seen - spread, 0.0, 1.0), 0.0).rgb) * 0.18;
      blurred += (textureLod(tFilmBackdrop, clamp(seen + 2.0 * spread, 0.0, 1.0), 0.0).rgb
        + textureLod(tFilmBackdrop, clamp(seen - 2.0 * spread, 0.0, 1.0), 0.0).rgb) * 0.13;
      blurred += (textureLod(tFilmBackdrop, clamp(seen + 3.0 * spread, 0.0, 1.0), 0.0).rgb
        + textureLod(tFilmBackdrop, clamp(seen - 3.0 * spread, 0.0, 1.0), 0.0).rgb) * 0.09;
      incident = mix(incident, blurred, 0.84 * waterline);
    }
    gl_FragColor = vec4(reflection + max(incident, vec3(0.0)) * through * inPlate, mix(alpha, 1.0, inPlate));
  }
}`;
