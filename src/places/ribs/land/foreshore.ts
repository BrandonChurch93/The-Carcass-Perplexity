import { NOISE_GLSL, RIG_GLSL } from '../shared/glsl';

export const GRIT_GLSL = /* glsl */ `
vec4 flintField(vec2 world, float foot, float scale, vec2 shift) {
  mat2 across = mat2(0.87, 0.493, -0.493, 0.87);
  vec2 p = (across * world) * scale + shift;
  vec2 tile = floor(p);
  vec2 h = hash22(tile + vec2(13.47, 8.91));
  float lot = hash12(tile + vec2(6.6, 73.2));
  vec2 d = fract(p) - (0.34 + 0.32 * h);
  float angle = 6.283185 * h.y;
  mat2 pose = mat2(cos(angle), sin(angle), -sin(angle), cos(angle));
  vec2 q = (pose * d) * vec2(0.96 + 0.28 * h.x, 1.14 + 0.64 * lot);
  float radius = 0.097 + 0.2 * h.x * h.x;
  float r = length(q) / radius;
  float body = 1.0 - smoothstep(0.65, 1.05, r);
  float clear = 1.0 - smoothstep(0.065, 0.37, foot * scale);
  vec2 slope = transpose(across) * transpose(pose) * q * (0.11 / radius) * body;
  return vec4(slope, body, lot) * clear;
}
`;

export const SEDIMENT_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vWorld;
varying vec3 vNormal;
${RIG_GLSL}
${NOISE_GLSL}
${GRIT_GLSL}
uniform float uPool;
uniform float uApron;
uniform sampler2D tSand;
void main() {
  vec2 p = vWorld.xz;
  vec2 dx = dFdx(p), dy = dFdy(p);
  float foot = max(length(dx), length(dy));
  vec3 v = normalize(cameraPosition - vWorld);
  vec2 at = p * mat2(0.82, -0.57, 0.57, 0.82) / 0.91;
  float lod = log2(max(foot * float(textureSize(tSand, 0).x) / 0.91, 1e-5));
  float micro = dot(textureLod(tSand, at, lod).rgb, vec3(0.333));
  float branch = vnoise(1.37 * p + vec2(7.2, 13.3));
  float wash = smoothstep(0.016, 0.062, vWorld.y - uPool + 0.025 * (branch - 0.5));
  float fine = vnoise(p * mat2(4.2, -1.9, 2.3, 7.1));
  vec4 grit = flintField(p, foot, 19.0, vec2(5.1, 2.7));
  float clast = grit.z * smoothstep(0.3, 0.73, branch + 0.19 * uApron);
  vec3 albedo = mix(vec3(0.070, 0.065, 0.060), vec3(0.117, 0.103, 0.082), wash);
  albedo *= mix(vec3(1.0), vec3(0.69, 0.74, 0.79), uApron);
  albedo *= (0.89 + 0.23 * fine) * clamp(0.5 + 3.2 * micro, 0.68, 1.38);
  albedo = mix(albedo, mix(vec3(0.027, 0.033, 0.034), vec3(0.19, 0.17, 0.14), grit.w), 0.55 * clast);
  // Shallow wet sand takes a rough sky reflection, not the bright crest of a standing wave.
  vec3 n = normalize(mix(vec3(0.0, 1.0, 0.0), vNormal, 0.49) + vec3(grit.x, 0.0, grit.y));
  float rough = mix(0.50, 0.82, wash) + 0.09 * clast;
  vec3 c = rigShade(vWorld, n, v, albedo, rough, 0.80 + 0.16 * fine);
  gl_FragColor = vec4(rigOut(c), 1.0);
}`;
