import { RIG_GLSL } from '../shared/glsl';
import { DOME_TEAR_GLSL } from './shaders';

export const DOME_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vLocal;
varying vec4 vLife;
varying float vIntact;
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

float siltHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1099, 0.1379));
  p += dot(p, p.yzx + 19.19);
  return fract((p.x + p.y) * p.z);
}

float siltAt(vec3 p) {
  vec3 cell = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec4 bottom = vec4(siltHash(cell), siltHash(cell + vec3(1, 0, 0)), siltHash(cell + vec3(0, 1, 0)), siltHash(cell + vec3(1, 1, 0)));
  vec4 top = vec4(siltHash(cell + vec3(0, 0, 1)), siltHash(cell + vec3(1, 0, 1)), siltHash(cell + vec3(0, 1, 1)), siltHash(cell + vec3(1)));
  vec4 slice = mix(bottom, top, f.z);
  return mix(mix(slice.x, slice.y, f.x), mix(slice.z, slice.w, f.x), f.y);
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

float catchSpot(vec2 delta, vec2 scale) {
  vec2 q = delta / scale;
  return exp2(-2.0 * dot(q, q));
}

float wetCatch(vec3 ray) {
  float key = dot(ray, FILM_KEY);
  if (key <= 0.966) return 0.0;
  // The sharp catch is a tight, soft reflection with a few uneven reflections of the same light
  // on adjoining folds. Work in angular space so the glints slide with the growing film, not its silt grid.
  vec2 p = vec2(dot(ray, vec3(0.5397, 0.0, 0.8418)), dot(ray, vec3(0.7469, -0.4630, -0.4788)));
  float core = 18.4 * catchSpot(p - vec2(-0.008, 0.006), vec2(0.070, 0.058));
  core += 4.9 * catchSpot(p - vec2(0.027, -0.017), vec2(0.038, 0.029));
  float spill = 13.4 * catchSpot(p - vec2(-0.101, 0.059), vec2(0.022, 0.016));
  spill += 10.2 * catchSpot(p - vec2(0.082, 0.064), vec2(0.017, 0.021));
  spill += 8.7 * catchSpot(p - vec2(0.106, -0.042), vec2(0.018, 0.013));
  spill += 7.1 * catchSpot(p - vec2(-0.060, -0.083), vec2(0.013, 0.015));
  spill += 6.2 * catchSpot(p - vec2(-0.025, 0.102), vec2(0.011, 0.011));
  return (core + spill) * smoothstep(0.966, 0.978, key);
}

vec3 filmLight(vec3 ray, vec3 sharpRay, float detail, float runs, float glints, float intact, float direct) {
  float horizon = ray.y + (detail - 0.5) * 0.055;
  vec3 cloud = skyRadiance(normalize(vec3(ray.x, max(ray.y, 0.0) + 0.015, ray.z)));
  vec3 water = vec3(0.061, 0.021, 0.015) * uSkyZenith;
  vec3 scrub = vec3(0.18, 0.155, 0.143) * uSkyZenith;
  vec3 field = mix(mix(water, scrub, smoothstep(-0.13, 0.028, horizon)), cloud, smoothstep(-0.015, 0.22, horizon));
  float key = max(dot(ray, FILM_KEY), 0.0);
  float diffuseWindow = smoothstep(0.64, 0.955, key);
  float silverWindow = smoothstep(0.966, 0.998, key);
  float bright = 13.0 * silverWindow * silverWindow * silverWindow;
  if (intact > 0.0) {
    float pin = smoothstep(0.990, 0.999, key);
    float pepper = smoothstep(0.45, 0.72, glints);
    float scattered = (0.9 + 5.1 * pepper) * silverWindow * silverWindow + 18.0 * pin * pin * (0.58 + 0.42 * pepper);
    if (direct > 0.0) scattered = mix(scattered, wetCatch(sharpRay), direct);
    bright = mix(bright, scattered, intact);
  }
  return field + uSkyZenith * (1.15 * diffuseWindow * diffuseWindow + bright) * (1.0 - 0.48 * runs);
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
  float floc = 0.0;
  float glints = 0.5;
  vec3 wrinkle = vec3(0.0);
  vec3 facets = vec3(0.0);
  if (vIntact > 0.0) {
    float az = atan(nearAt.z, nearAt.x + 1e-7);
    float slack = 0.57 * sin(az * 3.0 + 0.45 + uTime * 0.78) + 0.43 * sin(az * 7.0 - 1.38 - uTime * 1.1);
    // Sample the same slow, cloudy suspension at two depths in the skin; no flat projection stretches into marks.
    vec3 drift = vWorld - vec3(0.016, 0.067, -0.019) * uTime;
    vec3 silt = drift * vec3(8.7, 9.6, 9.4) + vec3(11.17, 5.49, 0.57);
    float mass = 0.69 * siltAt(silt) + 0.31 * siltAt(silt - view * 0.82);
    float folds = siltAt(drift * vec3(27.0, 17.0, 23.0) + vec3(3.71, 8.14, 0.34) + mass * 1.36);
    float spark = siltAt(drift * 82.0 + vec3(0.7, 4.6, 17.1));
    float pepper = siltAt(drift.zyx * 67.0 + vec3(2.13, 1.5, 6.8));
    float billow = 1.0 - smoothstep(0.13, 0.80, nearAt.y);
    float skirt = smoothstep(0.041 + 0.019 * slack, 0.19 + 0.09 * mass, vLocal.y);
    front.x *= mix(1.0, skirt, 0.82 * vIntact);
    back.x *= mix(1.0, skirt, 0.62 * vIntact);
    float cloudy = smoothstep(0.36, 0.71, 0.81 * mass + 0.19 * folds) * (0.38 + 0.62 * billow);
    float veins = (1.0 - smoothstep(0.012, 0.082, abs(folds - 0.42 + (mass - 0.5) * 0.32)))
      * smoothstep(0.33, 0.67, mass) * (0.30 + 0.70 * billow);
    floc = smoothstep(0.68, 0.88, 0.48 * mass + 0.52 * spark) * (0.33 + 0.67 * billow);
    kN.x += vIntact * (0.42 * cloudy + 0.13 * floc + 0.19 * veins - 0.059 * billow);
    kF.x += vIntact * (0.087 * billow * dF.r);
    glints = 0.75 * spark + 0.25 * pepper;
    wrinkle = vIntact * (vec3(folds, 0.51 * mass + 0.245, 1.0 - folds) - 0.5) * 0.074;
    // Keep the broad reflection's original small folds; they do not bend transmitted light.
    facets = vIntact * (vec3(spark, 0.65 * pepper + 0.175, 0.7 * pepper + 0.3 * (1.0 - spark)) - 0.5) * (0.090 + 0.10 * floc);
  }

  vec3 nN = normalize(vNormal);
  vec3 face = faceRaw * inversesqrt(max(dot(faceRaw, faceRaw), 1e-20));
  if (dot(face, nN) < 0.0) face = -face;
  nN = normalize(mix(nN, face, 0.12 * smoothstep(0.045, 0.7, vLife.w) + 0.1 * front.z + 0.27 * vIntact)
    + vec3(dN.b - 0.5, 0.35 * (flecks.r - 0.5), dN.a - 0.5) * 0.052 + wrinkle);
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
  vec3 glintNormal = nN;
  if (vIntact > 0.0) glintNormal = normalize(nN + facets);
  vec3 rayN = reflect(-view, glintNormal);
  vec3 rayF = reflect(-view, nF);
  vec3 sharpN = rayN;
  // Only the directly seen upper catch changes. The rear wall and mirror keep their original light path.
  float direct = uMirror < 0.5 ? smoothstep(0.26, 0.38, vLocal.y) : 0.0;
  if (vIntact > 0.0 && direct > 0.0) sharpN = reflect(-view, normalize(mix(nN, normalize(vNormal), 0.76)));
  vec3 lightN = filmLight(rayN, sharpN, dN.r, kN.y, glints, vIntact, direct) * fN;
  vec3 lightF = filmLight(rayF, rayF, dF.r, kF.y, flecks.g, vIntact, 0.0) * fF;
  vec3 lit = (lightN + (1.0 - fN) * tN * lightF) * mix(0.58, 1.0, open);
  lit += dirt * ((1.0 - tN.g) + tN.g * (1.0 - tF.g) * 0.52);
  lit += vIntact * vec3(0.093, 0.048, 0.032) * above * floc * front.x;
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
