// The lake of the Eye, drawn by one surface: what the still water mirrors (the far world of the rig, and whatever stands in it),
// the bed seen through it (the knee-deep shelf with its amber mats, the pale lip, the wall of the shaft going down into the dark),
// the rings that leave the centre and every mouth and leg, the breath of air on it, and what rises at its centre.
// There is no floor mesh under the shallows: the bed is worked out where the bent ray meets it, so there is one sheet of water and no box.
import * as THREE from 'three';
import { DEG, smooth } from '../layout';
import { LIP_BAY, lipAt } from '../land/height';
import { during } from '../shared/anchors';
import type { Context, Piece } from '../shared/context';
import { NOISE_GLSL, RIG_GLSL, farNames } from '../shared/glsl';
import { BED_GLSL, bedUniforms } from './bed';
import { CONTACT_GLSL } from './contact';
import { SEEP_GLSL, createSeep } from './seep';
import { SWELL_PROFILE_GLSL } from './swell';
import { createMirror } from './water';
import { WAVES_GLSL, WAVE_TILES, createWaves } from './waves';

export const PARTS: readonly string[] = ['lake', 'shallows', 'shaft', 'mats', 'riser'];

/** Seconds after the crest of the dome at which the view from over the lake begins to come in: film frame 9330. */
const LEAVE_FROM = (9330 - 9221) / 60;

const LAPS = 22;

// The water the centre lifts. x: its height, y: its reach, z: the time, w: how hard the water round it is churned.
// It is no solid of revolution: its foot wanders in and out, and its back is a slow boil of swellings that come up and go down in place.
const DOME_GLSL = /* glsl */ `
uniform vec4 uDome;
// Its own smooth noise, so that the corners of the water and its pixels read the same height.
float domeHash(vec2 q) {
  return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453);
}
float domeNoise(vec2 q) {
  vec2 i = floor(q);
  vec2 f = fract(q);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(domeHash(i), domeHash(i + vec2(1.0, 0.0)), f.x), mix(domeHash(i + vec2(0.0, 1.0)), domeHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
${SWELL_PROFILE_GLSL}
// How much of a breaking crest lies where the height was last asked for.
float gCrest = 0.0;
float domeAt(vec2 xz) {
  gCrest = 0.0;
#if EYE_WAKE || defined(EYE_WATER_MESH)
  if (uSwellProfile > 0.5) return swellProfile(xz, gCrest).x;
#endif
  float r = length(xz);
  if (r > uDome.y * 1.3) return 0.0;
  float reach = uDome.y * (0.84 + 0.42 * domeNoise(xz / 41.0 + 3.7));
  float u = clamp(r / reach, 0.0, 1.0);
  float k = 1.0 - u * u;
  float t = uDome.z;
  float boil = (domeNoise(xz / 14.0 + 9.0) - 0.5) * sin(t * 0.9 + 1.0) + (domeNoise(xz / 14.0 + 31.0) - 0.5) * cos(t * 0.9 + 1.0)
    + 0.5 * ((domeNoise(xz / 6.0 + 2.0) - 0.5) * sin(t * 1.7) + (domeNoise(xz / 6.0 + 17.0) - 0.5) * cos(t * 1.7));
  // What stands up does not stand smooth: the water piled on it folds into a few sharp crests that wander, taller on one side than
  // the other, and they are what breaks.
#if EYE_CREST
  float stood = clamp((uDome.x - 2.5) / 3.5, 0.0, 1.0);
  float fold = 1.0 - abs(2.0 * domeNoise(xz / 10.0 + vec2(51.0, 23.0 + t * 0.1)) - 1.0);
  gCrest = stood * k * smoothstep(0.5, 0.97, fold) * smoothstep(0.25, 0.7, domeNoise(xz / 31.0 + 77.0));
  return uDome.x * k * k * (0.74 + 0.26 * k + 0.3 * boil) + 0.7 * k * gCrest;
#else
  // Under 2.5 m nothing of it stands (stood is 0 and the crest with it): the two reads of the fold are left out of the program.
  return uDome.x * k * k * (0.74 + 0.26 * k + 0.3 * boil);
#endif
}`;

const WATER_VERTEX = /* glsl */ `
// The surface itself is always raised with its crest, whatever the fragment program leaves out: its depth twin keeps the names it was made with.
#undef EYE_CREST
#define EYE_CREST 1
#define EYE_WATER_MESH 1
${DOME_GLSL}
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  w.y += domeAt(w.xz);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

// What breaks the surface round the swell: a few small pale things, each a bent spike that stands a little and sinks a little.
const RISERS: readonly [number, number, number, number][] = [
  [-35, 40, 1.2, 0.3], [22, 78, 1, 1.7], [58, 22, 1.3, 2.9], [44, 62, 2.6, 4.1], [-8, 150, 1.4, 5.2],
  [-62, 112, 1.1, 0.9], [12, -48, 1.5, 3.3], [76, 108, 1, 2.2], [-22, 252, 1.6, 4.8],
];

const RISER_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uStood;
attribute vec4 aRiser;
varying vec3 vWorld;
varying vec3 vNormal;
void main() {
  float h = clamp(position.y + 0.5, 0.0, 1.0);
  float stand = 2.0 * aRiser.z * (0.75 + 0.25 * sin(uTime * 0.7 + aRiser.w * 3.0));
  float lean = aRiser.w;
  vec2 to = vec2(cos(lean), sin(lean));
  vec3 q = vec3(position.x, (h - 0.25) * stand, position.z) * vec3(0.4 + 0.25 * aRiser.z, 1.0, 0.4 + 0.25 * aRiser.z);
  q.xz += to * (h * h * h * 0.6 * stand + 0.04 * sin(uTime * 1.3 + aRiser.w * 7.0) * h);
  // Until the centre stirs they hang in the deep, under the surface: from the edge they were pale sticks on the far water.
  vec3 w = vec3(aRiser.x, (uStood - 1.0) * 6.0, aRiser.y) + q;
  vWorld = w;
  vNormal = normalize(vec3(normal.x, 0.25, normal.z));
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;

const RISER_FRAGMENT = /* glsl */ `
varying vec3 vWorld;
varying vec3 vNormal;
${RIG_GLSL}
void main() {
  if (vWorld.y < 0.0) discard;
  vec3 v = normalize(cameraPosition - vWorld);
  vec3 n = normalize(vNormal);
  float wet = smoothstep(0.5, 0.0, vWorld.y);
  vec3 colour = rigShade(vWorld, n, v, vec3(0.62, 0.55, 0.47) * (1.0 - 0.45 * wet), 0.55 - 0.3 * wet, 1.0);
  gl_FragColor = vec4(rigOut(colour), 1.0);
}`;

const WATER_FRAGMENT = /* glsl */ `
varying vec3 vWorld;
uniform vec3 uRiser[9];
uniform sampler2D tMirror;
uniform mat4 uMirrorMatrix;
#if EYE_MIRRORED && EYE_SHINGLE
uniform sampler2D tMirrorDepth;
uniform mat4 uMirrorWorldFromClip;
#endif
uniform float uMirrorOn;
uniform float uLens;
uniform vec4 uLap[${LAPS}];
uniform int uLapCount;
uniform vec4 uMirror;
// Metres from the eye over which the tone of uMirror comes on (x to y), and over which a share of it (uMirror.a) is let go again (z to w).
uniform vec4 uMirrorSpan;
// The far water of a low eye is never glass: a breath of air has it in small waves too fine to be told, and what it mirrors is drawn
// out up and down by them. How much of that there is, a hundred metres and more from the eye.
uniform float uRuffle;
// x: seconds since the centre rose (negative before).
uniform vec4 uCentre;
// Where rings of what drinks can be: the middle of them all (x, z), how far from it the farthest reaches, and how near the centre of the lake the nearest comes.
uniform vec4 uLapZone;
// The view from over the centre as the camera leaves. x: how far it has come in (0 until the camera begins to look down: nothing below reads it).
// y: seconds since the dome began to sink. z: how far the rings of the Eye have died away under a lens that looks straight down (at 1 nothing reads them).
uniform vec4 uLeave;
// The breathing of the mirror: the slope of the three fields of long waves.
uniform vec4 uBreath;
// Each length of ring: x its turns a metre, y its turns a second, z the speed it travels at, w its slope.
uniform vec4 uRing[6];
uniform vec4 uRiserRing[3];
uniform vec4 uLapRing[3];
// How far a ring round a leg goes before it dies, as a share of what a low eye is shown.
uniform float uLapReach;
uniform float uRise;
uniform float uRingsOn;
uniform float uWake;
// How clear the water of the shaft is beside the amber water of the shelf.
uniform float uClear;
uniform vec3 uDeepTone;
uniform vec4 uDeepMirror;
// Whether the picture hung is a wall alone is known for the whole frame (EYE_LONG): the far world is read as that frame has it.
#define EYE_TALL EYE_LONG
${NOISE_GLSL}
${RIG_GLSL}
${BED_GLSL}
${WAVES_GLSL}
${DOME_GLSL}
${SEEP_GLSL}
${CONTACT_GLSL}

#if EYE_MIRRORED && EYE_SHINGLE
vec2 shoreMirrorAt(vec4 plane, vec3 v, vec2 slope, float away) {
  vec2 uv = plane.xy / plane.w;
  if (away >= 85.0 || any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return uv;
  vec2 resolution = vec2(textureSize(tMirrorDepth, 0));
  vec2 texel = (clamp(floor(uv * resolution), vec2(0.0), resolution - 1.0) + 0.5) / resolution;
  float depth = textureLod(tMirrorDepth, texel, 0.0).r;
  // The clipped pass holds the actual posed body. Unproject at its texel centre, with the same oblique projection it used.
  float height = 0.15;
  if (depth < 1.0) {
    vec4 world = uMirrorWorldFromClip * vec4(2.0 * texel - 1.0, 2.0 * depth - 1.0, 1.0);
    height = max(0.0, world.y / max(world.w, 1e-6));
  }
  // The ray bends after hitting the water, not before it. Its lateral displacement is zero at a wet hoof or muzzle.
  float reach = clamp((height - 0.025) / max(v.y, 0.03), 0.0, 32.0);
  vec2 tip = slope * (0.42 / (1.0 + 28.0 * length(slope)));
  vec3 turned = reflect(-v, normalize(vec3(-tip.x, 1.0, -tip.y)));
  vec4 fromSurface = plane + reach * (uMirrorMatrix * vec4(turned, 0.0));
  vec2 offset = fromSurface.xy / max(fromSurface.w, 1e-5) - uv;
  vec2 limit = vec2(0.006, 0.010);
  return uv + offset * limit / (limit + abs(offset)) * (1.0 - smoothstep(50.0, 85.0, away));
}
#endif

#if EYE_EDGE
// A lens through one rounded lobe of a fracture. The segment marks its two ends; the transverse axes give
// the scale of its cross-section. Solving in unit-ellipsoid space gives a chord that goes to zero at all contours.
vec2 fractureInterval(vec3 p, vec3 rd, float wallT, vec3 tip, vec3 toe, vec2 radii) {
  vec3 axis = toe - tip;
  float halfSpan = 0.5 * length(axis);
  axis /= 2.0 * halfSpan;
  vec3 across = normalize(cross(axis, vec3(0.0, 0.0, 1.0)));
  vec3 face = cross(axis, across);
  vec3 o = p - 0.5 * (tip + toe);
  vec3 scale = 1.0 / vec3(radii, halfSpan);
  vec3 u = vec3(dot(o, across), dot(o, face), dot(o, axis)) * scale;
  vec3 d = vec3(dot(rd, across), dot(rd, face), dot(rd, axis)) * scale;
  float a = dot(d, d);
  float t = -dot(u, d) / a;
  vec3 nearest = u + d * t;
  float spare = 1.0 - dot(nearest, nearest);
  if (spare <= 0.0) return vec2(1e6, -1e6);
  float dt = sqrt(spare / a);
  vec2 hit = vec2(max(0.0, t - dt), min(wallT, t + dt));
  return hit.y > hit.x ? hit : vec2(1e6, -1e6);
}
vec3 fractureReturn(vec2 chord, float fall, float stockChord, float cell) {
  if (chord.y <= chord.x) return vec3(0.0);
  float t = 0.5 * (chord.x + chord.y);
  float sunk = t * fall;
  return ((chord.y - chord.x) / stockChord) * (0.4 + 0.9 * vnoise(vec2(sunk / 2.2, cell))) * exp(-uAbsorb * 0.5 * (sunk + t));
}
// An irregular bent remnant is the union of its three lobes. Merge ray intervals before integrating, so the
// joints cannot double the optical path or become additive bright bands.
vec3 fractureUnion(vec2 a, vec2 b, vec2 c, float fall, float stockChord, float cell) {
  if (b.x < a.x) { vec2 t = a; a = b; b = t; }
  if (c.x < b.x) { vec2 t = b; b = c; c = t; }
  if (b.x < a.x) { vec2 t = a; a = b; b = t; }
  vec3 lit = vec3(0.0);
  if (b.x <= a.y) a.y = max(a.y, b.y);
  else { lit += fractureReturn(a, fall, stockChord, cell); a = b; }
  if (c.x <= a.y) a.y = max(a.y, c.y);
  else { lit += fractureReturn(a, fall, stockChord, cell); a = c; }
  return lit + fractureReturn(a, fall, stockChord, cell);
}
#endif

// Metres in from the shore. Where the built land has given way to the picture of the far world the water runs on, shallow, to the picture's own shore.
float shoreOf(vec4 land, vec2 xz) {
  float s = -land.b;
  if (uNear.w > 0.5 && length(xz - uNear.xy) > uNear.z) s = max(s, 14.0);
  return s;
}

void main() {
  vec3 p = vWorld;
  // The one place a pixel is measured against its neighbours: here, before the water can end or any branch be taken (see gFx in the bed).
  gFx = dFdx(p.xz);
  gFy = dFdy(p.xz);
  gCovers = max(length(gFx), length(gFy));
  vec3 toCamera = cameraPosition - p;
  float away = length(toCamera);
  vec3 v = toCamera / away;
  float r = length(p.xz);
  vec2 out2 = p.xz / max(r, 1e-3);
  vec4 land = landAt(p.xz);
  float inShore = shoreOf(land, p.xz);
  // The sheet of the water goes on under the shore and out past the picture of the far world. Two metres in from the waterline with
  // the ground a hand over it, or beyond the picture, nothing of it is seen, and the renderer pays for a pixel only if it is dropped
  // here, before the work. It shades four pixels together and measures across from its first row and up from its first column, so
  // these three differences hand every one of the four the same three answers: the four are dropped together or not at all, and
  // no pixel that stays is measured against one that left (which would not come out the same twice).
  float unseen = float((inShore < -2.0 && land.r > 0.3) || (uPlateTone.w > 0.5 && length(p.xz - uPlateAt.xz) > uPlateAt.w));
  vec2 odd = vec2(ivec2(gl_FragCoord.xy) & ivec2(1));
  float unseenBlock = -dFdx(unseen * (1.0 - odd.x) * (1.0 - odd.y)) * dFdx(unseen * odd.x * (1.0 - odd.y)) * dFdy(unseen * (1.0 - odd.x) * odd.y);
  if (unseenBlock > 0.5) discard;

  // The surface. The lake is still: what moves on it is the long breathing of a mirror, and the rings of whatever has touched it.
  // Each wave is drawn as a slope only where the pixels can hold it. What they cannot hold is not thrown away: it is counted in lost
  // and comes back as a mirror that is drawn out up and down, which is what water too fine to be seen does to what it mirrors.
  vec2 fx = gFx;
  vec2 fy = gFy;
  float covers = gCovers;
  vec2 level = normalize(-v.xz + vec2(1e-5, 0.0));
  vec2 slope = vec2(0.0);
  // The rings of what drinks, kept apart: they are read on the whole of the water, the mirror and what lies under it.
  vec2 lapped = vec2(0.0);
#if EYE_LAPS && (EYE_SHINGLE || EYE_OPEN)
  float contactLight = 0.0;
#endif
  float lost = 0.0;
  float churn = 0.0;
  float lifted = 0.0;
#if EYE_WAKE
  float facet = 0.0;
#endif
  float skirt = 0.0;
  // The slope of the rings alone, and the water that runs off the swell: how much of it lies here, and where it runs white.
  vec2 wake = vec2(0.0);
  float shed = 0.5;
  float runnel = 0.0;
  float alive = 1.0 - uLeave.z;
  if (alive > 0.0) {
    // A wave is drawn as a slope only if it is some pixels long: shorter, it would move what it mirrors by more than its own length, in steps.
    float k0 = waveKept(covers * 4.0, ${WAVE_TILES[0].toFixed(1)});
    float k1 = waveKept(covers * 4.0, ${WAVE_TILES[1].toFixed(1)});
    float k2 = waveKept(covers * 4.0, ${WAVE_TILES[2].toFixed(1)});
    vec3 breath = uBreath.xyz * alive;
#if EYE_OPEN
    breath *= vec3(0.72, 0.50, 0.31);
#endif
    if (k0 > 0.02) slope += breath.x * waveRead(tWave0, p.xz, ${WAVE_TILES[0].toFixed(1)}, waveLevel(covers, ${WAVE_TILES[0].toFixed(1)}) + 2.0);
    if (k1 > 0.02) slope += breath.y * waveRead(tWave1, p.xz, ${WAVE_TILES[1].toFixed(1)}, waveLevel(covers, ${WAVE_TILES[1].toFixed(1)}) + 2.0);
    // The longest field is as wide as the lake: it is read once, there is no second tile of it to hide.
    slope += breath.z * textureLod(tWave2, p.xz / ${WAVE_TILES[2].toFixed(1)}, waveLevel(covers, ${WAVE_TILES[2].toFixed(1)}) + 2.0).rg;
    lost += breath.x * breath.x * (1.0 - k0) + breath.y * breath.y * (1.0 - k1) + breath.z * breath.z * (1.0 - k2);
  }
#if EYE_OPEN
  vec3 fromSeep = seepAt(p.xz, fx, fy, -level);
  slope += 0.32 * fromSeep.xy;
#else
  // Rings that leave the centre. Whatever heaves there sends out waves of four lengths, each at the speed water gives a wave of that length,
  // so that the long ones run ahead and the train never repeats. Each length is sent in its own uneven bursts and is stronger on one bearing
  // than the next, and its crests are bent by the ground they cross: no ring is whole, no two are the same way apart.
  if (r < 1500.0 && alive > 0.0) {
    float rim = uDome.y;
    float from = max(r - rim * 0.7, 0.0);
    float since = uCentre.x;
    float dr = 0.0;
    float fp = max(abs(dot(out2, fx)), abs(dot(out2, fy)));
    // Is any length of ring told here at all (the same two tests as in the loop below).
    bool ringed = false;
    for (int j = 0; j < 6; j++) {
      float fj = float(j);
      float reach = j < 4 ? 40.0 + 45.0 * fj : 350.0 + 550.0 * (fj - 4.0);
      if (from <= 3.2 * reach && uRing[j].x * fp < 1.2) ringed = true;
    }
    // The bend of the crests and the bearing a train is strong on are told once and shared out among the lengths.
    float bentA = 0.0;
    float bentB = 0.0;
    float bearA = 0.0;
    float bearB = 0.0;
#if EYE_WAKE
    vec3 crossingA = vec3(0.5, 0.0, 0.0);
    vec3 crossingB = vec3(0.5, 0.0, 0.0);
    vec2 crossingSlope = vec2(0.0);
    float brokenWater = uWake * (1.0 - 0.68 * uLeave.x);
    float returning = smoothstep(1.12, 1.95, since);
#endif
    if (ringed) {
      bentA = vnoise(p.xz / 70.0 + 13.0);
      bentB = vnoise(p.xz / 160.0 + 31.0);
      bearA = vnoise(out2 * 2.4 + vec2(5.0, uTime * 0.05));
      bearB = vnoise(out2 * 5.1 + vec2(23.0, -uTime * 0.04));
#if EYE_WAKE
      // Each return travels across its own broken shoulders. Long swell stays round while shorter waves change speed across the water.
      vec2 at = p.xz - out2 * (1.8 * since);
      crossingA = swellField(at / 13.4 + vec2(14.6, 32.1)) * vec3(1.0, 1.0 / 13.4, 1.0 / 13.4);
      crossingB = swellField(at / 28.0 + vec2(37.0, 1.8)) * vec3(1.0, 1.0 / 28.0, 1.0 / 28.0);
#endif
    }
    for (int j = 0; j < 6; j++) {
      if (!ringed) break;
      vec4 ring = uRing[j];
      float fj = float(j);
      // The long ones, as long as the swell that makes them is wide, cross the whole lake.
      float reach = j < 4 ? (40.0 + 45.0 * fj) * (1.0 + 0.9 * uWake * (1.0 - uLeave.x)) : 350.0 + 550.0 * (fj - 4.0);
      // A length that has died on the way here is not counted.
      if (from > 2.7 * reach) continue;
      // The short fronts bend and cross; the pixel measures the phase along each one's own direction.
      float turn = fract(fj * 0.37 + 0.2);
      float localPhase = 0.0;
      float localFoot = ring.x * fp;
#if EYE_WAKE
      vec3 crossing = mix(crossingA, crossingB, turn);
      vec2 direction = out2;
      if (j < 4) {
        float lengthShift = (6.4 + 5.1 * turn) * brokenWater;
        localPhase = ring.x * lengthShift * (crossing.x - 0.5);
        direction += lengthShift * crossing.yz;
        localFoot = ring.x * max(abs(dot(direction, fx)), abs(dot(direction, fy)));
      }
#endif
      float told = smoothstep(1.2, 0.45, localFoot);
      if (told <= 0.0) continue;
      // When the water here was sent: the train travels at the speed of its waves.
      float sent = uTime - from / ring.z;
      float bursts = 0.25 + 1.5 * vnoise(vec2(sent * 0.23 + fj * 7.3, fj * 3.1));
      // What rose at the crest of the place threw a train of its own: it is there before the dome stands, and dies in ten seconds.
      float thrownAt = sent - (uRise - 1.6);
      float thrown = thrownAt > 0.0 ? 5.0 * smoothstep(0.0, 1.2, thrownAt) * exp(-thrownAt / 4.5) : 0.0;
      // And what went down again threw another, the larger of the two.
      float fellAt = sent - (uRise + 2.0);
      if (fellAt > 0.0) thrown += 6.0 * smoothstep(0.0, 1.5, fellAt) * exp(-fellAt / 7.0);
      thrown *= 1.0 - 0.3 * uLeave.x;
      float bearing = 0.2 + 1.6 * mix(bearA, 1.0 - bearB, turn);
      // From over it the trains are seen for what they are: each leaves on a bearing or two of its own, none goes all the way round.
#if EYE_LEAVE
      bearing *= mix(1.0, 2.4 * smoothstep(0.4, 0.62, mix(bearB, 1.0 - bearA, turn)), uLeave.x);
#endif
      float bent = (2.2 + 4.0 * uWake * (1.0 - uLeave.x) + 9.0 * uLeave.x) * mix(bentA, bentB, fj / 5.0) + fj * 2.4;
      float amp = ring.w * (bursts * uCentre.y * (1.0 + uCentre.w * exp(-from / 90.0)) + thrown) * bearing * inversesqrt(max(r, rim) / rim) * exp(-from / reach);
      // No ring goes all the way round: each is a run of arcs, and where an arc ends changes as the ring travels.
      amp *= mix(smoothstep(0.3, 0.62, vnoise(out2 * (3.0 + 1.3 * fj) + vec2(fj * 11.0, sent * 0.35))), 1.0, uCentre.z);
#if EYE_WAKE
      if (j < 4) {
        float patches = smoothstep(0.29, 0.70, crossing.x + (turn - 0.5) * 0.28);
        amp *= mix(1.0, 0.16 + 0.83 * patches, brokenWater);
        amp *= 1.0 + 0.40 * returning * (1.0 - smoothstep(0.12, 0.95, abs(r / rim - 1.14)));
      }
#endif
      float turns = ring.x * r - ring.y * uTime + bent + localPhase;
      // Round the swell the rings are steep: a narrow crest and a long trough, so each is a thin line of light.
      float crest = uCentre.w > 0.0 ? sin(turns) * exp(1.6 * (cos(turns) - 1.0)) * 1.6 : sin(turns);
#if EYE_WAKE
      if (j < 4) {
        crest = mix(crest, sin(turns), 0.65 * brokenWater);
        crossingSlope += direction * (amp * told * crest);
      } else dr += amp * told * crest;
#else
      dr += amp * told * crest;
#endif
      lost += 0.5 * amp * amp * (1.0 - told * told);
    }
    // From over it the still water in the middle is no disc: its edge is torn.
    float middle = r;
#if EYE_LEAVE
    middle -= uLeave.x * rim * (0.3 + 0.9 * vnoise(p.xz / 47.0 + 8.0));
#endif
    float runIn = smoothstep(rim * 0.25, rim * 0.8, middle) * alive * uRingsOn;
#if EYE_WAKE
    // The short wake reaches into the heave in uneven sections. Keep the two long fronts on their old envelope.
    float shortIn = smoothstep(rim * 0.11, rim * 1.05, middle + rim * 0.40 * (crossingA.x - 0.45)) * alive * uRingsOn;
    vec2 ringsAt = out2 * (dr * runIn) + crossingSlope * mix(runIn, shortIn, 0.84 * returning);
    wake += ringsAt;
    slope += ringsAt;
    // The nearer wave trains run at crossed angles. This residual tilt is carried with those trains, not added over the whole lake.
    float crossed = smoothstep(64.0, 132.0, r) * (1.0 - smoothstep(365.0, 545.0, r)) * (1.0 - smoothstep(0.85, 2.15, since));
    vec2 crossTilt = 0.23 * crossingA.yz + 0.44 * crossingB.yz;
    float readCross = 1.0 - smoothstep(4.3, 13.4, covers);
    slope += crossTilt * (crossed * runIn * readCross);
    lost += 0.5 * dot(crossTilt, crossTilt) * crossed * runIn * (1.0 - readCross * readCross);
#else
    dr *= runIn;
    slope += out2 * dr;
#endif
    // Round the foot of the swell the faces of its rings lean to the eye as its own face does, and are as dark: it has no edge.
    skirt = smoothstep(1.8, 4.5, uDome.x) * smoothstep(1.7, 0.9, r / rim + 0.5 * (bentA - 0.5)) * (1.0 - uLeave.x);
    // The swell itself, by its own lie.
#if EYE_WAKE
    if (r < rim * 1.91) {
#else
    if (r < rim * 1.6) {
#endif
      float crested;
#if EYE_WAKE
      vec3 shape = swellProfile(p.xz, crested);
      float h0 = shape.x;
      vec2 lie = shape.yz;
      facet = smoothstep(0.085, 0.44, crested);
#else
      float h0 = domeAt(p.xz);
      crested = gCrest;
      vec2 lie = vec2(domeAt(p.xz + vec2(0.75, 0.0)) - h0, domeAt(p.xz + vec2(0.0, 0.75)) - h0) / 0.75;
#endif
      slope += lie;
      // The water it lifted runs off it. The small waves that lie on the swell are carried down its fall, wherever that leads: they are read
      // at two moments half a beat apart and passed from one to the other, so they travel and never come round again.
#if EYE_SWELL
      lifted = smoothstep(1.8, 4.5, uDome.x) * smoothstep(0.0, 2.6, h0);
      float wetFilm = lifted;
#if EYE_WAKE
      // The breakup follows the same shoulders that carry the short fronts. Its edge is neither a circle nor a new wave field.
      float runEdge = r + rim * 0.23 * (crossingB.x - 0.5);
      float runoff = returning * uDome.w * smoothstep(24.0, 48.0, runEdge) * (1.0 - smoothstep(66.0, 104.0, runEdge));
      runoff *= 0.16 + 0.84 * smoothstep(0.28, 0.72, crossingA.x);
      wetFilm = max(wetFilm, 0.40 * runoff);
#endif
      if (wetFilm > 0.0) {
        float steepness = length(lie);
        vec2 way = steepness > 0.004 ? -lie / steepness : vec2(0.0);
        float carry = 7.0 * min(steepness * 6.0, 1.0);
        float beatA = fract(uTime / 2.3);
        float beatB = fract(uTime / 2.3 + 0.5);
        float share = 1.0 - abs(2.0 * beatA - 1.0);
        float filmFoot = covers;
#if EYE_WAKE
        // A grazing pixel is long in one direction. Keep part of the shorter footprint for texture on the crests.
        filmFoot = max(0.47 * covers, sqrt(max(abs(fx.x * fy.y - fx.y * fy.x), 1e-5)));
#endif
        float filmLevel = waveLevel(filmFoot, ${WAVE_TILES[1].toFixed(1)});
        vec2 runA = waveRead(tWave1, (p.xz - way * carry * beatA), ${WAVE_TILES[1].toFixed(1)}, filmLevel);
        vec2 runB = waveRead(tWave1, (p.xz - way * carry * beatB) + 19.0, ${WAVE_TILES[1].toFixed(1)}, filmLevel);
        vec2 chop = mix(runB, runA, share) * inversesqrt(share * share + (1.0 - share) * (1.0 - share));
#if EYE_WAKE
        // Water spills off local crests in sheets whose small slopes point across the larger fall.
        float seams = mix(0.5, vnoise((p.xz - 2.0 * way * sin(0.85 * uTime)) / 4.7 + 21.0), 1.0 - smoothstep(1.0, 3.0, covers));
        float lipFoam = smoothstep(0.12, 0.53, crested) * smoothstep(0.27, 0.71, seams);
        float spill = smoothstep(0.018, 0.16, steepness) * (0.25 + 0.75 * seams);
        vec2 crossFall = vec2(-way.y, way.x);
        float wetShoulder = max(wetFilm, 0.52 * smoothstep(0.08, 1.2, h0) * smoothstep(1.8, 3.65, uDome.x));
        slope += wetShoulder * (0.14 + 0.19 * spill + 0.28 * lipFoam) * (chop + crossFall * dot(chop, way) * 0.42);
        lost += wetShoulder * wetShoulder * (0.00009 + 0.00018 * spill) * smoothstep(0.24, 1.8, filmFoot);
        // Fine capillary slope from the lake's own shortest band, carried off with the same fall as the crest it was on.
        float smallHold = 1.0 - smoothstep(0.57, 1.88, filmFoot);
        float capillary = wetFilm * (0.034 + 0.105 * spill + 0.037 * lipFoam) + 0.037 * runoff;
        if (smallHold > 0.0) {
          vec2 smallAt = p.xz - 0.72 * way * carry;
          vec2 fineSkin = waveRead(tWave0, smallAt, ${WAVE_TILES[0].toFixed(1)}, waveLevel(filmFoot, ${WAVE_TILES[0].toFixed(1)}));
          slope += capillary * smallHold * (fineSkin + 0.27 * crossFall * dot(fineSkin, way));
        }
        lost += 0.04 * capillary * capillary * (1.0 - smallHold * smallHold);
        float wetCrest = mix(lifted, smoothstep(0.4, 3.1, h0), 0.44);
        runnel = wetCrest * lipFoam * (0.25 + 0.54 * max(dot(way, normalize(uSunDir.xz)), 0.0));
#else
        // On a crest the carried water is thrown about: it is steeper there by far, and that is what breaks.
        slope += chop * (lifted * (0.07 + 0.1 * min(uDome.w, 1.0)) * (1.0 + 3.0 * crested));
        // It sheds what it lifted in sheets with runnels between them, down its own fall: three widths of them, each told only where a
        // pixel holds it, each on its way out at its own pace.
        vec2 down2 = normalize(out2 + way * (0.2 * min(steepness * 6.0, 1.0)));
        vec2 across = vec2(-down2.y, down2.x);
        float wide = vnoise(down2 * 6.0 + vec2(0.009, 0.006) * (r - 5.0 * uTime) + 3.0);
        float mid = vnoise(down2 * 17.0 + vec2(0.03, -0.02) * (r - 8.0 * uTime) + 11.0);
        float thin = vnoise(down2 * 43.0 + vec2(0.07, 0.045) * (r - 12.0 * uTime) + 29.0);
        float holdMid = smoothstep(1.2, 3.0, r / (17.0 * covers));
        float holdThin = smoothstep(1.2, 3.0, r / (43.0 * covers));
        shed = 0.5 + 0.5 * (wide - 0.5) + holdMid * 0.35 * (mid - 0.5) + holdThin * 0.3 * (thin - 0.5);
        slope += across * (lifted * (0.2 * (wide - 0.5) + holdMid * 0.3 * (mid - 0.5) + holdThin * 0.34 * (thin - 0.5)));
        // A runnel is white where two sheets meet, more as the fall steepens.
        // It runs in lengths, not in lines: each length on its way down.
        runnel = lifted * min(steepness * 7.0, 1.0) * smoothstep(0.3, 0.62, vnoise(p.xz / 2.6 - down2 * (3.5 * uTime) + 17.0)) * (holdMid * smoothstep(0.07, 0.0, abs(mid - 0.5)) * smoothstep(0.45, 0.7, wide) + holdThin * 0.7 * smoothstep(0.06, 0.0, abs(thin - 0.47)) * smoothstep(0.4, 0.7, mid));
        // The top of a crest breaks white, in bits.
        runnel += 0.35 * lifted * smoothstep(0.25, 0.7, crested) * smoothstep(0.35, 0.6, mix(wide, thin, holdThin));
#endif
      }
#endif
      // Where the water it has lifted runs off it and meets the lake, the lake is churned: a torn band of short steep water round its foot,
      // heavier on one side than the next, that comes and goes.
      float du = r / rim;
      float torn = vnoise(p.xz / 11.0 + 5.0) * (0.5 + 0.5 * sin(uTime * 0.7 + 6.28 * vnoise(p.xz / 23.0 + 1.0)));
#if EYE_WAKE
      float fall = smoothstep(0.018, 0.14, length(lie)) * (1.0 - smoothstep(0.9, 2.5, h0));
      float spilled = smoothstep(0.31, 0.73, torn + 0.32 * vnoise(p.xz / 7.7 + 82.0));
      churn = uDome.w * spilled * (0.58 * fall + 0.40 * crested) * (1.0 - smoothstep(1.0, 1.46, du));
#else
      churn = uDome.w * smoothstep(0.35, 0.95, du + 0.3 * (torn - 0.25)) * smoothstep(1.6, 1.05, du) * (0.25 + 1.5 * torn);
#endif
      // From over it there is no band round a centre: the water is troubled in a few torn patches, wherever the fall left them.
#if EYE_LEAVE
      {
        float blotch = smoothstep(0.52, 0.8, vnoise(p.xz / 46.0 + vec2(17.0, uTime * 0.03)) + 0.25 * (vnoise(p.xz / 15.0 + 2.0) - 0.5)) * smoothstep(1.9, 0.9, length((p.xz - vec2(22.0, -14.0)) * vec2(0.8, 1.25)) / rim);
        churn = mix(churn, uDome.w * blotch * (0.3 + 1.2 * torn), uLeave.x);
      }
#endif
      if (churn > 0.0) {
        slope += churn * 0.1 * waveRead(tWave0, p.xz * 2.25, ${WAVE_TILES[0].toFixed(1)}, waveLevel(covers * 2.25, ${WAVE_TILES[0].toFixed(1)}));
        lost += churn * churn * 0.01 * (1.0 - waveKept(covers, ${(WAVE_TILES[0] / 2.25).toFixed(1)}));
      }
    }
  }
#endif
  // Each small thing that breaks the surface round the swell sends out its own rings, which cross those of the centre.
  float splash = 0.0;
#if !EYE_OPEN
  if (r < 320.0 && alive > 0.0) {
    for (int i = 0; i < 9; i++) {
      vec3 at = uRiser[i];
      vec2 d = p.xz - at.xy;
      float m = length(d);
      if (m < 60.0) {
        vec2 dir = d / max(m, 1e-3);
        float fp = max(abs(dot(dir, fx)), abs(dot(dir, fy)));
        float dm = 0.0;
        for (int j = 0; j < 3; j++) {
          vec4 ring = uRiserRing[j];
          float sent = uTime - m / ring.z;
          float bursts = smoothstep(0.35, 0.8, vnoise(vec2(sent * 0.45 + at.z * 3.7, at.z * 9.1 + float(j) * 2.3)));
          float amp = ring.w * bursts * exp(-m / (9.0 + 7.0 * float(j))) * inversesqrt(m + 0.6) * smoothstep(0.2, 1.2, m);
          float told = smoothstep(2.4, 0.9, ring.x * fp);
          dm += amp * told * sin(ring.x * m - ring.y * uTime + at.z * 5.0);
          lost += 0.5 * amp * amp * (1.0 - told * told);
        }
        slope += dir * dm * alive;
#if EYE_WAKE
        wake += dir * dm * alive;
#endif
        // Where it breaks the surface the water is white with it, most as it comes up.
        if (m < 9.0) splash += smoothstep(8.0, 1.0, m + 4.0 * vnoise(p.xz * 0.9 + uTime * vec2(0.7, 0.4) + at.z)) * (0.55 + 0.45 * cos(uTime * 0.7 + at.z * 3.0));
      }
    }
  }
#endif
  // Rings where something drinks or stands: three lengths of small wave that leave it in the beat of its lapping, each at its own speed, and die within a few metres.
  // Not looked for where no ring can be: away from all that drinks, or where a pixel is wider than the longest of them.
#if EYE_LAPS
  // The bed under a ring is never level: where the water is a hand deep a wave is slow and where it is knee deep it is quick, so a ring
  // that left a leg round is drawn out of round within a metre, each part of it by the bed it has crossed.
  // (Only a low eye can tell it: from the rim a ring is a pixel or two.)
  float uneven = 0.0;
#if EYE_NEAR > 1
  uneven = vnoise(p.xz / 1.3 + 3.0) + 0.5 * vnoise(p.xz / 0.37 + 9.0) - 0.75;
#endif
  bool lapsNear = uLapCount > 0 && length(p.xz - uLapZone.xy) < uLapZone.z && r > uLapZone.w && min(length(fx), length(fy)) < 0.45;
  for (int i = 0; i < ${LAPS}; i++) {
    if (!lapsNear || i >= uLapCount) break;
    vec4 l = uLap[i];
    vec2 d = p.xz - l.xy;
    float m = length(d);
    if (l.w > 0.0 && m < 14.0) {
      vec2 dir = d / max(m, 1e-3);
#if EYE_SHINGLE || EYE_OPEN
      // Only consume the released-event format in the two shots its owners author it for.
      if (EYE_SHINGLE == 1 || l.z < 0.0) {
        if (m < 4.0) {
          float fp = max(abs(dot(dir, fx)), abs(dot(dir, fy)));
          vec3 touch = contactAt(l, dir, m, fp, uneven);
          slope += dir * touch.x;
          lapped += dir * touch.x;
          lost += touch.y;
          contactLight += touch.z;
        }
        continue;
      }
#endif
      m += 0.65 * uneven * smoothstep(0.15, 1.6, m);
      float fp = max(abs(dot(dir, fx)), abs(dot(dir, fy)));
      float dm = 0.0;
      for (int j = 0; j < 3; j++) {
        vec4 ring = uLapRing[j];
        float sent = uTime + l.z - m / ring.z;
        float bursts = 0.3 + 1.1 * vnoise(vec2(sent * 1.1 + l.z * 5.3, l.z * 3.3 + float(j) * 4.1));
        float amp = l.w * ring.w * bursts * exp(-m / (uLapReach * (2.6 + 1.6 * float(j)))) * inversesqrt(m + 0.25) * smoothstep(0.03, 0.3, m);
        float told = smoothstep(2.4, 0.9, ring.x * fp);
        dm += amp * told * sin(ring.x * m - ring.y * (uTime + l.z));
        lost += 0.5 * amp * amp * (1.0 - told * told);
      }
      slope += dir * dm;
      lapped += dir * dm;
    }
  }
#endif
  float close = 1.0 - smoothstep(25.0, 110.0, away);

  vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
  float nv = clamp(dot(n, v), 0.0, 1.0);
  float f = 0.02 + 0.98 * pow(1.0 - nv, 5.0);

  float rimEye = smoothstep(8.0, 40.0, cameraPosition.y);
  // The line of the lip wanders, and its edge is the broken edge of its crust.
  vec3 lip = lipHere(p.xz);
  float w = lip.x;
  // Seen from the rim the shelf does not end at its crust: it shoals away under deepening water over a hundred metres, in tongues.
  float shoalAt = w;
#if EYE_RIM > 0
  shoalAt += rimEye * (30.0 * (vnoise(p.xz / 57.0 + 6.0) - 0.5) + 12.0 * (vnoise(p.xz / 17.0) - 0.5));
#endif
  float shoal = rimEye * smoothstep(60.0, 0.0, shoalAt);
  float crusted = mix(lipCover(p.xz, lip), smoothstep(-7.0, 5.0, shoalAt), rimEye);
  // From straight over it the pale water inside the lip is no even band round the deep: it lies in runs of its own length, wide here and gone there.
  float runs = 1.0;
#if EYE_LEAVE
  {
    runs = mix(1.0, smoothstep(0.46, 0.68, vnoise(p.xz / 110.0 + 4.0) + 0.4 * (vnoise(p.xz / 31.0 + 9.0) - 0.5)), uLeave.x);
    crusted *= mix(runs, 1.0, smoothstep(-6.0, 8.0, shoalAt));
  }
#endif
  float noRock = 0.0;
  // A low eye over the deep: the mirror is for the far water, where the look lies along it, and it is soft. Near, the eye goes into the dark.
  float lowDeep = (1.0 - crusted) * (1.0 - rimEye) * (1.0 - uLeave.x);

  // What the water mirrors: the far world. Where waves too fine for the pixels lie on it, the mirror is read three times, one above another:
  // a wave tips what it mirrors up and down and hardly at all to the side, so the wall in the water is drawn out in soft upright shapes.
  float lowEye = (1.0 - rimEye) * (1.0 - uLeave.x);
  lost += uRuffle * smoothstep(25.0, 110.0, away);
  float spread = max(sqrt(0.5 * lost), 0.012 * lowDeep * uDeepMirror.w);
  float soft = 0.5 + 1.0 * smoothstep(100.0, 1400.0, away) + 1.7 * lowEye * uDeepMirror.w + 1.5 * uLeave.x;
#if EYE_SHINGLE
  // The far wall has its own quiet reflection. The nearby standing and released contacts only bend the posed mirror and the bed.
  vec2 farSlope = slope - lapped;
  vec3 rd = reflect(-v, normalize(vec3(-farSlope.x, 1.0, -farSlope.y)));
  soft += 1.15 * smoothstep(32.0, 135.0, away);
#else
  vec3 rd = reflect(-v, n);
#endif
#if EYE_WAKE
  // Where the breaking surface turns a ray back into nearby water, it cannot see a second copy of the wall.
  float localTurn = 1.0 - smoothstep(110.0, 310.0, r);
  rd.y = max(mix(abs(rd.y), rd.y, localTurn), 0.003);
#else
  rd.y = max(abs(rd.y), 0.003);
#endif
  rd = normalize(rd);
  // How much of the picture of the far world one pixel of the mirror holds, waves and all. It is measured here, where every pixel has come
  // by the same way, and the looks below are read by it: taken under a branch it would not be the same twice.
  vec4 heldAt = plateAt(p, rd);
  vec2 heldX = dFdx(heldAt.xy);
  vec2 heldY = dFdy(heldAt.xy);
  // What lies under it. One water from the shore to the middle: a bed that lies knee-deep under the shelf, comes up to the crust of the lip
  // and falls away under it, lit from above through the water over it and seen through the water between it and the eye. The colour and the
  // dark of the lake are what that water takes from the light on the way, nowhere a second surface.
  vec3 rf = refract(-v, n, 0.752);
  float fall = max(-rf.y, 0.3);
  gSlide = rf.xz / fall;
  vec3 skyDown = skyIrradiance(vec3(0.0, 1.0, 0.0));
  vec3 under = vec3(0.0);
  float dry = 0.0;
#if EYE_RUFFLED
  float matVeil = 0.0;
#endif
  if (crusted > 0.0) {
    // The bed is seen where the bent look meets it, a little way off from under the pixel. The shelf is nowhere deeper than 0.6 m: where
    // that way is less than a third of what the pixel covers, the bed under the pixel is the same bed, and nothing is asked a second time.
    vec2 b = p.xz;
    vec3 lip2 = lip;
    vec4 land2 = land;
    float in2 = inShore;
    if (0.6 * length(rf.xz) / fall > 0.33 * covers) {
      float depth = shelfDepthAt(p.xz, inShore, w, shelfBars(p.xz));
#if EYE_OPEN
      float gullies;
      depth -= bankReliefAt(p.xz, w, inShore, away, gullies).x;
#endif
      b = p.xz + rf.xz * (max(depth, 0.0) / fall);
      lip2 = lipNear(b, p.xz, lip);
      land2 = landAt(b);
      in2 = shoreOf(land2, b);
    }
    float w2 = lip2.x;
    float bars2 = shelfBars(b);
    Bed bed = bedAt(b, lip2, in2, shelfDepthAt(b, in2, max(w2, 0.0), bars2), away, bars2);
    // The shoal: the same bed, sunk. Its mats no longer lie in the surface, and the amber water over them takes their colour down to brown.
    float sunk = 3.2 * shoal * shoal + 0.9 * shoal;
    float depth2 = bed.depth + sunk;
    vec3 at = vec3(b.x, 0.0, b.y);
    // sunAt and skyOpen of the rig, from the one read of the land here.
    float standing = contactDrawn(at);
    float above = at.y - max(land2.r, 0.0);
    float sun = sunOver(land2, at) * (1.0 - standing * smoothstep(3.0, 0.3, above));
    float open = mix(land2.g, 1.0, clamp(above / 80.0, 0.0, 1.0)) * (1.0 - 0.7 * standing * smoothstep(3.0, 0.0, above));
    vec3 bn = normalize(vec3(bed.tilt.x, 1.0, bed.tilt.y));
    vec3 e = skyDown * open + uSunColour * (sun * (max(dot(bn, normalize(vec3(uSunDir.x, uSunDir.y + 0.35, uSunDir.z))), 0.0) * 0.8 + bed.glow));
    // The light that reaches the bed has come through amber water: it is warm, whatever the sky.
    e = mix(e, dot(e, vec3(0.3, 0.5, 0.2)) * vec3(1.2, 1.0, 0.74), 0.65);
    vec3 lit = bed.albedo * e * (bed.occ / 3.14159);
    float d = max(depth2, 0.0);
    vec3 through = exp(-uAbsorb * d * (1.0 + 1.0 / fall));
    vec3 shelf = lit * through + uDeep * skyDown * open * 0.7 * (1.0 - through);
    under = shelf * crusted;
#if EYE_NEAR > 1 && !EYE_SHINGLE
    // Air comes up through the mats in threads: beads a few millimetres across that leave a vent one after another, wander as they
    // rise and are gone at the surface. A thread stands in the water, so it is seen along the bent look, drawn toward the eye. Told
    // only where a bead is as wide as a pixel.
    {
      float beadsTold = smoothstep(0.02, 0.006, covers);
      if (beadsTold > 0.0) {
        float run = max(length(gSlide), 1e-3);
        vec2 on = gSlide / run;
        float beads = 0.0;
        vec2 home = floor(p.xz / 0.9);
        for (int i = 0; i < 2; i++) {
          vec2 cell = floor((p.xz + on * (0.5 * float(i))) / 0.9);
          if (i == 1 && cell == home) break;
          vec2 rnd = hash22(cell + 3.7);
          if (rnd.x > 0.6) continue;
          vec2 rel = (cell + 0.15 + 0.7 * hash22(cell + 11.3)) * 0.9 - p.xz;
          float down = dot(rel, on) / run;
          float reachDown = 0.18 + 0.3 * rnd.y;
          if (down < 0.0 || down > reachDown) continue;
          float side = rel.x * on.y - rel.y * on.x + 0.012 * sin(down * 38.0 + uTime * 2.6 + rnd.y * 40.0) * smoothstep(reachDown, 0.0, down);
          float beat = down / 0.055 + uTime * (1.6 + 1.2 * rnd.y) + rnd.x * 20.0;
          float size = max(0.004 + 0.004 * hash12(cell + floor(beat)), 0.9 * covers);
          float along = (fract(beat) - 0.5) * 0.055 * run * max(v.y, 0.12);
          float comes = smoothstep(0.25, 0.55, vnoise(vec2(uTime * 0.35 + rnd.x * 30.0, rnd.y * 9.0)));
          beads += comes * smoothstep(size, 0.45 * size, length(vec2(side, along)));
        }
        under += dot(skyDown, vec3(0.3, 0.5, 0.2)) * vec3(0.5, 0.48, 0.42) * (beads * beadsTold * crusted);
      }
    }
#endif
    // Where a slab, the crust of the lip or the top of a mat stands out of the water it is wet stone and weed, not a mirror.
    dry = bed.dry * crusted * exp(-sunk * 5.0);
    // A low eye that looks along the water finds only the mirror: wet weed that lies a finger out of it throws the sky back as the water
    // does once the look is within a few degrees of it. It goes by the angle of the look, not by metres: an eye a metre up loses the
    // mats to the mirror at thirty metres, an eye at three at a hundred.
#if EYE_RUFFLED
    dry *= mix(1.0, smoothstep(0.05, 0.15, v.y), smoothstep(12.0, 4.0, cameraPosition.y));
    matVeil = 0.69 * bed.matClear * (1.0 - smoothstep(5.2, 9.3, away));
#else
    dry *= mix(1.0, smoothstep(0.022, 0.085, v.y), smoothstep(12.0, 4.0, cameraPosition.y));
#endif
    dry *= 1.0 - smoothstep(600.0, 1000.0, away) * (1.0 - smoothstep(0.03, 0.07, v.y));
  }
  if (crusted < 1.0) {
    // Under the lip the bed falls away, steep and then steeper, ledge under ledge: pale rock, seen for as far down as the water lets the light go and come back.
    float inside = max(-shoalAt, 0.0) + 0.2;
#if EYE_LEAVE
    // From over it the wall does not fall at one rate all the way round: where it is steep the pale of it is a line, where it shelves a wide band.
    inside *= mix(1.0, 0.35 + 1.9 * vnoise(p.xz / 85.0 + 2.0), uLeave.x);
#endif
    float down = 0.3 + 3.2 * rimEye + uWallFall * (mix(1.7, 0.22, rimEye) * inside + mix(0.16, 0.004, rimEye) * inside * inside);
    vec2 b = p.xz + rf.xz * (min(down, 12.0) / fall) * 0.4;
#if EYE_EDGE
    // Beside the edge the wall is sheer. The look is followed down through the water to where it meets the face, which stands out in
    // buttresses and back in gullies; where the look runs out over the shaft it meets nothing, and the water is black-blue.
    float lapAt = atan(p.x, p.z) * 480.0;
    float towards = dot(rf.xz, vec2(lip.z, -lip.y)) / fall;
    float sheer = 1.0 * (0.45 + 1.1 * vnoise(vec2(lapAt / 7.5, 3.0)) + 0.35 * (vnoise(vec2(lapAt / 1.9, 11.0)) - 0.5));
    float meets = 1.0 + sheer * towards;
    // Under the lip a ledge of the shelf's own stone stands out a little way, here a stride and there three, before the face drops.
    float ledgeOut = 0.5 + 3.4 * vnoise(vec2(lapAt / 5.3, 9.0)) * vnoise(vec2(lapAt / 23.0, 4.0));
    float ledgeMeets = 1.0 + 0.7 * towards;
    float onLedge = ledgeMeets > 0.05 ? (0.25 + 0.7 * inside) / ledgeMeets : 400.0;
    float lipDeep = 0.25 + 0.7 * ledgeOut;
    float outAt = (inside - towards * onLedge) / ledgeOut;
    // The ledge rounds off into the drop: its outer half goes down faster than it goes out.
    down = outAt < 1.0 ? onLedge + 2.5 * smoothstep(0.35, 1.0, outAt) * outAt : meets > 0.05 ? (lipDeep + 2.5 + sheer * (inside - ledgeOut)) / meets : 400.0;
    b = p.xz + rf.xz * (min(down, 60.0) / fall);
#endif
    vec3 at = vec3(p.x, 0.0, p.z);
    // Out over the deep the whole sky is overhead: the land map's own count of it is coarse there and would draw its steps on the water.
    float open = mix(skyOpen(at), 0.92, smoothstep(4.0, 60.0, inside));
    // The low sun hardly enters the deep: what little does is the same everywhere, so the shade of the rim draws no edge on it.
    vec3 e = skyDown * open + uSunColour * 0.05;
#if EYE_EDGE
    // Beside the edge the sun that lights the lip goes on down its face for a few metres, bent steep by the surface: the top of the wall is pale.
    e = e * 2.1 + uSunColour * (0.14 * exp(-down / 6.0));
#endif
    // Down to the rock from the sky overhead, and up again along the look.
#if EYE_EDGE
    vec3 through = exp(-uAbsorb * 0.8 * down * (1.0 + 1.0 / fall));
#else
    vec3 through = exp(-uAbsorb * mix(1.5, uClear, rimEye) * down * (1.0 + 1.0 / fall));
#endif
    vec3 deep = uDeep * skyDown * open * (1.0 - through);
    noRock = 1.0 - smoothstep(0.08, 0.6, through.b);
    // Where no light comes back from the rock it is not looked for.
    if (through.b > 0.015) {
      // How fast the wall falls across this pixel: its depth is counted from the line of the lip, square to it, and stops where its picture ends.
      float falls = uWallFall * (mix(1.7, 0.22, rimEye) + 2.0 * mix(0.16, 0.004, rimEye) * inside) * step(down, 16.6);
      vec2 square = vec2(lip.z, -lip.y);
      Bed bed = wallAt(b, down, inside, falls * vec2(dot(square, fx), dot(square, fy)));
      deep += bed.albedo * e * (bed.occ / 3.14159) * through;
    }
#if EYE_EDGE
    // Far down in the shaft a few pale things stand upright, each on its own, seen only as far as the water lets them be.
    {
      float cellAt = floor(lapAt / 8.0);
      for (int i = -1; i <= 1; i++) {
        float cell = cellAt + float(i);
        vec2 rnd = hash22(vec2(cell, 7.3));
        if (cell == -18.0) {
          float wallT = down / fall;
          float stockChord = 2.0 * (0.22 + 0.4 * rnd.x) / max(length(rf.xz), 1e-4);
          vec3 a = vec3(-135.28, -5.50, 441.63);
          vec3 b = vec3(-132.27, -8.50, 440.32);
          vec3 c = vec3(-129.31, -12.00, 438.42);
          vec3 first = fractureUnion(
            fractureInterval(p, rf, wallT, a, a + vec3(-0.13, -0.64, 0.06), vec2(0.041, 0.052)),
            fractureInterval(p, rf, wallT, a + vec3(-0.08, -0.32, 0.04), a + vec3(-0.09, -1.28, -0.075), vec2(0.060, 0.061)),
            fractureInterval(p, rf, wallT, a + vec3(-0.10, -0.93, -0.03), a + vec3(0.09, -2.0, -0.17), vec2(0.046, 0.058)), fall, stockChord, cell);
          vec3 second = fractureUnion(
            fractureInterval(p, rf, wallT, b, b + vec3(0.235, -0.83, -0.05), vec2(0.056, 0.075)),
            fractureInterval(p, rf, wallT, b + vec3(0.17, -0.39, -0.025), b + vec3(0.08, -1.74, -0.11), vec2(0.093, 0.080)),
            fractureInterval(p, rf, wallT, b + vec3(0.18, -1.03, -0.09), b + vec3(-0.26, -2.9, -0.25), vec2(0.084, 0.071)), fall, stockChord, cell);
          vec3 third = fractureUnion(
            fractureInterval(p, rf, wallT, c, c + vec3(-0.255, -0.95, 0.105), vec2(0.060, 0.055)),
            fractureInterval(p, rf, wallT, c + vec3(-0.14, -0.51, 0.06), c + vec3(-0.27, -1.91, -0.02), vec2(0.091, 0.077)),
            fractureInterval(p, rf, wallT, c + vec3(-0.27, -1.40, 0.02), c + vec3(0.08, -3.02, -0.47), vec2(0.074, 0.071)), fall, stockChord, cell);
          deep += vec3(0.5, 0.54, 0.5) * e * (0.45 / 3.14159) * (first + second + third);
          continue;
        }
        float turnAt = (cell + 0.2 + 0.6 * rnd.x) * 8.0 / 480.0;
        vec2 dirAt = vec2(sin(turnAt), cos(turnAt));
        vec2 o = p.xz - dirAt * (lipRadius(dirAt * 480.0) - 14.0 - 30.0 * rnd.y);
        float wide = 0.22 + 0.4 * rnd.x;
        float qa = max(dot(rf.xz, rf.xz), 1e-5);
        float qb = dot(o, rf.xz);
        float disc = qb * qb - qa * (dot(o, o) - wide * wide);
        if (disc <= 0.0) continue;
        float t = (-qb - sqrt(disc)) / qa;
        float sunk = t * fall;
        float top = 6.0 + 9.0 * rnd.x;
        if (t <= 0.0 || sunk < top || sunk > down) continue;
        float body = sqrt(disc) / (wide * sqrt(qa));
        deep += vec3(0.5, 0.54, 0.5) * e * (0.45 / 3.14159) * body * body * (0.4 + 0.9 * vnoise(vec2(sunk / 2.2, cell))) * smoothstep(top, top + 4.0, sunk) * exp(-uAbsorb * 0.5 * (sunk + t));
      }
    }
#endif
    // What rises: a pale shape under the dome, never the whole of it.
#if EYE_PALE
    float du = clamp(r / (uDome.y * 0.8), 0.0, 1.0);
    float pale = clamp((uDome.x - 1.5) / 4.0, 0.0, 1.0) * (1.0 - du * du) * (0.55 + 0.45 * vnoise(p.xz / 9.0 + 3.0));
    deep += vec3(0.11, 0.12, 0.115) * skyDown * pale * (0.5 + 0.5 * smoothstep(0.1, 0.6, v.y));
    // And what it trails: pale lengths under the water that leave it on all sides, no two alike, lost within a few of its widths.
    float trail = r / uDome.y;
    float ribs = clamp((uDome.x - 1.5) / 4.0, 0.0, 1.0) * smoothstep(0.35, 0.9, trail) * smoothstep(2.3, 0.9, trail + 1.2 * (vnoise(out2 * 3.3 + 7.0) - 0.5))
      * smoothstep(0.56, 0.72, vnoise(out2 * 10.0 + vec2(0.022, -0.016) * r + 3.1) + 0.3 * (vnoise(p.xz / 9.0 + 9.0) - 0.5));
#if EYE_WAKE
    // What lies under the swelling water is dim. Only broken traces well out past the crest catch enough light to be seen.
    ribs *= 0.24 * smoothstep(0.43, 0.67, vnoise(p.xz / 11.0 + 33.0));
#endif
    // Only a low eye, looking along the water, has them: from over it the deep is the deep.
    deep += vec3(0.17, 0.2, 0.185) * skyDown * ribs * smoothstep(0.75, 1.15, trail) * smoothstep(0.2, 0.09, v.y) * (1.0 - uLeave.x);
#endif
    // Seen low, what comes up out of the shaft is green and blue: the warm of the evening does not go down there.
    deep *= mix(vec3(1.0), vec3(0.55, 0.84, 0.98), smoothstep(12.0, 4.0, cameraPosition.y));
    under += deep * (1.0 - crusted);
  }
  f *= 1.0 - dry;
  f *= mix(1.0, mix(uDeepMirror.x, 1.0, smoothstep(uDeepMirror.y, uDeepMirror.z, away)), lowDeep * (1.0 - step(1.5, uPlateTone.w)));
  // The last metres before the shore are a finger deep: the eye goes through to the wet stones, and the mirror comes on in tongues, never at a line.
  float margin = inShore > 18.0 ? 1.0 : smoothstep(0.0, mix(2.0, 11.0, rimEye), inShore + mix(1.0, 7.0, rimEye) * (vnoise(p.xz / 5.3) - 0.5) + mix(0.3, 4.0, rimEye) * (vnoise(p.xz / 1.4 + 3.0) - 0.5));
  f *= mix(0.12, 1.0, margin);
  vec3 refl;
  {
    // How many looks the mirror is read with is settled for the whole frame (EYE_LOOKS, see variantOf): the renderer works out both sides
    // of a branch for every pixel, so a look that only some frames need is left out of the program of the others.
    // Three looks are for the wall. Where the lowest of them still passes over its top all three find the sky, which one look tells as well.
    bool drawnOut = false;
    float softer = soft + log2(1.0 + spread * 420.0);
#if EYE_RUFFLED
    // Ruffled water holds no line of the wall: what it keeps of it is a soft glow, drawn out.
    softer += 2.4;
#endif
    // Far out the picture of the far world is pressed many times flatter in the water than it is wide. Read at the level of the
    // short side it broke into a row of blocks, so past eight to one the long side asks for a softer level.
    {
      vec2 hx = heldX * vec2(textureSize(tPlate, 0));
      vec2 hy = heldY * vec2(textureSize(tPlate, 0));
      float ha = dot(hx, hx);
      float hb = dot(hy, hy);
      softer += clamp(0.5 * log2(max(ha, hb) / max(min(ha, hb), 1e-8)) - 3.0, 0.0, 2.5);
    }
#if EYE_LOOKS > 1
    drawnOut = spread > 0.0045;
    if (drawnOut && uPlateTone.w > 0.5) {
      vec2 o = p.xz - uPlateAt.xz;
      float qa = max(dot(rd.xz, rd.xz), 1e-6);
      float qb = dot(o, rd.xz);
      float reachTo = (-qb + sqrt(max(qb * qb - qa * (dot(o, o) - uPlateAt.w * uPlateAt.w), 0.0))) / qa;
      float lowest = p.y + (rd.y - 3.2 * spread) * reachTo - uPlateAt.y;
      if (uPlateLens.w + 0.5 * (lowest / uPlateAt.w) / uPlateLens.z > 1.02) drawnOut = false;
    }
    vec2 tip = level * (1.3 * spread);
    vec3 nUp = normalize(vec3(-slope.x - tip.x, 1.0, -slope.y - tip.y));
    vec3 nDown = normalize(vec3(-slope.x + tip.x, 1.0, -slope.y + tip.y));
    // A face that leans to the eye is seen more of than one that leans away.
    float wUp = 0.3 * max(dot(nUp, v), 0.0);
    float wMid = 0.4 * nv;
    float wDown = 0.3 * max(dot(nDown, v), 0.0);
    vec3 rUp = reflect(-v, nUp);
    rUp.y = max(abs(rUp.y), 0.003);
    rUp = normalize(rUp);
    vec3 rDown = reflect(-v, nDown);
    rDown.y = max(abs(rDown.y), 0.003);
    rDown = normalize(rDown);
#endif
#if EYE_LOOKS == 1
    // From the rim, or under the long lens of the climb before the swell: a little of it is no more than a softer mirror.
    refl = farRadianceAt(p, rd, softer, heldAt, heldX, heldY);
#elif EYE_LOOKS == 3
    // The middle look is the one look of the water that is not drawn out: it is read once and serves both.
    vec3 mid = farRadianceAt(p, rd, softer, heldAt, heldX, heldY);
    vec3 outer = wUp * farRadianceGrad(p, rUp, softer, heldX, heldY) + wDown * farRadianceGrad(p, rDown, softer, heldX, heldY);
    refl = drawnOut ? (outer + wMid * mid) / max(wUp + wMid + wDown, 1e-4) : mid;
#else
    // Under the long lens of the climb the two outer looks, each softer, tell the wall in the water. Where it is not drawn out the
    // first of the two is the one look straight on.
    vec3 first = farRadianceGrad(p, drawnOut ? rUp : rd, softer + (drawnOut ? 0.6 : 0.0), heldX, heldY);
    vec3 second = farRadianceGrad(p, rDown, softer + 0.6, heldX, heldY);
    refl = drawnOut ? (wUp * first + wDown * second) / max(wUp + wDown, 1e-4) : first;
#endif
#if EYE_RIM > 0
    // Seen from the rim, the deep water inside the ring of mats: it comes in over the drop-off, in tongues, and has no edge.
    float pool = rimEye * (1.0 - uLeave.x) * smoothstep(215.0, 130.0, shoalAt);
    // Deep water gives back the high sky, not the glow along the rim: under the wall it mirrors, the pool is the blue of the sky overhead and of its own depth.
    if (pool > 0.0) {
      // What it holds of the wall stays the wall's. Past the top of the wall the look goes up into the sky, and there the deep shows its own blue.
      vec3 high = skyRadiance(normalize(vec3(rd.x, 0.85, rd.z))) * vec3(0.3, 0.41, 0.62);
      float skyInIt = smoothstep(0.118, 0.15, rd.y / max(length(rd.xz), 1e-4));
      refl = mix(refl, high, pool * mix(0.2, 0.95, skyInIt));
    }
#endif
    // The face of the swell leans to the eye and looks up past the wall: it holds the open sky of the hour, and every small wave on it holds another part of it.
#if EYE_SWELL
#if EYE_WAKE
    // The near faces still hold the cliff wherever their own normal can see it.
    if (lifted > 0.0) refl = mix(refl, skyRadiance(rd) * vec3(0.32, 0.36, 0.42), 0.22 * lifted * smoothstep(0.095, 0.30, rd.y));
#else
    // A sheet of water lies smooth on it and is bright with that sky; the runnels between the sheets are broken water and dark.
    if (skirt > 0.0) refl = mix(refl, skyRadiance(rd) * mix(vec3(0.14, 0.18, 0.24), vec3(0.24, 0.29, 0.37), smoothstep(0.25, 0.9, shed)), max(lifted, 0.7 * skirt) * smoothstep(0.06, 0.3, rd.y));
#endif
#endif
    // From over the water the mirror looks up past the top of the wall: what it holds there is the sky, not the wall drawn out in straight lines.
#if EYE_LEAVE
    float skyShare = smoothstep(0.04, 0.14, rd.y);
#if EYE_WAKE
    // The climb changes what the water sees. At the centre the small slope changes pull apart the reflected wall, not the whole sky mix.
    float centreOnly = 1.0 - smoothstep(48.0, 102.0, r);
    skyShare = mix(skyShare, smoothstep(0.04, 0.15, v.y + 0.24 * (rd.y - v.y)), 0.76 * centreOnly);
    skyShare *= 1.0 - 0.37 * facet * centreOnly;
#endif
    refl = mix(refl, skyRadiance(rd), uLeave.x * skyShare);
#endif
    refl *= mix(vec3(0.78, 0.8, 0.84), vec3(0.8, 0.86, 0.95), smoothstep(8.0, 40.0, cameraPosition.y) * step(uPlateTone.w, 1.5));
    // Staged by shot: the far water of the shore shot lies under the shaded wall and the high sky, and is the colour of them.
    float staged = smoothstep(uMirrorSpan.x, uMirrorSpan.y, away) * (1.0 - uMirror.a * smoothstep(uMirrorSpan.z, uMirrorSpan.w, away));
#if EYE_RUFFLED
    // Ruffled water does not hold the wall: every small wave on it looks up past the wall's top, and what the water gives back is the
    // sky high overhead, dark and blue at this hour. Against the far shore the look is too flat for that and the wall is still there.
    // It is told by its light alone: the hue of the evening sky is warm, and a tenth of the wall stays in the water as dim upright streaks.
    // Over the mats the wall is still in the water, dim: nearer than that the mirror is whole, and no line is drawn where it ends.
    refl *= mix(vec3(1.0), vec3(0.36, 0.39, 0.46), staged);
    refl = mix(refl, dot(skyRadiance(normalize(vec3(rd.x, 0.85, rd.z))), vec3(0.3, 0.5, 0.2)) * uMirror.rgb, 0.9 * staged * smoothstep(uMirrorSpan.y * 0.45, uMirrorSpan.y * 1.5, away));
#elif EYE_EDGE
    // Beside the edge the water over the shelf gives the evening sky back as slate, and the lit wall dimmer than it stands.
    // The glare of the low sky is held to the brightness of the sky overhead first: slate has no white field in it.
    float overhead = 1.6 * dot(skyRadiance(normalize(vec3(rd.x, 0.85, rd.z))), vec3(0.3, 0.5, 0.2));
    refl *= mix(vec3(1.0), uMirror.rgb * (overhead / max(dot(refl, vec3(0.3, 0.5, 0.2)), overhead)), staged);
#else
    // Where the tone cools the water, the wall's lit gold stays gold in it: it is the shade and the sky that go to slate.
    refl *= mix(vec3(1.0), mix(uMirror.rgb, vec3(1.0), step(uMirror.r, uMirror.b) * smoothstep(1.45, 2.2, refl.r / max(refl.b, 1e-4))), staged);
#endif
    // Under the long lens the wall's gold lies on the water in long broken streaks, and the water between them is dark.
#if EYE_LONG
    if (uPlateTone.w > 1.5) {
      float held = dot(refl, vec3(0.3, 0.5, 0.2)) / 0.2;
      float wash = 0.0;
#if EYE_WAKE
      // Soften the broken foreground returns without treating the far plate, its seam or the warmth of the subsequent climb.
      wash = (1.0 - smoothstep(455.0, 720.0, r)) * (1.0 - smoothstep(0.52, 1.74, uCentre.x));
#endif
      refl *= clamp(pow(max(held * mix(1.25, 1.17, wash), 1e-4), mix(0.9, 0.63, wash)), mix(0.4, 0.54, wash), mix(1.9, 1.46, wash));
      // Where it holds the lit wall it holds it as gold: the pale of the stone is lost in water, its warmth is not.
      float gilt = smoothstep(0.4, 1.0, held);
      refl = max(mix(vec3(dot(refl, vec3(0.3, 0.5, 0.2))), refl, 1.0 + mix(0.9, 0.47, wash) * gilt), 0.0) * (1.0 + mix(0.8, 0.40, wash) * gilt);
      refl /= 1.0 + 0.19 * wash * min(held, 2.1);
      // Between the streaks the water holds the sky over the wall: a cool slate, not the wall's brown let run.
      if (held < 0.55) refl = mix(refl, skyRadiance(normalize(vec3(rd.x, 0.6, rd.z))) * vec3(0.15, 0.2, 0.26), 0.7 * (1.0 - smoothstep(0.2, 0.55, held)));
    }
#endif
    // Whatever stands in the water or at its edge, drawn once more from under it.
#if EYE_MIRRORED
    {
      vec4 m4 = uMirrorMatrix * vec4(p.x, 0.0, p.z, 1.0);
#if EYE_SHINGLE
      vec2 uv = shoreMirrorAt(m4, v, slope, away);
      vec4 seen = textureLod(tMirror, clamp(uv, 0.001, 0.999), 0.0);
      vec2 inside = smoothstep(vec2(0.0), vec2(0.03), uv) * smoothstep(vec2(1.0), vec2(0.97), uv);
      float screen = inside.x * inside.y;
      // Filtering the transparent black margin has already multiplied RGB by its coverage.
      refl = refl * (1.0 - screen * seen.a) + seen.rgb * (0.82 * screen);
#else
      vec3 bent = (viewMatrix * vec4(n.x, 0.0, n.z, 0.0)).xyz;
      vec2 uv = m4.xy / m4.w + vec2(bent.x * 0.04, -bent.z * 0.16) * uLens;
      vec4 seen = texture2D(tMirror, clamp(uv, 0.001, 0.999));
      // Nothing is known of what lies outside the mirror's own frame.
      vec2 inside = smoothstep(vec2(0.0), vec2(0.03), uv) * smoothstep(vec2(1.0), vec2(0.97), uv);
      seen.a *= inside.x * inside.y;
#if EYE_RUFFLED
      // What stands in ruffled water is given back dim, and far off hardly at all.
      // Keep the posed reflection even where it lies across the clear part of the mat.
      matVeil *= 1.0 - smoothstep(0.006, 0.32, seen.a);
      seen.rgb *= mix(vec3(1.0), vec3(0.36, 0.39, 0.46), staged);
      seen.a *= 1.0 - 0.8 * staged * smoothstep(uMirrorSpan.y * 0.7, uMirrorSpan.y * 2.2, away);
#endif
      refl = mix(refl, seen.rgb * 0.82, seen.a);
#endif
    }
#endif
  }
#if EYE_RUFFLED
  f *= 1.0 - matVeil;
#endif
  vec3 c = mix(under, refl, f);
#if EYE_OPEN
  // The tilted face of a crest catches another part of the evening sky, even in stretches without a cliff to mirror.
  float seepLean = dot(fromSeep.xy, -level);
  c *= 1.0 + clamp(6.0 * seepLean, -0.075, 0.075);
  c += skyDown * vec3(0.77, 0.89, 1.0) * min(12.0 * fromSeep.z, 0.125) * (1.0 - dry);
#endif
  // Past the pale wall the deep goes down out of the light: dark blue-green, then black.
  // Only its own blue is taken down: what it mirrors of the wall keeps its colour.
  float blueOfIt = (1.0 - crusted) * noRock * smoothstep(1.3, 2.6, c.b / max(c.r, 1e-4)) * uDeepTone.x;
  c = mix(c, dot(c, vec3(0.3, 0.5, 0.2)) * vec3(0.6, 0.95, 0.95) * uDeepTone.y, blueOfIt);
  // The churned water is white in flecks, no finer than the pixels can hold, each in its own time.
  if (churn > 0.0) {
    float grain = max(0.5, 2.5 * covers);
    // Rafts of froth some metres long with lace in them, not a scatter of points.
    float raft = 0.6 * vnoise(p.xz / (9.0 * grain) + 40.0) + 0.4 * vnoise(p.xz / (3.2 * grain) + 7.0);
    raft *= 0.6 + 0.4 * sin(uTime * 0.9 + 6.28 * vnoise(p.xz / (14.0 * grain) + 3.0));
    float lace = 0.45 + 0.55 * smoothstep(0.3, 0.7, vnoise(p.xz / grain + 21.0));
    float foam = smoothstep(0.5, 0.78, raft + 0.3 * churn - 0.12) * lace * min(churn * 1.4, 1.0);
    c = mix(c, skyIrradiance(vec3(0.0, 1.0, 0.0)) * (0.8 / 3.14159), 0.75 * smoothstep(0.03, 0.4, v.y) * foam * (1.0 - uLeave.x));
  }
  // A ring is told by its two faces: the one that leans to the eye lets it into the dark of the water, the one that leans away is bright
  // with what stands beyond it, the wall's gold where the water holds the wall and the cool of the sky where it does not.
#if EYE_WAKE
  if (uWake > 0.0) {
    float lean = -uWake * dot(wake, normalize(v.xz)) / max(v.y, 0.05);
    lean *= (1.0 - uLeave.x) / (1.0 + abs(lean));
    float returned = smoothstep(0.3, 1.65, uCentre.x) * smoothstep(62.0, 142.0, r);
    c *= 1.0 - mix(0.28, 0.51, returned) * max(lean, 0.0);
#if EYE_LEAVE
    // From over it a ring is told by the side of the sky the sun went down in: the face turned to it is light, the one turned from it dark.
    float turned = -70.0 * dot(wake, normalize(uSunDir.xz));
    c *= 1.0 + 0.6 * uLeave.x * turned / (1.0 + abs(turned));
#endif
    c += (mix(0.61, 1.20, returned) * refl + skyDown * vec3(0.010, 0.014, 0.018)) * max(-lean, 0.0);
    // Here and there a crest throws the wall's gold whole, for a moment: no finer than the pixels hold.
    float bright = max(-lean, 0.0);
    if (bright > 0.12) {
      float clearFoot = mix(0.16, 1.0, smoothstep(58.0, 132.0, r));
      float spark = clearFoot * bright * bright * bright * smoothstep(0.73, 0.89, vnoise(p.xz / max(0.42, 1.55 * covers) + vec2(0.8, -0.5) * uTime));
      c += uSunColour * vec3(0.3, 0.14, 0.02) * spark * sunAt(vec3(p.x, 0.5, p.z));
    }
  }
#endif
#if EYE_SWELL
#if EYE_WAKE
  if (runnel > 0.0) {
    // Small angles off a broken crest return the bright horizon, while the entrained air underneath is nearly clear.
    float sight = 1.0 - smoothstep(0.14, 0.48, nv);
    float glow = max(dot(level, uGlowDir.xz), 0.0);
    vec3 skyFace = mix(skyDown * (0.73 / 3.14159), uSkyHorizon, 0.42 * sight) + 0.15 * (glow * glow * sight) * uGlowColour;
    c = mix(c, mix(skyFace, refl, 0.22), min(0.78 * runnel, 0.34) * (1.0 - 0.34 * uLeave.x));
  }
#else
  if (runnel > 0.0) c = mix(c, skyDown * (0.8 / 3.14159), min(0.5 * runnel, 0.5) * (1.0 - uLeave.x));
#endif
#endif
  // The swell is wet in the last sun.
#if EYE_SWELL
#if EYE_WAKE
  if (lifted > 0.0) c += lifted * rigGlint(p, n, v, 0.27) * 0.46;
#else
  if (lifted > 0.0) c += lifted * rigGlint(p, n, v, 0.12);
#endif
#endif
  // A low sun on moving water: a hard glitter where a wavelet turns its face to it.
  vec3 hv = normalize(uSunDir + v);
  float sharp = 1400.0 / (1.0 + away * away / 3600.0) + 60.0;
  float glint = pow(max(dot(n, hv), 0.0), sharp) * (sharp / 1400.0);
#if EYE_WAKE
  glint *= mix(0.27, 1.0, smoothstep(56.0, 120.0, r));
#endif
  if (glint > 1e-4) c += uSunColour * (glint * sunAt(vec3(p.x, 0.5, p.z)) * 0.6 * (close + 0.3));
  // Seen from over it the white is a fleck, not a flower.
  if (splash > 0.0) c = mix(c, skyIrradiance(vec3(0.0, 1.0, 0.0)) * (0.8 / 3.14159), 0.6 * min(splash, 1.0) * smoothstep(0.35, 0.7, vnoise(p.xz / max(0.9, covers * 1.4) + vec2(uTime * 0.23, 7.0))) * mix(0.2, 1.0, smoothstep(0.6, 0.2, v.y)) * (1.0 - uLeave.x) * (1.0 - lifted));
  // A ring round a muzzle or a leg, seen low: the face that leans to the eye shows the dark under the water, the face that leans away the bright of the sky.
#if EYE_LAPS
  if (lapsNear) {
    float lap = tanh(22.0 * dot(lapped, normalize(v.xz)) * 0.08 / max(v.y, 0.04));
#if EYE_SHINGLE
    c = c * (1.0 - 0.28 * max(lap, 0.0)) + skyRadiance(vec3(-v.x, 0.12, -v.z)) * (0.23 * max(-lap, 0.0));
#else
    c = c * (1.0 - 0.45 * max(lap, 0.0)) + skyRadiance(vec3(-v.x, 0.12, -v.z)) * (0.3 * max(-lap, 0.0));
#endif
#if EYE_SHINGLE || EYE_OPEN
    c += skyDown * min(4.2 * contactLight, 0.16) * (1.0 - dry);
#endif
  }
#endif

  // The water from over its centre as the camera leaves. Straight down the mirror is almost gone and the eye is in the deep: the surface shows only by its light.
#if EYE_LEAVE
  {
    float downward = uLeave.x * smoothstep(0.3, 0.8, v.y);
    float lanes = vnoise(p.xz / 90.0 + 9.0);
    float along = vnoise(p.xz / 37.0 + 4.0);
    // No wave shorter than a few pixels is drawn, so none can beat against them.
    // Over the place where it went down the water lies smooth, a slick with a torn edge: the wind has no hold on it yet.
    float slick = smoothstep(0.0, 24.0, length((p.xz - vec2(9.0, -6.0)) * vec2(1.0, 1.5)) - 13.0 - 22.0 * along - 16.0 * (vnoise(p.xz / 9.0 + 5.0) - 0.5));
    // What went down has left a fine ripple on the rest. Two reads of the field of small waves, the second turned against the first, so that no row of them shows.
    // It lies on all of it, a little more here than there: where it lay in patches with still water between, each patch was a dark square on the deep.
    float patches = (0.6 + 0.4 * smoothstep(0.1, 0.9, lanes + 0.5 * (along - 0.5))) * slick;
    float keepFine = smoothstep(4.0, 8.0, 1.15 / covers);
    float keepMid = smoothstep(4.0, 8.0, 2.1 / covers);
    vec2 ripple = keepMid * 0.6 * waveRead(tWave1, p.xz * 2.6, ${WAVE_TILES[1].toFixed(1)}, waveLevel(covers * 2.6, ${WAVE_TILES[1].toFixed(1)}));
    if (keepFine > 0.0) ripple += keepFine * 0.6 * waveRead(tWave0, p.xz * 0.6, ${WAVE_TILES[0].toFixed(1)}, waveLevel(covers * 0.6, ${WAVE_TILES[0].toFixed(1)}));
    ripple *= 0.075 * (0.12 + 0.88 * patches);
    // The face of a wave that looks at the lit cliffs takes their light, the face that looks away takes the dark of the east:
    // a crest is a bright line toward the sun with a dark one behind it.
    vec2 toSun = vec2(-0.9, 0.44);
    float crestLit = dot(slope, toSun);
    float rippleLit = dot(ripple, toSun);
    float face = clamp(20.0 * crestLit + 4.0 * rippleLit, -1.0, 1.0);
    c += uSunColour * vec3(0.0026, 0.0026, 0.003) * max(face, 0.0) * downward;
    c *= 1.0 - 0.4 * max(-face, 0.0) * downward;
    vec3 pale = skyIrradiance(vec3(0.0, 1.0, 0.0)) * (0.8 / 3.14159);
    // Where the wind has roughened it the water gives back more of the low sky and is paler for it, as a whole.
    float clump = vnoise(p.xz / 6.3 + vec2(uTime * 0.17, -uTime * 0.11));
    c = mix(c, pale, 0.05 * patches * (0.7 + 0.6 * clump) * downward);
    // The low sun itself is thrown only from the side of the frame that looks toward it: a path of small hard glints, no two alike, that thins to nothing away from it.
    float sunward = dot(-v.xz, toSun) / max(v.y, 0.3);
    float across = dot(-v.xz, vec2(toSun.y, -toSun.x)) / max(v.y, 0.3);
    float path = smoothstep(0.08, 0.7, sunward + 0.3 * (lanes - 0.5)) * exp(-across * across / 0.12);
    float steep = rippleLit * (0.15 + 1.5 * clump) + 3.0 * max(crestLit, 0.0);
    // Where the ripple is too fine for the pixels its glints are still there, as few and as uneven: they are drawn no smaller than the pixels can hold.
    if (keepMid < 1.0 && path > 0.0) steep += 0.3 * (1.0 - keepMid) * (0.12 + 0.88 * patches) * max(vnoise(p.xz / (2.4 * covers) + vec2(uTime * 0.9, -uTime * 0.7)) - 0.45, 0.0) * (0.15 + 1.5 * clump);
    float thrown = path * smoothstep(0.09, 0.22, steep * (0.4 + 0.9 * path));
    c += (0.5 * pale + uSunColour * 0.012) * thrown * thrown * downward;
    // Air comes up from what went down: a tight knot of froth that boils on the surface, spreads, thins and is gone. No two are alike and none is round.
    vec2 knotAt = p.xz / 34.0;
    vec2 knot = floor(knotAt);
    vec2 rnd = hash22(knot);
    if (rnd.x < 0.85 - r / 150.0) {
      float age = fract(uTime * (0.16 + 0.1 * rnd.y) + rnd.x * 17.0);
      vec2 dk = (knotAt - knot - 0.3 - 0.4 * rnd) * 34.0;
      float reach = 1.2 + 5.0 * age;
      float m = length(dk) + 0.9 * reach * (vnoise(dk * 0.45 + rnd * 40.0) - 0.5);
      if (m < reach) {
        // The froth is drawn no finer than the pixels can hold.
        float grain = max(0.28, 2.2 * covers);
        float froth = smoothstep(0.52, 0.74, vnoise(p.xz / grain + rnd * 91.0 + vec2(uTime * 0.6, 0.0)));
        float boil = froth * smoothstep(reach, 0.3 * reach, m) * smoothstep(0.0, 0.08, age) * (1.0 - age) * (1.0 - age);
        c = mix(c, pale * 0.9, min(0.85 * boil, 1.0) * downward);
      }
    }
  }
#endif

  gl_FragColor = vec4(rigOut(c), 1.0);
  // The water ends where the picture of the far world stands on it. It ends here, at the foot of main, and not at its head: a pixel that
  // had left would leave the three beside it measuring themselves against nothing.
  if (uPlateTone.w > 0.5 && length(p.xz - uPlateAt.xz) > uPlateAt.w) discard;
}`;

// The renderer shades four pixels together and works out both sides of every branch for all four: what a branch leaves out costs as much
// as what it lets in. So whatever a whole frame has no use for (the looks of a low eye seen from the rim, the water from over its centre
// before the camera leaves, rings where nothing drinks) is left out of the program itself, by these names. Each is told from the frame
// alone, by the same test the shader would have made of its uniforms, so the picture is the same picture.
function variantOf(eyeHeight: number, plate: number, leaving: boolean, climbing: boolean, swell: boolean, lapping: boolean, mirrored: boolean, ruffled: boolean, edge: boolean, shingle: boolean, dome = 0, wake = false, opening = false): Record<string, number> {
  const rim = eyeHeight <= 8 ? 0 : eyeHeight >= 40 ? 2 : 1;
  return {
    // rimEye: 0 where it is nothing, 2 where it is all, 1 between.
    EYE_RIM: rim,
    // 2 under 12 m (the shingle under the water told stone by stone), 1 under 20 m (the crust read twice), else 0.
    EYE_NEAR: eyeHeight < 12 ? 2 : eyeHeight < 20 ? 1 : 0,
    // How many looks the mirror is read with where waves too fine for the pixels lie on it.
    EYE_LOOKS: eyeHeight >= 24 || plate >= 1.5 ? 1 : climbing || leaving ? 2 : 3,
    EYE_LEAVE: leaving ? 1 : 0,
    EYE_SWELL: swell ? 1 : 0,
    EYE_LAPS: lapping ? 1 : 0,
    EYE_MIRRORED: mirrored ? 1 : 0,
    EYE_RUFFLED: ruffled ? 1 : 0,
    EYE_EDGE: edge ? 1 : 0,
    EYE_OPEN: opening ? 1 : 0,
    // The shore's stones gone on under the water, each with its height: only the shot that stands on the shore can tell them.
    EYE_SHINGLE: shingle ? 1 : 0,
    // What only one shot or one height of the swell has, by the test the shader itself makes of its uniforms: the two faces of a ring
    // (uWake), the gold streaks under the long lens (uPlateTone.w over 1.5), the pale shape under the swell and its trail (uDome.x over
    // 1.5, under which both are 0) and the crest of the swell (uDome.x over 2.5, under which it is 0).
    EYE_WAKE: wake ? 1 : 0,
    EYE_LONG: plate > 1.5 ? 1 : 0,
    EYE_PALE: dome > 1.5 ? 1 : 0,
    EYE_CREST: dome > 2.5 ? 1 : 0,
  };
}

function surfaceGeometry(): THREE.BufferGeometry {
  const COLS = 256;
  const radii: number[] = [];
  for (let r = 1; r < 72; r += 1.5) radii.push(r);
  for (let r = 72; r < 4200; r *= 1.07) radii.push(r);
  radii.push(4200);
  const R = radii.length;
  const positions = new Float32Array((COLS * R + 1) * 3);
  for (let i = 0; i < COLS; i++) {
    const a = (i / COLS) * Math.PI * 2;
    for (let j = 0; j < R; j++) {
      const o = (i * R + j) * 3;
      positions[o] = Math.sin(a) * (radii[j] as number);
      positions[o + 1] = 0;
      positions[o + 2] = -Math.cos(a) * (radii[j] as number);
    }
  }
  const index: number[] = [];
  for (let i = 0; i < COLS; i++) {
    const k = (i + 1) % COLS;
    for (let j = 0; j < R - 1; j++) {
      const a = i * R + j;
      const b = k * R + j;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
    index.push(COLS * R, k * R, i * R);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setIndex(index);
  return g;
}

/** The lip of the shaft all round, metres from the centre, by bearing: the bed in the shader and the lip of the land are the same line. */
function lipTexture(): THREE.DataTexture {
  const N = 4096;
  const data = new Uint16Array(N * 4);
  for (let i = 0; i < N; i++) {
    const a = ((i + 0.5) / N) * Math.PI * 2;
    const b = a / DEG;
    data[i * 4] = THREE.DataUtils.toHalfFloat(lipAt(a));
    // The same lip without the tongue that stands out beside the edge shot: drawn in for the wide shot, that tongue would be a step in the pool.
    data[i * 4 + 1] = THREE.DataUtils.toHalfFloat(lipAt(a) + 34 * smooth(LIP_BAY - 1.2, LIP_BAY + 2.6, b) * (1 - smooth(LIP_BAY + 5.5, LIP_BAY + 9.5, b)));
  }
  const t = new THREE.DataTexture(data, N, 1, THREE.RGBAFormat, THREE.HalfFloatType);
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Waves of these lengths (metres) as the shader wants them: turns a metre, turns a second, the speed the train travels at, the slope. */
function ringsOf(lengths: number[], slopes: number[], pace: number): THREE.Vector4[] {
  return lengths.map((length, i) => {
    const k = (2 * Math.PI) / length;
    const omega = Math.sqrt(9.81 * k + 7.4e-5 * k * k * k);
    return new THREE.Vector4(k, omega, (omega / k) * pace, slopes[i] as number);
  });
}

export function create(ctx: Context): Piece {
  const rig = ctx.rig.uniforms;
  const mirror = createMirror();
  const lip = lipTexture();
  const waveSeed = ctx.rng('waves');
  const waves = createWaves(() => waveSeed.next());
  const seep = createSeep();
  const bed = bedUniforms(ctx, lip);
  const laps = Array.from({ length: LAPS }, () => new THREE.Vector4(0, 0, 0, 0));
  const dome = new THREE.Vector4(0, 60, 0, 0);
  const centre = new THREE.Vector4(-100, 0, 0, 0);
  const lapZone = new THREE.Vector4();
  const leave = new THREE.Vector4(0, 0, 0, 0);
  const lapRingsNear = ringsOf([0.28, 0.5, 0.9], [0.03, 0.035, 0.03], 0.75);
  // Forty metres off and a metre up, a ring shorter than a metre is finer than any frame holds along the look: what is seen round the legs
  // of what stands beyond the mats are the longer waves it sends.
  const lapRingsFar = ringsOf([1.1, 1.9, 3.1], [0.03, 0.035, 0.03], 0.75);
  // From the rim a ring is told only if it is some metres from crest to crest, and a ring round a leg only if it is a metre or more.
  const ringsRim = ringsOf([9, 14, 22, 34, 60, 110], [0.018, 0.018, 0.017, 0.015, 0.012, 0.012], 1);
  // From the shore the drinkers stand ten metres off: their rings are told a size up, steeper, and run further.
  const lapRingsShore = ringsOf([0.5, 0.9, 1.6], [0.055, 0.055, 0.045], 0.75);
  const lapRingsRim = ringsOf([2.2, 3.6, 5.8], [0.15, 0.16, 0.14], 0.75);
  const ringsLake = ringsOf([3.2, 6, 11, 21, 48, 97], [0.013, 0.012, 0.011, 0.011, 0.012, 0.012], 1);
  // Under the long lens of the climb the short lengths are finer than its pixels: the train is of longer ones.
  const ringsClimb = ringsOf([5, 8, 13, 21, 40, 80], [0.012, 0.012, 0.012, 0.011, 0.006, 0.004], 1);
  const material = new THREE.ShaderMaterial({
    defines: variantOf(0, 0, false, false, false, false, false, false, false, false),
    uniforms: {
      ...rig,
      ...bed,
      ...mirror.uniforms,
      uMirrorOn: { value: 0 },
      uLens: { value: 1 },
      uLap: { value: laps },
      uLapCount: { value: 0 },
      uMirror: { value: new THREE.Vector4(1, 1, 1, 1) },
      uRuffle: { value: 0 },
      uMirrorSpan: { value: new THREE.Vector4(12, 90, 1e6, 2e6) },
      uDome: { value: dome },
      uSwellProfile: { value: 0 },
      uRiser: { value: RISERS.map((q) => new THREE.Vector3(q[0], q[1], q[3])) },
      uCentre: { value: centre },
      uLapZone: { value: lapZone },
      uLeave: { value: leave },
      ...waves.uniforms,
      ...seep.uniforms,
      uBreath: { value: new THREE.Vector4(0.0012, 0.0022, 0.004, 0) },
      uRing: { value: ringsLake },
      uRiserRing: { value: ringsOf([1.1, 2.0, 3.6], [0.03, 0.03, 0.025], 0.8) },
      uLapRing: { value: lapRingsNear },
      uLapReach: { value: 1 },
      uRise: { value: ctx.events.rise },
      uRingsOn: { value: 1 },
      uWake: { value: 0 },
      uClear: { value: 0.55 },
      uDeepTone: { value: new THREE.Vector3(0, 1, 0) },
      uDeepMirror: { value: new THREE.Vector4(0.03, 28, 120, 1) },
    },
    vertexShader: WATER_VERTEX,
    fragmentShader: WATER_FRAGMENT,
  });
  material.userData.depthFragment = /* glsl */ `
varying vec3 vWorld;
uniform vec4 uPlateTone;
uniform vec4 uPlateAt;
void main() {
  if (uPlateTone.w > 0.5 && length(vWorld.xz - uPlateAt.xz) > uPlateAt.w) discard;
  gl_FragColor = vec4(0.0);
}`;
  const surface = new THREE.Mesh(surfaceGeometry(), material);
  surface.frustumCulled = false;
  ctx.scene.add(ctx.parts.built('lake', surface));
  for (const name of ['shallows', 'shaft', 'mats']) ctx.parts.effect(name, 'built');

  const spike = new THREE.CylinderGeometry(0.2, 0.42, 1, 7, 8, false);
  const risers = new THREE.InstancedMesh(
    spike,
    new THREE.ShaderMaterial({ uniforms: { ...rig, uStood: { value: 1 } }, vertexShader: RISER_VERTEX, fragmentShader: RISER_FRAGMENT, side: THREE.DoubleSide }),
    RISERS.length,
  );
  (risers.material as THREE.ShaderMaterial).userData.depthFragment = /* glsl */ `
varying vec3 vWorld;
void main() {
  if (vWorld.y < 0.0) discard;
  gl_FragColor = vec4(0.0);
}`;
  spike.setAttribute('aRiser', new THREE.InstancedBufferAttribute(new Float32Array(RISERS.flat()), 4));
  risers.frustumCulled = false;
  ctx.scene.add(ctx.parts.built('riser', risers));
  ctx.reflected.push(risers);

  let onShore = false;
  let opening = false;
  const rise = ctx.events.rise;
  const end = ctx.events.end;
  const hidden: THREE.Object3D[] = [];

  return {
    setTime: (t) => {
      waves.setTime(t);
      onShore = during('eye-04');
      opening = during('eye-01');
      if (opening) seep.setTime(t);
      const swell = smooth(rise - 1.9, rise - 0.1, t) * (1 - smooth(rise + 1.0, rise + 3.2, t));
      // The centre is never still: a low hump of water that breathes, and at the crest of the place it stands up.
      const overIt = during('eye-05') ? smooth(rise + LEAVE_FROM, rise + LEAVE_FROM + 1.2, t) : 0;
      dome.x = (1.0 + 0.3 * Math.sin(t * 0.8) + 0.15 * Math.sin(t * 1.9 + 1)) * (1 - 0.8 * overIt) + 7.0 * swell * (1 + 0.05 * Math.sin(t * 2.3));
      dome.z = t;
      (material.uniforms.uSwellProfile as THREE.IUniform<number>).value = during('eye-05') ? 1 : 0;
      // The water round it is churned as it comes up, while it stands, and most as it goes down; then that dies in a few seconds.
      dome.w = Math.max(0.12, smooth(rise - 1.9, rise - 0.6, t) * (0.7 + 0.5 * smooth(rise + 1.0, rise + 2.2, t)) * (1 - smooth(rise + 3.0, rise + 7.5, t)));
      // Staged for the wide shot: the lip is drawn 270 m nearer the centre at the sides, so that the dark of the deep is an oval the frame holds whole.
      (material.uniforms.uLipIn as THREE.IUniform<number>).value = opening ? 270 : 0;
      const mirrorTone = material.uniforms.uMirror as THREE.IUniform<THREE.Vector4>;
      if (during('eye-04')) mirrorTone.value.set(0.46, 0.68, 0.98, 0.3);
      else if (during('eye-05')) mirrorTone.value.set(0.76, 0.78, 0.8, 1);
      // Over the mats the far water is the pool: ruffled, it holds the high sky and the wall's shade more than the wall's gold, and is dark and blue.
      // It comes on where the mats end, a few metres out, and against the far shore the wall is given back as it is.
      else if (during('eye-02')) mirrorTone.value.set(0.06, 0.14, 0.3, 0.8);
      else if (during('eye-03')) mirrorTone.value.set(0.4, 0.43, 0.5, 0.8);
      else mirrorTone.value.set(1, 1, 1, 1);
      (material.uniforms.uRuffle as THREE.IUniform<number>).value = during('eye-02') ? 0.0009 : 0;
      const span = material.uniforms.uMirrorSpan as THREE.IUniform<THREE.Vector4>;
      if (during('eye-02')) span.value.set(4, 16, 90, 300);
      else if (during('eye-04')) span.value.set(3, 26, 1e6, 2e6);
      // Beside the edge the water over the shelf is in the wall's shade for a way out, and under the far wall it is given back as it is.
      else if (during('eye-03')) span.value.set(4, 22, 380, 900);
      else span.value.set(12, 90, 1e6, 2e6);
      // Beside the edge the wall is near enough to be rock (EYE_EDGE), and it falls more steeply than the wide shot draws it.
      (material.uniforms.uWallFall as THREE.IUniform<number>).value = during('eye-03') ? 1.2 : 1;
      ((risers.material as THREE.ShaderMaterial).uniforms.uStood as THREE.IUniform<number>).value = during('eye-04') || during('eye-05') ? 1 : 0;
      if (during('eye-03')) (material.uniforms.uDeepTone as THREE.IUniform<THREE.Vector3>).value.set(0.6, 0.9, 0);
      else (material.uniforms.uDeepTone as THREE.IUniform<THREE.Vector3>).value.set(0, 1, 0);
      // At the edge the deep has a skin: the eye goes into it near by the angle of the look alone, and further out it is a mirror.
      if (during('eye-03')) (material.uniforms.uDeepMirror as THREE.IUniform<THREE.Vector4>).value.set(0.1, 7, 34, 0.2);
      else (material.uniforms.uDeepMirror as THREE.IUniform<THREE.Vector4>).value.set(0.03, 28, 120, 1);
      centre.x = t - rise;
      // Under the long lens the water round the swell is ringed by its breathing, as far as the eye goes; from over it the rings are few and broken.
      const over = during('eye-05') ? smooth(rise + LEAVE_FROM, rise + LEAVE_FROM + 1.2, t) : 0;
      centre.y = during('eye-05') ? 3.2 - 2.7 * over : 1;
      centre.z = during('eye-05') ? 0.25 * (1 - over) : 0;
      centre.w = during('eye-05') ? 1.6 * (1 - over) : 0;
      (material.uniforms.uRing as THREE.IUniform<THREE.Vector4[]>).value = during('eye-05') ? ringsClimb : during('eye-01') ? ringsRim : ringsLake;
      (material.uniforms.uLapRing as THREE.IUniform<THREE.Vector4[]>).value = during('eye-01') ? lapRingsRim : during('eye-02') ? lapRingsFar : during('eye-04') ? lapRingsShore : lapRingsNear;
      (material.uniforms.uLapReach as THREE.IUniform<number>).value = during('eye-01') ? 2.2 : during('eye-04') ? 1.7 : 1;
      (material.uniforms.uWake as THREE.IUniform<number>).value = during('eye-05') ? 0.9 : 0;
      // The camera leaves: from the frame it begins to look down, the water is drawn as it is from over it.
      leave.set(during('eye-05') ? smooth(rise + LEAVE_FROM, rise + LEAVE_FROM + 1.2, t) : 0, t - (rise + 1.0), during('eye-05') ? 0 : 0, 0);
      laps.forEach((lap, i) => {
        const from = ctx.laps[i];
        if (from) lap.set(from.x, from.z, from.offset, from.strength);
        else lap.set(0, 0, 0, 0);
      });
      // Only the rings that are there are counted over: they fill the list from its head.
      let count = 0;
      laps.forEach((lap, i) => {
        if (lap.w > 0) count = i + 1;
      });
      (material.uniforms.uLapCount as THREE.IUniform<number>).value = count;
      let midX = 0;
      let midZ = 0;
      let live = 0;
      for (const lap of laps) {
        if (lap.w <= 0) continue;
        midX += lap.x;
        midZ += lap.y;
        live++;
      }
      midX /= Math.max(live, 1);
      midZ /= Math.max(live, 1);
      let far = 0;
      let nearest = 1e6;
      for (const lap of laps) {
        if (lap.w <= 0) continue;
        far = Math.max(far, Math.hypot(lap.x - midX, lap.y - midZ));
        nearest = Math.min(nearest, Math.hypot(lap.x, lap.y));
      }
      const reach = onShore ? 4 : 14;
      lapZone.set(midX, midZ, far + reach, nearest - reach);
    },
    beforeSample: (renderer, camera) => {
      const variant = variantOf(
        camera.position.y,
        (material.uniforms.uPlateTone as THREE.IUniform<THREE.Vector4>).value.w,
        leave.x > 0,
        centre.w > 0,
        dome.x > 1.8,
        (material.uniforms.uLapCount as THREE.IUniform<number>).value > 0,
        ctx.reflected.length > 0 && camera.position.y < 60,
        (material.uniforms.uRuffle as THREE.IUniform<number>).value > 0,
        (material.uniforms.uWallFall as THREE.IUniform<number>).value > 1,
        onShore,
        dome.x,
        (material.uniforms.uWake as THREE.IUniform<number>).value > 0,
        opening,
      );
      // And what the picture hung in this frame never asks of the far world.
      Object.assign(variant, farNames(material.uniforms));
      if (Object.entries(variant).some(([name, value]) => (material.defines as Record<string, number>)[name] !== value)) {
        material.defines = variant;
        material.needsUpdate = true;
      }
      const reflected = ctx.reflected;
      const on = reflected.length > 0 && camera.position.y < 60;
      (material.uniforms.uMirrorOn as THREE.IUniform<number>).value = on ? 1 : 0;
      if (!on) return;
      (material.uniforms.uLens as THREE.IUniform<number>).value = camera.projectionMatrix.elements[5] as number;
      // Only what stands in or at the water is drawn into the mirror: the far world the water takes from the rig.
      hidden.length = 0;
      for (const o of ctx.scene.children) if (!reflected.includes(o)) hidden.push(o);
      mirror.render(renderer, ctx.scene, camera, hidden);
    },
    resize: (width, height) => mirror.resize(width, height),
    dispose: () => {
      mirror.dispose();
      waves.dispose();
      lip.dispose();
      surface.geometry.dispose();
      material.dispose();
      spike.dispose();
      (risers.material as THREE.ShaderMaterial).dispose();
    },
  };
}
