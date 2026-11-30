// The drinkers: tall lean grazers at the water. Each is a body of its own build (body.data.ts: one computed surface, skinned to 26 bones),
// posed from its hooves up in herd.ts and skeleton.ts and drawn with the place's light. The near ones are the full body, the far herd a thinned one.
import * as THREE from 'three';
import { FPS } from '../../../config';
import { secondsInPlace, shotById } from '../../../film/cut';
import { shoreOf } from '../layout';
import { landHeight } from '../land/height';
import type { Context, Piece } from '../shared/context';
import { NOISE_GLSL, RIG_GLSL } from '../shared/glsl';
import { during } from '../shared/anchors';
import { FAR_DATA, LEVELS, MID_DATA } from './body.data';
import { createCards } from './cards';
import { createDrips, fallen } from './drips';
import { CLOSE_COUNT, footfalls, herd, standPose, wadeOf, type Drinker } from './herd';
import { hindFlex, leadHock } from './leadHock';
import { neckFlex, shoreNeck } from './neckMesh';
import { rearMesh } from './rearMesh';
import { poseFor as reachedPose, solvePose } from './shorePose';
import { bakeShoreContacts, makeLipSlice, MUZZLE, shinAtSurface, shoreContactStrength, shoreLipStrength } from './shoreWater';
import { BONES, solve, standing, type Pose, type Solved } from './skeleton';
import { seatSoles, soleFloor, soleFootprints, solePoints, wideFitted } from './wideContact';

export const PARTS: readonly string[] = ['drinkers'];

const VERTEX = /* glsl */ `
attribute vec4 aBones;
attribute vec4 aWeights;
attribute vec2 aShade;
#ifdef MATS_FOLDS
attribute vec3 aMatsNormal;
attribute vec2 aMatsShade;
varying float vMatsBlend;
#endif
#ifdef LEAD_HOCK
attribute vec3 aHockShift;
attribute vec3 aHockTurn;
#endif
uniform vec4 uBones[${BONES * 3}];
uniform vec4 uOwn;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vRest;
varying vec3 vRestNormal;
varying vec2 vShade;
void main() {
  vec4 p = vec4(position, 1.0);
#ifndef BACK
  // The head was made a wedge. It is a skull and a muzzle: full over the braincase, drawn in behind the jaw, and a blunt tube to the lips.
  float headed = 0.0;
  for (int k = 0; k < 4; k++) headed += abs(aBones[k] - 7.0) < 0.5 ? aWeights[k] : 0.0;
  vec3 fromSkull = position - vec3(${MUZZLE.origin[0].toFixed(1)}, ${MUZZLE.origin[1]}, ${MUZZLE.origin[2]});
  vec3 muzzleWay = vec3(${MUZZLE.axis[0].toFixed(1)}, ${MUZZLE.axis[1]}, ${MUZZLE.axis[2]});
  float h = dot(fromSkull, muzzleWay) / ${MUZZLE.length};
  float girthAt = 1.0 + 0.24 * exp(-pow((h - 0.12) / 0.24, 2.0)) - 0.08 * exp(-pow((h - 0.5) / 0.2, 2.0)) + 0.22 * smoothstep(0.6, 1.0, h);
  p.xyz += headed * ((girthAt - 1.0) * (fromSkull - muzzleWay * dot(fromSkull, muzzleWay)) + muzzleWay * (${MUZZLE.forward} * smoothstep(0.25, 1.0, h)));
  vec3 fromBlade = (vec3(abs(position.x), position.yz) - vec3(0.25, 2.3, 0.7)) / vec3(0.14, 0.14, 0.24);
  vec3 fromHip = (vec3(abs(position.x), position.yz) - vec3(0.215, 2.25, -0.6)) / vec3(0.13, 0.1, 0.19);
  float blade = step(0.01, uOwn.w) * exp(-dot(fromBlade, fromBlade));
  float hipPoint = step(0.01, uOwn.w) * exp(-dot(fromHip, fromHip));
  p.y -= 0.12 * blade + 0.04 * hipPoint;
#ifdef MATS_FOLDS
  // Keep all positions and the wet cap stock. Only the shaft takes the cleared surface normal.
  float neckAt = dot(position - vec3(0.0, 2.02, 0.95), vec3(0.0, 0.9407, 0.3393));
  float matsBlend = (1.0 - smoothstep(1.34, 1.58, neckAt)) * (1.0 - smoothstep(0.24, 0.69, headed));
  vec3 matsForm = mix(normal, aMatsNormal, matsBlend);
  vec3 made = normalize(mix(matsForm, vec3(0.45 * sign(position.x), 0.89, 0.0), 0.85 * max(blade, hipPoint)));
#else
  vec3 made = normalize(mix(normal, vec3(0.45 * sign(position.x), 0.89, 0.0), 0.85 * max(blade, hipPoint)));
#endif
#else
  // The final shot's loft and normals are fitted together on the rest mesh.
  vec3 made = normalize(normal);
#endif
#ifdef LEAD_HOCK
  if (cameraPosition.y >= 0.0 && dot(aHockShift, aHockShift) > 0.0) {
    p.xyz += aHockShift;
    made = normalize(made + aHockTurn);
  }
#endif
  vec3 world = vec3(0.0);
  vec3 n = vec3(0.0);
  for (int k = 0; k < 4; k++) {
    float w = aWeights[k];
    int b = int(aBones[k] + 0.5) * 3;
    world += w * vec3(dot(uBones[b], p), dot(uBones[b + 1], p), dot(uBones[b + 2], p));
    n += w * vec3(dot(uBones[b].xyz, made), dot(uBones[b + 1].xyz, made), dot(uBones[b + 2].xyz, made));
  }
  vWorld = world;
  vNormal = normalize(n);
  vRest = position;
#ifdef LEAD_HOCK
  vRestNormal = normal + aHockTurn;
#elif defined(MATS_FOLDS)
  vRestNormal = matsForm;
#else
  vRestNormal = normal;
#endif
#ifdef MATS_FOLDS
  vMatsBlend = matsBlend;
  vShade = vec2(aShade.x, mix(aShade.y, aMatsShade.y, matsBlend));
#else
  vShade = aShade;
#endif
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const FRAGMENT = /* glsl */ `
// x its own number, y its size, z the level of its feet, w how much of the sun the ground behind it keeps off it.
uniform vec4 uOwn;
// x how far its head is up, y how much of the low sun still reaches its back where the ground it stands on is in shade.
uniform vec3 uPose;
#if defined(SHORE_HIDE) || defined(BACK)
// Each component is the bend between the live neck joints.
uniform vec4 uFlex;
#endif
#ifdef LEAD_HOCK
// Flexion and water access for the positive and negative hind legs, respectively.
uniform vec4 uHind;
#endif
// The tone of its hide: the herd is of three.
uniform vec3 uTone;
// x 1 for one a close shot is about, y the seconds of the place.
uniform vec2 uKin;
// The hide sheet: rgb its colour, a its relief.
uniform sampler2D tHide;
// The broad sheet: the loose folds, the scars and the dirt.
uniform sampler2D tFolds;
// Its slope, baked: red along the sheet, green down it, 0.5 level.
uniform sampler2D tSlope;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vRest;
varying vec3 vRestNormal;
varying vec2 vShade;
#ifdef MATS_FOLDS
varying float vMatsBlend;
#endif
${NOISE_GLSL}
${RIG_GLSL}
// The sheet laid on the body as it was made, from the two sides that face a point best, so it neither swims nor stretches as the animal moves.
vec4 hideAt(vec3 p, vec3 dx, vec3 dy, ivec3 ma, ivec3 me, vec2 w) {
  vec4 a = textureGrad(tHide, vec2(p[ma.y], p[ma.z]), vec2(dx[ma.y], dx[ma.z]), vec2(dy[ma.y], dy[ma.z]));
  if (w.y > 0.04) a = a * w.x + textureGrad(tHide, vec2(p[me.y], p[me.z]), vec2(dx[me.y], dx[me.z]), vec2(dy[me.y], dy[me.z])) * w.y;
  return a;
}
// The broad sheet on one face of the body. Its folds run across the sheet: on the trunk they are laid to hang down the flank and run on over
// the back, on the neck and the legs to ring the limb.
vec2 faceUv(vec3 p, int axis, bool across) {
  return (axis == 0 ? (across ? p.zy : p.yz) : axis == 1 ? p.xz : p.xy) * vec2(0.4545, 0.606);
}
vec3 foldsOn(vec3 p, vec3 dx, vec3 dy, int a, int b, vec2 w, bool across) {
  // Where one side faces the point almost alone, it alone is read.
  vec3 c = textureGrad(tFolds, faceUv(p, a, across), faceUv(dx, a, across), faceUv(dy, a, across)).rgb;
  if (w.y > 0.04) c = c * w.x + textureGrad(tFolds, faceUv(p, b, across), faceUv(dx, b, across), faceUv(dy, b, across)).rgb * w.y;
  return c;
}
vec3 foldsAt(vec3 p, vec3 dx, vec3 dy, int a, int b, vec2 w, float limb) {
  vec3 c = vec3(0.0);
  if (limb < 0.98) c += (1.0 - limb) * foldsOn(p, dx, dy, a, b, w, false);
  if (limb > 0.02) c += limb * foldsOn(p, dx, dy, a, b, w, true);
  return c;
}
// Two places of the sheet, one over the other in patches; 1 is the sheet's own mean.
vec3 wornAt(vec3 p, vec3 dx, vec3 dy, int a, int b, vec2 w, float limb, float which) {
  vec3 c = vec3(0.0);
  if (which < 0.98) c += (1.0 - which) * foldsAt(p, dx, dy, a, b, w, limb);
  if (which > 0.02) c += which * foldsAt(p * 0.83 + vec3(5.3, 2.9, 7.7), dx * 0.83, dy * 0.83, a, b, w, limb);
  return c / vec3(0.4982, 0.3117, 0.2376);
}
// The slope of the folds across the screen, by the chain rule from the baked slope: no slope is ever taken across the screen from a value read
// under a branch, which the software renderer does not repeat. rx and ry are the body's own step across one pixel.
vec2 slopeOn(vec3 p, vec3 rx, vec3 ry, int a, int b, vec2 w, bool across) {
  vec2 ga = (textureGrad(tSlope, faceUv(p, a, across), faceUv(rx, a, across), faceUv(ry, a, across)).rg - 0.5) * vec2(120.67, -90.5);
  vec2 c = vec2(dot(ga, faceUv(rx, a, across)), dot(ga, faceUv(ry, a, across)));
  if (w.y > 0.04) {
    vec2 gb = (textureGrad(tSlope, faceUv(p, b, across), faceUv(rx, b, across), faceUv(ry, b, across)).rg - 0.5) * vec2(120.67, -90.5);
    c = w.x * c + w.y * vec2(dot(gb, faceUv(rx, b, across)), dot(gb, faceUv(ry, b, across)));
  }
  return c;
}
vec2 slopeAt(vec3 p, vec3 rx, vec3 ry, int a, int b, vec2 w, float limb) {
  vec2 c = vec2(0.0);
  if (limb < 0.98) c += (1.0 - limb) * slopeOn(p, rx, ry, a, b, w, false);
  if (limb > 0.02) c += limb * slopeOn(p, rx, ry, a, b, w, true);
  return c;
}
vec2 leanAt(vec3 p, vec3 rx, vec3 ry, int a, int b, vec2 w, float limb, float which) {
  vec2 c = vec2(0.0);
  if (which < 0.98) c += (1.0 - which) * slopeAt(p, rx, ry, a, b, w, limb);
  if (which > 0.02) c += which * slopeAt(p * 0.83 + vec3(5.3, 2.9, 7.7), rx * 0.83, ry * 0.83, a, b, w, limb);
  return c;
}
// Noise in the body as it was made: it lies the same on the back, the flank and the rump, and goes with the hide as the animal moves.
float n3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash13(i), hash13(i + vec3(1.0, 0.0, 0.0)), u.x), mix(hash13(i + vec3(0.0, 1.0, 0.0)), hash13(i + vec3(1.0, 1.0, 0.0)), u.x), u.y),
    mix(mix(hash13(i + vec3(0.0, 0.0, 1.0)), hash13(i + vec3(1.0, 0.0, 1.0)), u.x), mix(hash13(i + vec3(0.0, 1.0, 1.0)), hash13(i + vec3(1.0, 1.0, 1.0)), u.x), u.y),
    u.z);
}
// One family of creases: 0 in the crease, 1 on the skin between two. u counts the creases; soft is how many of them one pixel holds.
float crease(float u, float soft) {
  float s = abs(fract(u) - 0.5) * 2.0;
  return mix(smoothstep(0.0, 0.34, s), 0.85, smoothstep(0.2, 0.55, soft));
}
#ifdef MATS_FOLDS
float matsPocket(float along, float across, vec2 span, vec3 trace) {
  float u = (across - span.x) / (span.y - span.x);
  float taper = smoothstep(0.0, 0.32, u) * (1.0 - smoothstep(0.61, 1.0, u));
  float bend = clamp(u, 0.0, 1.0) - 0.44;
  float away = (along - trace.x - trace.y * bend - 0.12 * bend * bend) / (trace.z * mix(0.46, 1.0, taper));
  return taper * exp(-away * away);
}
#endif
#if defined(SHORE_HIDE) || defined(BACK)
float shallowFold(float away) { return exp(-away * away); }
#endif
#ifdef BACK
float coatResolve(vec3 at) {
  float stepSize = max(length(dFdx(at)), length(dFdy(at)));
  return 1.0 - smoothstep(0.18, 0.65, stepSize);
}
#endif
void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(cameraPosition - vWorld);
  float own = uOwn.x;
  // Seen in the lake it is its tone and no more: the water breaks up the rest.
  bool mirrored = cameraPosition.y < 0.0;
  vec3 at = vRest + own * vec3(13.7, 9.1, 25.3);
  vec3 rn = normalize(vRestNormal);
  // The hide is pale and bare. Its tone drifts over the body: warmer where the skin is thin, greyer where it is thick.
  float drift = n3(at * 1.3);
  float blotch = 0.6 * n3(at * 3.1) + 0.4 * n3(at * 8.3);
  vec3 skin = mix(vec3(0.67, 0.615, 0.5), vec3(0.75, 0.705, 0.6), drift) * (0.92 + 0.16 * blotch);
  vec3 dpx = dFdx(vWorld);
  vec3 dpy = dFdy(vWorld);
  vec3 rx = dFdx(vRest);
  vec3 ry = dFdy(vRest);
  // The two under the last camera stand before its focus: what is fine in the hide is lost, as through a soft lens.
  float soft05 = 1.0 + 0.4 * step(0.01, uOwn.w);
  float px = (length(dpx) + length(dpy)) / uOwn.y;
  // Where on the body: along the neck from its root, down the legs, on the flanks of the trunk.
  float along = dot(vRest - vec3(0.0, 2.02, 0.95), vec3(0.0, 0.9407, 0.3393));
  float neck = smoothstep(0.08, 0.4, along) * smoothstep(0.55, 0.75, vRest.z + 0.35 * (vRest.y - 2.0));
  float leg = (1.0 - smoothstep(1.2, 1.5, vRest.y)) * (1.0 - neck);
  float trunk = (1.0 - neck) * (1.0 - leg);
  float flank = trunk * smoothstep(0.3, 0.75, abs(rn.x));
  // Rings where the hide gathers: round the root of the neck and at every joint of a leg. The ribs stand under the hide of the chest.
  float w1 = n3(at * 4.3);
  float w2 = n3(at * 11.0);
#ifdef SHORE_HIDE
  // The slack follows the throat toward the brisket. Creases taper out toward the crown rather than circling the neck.
  float throat = smoothstep(-0.42, 0.66, rn.z * 0.941 - rn.y * 0.339);
  float line = along + 0.066 * rn.x + 0.072 * throat * throat + 0.046 * (w1 - 0.5);
  float gathered = mix(0.63, 1.0, uFlex.x) * shallowFold((line - mix(0.49, 0.45, uFlex.x)) / 0.041)
    + mix(0.32, 0.85, uFlex.y) * shallowFold((line - 0.66 - 0.034 * rn.x) / 0.038)
    + mix(0.28, 0.68, uFlex.z) * shallowFold((line - 0.89 + 0.057 * rn.x) / 0.036)
    + mix(0.18, 0.47, uFlex.w) * shallowFold((line - 1.17) / 0.031) * smoothstep(-0.35, 0.47, rn.x);
  float creaseHold = 1.0 - smoothstep(0.005, 0.022, px);
  float rings = 1.0 - min(1.0, gathered * mix(0.13, 1.0, throat) * creaseHold);
  // Long, uneven grain over the newly smooth shaft, pinned to the same material point as the cap flexes.
  float shaft = neck * (1.0 - smoothstep(1.47, 1.76, along));
  float fibre = n3(vec3(at.x * 25.0, at.y * 7.0 + at.z * 2.55, at.z * 23.5 - at.y * 8.46));
  float grain = mix(0.5, fibre, 1.0 - smoothstep(0.009, 0.031, px));
  skin *= 1.0 + shaft * (0.14 * (w1 - 0.5) + 0.28 * (w2 - 0.5) + 0.19 * (grain - 0.5) + 0.08 * (0.5 - throat));
#elif defined(BACK)
  // Compression gathers low on the throat and sends short folds onto the dorsolateral planes. No fold closes around the neck.
  float front = 0.941 * rn.z - 0.339 * rn.y;
  float face = smoothstep(0.24, 0.78, -front);
  float lowerSide = smoothstep(-0.80, -0.42, rn.x) * (1.0 - smoothstep(0.10, 0.59, rn.x));
  float middleSide = smoothstep(-0.54, -0.19, rn.x) * (1.0 - smoothstep(0.26, 0.72, rn.x));
  float upperSide = smoothstep(-0.70, -0.33, rn.x) * (1.0 - smoothstep(0.02, 0.47, rn.x));
  float line = along + 0.053 * front * front + 0.044 * (w1 - 0.5);
  float lower = mix(0.42, 0.93, uFlex.x) * shallowFold((line - mix(0.73, 0.69, uFlex.x) + 0.14 * rn.x) / 0.046) * lowerSide;
  float middle = mix(0.58, 0.92, uFlex.y) * shallowFold((line - 0.95 - 0.125 * rn.x + 0.023 * w2) / 0.038) * middleSide;
  float upper = mix(0.28, 0.72, max(uFlex.z, 0.38 * uFlex.w)) * shallowFold((line - mix(1.26, 1.22, uFlex.z) + 0.08 * rn.x - 0.12 * rn.x * rn.x) / 0.034) * upperSide;
  float rearFold = clamp((lower + middle + upper) * face, 0.0, 1.0);
  float foldResolve = 1.0 - smoothstep(0.010, 0.032, px);
  float rings = 1.0 - rearFold * foldResolve;
  float headJoin = neck * smoothstep(1.29, 1.71, along);
  // On the shaft the short coat runs along the neck; on the cap it runs toward the muzzle. Filter both fields across their own footprint.
  float crosswise = 0.9407 * at.z - 0.3393 * at.y;
  vec3 hair = vec3(at.x * 30.0, (0.9407 * at.y + 0.3393 * at.z) * 8.0, crosswise * 27.0);
  vec3 crown = vec3(at.x * 31.0, (0.9942 * at.y + 0.1075 * at.z) * 32.0, at.z * 14.0);
  vec3 locks = vec3(at.x * 12.6, (0.9407 * at.y + 0.3393 * at.z) * 5.9, crosswise * 15.3);
  vec3 pores = at * 94.0 + 0.39 * w2;
  float shaftCoat = (n3(hair + 14.0) - 0.5) * neck * (1.0 - headJoin);
  float capCoat = (n3(crown + 9.0) - 0.5) * neck * headJoin;
  float pore = (n3(pores) - 0.5) * neck;
  float shaftResolve = coatResolve(hair);
  float capResolve = coatResolve(crown);
  float poreResolve = coatResolve(pores);
  float shortCoat = shaftResolve * shaftCoat + capResolve * capCoat;
  float coarseCoat = neck * (n3(locks + 31.0) - 0.5);
  float coarseResolve = coatResolve(locks);
  skin *= 1.0 + neck * (0.27 * (w2 - 0.5) + 0.19 * (w1 - 0.5) - (0.17 * rearFold + 0.075 * middle * face) * foldResolve) + 0.53 * coarseCoat * coarseResolve
    + 0.235 * shortCoat + 0.085 * pore * poreResolve;
#else
  float rings = crease(along * 19.0 + 2.6 * w1 + 0.7 * w2, 19.0 * px);
#endif
#ifdef MATS_FOLDS
  // Loose hide gathers into separate pockets along the inside of the bow, not rings all round the shaft.
  float centre = 0.16 * smoothstep(-0.02, 0.52, along) * (1.0 - smoothstep(0.82, 1.62, along));
  vec2 neckAcross = vec2(vRest.x, 0.9407 * (vRest.z - 0.95) - 0.3393 * (vRest.y - 2.02) - centre);
  vec2 neckArc = neckAcross / max(0.10, length(neckAcross));
  float matsLine = along + 0.021 * neckArc.x + 0.043 * (w1 - 0.5) + 0.010 * (w2 - 0.5);
  float matsShaft = neck * vMatsBlend;
  float matsGather = (1.0 - 0.55 * uPose.x) * (
    0.59 * matsPocket(matsLine, neckArc.y, vec2(-0.83, 0.96), vec3(0.34, -0.27, 0.034))
    + 1.00 * matsPocket(matsLine, neckArc.y, vec2(-0.88, 0.99), vec3(0.53, -0.38, 0.026))
    + 0.85 * matsPocket(matsLine, neckArc.y, vec2(-0.69, 0.94), vec3(0.73, -0.16, 0.024))
    + 0.72 * matsPocket(matsLine, neckArc.y, vec2(-0.79, 0.78), vec3(1.01, -0.28, 0.028))
    + 0.51 * matsPocket(matsLine, neckArc.y, vec2(-0.47, 0.86), vec3(1.28, -0.17, 0.026)));
  float matsResolve = 1.0 - smoothstep(0.007, 0.029, px);
  float matsValley = -0.0132 * matsShaft * matsGather;
  vec3 matsFibre = vec3(at.x * 22.0, (0.94 * at.y + 0.34 * at.z) * 7.0, (0.94 * at.z - 0.34 * at.y) * 21.0);
  float matsGrain = n3(matsFibre + 13.0) - 0.5;
  skin *= 1.0 + matsShaft * (matsResolve * (0.13 * matsGrain - 0.16 * matsGather) + 0.08 * (w1 - 0.5));
#endif
  float near = uKin.x;
  // The two under the last camera are seen from above and behind, a few paces off and out of focus: the bones and the ribs that mark a flank
  // seen side on would stand on a back as knobs and ridges, and are let down.
  float under05 = step(0.01, uOwn.w);
  // Seen close, the hide of the neck is gathered all the way up it, not at its root alone.
  float root = 1.0 - smoothstep(0.2, 1.3 + 1.2 * near, along);
  float joint = exp(-pow((vRest.y - 0.78) / 0.17, 2.0)) + exp(-pow((vRest.y - 0.14) / 0.09, 2.0)) + 0.6 * exp(-pow((vRest.y - 1.36) / 0.14, 2.0));
  float legRings = crease(vRest.y * 46.0 + 3.0 * w1 + 1.2 * w2, 46.0 * px);
#ifdef LEAD_HOCK
  vec2 hind = mix(uHind.yw, uHind.xz, step(0.0, vRest.x));
  float hock = smoothstep(0.10, 0.155, abs(vRest.x)) * (1.0 - smoothstep(-0.76, -0.63, vRest.z))
    * smoothstep(0.17, 0.29, vRest.y) * (1.0 - smoothstep(1.03, 1.24, vRest.y + 0.04 * (w1 - 0.5)));
  // The diagonal pockets gather as the joint closes. The lengthwise cord takes the load as the shank opens again.
  float outer = rn.x * sign(vRest.x);
  float way = vRest.y + 0.39 * (vRest.z + 1.08) + 0.030 * (w1 - 0.5);
  float crease0 = shallowFold((way - mix(0.770, 0.821, hind.x) + 0.032 * outer) / mix(0.024, 0.012, hind.x))
    * smoothstep(-0.62, 0.42, outer + 0.36 * rn.z);
  float crease1 = shallowFold((way - mix(0.876, 0.869, hind.x) - 0.039 * outer) / mix(0.025, 0.016, hind.x))
    * smoothstep(-0.31, 0.39, outer + 0.25 * rn.z) * (1.0 - smoothstep(0.67, 1.02, outer));
  float crease2 = shallowFold((way - mix(0.968, 0.929, hind.x) - 0.021 * outer) / 0.023) * smoothstep(-0.2, 0.67, outer);
  float wrap = mix(0.46, 1.0, hind.x) * (0.77 * crease0 + 0.63 * crease1 + 0.44 * crease2);
  float shaftY = vRest.y - 0.44;
  float cordWay = vRest.z + 1.056 + 0.19 * shaftY + 0.018 * (w1 - 0.5) - 0.013 * hind.x;
  float cordSpan = smoothstep(0.19, 0.36, vRest.y) * (1.0 - smoothstep(0.79, 1.04, vRest.y));
  float cord = cordSpan * (shallowFold(cordWay / 0.021) * smoothstep(-0.20, 0.62, outer)
    + 0.43 * shallowFold((cordWay - 0.047 + 0.025 * shaftY) / 0.019) * smoothstep(-0.66, 0.50, outer));
  float hockHeight = hock * (mix(0.0085, 0.0048, hind.x) * cord - 0.0125 * wrap + 0.0045 * (w2 - 0.5));
  float hockResolve = 1.0 - smoothstep(0.007, 0.024, px);
  // Silt keeps its place in the skin; free water is confined to the actual surface and the skin it can reach.
  float waterY = vWorld.y / uOwn.y;
  float hockWet = hind.y * (1.0 - smoothstep(0.016, 0.118, waterY + 0.022 * (w2 - 0.5)));
  float tideRim = hockWet * shallowFold((waterY - 0.011) / 0.022);
  float wick = hind.y * (1.0 - smoothstep(0.27, 0.72, vRest.y + 0.16 * (w2 - 0.5)));
#endif
  float ribs = (1.0 - step(0.01, uOwn.w)) * flank * smoothstep(-0.12, 0.05, vRest.z) * smoothstep(0.6, 0.42, vRest.z) * smoothstep(1.42, 1.62, vRest.y) * smoothstep(2.16, 1.86, vRest.y);
  // The hide hangs loose where the body bends: at the root of the neck, behind the shoulder, in front of the stifle, under the belly. Over the
  // ribs, the hip and the rump it is drawn tight.
  vec3 fromShoulder = (vRest - vec3(0.0, 1.62, 0.62)) / vec3(1.0, 0.42, 0.3);
  vec3 fromStifle = (vRest - vec3(0.0, 1.5, -0.5)) / vec3(1.0, 0.36, 0.26);
  float slackNeck = neck * root * (1.0 - 0.7 * uPose.x * (1.0 - 0.45 * under05));
  float loose = clamp(slackNeck + exp(-dot(fromShoulder.yz, fromShoulder.yz)) + exp(-dot(fromStifle.yz, fromStifle.yz))
    + trunk * smoothstep(-0.1, -0.7, rn.y) + 0.8 * leg * joint, 0.0, 1.0);
  loose = mix(0.1, 1.0, loose * smoothstep(0.15, 0.8, n3(at * 1.9 + 7.0)) * 1.5);
  loose = min(loose, 1.0);
#ifdef SHORE_HIDE
  float neckRelief = neck * (0.003 + 0.007 * throat) * (rings - 1.0)
    + shaft * (0.0035 * (w2 - 0.5) + 0.0045 * (grain - 0.5)) * (1.0 - smoothstep(0.015, 0.042, px));
#elif defined(BACK)
  float neckRelief = 0.0;
#elif defined(MATS_FOLDS)
  float neckRelief = (1.0 - matsShaft) * slackNeck * (0.004 + 0.002 * near) * rings;
#else
  float neckRelief = slackNeck * (0.004 + 0.002 * near) * (1.0 + under05 * (1.3 * n3(vec3(along * 7.0, own * 17.0, 3.0)) - 0.45)) * rings;
#endif
  float relief = neckRelief + leg * joint * 0.0026 * legRings
    + ribs * (1.0 - 0.65 * under05) * (1.0 - smoothstep(0.005, 0.016, px)) * 0.0022 * (0.5 + w1) * cos(6.2832 * (vRest.z + 0.3 * (vRest.y - 1.9) + 0.03 * w1) / 0.15);
  // The bones under a thin hide: the point of the hip, the blade and the point of the shoulder stand out, and the flank falls in between the
  // last rib and the hip.
  vec2 side = vRest.yz;
  vec2 onBlade = side - vec2(1.86, 0.66);
  float blade = exp(-pow(dot(onBlade, vec2(0.259, 0.966)) / 0.04, 2.0) - pow(dot(onBlade, vec2(0.966, -0.259)) / 0.24, 2.0));
  float bone = trunk * smoothstep(0.25, 0.6, abs(rn.x)) * (exp(-dot(side - vec2(2.02, -0.46), side - vec2(2.02, -0.46)) / 0.011)
    + 0.7 * exp(-dot(side - vec2(1.56, 0.8), side - vec2(1.56, 0.8)) / 0.0081) + 0.6 * blade);
  float hollow = trunk * smoothstep(0.25, 0.6, abs(rn.x)) * exp(-dot((side - vec2(1.88, -0.2)) / vec2(0.17, 0.13), (side - vec2(1.88, -0.2)) / vec2(0.17, 0.13)));
  float ribbed = ribs * (0.5 + w1) * cos(6.2832 * (vRest.z + 0.3 * (vRest.y - 1.9) + 0.03 * w1) / 0.15);
#ifdef BACK
  relief += (1.0 - smoothstep(0.022, 0.05, px)) * (0.002 * bone - 0.004 * hollow);
#else
  relief += (1.0 - 0.65 * under05) * (1.0 - smoothstep(0.022, 0.05, px)) * (0.02 * bone - 0.022 * hollow + 0.0034 * ribbed);
#endif
  // A low ridge descends from the withers to the rump.
  float spine = under05 * trunk * smoothstep(0.5, 0.95, rn.y) * exp(-pow(vRest.x / 0.04, 2.0));
#ifdef BACK
  relief += 0.004 * spine * smoothstep(-0.68, 0.14, vRest.z);
#else
  relief += (1.0 - smoothstep(0.022, 0.05, px)) * 0.011 * spine * (0.72 + 0.28 * cos(6.2832 * (vRest.z + 0.02 * w1) / 0.105));
#endif
#ifdef MATS_FOLDS
  float matsGroove = mix(0.5 * neck * root * (1.0 - rings), 0.33 * matsGather * matsResolve, matsShaft);
  float groove = max(matsGroove, 0.5 * leg * joint * (1.0 - legRings));
#else
  float groove = max(0.5 * neck * root * (1.0 - rings), 0.5 * leg * joint * (1.0 - legRings));
#endif
  // Every slope across the screen is taken here, above the first branch.
  vec2 slope = vec2(dFdx(relief), dFdy(relief));
#ifdef MATS_FOLDS
  slope += matsResolve * vec2(dFdx(matsValley), dFdy(matsValley));
#endif
#ifdef LEAD_HOCK
  slope += hockResolve * vec2(dFdx(hockHeight), dFdy(hockHeight));
#endif
#ifdef BACK
  // A footprint attenuates each slope after differentiation, not inside another derivative.
  float foldValley = -0.0095 * neck * rearFold;
  slope += foldResolve * vec2(dFdx(foldValley), dFdy(foldValley))
    + 0.0022 * coarseResolve * vec2(dFdx(coarseCoat), dFdy(coarseCoat))
    + 0.0011 * shaftResolve * vec2(dFdx(shaftCoat), dFdy(shaftCoat))
    + 0.0011 * capResolve * vec2(dFdx(capCoat), dFdy(capCoat))
    + 0.00036 * poreResolve * vec2(dFdx(pore), dFdy(pore));
#endif
  if (!mirrored) {
    vec3 an = abs(rn);
    ivec3 ma = (an.x > an.y && an.x > an.z) ? ivec3(0, 1, 2) : (an.y > an.z) ? ivec3(1, 2, 0) : ivec3(2, 0, 1);
    ivec3 mi = (an.x < an.y && an.x < an.z) ? ivec3(0, 1, 2) : (an.y < an.z) ? ivec3(1, 2, 0) : ivec3(2, 0, 1);
    ivec3 me = ivec3(3) - mi - ma;
    vec2 w = clamp((vec2(an[ma.x], an[me.x]) - 0.5773) / 0.4227, 0.0, 1.0);
    w = (w + 1e-4) / (w.x + w.y + 2e-4);
    vec3 dx = rx * 0.6 * soft05;
    vec3 dy = ry * 0.6 * soft05;
#ifndef BACK
    // The loose hide: its folds, scars and dirt, from the broad sheet. Two places of the sheet are worn, one over the other in patches, so no
    // scar is found twice on one animal, and no two animals wear the same.
    float limb = max(neck, leg);
    float which = smoothstep(0.42, 0.58, n3(at * 0.8 + 3.0));
    // The two under the last camera wear the loose folds on the neck alone: a back seen from behind and above is drawn tight.
    float foldsHere = 1.0 - under05 * (1.0 - smoothstep(0.05, 0.6, neck));
#ifdef SHORE_HIDE
    // Grain rides along the stretched neck; the broad triplanar fold pattern stays on the body only.
    foldsHere *= 1.0 - 0.90 * neck;
#elif defined(MATS_FOLDS)
    foldsHere *= 1.0 - 0.94 * matsShaft;
#endif
    vec3 folded = vec3(1.0);
    if (foldsHere > 0.0) folded = wornAt(at, dx, dy, ma.x, me.x, w, limb, which);
    float tone = dot(folded, vec3(0.3, 0.5, 0.2));
    skin *= mix(vec3(1.0), mix(vec3(tone), folded, 0.75), (0.5 + 0.5 * loose) * foldsHere);
    // The bottom of a fold holds its own shade and the dirt of years: it is dark, and darkest where the hide hangs loosest.
#ifdef MATS_FOLDS
    skin *= mix(vec3(1.0), vec3(0.5, 0.42, 0.38), 0.85 * loose * smoothstep(0.95, 0.6, tone) * (1.0 - 0.90 * matsShaft));
#else
    skin *= mix(vec3(1.0), vec3(0.5, 0.42, 0.38), 0.85 * loose * smoothstep(0.95, 0.6, tone));
#endif
#endif
    // The fine sheet, twice: the net of creases, and close to, the pores.
    vec4 broad = hideAt(at * 1.5, dx * 1.5, dy * 1.5, ma, me, w);
    vec4 fine = vec4(0.69, 0.41, 0.32, 0.5);
    if (px < 0.004) fine = hideAt(at.yzx * 4.7, dx.yzx * 4.7, dy.yzx * 4.7, ma.yzx, me.yzx, w);
    vec3 tiled = sqrt(broad.rgb * fine.rgb) / vec3(0.69, 0.41, 0.32);
#ifdef BACK
    skin *= mix(vec3(1.0), tiled, mix(0.45, 0.15, neck)) * mix(0.9, 1.0, smoothstep(0.22, 0.52, broad.a)) * (0.94 + 0.12 * fine.a);
#else
    skin *= mix(vec3(1.0), tiled, 0.45) * mix(0.9, 1.0, smoothstep(0.22, 0.52, broad.a)) * (0.94 + 0.12 * fine.a);
#endif
    // The folds turn the light: the relief's slope across the screen leans the normal.
#ifndef BACK
#ifdef SHORE_HIDE
    float foldSlope = 0.047;
#else
    float foldSlope = 0.06;
#endif
    if (foldsHere > 0.0) slope += foldSlope * foldsHere * loose * leanAt(at, rx, ry, ma.x, me.x, w, limb, which);
#endif
    vec3 r1 = cross(dpy, n);
    vec3 r2 = cross(n, dpx);
    float det = dot(dpx, r1);
    vec3 lean = sign(det) * uOwn.y * (slope.x * r1 + slope.y * r2);
    n = normalize(abs(det) * n - lean / max(1.0, length(lean) / (0.55 * abs(det) + 1e-12)));
  }
  // Dirt lies in every crease and hollow.
  skin *= mix(vec3(1.0), vec3(0.5, 0.44, 0.4), 0.75 * groove) * mix(vec3(0.66, 0.6, 0.56), vec3(1.0), vShade.y);
  // Dust and old mud dark along the spine and the withers, and smeared down the shoulder and the haunch.
  float top = trunk * smoothstep(0.45, 0.95, rn.y) * smoothstep(0.5, 0.2, abs(vRest.x) + 0.25 * (blotch - 0.5));
  float smear = trunk * smoothstep(0.5, 0.72, n3(at * vec3(2.2, 1.1, 2.2) + 11.0) + 0.25 * (vRest.y - 1.9));
  // Where rain has run off the back the old dirt stands in streaks down the ribs and the haunch.
  float run = trunk * (1.0 - smoothstep(0.005, 0.016, px)) * smoothstep(1.5, 2.1, vRest.y) * smoothstep(0.56, 0.74, n3(vec3(at.x * 0.6, at.y * 0.45, at.z * 21.0)));
  // And it lies as a ragged grey saddle from the spine down onto the ribs and the rump, where the animal cannot rub it off.
  float saddle = trunk * smoothstep(1.8, 2.14, vRest.y + 0.5 * (n3(at * vec3(1.6, 1.0, 3.4) + 17.0) - 0.5)) * (0.5 + 0.5 * blotch);
  float dirt = clamp(0.85 * top * smoothstep(0.2, 0.6, n3(at * vec3(3.0, 3.0, 1.4) + 5.0)) + 0.46 * smear + 0.4 * (1.0 - 0.6 * under05) * run + 0.8 * (1.0 - 0.5 * under05) * saddle, 0.0, 1.0);
  // Old on the shore: broad streaks of dried mud down the ribs and the haunch, and the long thin scars of thorn and horn, healed dark.
#ifndef BACK
  float aged = uPose.z * trunk * (1.0 - smoothstep(0.05, 0.1, px));
  float streak = smoothstep(1.45, 2.1, vRest.y) * smoothstep(0.5, 0.72, n3(vec3(at.x * 0.6, at.y * 0.45, at.z * 13.0) + 3.0));
  float torn = n3(vec3(at.x * 0.5, (at.y * 0.94 + at.z * 0.34) * 1.2, (at.z * 0.94 - at.y * 0.34) * 9.0) + 23.0);
  float scar = (1.0 - smoothstep(0.0, 0.1, abs(torn - 0.5))) * smoothstep(0.52, 0.68, n3(at * 1.7 + 31.0));
  dirt = clamp(dirt + aged * (0.9 * streak + 0.9 * scar), 0.0, 1.0);
#endif
  skin = mix(skin, skin * vec3(0.46, 0.4, 0.36), dirt * (1.0 - 0.45 * under05));
  // The hide is rubbed pale on the bones and lies in its own shade between the ribs and in the hollow of the flank.
  skin *= 1.0 + (1.0 - smoothstep(0.022, 0.05, px)) * (0.2 * bone - 0.3 * hollow - 0.11 * (0.4 + 1.2 * w2) * (ribs * (0.5 + w1) - ribbed));
  // Each a tone of its own.
  skin *= mix(vec3(0.88, 0.87, 0.86), vec3(1.06, 1.03, 1.0), fract(own * 7.3)) * uTone;
  // The herd, far off in the shade, is pale: cream to grey. What warmth the close ones show is the sun's, and there is none on the bank.
  skin = mix(skin, dot(skin, vec3(0.3, 0.5, 0.2)) * vec3(1.03, 1.0, 0.97), 0.8 * step(0.001, uPose.y)) * (1.0 + 0.55 * uPose.y);
  // Seen close in the evening the bare hide is a grey going to rose, not a cream: the warmth it has is the sun's.
  skin = mix(skin, dot(skin, vec3(0.3, 0.5, 0.2)) * vec3(1.02, 0.95, 0.97), 0.45 * near * (1.0 - 0.85 * under05));
  // And it is not of one colour: broad patches where the skin is darker and greyer, and the small dark spots of age over the back and the haunch.
  float patchy = 0.0;
  float spots = 0.0;
  if (near > 0.0) {
#ifdef BACK
    patchy = 0.35 * smoothstep(0.31, 0.72, n3(at * vec3(3.2, 1.7, 2.3) + 9.0));
#else
    patchy = smoothstep(0.46, 0.7, n3(at * vec3(3.1, 4.3, 3.1) + 9.0));
    spots = smoothstep(0.7, 0.78, n3(at * 21.0 + 3.0)) * smoothstep(0.35, 0.6, n3(at * 2.3 + 13.0)) * (1.0 - smoothstep(0.006, 0.02, px));
#endif
  }
  skin *= mix(vec3(1.0), vec3(0.8, 0.74, 0.75), near * (0.7 + 0.25 * under05) * patchy) * (1.0 - 0.38 * near * spots);
#ifdef BACK
  // A little mineral dust bridges the crest. On the haunch it thins into rubbed streaks, not discrete spots.
  float tide = n3(at * vec3(3.6, 1.5, 2.2) + vec3(4.1, 9.7, 12.3));
  float carry = smoothstep(0.28, 0.82, rn.y + 0.31 * (tide - 0.5)) * trunk;
  float downStroke = n3(vec3(at.x * 9.2 + at.y * 3.3, at.y * 2.2, at.z * 5.0 - at.y * 2.2));
  float rump = smoothstep(-0.08, -0.68, rn.z) * smoothstep(-0.57, -0.99, vRest.z) * trunk;
  float healed = 1.0 - smoothstep(0.009, 0.025, abs(vRest.y - 2.05 - 0.62 * (vRest.x + 0.15) - 0.18 * (vRest.z + 0.91) + 0.027 * (w1 - 0.5)));
  healed *= rump * smoothstep(-0.34, -0.23, vRest.x) * (1.0 - smoothstep(-0.02, 0.10, vRest.x));
  float grey = dot(skin, vec3(0.30, 0.49, 0.21));
  skin = mix(skin, grey * vec3(0.995, 1.0, 0.99), 0.58 + 0.21 * carry);
  skin *= mix(vec3(0.90, 0.91, 0.90), vec3(1.02, 1.02, 0.975), carry * (0.48 + 0.52 * tide)) * (0.94 + 0.13 * downStroke);
  skin *= mix(vec3(1.0), vec3(0.87, 0.81, 0.78), 0.48 * healed);
#ifdef REAR_NEAR_COAT
  // The near animal's high back carries a continuous stain, combed lengthwise and interrupted at the crest.
  float mantle = trunk * smoothstep(1.94, 2.23, vRest.y) * (1.0 - smoothstep(0.63, 0.88, vRest.z))
    * smoothstep(0.14, 0.73, rn.y + 0.26 * (w1 - 0.5));
  if (mantle > 0.0) {
    vec3 grainAt = vec3(18.5 * at.x - 2.9 * at.z, 7.8 * at.y + 2.1 * at.z, 6.7 * at.z);
    float channels = n3(grainAt + 14.3);
    float mottling = smoothstep(0.26, 0.76, 0.46 * tide + 0.39 * channels + 0.15 * w2) - 0.49;
    skin *= 1.0 + mantle * (vec3(0.30, 0.34, 0.36) * mottling + 0.105 * (channels - 0.5));

    // Old cuts lie in the colour, not above the skin. Both lines have torn edges and missing patches.
    float runA = (vRest.z + 1.18) / 0.61;
    float traceA = -0.084 - 0.143 * runA + 0.034 * sin(4.3 * runA - 0.3) + 0.037 * (w1 - 0.5) + 0.018 * (w2 - 0.5);
    float widthA = mix(0.009, 0.015, smoothstep(0.24, 0.73, channels));
    float splitA = 1.0 - smoothstep(0.36, 0.42, runA) * (1.0 - smoothstep(0.55, 0.62, runA));
    float awayA = vRest.x - traceA;
    float lengthA = smoothstep(0.04, 0.13, runA) * (1.0 - smoothstep(0.82, 0.98, runA)) * splitA;
    float cutA = lengthA * (1.0 - smoothstep(0.62 * widthA, 1.5 * widthA, abs(awayA)));
    float rimA = lengthA * shallowFold((awayA + widthA * 1.5) / widthA);
    float runB = (vRest.z + 0.77) / 0.65;
    float traceB = -0.026 - 0.076 * runB + 0.039 * runB * runB + 0.039 * (channels - 0.5);
    float widthB = mix(0.011, 0.020, smoothstep(0.26, 0.82, w2));
    float cutB = smoothstep(0.035, 0.14, runB) * (1.0 - smoothstep(0.73, 0.94, runB))
      * (1.0 - smoothstep(0.29, 0.37, runB) * (1.0 - smoothstep(0.50, 0.59, runB)))
      * (1.0 - smoothstep(0.41 * widthB, 1.2 * widthB, abs(vRest.x - traceB)));
    skin *= mix(vec3(1.0), vec3(0.76, 0.62, 0.56), mantle * (0.96 * cutA + 0.79 * cutB)) * (1.0 + 0.06 * mantle * rimA);
  }
#endif
  // Dry hide remains stone-coloured right through the cap. Only the part of a muzzle in reach of real surface water can darken further.
  float capAxial = dot(vRest - vec3(0.0, 3.60, 1.52), vec3(0.0, -0.1075, 0.9942));
  float capWet = headJoin * uPose.z * smoothstep(0.34, 0.64, capAxial) * (1.0 - smoothstep(0.005, 0.045, vWorld.y));
  skin *= mix(vec3(1.0), vec3(0.56, 0.57, 0.55), capWet);
#endif
  // The belly and the inside of the legs are paler; the joints of the legs are rubbed dark.
  skin *= 1.0 + 0.1 * smoothstep(0.2, -0.6, rn.y) * trunk;
  float above = (vWorld.y - max(uOwn.z, 0.0)) / uOwn.y;
  float ragged = n3(at * 9.0);
  float knee = leg * (exp(-pow((vRest.y - 0.78) / 0.12, 2.0)) + exp(-pow((vRest.y - 0.14) / 0.07, 2.0)));
  skin *= 1.0 - 0.3 * knee * (0.4 + 0.6 * ragged);
#ifdef LEAD_HOCK
  if (hock > 0.0) {
    float strands = n3(at * vec3(28.0, 13.0, 29.0) + vec3(1.3, 0.1, -2.6));
    float silt = smoothstep(0.47, 0.72, 0.56 * w2 + 0.44 * strands + 0.09 * wick);
    float shank = 1.0 - smoothstep(0.45, 0.87, vRest.y + 0.09 * (w1 - 0.5));
    float clots = smoothstep(0.40, 0.68, w2) * smoothstep(0.49, 0.70, strands + 0.17 * (w1 - 0.5));
    float neutral = dot(skin, vec3(0.29, 0.53, 0.18));
    skin = mix(skin, neutral * vec3(1.013, 1.0, 0.978), hock * (0.48 + 0.12 * shank - 0.14 * silt));
    skin *= 1.0 + hock * (0.13 * cord - 0.26 * wrap * hockResolve - 0.38 * silt
      + (0.22 * (strands - 0.5) - 0.42 * clots) * hockResolve - shank * (0.12 + 0.12 * wick));
  }
#endif
  // Wet and dark where it has stood in the lake, and flecked with the mud it kicked up, thinning to the knee; dry above. The horn of the hoof is dark.
  float wet = 1.0 - smoothstep(0.14 + 0.16 * near, 0.4 + 0.4 * near, above + 0.2 * ragged);
  // Where the leg goes into the lake the water climbs it a finger's width and is dark with the leg's own shade.
  float waterline = (1.0 - smoothstep(0.0, 0.06, above + 0.03 * ragged)) * step(uOwn.z, -0.02);
#ifdef LEAD_HOCK
  wet = mix(wet, 0.67 * hockWet + 0.12 * wick, hock);
  waterline = mix(waterline, 0.70 * tideRim, hock);
#endif
  float muddy = (1.0 - smoothstep(0.2, 1.25, above + 0.5 * ragged)) * leg;
  skin *= mix(vec3(1.0), vec3(0.5, 0.44, 0.39), 0.85 * muddy * (0.55 + 0.9 * ragged));
#ifdef WIDE_HIDE
  // Low-frequency chalk and rub keep the pale flank while breaking a single strip of colour.
  float flankRub = trunk * smoothstep(0.2, 0.78, abs(rn.x)) * (0.75 * w1 + 0.36 * smear - 0.52);
  float scuffHeight = above + 0.13 * (ragged - 0.5);
  float scuff = leg * smoothstep(0.29, 0.41, scuffHeight) * (1.0 - smoothstep(0.49, 0.72, scuffHeight)) * smoothstep(0.018, 0.10, uOwn.z);
  skin *= 1.0 + 0.16 * flankRub;
  skin *= mix(vec3(1.0), vec3(1.08, 1.10, 1.11), scuff * (0.36 + 0.64 * ragged));
#endif
#ifdef SHORE_HIDE
  float limeHeight = above + 0.14 * (ragged - 0.5);
  float lime = leg * smoothstep(0.33, 0.47, limeHeight) * (1.0 - smoothstep(0.56, 0.85, limeHeight)) * smoothstep(0.30, 0.68, ragged);
  skin *= mix(vec3(1.0), vec3(1.14, 1.17, 1.19), lime * (1.0 - wet));
#endif
  float fleck = 0.0;
#ifndef BACK
  fleck = smoothstep(0.7, 0.78, n3(at * vec3(110.0, 70.0, 110.0)) * (0.7 + 0.6 * n3(at * 6.0))) * (1.0 - smoothstep(0.3, 1.4, above + 0.6 * ragged));
#endif
  float horn = 1.0 - smoothstep(0.075, 0.1, vRest.y + 0.02 * ragged);
  // Above the wet the leg is damp to the hock and the knee from the wading, and the belly from what the legs threw up: darker, with a sheen.
  float under = trunk * smoothstep(-0.15, -0.7, rn.y);
  float damp = 0.0;
  float drop = 0.0;
  float spatter = 0.0;
  if (near > 0.0) {
    damp = max((1.0 - smoothstep(0.7, 1.25, above + 0.4 * ragged)) * leg, under * smoothstep(0.3, 0.6, n3(at * vec3(2.0, 2.0, 5.0) + 41.0) + 0.5 * under));
    // The two under the last camera have waded to the belly: the hide is dark and damp up the haunch and the flank, to a ragged line.
    damp = max(damp, 0.4 * under05 * trunk * (1.0 - smoothstep(1.3, 1.72, vRest.y + 0.3 * (ragged - 0.5) + 0.3 * (drift - 0.5))));
#ifndef BACK
    // Drops hang under the belly and at the back of the legs, swell, and fall: each in a place of its own, each at its own time.
    vec2 cell = vec2(vRest.z * 34.0, vRest.x * 34.0 + vRest.y * 9.0);
    vec2 inCell = fract(cell) - 0.5;
    float which1 = hash12(floor(cell) + own * 91.0);
    float life = fract(uKin.y * (0.28 + 0.3 * which1) + which1 * 7.0);
    float grown = smoothstep(0.0, 0.7, life) * (1.0 - smoothstep(0.86, 0.9, life));
    drop = step(0.62, which1) * max(under * smoothstep(-0.55, -0.9, rn.y), 0.6 * leg * smoothstep(0.75, 1.3, vRest.y) * smoothstep(0.1, -0.4, rn.z))
      * (1.0 - smoothstep(0.1, 0.24, length(inCell) / max(grown, 0.05))) * (1.0 - smoothstep(0.004, 0.012, px));
    // Seen close, the mud it kicked up is on the leg in spatters a finger wide, thick at the fetlock and thinning to the hock.
    spatter = leg * smoothstep(0.6, 0.72, n3(at * vec3(37.0, 23.0, 37.0)) * (0.75 + 0.5 * n3(at * 5.0))) * (1.0 - smoothstep(0.35, 1.3, above + 0.5 * ragged));
#endif
  }
#ifdef LEAD_HOCK
  damp = mix(damp, 0.25 * wick + 0.35 * hockWet, hock);
  drop *= 1.0 - 0.92 * hock;
#endif
  vec3 albedo = mix(skin * mix(vec3(1.0), mix(vec3(0.17, 0.15, 0.14), vec3(0.2, 0.175, 0.17), near), wet) * (1.0 - 0.78 * waterline) * mix(vec3(1.0), vec3(0.45, 0.4, 0.4), damp * (1.0 - wet)), vec3(0.13, 0.1, 0.08), max(0.55 * fleck, 0.6 * spatter));
  albedo = mix(albedo, vec3(0.05, 0.045, 0.04), horn);
  float occ = mix(0.48, 1.0, vShade.x) * (1.0 - 0.35 * groove);
  vec3 p = vec3(vWorld.x, vWorld.y + 3.2, vWorld.z);
#ifdef SHORE_HIDE
  // The damp hide scatters broadly. Only the water gathered in a drop makes a sharp light.
  float roughness = mix(mix(0.83, 0.65, wet), 0.32, max(damp * (0.36 + 0.18 * ragged), drop));
#ifdef LEAD_HOCK
  roughness = mix(roughness, 0.91 - 0.13 * hockWet - 0.12 * tideRim, hock);
#endif
#elif defined(BACK)
  float roughness = mix(0.96, 0.68, max(capWet, max(0.62 * damp, wet)));
#else
  float roughness = mix(mix(0.78, 0.6, wet), 0.3, max(0.75 * damp, drop));
#endif
  vec3 c = rigShade(p, n, v, albedo, roughness, occ);
  // The two under the last camera stand in the shade of the bluff it looks from. The rig knows no such shade: their feet are at a level of
  // their own. The sun the rig gave them is taken back.
  float sunHere = sunAt(p);
  float lit = 1.0 - uOwn.w;
  c -= albedo * uSunColour * (uOwn.w * max(dot(n, uSunDir), 0.0) * sunHere * (0.4 + 0.6 * occ) / 3.14159);
  // The pale gravel and the water under it throw the sky back up at it, and the lit wall across the lake warms the side turned from the sun.
  c += albedo * skyIrradiance(vec3(0.0, 1.0, 0.0)) * (0.16 / 3.14159) * (0.75 - 0.25 * n.y);
  c += rigBounce(p, n, albedo) * occ * (1.0 - 0.55 * near);
  // A bare hide has a dull sheen, and the low sun comes a little way through it wherever it turns from sight.
#ifdef BACK
  c += rigGlint(p, n, v, 0.76) * (0.14 * occ * (1.0 - dirt) * lit);
#else
  c += rigGlint(p, n, v, 0.5) * (0.35 * occ * (1.0 - dirt) * lit);
#endif
  float nv = clamp(dot(n, v), 0.0, 1.0);
  float through = pow(1.0 - nv, 2.5) * (0.35 + 0.65 * max(dot(-v, uSunDir), 0.0));
  c += albedo * vec3(1.0, 0.62, 0.45) * uSunColour * (0.2 * through * sunHere * lit * occ / 3.14159);
  // The low sun is warm in a bare hide, and lies along every outline that is turned to it.
  float sunward = dot(n, uSunDir);
  float rim = pow(1.0 - nv, 3.0) * smoothstep(-0.15, 0.5, sunward);
  c += albedo * uSunColour * (vec3(0.05, -0.01, -0.13) * max(sunward, 0.0) + vec3(1.0, 0.7, 0.46) * rim * (1.0 + 1.6 * near * (1.0 - 0.75 * step(0.01, uOwn.w)))) * (sunHere * lit * (0.4 + 0.6 * occ) / 3.14159);
  // Seen close, a rough hide the low sun only grazes holds little of it: the flank turned half from the sun falls to the sky's cool light, and
  // the sun keeps the faces turned full to it and the outline.
  c -= albedo * uSunColour * (0.62 * near * (1.0 - smoothstep(0.2, 0.75, sunward)) * max(sunward, 0.0) * sunHere * lit * (0.4 + 0.6 * occ) / 3.14159);
  // The herd stands on a bank the evening shade has taken: a hide there has the sky's light alone, and is pale in it, cream to grey. It is
  // darker at the belly and down the legs, where the dark gravel gives nothing back.
  c *= max(0.14, 1.0 - uPose.y * (0.7 * (1.0 - smoothstep(0.15, 1.15, above)) + 0.6 * max(-n.y, 0.0)));
  // A hide is not chalk: where it turns from the sun the light goes a little way round and into it, and comes out red.
  float turned = max((sunward + 0.42) / 1.42, 0.0) - max(sunward, 0.0);
  c += albedo * uSunColour * vec3(1.0, 0.7, 0.52) * (0.4 * (1.0 - 0.6 * near) * turned * sunHere * lit * (0.4 + 0.6 * occ) / 3.14159);
  // The wet of the leg takes the sun as a film of water does.
#ifdef LEAD_HOCK
  float legFilm = (0.25 + 0.35 * near) * wet + 0.24 * damp * (1.0 - wet) + 0.5 * drop;
  c += mix(legFilm, 0.075 * hockWet + 0.16 * tideRim, hock) * lit * rigGlint(p, n, v, 0.16);
#else
  c += ((0.25 + 0.35 * near) * wet + 0.24 * damp * (1.0 - wet) + 0.5 * drop) * lit * rigGlint(p, n, v, 0.16);
#endif
  // Seen close, what is turned from the sun is lit by the sky and the lake and not by the warm wall: cool against the rim.
  c *= mix(vec3(1.0), vec3(0.84, 0.93, 1.08), near * (1.0 - 0.85 * under05) * smoothstep(0.25, -0.35, sunward));
#ifdef BACK
  // Keep the wall-facing plane warmer than its lee, but do not let either plane push the hide into peach.
  vec3 shapeNormal = normalize(vNormal);
  vec3 wallDir = normalize(vec3(-uSunDir.x, 0.22, -uSunDir.z));
  float wallSide = smoothstep(-0.18, 0.82, dot(shapeNormal, wallDir));
  float sunSide = smoothstep(0.06, 0.92, dot(shapeNormal, uSunDir)) * sunHere * lit;
  float shoulderBlend = trunk * smoothstep(-0.05, 0.92, vRest.z) * smoothstep(1.64, 2.38, vRest.y);
  float panel = neck * mix(0.77, 0.98, headJoin) + 0.48 * shoulderBlend;
  float luminance = dot(c, vec3(0.24, 0.69, 0.07));
  vec3 stone = luminance * mix(vec3(0.91, 0.972, 1.052), vec3(1.027, 1.0, 0.972), max(wallSide, sunSide));
  c = mix(c, stone * mix(0.74, 0.97, max(0.83 * wallSide, sunSide)), 0.85 * panel);
#endif
  c *= 1.0 - 0.25 * drop;
  gl_FragColor = vec4(rigOut(c), 1.0);
}`;

function decode(text: string): Uint8Array {
  const raw = atob(text);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function bodyGeometry(text: string, level: { vertices: number; triangles: number; lo: number[]; hi: number[] }): THREE.BufferGeometry {
  const bytes = decode(text);
  const n = level.vertices;
  const view = new DataView(bytes.buffer);
  const position = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) {
    const lo = level.lo[i % 3] as number;
    const hi = level.hi[i % 3] as number;
    position[i] = lo + (view.getUint16(i * 2, true) / 65535) * (hi - lo);
  }
  let o = n * 6;
  const normal = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) normal[i] = view.getInt8(o + i) / 127;
  o += n * 3;
  const bones = new Float32Array(n * 4);
  for (let i = 0; i < n * 4; i++) bones[i] = bytes[o + i] as number;
  o += n * 4;
  const weights = new Float32Array(n * 4);
  for (let i = 0; i < n * 4; i++) weights[i] = (bytes[o + i] as number) / 255;
  o += n * 4;
  const shade = new Float32Array(n * 2);
  for (let i = 0; i < n * 2; i++) shade[i] = (bytes[o + i] as number) / 255;
  o += n * 2;
  const index = new Uint16Array(level.triangles * 3);
  for (let i = 0; i < index.length; i++) index[i] = view.getUint16(o + i * 2, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setAttribute('aBones', new THREE.BufferAttribute(bones, 4));
  g.setAttribute('aWeights', new THREE.BufferAttribute(weights, 4));
  g.setAttribute('aShade', new THREE.BufferAttribute(shade, 2));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

interface Drawn {
  animal: Drinker;
  index: number;
  wide: number;
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  bones: Float32Array;
  own: THREE.Vector4;
  pose: THREE.Vector3;
  flex: THREE.Vector4;
  hind: THREE.Vector4;
  near: THREE.Vector2;
  solved: Solved;
}

const CLOSE = CLOSE_COUNT;
const MATS_NEAR = 6;
const MATS_END = secondsInPlace('eye', shotById('eye-02').last);
const MATS_RELEASE = 40 / FPS;
const SHORE_START = secondsInPlace('eye', shotById('eye-04').first);
const SHORE_END = secondsInPlace('eye', shotById('eye-04').last);
const SHORE_SHINS = [2, 2, 0, 2] as const;

export function create(ctx: Context): Piece {
  // The animals a close shot is about are bodies while their shot runs: the four of the shore and the three beyond the mats. The herd is
  // bodies in the wide shot, on the coarsest mesh, each with its own build, pose and time. In every other shot an animal is still a card.
  const all = herd(ctx.rng('drinkers-bodies'), ctx.events.rise - 1.7);
  const cast = all.map((_, index) => index);
  // The two under the last camera are bodies only in the last shot; against the far lake they remain cards.
  const shotOf = (index: number): string => (index < 4 ? 'eye-04' : index < MATS_NEAR ? 'eye-05' : index < CLOSE ? 'eye-02' : 'eye-01');
  const animals = cast.map((index) => all[index] as Drinker);
  const cards = createCards(ctx);
  const mid = bodyGeometry(MID_DATA, LEVELS.mid);
  const far = bodyGeometry(FAR_DATA, LEVELS.far);
  const shore = shoreNeck(mid);
  const withHock = leadHock(shore);
  const rear = rearMesh(mid);
  // These cleared attributes are read only by the direct mats program. It keeps the original rest surface and skinning.
  mid.setAttribute('aMatsNormal', shore.getAttribute('normal'));
  mid.setAttribute('aMatsShade', shore.getAttribute('aShade'));
  const soles = solePoints(far);
  const drySurface = soleFloor();
  const wideSlots = new Map<number, number>(wideFitted.map((i, slot) => [i + CLOSE, slot]));
  const tHide = { value: ctx.assets.texture('drinker/hide.png', { repeat: true, anisotropy: 1 }) };
  const tFolds = { value: ctx.assets.texture('drinker/folds.jpg', { repeat: true, anisotropy: 1 }) };
  const tSlope = { value: ctx.assets.texture('drinker/folds-n.png', { kind: 'data', repeat: true, anisotropy: 1 }) };
  const shoreHide = { SHORE_HIDE: 1 };
  const leadHide = { SHORE_HIDE: 1, LEAD_HOCK: 1 };
  const matsHide = { MATS_FOLDS: 1 };
  const matsMirrorHide = {};
  const drawn: Drawn[] = animals.map((animal, i) => {
    const index = cast[i] as number;
    const wide = wideSlots.get(index) ?? -1;
    const bones = new Float32Array(BONES * 12);
    const own = new THREE.Vector4(animal.own, animal.build.size, 0, animal.level === undefined ? 0 : 0.68);
    // z: the four of the shore shot, the first four of the list, are seen long and near: they carry the marks of their years.
    const pose = new THREE.Vector3(0, index < CLOSE ? 0 : 0.45, index < 4 ? 1 : 0);
    const flex = new THREE.Vector4(0, 0, 0, 0);
    const hind = new THREE.Vector4(0, 0, 0, 0);
    // Three hides in the herd: pale cream, sand going to rust, and a grey dun. Together they are as light as the one hide was.
    const kindOf = (animal.own * 37.7) % 1;
    const tone = animal.level !== undefined ? new THREE.Vector3(1.02, 1.04, 1.02) : index < CLOSE ? new THREE.Vector3(1, 1, 1) : kindOf < 0.4 ? new THREE.Vector3(1.1, 1.08, 1.04) : kindOf < 0.75 ? new THREE.Vector3(1.0, 0.95, 0.88) : new THREE.Vector3(0.86, 0.87, 0.9);
    const near = new THREE.Vector2(index < CLOSE ? 1 : 0, 0);
    const lead = animal.shoreBeat === 'near';
    const mats = index === MATS_NEAR;
    const material = new THREE.ShaderMaterial({
      uniforms: { ...ctx.rig.uniforms, uBones: { value: bones }, uOwn: { value: own }, uPose: { value: pose }, uFlex: { value: flex }, uHind: { value: hind }, uTone: { value: tone }, uKin: { value: near }, tHide, tFolds, tSlope },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      defines: lead ? leadHide : mats ? matsMirrorHide : index < 4 ? shoreHide : animal.level !== undefined
        ? index === 4 ? { BACK: 1, REAR_NEAR_COAT: 1 } : { BACK: 1 }
        : wide >= 0 ? { WIDE_HIDE: 1 } : {},
      // The surface is wound with its outside as its back: only that side is drawn.
      side: THREE.BackSide,
    });
    // Give the mirror the stock program, not just the zero limit of the direct coat.
    if (lead || mats) material.onBeforeRender = (_renderer, _scene, camera) => {
      const variant = lead ? (camera.position.y < 0 ? shoreHide : leadHide) : (camera.position.y < 0 ? matsMirrorHide : matsHide);
      if (material.defines === variant) return;
      material.defines = variant;
      material.needsUpdate = true;
    };
    const mesh = new THREE.Mesh(lead ? withHock : index < 4 ? shore : animal.level !== undefined ? rear : index < CLOSE ? mid : far, material);
    mesh.frustumCulled = false;
    mesh.visible = false;
    ctx.scene.add(mesh);
    // The two under the last camera stand at the frame's foot: what the lake would show of them lies under the frame, and is not drawn.
    if (animal.level === undefined) ctx.reflected.push(mesh);
    return { animal, index, wide, mesh, material, bones, own, pose, flex, hind, near, solved: solve(animal.build, standPose(animal, 0, () => 0, 1), bones) };
  });
  // Each body darkens the ground it stands on, as its card did.
  const shade = ctx.rig.contactDiscs(drawn.length);
  const heelShade = ctx.rig.contactDiscs(4 * wideFitted.length);
  heelShade.visible = false;
  const sun = ctx.rig.sun;
  const drips = createDrips(ctx, 160);
  ctx.reflected.push(drips.mesh);
  ctx.parts.built('drinkers', (cards.meshes[0] as THREE.Mesh), ...cards.meshes.slice(1), ...drawn.map((d) => d.mesh), drips.mesh);
  const part = (n: number): number => {
    const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  for (let i = 0; i < 22; i++) ctx.laps.push({ x: 0, z: 0, strength: 0, offset: i * 0.37 });
  const scratch = new Float32Array(BONES * 12);
  const mouthAnchor = new Float32Array(BONES * 12);
  const ground = (x: number, z: number): number => landHeight(x, z);
  const wetAt = (x: number, z: number): boolean => Math.hypot(x, z) < shoreOf(x, z) - 0.2;

  const poseFor = (d: Drinker, t: number, into: Float32Array): Pose => reachedPose(d, t, ground, into);
  const poseAt = (d: Drinker, t: number, into: Float32Array): Solved => solvePose(d, t, ground, into, mouthAnchor);
  // This slice is on the fully head-weighted cap. The shore-only shaft treatment ends before the cap.
  const lipAt = makeLipSlice(mid);
  const taps = bakeShoreContacts(animals.slice(0, 4), SHORE_START - 2.8, SHORE_END + 6, lipAt, (d, t) => poseAt(d, t, scratch), ground, wetAt);

  // The mats drinker starts to lift before the cut, then arrives at the same pose. Hooves and water cue times do not move.
  const matsRelease = (d: Drinker, t: number, into: Float32Array): Solved | undefined => {
    const u = (t - (MATS_END - MATS_RELEASE)) / MATS_RELEASE;
    if (u <= 0 || u >= 1) return;
    const lead = Math.sin(Math.PI * u) ** 2;
    const pose = poseFor(d, t, scratch);
    const lifted = poseFor(d, t + 10 / FPS * lead, scratch);
    const s = d.build.size * lead;
    pose.shift[1] += 0.012 * s;
    pose.shift[2] -= 0.022 * s;
    pose.pitch -= 0.011 * lead;
    return solve(d.build, { ...pose, neck: lifted.neck, turn: lifted.turn, gulp: lifted.gulp }, into);
  };

  return {
    setTime: (t) => {
      const running = ['eye-01', 'eye-02', 'eye-04', 'eye-05'].find((id) => during(id));
      heelShade.visible = running === 'eye-01';
      const isBody = (index: number): boolean => index < cast.length && shotOf(index) === running;
      const shore = running === 'eye-04';
      // A released packet's negative offset must never follow a normal slot into another time or shot.
      ctx.laps.forEach((slot, i) => { slot.offset = i * 0.37; });
      let lap = cards.setTime(t, isBody, !shore);
      drips.begin();
      // The two under the last camera stand with their legs under the frame's foot: the rings at them would be worked out over all the near
      // water and never seen.
      let unseen = false;
      const ring = (x: number, z: number, strength: number, keepSlot = false, age?: number): void => {
        const slot = ctx.laps[lap];
        if (unseen || !slot || (strength <= 0 && !keepSlot)) return;
        slot.x = x;
        slot.z = z;
        slot.strength = strength;
        if (age !== undefined) slot.offset = -1 - age;
        lap++;
      };
      for (const g of drawn) {
        const d = g.animal;
        unseen = d.level !== undefined;
        const bodies = isBody(g.index);
        g.mesh.visible = bodies;
        const size = d.build.size;
        if (!bodies) {
          ctx.rig.setDisc(shade, g.index, d.x, d.z, 0, 0);
          continue;
        }
        const mats = g.index === MATS_NEAR && running === 'eye-02';
        const widePose = g.wide >= 0 ? poseFor(d, t, g.bones) : undefined;
        const solved = widePose ? seatSoles(d.build, widePose, g.bones, soles, drySurface) : poseAt(d, t, g.bones);
        if (widePose) {
          const footprints = soleFootprints(widePose, solved.matrices, soles, drySurface, size);
          for (const [i, foot] of footprints.entries()) {
            const slot = 4 * g.wide + i;
            if (foot) ctx.rig.setDisc(heelShade, slot, foot.x, foot.z, foot.radius, foot.strength, 1.28, foot.yaw);
            else ctx.rig.setDisc(heelShade, slot, 0, 0, 0, 0);
          }
        }
        if (mats) matsRelease(d, t, g.bones);
        if (g.index < 4 || unseen) g.flex.set(...neckFlex(g.bones));
        if (d.shoreBeat === 'near') {
          const inWater = ([x, y, z]: readonly [number, number, number]): number => {
            const access = Math.min(1, Math.max(0, (shoreOf(x, z) - Math.hypot(x, z) - 0.05) / 0.22));
            return access * Math.min(1, Math.max(0, -y / (0.075 * size)));
          };
          g.hind.set(hindFlex(g.bones, 0), hindFlex(g.bones, 1), inWater(solved.hooves[0]), inWater(solved.hooves[1]));
        }
        if (unseen) g.pose.z = wetAt(solved.muzzle[0], solved.muzzle[2]) ? 1 : 0;
        g.pose.x = Math.min(1, Math.max(0, 1 - d.down(t)));
        g.near.y = t;
        g.solved = solved;
        // Where it stands just now: the middle of its four hooves. One that walks is not where it was placed.
        const cx = 0.25 * solved.hooves.reduce((sum, h) => sum + h[0], 0);
        const cz = 0.25 * solved.hooves.reduce((sum, h) => sum + h[2], 0);
        // Its shade on the ground, long the way the low sun throws it. Far off it is all that sets the animal on the gravel, so it is full there.
        const herdOf = g.index >= CLOSE;
        const long = herdOf ? 1.6 : 2.6;
        const off = size * 1.5 * (long - 1) * 0.5;
        ctx.rig.setDisc(shade, g.index, cx - sun.direction.x * off, cz - sun.direction.z * off, size * (herdOf ? 1.5 : 1.2), d.level === undefined ? (herdOf ? 1 : 0.7) : 0, long, sun.shadowYaw);
        g.own.z = d.level ?? Math.max(wadeOf(d), ground(cx, cz));
        // The herd is far off: one ring round each that wades, and one where a mouth is in the water, while there are rings to give.
        if (herdOf) {
          if (d.gait) {
            // One that walks in the lake: the hoof it set down last rings where it stands, strongest just after it lands and gone before the next.
            const newest = footfalls(d, t).reduce((a, b) => (b.stands >= 0 && (a.stands < 0 || b.stands < a.stands) ? b : a));
            if (newest.stands >= 0 && wetAt(newest.x, newest.z) && g.own.z < -0.02) ring(newest.x, newest.z, 1.1 * newest.pace * Math.sin(Math.PI * Math.min(1, newest.stands * d.gait.duty / 0.25)));
          } else if (wetAt(cx, cz) && g.own.z < -0.02) ring(cx, cz, 0.7);
          if (wetAt(solved.muzzle[0], solved.muzzle[2]) && d.down(t) > 0.9) ring(solved.muzzle[0], solved.muzzle[2], 1.0);
          continue;
        }
        // Rings where its mouth is in the water, and round a hoof that has just come down or is about to leave.
        if (shore) {
          if (d.shoreBeat !== 'watch') {
            const lip = lipAt(g.bones);
            if (lip && wetAt(lip.point[0], lip.point[2])) ring(lip.point[0], lip.point[2], shoreLipStrength(lip, size), true);
            else ring(0, 0, 0, true);
          }
          const leg = SHORE_SHINS[g.index] ?? 2;
          const foot = solved.hooves[leg];
          const bed = foot ? Math.max(wadeOf(d), ground(foot[0], foot[2])) : 0;
          const shin = foot && bed < -0.02 && foot[1] - bed < 0.025 * size ? shinAtSurface(g.bones, leg) : undefined;
          if (shin && wetAt(shin[0], shin[2])) ring(shin[0], shin[2], 0.26, true);
          else ring(0, 0, 0, true);
        } else {
          const low = d.down(t);
          const sipping = Math.min(1, Math.max(0, (low - 0.86) / 0.1));
          if (wetAt(solved.muzzle[0], solved.muzzle[2])) ring(solved.muzzle[0], solved.muzzle[2], 1.3 * sipping);
        }
        // A hoof set down sends rings out for a second and a half after, each fainter than the last.
        const was = shore ? [] : poseAt(d, t - 0.45, scratch).hooves.map((h) => h[1]);
        const earlier = shore ? [] : poseAt(d, t - 0.95, scratch).hooves.map((h) => h[1]);
        const oldest = shore ? [] : poseAt(d, t - 1.5, scratch).hooves.map((h) => h[1]);
        if (g.near.x > 0) {
          // The water it carries falls from it. Drops leave at moments of their own; each is where its fall from where it left has brought it.
          const every = 0.11;
          const first = Math.floor(t / every);
          for (let j = 0; j < 8; j++) {
            const slot = first - j;
            const mark = slot * 0.731 + d.own * 57.3;
            const left = (slot + part(mark)) * every;
            const age = t - left;
            if (age < 0) continue;
            const [fall, speed] = fallen(age);
            const then = poseAt(d, left, scratch);
            // From a muzzle that has come up out of the lake: a run of drops at first, thinning as the head goes up.
            let since = 9;
            for (const a of [0.12, 0.35, 0.65, 1.0, 1.4, 1.9]) {
              if (d.down(left - a) > 0.93) {
                since = a;
                break;
              }
            }
            if (d.down(left) < 0.93 && since < 9 && part(mark * 3.7) > since / 2.1 && wetAt(then.muzzle[0], then.muzzle[2])) {
              // Keep the same drops and gravity, but start them at the lip actually drawn at launch, not at the old drinking pose.
              const mouth = (mats ? matsRelease(d, left, scratch)?.muzzle : undefined) ?? then.muzzle;
              const y = mouth[1] - 0.02 * size - fall;
              if (y > 0) drips.put(mouth[0], y, mouth[2], size * (0.006 + 0.005 * part(mark * 9.1)), speed);
            }
            // From a hoof lifted out of the lake, while it is in the air.
            if (g.own.z < -0.02) {
              then.hooves.forEach((h, k) => {
                if (h[1] - g.own.z < 0.03 * size || !wetAt(h[0], h[2])) return;
                for (let n = 0; n < 2; n++) {
                  const o = mark * (2.3 + k) + n * 0.377;
                  const y = h[1] + 0.03 * size - fall;
                  if (y > 0) drips.put(h[0] + (part(o) - 0.5) * 0.07 * size, y, h[2] + (part(o * 1.9) - 0.5) * 0.07 * size, size * (0.005 + 0.005 * part(o * 4.3)), speed);
                }
              });
            }
          }
          // From the belly of one that wades: now one drop, now another, from under the trunk between the legs.
          if (g.own.z < -0.02) {
            const slow = 0.31;
            const from = g.own.z + standing(d.build) - 0.5 * size * d.build.depth;
            for (let j = 0; j < 3; j++) {
              const slot = Math.floor(t / slow) - j;
              const mark = slot * 0.577 + d.own * 91.7;
              const age = t - (slot + part(mark)) * slow;
              if (age < 0 || part(mark * 5.3) > 0.7) continue;
              const [fall, speed] = fallen(age);
              const along = 0.15 + 0.7 * part(mark * 2.9);
              const across = 0.3 + 0.4 * part(mark * 7.7);
              const hooves = solved.hooves;
              const hind = [hooves[0][0] + (hooves[1][0] - hooves[0][0]) * across, hooves[0][2] + (hooves[1][2] - hooves[0][2]) * across];
              const fore = [hooves[2][0] + (hooves[3][0] - hooves[2][0]) * across, hooves[2][2] + (hooves[3][2] - hooves[2][2]) * across];
              const y = from - fall;
              if (y > 0) drips.put((hind[0] as number) + ((fore[0] as number) - (hind[0] as number)) * along, y, (hind[1] as number) + ((fore[1] as number) - (hind[1] as number)) * along, size * (0.006 + 0.004 * part(mark * 11.3)), speed);
            }
          }
        }
        for (let pair = 0; !shore && pair < 2; pair++) {
          const a = solved.hooves[pair * 2] as [number, number, number];
          const b = solved.hooves[pair * 2 + 1] as [number, number, number];
          const stir = Math.max(a[1], b[1]) - g.own.z;
          const at = a[1] > b[1] ? a : b;
          // A hoof that stands still leaves the water still: the ring is there while it lifts and for a moment after it is set down.
          const lifted = (from: number[]): number => Math.max(from[pair * 2] as number, from[pair * 2 + 1] as number) - g.own.z;
          const before = Math.max(0.7 * lifted(was), 0.45 * lifted(earlier), 0.25 * lifted(oldest));
          // And a leg that stands in the lake is never quite still in it: the animal breathes and shifts, and the water laps at the leg.
          if (wetAt(at[0], at[2]) && g.own.z < -0.02) ring(at[0], at[2], Math.max(0.4, Math.min(1.2, 9 * Math.max(stir, before))));
        }
      }
      unseen = false;
      drips.end();
      if (shore) {
        for (const tap of taps) {
          const age = t - tap.time;
          if (age >= 0 && age < tap.span) ring(tap.x, tap.z, shoreContactStrength(tap, age), false, age);
          if (lap >= ctx.laps.length) break;
        }
      }
      // And a faint ring round every leg that stands in the lake: the animal breathes and shifts, and the water at its legs is never quite still.
      for (const g of drawn) {
        if (shore || !g.mesh.visible || g.own.z > -0.02 || g.index >= CLOSE || g.animal.level !== undefined) continue;
        for (const h of g.solved.hooves) if (wetAt(h[0], h[2]) && h[1] - g.own.z < 0.02) ring(h[0], h[2], 0.3);
      }
      for (; lap < ctx.laps.length; lap++) {
        const slot = ctx.laps[lap];
        if (slot) slot.strength = 0;
      }
    },
    dispose: () => {
      cards.dispose();
      drips.dispose();
      heelShade.removeFromParent();
      heelShade.dispose();
      shore.dispose();
      withHock.dispose();
      rear.dispose();
      mid.dispose();
      far.dispose();
      for (const g of drawn) g.material.dispose();
    },
  };
}
