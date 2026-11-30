// The surfaces of a ridge-runner in the light of the rig: the skin (hide, paws, claws, the bare face), the coat (locks in clumps, cut from
// the picture of the coat), the tendrils.
import { NOISE_GLSL, RIG_GLSL, RIG_UNIFORMS_GLSL } from '../shared/glsl';

// The light on an animal. In the open it is the rig's, as on any surface. Inside the canal the land's map knows nothing of the roof, so the
// animal takes its light from the mouth alone: the dusk and the storm seen through it, and the lightning as it lights the snow and the air outside.
export const LIGHT_GLSL = /* glsl */ `
uniform vec4 uDoor;
uniform float uDoorArea;
uniform float uDoorGain;
uniform vec3 uDoorNear;
float runnerOpen(vec3 p) {
  vec4 land = landAt(p.xz);
  float vis = mix(land.g, 1.0, clamp((p.y - land.r) / 80.0, 0.0, 1.0));
  float roof = CANAL_FLOOR + land.a;
  float under = smoothstep(0.3, 1.0, land.a) * smoothstep(roof + 1.5, roof + 0.5, p.y);
  return mix(vis, min(land.b * uUnder, 1.0), under);
}
vec3 runnerLight(vec3 p, vec3 n) {
  vec3 e;
  if (uDoor.w < 0.5) {
    e = skyIrradiance(n) * runnerOpen(p) + emitterIrradiance(p, n) * min(1.0, 4.0 * skyOpen(p));
  } else {
    // Inside the canal the two mouths are the windows, as they are for the rock about it: cold light on what faces them, by the share
    // of the sky each holds from there, and a part of it from all round off the ice and the rimed wall.
    vec3 d = uDoor.xyz - p;
    vec3 back = uDoorNear - p;
    float d2 = dot(d, d);
    vec3 way = d * inversesqrt(d2);
    float sE = 800.0 / (d2 * 3.14159 + 800.0);
    float sM = 900.0 / (dot(back, back) * 3.14159 + 900.0);
    vec3 cold = mix(uSkyHorizon, uSkyZenith, 0.4) * 3.14159;
    // A coat holds light in itself and gives it back warmer than the ice does.
    cold = mix(cold, dot(cold, vec3(0.3, 0.5, 0.2)) * vec3(1.14, 1.0, 0.84), 0.55);
    float up = 0.75 + 0.25 * n.y;
    // The far mouth is the window; the mouth behind the lens is far off and gives the shade its little light.
    e = cold * uDoorGain * up * (sE * (0.14 + 0.86 * max(dot(n, way), 0.0)) + 0.3 * sM * (0.3 + 0.7 * max(dot(n, normalize(back)), 0.0)));
    // The flash comes in by the far mouth.
    vec3 level = normalize(vec3(way.x, 0.12, way.z));
    vec3 flash = emitterIrradiance(uDoor.xyz, level) * (1.0 / 3.14159) + uFlash;
    e += flash * uDoorArea / (d2 + uDoorArea) * (0.35 + 0.65 * max(dot(n, way), 0.0)) * 3.0;
    // Seen against the mouth, the light comes through the ends of the coat along its outline: a cold rim.
    vec3 toLens = normalize(cameraPosition - p);
    float through = pow(1.0 - abs(dot(n, toLens)), 4.0) * smoothstep(0.1, 0.8, dot(way, -toLens));
    // The rim is warm from the slit of last light at the horizon, and violet in a flash.
    vec3 warm = dot(cold, vec3(0.333)) * vec3(1.7, 0.9, 0.45);
    e += (cold * 1.5 + warm * 3.5 + flash * 3.0) * sE * 2.5 * through;
  }
  return e;
}`;

export const BONES_GLSL = /* glsl */ `
#ifdef CANAL_WALKER
uniform mat4 uBones[16];
uniform vec3 uAnkles[4];
uniform float uPawBlend;
uniform vec3 uCoatDrag;
#else
uniform mat4 uBones[12];
#endif
uniform vec4 uGround;
// b: the two bones of a place and the weight of the first.
mat4 boneOf(vec3 b) {
  return uBones[int(b.x + 0.5)] * b.z + uBones[int(b.y + 0.5)] * (1.0 - b.z);
}
#ifdef CANAL_WALKER
mat4 pawBone(int i, vec3 p, float claw) {
  mat4 leg = uBones[i];
  if (i < 8) return leg;
  vec3 d = p - uAnkles[i - 8];
  // Keep the ankle seam with the shank. Only the pad and the toes roll independently.
  float follows = max(claw, smoothstep(-0.012, 0.048, d.x) * (1.0 - smoothstep(0.015, 0.087, d.y)));
  return leg + follows * (uBones[i + 4] - leg);
}
mat4 walkerBone(vec3 b, vec3 p, float claw) {
  if (uPawBlend < 0.001) return boneOf(b);
  return pawBone(int(b.x + 0.5), p, claw) * b.z + pawBone(int(b.y + 0.5), p, claw) * (1.0 - b.z);
}
#endif
// The ground under an animal is a plane: its height at the world's origin, and its slope along x and z.
float groundY(vec3 p) {
  return uGround.x + dot(uGround.yz, p.xz);
}`;

// Where the bolt went through, in the animal's own metres at rest: uBurn is the middle of the wound and how far the burn reaches.
// 0 in the split, 1 at the edge of the bare patch, over 1 in the singed coat round it.
/** How much narrower the burn is along the body than round it, less one. */
export const BURN_NARROW = 1.5;
const BURN_GLSL = /* glsl */ `
const float BURN_NARROW = ${BURN_NARROW.toFixed(2)};
uniform vec4 uBurn;
uniform vec3 uBurnU;
float burnAt(vec3 rest) {
  if (uBurn.w <= 0.0) return 9.0;
  // Narrow along the body, long round it: the way the stroke ran over the flank.
  vec3 r = rest - uBurn.xyz;
  r += uBurnU * (dot(r, uBurnU) * BURN_NARROW);
  return length(r) / uBurn.w;
}`;

export const SKIN_VERTEX = /* glsl */ `
attribute vec3 aBones;
attribute float aKind;
${BONES_GLSL}
${BURN_GLSL}
uniform float uWhole;
#ifdef CARCASS_GROOM
uniform vec3 uBurnV;
#endif
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vRest;
varying vec3 vRestNormal;
flat varying float vKind;
#ifdef CAVE_NEAR_FEET
varying float vPawBlendMask;
#endif
void main() {
#ifdef CANAL_WALKER
  mat4 bone = walkerBone(aBones, position, step(5.5, aKind) * (1.0 - step(6.5, aKind)));
#else
  mat4 bone = boneOf(aBones);
#endif
  vec4 w = modelMatrix * bone * vec4(position, 1.0);
  vNormal = normalize(mat3(modelMatrix) * mat3(bone) * normal);
  // The dead one's wound is a hollow in its flank, not a mark on it: the hide is gone there and the lens looks into the body.
  if (uWhole > 0.5 && aKind < 1.5) {
    float into = burnAt(position) + 0.5 * smoothstep(0.45, 1.0, length(position - uBurn.xyz) / uBurn.w);
    float sink = 1.0 - smoothstep(0.25, 0.85, into);
    float cutDepth = 0.05 * sink * sink * (3.0 - 2.0 * sink);
#ifdef CARCASS_GROOM
    // The carbonized edge is not an even bevel. Its underside curls into the split at different depths.
    float along = dot(position - uBurn.xyz, uBurnV);
    float across = dot(position - uBurn.xyz, uBurnU);
    float split = sin(along * 26.0 + 0.8 * sin(along * 13.0)) + 0.45 * sin(along * 83.0 + across * 29.0);
    float lip = smoothstep(0.31, 0.48, into) * (1.0 - smoothstep(0.53, 0.77, into));
    cutDepth += 0.016 * sink * sink * (0.55 + 0.30 * split) + 0.011 * lip * (0.17 - split);
#endif
    w.xyz -= vNormal * (cutDepth * length(modelMatrix[0].xyz));
  }
  vWorld = w.xyz;
  vRest = position;
  vRestNormal = normal;
  vKind = aKind;
#ifdef CAVE_NEAR_FEET
  vPawBlendMask = step(4.5, aKind);
#endif
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const SKIN_FRAGMENT = /* glsl */ `
${RIG_GLSL}
${NOISE_GLSL}
${LIGHT_GLSL}
${BURN_GLSL}
uniform vec4 uTone;
uniform vec4 uCoat;
uniform vec4 uGround;
uniform sampler2D tShag;
uniform sampler2D tShagData;
uniform sampler2D tBurn;
uniform vec3 uBurnV;
uniform float uLockKind;
uniform float uWhole;
float groundY(vec3 p) {
  return uGround.x + dot(uGround.yz, p.xz);
}
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vRest;
varying vec3 vRestNormal;
flat varying float vKind;
#ifdef CAVE_NEAR_FEET
varying float vPawBlendMask;
#endif
const vec3 SHAG_MEAN = vec3(0.237, 0.215, 0.232);
void main() {
  // Where the picture of the burn lies, and how fast that runs over the screen: worked out here, before any branch, so that the
  // picture is read the same way in every pixel of a block.
  vec3 fromBurn = vRest - uBurn.xyz;
  vec2 burnUv = 0.5 + vec2(dot(fromBurn, uBurnU), dot(fromBurn, uBurnV)) / (max(uBurn.w, 0.001) * 2.3);
  vec2 burnDx = dFdx(burnUv);
  vec2 burnDy = dFdy(burnUv);
  // The way the surface itself faces, hollow and all.
  vec3 faceRaw = cross(dFdx(vWorld), dFdy(vWorld));
  vec3 faceN = faceRaw / max(length(faceRaw), 1e-9);
  vec3 toCamera = normalize(cameraPosition - vWorld);
  vec3 n = normalize(vNormal);
  // The close coat under the locks, from the picture of the coat, laid by place on three axes so that it is pulled long nowhere.
  vec3 w = pow(abs(normalize(vRestNormal)), vec3(4.0));
  w /= w.x + w.y + w.z;
  float s = vKind > 3.5 ? 0.3 : 0.55;
  vec3 q = vRest / s + uTone.w * 5.0;
  // How fast the place runs over the screen, found before any branch: the herd's one laying changes axis from one pixel to the next
  // along a seam, and the place itself does not jump there.
  vec3 qDx = dFdx(q);
  vec3 qDy = dFdy(q);
  vec3 shag;
  vec3 lie;
  if (uLockKind > 0.5) {
    // The herd's hide is under its locks and seen from metres away: one laying of the picture, on the axis it faces most.
    bool onX = w.x > max(w.y, w.z);
    bool onY = w.y > w.z;
    vec2 one = onX ? q.zy : (onY ? q.xz : q.xy);
    vec2 oneDx = onX ? qDx.zy : (onY ? qDx.xz : qDx.xy);
    vec2 oneDy = onX ? qDy.zy : (onY ? qDy.xz : qDy.xy);
    shag = textureGrad(tShag, one, oneDx, oneDy).rgb / SHAG_MEAN;
    lie = textureGrad(tShagData, one, oneDx, oneDy).rgb;
  } else {
    shag = (texture2D(tShag, q.zy).rgb * w.x + texture2D(tShag, q.xz).rgb * w.y + texture2D(tShag, q.xy).rgb * w.z) / SHAG_MEAN;
    lie = texture2D(tShagData, q.zy).rgb * w.x + texture2D(tShagData, q.xz).rgb * w.y + texture2D(tShagData, q.xy).rgb * w.z;
  }
  float fine = vnoise3(vRest * 90.0);
  float grain = vnoise3(vRest * vec3(14.0, 40.0, 40.0));
  n = normalize(n + 0.9 * (lie.x - 0.5) * normalize(cross(n, vec3(0.0, 1.0, 0.001))) + 0.9 * (lie.y - 0.5) * vec3(0.0, 1.0, 0.0));
  // Under the locks the roots are in each other's shade.
  // Under the herd's hair the hide is its under-coat, even in tone: no dark of the picture stands between the hairs as a spot.
  vec3 albedo = uTone.rgb * mix(shag, vec3(dot(shag, vec3(0.333))) * 0.9 + 0.25, 0.65 * uLockKind) * mix(0.45, 0.95, smoothstep(0.2, 0.7, lie.b));
  float rough = 0.95;
  float occ = 0.55;
  vec3 pelt = albedo;
#ifdef CAVE_NEAR_FEET
  float footFur = 1.0 - smoothstep(0.23, 0.40, vRest.y);
  float pawCoat = mix(step(4.5, vKind), smoothstep(0.13, 0.87, vPawBlendMask), footFur);
  albedo = mix(albedo, mix(vec3(0.035, 0.03, 0.028), uTone.rgb * shag * 0.75, 0.55 + 0.3 * fine), pawCoat);
  occ = mix(occ, 0.75, pawCoat);
#else
  if (vKind > 4.5) {
    // The paw: a short close coat, wet and dark toward the pads.
    albedo = mix(vec3(0.035, 0.03, 0.028), uTone.rgb * shag * 0.75, 0.55 + 0.3 * fine);
    occ = 0.75;
  }
#endif
  if (vKind > 5.5) {
    // A claw: dark horn, ridged along its length, worn pale at the tip, wet.
    albedo = mix(vec3(0.03, 0.026, 0.024), vec3(0.12, 0.1, 0.08), smoothstep(0.45, 0.9, grain) * 0.6);
    // The dead one's claws are seen close, on the ice before the lens: grey horn, paler along its ridges, not a black shape.
    if (uWhole > 0.5) albedo = mix(vec3(0.075, 0.062, 0.054), vec3(0.3, 0.25, 0.2), smoothstep(0.3, 0.9, grain));
    rough = 0.62;
    occ = 0.9;
  }
  if (vKind > 6.5) {
    // The face: bare dark skin, creased, where the tendrils root.
    // It is under a short coat of its own, and no edge is drawn where the coat of the head ends.
    albedo = mix(mix(vec3(0.09, 0.066, 0.068), vec3(0.26, 0.18, 0.17), 0.6 * fine + 0.4 * grain), 0.8 * pelt, 0.75);
    rough = 0.95;
    occ = 0.55;
  }
  // Rime where the hide looks up.
  // On the paws it lies in patches between the toes, not as a cap.
  float rime = smoothstep(0.45, 0.9, n.y + 0.5 * (grain - 0.5) + uCoat.w - (vKind > 4.5 ? 0.35 + 0.5 * vnoise3(vRest * 23.0) : 0.0)) * (vKind > 5.5 ? 0.35 : 0.7);
  // Out in the gale the bare of the head is under hoar, in broad patches: nothing on it is one bright point.
  if (vKind > 1.5 && vKind < 2.5 || vKind > 6.5) rime = mix(rime, 0.8 * smoothstep(0.3, 0.6, vnoise3(vRest * 7.0) + 0.25 * n.y), 1.0 - uLockKind);
  // The dead one's face is under the tendrils and wet with what ran out of it: no hoar holds there.
  if (uWhole > 0.5 && vKind > 6.5) rime *= 0.15;
#ifdef CAVE_TUFT_PELT
  // Hoar binds the short wool of the huddled coats in connected patches, with dirt still showing through.
#ifdef CAVE_NEAR_FEET
  // No hard paw/shank cutoff: at the feet, only small grains remain between the fibers.
  float pawRime = 0.22 * smoothstep(0.49, 0.73, fine) * smoothstep(0.08, 0.67, normalize(vRestNormal).y);
  rime = mix(rime, pawRime, footFur);
#else
  const float footFur = 0.0;
#endif
  if (vKind < 4.5) {
#ifdef CAVE_NEAR_FEET
    // The same pale dry undercoat between locks, fading out before the short wet pad coat.
    albedo *= 1.0 + 1.28 * (1.0 - footFur) * (1.0 - pawCoat);
#endif
    float crustSeed = vnoise3(vRest * vec3(7.0, 13.0, 9.0) + uTone.w * 13.0);
    float crest = smoothstep(0.35, 0.72, normalize(vRestNormal).y + 0.96 * (crustSeed - 0.5));
    float grainSize = length(qDx) + length(qDy);
    float grit = mix(fine, 0.5, smoothstep(0.009, 0.029, grainSize));
    float woolCrust = (1.0 - footFur) * crest * smoothstep(0.28, 0.69, 0.57 * grit + 0.34 * grain + 0.17 * crustSeed);
    n = normalize(mix(n, normalize(vNormal), (1.0 - footFur) * (0.36 + 0.38 * woolCrust)));
    albedo = mix(albedo, vec3(0.54, 0.58, 0.65) * (0.66 + 0.58 * grit), 0.85 * woolCrust);
    occ = mix(occ, 0.76, woolCrust);
    rime = max(rime * mix(0.65, 1.0, footFur), 0.61 * woolCrust);
  }
#endif
  // The dead one is seen close: what shows between its locks is the under-coat, pale and matted, with the rime in it in patches.
  if (uWhole > 0.5 && vKind < 5.5) {
    // Its own grain is drawn here, hair fine: the picture of a coat is soft at three metres and would lie blurred between the hairs.
    float hairs = vnoise3(vRest * vec3(310.0, 520.0, 310.0)) + 0.6 * vnoise3(vRest * 760.0);
    albedo = uTone.rgb * mix(shag, vec3(dot(shag, vec3(0.333))), 0.5) * mix(0.6, 1.05, smoothstep(0.2, 0.7, lie.b)) * (0.5 + 0.55 * hairs) * (vKind > 4.5 ? 0.8 : 1.0);
    rime *= 0.75 * smoothstep(0.35, 0.7, vnoise3(vRest * 17.0) + 0.3 * (fine - 0.5));
  }
  albedo = mix(albedo, vec3(0.86, 0.88, 0.92), rime);
  // Where the bolt went through: the coat is gone and the skin is charred, split, and raw in the splits.
  float d = burnAt(vRest);
  if (d < 3.0 && vKind < 1.5) {
    // The picture of the burn, laid on the flank: its split runs round the body from the spine toward the belly.
    vec2 uv = burnUv;
    vec3 pic = textureGrad(tBurn, uv, burnDx, burnDy).rgb;
    // The picture is a scorched hide as it is: a raw split, the coat singed to tight dark curls either side of it, paler outward. It is
    // laid as it was photographed, no hollow cut in it and nothing crushed to black: what the lens sees in the wound is hide and hair.
    vec2 edge = abs(uv - 0.5) * 2.0;
    float on = (1.0 - smoothstep(0.6, 0.95, max(edge.x, edge.y))) * smoothstep(0.03, 0.1, max(pic.r, max(pic.g, pic.b)));
    float raw = smoothstep(0.02, 0.1, pic.r - 1.25 * pic.g);
    vec3 hide = pic * vec3(0.95, 0.84, 0.8);
    // The split is deepest in its middle and wet there.
    hide = mix(hide, vec3(0.16, 0.045, 0.03) * (0.5 + 2.0 * pic.r), 0.6 * raw);
    albedo = mix(albedo, hide, on);
    rough = mix(rough, mix(0.92, 0.5, raw), on);
    occ = mix(occ, mix(0.85, 0.6, raw), on);
    if (uWhole > 0.5) {
      // Seen close, the split itself: open along its middle to wet meat, its lips burned black and curled, ragged along their length.
      // It wanders along its length: the hide tore where it was weakest, not along a rule.
      vec3 astray = normalize(uBurnU) * (0.05 * (vnoise3(vRest * 9.0) - 0.5) + 0.02 * (vnoise3(vRest * 31.0) - 0.5));
      float ragged = burnAt(vRest + astray) + 0.22 * (vnoise3(vRest * 29.0) - 0.5) + 0.14 * (vnoise3(vRest * 95.0) - 0.5);
      // It closes toward its ends.
      ragged += 0.5 * smoothstep(0.45, 1.0, length(vRest - uBurn.xyz) / uBurn.w);
      float core = 1.0 - smoothstep(0.42, 0.52, ragged);
      float lips = smoothstep(0.45, 0.55, ragged) * (1.0 - smoothstep(0.9, 1.3, ragged));
      // Nothing of the picture's square is left round the split: the hide there is singed dark under the coat that lies over it.
      albedo = pelt * mix(0.5, 1.0, smoothstep(0.8, 2.4, d)) * (0.7 + 0.6 * dot(pic, vec3(0.333)));
      // The meat is the picture's own raw hide, seen nearer: its fibres run down the split.
      vec3 near = textureGrad(tBurn, 0.5 + (uv - 0.5) * vec2(3.1, 1.3), burnDx * vec2(3.1, 1.3), burnDy * vec2(3.1, 1.3)).rgb;
      float fibre = vnoise3(vRest * vec3(160.0, 22.0, 160.0));
      // What is in it: dark wet tissue, nearly black in its depth, a dull red only where a fibre stands up into the light; and ice,
      // where what ran out of it froze: grey glaze in patches, and hoar on its upper lip.
      float deep = 1.0 - smoothstep(0.1, 0.45, ragged);
      float lump = vnoise3(vRest * 44.0);
      vec3 meat = mix(vec3(0.2, 0.042, 0.034), vec3(0.045, 0.014, 0.012), smoothstep(0.25, 0.75, 0.6 * fibre + 0.4 * lump)) * min(0.5 + 2.4 * dot(near, vec3(0.333)), 1.1) * mix(1.0, 0.5, deep);
      float glaze = smoothstep(0.58, 0.78, vnoise3(vRest * 21.0 + 3.0) + 0.25 * (vnoise3(vRest * 120.0) - 0.5));
      float hoar = smoothstep(0.55, 0.8, vnoise3(vRest * 260.0) + 0.5 * glaze - 0.25) * glaze;
      meat = mix(meat, vec3(0.07, 0.065, 0.07) * (0.5 + 0.8 * lump), 0.5 * glaze);
      meat = mix(meat, vec3(0.16, 0.16, 0.18), 0.35 * hoar);
      albedo = mix(albedo, (vec3(0.02, 0.015, 0.013) + 0.05 * grain) * (0.5 + 1.2 * vnoise3(vRest * 70.0)), 0.8 * lips);
#ifdef CARCASS_GROOM
      // Broken carbon scales over the torn edge; underneath them the torn grains have a softer wet sheen.
      float acrossCut = dot(fromBurn, normalize(uBurnU));
      float downCut = dot(fromBurn, uBurnV);
      vec2 crackUv = vec2(acrossCut, downCut);
      float plates = vnoise(crackUv * vec2(93.0, 56.0) + vec2(fibre, lump));
      float shale = vnoise(crackUv * vec2(155.0, 112.0) + vec2(lump * 1.4, 4.3));
      float flake = smoothstep(0.40, 0.64, plates * 0.76 + shale * 0.24);
      float charEdge = lips * (1.0 - 0.72 * core);
      vec3 coldAsh = mix(vec3(0.038, 0.033, 0.031), vec3(0.22, 0.185, 0.17), flake * (0.42 + 0.58 * shale));
      albedo = mix(albedo, coldAsh, 0.72 * charEdge);
      float pools = smoothstep(0.37, 0.66, vnoise(crackUv * vec2(34.0, 19.0) + 9.2));
      float tornFibre = vnoise(vec2(acrossCut * 69.0 + 3.2 * pools, downCut * 23.0 - 1.4 * shale));
      float strands = smoothstep(0.42, 0.68, 0.71 * tornFibre + 0.29 * shale);
      meat = mix(meat * vec3(0.83, 0.95, 0.93), vec3(0.24, 0.086, 0.069) * (0.74 + 0.58 * shale), 0.56 * strands * (1.0 - 0.72 * deep));
      meat = mix(meat, vec3(0.11, 0.106, 0.112), 0.39 * glaze * pools);
#endif
      albedo = mix(albedo, meat, core);
      rough = mix(rough, mix(0.22, 0.1, glaze) + 0.3 * hoar, core);
      rough = mix(rough, 0.8, lips * (1.0 - core));
      occ = mix(occ, mix(0.8, 0.45, deep), core);
      // The meat lies under the lips of the hide: lit as the hollow faces, its fibres standing in it.
      vec3 inN = dot(faceN, toCamera) < 0.0 ? -faceN : faceN;
      n = normalize(mix(n, inN, 0.45 * max(core, 0.6 * lips)) + 0.55 * core * vec3(vnoise3(vRest * 60.0) - 0.5, 0.35 * (fibre - 0.5), vnoise3(vRest * 60.0 + 9.0) - 0.5));
#ifdef CARCASS_GROOM
      vec3 gutter = cross(inN, vec3(0.0, 1.0, 0.004));
      vec3 flanks = cross(gutter, inN);
      n = normalize(n + gutter * ((flake - 0.5) * charEdge + 0.48 * core * (tornFibre - 0.5))
                      + flanks * (0.52 * (shale - 0.5) * (charEdge + core)));
      rough = mix(rough, 0.25 + 0.29 * (1.0 - pools) + 0.18 * hoar, core);
      rough = mix(rough, 0.73 + 0.17 * flake, charEdge);
#endif
    }
  }
  // A limb that lies against the split is singed as the flank is: no pale hide stands beside the wound.
  if (uWhole > 0.5 && vKind > 1.5) albedo *= mix(0.3, 1.0, smoothstep(0.7, 2.2, d));
#ifdef CARCASS_GROOM
  // Refrozen slush beneath the fur, darkest where the hide presses into the snow.
  float lowEdge = 1.0 - smoothstep(0.006, 0.067, vWorld.y - groundY(vWorld));
  float stuck = lowEdge * (1.0 - 0.55 * smoothstep(4.5, 6.5, vKind));
  float dirty = vnoise3(vRest * vec3(37.0, 53.0, 41.0));
  float flecks = stuck * smoothstep(0.32, 0.69, 0.61 * dirty + 0.31 * grain + 0.15 * fine);
  albedo *= 1.0 - 0.17 * stuck * (1.0 - dirty);
  albedo = mix(albedo, vec3(0.48, 0.51, 0.57) * (0.63 + 0.53 * fine), 0.69 * flecks);
  rough = mix(rough, 0.79, flecks);
#endif
  vec3 e = runnerLight(vWorld, n) * occ;
  vec3 c = albedo * e / 3.14159;
  float nv = clamp(dot(n, toCamera), 0.0, 1.0);
  vec3 r2 = reflect(-toCamera, n);
  r2.y = abs(r2.y);
  // A dry coat has no gleam worth its light: only the wet and the horn are asked for one.
  if (rough < 0.9) c += (0.04 + 0.5 * pow(1.0 - nv, 5.0)) * (1.0 - rough) * (1.0 - rough) * runnerLight(vWorld, normalize(r2 + n)) * occ / 3.14159;
  gl_FragColor = vec4(rigOut(c), 1.0);
}`;

// The coat as hair: every lock is a handful of strands. Each strand leaves the hide at its own place round the lock's root, runs down
// the lock's curve with its own bends, and is drawn toward the others at the end, as a wet coat mats: so a lock is a clump with loose
// hairs round it and not a blade. A strand is never finer than a pixel of the film: finer, it is drawn a pixel wide and fainter.
export const STRAND_VERTEX = /* glsl */ `
attribute vec3 aRoot;
attribute vec3 aCtrl;
attribute vec3 aTip;
attribute vec4 aCard;
attribute vec4 aLockBones;
attribute vec4 aStrand;
#ifdef CAVE_REST_PELT
attribute vec4 aFiberFrame;
varying vec3 vRestPelt;
#endif
${RIG_GLSL}
${LIGHT_GLSL}
${BONES_GLSL}
uniform vec4 uCoat;
uniform float uLockKind;
uniform float uWhole;
// x: how broad a strand is, as a share of its lock. y: how far the strands of a lock stand apart at the root, in locks' widths.
// z: how much of that is left at the end. w: how much a strand wanders off its lock.
uniform vec4 uStrand;
// x: how long the hair is, as a share of its lock. y: how much the rime clots on it. z: how much of the coat that looks up is crusted.
uniform vec4 uHair;
varying vec3 vLight;
varying vec3 vFrostLight;
varying vec4 vAt;
varying vec4 vInfo;
void main() {
#ifdef CANAL_WALKER
  mat4 bone = modelMatrix * walkerBone(aLockBones.xyz, aRoot, 0.0);
#else
  mat4 bone = modelMatrix * boneOf(aLockBones.xyz);
#endif
  float size = length(modelMatrix[0].xyz);
  vec3 r = (bone * vec4(aRoot, 1.0)).xyz;
  vec3 c = (bone * vec4(aCtrl, 1.0)).xyz;
  vec3 e = (bone * vec4(aTip, 1.0)).xyz;
#ifdef CANAL_WALKER
  // The roots stay with the skin. The loose flank follows a fraction of a stride later.
  float flank = 1.0 - step(1.5, aLockBones.w);
  vec3 drag = mat3(modelMatrix) * uCoatDrag * flank;
  c += 0.27 * drag;
  e += drag;
#endif
  float seed = aCard.y;
  float hair = aStrand.x;
  float hairAng = fract(aStrand.y + seed * 7.0);
  float hairLong = fract(aStrand.z + seed * 3.1);
  float hairOut = fract(aStrand.w + seed * 5.3);
  float span = distance(r, e);
  // The body under the lock, as the lens sees it: a lock on the side turned from the lens is behind the body and is not drawn.
  vec3 nb = normalize(c - mix(r, e, 0.45) + vec3(0.0, 1e-4, 0.0));
  if (dot(nb, normalize(cameraPosition - r)) < (uWhole > 0.5 ? -0.4 : -0.25)) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  // The wind in the coat: a gust is a front that crosses the animal, slowly; the coat lifts as it passes and falls back behind it, the
  // end of a lock most, and each hair a moment after its lock. Nothing in it shakes of itself: with no gust the coat is still.
  float front = max(0.0, sin(uTime * 1.7 - dot(r, uWind.xyz) * 1.4 + 0.8 * sin(uTime * 0.6) - 0.5 * hair));
  float sway = sin(uTime * (1.3 + 0.9 * seed) + seed * 40.0 + 2.0 * hair);
  float gust = 2.4 * front * front * (1.0 + 0.25 * sway) - 0.4 * front;
  vec3 blow = (uWind.xyz * (0.2 * uCoat.y) + vec3(0.0, 0.05 * uCoat.y, 0.0) * sway) * gust;
  e += blow * span;
  c += blow * span * 0.35;
  e.y = max(e.y, groundY(e) + 0.012);
  // Each hair has its own length; a few are long and stand off the lock.
  float stray = step(0.86, hairOut);
  // Under the long hair is the under-coat: short, close, standing every way, and never drawn together.
  float low = position.z;
  // Where the coat looks up the rime has it: the hair there is short under its load and frozen into white points, lock by lock.
  float crusted = uHair.z * smoothstep(0.75, 1.15, nb.y + uCoat.w + 0.7 * (min(aCard.z, 1.0) - 0.5)) * aCard.w * step(0.3, fract(seed * 6.1));
  float reach = mix(0.5, 1.0, hairLong) * uHair.x * mix(1.0, 0.42, low) * (1.0 - 0.35 * crusted);
#ifdef CAVE_REST_PELT
  // Frozen locks lie in adjoining packets instead of turning white at the end of every hair.
  float crown = smoothstep(0.06, 0.77, aFiberFrame.y);
  float pack = smoothstep(0.36, 0.70, aFiberFrame.w + 0.17 * crown);
  reach *= 1.0 + low * (0.10 + 0.28 * crown * pack);
#endif
  float t = position.y * reach;
  vec3 p = mix(mix(r, c, t), mix(c, e, t), t);
  vec3 way = normalize(mix(c - r, e - c, t) + vec3(0.0, 1e-5, 0.0));
  vec3 toCamera = normalize(cameraPosition - p);
  vec3 side = normalize(cross(way, toCamera));
  vec3 off = normalize(cross(side, way));
  float w = aCard.x * size * (1.0 - 0.38 * uLockKind);
  // Round the root they stand apart, on a disc; toward the end they are drawn together, the strays less.
  float ang = 6.2832 * hairAng;
  float rad = sqrt(0.08 + 0.92 * hairOut) * uStrand.y * w * (1.0 + 0.9 * low);
  float together = mix(mix(1.0, mix(uStrand.z * (1.0 - 0.7 * crusted), 0.75, stray), smoothstep(0.0, 1.0, t)), 1.0 + 0.5 * t, low);
  // No hair is straight: each is bent its own way, more toward its end.
  float bendA = sin(t * (3.0 + 5.0 * fract(hair * 3.3)) + hair * 40.0 + seed * 9.0);
  float bendB = sin(t * (7.0 + 6.0 * fract(hair * 5.9)) + hair * 71.0 + seed * 23.0);
  float lockKink = sin(t * (4.0 + 5.0 * fract(seed * 3.3)) + seed * 40.0) + 0.5 * sin(t * (11.0 + 6.0 * fract(seed * 5.9)) + seed * 71.0);
  float wander = uStrand.w * w * t * (1.0 + 1.5 * stray);
  // And crimped, as a matted coat is: short waves down its length, its own.
  float crimp = 0.22 * w * smoothstep(0.05, 0.4, t) * sin(t * (23.0 + 14.0 * fract(hair * 8.3 + seed)) + hair * 90.0 + seed * 31.0);
  p += side * (cos(ang) * rad * together + 0.55 * w * lockKink * t + wander * (bendA + 0.4 * bendB) + crimp)
     + off * (sin(ang) * rad * together * 0.6 + wander * 0.6 * (bendB - 0.3 * bendA) + 0.35 * w * stray * t * (2.0 - t));
#ifdef CAVE_REST_PELT
  // The frozen middle of a lock bends as a packet; individual hair ends still peel away from it.
  float bow = 4.0 * position.y * (1.0 - position.y) * (0.28 + 0.72 * pack);
  float grainSide = sin(14.0 * aRoot.x - 19.0 * aRoot.z + 4.0 * aFiberFrame.w);
  vec3 coatNormal = normalize(mat3(bone) * aFiberFrame.xyz);
  vec3 clothRaw = cross(way, coatNormal);
  vec3 clothSide = clothRaw * inversesqrt(max(dot(clothRaw, clothRaw), 1e-8));
  p += w * bow * (0.86 * grainSide * clothSide + 0.30 * pack * coatNormal);
  p += w * low * crown * pack * position.y * (0.72 + 0.55 * hairOut) * coatNormal;
#endif
  // And none stands straight, however narrow its lock: each curls over toward its end by a share of its own length, its own way.
  float curlAng = 6.2832 * fract(hair * 6.1 + seed * 1.7);
  float curl = span * t * t * (0.05 + 0.09 * fract(hair * 4.7 + seed * 2.9)) * (1.0 + stray) * (1.0 - 0.6 * low);
  p += (side * cos(curlAng) + off * sin(curlAng)) * curl - vec3(0.0, 0.6 * curl * stray, 0.0);
  // How broad it is: it thins to its end, and is never finer than a pixel of the film.
  float far = length(cameraPosition - p);
  float pixel = 2.0 * far / (projectionMatrix[1][1] * 1080.0);
  float taper = 1.0 - smoothstep(0.55, 1.0, position.y);
  // How much this lock is frosted: it looks up, and it is on the weather side. Rime is not paint on a hair: it stands on it, in
  // clots, and the hair is that much the thicker under it.
  float outline = pow(max(1.0 - abs(dot(nb, toCamera)), 0.0), 3.0) * (1.0 - uDoor.w);
  float up = nb.y - 0.7 * outline;
  float rimed = smoothstep(0.7, 1.2, up + uCoat.w + 0.7 * (min(aCard.z, 1.0) - 0.5)) * aCard.w;
  float clot = rimed * step(0.45, fract(hair * 5.1 + seed * 2.3)) * smoothstep(0.2, 0.5, t) * (0.6 + 0.4 * sin(t * (17.0 + 9.0 * fract(hair * 2.9)) + hair * 50.0));
  float own = uStrand.x * w * (0.7 + 0.6 * fract(hair * 7.7)) * (0.25 + 0.75 * taper) * (1.0 + uHair.y * max(clot, 0.0) + 1.2 * crusted * (1.0 - low));
#ifdef CAVE_REST_PELT
  float join = smoothstep(0.08, 0.36, t) * (1.0 - smoothstep(0.52, 0.88, t));
  own *= 1.0 + 0.23 * join * pack * smoothstep(0.10, 0.84, fract(hair * 9.73 + aCard.z));
  own *= 1.0 + low * (0.13 + 0.54 * crown * pack);
#endif
  // Under the lens the coat is seen hair by hair: there each is a little the broader, so that the coat closes and nothing shows between.
  own *= 1.0 + 0.6 * uWhole * (1.0 - smoothstep(1.2, 3.2, far));
  float drawn = max(own, 0.75 * pixel);
  p += side * (position.x * drawn);
  // Hair takes light from all round: it is lit as something between its lock's way out of the body and the open sky, and each hair
  // a little its own way.
  vec3 n = normalize(nb + vec3(0.0, 0.3, 0.0) + side * (0.3 * cos(ang)) + toCamera * 0.2);
  float occ = mix(0.34 + 0.2 * uDoor.w, 1.0, smoothstep(0.0, 0.7, t)) * (0.7 + 0.5 * fract(seed * 3.77)) * (0.82 + 0.36 * fract(hair * 9.1));
  vec3 lit = runnerLight(p, n) / 3.14159;
  vLight = lit * occ;
  vFrostLight = lit * (uLockKind > 0.5 ? 1.1 : 1.25);
#ifdef CAVE_REST_PELT
  vec3 doorWay = normalize(uDoor.xyz - p);
  float towardDoor = smoothstep(0.04, 0.79, dot(doorWay, -toCamera));
  float litRim = (1.0 - abs(dot(coatNormal, toCamera))) * towardDoor;
  float washed = smoothstep(-0.18, 0.61, dot(coatNormal, doorWay));
  vFrostLight *= 1.0 + 0.71 * pack * crown * max(washed, 0.54 * litRim);
  vRestPelt = vec3(pack * (0.24 + 0.76 * crown), litRim * litRim, low * crown * pack);
#endif
  // x across the strand, y along the lock, z the hair's own number, w how much of the pixel it fills.
  vAt = vec4(position.x, t, fract(hair * 13.7 + seed) * (1.0 - 0.3 * low), clamp(own / drawn, 0.0, 1.0) * (1.0 - smoothstep(0.93, 1.0, position.y)));
  // The loose hairs that stand off the coat where it looks up are hoar from their middle: the outline bristles white.
  vInfo = vec4(max(aCard.z, 2.2 * max(crusted * (1.0 - low), stray * step(0.15, up) * step(0.3, fract(hair * 3.7 + seed)))), position.y, up, aCard.w);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

export const STRAND_FRAGMENT = /* glsl */ `
${RIG_UNIFORMS_GLSL}
uniform float uLockKind;
uniform float uWhole;
uniform vec4 uTone;
uniform vec4 uCoat;
varying vec3 vLight;
varying vec3 vFrostLight;
varying vec4 vAt;
varying vec4 vInfo;
#ifdef CAVE_REST_PELT
varying vec3 vRestPelt;
#endif
void main() {
  float u = vAt.x;
  float t = vAt.y;
  float own = vAt.z;
  // Round: lit across its middle, let go at its edges.
  float round_ = sqrt(max(0.0, 1.0 - u * u));
  float alpha = vAt.w * smoothstep(0.0, 0.55, 1.0 - abs(u));
  float singe = 1.0 - vInfo.w;
  // Cream, each hair its own shade; wet and dark toward the root, where the coat is matted, and paler at its dry end.
  vec3 albedo = uTone.rgb * mix(vec3(0.76, 0.66, 0.54), vec3(1.0, 0.95, 0.87), smoothstep(0.0, 0.8, t)) * (0.8 + 0.5 * own);
  albedo *= mix(uLockKind > 0.5 ? 0.62 : mix(0.45, 0.82, uWhole), 1.0, smoothstep(0.0, 0.55, t));
  albedo = mix(albedo, vec3(0.02, 0.016, 0.014), singe * (0.45 + 0.55 * t));
  vec3 c = albedo * vLight * (0.6 + 0.4 * round_);
  // Rime: on the hair that looks up it lies along the outer half; on the rest it sits at the ends. The clotted spikes round the burn
  // are white from their middle.
  float ring = smoothstep(0.02, 0.2, singe) * (1.0 - smoothstep(0.4, 0.75, singe));
  float frost = smoothstep(0.7, 1.2, vInfo.z + uCoat.w + 0.7 * (min(vInfo.x, 1.0) - 0.5) + 0.9 * ring);
  // It is in grains along a hair, not a coat of paint on it.
  float grains = 0.5 + 0.5 * sin(vInfo.y * (38.0 + 30.0 * own) + own * 90.0);
  float lies = frost * smoothstep(0.12, 0.5, t) * smoothstep(0.2, 0.6, own + 0.6 * frost) * (0.45 + 0.55 * smoothstep(0.2, 0.7, grains));
  float bead = smoothstep(0.78, 0.97, vInfo.y) * step(0.35, fract(own * 7.7));
  float white = clamp(max(max(lies, 0.8 * bead) * (1.0 - singe), smoothstep(1.5, 2.0, vInfo.x) * smoothstep(0.15, 0.6, t)), 0.0, 1.0);
  vec3 frostTint = vec3(0.86, 0.89, 0.94);
#ifdef CAVE_REST_PELT
  float crust = smoothstep(0.23, 0.76, vRestPelt.x + 0.15 * (own - 0.5));
  float ridge = smoothstep(0.035, 0.27, t) * (1.0 - smoothstep(0.56, 0.93, t));
  float patches = 0.5 + 0.5 * sin(vInfo.y * (19.0 + 8.0 * own) + 14.0 * own + 5.0 * vRestPelt.x);
  float grit = smoothstep(0.22, 0.78, 0.51 * patches + 0.36 * grains + 0.13 * own);
  float crystals = crust * ridge * (0.46 + 0.50 * grit);
  float snowPack = smoothstep(0.39, 0.77, vRestPelt.z) * smoothstep(0.11, 0.70, vInfo.y);
  white = max(max(white * 0.69, crystals), snowPack * (0.64 + 0.36 * grit));
  frostTint = mix(mix(vec3(0.81, 0.86, 0.94), vec3(0.94, 0.97, 1.0), grit), vec3(0.92, 0.88, 1.0), 0.46 * vRestPelt.y);
  frostTint *= 1.0 + snowPack * (0.12 + 0.24 * grit);
  c *= 1.0 - 0.11 * crust * (1.0 - ridge);
#endif
  c = mix(c, frostTint * vFrostLight * (0.75 + 0.25 * round_), white);
  if (alpha < 0.03) discard;
  gl_FragColor = vec4(c * (1.0 - uSolo), alpha);
}`;


// A front arrives at the roots at different times, then takes time to reach the loose ends.
const CARCASS_WIND_GLSL = /* glsl */ `
uniform vec3 uGustAt;
vec2 carcassWind(vec3 root, float reach) {
  vec2 offset = root.xz - uGustAt.xz;
  float run = dot(offset, uWind.xz);
  float lane = dot(offset, vec2(-uWind.z, uWind.x));
  float front = 5.4 * uTime - 4.2 * run - 1.6 * reach + 0.85 * sin(1.8 * uTime + 1.7 * lane);
  return vec2(smoothstep(-0.33, 0.93, sin(front) + 0.24 * sin(0.63 * front + 2.3 * lane)),
              sin(10.1 * uTime - 8.2 * run - 3.9 * reach + 1.7 * lane));
}`;

export const CARCASS_STRAND_VERTEX = /* glsl */ `
attribute vec3 aRoot;
attribute vec3 aCtrl;
attribute vec3 aTip;
attribute vec4 aCard;
attribute vec4 aStrand;
attribute vec4 aFiberFrame;
attribute vec4 aLockBones;
${RIG_GLSL}
${LIGHT_GLSL}
${BONES_GLSL}
${BURN_GLSL}
${NOISE_GLSL}
${CARCASS_WIND_GLSL}
varying vec3 vLight;
varying vec4 vFiber;
varying vec4 vGroom;
varying float vSleet;
varying float vWetRim;
void main() {
  vec3 r = (modelMatrix * vec4(aRoot, 1.0)).xyz;
  vec3 n = normalize(mat3(modelMatrix) * aFiberFrame.xyz);
  vec3 toLens = normalize(cameraPosition - r);
  if (dot(n, toLens) < -0.53) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec3 c = (modelMatrix * vec4(aCtrl, 1.0)).xyz;
  vec3 e = (modelMatrix * vec4(aTip, 1.0)).xyz;
  vec3 flow = e - r;
  float span = max(length(flow), 1e-4);
  flow /= span;
  vec3 lateral = cross(flow, n);
  if (dot(lateral, lateral) < 1e-9) lateral = cross(flow, abs(flow.y) < 0.85 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0));
  lateral = normalize(lateral);
  vec3 loft = cross(lateral, flow);
  float under = position.z;
  float arc = position.y;
  float seed = aCard.y;
  float hair = aStrand.x;
  float rank = fract(aStrand.w + 5.3 * seed);
  float stray = smoothstep(0.77, 0.96, rank) * (1.0 - under);
  float angle = 6.2831853 * fract(aStrand.y + 7.0 * seed);
  float w = aCard.x * length(modelMatrix[0].xyz);
  float weather = aFiberFrame.w + 0.14 * (aCard.z - 0.5);
  float crust = smoothstep(0.13, 0.86, n.y + 0.66 * (weather - 0.48))
              * smoothstep(0.27, 0.69, weather + 0.23 * rank + 0.15 * n.y) * aCard.w;
  float reach = mix(0.49, 0.96, fract(aStrand.z + 3.1 * seed)) * (1.0 - 0.31 * crust);
  // Use the rest-space burn field. Leave the body's outside silhouette and the hair away from this rim alone.
  float rootDist = burnAt(aRoot);
  float driftDist = burnAt(0.31 * aRoot + 0.48 * aCtrl + 0.21 * aTip);
  float nearRim = (1.0 - step(1.5, aLockBones.w))
    * smoothstep(0.59, 0.82, rootDist) * (1.0 - smoothstep(1.37, 1.99, min(rootDist, driftDist)))
    * smoothstep(0.06, 0.42, dot(n, toLens));
  float lockPatch = vnoise3(aRoot * vec3(21.0, 29.0, 23.0) + vec3(8.7, 17.2, 4.9));
  float pressedLock = smoothstep(0.27, 0.74, lockPatch);
  float reachHere = mix(reach + 0.13 * stray, 0.42 * reach, under);
  // A few uneven locks remain over the wet hide, with smaller, tighter roots between them.
  float trim = nearRim * mix(0.63, 0.28, pressedLock) * mix(0.91, 1.09, rank) * (1.0 - 0.35 * under);
  float t = arc * reachHere * (1.0 - trim);
  vec3 p = mix(mix(r, c, t), mix(c, e, t), t);

  // Lay and crimp are in the hide's frame. Only the thin coverage quad turns toward the lens.
  float gathered = mix(1.0, 0.23 + 0.52 * rank, t) * (1.0 - nearRim * (0.18 + 0.13 * pressedLock) * smoothstep(0.0, 0.45, arc));
  float spread = w * sqrt(0.15 + 0.85 * rank) * gathered * (1.0 + 0.7 * under);
  float knot = fract(aCard.z * 2.372 + 0.71);
  float bowPitch = 3.1 + 3.4 * knot;
  float wavePitch = 5.0 + 4.5 * rank;
  float wavePhase = t * wavePitch + 37.0 * seed + 3.7 * hair;
  float bow = sin(t * bowPitch) * (2.0 * knot - 1.0);
  float wave = sin(wavePhase);
  float crimp = sin(t * (16.0 + 14.0 * rank) + 38.0 * hair + 11.0 * seed);
  float curlScale = span * (0.022 + 0.12 * stray + 0.043 * rank);
  float curl = t * curlScale * (0.25 + 0.75 * t);
  float knotBend = span * (0.16 * bow + 0.078 * wave * t);
  float swing = angle + 1.8 * wave * t;
  float lift = angle + 2.7 * wave * t;
  float lofted = sin(lift) * (0.54 * spread + curl) + (0.24 * crimp + 0.39 * wave) * w * t;
  p += lateral * (cos(swing) * (spread + curl) + 0.48 * crimp * w * t + knotBend) + loft * lofted;

  float above = p.y - groundY(p);
  float sleet = 1.0 - smoothstep(0.010, 0.068, above);
  float free = smoothstep(0.008, 0.09, above) * t * t * (1.0 - 0.66 * crust) * aCard.w;
  vec2 gale = carcassWind(r, t + 0.07 * hair);
  vec3 crosswind = vec3(-uWind.z, 0.0, uWind.x);
  vec3 push = uWind.xyz * (0.47 * gale.x + 0.075 * gale.y - 0.07)
            + crosswind * (0.068 * gale.y)
            + vec3(0.0, (0.105 + 0.10 * stray) * gale.x + 0.075 * gale.y, 0.0);
  p += span * (free * push + sleet * t * 0.12 * vec3(flow.x, 0.0, flow.z));
  p.y = max(p.y, groundY(p) + 0.003 + 0.002 * rank);
  // Point the coverage quad along the broad bend, not along the undecorated lock. The fine crimp sits inside it.
  float change = wave + t * wavePitch * cos(wavePhase);
  float bendDeriv = span * (0.16 * cos(t * bowPitch) * bowPitch * (2.0 * knot - 1.0) + 0.078 * change);
  float grow = curlScale * (0.25 + 1.5 * t);
  float slideDeriv = bendDeriv - 1.8 * sin(swing) * change * (spread + curl) + cos(swing) * grow;
  float loftDeriv = 2.7 * cos(lift) * change * (0.54 * spread + curl) + sin(lift) * grow;
  vec3 tangent = normalize(2.0 * mix(c - r, e - c, t) + lateral * slideDeriv + loft * loftDeriv
                         + span * t * 0.55 * free * push + vec3(0.0, 1e-5, 0.0));
  vec3 view = cameraPosition - p;
  float far = length(view);
  toLens = view / max(far, 1e-4);
  vec3 side = cross(tangent, toLens);
  side = dot(side, side) > 1e-10 ? normalize(side) : lateral;
  float pixel = 2.0 * far / (projectionMatrix[1][1] * 1080.0);
  float taper = 1.0 - 0.80 * smoothstep(0.45, 0.99, arc);
  float pellet = smoothstep(0.18, 0.8, 0.5 + 0.5 * sin(arc * (16.0 + 17.0 * rank) + 83.0 * seed));
  float own = w * mix(0.041, 0.101, rank) * taper * (1.0 + 1.55 * crust * pellet) * mix(1.0, 0.8, under);
  float drawn = max(own, 0.53 * pixel);
  p += side * (position.x * drawn);
  float softShadow = mix(0.43, 1.0, smoothstep(0.0, 0.61, arc)) * mix(0.64, 1.0, smoothstep(0.01, 0.15, above));
  vLight = runnerLight(p, normalize(n + loft * (0.10 + 0.37 * cos(angle)) + vec3(0.0, 0.18, 0.0))) * (softShadow / 3.14159265);
  float angleToLight = dot(tangent, normalize(KEY_DIR + toLens));
  float highlight = pow(max(0.0, 1.0 - angleToLight * angleToLight), 10.0)
                  * mix(0.24, 0.82, smoothstep(-0.6, 0.7, dot(n, KEY_DIR)));
  vFiber = vec4(position.x, arc, fract(hair * 13.7 + seed), min(1.0, own / drawn));
  vGroom = vec4(crust, 1.0 - aCard.w, highlight, under + 0.89 * aFiberFrame.w);
  vSleet = sleet;
  vWetRim = nearRim * mix(0.62, 1.0, 1.0 - pressedLock);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

export const CARCASS_STRAND_FRAGMENT = /* glsl */ `
${RIG_UNIFORMS_GLSL}
${NOISE_GLSL}
uniform vec4 uTone;
varying vec3 vLight;
varying vec4 vFiber;
varying vec4 vGroom;
varying float vSleet;
varying float vWetRim;
void main() {
  float arc = vFiber.y;
  float seed = vFiber.z;
  float width = fwidth(arc);
  float under = floor(vGroom.w);
  float weather = fract(vGroom.w) / 0.89;
  float profile = sqrt(max(0.0, 1.0 - vFiber.x * vFiber.x));
  float alpha = smoothstep(0.0, 0.57, 1.0 - abs(vFiber.x)) * vFiber.w * (1.0 - smoothstep(0.88, 1.0, arc));
  float salt = vnoise(vec2(arc * (6.0 + 8.0 * seed) + 37.0 * seed, 28.0 * seed + 5.0));
  salt = mix(salt, 0.5, smoothstep(0.014, 0.08, width));
  float ice = smoothstep(0.31, 0.80, vGroom.x * (0.28 + 1.03 * salt)) * smoothstep(0.12, 0.56, arc) * (1.0 - 0.15 * under);
  ice *= 1.0 - vWetRim * mix(0.87, 0.41, smoothstep(0.39, 0.96, arc) * salt);
  float ash = smoothstep(0.14, 0.85, vGroom.y);
  float damp = (1.0 - ice) * (1.0 - 0.48 * smoothstep(0.3, 0.94, arc));
  vec3 tip = mix(vec3(0.59, 0.52, 0.44), vec3(0.90, 0.87, 0.79), smoothstep(0.28, 0.70, weather));
  vec3 base = mix(vec3(0.32, 0.27, 0.23), tip, smoothstep(0.0, 0.85, arc)) * mix(0.60, 1.13, seed);
  base *= mix(uTone.rgb, vec3(1.0), 0.6);
  base = mix(base, vec3(0.044, 0.036, 0.03), ash * (0.48 + 0.37 * salt));
  base *= 1.0 - 0.35 * vSleet * (1.0 - salt);
  // Ash-brown roots carry the remaining pale tips instead of a white band from root to end.
  vec3 wetRoot = mix(vec3(0.09, 0.067, 0.055), vec3(0.23, 0.17, 0.14), seed);
  base = mix(base, wetRoot, vWetRim * (0.75 - 0.52 * smoothstep(0.14, 0.95, arc)));
  base = mix(base, vec3(0.88, 0.90, 0.93), max(ice, 0.43 * vSleet * smoothstep(0.55, 0.83, salt) * (1.0 - ash)));
  vec3 sheen = vec3(0.81, 0.87, 0.95) * vGroom.z * (damp * (0.06 + 0.09 * vSleet) + ice * (0.02 + 0.09 * salt));
  vec3 c = vLight * (base * (0.62 + 0.38 * profile) + sheen * profile);
  if (alpha < 0.018) discard;
  gl_FragColor = vec4(c * (1.0 - uSolo), alpha);
}`;

export const TENDRIL_VERTEX = /* glsl */ `
attribute vec4 aHang;
attribute vec4 aLimb;
${RIG_GLSL}
${LIGHT_GLSL}
${BONES_GLSL}
#ifdef CARCASS_GROOM
${CARCASS_WIND_GLSL}
${NOISE_GLSL}
varying vec3 vFringe;
#endif
uniform vec4 uFace;
uniform vec4 uLead;
uniform vec4 uWrithe;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vAt;
varying vec3 vLit;
varying vec3 vGleam;
// aHang: where it leaves the face (up and across on it), how it splays, and its side; aLimb: length, thickness, how much it curls, a seed.
// The middle of a tendril at t along it, in metres from its root. uWrithe.x: how alive it is. uWrithe.y: 0 hanging from a living animal,
// 1 spilled over the ground from a dead one.
vec3 pathAt(float t, vec3 lead, vec3 across, float seed) {
  vec3 down = vec3(0.0, -1.0, 0.0);
  // Alive, a tendril hangs, and a slow wave runs down it, each at its own pace; its end curls and feels about.
  float pace = 0.9 + 1.3 * fract(seed * 5.7);
  float wr = uWrithe.x * (0.25 + 0.75 * t);
  float s1 = sin(uTime * pace - t * 4.0 + seed * 30.0);
  float s2 = sin(uTime * pace * 0.63 - t * 6.5 + seed * 17.0);
  float curl = aLimb.z * t * t * (1.0 + 0.5 * uWrithe.x * sin(uTime * pace * 0.8 + seed * 9.0));
  vec3 hangs = lead * (0.3 * t - 0.12 * t * t) + down * (0.25 * t + 0.6 * t * t) + across * (0.12 * wr * s1 + 0.09 * aHang.w * t + 0.05 * sin(t * 7.0 + seed * 50.0))
    + lead * (0.1 * wr * s2 - 0.35 * curl * t) + down * (-0.25 * curl * t);
  // Dead, it lies fanned over the rock where the head fell: slack, kinked like a root, arched off the ground and frozen so, its end curled.
  float fan = 1.3 * aHang.w;
  vec3 flatLead = normalize(vec3(lead.x, 0.0, lead.z));
  vec3 flatAcross = vec3(-flatLead.z, 0.0, flatLead.x);
  vec3 dir = flatLead * cos(fan) + flatAcross * sin(fan);
  vec3 sideways = vec3(-dir.z, 0.0, dir.x);
  float bend = (fract(seed * 7.3) - 0.5) * 2.0;
  float hook = aLimb.z * smoothstep(0.55, 1.0, t);
  float arch = fract(seed * 3.1);
  vec3 spilled = dir * (t - 0.2 * hook * hook - 0.06 * bend * bend * t * t) + sideways * (0.25 * bend * t * t + 0.05 * sin(t * 8.0 + seed * 20.0) * t + 0.02 * sin(t * 21.0 + seed * 31.0) + 0.06 * t * (abs(fract(t * 3.3 + seed * 9.0) - 0.5) - 0.25) + 0.2 * hook * hook * sign(bend))
    + down * (0.3 * t + 0.5 * t * t) + vec3(0.0, 1.0, 0.0) * ((0.03 + 0.17 * arch) * sin(3.14159 * pow(t, 0.7)) + 0.02 * abs(sin(t * 5.0 + seed * 44.0)) * smoothstep(0.1, 0.4, t) + 0.06 * hook * hook * step(0.4, fract(seed * 11.0)));
  return mix(hangs, spilled, uWrithe.y);
}
#ifdef CARCASS_GROOM
vec3 tugFringe(vec3 root, vec3 p, float t, float seed) {
  float held = smoothstep(0.022, 0.105, p.y - groundY(p));
  float loose = smoothstep(0.12, 0.62, t) * (1.0 - smoothstep(0.012, 0.024, aLimb.y));
  vec2 gust = carcassWind(root, t + 0.11 * seed);
  return p + held * loose * (uWind.xyz * (0.022 * gust.x + 0.009 * gust.y) + vec3(0.0, 0.007 * gust.y, 0.0));
}
#endif
void main() {
  mat4 bone = uBones[3];
  float t = position.y;
  float seed = aLimb.w;
  float size = length(modelMatrix[0].xyz);
  vec3 l0 = normalize(uLead.xyz);
  vec3 a0 = normalize(cross(l0, vec3(0.0, 1.0, 0.0)) + vec3(1e-4, 0.0, 0.0));
  vec3 b0 = cross(a0, l0);
  vec3 from = uFace.xyz + b0 * aHang.x + a0 * aHang.y;
  vec3 out_ = normalize(l0 + b0 * (-0.25 + 4.0 * aHang.x) + a0 * aHang.z);
  vec3 root = (modelMatrix * bone * vec4(from, 1.0)).xyz;
  vec3 lead = normalize(mat3(modelMatrix) * mat3(bone) * out_);
  vec3 across = normalize(cross(lead, vec3(0.0, 1.0, 0.0)) + vec3(1e-4, 0.0, 0.0));
  float len = aLimb.x * size * (1.0 + 0.1 * uWrithe.y);
  // Thick where it leaves the face, knuckled along its length, a point at its end.
  float r = aLimb.y * size * mix(1.0, 0.68, uWrithe.y) * (1.0 - 0.97 * pow(t, mix(1.6, 0.9, uWrithe.y))) * (1.0 + 0.16 * sin(t * 31.0 + seed * 12.0) + 0.1 * sin(t * 77.0 + seed * 5.0));
  vec3 centre = root + len * pathAt(t, lead, across, seed);
  vec3 ahead = root + len * pathAt(t + 0.03, lead, across, seed);
#ifdef CARCASS_GROOM
  centre = tugFringe(root, centre, t, seed);
  ahead = tugFringe(root, ahead, t + 0.03, seed);
#endif
  float bed = r * 0.85 + 0.01;
  centre.y = max(centre.y, groundY(centre) + bed);
  ahead.y = max(ahead.y, groundY(ahead) + bed);
  vec3 way = normalize(ahead - centre + vec3(0.0, 1e-5, 0.0));
  vec3 u = normalize(cross(way, abs(way.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0)));
  vec3 v = cross(way, u);
  vec3 ring = u * position.x + v * position.z;
  // The dead one's are not smooth: cords run down them as down a root, and rime stands on the side that looks up, in crusts.
  float around = atan(position.z, position.x);
#ifdef CARCASS_GROOM
  vec2 tubeAt = position.xz;
  float lobes = vnoise(vec2(t * (13.0 + 8.0 * seed), seed * 89.0));
  float forks = vnoise(vec2(t * 28.0 + 0.8 * tubeAt.x, seed * 66.0 + 1.8 * tubeAt.y));
  float cover = smoothstep(0.38, 0.70, 0.66 * lobes + 0.34 * forks + 0.20 * max(ring.y, 0.0));
  float rimeCrust = cover * smoothstep(0.0, 0.14, t) * (0.3 + 0.7 * max(0.0, ring.y));
  float twist = around * 3.0 + 3.0 * t + 0.62 * sin(t * 12.0 + seed * 11.0) + 23.0 * seed;
  float ribs = 0.09 * sin(twist) + 0.045 * cos(around * 5.0 - 4.0 * t + 47.0 * seed);
  vec3 p = centre + ring * r * (1.0 + ribs + rimeCrust * (0.20 + 0.37 * forks));
  vFringe = vec3(tubeAt, rimeCrust);
#else
  float cords = sin(around * 3.0 + t * (7.0 + 9.0 * fract(seed * 4.1)) + seed * 30.0) + 0.5 * sin(around * 5.0 - t * 13.0 + seed * 11.0);
  float crust = max(ring.y, 0.0) * (0.5 + 0.5 * sin(t * (61.0 + 30.0 * fract(seed * 6.7)) + seed * 90.0) * sin(t * 23.0 + seed * 17.0)) * smoothstep(0.03, 0.15, t);
  vec3 p = centre + ring * r * (1.0 + uWrithe.y * (0.17 * cords + 0.9 * crust));
#endif
  vWorld = p;
  vNormal = normalize(ring);
  vAt = vec3(t, around, seed);
  // Its light is worked out at its rings, not at every point of it: it is round and finely cut, and the light on it is broad.
  vec3 toCamera = normalize(cameraPosition - p);
  vLit = runnerLight(p, vNormal);
  vGleam = runnerLight(p, normalize(reflect(-toCamera, vNormal) + vNormal));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

export const TENDRIL_FRAGMENT = /* glsl */ `
${RIG_GLSL}
${NOISE_GLSL}
uniform vec4 uCoat;
uniform vec4 uWrithe;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vAt;
varying vec3 vLit;
varying vec3 vGleam;
#ifdef CARCASS_GROOM
uniform vec4 uGround;
varying vec3 vFringe;
#endif
void main() {
  vec3 toCamera = normalize(cameraPosition - vWorld);
  vec3 n = normalize(vNormal);
  float t = vAt.x;
#ifdef CARCASS_GROOM
  // Broken frost islands lie across a muted, damp skin, not in rings around the tube.
  float seed = vAt.z;
  vec2 zone = normalize(vFringe.xy + vec2(1e-5, 0.0));
  vec3 at = vec3(t * 36.0 + seed * 41.0, zone * 3.8 + seed * 19.0);
  float footprint = fwidth(t) * 36.0 + length(fwidth(zone)) * 3.8;
  float pores = mix(vnoise3(at * 2.1 + vec3(11.0, 7.0, 3.0)), 0.5, smoothstep(0.12, 0.56, footprint));
  float damp = vnoise3(at * vec3(0.40, 0.76, 0.92));
  float knots = vnoise3(at * vec3(0.93, 1.0, 1.0) + vec3(37.0, 7.0, 29.0));
  float chipped = vnoise3(at * vec3(1.71, 1.41, 1.27) + vec3(73.0, 15.0, 38.0));
  float groundUnder = uGround.x + dot(uGround.yz, vWorld.xz);
  float nearGround = 1.0 - smoothstep(0.006, 0.05, vWorld.y - groundUnder);
  vec3 albedo = mix(vec3(0.076, 0.060, 0.058), vec3(0.27, 0.21, 0.177), smoothstep(0.28, 0.7, 0.7 * damp + 0.3 * knots));
  albedo *= 0.63 + 0.37 * pores + 0.26 * smoothstep(0.30, 0.69, chipped);
  float salt = smoothstep(0.23, 0.59, vFringe.z * (0.55 + 0.85 * knots) + 0.28 * (chipped - 0.5));
  salt *= 0.25 + 0.54 * pores + 0.34 * smoothstep(0.38, 0.63, chipped);
  float pressedIce = 0.57 * nearGround * smoothstep(0.53, 0.78, 0.55 * knots + 0.45 * pores);
  albedo = mix(albedo * (1.0 - 0.36 * nearGround), vec3(0.63, 0.67, 0.71), max(pressedIce, salt));
  float rough = mix(0.46 + 0.19 * damp, 0.92, salt);
  vec3 c = albedo * vLit * (0.57 + 0.43 * t) / 3.14159;
  float nv = clamp(dot(n, toCamera), 0.0, 1.0);
  c += (0.04 + 0.48 * pow(1.0 - nv, 5.0)) * (1.0 - rough) * (1.0 - rough) * vGleam / 3.14159;
#else
  // Bare skin: dark, ringed like a worm's, paler and raw toward the root, wet.
  float rings = smoothstep(0.3, 0.7, fract(t * (22.0 + 10.0 * fract(vAt.z * 3.0)) + 0.4 * sin(vAt.y * 2.0)));
  float blotch = vnoise3(vec3(t * 9.0, vAt.y * 1.5, vAt.z * 40.0));
  vec3 albedo = mix(vec3(0.16, 0.11, 0.11), vec3(0.42, 0.3, 0.29), 0.55 * blotch + 0.3 * (1.0 - t)) * (0.75 + 0.35 * rings);
  // Rime where it looks up, in beads and feathers.
  float crystals = vnoise3(vWorld * 520.0);
  float rime = smoothstep(0.25, 0.75, n.y + 0.3 * uCoat.w - 0.5 + 0.8 * (crystals - 0.5) + 0.4 * (vnoise3(vWorld * 60.0) - 0.5));
  // Dead, the blood is out of it: grey, dull, and the rime thick on it.
  // It is corded like a root: dark in the furrows between the cords, a dry grey on them.
  float cords = sin(vAt.y * 3.0 + t * (7.0 + 9.0 * fract(vAt.z * 4.1)) + vAt.z * 30.0) + 0.5 * sin(vAt.y * 5.0 - t * 13.0 + vAt.z * 11.0);
  float furrow = smoothstep(-0.9, 0.5, cords);
  albedo = mix(albedo, mix(vec3(0.035, 0.028, 0.025), vec3(0.3, 0.26, 0.23), furrow) * (0.55 + 0.7 * blotch) * (0.75 + 0.4 * rings), 0.92 * uWrithe.y);
  rime = mix(rime, 0.9 * smoothstep(0.66, 0.92, n.y * 0.5 + 0.5 + 0.4 * (crystals - 0.5) + 0.5 * (vnoise3(vWorld * 45.0) - 0.5) + 0.3 * (vnoise3(vWorld * 9.0) - 0.5)), uWrithe.y);
  // On a living one in the cold its own breath has frozen on them: they hang frosted, pale as the coat.
  rime = max(rime, (1.0 - uWrithe.y) * (0.45 + 0.4 * crystals));
  albedo = mix(albedo, vec3(0.74, 0.78, 0.84), rime);
  float rough = mix(0.32, 0.85, max(rime, 0.3 * uWrithe.y));
  vec3 e = vLit * (0.55 + 0.45 * t) * mix(1.0, 0.5 + 0.5 * furrow, uWrithe.y * (1.0 - rime));
  vec3 c = albedo * e / 3.14159;
  float nv = clamp(dot(n, toCamera), 0.0, 1.0);
  c += (0.04 + 0.96 * pow(1.0 - nv, 5.0)) * (1.0 - 0.8 * rough) * vGleam / 3.14159;
#endif
  gl_FragColor = vec4(rigOut(c), 1.0);
}`;

// The marks of the one that walks: aAt is the place and the radius, aLook the strength, the kind (0 flat on the floor, 1 snow in the air,
// turned to the lens), the heading and a seed.
export const MARK_VERTEX = /* glsl */ `
attribute vec4 aAt;
attribute vec4 aLook;
varying vec2 vUv;
varying vec4 vLook;
varying vec3 vWorld;
void main() {
  vUv = position.xy;
  vLook = aLook;
  vec3 p;
  if (aLook.y < 0.5 || aLook.y > 2.5) {
    float c = cos(aLook.z);
    float s = sin(aLook.z);
    vec2 q = vec2(position.x * 1.25, position.y);
    p = aAt.xyz + aAt.w * vec3(c * q.x + s * q.y, 0.0, c * q.y - s * q.x);
  } else if (aLook.y < 1.5) {
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    p = aAt.xyz + aAt.w * (right * position.x + up * position.y);
  } else {
    // What the ice shows of a thing standing on it lies from its foot towards the lens, and a thing held over the ice by aLook.z metres
    // begins that much further out as the lens is low.
    vec2 to = cameraPosition.xz - aAt.xz;
    float far = length(to);
    to /= max(far, 1e-3);
    float low = far / max(0.2, cameraPosition.y - aAt.y);
    float along = 0.5 * position.y + 0.5;
    float out0 = aLook.z * low;
    float len = min(aLook.w * low, 0.8 * far);
    vec2 at = aAt.xz + to * (out0 + along * len) + vec2(-to.y, to.x) * position.x * aAt.w * (1.0 + 0.8 * along);
    p = vec3(at.x, aAt.y, at.y);
  }
  vWorld = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

export const MARK_FRAGMENT = /* glsl */ `
${RIG_GLSL}
${NOISE_GLSL}
varying vec2 vUv;
varying vec4 vLook;
varying vec3 vWorld;
void main() {
  float r = length(vUv);
  float grain = vnoise(vUv * 3.0 + vLook.w * 31.0);
  float grainFade = 1.0 - smoothstep(0.44, 1.3, 74.0 * max(fwidth(vWorld.x), fwidth(vWorld.z)));
  float a;
  vec3 c = vec3(0.0);
  if (vLook.y < 0.5) {
    a = vLook.x * (1.0 - smoothstep(0.3, 1.0, r + 0.3 * (grain - 0.5)));
  } else if (vLook.y < 1.5) {
    a = vLook.x * pow(max(0.0, 1.0 - r), 1.5) * (0.35 + 0.65 * grain);
    c = a * rigShade(vWorld, vec3(0.0, 1.0, 0.0), normalize(cameraPosition - vWorld), vec3(0.8, 0.84, 0.9), 1.0, 1.0);
  } else if (vLook.y < 2.5) {
    float along = 0.5 * vUv.y + 0.5;
    float fine = vnoise(vWorld.xz * 9.0);
    a = vLook.x * (1.0 - vUv.x * vUv.x) * (1.0 - vUv.x * vUv.x) * smoothstep(0.0, 0.04, along) * pow(1.0 - along, 1.6) * (0.75 + 0.5 * fine);
  } else {
    // A print: pressed rime under the pad and divided toes, and pale dry grains pushed out at the heel.
    vec2 q = vUv + 0.14 * (vec2(grain, vnoise(vUv * 3.0 + vLook.w * 17.0)) - 0.5);
    float pad = 1.0 - smoothstep(0.6, 1.0, length((q - vec2(-0.2, 0.0)) / vec2(0.4, 0.5)));
    float toeRim = 0.0;
    float toes = 1.0 - smoothstep(0.5, 1.0, length((q - vec2(0.42, 0.17)) / 0.19));
    toes = max(toes, 1.0 - smoothstep(0.5, 1.0, length((q - vec2(0.42, -0.17)) / 0.19)));
    toes = max(toes, 1.0 - smoothstep(0.5, 1.0, length((q - vec2(0.22, 0.47)) / 0.17)));
    toes = max(toes, 1.0 - smoothstep(0.5, 1.0, length((q - vec2(0.22, -0.47)) / 0.17)));
    if (vLook.y > 3.5) {
      toes = 1.0 - smoothstep(0.52, 1.0, length((q - vec2(0.53, 0.0)) / vec2(0.16, 0.13)));
      toes = max(toes, 1.0 - smoothstep(0.52, 1.0, length((q - vec2(0.43, 0.27)) / vec2(0.15, 0.13))));
      toes = max(toes, 1.0 - smoothstep(0.52, 1.0, length((q - vec2(0.43, -0.27)) / vec2(0.15, 0.13))));
      toeRim = 1.0 - smoothstep(0.49, 1.0, length((q - vec2(0.55, 0.0)) / vec2(0.25, 0.18)));
      toeRim = max(toeRim, 1.0 - smoothstep(0.49, 1.0, length((q - vec2(0.45, 0.28)) / vec2(0.23, 0.17))));
      toeRim = max(toeRim, 1.0 - smoothstep(0.49, 1.0, length((q - vec2(0.45, -0.28)) / vec2(0.23, 0.17))));
    }
    float trod = max(pad, 0.85 * toes);
    float pressed = 0.42 * trod * (0.7 + 0.3 * grain) * vLook.x;
    float heap = 1.0 - smoothstep(0.75, 1.0, length((q - vec2(-0.25, 0.0)) / vec2(0.62, 0.7)));
    float rim = (1.0 - trod) * heap * (0.2 + 0.8 * smoothstep(0.1, -0.7, vUv.x)) * (0.45 + 0.55 * grain) * 0.75 * vLook.x;
    if (vLook.y > 3.5) {
      float broken = smoothstep(0.49, 0.74, vnoise(vWorld.xz * 74.0 + vec2(17.31, 5.9)));
      rim = max(rim, 0.60 * toeRim * (1.0 - trod) * vLook.x);
      rim *= mix(0.61, 0.34 + 1.12 * broken, grainFade);
    }
    a = 1.0 - (1.0 - pressed) * (1.0 - rim);
    c = rim * rigShade(vWorld, vec3(0.0, 1.0, 0.0), normalize(cameraPosition - vWorld), vec3(0.8, 0.84, 0.9), 1.0, 1.0);
  }
  if (a < 0.004) discard;
  gl_FragColor = vec4(rigOut(c), a * (1.0 - uSolo));
}`;
