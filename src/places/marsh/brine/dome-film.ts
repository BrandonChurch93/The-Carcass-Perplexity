import { RIG_GLSL } from '../shared/glsl';
import { DOME_TEAR_GLSL } from './shaders';

export const DOME_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vLocal;
varying vec4 vLife;
varying float vOpeningPhase;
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

// Sparse two-lobed inclusions, not the crests of the density noise. Each seed and its support stay
// inside its cell; the transition is filtered in cell units before the projected size falls below a pixel.
// Returns the body, its lit edge, and the seed used to distinguish rusty fines from mineral grains.
vec3 sedimentFloc(vec3 p, float footprint) {
  vec3 r = fract(floor(p) * vec3(0.1031, 0.11369, 0.13787));
  r += dot(r, r.yzx + 28.73);
  r = fract((r.xxy + r.yzz) * r.zyx);
  float id = fract(dot(r, vec3(1.73, 4.27, 2.39)));
  vec3 q = fract(p) - (0.5 + (r - 0.5) * 0.274);
  q.x += (r.z - 0.5) * q.y * 0.37;
  q.z += (r.y - 0.5) * q.x * 0.30;
  float size = 0.084 + 0.104 * id * id;
  float d = length(q * vec3(1.04 - 0.16 * r.x, 1.1 + 0.23 * r.y, 1.06));
  vec3 side = (r - 0.5) * 0.145 + vec3(0.047, -0.021, 0.024);
  d = min(d, length((q - side) * vec3(1.29, 1.75, 1.44)) + size * 0.20);
  float aa = clamp(0.61 * footprint, 0.012, 0.115);
  float kept = 1.0 - smoothstep(0.125, 0.43, footprint);
  float c = (1.0 - smoothstep(size - aa, size + aa, d)) * kept * smoothstep(0.13, 0.33, r.y);
  float rim = c * smoothstep(0.27 * size, size + aa, d) * smoothstep(-0.025, 0.085, dot(q, vec3(-0.39, 0.89, -0.24)));
  return vec3(c, rim, id);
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
  vec3 worldDx = dFdx(vWorld);
  vec3 worldDy = dFdy(vWorld);
  vec3 faceRaw = cross(worldDx, worldDy);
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
  vec4 opening = vec4(vLife.xyz, vOpeningPhase);
  vec3 front = tornSkin(nearAt, opening, dN, footprint);
  vec3 back = tornSkin(farAt, opening, dF, footprint);
  // The exit interface is part of the unbroken light path through the skin, never an independently visible rear panel.
  // Once the front is gone the existing framebuffer shows the live pool and far bank at their proper screen positions.
  back.x *= front.x * abovePool;
  front.x *= smoothstep(-0.02, 0.065, vLocal.y);
  kN.x *= 1.0 - 0.63 * front.z;
  kF.x *= 1.0 - max(0.49 * back.z, 0.43 * front.z);
  float glints = 0.5;
  vec3 wrinkle = vec3(0.0);
  vec3 facets = vec3(0.0);
  vec3 chamberThrough = vec3(1.0);
  vec3 pigment = vec3(0.0);
  vec3 trapped = vec3(1.0);
  float pins = 0.0;
  float diffusion = 0.0;
  if (vIntact > 0.0) {
    float az = atan(nearAt.z, nearAt.x + 1e-7);
    float slack = 0.57 * sin(az * 3.0 + 0.45 + uTime * 0.78) + 0.43 * sin(az * 7.0 - 1.38 - uTime * 1.1);
    // Keep the existing reflection geometry and the uneven skirt. These fields no longer do double duty as all of the pigment.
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
    float floc = smoothstep(0.68, 0.88, 0.48 * mass + 0.52 * spark) * (0.33 + 0.67 * billow);
    glints = 0.75 * spark + 0.25 * pepper;
    wrinkle = vIntact * (vec3(folds, 0.51 * mass + 0.245, 1.0 - folds) - 0.5) * 0.074;
    // Keep the broad reflection's original small folds; they do not bend transmitted light.
    facets = vIntact * (vec3(spark, 0.65 * pepper + 0.175, 0.7 * pepper + 0.3 * (1.0 - spark)) - 0.5) * (0.090 + 0.10 * floc);

    // Two local skin deposits and a separate suspended load. The interior path uses the actual ellipsoid
    // chord, clipped at the pool, so the cap and the tangent have no painted band of red at the silhouette.
    float chord = length((exitAt - nearAt) * vec3(wide, tall, wide));
    float exitToPool = vWorld.y / max(view.y, 0.01);
    chord = mix(chord, min(chord, max(exitToPool, 0.0)), smoothstep(0.01, 0.05, view.y));
    float width = max(length(worldDx), length(worldDy));
    vec3 rear = drift - view * chord;
    vec3 middle = drift - view * (0.38 * chord);
    float stirred = siltAt(middle * vec3(6.6, 13.0, 7.2) + vec3(13.72, 9.33, 2.71));
    float cloudMass = smoothstep(0.27, 0.75, 0.76 * stirred + 0.24 * mass);
    float bodyPath = chord * billow * (0.12 + 0.81 * cloudMass);
    float material = vIntact * smoothstep(0.048, 0.24, vLocal.y);
    float stained = smoothstep(0.31, 0.74, 0.57 * mass + 0.30 * stirred + 0.13 * folds) * material * billow;
    chamberThrough = exp(-vec3(2.68, 4.74, 5.49) * bodyPath * material - vec3(0.55, 1.57, 1.83) * stained);
    // A suspended stain shorts the diffuse return from the back wall; the reflection off the near wet skin stays clean.
    float diffuseReturn = mix(1.0, mix(0.49, 0.83, chamberThrough.g), material * billow);
    trapped = diffuseReturn * mix(vec3(1.0), vec3(0.58, 0.41, 0.36), stained);
    diffusion = material * (0.41 + 0.59 * smoothstep(0.007, 0.38, bodyPath));

    vec3 surfFloc = sedimentFloc(drift * 21.8 + vec3(1.79, 4.31, 9.72), width * 21.8);
    vec3 rearFloc = sedimentFloc(rear * 29.3 + vec3(7.51, 3.34, 1.81), width * 40.0);
    vec3 fleckFloc = sedimentFloc(drift * 118.0 + vec3(2.73, 16.16, 13.17), width * 118.0);
    float stria = mix(0.53, 1.0, smoothstep(0.26, 0.76, 0.66 * mass + 0.34 * folds));
    float deposits = stria * (0.36 + 0.64 * billow);
    float onRear = abovePool * smoothstep(0.06, 0.39, chord);
    float skinStock = 0.42 * cloudy + 0.13 * floc + 0.19 * veins - 0.059 * billow;
    float skinSilt = 0.24 * cloudy + 0.068 * veins + 0.084 * stained + deposits * (0.42 * surfFloc.x + 0.11 * fleckFloc.x);
    kN.x += mix(vIntact * skinStock, vIntact * skinSilt, material);
    kF.x += vIntact * (0.087 * billow * dF.r) + material * onRear * (0.046 * cloudMass + 0.21 * rearFloc.x);
    pigment = mix(vIntact * vec3(0.093, 0.048, 0.032) * floc, vec3(0.031, 0.011, 0.007) * (1.0 - chamberThrough.g)
      + deposits * vec3(0.36, 0.183, 0.079) * (surfFloc.y + 0.041 * surfFloc.x)
      + deposits * vec3(0.091, 0.047, 0.025) * rearFloc.y * onRear * chamberThrough.g, material);
    pins = material * fleckFloc.x * smoothstep(0.44, 0.93, fleckFloc.z) * stria;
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
  through *= chamberThrough;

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
  vec3 lit = (lightN + (1.0 - fN) * tN * chamberThrough * lightF) * mix(0.58, 1.0, open);
  lit += dirt * trapped * ((1.0 - tN.g) + tN.g * (1.0 - tF.g) * 0.52);
  lit += pigment * above * front.x;
  float pinKey = smoothstep(0.79, 0.987, dot(sharpN, FILM_KEY));
  lit += vec3(0.86, 0.77, 0.66) * above * front.x * pins * (0.051 + 0.71 * pinKey * pinKey);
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
    // Mud diffuses the transmitted bank before the wet front surface reflects it again; do not alter the sharp catch.
    vec2 seen = uv + (shift + smears * uFilmRect.zw * uFilmBend) * inPlate * (1.0 - 0.68 * diffusion);
    vec2 scatter = vec2(0.56, 1.0) * uFilmRect.zw * uFilmBend * (0.05 + 0.55 * wall + 0.33 * diffusion);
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
      incident = mix(incident, blurred, 0.84 * waterline * (1.0 - 0.65 * diffusion));
    }
    gl_FragColor = vec4(reflection + max(incident, vec3(0.0)) * through * inPlate, mix(alpha, 1.0, inPlate));
  }
}`;
