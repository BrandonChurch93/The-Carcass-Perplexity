import { NOISE_GLSL, RIG_GLSL } from '../shared/glsl';
import { SWAY_GLSL } from './shaders';

export const LOCK_VERTEX = /* glsl */ `
attribute vec4 aA;
attribute vec4 aB;
attribute vec4 aC;
attribute vec4 aSway;
attribute vec4 aTint;
attribute vec4 aFace;
uniform float uPixel;
uniform vec2 uLens;
uniform vec4 uBush;
uniform float uTall;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec4 vStrand;
varying vec4 vLight;
varying float vFilm;
${RIG_GLSL}
${SWAY_GLSL}
void main() {
  float s = position.x;
  float left = 1.0 - s;
  vec3 tangent;
  // This quartic displaces the middle without detaching an end or changing its tangent.
  vec3 p = stripAt(aA.xyz, aB.xyz, aC.xyz + 16.0 * left * left * aFace.xyz, aSway, uBush, uTall, s, uSeconds, uSurge, tangent);
  tangent = normalize(tangent - (32.0 * s * s * left) * aFace.xyz + vec3(1e-6, 2e-6, 3e-6));
  vec3 bendAxis = cross(aB.xyz, aC.xyz);
  vec3 side = cross(tangent, bendAxis);
  if (dot(side, side) < 1e-7) side = cross(tangent, abs(tangent.y) < 0.83 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0));
  side = normalize(side);
  vec3 over = cross(side, tangent);
  float twist = (aC.w - 0.5) * (4.7 + 2.3 * s);
  vec3 span = side * cos(twist) + over * sin(twist);
  over = cross(span, tangent);
  float taper = (0.55 + 0.45 * smoothstep(0.0, 0.23, s)) * (0.047 + 0.953 * pow(left, 0.54 + 0.69 * aC.w));
  float swell = 1.0 + 0.14 * sin(s * 7.4 + aC.w * 68.0) * s * left;
  float radius = aA.w * taper * swell;
  float far = length(cameraPosition - p);
  float least = max(0.29 * uPixel * far, 0.38 * uLens.x * abs(far * uLens.y - 1.0));
  float r0 = max(radius, least);
  float r1 = max(radius * aFace.w, least);
  p += span * (r0 * position.y) + over * (r1 * position.z);
  vec4 land = landAt(aA.xz);
  vLight = vec4(sunSeen(land, aA.y + 0.3) * sunCloud(aA.xz) * sqrt(aTint.x),
    mix(land.g, 1.0, clamp((aA.y + 6.0 - land.r) / 30.0, 0.0, 1.0)) * aTint.y,
    clamp(radius / max(r0, 1e-6), 0.0, 1.0), radius / (0.0043 * uTall));
  vWorld = p;
  vNormal = span * (r1 * position.y) + over * (r0 * position.z);
  vStrand = vec4(s, aC.w, aB.w, aTint.z);
  vFilm = aTint.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

export const LOCK_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec4 vStrand;
varying vec4 vLight;
varying float vFilm;
uniform float uGlow;
uniform float uShade;
${NOISE_GLSL}
${RIG_GLSL}
void main() {
  float s = vStrand.x;
  float footprint = fwidth(s);
  float seed = vStrand.y;
  float tone = vStrand.z;
  vec3 n = normalize(vNormal);
  vec3 v = normalize(cameraPosition - vWorld);
  float nv = clamp(dot(n, v), 0.0, 1.0);
  float sunSide = dot(n, uSunDir);
  float lin = max(sunSide, 0.0);
  float back = max(dot(v, -uSunDir), 0.0);
  float realWidth = sqrt(vLight.z);
  float skin = vnoise(vec2(45.0 * seed + s * (6.0 + seed * 9.0), 19.0 * seed));
  skin = mix(skin, 0.5, smoothstep(0.026, 0.08, footprint));
  float film = clamp(vFilm * (0.32 + 0.87 * skin * skin), 0.0, 1.0);
  float wetString = smoothstep(1.0, 1.32, vFilm);
  // Wet pigment gathers at the roots of a lock; only thin free ends catch the same light across their width.
  float free = smoothstep(0.08, 0.73, s);
  vec3 wine = mix(vec3(0.047, 0.010, 0.017), vec3(0.23, 0.044, 0.049), tone) * (0.57 + 0.19 * free + 0.45 * skin);
  vec3 colour = wine * (skyIrradiance(n) * (0.33 + 0.67 * vLight.y) / 3.14159 + uSunColour * (0.07 + 0.93 * lin) * vLight.x);
  float thin = exp2(-2.2 * vLight.w * (0.29 + 0.71 * nv));
  float warm = thin * (0.43 + 0.57 * max(-sunSide, 0.0)) * (0.22 + 0.78 * back * back) * vLight.x * realWidth;
  vec3 tissue = mix(vec3(0.23, 0.021, 0.029), vec3(0.58, 0.092, 0.052), tone * (0.51 + 0.49 * s));
  colour += tissue * uSunColour * warm * uGlow * ((0.27 + 0.30 * film) * (0.49 + 0.51 * free));
  float edge = 1.0 - nv;
  float fresnel = edge * edge;
  fresnel *= fresnel;
  vec3 reflected = mix(uSkyHorizon, uSkyZenith, 0.58 * max(n.y, 0.0));
  colour += reflected * ((0.015 + 0.37 * fresnel) * (film * film + 0.08) * (0.17 + 0.83 * vLight.y) * realWidth);
  float gleam = sunLobe(n, v, mix(0.47, 0.18, film));
  colour += uSunColour * (vLight.x * realWidth * (0.038 + 0.35 * film * film) * gleam * lin);
  colour = mix(colour, colour * 0.63 + (uSkyHorizon * 0.08 + uSunColour * warm * 0.22) * realWidth, wetString);
  gl_FragColor = vec4(rigOut(colour * uShade), 1.0);
}`;
