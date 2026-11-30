import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { SHARP_PX } from './focus';
import type { Look } from './stage';

export const DIAGNOSTICS = ['invalid', 'depth', 'standins', 'motion', 'solo', 'focus'] as const;
export type Diagnostic = (typeof DIAGNOSTICS)[number] | null;

const LEVELS = 6;

export const QUAD_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

export const HASH_GLSL = /* glsl */ `
uint mix32(uint h) {
  h ^= h >> 16; h *= 0x7feb352dU; h ^= h >> 15; h *= 0x846ca68bU; h ^= h >> 16;
  return h;
}
uint hash2(uint a, uint b) {
  return mix32(((mix32(a) ^ 0x9e3779b9U) * 0x85ebca6bU) ^ mix32(b + 0x632be5abU));
}
float rnd(ivec2 p, uint k) {
  return float(hash2(hash2(uint(p.x), uint(p.y)), k) >> 8) / 16777216.0;
}`;

const CLEAN_GLSL = /* glsl */ `
vec3 clean(vec3 c) {
  return mix(clamp(c, 0.0, 60000.0), vec3(0.0), isnan(c));
}`;

const LENS_SCATTER = { bloomTail: 0.18, kneePart: 0.50, kneeFloor: 0.15, haloStart: 1.25, haloKnee: 0.75, haloTail: 0.25 } as const;
export const LENS_CORE_KERNEL = [1 / 16, 4 / 16, 6 / 16, 4 / 16, 1 / 16] as const;
const LENS_SKIRT_KERNEL = [0.27, 0.55, 0.18] as const;
const CORE_SIDE = LENS_CORE_KERNEL[3] + LENS_CORE_KERNEL[4];
const CORE_OFFSET = (LENS_CORE_KERNEL[3] + 2 * LENS_CORE_KERNEL[4]) / CORE_SIDE;

const finiteOr = (n: number | undefined, fallback: number): number => typeof n === 'number' && Number.isFinite(n) ? n : fallback;
const smoothUnit = (t: number): number => {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2 * u);
};

export function opticalBloomSettings(option: Look['lensBloom']): { gain: number; threshold: number; skirt: number } | null {
  const gain = Math.min(0.18, finiteOr(option?.[0], 0));
  if (gain <= 0) return null;
  return { gain, threshold: Math.min(16, Math.max(0.05, finiteOr(option?.[1], 0.75))), skirt: Math.max(0, Math.min(0.40, finiteOr(option?.[2], 0.18))) };
}

export function opticalBloomMask(exposedLuma: number, threshold: number): number {
  const e = Math.max(exposedLuma - threshold, 0);
  const knee = Math.max(LENS_SCATTER.kneeFloor, LENS_SCATTER.kneePart * threshold);
  return e * smoothUnit(e / knee) / (Math.max(exposedLuma, 0.000001) * (1 + LENS_SCATTER.bloomTail * e));
}

export function opticalHalationSource(exposedLuma: number): number {
  const e = Math.max(exposedLuma - LENS_SCATTER.haloStart, 0);
  return e * smoothUnit(e / LENS_SCATTER.haloKnee) / (1 + LENS_SCATTER.haloTail * e);
}

/** At the smaller delivery sizes, fold unresolved skirt energy into the finest available level. */
export function opticalBloomProfile(skirt: number, height: number): [number, number, number, number] {
  const profile: [number, number, number, number] = [1 - skirt, 0, 0, 0];
  const shift = height < 720 ? 2 : height < 1440 ? 1 : 0;
  LENS_SKIRT_KERNEL.forEach((w, i) => {
    const level = Math.max(0, i + 1 - shift);
    profile[level] = profile[level]! + skirt * w;
  });
  return profile;
}

const LENS_EXTRACT_FRAGMENT = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uSize;
uniform float uExposure;
uniform float uThreshold;
uniform float uHalationOn;
${CLEAN_GLSL}
vec4 extractLight(vec3 signal) {
  vec3 scene = clean(signal);
  float y = dot(scene * uExposure, vec3(0.2126, 0.7152, 0.0722));
  vec4 rays = vec4(0.0);
  if (uThreshold > 0.0) {
    float e = max(y - uThreshold, 0.0);
    float knee = max(${LENS_SCATTER.kneeFloor}, ${LENS_SCATTER.kneePart.toFixed(2)} * uThreshold);
    float spread = e * smoothstep(0.0, knee, e) / (max(y, 0.000001) * (1.0 + ${LENS_SCATTER.bloomTail} * e));
    rays.rgb = scene * spread;
  }
  if (uHalationOn > 0.5) {
    float halo = max(y - ${LENS_SCATTER.haloStart}, 0.0);
    rays.a = halo * smoothstep(0.0, ${LENS_SCATTER.haloKnee}, halo) / (1.0 + ${LENS_SCATTER.haloTail} * halo);
  }
  return rays;
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy) * 2;
  ivec2 last = ivec2(uSize) - 1;
  vec4 sum = vec4(0.0);
  for (int k = 0; k < 4; k++) sum += extractLight(texelFetch(tSrc, min(last, p + ivec2(k & 1, k >> 1)), 0).rgb);
  gl_FragColor = sum * 0.25;
}`;

const LENS_CORE_FRAGMENT = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uAxis;
uniform float uPack;
varying vec2 vUv;
void main() {
  vec2 d = uAxis * ${CORE_OFFSET};
  vec4 v = ${LENS_CORE_KERNEL[2]} * textureLod(tSrc, vUv, 0.0);
  v += ${CORE_SIDE} * (textureLod(tSrc, vUv - d, 0.0) + textureLod(tSrc, vUv + d, 0.0));
  gl_FragColor = uPack > 0.5 ? v.argb : v;
}`;

// The tight pass carries exposed halation in red and scene-linear bloom in green, blue and alpha.
const LENS_COMBINE_FRAGMENT = /* glsl */ `
uniform sampler2D tCore;
uniform sampler2D tQuarter;
uniform sampler2D tEighth;
uniform sampler2D tSixteenth;
uniform vec4 uProfile;
varying vec2 vUv;
void main() {
  vec3 c = textureLod(tCore, vUv, 0.0).gba * uProfile.x;
  if (uProfile.y > 0.0) c += textureLod(tQuarter, vUv, 0.0).rgb * uProfile.y;
  if (uProfile.z > 0.0) c += textureLod(tEighth, vUv, 0.0).rgb * uProfile.z;
  if (uProfile.w > 0.0) c += textureLod(tSixteenth, vUv, 0.0).rgb * uProfile.w;
  gl_FragColor = vec4(c, 1.0);
}`;

const DOWN_FRAGMENT = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uKaris;
varying vec2 vUv;
${CLEAN_GLSL}
vec3 tap(float x, float y) {
  return clean(texture2D(tSrc, vUv + vec2(x, y) * uTexel).rgb);
}
float karis(vec3 c) {
  return 1.0 / (1.0 + dot(c, vec3(0.2126, 0.7152, 0.0722)));
}
void main() {
  vec3 a = tap(-2.0, 2.0), b = tap(0.0, 2.0), c = tap(2.0, 2.0);
  vec3 d = tap(-2.0, 0.0), e = tap(0.0, 0.0), f = tap(2.0, 0.0);
  vec3 g = tap(-2.0, -2.0), h = tap(0.0, -2.0), i = tap(2.0, -2.0);
  vec3 j = tap(-1.0, 1.0), k = tap(1.0, 1.0), l = tap(-1.0, -1.0), m = tap(1.0, -1.0);
  vec3 o;
  if (uKaris > 0.5) {
    vec3 g0 = (a + b + d + e) * 0.25;
    vec3 g1 = (b + c + e + f) * 0.25;
    vec3 g2 = (d + e + g + h) * 0.25;
    vec3 g3 = (e + f + h + i) * 0.25;
    vec3 g4 = (j + k + l + m) * 0.25;
    float w0 = karis(g0) * 0.125, w1 = karis(g1) * 0.125, w2 = karis(g2) * 0.125, w3 = karis(g3) * 0.125, w4 = karis(g4) * 0.5;
    o = (g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4) / (w0 + w1 + w2 + w3 + w4);
  } else {
    o = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
  }
  gl_FragColor = vec4(o, 1.0);
}`;

const UP_FRAGMENT = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uRadius;
varying vec2 vUv;
void main() {
  vec2 d = uTexel * uRadius;
  vec3 o = texture2D(tSrc, vUv).rgb * 4.0;
  o += (texture2D(tSrc, vUv + vec2(-d.x, 0.0)).rgb + texture2D(tSrc, vUv + vec2(d.x, 0.0)).rgb
      + texture2D(tSrc, vUv + vec2(0.0, -d.y)).rgb + texture2D(tSrc, vUv + vec2(0.0, d.y)).rgb) * 2.0;
  o += texture2D(tSrc, vUv + vec2(-d.x, -d.y)).rgb + texture2D(tSrc, vUv + vec2(d.x, -d.y)).rgb
     + texture2D(tSrc, vUv + vec2(-d.x, d.y)).rgb + texture2D(tSrc, vUv + vec2(d.x, d.y)).rgb;
  gl_FragColor = vec4(o / 16.0, 1.0);
}`;

const TONE_LIMITS = { toePivot: 0.28, shoulderDisplayStart: 0.96 } as const;

export const PRINT_TONE_GLSL = /* glsl */ `
#ifdef LOOK_PRINT_SHOULDER
float shoulderPeak(float peak, float start, float headroom) {
  float excess = max(peak - start, 0.0);
  return min(peak, start) + excess / (1.0 + excess / headroom);
}
vec3 printShoulder(vec3 c, float start, float headroom) {
  float peak = max(c.r, max(c.g, c.b));
  if (peak <= start) return c;
  return c * (shoulderPeak(peak, start, headroom) / peak);
}
#endif
#ifdef LOOK_PRINT_TOE
float printToeLuma(float y, float contrast, float amount) {
  // A Hermite segment meets the original contrast grade at its value and slope.
  const float pivot = ${TONE_LIMITS.toePivot};
  if (y >= pivot) return (y - 0.5) * contrast + 0.5;
  float t = max(0.0, y / pivot);
  float slope = 1.0 - amount;
  float meet = ((pivot - 0.5) * contrast + 0.5) / pivot;
  return y * (slope + t * (3.0 * meet - 2.0 * slope - contrast + t * (slope + contrast - 2.0 * meet)));
}
vec3 printToe(vec3 c, float y, float contrast, float amount) {
  const float pivot = ${TONE_LIMITS.toePivot};
  if (y >= pivot) return (c - 0.5) * contrast + 0.5;
  float level = printToeLuma(y, contrast, amount);
  float safeChroma = level / max(y - min(c.r, min(c.g, c.b)), 0.00001);
  float chroma = mix(min(contrast, safeChroma), contrast, smoothstep(0.18, pivot, y));
  return vec3(level) + (c - y) * chroma;
}
#endif
`;

export const PRINT_FINISH_GLSL = /* glsl */ `
#ifdef LOOK_HALATION
float printHalationScatter(float localLuma, float haloSignal) {
  // The exposed-light surround is bounded and kept off the bright core.
  float surround = max(haloSignal, 0.0);
  return (1.0 - smoothstep(0.20, 1.25, localLuma)) * surround / (1.0 + 2.0 * surround);
}
#endif
#ifdef LOOK_PRINT_VIGNETTE
float printFalloff(float radius2, float cornerLoss) {
  float slope = inversesqrt(1.0 - cornerLoss) - 1.0;
  float ray = 1.0 + slope * radius2;
  return 1.0 / (ray * ray);
}
#endif
#ifdef LOOK_PRINT_SPLIT
float printShadowWeight(float y) {
  return smoothstep(0.0, 0.12, y) * (1.0 - smoothstep(0.18, 0.5, y));
}
float printHighlightWeight(float y) {
  return smoothstep(0.48, 0.73, y) * (1.0 - smoothstep(0.87, 1.0, y));
}
vec3 printSplit(vec3 c, vec3 shadows, vec3 highlights) {
  const vec3 coeffs = vec3(0.2126, 0.7152, 0.0722);
  float y = dot(c, coeffs);
  vec3 delta = c * (shadows * printShadowWeight(y) + highlights * printHighlightWeight(y));
  delta -= dot(delta, coeffs);
  float low = min(c.r, min(c.g, c.b));
  float high = max(c.r, max(c.g, c.b));
  float rise = max(0.00001, max(delta.r, max(delta.g, delta.b)));
  float fall = max(0.00001, -min(delta.r, min(delta.g, delta.b)));
  float strength = clamp(min((1.0 - high) / rise, low / fall), 0.0, 1.0);
  return c + delta * strength;
}
#endif
#ifdef LOOK_PRINT_GRAIN
float printGrainEnvelope(float y) {
  return smoothstep(0.022, 0.24, y) * (1.0 - smoothstep(0.62, 0.965, y));
}
float printGrainAt(vec2 pixel, float pitch, uint k) {
  uint h = mix32(k);
  vec2 phase = vec2(float(h & 65535u), float(h >> 16)) / 65536.0;
  vec2 p = mat2(0.8, 0.6, -0.6, 0.8) * pixel / max(pitch, 1.0) + phase;
  vec2 i = floor(p);
  ivec2 q = ivec2(i);
  vec2 f = p - i;
  f *= f * (3.0 - 2.0 * f);
  float a = rnd(q, k), b = rnd(q + ivec2(1, 0), k), c = rnd(q + ivec2(0, 1), k), d = rnd(q + ivec2(1, 1), k);
  return (mix(mix(a, b, f.x), mix(c, d, f.x), f.y) - 0.5) * min(pitch, 1.0);
}
#endif
`;

const FINAL_FRAGMENT = /* glsl */ `
${THREE.ShaderChunk.tonemapping_pars_fragment}
uniform sampler2D tAccum;
uniform sampler2D tBloom;
uniform sampler2D tDepth;
uniform sampler2D tCoc;
uniform vec2 uFocus;
uniform vec2 uSize;
uniform float uExposure;
uniform vec3 uFire;
uniform float uBloom;
uniform float uVignette;
uniform float uGrain;
uniform float uSaturation;
uniform float uContrast;
uniform vec3 uTint;
uniform float uNear;
uniform float uFar;
uniform int uSeq;
uniform int uDiag;
uniform float uPlain;
#ifdef LOOK_PRINT_SHOULDER
uniform vec2 uPrintShoulder;
#endif
#ifdef LOOK_PRINT_TOE
uniform float uPrintToe;
#endif
#ifdef LOOK_PRINT_SPLIT
uniform vec3 uPrintShadows;
uniform vec3 uPrintHighlights;
#endif
#ifdef LOOK_PRINT_VIGNETTE
uniform float uPrintVignette;
#endif
#ifdef LOOK_PRINT_GRAIN
uniform vec2 uPrintGrain;
#endif
#ifdef LOOK_HALATION
uniform sampler2D tHalation;
uniform float uHalation;
#endif
varying vec2 vUv;
${HASH_GLSL}
${CLEAN_GLSL}
${PRINT_TONE_GLSL}
${PRINT_FINISH_GLSL}
vec3 toSrgb(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
float grainAt(vec2 p, uint k) {
  vec2 i = floor(p);
  vec2 f = p - i;
  ivec2 q = ivec2(i);
  float a = rnd(q, k), b = rnd(q + ivec2(1, 0), k), c = rnd(q + ivec2(0, 1), k), d = rnd(q + ivec2(1, 1), k);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y) - 0.5;
}
void main() {
  vec3 raw = texture2D(tAccum, vUv).rgb;
  if (uDiag == 1) {
    bool bad = any(isnan(raw)) || any(isinf(raw)) || any(lessThan(raw, vec3(-0.0001)));
    gl_FragColor = vec4(bad ? vec3(1.0, 0.0, 1.0) : vec3(0.03), 1.0);
    return;
  }
  if (uDiag == 2) {
    float d = texture2D(tDepth, vUv).r;
    float z = uNear * uFar / (uFar - d * (uFar - uNear));
    gl_FragColor = vec4(vec3(clamp(log(z / uNear) / log(uFar / uNear), 0.0, 1.0)), 1.0);
    return;
  }
  if (uDiag == 3) {
    gl_FragColor = vec4(clamp(clean(raw), 0.0, 1.0), 1.0);
    return;
  }
#ifdef LOOK_OPTICAL_BLOOM
  vec3 c = clean(raw) + max(textureLod(tBloom, vUv, 0.0).rgb, 0.0) * uBloom;
#else
  vec3 c = mix(clean(raw), texture2D(tBloom, vUv).rgb / float(${LEVELS}), uBloom);
#endif
#ifdef LOOK_PRINT_VIGNETTE
  float aspect = uSize.x / uSize.y;
  vec2 q = (vUv - 0.5) * vec2(aspect, 1.0);
  float lensTransmission = printFalloff(dot(q, q) * 4.0 / (aspect * aspect + 1.0), uPrintVignette);
  c *= lensTransmission;
#else
  vec2 q = (vUv - 0.5) * vec2(uSize.x / uSize.y, 1.0);
  c *= 1.0 - uVignette * smoothstep(0.25, 1.05, length(q));
#endif
  vec3 lit = c * uExposure;
#ifdef LOOK_HALATION
  float localLuma = dot(clean(raw) * uExposure, vec3(0.2126, 0.7152, 0.0722));
  float edge = printHalationScatter(localLuma, textureLod(tHalation, vUv, 0.0).r);
#ifdef LOOK_PRINT_VIGNETTE
  edge *= lensTransmission;
#endif
  lit += vec3(1.0, 0.27, 0.07) * (edge * uHalation);
#endif
#ifdef LOOK_PRINT_SHOULDER
  vec3 mapped = printShoulder(lit, uPrintShoulder.x, uPrintShoulder.y);
  c = AgXToneMapping(mapped);
#else
  c = AgXToneMapping(lit);
#endif
  if (uFire.y > 0.0) {
    // What glows passes to a filmic curve laid on each channel, which keeps the colour of fire where the first curve turns it pale.
    float w = smoothstep(uFire.x, uFire.y, max(lit.r, max(lit.g, lit.b)));
#ifdef LOOK_PRINT_SHOULDER
    if (w > 0.0) c = mix(c, ACESFilmicToneMapping(mapped * uFire.z), w);
#else
    if (w > 0.0) c = mix(c, ACESFilmicToneMapping(lit * uFire.z), w);
#endif
  }
  c = toSrgb(c);
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(luma), c, uSaturation);
#ifdef LOOK_PRINT_TOE
  c = printToe(c, luma, uContrast, uPrintToe);
#else
  c = (c - 0.5) * uContrast + 0.5;
#endif
  c *= uTint;
#ifdef LOOK_PRINT_SHOULDER
  // The display shoulder catches over-range values still made by contrast and tint.
  c = printShoulder(c, ${TONE_LIMITS.shoulderDisplayStart.toFixed(2)}, ${(1 - TONE_LIMITS.shoulderDisplayStart).toFixed(2)});
#endif
#ifdef LOOK_PRINT_SPLIT
  c = printSplit(c, uPrintShadows, uPrintHighlights);
#endif
  if (uDiag == 4) {
    // The focus view: the picture in grey, green where the blur is under half a pixel, orange in front of the focus and blue behind it, deeper as the blur grows.
    float g = clamp(dot(c, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
    float r = uFocus.x > 0.5 ? texture2D(tCoc, vUv).a : 0.0;
    vec3 tint = abs(r) < ${SHARP_PX.toFixed(2)} ? vec3(0.1, 1.0, 0.25) : r < 0.0 ? vec3(1.0, 0.45, 0.05) : vec3(0.1, 0.45, 1.0);
    float k = abs(r) < ${SHARP_PX.toFixed(2)} ? 0.55 : 0.2 + 0.7 * sqrt(clamp(abs(r) / uFocus.y, 0.0, 1.0));
    gl_FragColor = vec4(mix(vec3(g), tint * (0.25 + 0.75 * g), k), 1.0);
    return;
  }
  if (uPlain > 0.5) {
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    return;
  }
  ivec2 px = ivec2(gl_FragCoord.xy);
  uint k = uint(uSeq);
#ifdef LOOK_PRINT_GRAIN
  float printLuma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float pitch = uPrintGrain.y * (uSize.y / 2160.0);
  float g = printGrainAt(gl_FragCoord.xy, pitch, k * 3u + 1u);
  c += g * uPrintGrain.x * printGrainEnvelope(printLuma);
#else
  float g = grainAt(gl_FragCoord.xy * (1080.0 / uSize.y), k * 3u + 1u);
  c += g * uGrain * (1.0 - 0.6 * abs(2.0 * luma - 1.0));
#endif
  float t = rnd(px, k * 3u + 2u) + rnd(px, k * 3u + 3u) - 1.0;
  gl_FragColor = vec4(clamp(c + t / 255.0, 0.0, 1.0), 1.0);
}`;

const DIFFERENCE_FRAGMENT = /* glsl */ `
uniform sampler2D tA;
uniform sampler2D tB;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(abs(texture2D(tA, vUv).rgb - texture2D(tB, vUv).rgb), 1.0);
}`;

function pass(fragment: string, uniforms: Record<string, THREE.IUniform>, additive = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: QUAD_VERTEX,
    fragmentShader: fragment,
    uniforms,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    blending: additive ? THREE.CustomBlending : THREE.NoBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneFactor,
  });
}

export const additivePass = (fragment: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial => pass(fragment, uniforms, true);
export const plainPass = (fragment: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial => pass(fragment, uniforms, false);

export function halfFloatTarget(width: number, height: number, depth = false): THREE.WebGLRenderTarget {
  const target = new THREE.WebGLRenderTarget(width, height, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: false,
    depthBuffer: depth,
    stencilBuffer: false,
    colorSpace: THREE.NoColorSpace,
  });
  if (depth) target.depthTexture = new THREE.DepthTexture(width, height);
  return target;
}

interface FinalOptics {
  bloom: THREE.Texture;
  gain: number;
  halation: THREE.Texture | null;
  optical: boolean;
}

const LOOK_DEFINES = ['LOOK_PRINT_SHOULDER', 'LOOK_PRINT_TOE', 'LOOK_HALATION', 'LOOK_OPTICAL_BLOOM', 'LOOK_PRINT_SPLIT', 'LOOK_PRINT_VIGNETTE', 'LOOK_PRINT_GRAIN'] as const;

function positive(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

export function printShoulderParams(input: Look['printShoulder']): [number, number] | undefined {
  if (!input || !positive(input[0]) || !positive(input[1])) return undefined;
  return [Math.min(32, Math.max(0.01, input[0])), Math.min(32, Math.max(0.01, input[1]))];
}

export function printToeAmount(input: Look['printToe']): number {
  return typeof input === 'number' && Number.isFinite(input) ? Math.min(0.6, Math.max(-0.45, input)) : 0;
}

export function printHalationGain(input: Look['halation']): number {
  return positive(input) ? Math.min(0.18, input) : 0;
}

export function printSplitParams(input: Look['printSplitTone']): Look['printSplitTone'] {
  if (!input || !Array.isArray(input[0]) || !Array.isArray(input[1])) return undefined;
  const clampBias = ([r, g, b]: [number, number, number]): [number, number, number] => {
    const axis = (value: number) => Number.isFinite(value) ? Math.max(-0.32, Math.min(0.32, value)) : 0;
    return [axis(r), axis(g), axis(b)];
  };
  const shadows = clampBias(input[0]), highlights = clampBias(input[1]);
  return [...shadows, ...highlights].some((value) => value !== 0) ? [shadows, highlights] : undefined;
}

export function printGrainParams(input: Look['printGrain']): [number, number] | undefined {
  if (!input || !positive(input[0])) return undefined;
  const pitch = positive(input[1]) ? Math.min(3, Math.max(1, input[1])) : 1.5;
  return [Math.min(0.06, input[0]), pitch];
}

export class Post {
  private readonly quad = new FullScreenQuad();
  private readonly down = plainPass(DOWN_FRAGMENT, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uKaris: { value: 0 } });
  private readonly up = additivePass(UP_FRAGMENT, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uRadius: { value: 1 } });
  private readonly finals = new Map<number, THREE.ShaderMaterial>();
  private readonly diff = plainPass(DIFFERENCE_FRAGMENT, { tA: { value: null }, tB: { value: null } });
  private levels: THREE.WebGLRenderTarget[] = [];
  private width = 0;
  private height = 0;

  private finalMaterial(mask: number): THREE.ShaderMaterial {
    const existing = this.finals.get(mask);
    if (existing) return existing;
    const created = plainPass(FINAL_FRAGMENT, {
      tAccum: { value: null },
      tBloom: { value: null },
      tDepth: { value: null },
      tCoc: { value: null },
      uFocus: { value: new THREE.Vector2(0, 1) },
      uSize: { value: new THREE.Vector2() },
      uExposure: { value: 1 },
      uFire: { value: new THREE.Vector3(0, 0, 1) },
      uBloom: { value: 0 },
      uVignette: { value: 0 },
      uGrain: { value: 0 },
      uSaturation: { value: 1 },
      uContrast: { value: 1 },
      uTint: { value: new THREE.Vector3(1, 1, 1) },
      uNear: { value: 0.1 },
      uFar: { value: 1000 },
      uSeq: { value: 0 },
      uDiag: { value: 0 },
      uPlain: { value: 0 },
      uPrintShoulder: { value: new THREE.Vector2(1, 1) },
      uPrintToe: { value: 0 },
      uPrintShadows: { value: new THREE.Vector3() },
      uPrintHighlights: { value: new THREE.Vector3() },
      uPrintVignette: { value: 0 },
      uPrintGrain: { value: new THREE.Vector2() },
      tHalation: { value: null },
      uHalation: { value: 0 },
    });
    for (let i = 0; i < LOOK_DEFINES.length; i++) {
      if (mask & (1 << i)) created.defines[LOOK_DEFINES[i]!] = 1;
    }
    this.finals.set(mask, created);
    return created;
  }

  constructor(private readonly renderer: THREE.WebGLRenderer) {}

  setSize(width: number, height: number): void {
    for (const t of this.levels) t.dispose();
    this.levels = [];
    this.opticalHalf?.forEach((t) => t.dispose());
    this.opticalHalf = null;
    this.width = width;
    this.height = height;
    for (let i = 0; i < LEVELS; i++) {
      const s = 2 ** (i + 1);
      this.levels.push(halfFloatTarget(Math.max(1, Math.floor(width / s)), Math.max(1, Math.floor(height / s))));
    }
  }

  private draw(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null): void {
    this.renderer.setRenderTarget(target);
    this.quad.material = material;
    this.quad.render(this.renderer);
  }

  difference(a: THREE.Texture, b: THREE.Texture): void {
    this.diff.uniforms.tA!.value = a;
    this.diff.uniforms.tB!.value = b;
    this.draw(this.diff, null);
  }

  private opticalHalf: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget] | null = null;
  private readonly lensExtract = plainPass(LENS_EXTRACT_FRAGMENT, {
    tSrc: { value: null }, uSize: { value: new THREE.Vector2() }, uExposure: { value: 1 }, uThreshold: { value: 0.75 }, uHalationOn: { value: 0 },
  });
  private readonly lensCore = plainPass(LENS_CORE_FRAGMENT, { tSrc: { value: null }, uAxis: { value: new THREE.Vector2() }, uPack: { value: 0 } });
  private readonly lensCombine = plainPass(LENS_COMBINE_FRAGMENT, {
    tCore: { value: null }, tQuarter: { value: null }, tEighth: { value: null }, tSixteenth: { value: null }, uProfile: { value: new THREE.Vector4() },
  });

  private renderLegacyBloom(accum: THREE.Texture, look: Look): THREE.Texture {
    let src = accum;
    let sw = this.width;
    let sh = this.height;
    for (let i = 0; i < LEVELS; i++) {
      const t = this.levels[i] as THREE.WebGLRenderTarget;
      const u = this.down.uniforms;
      u.tSrc!.value = src;
      (u.uTexel!.value as THREE.Vector2).set(1 / sw, 1 / sh);
      u.uKaris!.value = i === 0 ? 1 : 0;
      this.draw(this.down, t);
      src = t.texture;
      sw = t.width;
      sh = t.height;
    }
    for (let i = LEVELS - 1; i > 0; i--) {
      const from = this.levels[i] as THREE.WebGLRenderTarget;
      const u = this.up.uniforms;
      u.tSrc!.value = from.texture;
      (u.uTexel!.value as THREE.Vector2).set(1 / from.width, 1 / from.height);
      u.uRadius!.value = look.bloomRadius;
      this.draw(this.up, this.levels[i - 1] as THREE.WebGLRenderTarget);
    }
    return this.levels[0]!.texture;
  }

  private renderOptics(accum: THREE.Texture, look: Look, diag: Diagnostic): FinalOptics {
    const enabled = diag !== 'invalid' && diag !== 'depth' && diag !== 'standins' && finiteOr(look.exposure, 0) > 0;
    const optical = enabled ? opticalBloomSettings(look.lensBloom) : null;
    const halation = enabled && finiteOr(look.halation, 0) > 0;
    if (!optical && !halation) return { bloom: this.renderLegacyBloom(accum, look), halation: null, optical: false, gain: look.bloom };

    const w = Math.ceil(this.width / 2);
    const h = Math.ceil(this.height / 2);
    const [core, cross] = this.opticalHalf ??= [halfFloatTarget(w, h), halfFloatTarget(w, h)];
    const e = this.lensExtract.uniforms;
    e.tSrc!.value = accum;
    (e.uSize!.value as THREE.Vector2).set(this.width, this.height);
    e.uExposure!.value = look.exposure;
    e.uThreshold!.value = optical?.threshold ?? 0;
    e.uHalationOn!.value = halation ? 1 : 0;
    this.draw(this.lensExtract, core);

    const profile = optical ? opticalBloomProfile(optical.skirt, this.height) : null;
    if (profile) {
      const last = profile[3] > 0 ? 3 : profile[2] > 0 ? 2 : profile[1] > 0 ? 1 : 0;
      let src = core;
      for (let i = 1; i <= last; i++) {
        const dest = this.levels[i]!;
        const u = this.down.uniforms;
        u.tSrc!.value = src.texture;
        (u.uTexel!.value as THREE.Vector2).set(1 / src.width, 1 / src.height);
        u.uKaris!.value = 0;
        this.draw(this.down, dest);
        src = dest;
      }
    }

    const u = this.lensCore.uniforms;
    const pitch = Math.max(0.25, Math.min(1.5, this.height / 2160));
    u.tSrc!.value = core.texture;
    (u.uAxis!.value as THREE.Vector2).set(pitch / w, 0);
    u.uPack!.value = 0;
    this.draw(this.lensCore, cross);
    u.tSrc!.value = cross.texture;
    (u.uAxis!.value as THREE.Vector2).set(0, pitch / h);
    u.uPack!.value = 1;
    this.draw(this.lensCore, core);
    const halo = halation ? core.texture : null;

    if (!optical || !profile) return { bloom: this.renderLegacyBloom(accum, look), halation: halo, optical: false, gain: look.bloom };
    const c = this.lensCombine.uniforms;
    c.tCore!.value = core.texture;
    c.tQuarter!.value = this.levels[1]!.texture;
    c.tEighth!.value = this.levels[2]!.texture;
    c.tSixteenth!.value = this.levels[3]!.texture;
    (c.uProfile!.value as THREE.Vector4).set(...profile);
    const bloom = this.levels[0]!;
    this.draw(this.lensCombine, bloom);
    return { bloom: bloom.texture, halation: halo, optical: true, gain: optical.gain };
  }

  render(accum: THREE.Texture, depth: THREE.Texture | null, look: Look, seq: number, diag: Diagnostic, near: number, far: number, target: THREE.WebGLRenderTarget | null = null, plain = false, coc: THREE.Texture | null = null, maxCoc = 1): void {
    const optics = this.renderOptics(accum, look, diag);
    this.renderFinal(accum, depth, look, seq, diag, near, far, target, plain, coc, maxCoc, optics);
  }

  private renderFinal(accum: THREE.Texture, depth: THREE.Texture | null, look: Look, seq: number, diag: Diagnostic, near: number, far: number, target: THREE.WebGLRenderTarget | null, plain: boolean, coc: THREE.Texture | null, maxCoc: number, optics: FinalOptics): void {
    const shoulder = printShoulderParams(look.printShoulder);
    const toe = printToeAmount(look.printToe);
    const halation = optics.halation ? printHalationGain(look.halation) : 0;
    const split = printSplitParams(look.printSplitTone);
    const vignette = positive(look.printVignette) ? Math.min(0.6, look.printVignette) : 0;
    const grain = printGrainParams(look.printGrain);
    const mask = (shoulder ? 1 : 0) | (toe ? 2 : 0) | (halation ? 4 : 0) | (optics.optical ? 8 : 0)
      | (split ? 16 : 0) | (vignette ? 32 : 0) | (grain ? 64 : 0);
    const final = this.finalMaterial(mask);
    const f = final.uniforms;
    f.tAccum!.value = accum;
    f.tBloom!.value = optics.bloom;
    f.tDepth!.value = depth;
    f.tCoc!.value = coc;
    (f.uFocus!.value as THREE.Vector2).set(coc ? 1 : 0, maxCoc);
    (f.uSize!.value as THREE.Vector2).set(this.width, this.height);
    f.uExposure!.value = look.exposure;
    (f.uFire!.value as THREE.Vector3).set(look.fire?.[0] ?? 0, look.fire?.[1] ?? 0, look.fire?.[2] ?? 1);
    f.uBloom!.value = optics.gain;
    f.uVignette!.value = look.vignette;
    f.uGrain!.value = look.grain;
    f.uSaturation!.value = look.saturation;
    f.uContrast!.value = look.contrast;
    (f.uTint!.value as THREE.Vector3).set(...look.tint);
    f.uNear!.value = near;
    f.uFar!.value = far;
    f.uSeq!.value = seq;
    f.uDiag!.value = diag === 'invalid' ? 1 : diag === 'depth' ? 2 : diag === 'standins' ? 3 : diag === 'focus' ? 4 : 0;
    f.uPlain!.value = plain ? 1 : 0;
    if (shoulder) (f.uPrintShoulder!.value as THREE.Vector2).set(...shoulder);
    if (toe) f.uPrintToe!.value = toe;
    if (split) {
      (f.uPrintShadows!.value as THREE.Vector3).set(...split[0]);
      (f.uPrintHighlights!.value as THREE.Vector3).set(...split[1]);
    }
    if (vignette) f.uPrintVignette!.value = vignette;
    if (grain) (f.uPrintGrain!.value as THREE.Vector2).set(...grain);
    if (halation) {
      f.tHalation!.value = optics.halation;
      f.uHalation!.value = halation;
    }
    this.draw(final, target);
  }
}
