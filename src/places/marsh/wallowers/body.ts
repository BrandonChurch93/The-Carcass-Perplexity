// One mud-wallower as one skin: the surface of `field.ts`, taken once, carried by seventeen bones in the vertex shader and shaded with the
// hide picture laid by position on three axes. A pose is written from a Drive (the gait's, or a still one's) as a pure function of it.
import * as THREE from 'three';
import { heavePhase } from '../dead/mud';
import type { Context } from '../shared/context';
import { NOISE_GLSL, RIG_GLSL } from '../shared/glsl';
import { MID, type Build, type Drive, type Stood } from './animal';
import { BELLY, BONES, CHEST, HEAD, LEG, NECK, PELVIS, wallowerBody, type Skeleton, type V3 } from './field';
import { normals, shell } from './nets';
import { FORELEG_COLLAR_GLSL, SLICK_FRAGMENT } from './slick';

export interface Hide {
  geometry: THREE.BufferGeometry;
  skeleton: Skeleton;
}

const made = new Map<string, Hide>();

/** The skin of a body, made once for each (young, seed, cell): `cell` is the size of a cell of the grid its surface is taken on, metres. */
export function hideOf(young: number, seed: number, cell: number, closeBind = false, stuckStrands = 0): Hide {
  const key = `${young}/${seed}/${cell}/${Number(closeBind)}/${stuckStrands}`;
  const have = made.get(key);
  if (have) return have;
  const body = wallowerBody(young, seed, stuckStrands);
  const s = shell(body.field, body.box, cell);
  const bones = new Float32Array(s.count * 3);
  const info = new Float32Array(s.count * 4);
  const open = new Float32Array(s.count);
  const out = { a: 0, b: 0, w: 1, leg: 0, horn: 0, lift: 0, fold: 1 };
  const close = closeBind || stuckStrands ? {
    scratch: { bones: new Float32Array(6), weights: new Float32Array(6) },
    idsA: new Float32Array(s.count * 3), idsB: new Float32Array(s.count * 4),
    wA: new Float32Array(s.count * 3), wB: new Float32Array(s.count * 3),
  } : null;
  const ease = (a: number, b: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  for (let v = 0; v < s.count; v++) {
    const x = s.position[v * 3] as number;
    const y = s.position[v * 3 + 1] as number;
    const z = s.position[v * 3 + 2] as number;
    open[v] = body.open(x, y, z, s.normal[v * 3] as number, s.normal[v * 3 + 1] as number, s.normal[v * 3 + 2] as number);
    // The close adult's socket shares the underarm's continuous bind, without pulling the low shin or the neck.
    let bind = 0;
    if (close) {
      if (stuckStrands) {
        bind = ease(1.16, 1.55, y) * ease(-0.14, 0.42, x) * (1 - ease(1.15, 1.50, x));
      } else {
        const socket = 0.56 * (1 - ease(0.30, 1.14,
          ((x - 0.61) / 0.71) ** 2 + ((y - 1.05) / 0.52) ** 2 + ((Math.abs(z) - 0.66) / 0.52) ** 2));
        const underarm = ease(0.27, 0.46, y) * (1 - ease(0.92, 1.25, y)) * ease(-0.06, 0.24, x) * (1 - ease(1.24, 1.56, x));
        bind = underarm + (1 - underarm) * socket;
      }
    }
    body.weigh(x, y, z, out, bind > 0 ? close?.scratch : undefined);
    if (bind > 0 && close) {
      const { bones, weights } = close.scratch;
      for (let i = 0; i < 3; i++) {
        close.idsA[v * 3 + i] = bones[i] as number;
        close.idsB[v * 4 + i] = bones[i + 3] as number;
        close.wA[v * 3 + i] = weights[i] as number;
        close.wB[v * 3 + i] = weights[i + 3] as number;
      }
      close.idsB[v * 4 + 3] = bind * (1 - out.horn) * (stuckStrands ? 1 - ease(0.04, 0.38, out.leg) : 1);
    }
    // The folds lift the smooth skin along its normal: the surface is taken without them and they are pressed into it here.
    s.position[v * 3] = x + (s.normal[v * 3] as number) * out.lift;
    s.position[v * 3 + 1] = y + (s.normal[v * 3 + 1] as number) * out.lift;
    s.position[v * 3 + 2] = z + (s.normal[v * 3 + 2] as number) * out.lift;
    bones[v * 3] = out.a;
    bones[v * 3 + 1] = out.b;
    bones[v * 3 + 2] = out.w;
    info[v * 4] = out.fold;
    info[v * 4 + 1] = out.horn;
    info[v * 4 + 2] = out.leg;
    // Breath shows in the flanks behind the shoulder, not in the back or the legs.
    const ny = s.normal[v * 3 + 1] as number;
    const trunk = out.a === BELLY || out.a === CHEST ? 1 : out.b === BELLY || out.b === CHEST ? 1 - out.w : 0;
    info[v * 4 + 3] = trunk * (1 - out.leg) * (1 - 0.7 * Math.max(0, ny)) * Math.exp(-((x + 0.1) ** 2) / 1.2);
  }
  normals(s.position, s.index, s.normal);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(s.position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(s.normal, 3));
  geometry.setAttribute('aBones', new THREE.BufferAttribute(bones, 3));
  geometry.setAttribute('aInfo', new THREE.BufferAttribute(info, 4));
  geometry.setAttribute('aOpen', new THREE.BufferAttribute(open, 1));
  if (close) {
    geometry.setAttribute('aBindIdsA', new THREE.BufferAttribute(close.idsA, 3));
    geometry.setAttribute('aBindIdsB', new THREE.BufferAttribute(close.idsB, 4));
    geometry.setAttribute('aBindWeightsA', new THREE.BufferAttribute(close.wA, 3));
    geometry.setAttribute('aBindWeightsB', new THREE.BufferAttribute(close.wB, 3));
  }
  geometry.setIndex(new THREE.BufferAttribute(s.index, 1));
  const hide = { geometry, skeleton: body.skeleton };
  made.set(key, hide);
  return hide;
}

/** The picture of the heavy one from the side lies on each flank of the body at rest: x from the muzzle to the rump, y from the ground to the back.
 * A leg takes the near leg of the picture, wherever it stands under the trunk. Pixels of the picture, 1774 by 887. */
const PIC_GLSL = /* glsl */ `
uniform vec4 uPic;
vec2 picAt(vec3 p, float leg) {
  float trunk = 180.0 + (uPic.x - p.x) * (1510.0 / (uPic.x - uPic.y));
  float fore = step(0.5 * (uPic.z + uPic.w), p.x);
  float limb = mix(1570.0 + (uPic.w - p.x) * 350.0, 850.0 + (uPic.z - p.x) * 350.0, fore);
  // The head of the picture hangs lower than the head at rest.
  float y = p.y - 0.2 * smoothstep(0.52, 0.88, p.x / uPic.x);
  // Over the back the picture is carried on from the flank, row by row, to the spine: the back is the upper flank of the picture, never its edge.
  float over = max(p.y - 1.27, 0.0) / 0.75;
  y -= (p.y - 1.27 - 0.44 * (1.5708 - atan(abs(p.z) / 0.86, max(over, 0.001)))) * step(1.27, p.y) * (1.0 - leg);
  return vec2(mix(trunk, limb, leg * smoothstep(1.05, 0.5, p.y)) / 1774.0, 1.0 - (824.0 - y * 370.0) / 887.0);
}`;

const FRONT_GLSL = /* glsl */ `
float stuckFront(vec3 p, float leg) {
#ifdef STUCK_FRONT
  return smoothstep(0.93, 1.52, p.x) * (1.0 - leg);
#else
  return 0.0;
#endif
}`;

const VERTEX = /* glsl */ `
attribute vec3 aBones;
attribute vec4 aInfo;
attribute float aOpen;
#ifdef CLOSE_BIND
attribute vec3 aBindIdsA;
attribute vec4 aBindIdsB;
attribute vec3 aBindWeightsA;
attribute vec3 aBindWeightsB;
uniform float uCloseBind;
#endif
#if defined(CLOSE_BIND) && !defined(STUCK_FRONT)
${FORELEG_COLLAR_GLSL}
#endif
varying float vOpen;
uniform mat4 uBones[${BONES}];
uniform float uK;
uniform float uBreath;
uniform float uDisp;
uniform vec3 uShift;
uniform sampler2D tPic;
uniform sampler2D tPicA;
#ifdef CRUSTED
uniform sampler2D tRimeNh;
#endif
varying vec3 vRest;
varying vec3 vRestN;
varying vec3 vWorld;
varying vec4 vInfo;
varying vec3 vR0;
varying vec3 vR1;
varying vec3 vR2;
varying float vRaise;
varying vec2 vBlade;
uniform vec4 uRaise;
uniform vec4 uBlade;
uniform vec2 uGirdle;
uniform float uSeed;
#ifdef STUCK_FRONT
uniform float uBrace;
#endif
${NOISE_GLSL}
// A bone that stands under the skin of the flank: a long plate from a up to b, wider at the top. Its height, and the slope of that height.
vec3 plate(vec2 at, vec2 a, vec2 b, float amp) {
  vec2 pa = at - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  vec2 dv = pa - ba * h;
  float w = mix(0.11, 0.2, h);
  float g = amp * exp(-dot(dv, dv) / (w * w));
  return vec3(g, -2.0 * dv / (w * w) * g);
}
${PIC_GLSL}
${FRONT_GLSL}
// How far a bone of a leg has been lifted off the ground with its foot: the foot all the way, the leg above it less.
float raised(float bone) {
  float j = bone - ${LEG}.0;
  if (j < -0.5) return 0.0;
  float l = floor((j + 0.5) / 3.0);
  float part = j - 3.0 * l;
  float r = l < 0.5 ? uRaise.x : l < 1.5 ? uRaise.y : l < 2.5 ? uRaise.z : uRaise.w;
  return r * (part < 0.5 ? 0.3 : part < 1.5 ? 0.65 : 1.0);
}
void main() {
  float lift = 0.0;
  #ifdef CRUSTED
  {
    // Salt has grown on it in knobs: thick on what faces the sky, thin on the legs and the claws.
    vec3 cq = (position * uK + uShift) * RIME_SCALE;
    vec3 cw = pow(abs(normal), vec3(4.0));
    cw /= cw.x + cw.y + cw.z;
    float knob = cw.x * textureLod(tRimeNh, cq.zy, 1.0).b + cw.y * textureLod(tRimeNh, cq.xz, 1.0).b + cw.z * textureLod(tRimeNh, cq.xy, 1.0).b;
    float wide = cw.x * textureLod(tRimeNh, cq.zy * 0.31, 2.0).b + cw.y * textureLod(tRimeNh, cq.xz * 0.31, 2.0).b + cw.z * textureLod(tRimeNh, cq.xy * 0.31, 2.0).b;
    lift = ((knob - 0.35) * 0.05 + (wide - 0.4) * 0.11) * (1.0 - 0.6 * aInfo.z) * (1.0 - aInfo.y) / uK;
  }
  #endif
  if (uDisp > 0.0) {
    // The folds painted in the picture stand out of the skin where it is seen from the side: light is high, dark is the crease.
    vec2 uv = picAt(position, aInfo.z);
    // Not at the picture's outline, where its ground shows, and not under the trunk, where it is pulled out: there the folds stood out as a comb.
    float side = smoothstep(0.25, 0.6, abs(normal.z)) * smoothstep(0.8, 0.97, textureLod(tPicA, uv, 4.0).r) * mix(smoothstep(0.6, 0.95, position.y), smoothstep(0.45, 0.8, abs(normal.z)), aInfo.z);
    float fine = dot(textureLod(tPic, uv, 3.0).rgb, vec3(0.3, 0.5, 0.2));
    float wide = dot(textureLod(tPic, uv, 4.5).rgb, vec3(0.3, 0.5, 0.2));
    // In folds where the hide hangs, smooth where it is stretched: the same places as the fragment draws them.
    float folds = smoothstep(0.34, 0.62, vnoise3((position * uK + uShift) * vec3(0.55, 0.8, 0.55) + uSeed * 3.0 + 11.0));
    lift = clamp((fine - wide) / (wide + 0.03), -0.7, 0.5) * uDisp * side * (1.0 - aInfo.y) * mix(0.3, 1.3, folds);
    lift *= 1.0 - stuckFront(position, aInfo.z);
  }
  // The shoulder blade and the point of the hip: each rises under the hide as its leg takes the weight, and sinks as the leg is lifted.
  float flank = smoothstep(0.25, 0.55, abs(normal.z)) * (1.0 - aInfo.z) * (1.0 - aInfo.y);
  vec2 loads = position.z > 0.0 ? uBlade.zw : uBlade.xy;
  vec3 fore = plate(position.xy, vec2(uGirdle.x + 0.2, 1.0), vec2(uGirdle.x - 0.14, 1.66), (0.03 + 0.12 * loads.y) * flank);
  vec3 hind = plate(position.xy, vec2(uGirdle.y - 0.16, 1.0), vec2(uGirdle.y + 0.12, 1.6), (0.02 + 0.08 * loads.x) * flank);
  lift += fore.x + hind.x;
  vBlade = fore.yz + hind.yz;
  #if defined(CLOSE_BIND) && !defined(STUCK_FRONT)
  float collar = uCloseBind * forelegCollar(position) * (1.0 - aInfo.y);
  float along = forelegAlong(position);
  // A lip of slack hide rolls over the socket then passes into the foreleg, not out to the pad.
  float roll = (along - 0.04 - 0.08 * (abs(position.z) - 0.63)) / 0.14;
  lift += 0.030 * collar * exp(-roll * roll);
  #endif
  vec3 rest = position + normal * (lift + uBreath * aInfo.w);
  #ifdef STUCK_FRONT
  if (uBrace > 0.0) {
    // Weight goes into the fixed near forepad. Only the hide over it bunches and flattens;
    // the ankle, the muzzle and the opposite shoulder do not follow.
    vec2 arch = (position.xy - vec2(0.79, 1.12)) / vec2(0.33, 0.37);
    float side = (1.0 - smoothstep(-0.65, -0.38, position.z)) * smoothstep(0.10, 0.48, -normal.z);
    float edge = side * smoothstep(0.59, 0.86, position.y) * (1.0 - smoothstep(1.21, 1.42, position.x));
    float brace = uBrace * edge * exp(-dot(arch, arch)) * (1.0 - aInfo.y);
    rest += brace * (vec3(-0.012, -0.037, 0.0) - 0.025 * normal);
  }
  #endif
  mat4 ma = uBones[int(aBones.x + 0.5)];
  mat4 mb = uBones[int(aBones.y + 0.5)];
  vec4 p = vec4(rest, 1.0);
  vWorld = mix((mb * p).xyz, (ma * p).xyz, aBones.z);
  mat3 r = mat3(mb) * (1.0 - aBones.z) + mat3(ma) * aBones.z;
  #ifdef CLOSE_BIND
  if (uCloseBind > 0.5 && aBindIdsB.w > 0.0) {
    mat4 bind = uBones[int(aBindIdsA.x + 0.5)] * aBindWeightsA.x
              + uBones[int(aBindIdsA.y + 0.5)] * aBindWeightsA.y
              + uBones[int(aBindIdsA.z + 0.5)] * aBindWeightsA.z
              + uBones[int(aBindIdsB.x + 0.5)] * aBindWeightsB.x
              + uBones[int(aBindIdsB.y + 0.5)] * aBindWeightsB.y
              + uBones[int(aBindIdsB.z + 0.5)] * aBindWeightsB.z;
    vWorld = mix(vWorld, (bind * p).xyz, aBindIdsB.w);
    r = r * (1.0 - aBindIdsB.w) + mat3(bind) * aBindIdsB.w;
  }
  #endif
  #ifdef STUCK_FRONT
  // The roots and the skin they emerge from travel together through the lift.
  float frontBind = smoothstep(1.04, 1.46, position.x) * (1.0 - aInfo.z);
  mat4 head = uBones[${HEAD}];
  vWorld = mix(vWorld, (head * p).xyz, frontBind);
  r = r * (1.0 - frontBind) + mat3(head) * frontBind;
  #endif
  vR0 = r[0];
  vR1 = r[1];
  vR2 = r[2];
  vRest = position;
  vRestN = normal;
  vInfo = aInfo;
  vOpen = aOpen;
  vRaise = mix(raised(aBones.y), raised(aBones.x), aBones.z);
  if (vRaise > 0.0) {
    // A foot that is pulled out of the mud brings it up with it: it hangs from the sole in lobes, and from the back of the leg.
    vec3 hq = position * 31.0;
    float lobe = 0.5 + 0.5 * sin(hq.x + 1.7 * sin(hq.z * 1.3)) * sin(hq.z * 1.1 + 1.3 * sin(hq.x * 0.7));
    float sole = smoothstep(0.1, -0.6, normal.y) * aInfo.z * (1.0 - aInfo.y);
    vWorld.y -= uK * 0.12 * smoothstep(0.0, 0.1 * uK, vRaise) * sole * lobe * lobe;
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

const FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vRest;
varying vec3 vRestN;
varying vec3 vWorld;
varying vec4 vInfo;
varying vec3 vR0;
varying vec3 vR1;
varying vec3 vR2;
uniform sampler2D tPic;
uniform sampler2D tPicA;
uniform sampler2D tHide;
uniform sampler2D tHideNh;
uniform float uK;
uniform vec3 uShift;
uniform float uSeconds;
uniform float uWet;
uniform float uLine;
uniform float uSalt;
uniform float uMudded;
uniform float uCrust;
uniform float uFloorY;
uniform float uSeed;
uniform float uNear;
uniform float uTile;
uniform vec2 uTurned;
uniform float uMud;
varying float vRaise;
varying vec2 vBlade;
uniform float uTileGain;
uniform vec3 uShade;
#ifdef STUCK_FRONT
uniform sampler2D tCake;
uniform sampler2D tCakeNh;
#endif
#ifdef CRUSTED
uniform sampler2D tRime;
uniform sampler2D tRimeNh;
const vec3 RIME_MEAN = vec3(0.389, 0.306, 0.282);
#endif
${NOISE_GLSL}
${RIG_GLSL}
${PIC_GLSL}
${FRONT_GLSL}
const vec3 HIDE_MEAN = vec3(0.165, 0.102, 0.072);
const vec3 LUMA = vec3(0.3, 0.5, 0.2);

void main() {
  vec3 nr = normalize(vRestN);
  vec3 q = vRest * uK + uShift;
  vec3 w = pow(abs(nr), vec3(4.0));
  w /= w.x + w.y + w.z;
  float fold = vInfo.x;
  float horn = vInfo.y;
  float foreHide = stuckFront(vRest, vInfo.z);
  float wy = vWorld.y - vRaise;
  #ifdef STUCK_FRONT
  // The exposed shoulder wears a plate of dried slurry, not a stretched part of the flank photograph.
  // Leave its roots and the low, wet contact untouched. Use the same rest-space footprint through the lift.
  float shoulder = smoothstep(0.25, 0.51, wy - uLine) * smoothstep(0.9, 1.39, vRest.y)
    * (1.0 - smoothstep(1.02, 1.48, vRest.x)) * (1.0 - 0.8 * vInfo.z) * (1.0 - horn);
  vec3 cq = 0.76 * q + vec3(0.31, 0.58, 0.22);
  float footprint = max(length(dFdx(cq)), length(dFdy(cq)));
  float cakeLod = log2(max(1.0, footprint * float(textureSize(tCake, 0).x)));
  vec3 coatRgb = vec3(0.277, 0.205, 0.171);
  vec3 coatBump = vec3(0.0);
  float coatHeight = 0.5;
  if (shoulder > 0.0) {
    coatRgb = w.x * textureLod(tCake, cq.zy, cakeLod).rgb + w.y * textureLod(tCake, cq.xz, cakeLod).rgb + w.z * textureLod(tCake, cq.xy, cakeLod).rgb;
    vec3 cx = textureLod(tCakeNh, cq.zy, cakeLod).rgb;
    vec3 cy = textureLod(tCakeNh, cq.xz, cakeLod).rgb;
    vec3 cz = textureLod(tCakeNh, cq.xy, cakeLod).rgb;
    coatHeight = dot(w, vec3(cx.b, cy.b, cz.b));
    coatBump = w.x * vec3(0.0, cx.g - 0.5, cx.r - 0.5) + w.y * vec3(cy.r - 0.5, 0.0, cy.g - 0.5) + w.z * vec3(cz.rg - 0.5, 0.0);
  }
  float coatEdge = 0.6 * vnoise3(q * 2.7 + uSeed) + 0.4 * coatHeight + 0.08 * max(nr.y, 0.0);
  float shoulderCoat = shoulder * mix(0.44, 0.96, smoothstep(0.37, 0.65, coatEdge));
  #endif

  // The picture, on the flank it was taken of and on the other. Where the skin turns away from the side (the back, the brow, the breast, between
  // the legs) the picture would smear: there the hide tile carries the grain and the picture, blurred, only the colour.
  // One that rolls shows its belly, and the picture has none: under the trunk it is carried on from the flank to the middle, as it is over the back,
  // so what comes up wears the coat of the flank. uTurned.x is 0 for every one that does not roll, and nothing here is changed for it.
  vec3 pr = vRest;
  float belly = 0.0;
  if (uTurned.x > 0.0) {
    belly = clamp(atan(-nr.y, abs(nr.z)) / 1.5708, 0.0, 1.0) * (1.0 - nr.x * nr.x) * (1.0 - vInfo.z) * (1.0 - smoothstep(0.45, 0.65, vRest.x / uPic.x));
    pr.y += 0.9 * belly;
  }
  // A leg that is lifted takes with it the wet and the mud of where it stood: they are measured from where it would be on the ground.
  vec2 uv = picAt(pr, vInfo.z);
  float cover = smoothstep(0.8, 0.97, textureLod(tPicA, uv, 4.0).r);
  float top = max(smoothstep(0.25, 0.6, nr.y) * smoothstep(1.2, 1.6, vRest.y) * (1.0 - vInfo.z), smoothstep(0.0, 0.25, belly));
  // One that wears a photographed tile (matted hair, drying mud) wears it everywhere: the flank picture gives way to it.
  float side = max(smoothstep(mix(0.25, 0.45, vInfo.z), mix(0.55, 0.8, vInfo.z), abs(nr.z)), top) * cover * (1.0 - uTile);
  // The head wears the tile: the picture's brow has a dark fold that reads as an eye, and it has none.
  // Far off the picture's neck folds run together into one dark patch behind the head: there the tile begins at the shoulder.
  float nearK = smoothstep(0.4, 0.9, uNear);
  side *= 1.0 - 0.9 * smoothstep(mix(0.4, 0.6, nearK), mix(0.56, 0.76, nearK), vRest.x / uPic.x) * (1.0 - vInfo.z);
  // By the lens a leg wears the tile too: the picture is pulled round it and has no pores left there.
  side *= 1.0 - 0.85 * vInfo.z * nearK;
  // Under the trunk the picture is pulled out into streaks: the tile takes over there.
  side *= mix(smoothstep(0.6, 0.95, vRest.y), 1.0, max(vInfo.z, uMudded));
  side *= 1.0 - foreHide;
  #ifdef STUCK_FRONT
  side *= 1.0 - 0.92 * shoulder;
  #endif
  // On a young one the plate is a third the size: its pores would read as down, so it is taken softer and the folds are left.
  // By the lens it is taken a little soft as well: its finest lines run all one way and read as a coat of hair.
  vec3 pic = texture2D(tPic, uv, max(1.7 * (1.0 - smoothstep(0.4, 0.8, uK)), 0.7 * nearK)).rgb;
  // (Only by the lens: the far ones pay nothing for it.)
  float folds = 1.0;
  if (nearK > 0.0) folds = mix(1.0, smoothstep(0.34, 0.62, vnoise3(q * vec3(0.55, 0.8, 0.55) + uSeed * 3.0 + 11.0)), nearK);
  vec2 e = vec2(3.0 / 1774.0, 3.0 / 887.0) * (1.0 + 1.6 * nearK);
  float foldLod = 1.6 + 0.5 * nearK;
  float l0 = dot(textureLod(tPic, uv, foldLod).rgb, LUMA);
  float lx = dot(textureLod(tPic, uv + vec2(e.x, 0.0), foldLod).rgb, LUMA);
  float ly = dot(textureLod(tPic, uv + vec2(0.0, e.y), foldLod).rgb, LUMA);
  vec4 soft = vec4(textureLod(tPic, uv, 5.0).rgb, textureLod(tPicA, uv, 5.0).r);
  float y = vRest.y;
  vec3 plain = mix(vec3(0.15, 0.075, 0.055), vec3(0.19, 0.14, 0.115), smoothstep(0.45, 1.25, y));
  vec3 wash = mix(plain, soft.rgb / max(soft.a, 0.3), smoothstep(0.5, 0.9, soft.a));
  #ifdef STUCK_FRONT
  // On the turn of the head the fine grain wraps the skin, not the bands in the flank plate.
  float tonePatch = vnoise3(q * 3.3 + uSeed * 5.0);
  wash = mix(wash, mix(vec3(0.12, 0.079, 0.064), vec3(0.23, 0.169, 0.139), tonePatch), foreHide);
  #endif
  vec3 hq = q + (vRest - vec3(1.32, 0.8, 0.0)) * (0.55 * foreHide * uK);
  vec3 hide = w.x * texture2D(tHide, hq.zy).rgb + w.y * texture2D(tHide, hq.xz).rgb + w.z * texture2D(tHide, hq.xy).rgb;
  vec3 hx = texture2D(tHideNh, hq.zy).rgb;
  vec3 hy = texture2D(tHideNh, hq.xz).rgb;
  vec3 hz = texture2D(tHideNh, hq.xy).rgb;
  float height = w.x * hx.b + w.y * hy.b + w.z * hz.b;
  vec3 tone = hide / HIDE_MEAN;
  tone = mix(vec3(1.0), mix(vec3(dot(tone, LUMA)), tone, 0.4), mix(0.6, 0.95, uNear));
  float crease = 0.75 + 0.25 * smoothstep(0.15, 0.62, height);
  vec3 tiled = mix(wash * tone * crease, hide * uTileGain * 1.25, uTile);
  // Between the folds the picture gives only its colour, and the pores are the tile's, sharp at any distance.
  pic = mix(textureLod(tPic, uv, 4.0).rgb * mix(vec3(1.0), tone, 0.8) * (0.86 + 0.2 * crease), pic, folds);
  vec3 albedo = mix(tiled, pic, side) * 0.8;
  // The grain of the hide itself, which the flank picture is too coarse to carry by the lens: every crease of the tile is dark and every ridge between two is pale.
  float ridge = smoothstep(0.22, 0.7, height);
  float creased = uNear * (1.0 - horn) * mix(0.9, 0.5, uTile);
  albedo *= mix(1.0, mix(0.8, 1.1, ridge), creased);
  // The picture's creases all run one way, and a coat of them reads as hair. So they are kept in places and let go in others:
  // where the hide hangs it is folded, drawn harder than the picture has it, and where it is stretched it is smooth but for its pores.
  albedo *= mix(1.0, clamp(1.0 + 1.2 * (l0 / (dot(soft.rgb, LUMA) / max(soft.a, 0.3) + 0.02) - 1.0), 0.45, 1.5), mix(0.08, 0.85, folds) * side * uNear * (1.0 - 0.6 * vInfo.z));
  // A warm tan with pink in it; the deep red is the mud's, lower down.
  albedo = mix(vec3(dot(albedo, LUMA)) * mix(mix(vec3(1.15, 0.95, 0.78), vec3(1.07, 0.97, 0.88), uTile), vec3(1.14, 0.95, 0.82), uMudded), albedo, mix(0.3, 0.5, uMudded));
  // The head is the darkest of it: heavy, grey, and folded.
  // (Only by the lens: far off a dark head on a pale hump reads as a hole in it.)
  float headed = smoothstep(0.45, 0.85, vRest.x / uPic.x) * (1.0 - vInfo.z) * (1.0 - uMudded) * (1.0 - horn) * smoothstep(0.5, 0.9, uNear);
  albedo *= 1.0 - 0.3 * headed * mix(1.0, 0.4, ridge);

  // The slope of the skin: from the light and dark of the picture on the flanks (a crease is dark), from the tile elsewhere, and the tile's grain over all near the lens.
  float tile = mix(1.2 + 0.6 * uTile + 0.9 * uNear, 1.1 * uNear, side) * (1.0 - 0.7 * vInfo.z);
  vec2 sx = (hx.rg - 0.5) * tile;
  vec2 sy = (hy.rg - 0.5) * tile;
  vec2 sz = (hz.rg - 0.5) * tile;
  vec3 bump = w.x * vec3(0.0, sx.y, sx.x) + w.y * vec3(sy.x, 0.0, sy.y) + w.z * vec3(sz.x, sz.y, 0.0);
  vec2 slope = vec2(lx - l0, ly - l0) / (l0 + 0.04);
  // In the picture u runs from the muzzle back and v up.
  bump += vec3(slope.x, -slope.y * (1.0 - top), slope.y * top * sign(vRest.z)) * mix(0.25, 1.5, folds) * side;
  #ifdef STUCK_FRONT
  bump = mix(bump, 2.15 * coatBump, shoulderCoat);
  #endif
  bump += vec3(vBlade, 0.0);
  // The hide of a leg is too wide for it: it lies in rings where the leg folds, at the elbow or the knee and above the pad.
  if (nearK > 0.0) {
    float ringed = (0.35 * smoothstep(0.16, 0.26, vRest.y) + exp(-pow((vRest.y - 0.3) / 0.11, 2.0)) + exp(-pow((vRest.y - 0.62) / 0.13, 2.0))) * vInfo.z * (1.0 - horn) * nearK;
    float ringAt = vRest.y * 85.0 + 7.0 * vnoise3(q * 2.3 + uSeed * 5.0);
    ringed *= 0.35 + 0.65 * smoothstep(0.3, 0.6, vnoise3(q * 4.7 + uSeed * 2.0));
    bump.y += 0.7 * cos(ringAt) * ringed;
    albedo *= 1.0 - min(0.6, 0.6 * ringed) * smoothstep(0.3, 0.95, -sin(ringAt));
  }
  #ifdef CRUSTED
  vec3 rq = q * RIME_SCALE;
  vec3 rx = texture2D(tRimeNh, rq.zy).rgb;
  vec3 ry = texture2D(tRimeNh, rq.xz).rgb;
  vec3 rz = texture2D(tRimeNh, rq.xy).rgb;
  float rimeH = w.x * rx.b + w.y * ry.b + w.z * rz.b;
  vec3 rime = (w.x * texture2D(tRime, rq.zy).rgb + w.y * texture2D(tRime, rq.xz).rgb + w.z * texture2D(tRime, rq.xy).rgb) / RIME_MEAN;
  // Where the salt has grown: over all that faces the sky, less on the legs, and broken away in places so that the dried hide shows.
  float saltOn = smoothstep(0.3, 0.5, 0.45 * vnoise3(q * 2.1 + uSeed * 4.0) + 0.3 * rimeH + 0.4 * smoothstep(-0.5, 0.5, nr.y) + 0.12 - 0.3 * vInfo.z) * (1.0 - horn);
  vec2 rsx = (rx.rg - 0.5) * 1.6 * saltOn;
  vec2 rsy = (ry.rg - 0.5) * 1.6 * saltOn;
  vec2 rsz = (rz.rg - 0.5) * 1.6 * saltOn;
  bump = bump * (1.0 - 0.8 * saltOn) + w.x * vec3(0.0, rsx.y, rsx.x) + w.y * vec3(rsy.x, 0.0, rsy.y) + w.z * vec3(rsz.x, rsz.y, 0.0);
  #endif
  vec3 nb = normalize(nr - (bump - nr * dot(bump, nr)) * (1.0 - 0.7 * horn) * (1.0 - 0.85 * uMudded * smoothstep(0.03, 0.3, vInfo.z) * (1.0 - smoothstep(0.35, 0.75, vWorld.y - vRaise - uLine))));
  mat3 r = mat3(vR0, vR1, vR2);
  vec3 ng = normalize(r * nr);
  vec3 v = normalize(cameraPosition - vWorld);
  // At its outline the grain is seen edge on: there it is the body's own slope that holds the light, or every edge wears a fringe of white sparks.
  float graze = pow(1.0 - clamp(dot(ng, v), 0.0, 1.0), mix(2.5, 1.1, vInfo.z));
  vec3 n = normalize(mix(normalize(r * nb), ng, 0.9 * graze));

  float patchy = vnoise3(q * 1.7 + uSeed);
  float grain = 0.5 + (height - 0.5) * (1.0 - side) + (l0 / (dot(soft.rgb, LUMA) / max(soft.a, 0.3) + 0.02) - 1.0) * 0.5 * side;
  // Dry salt blooms on what looks at the sky and stands out of the creases.
  float dry = clamp(uSalt, 0.0, 1.0);
  float dust = dry * smoothstep(0.1, 0.8, ng.y) * smoothstep(0.3, 0.9, grain + 0.5 * (patchy - 0.5)) * (1.0 - horn);

  // Wet: what has been under the brine is dark and red and shines. The line is ragged, and the brine still runs from it in threads.
  float lane = vnoise(vec2(q.x * 7.0 + q.z * 5.0, uSeed));
  float thread = smoothstep(0.5, 0.8, vnoise(vec2((q.x + q.z) * 31.0, vWorld.y * 1.3 - uSeconds * 0.3) + uSeed * 9.0));
  float ragged = 0.75 * (patchy - 0.5) + 0.3 * (lane - 0.5) + 0.14 * (grain - 0.5);
  // A small one is wet as far up its own side as a large one is up its side.
  float kk = clamp(uK, 0.3, 1.0);
  ragged *= kk;
  // The legs are wet higher than the trunk: they have been deeper, and the belly drips down them.
  float wyw = wy - 0.34 * kk * vInfo.z * (1.0 - uMudded);
  float wet = 1.0 - smoothstep(uWet - 0.1 * kk + ragged, uWet + 0.06 * kk + ragged, wyw);
  float damp = 1.0 - smoothstep(uWet - 0.15 * kk + ragged, uWet + (0.34 + 0.26 * lane) * kk + ragged, wyw);
  // What lay under the brine is wet when it is rolled up into the air, to the line the brine stood at.
  float was = 0.0;
  if (uTurned.x > 0.0) {
    was = uTurned.x * (1.0 - smoothstep(uTurned.y - 0.04 + 0.3 * ragged / kk, uTurned.y + 0.12 + 0.3 * ragged / kk, vRest.y));
    wet = max(wet, was);
    damp = max(damp, was);
  }
  dust *= 1.0 - damp;
  albedo = mix(albedo, vec3(0.26, 0.225, 0.195) * (0.7 + 0.5 * grain), 0.5 * dust);
  // The stuck one's hide is bare where it has heaved: pink brown, and folded deep round the neck and down the flank, each fold dark at its foot.
  float wrinkle = sin(vRest.x * 27.0 / max(uK, 0.3) + 5.0 * vnoise3(q * 1.6 + uSeed * 4.0) + 2.5 * vnoise3(q * 5.0));
  float near1 = smoothstep(0.5, 0.9, uNear) * (1.0 - uMudded) * (1.0 - uTile);
  float folded = uMudded * (1.0 - horn) * smoothstep(0.35, 0.95, wrinkle) * (0.4 + 0.6 * smoothstep(0.3, 0.6, vnoise3(q * 0.9 + uSeed * 13.0)));
  folded *= 1.0 - foreHide;
  albedo = mix(albedo, vec3(dot(albedo, LUMA)) * vec3(1.3, 0.8, 0.62), 0.75 * uMudded * (1.0 - horn));
  albedo *= 1.0 + 0.2 * uMudded * (1.0 - horn) * smoothstep(-0.2, -0.8, wrinkle) * (1.0 - foreHide);
  // The stuck one is plastered with the grey mud it lies in: wet and dark below, drying pale and cracking on the back.
  float smear = 0.6 * uMudded * (1.0 - 0.6 * uTile) * smoothstep(0.3, 0.55, 0.55 * patchy + 0.45 * vnoise3(q * 5.3 + uSeed * 2.0) + 0.5 * damp + 0.25 * (1.0 - grain));
  albedo = mix(albedo, mix(vec3(0.235, 0.165, 0.14), vec3(0.1, 0.045, 0.036), damp) * mix(0.5, 1.3, smoothstep(0.25, 0.8, grain)), 0.72 * smear);
  // Where it dried thickest it has caked into pale plates, each with a dark edge where it has lifted from the hide.
  float plate = vnoise3(q * 2.6 + uSeed * 5.0) + 0.25 * (vnoise3(q * 9.0 + uSeed) - 0.5);
  plate += uMudded * (0.22 * ng.y - 0.17);
  float cake = uMudded * (1.0 - 0.8 * uTile) * (1.0 - damp) * smoothstep(0.4, mix(0.43, 0.51, foreHide), plate) * mix(1.0, 0.67, foreHide);
  albedo = mix(albedo, vec3(0.4, 0.34, 0.3) * (0.6 + 0.6 * grain), 0.9 * cake);
  albedo *= 1.0 - 0.7 * folded * (1.0 - 0.6 * cake);
  // The edge of a plate shows only where it has lifted: here and there, never all the way round.
  albedo *= 1.0 - 0.65 * uMudded * (1.0 - damp) * smoothstep(0.36, 0.4, plate) * (1.0 - smoothstep(0.4, 0.44, plate)) * smoothstep(0.22, 0.55, vnoise3(q * 1.9 + uSeed * 11.0)) * (1.0 - foreHide);
  // The cake has cracked as it dried: fine dark lines through each plate.
  float crack = abs(vnoise3(q * 11.0 + uSeed * 7.0) - 0.5);
  albedo *= 1.0 - 0.55 * cake * (1.0 - smoothstep(0.0, 0.035, crack));
  #ifdef STUCK_FRONT
  vec3 mudTone = coatRgb / vec3(0.277, 0.205, 0.171);
  vec3 brittle = mix(vec3(0.135, 0.087, 0.064), vec3(0.245, 0.203, 0.168), smoothstep(0.2, 0.72, coatHeight));
  brittle *= mix(vec3(dot(mudTone, LUMA)), mudTone, 0.48) * mix(0.95, 0.68, damp);
  albedo = mix(albedo, brittle, shoulderCoat);
  #endif
  // On the ones that feed, mud is daubed and clotted on the lower third, where they have lain in it.
  float daub = (1.0 - uMudded) * damp * (1.0 - wet) * (1.0 - horn) * smoothstep(0.42, 0.52, plate);
  albedo = mix(albedo, vec3(0.095, 0.052, 0.042) * (0.55 + 0.7 * grain), 0.7 * daub);
  // Mud thrown up the flank as it roots: flecks and clots, thick by the wet line and thinning up to the back, and dried paler than the wet below.
  float rise = clamp((wy - uWet) / (1.1 * kk), 0.0, 1.0);
  float thrown = (1.0 - uMudded) * (1.0 - horn) * (1.0 - rise) * (1.0 - rise);
  float fleck = smoothstep(0.6, 0.68, vnoise3(q * 21.0 + uSeed * 3.0)) * smoothstep(0.35, 0.6, vnoise3(q * 3.3 + uSeed * 8.0) + 0.45 * (1.0 - rise) - 0.2);
  float clot = smoothstep(0.56, 0.62, vnoise3(q * 7.5 + uSeed * 6.0) + 0.25 * (vnoise3(q * 19.0 + uSeed) - 0.5));
  albedo = mix(albedo, mix(vec3(0.17, 0.115, 0.09), vec3(0.06, 0.03, 0.024), damp) * (0.6 + 0.6 * grain), thrown * max(0.3 * fleck, 0.6 * clot) * (1.0 - wet));
  // Salt has dried out of the brine along the spine: white grains and small plates in the folds of the back, never a wash.
  float grains = (1.0 - uMudded) * (1.0 - horn) * smoothstep(0.45, 0.9, ng.y) * (1.0 - damp) * clamp(uSalt, 0.0, 1.0);
  float flake = smoothstep(0.63, 0.7, vnoise3(q * 27.0 + uSeed * 2.0)) * smoothstep(0.4, 0.62, vnoise3(q * 2.7 + uSeed * 12.0));
  albedo = mix(albedo, vec3(0.42, 0.39, 0.37), 0.8 * grains * flake);
  // And it lies in a broken crust where the back is flattest: white patches with ragged edges, thick enough to hide the folds under them.
  float crust = grains * smoothstep(0.7, 0.97, ng.y) * smoothstep(0.5, 0.58, vnoise3(q * 2.3 + uSeed * 7.0) + 0.35 * (vnoise3(q * 11.0 + uSeed) - 0.5) + 0.25 * (grain - 0.5));
  albedo = mix(albedo, vec3(0.5, 0.48, 0.46) * (0.75 + 0.35 * vnoise3(q * 23.0)), 0.85 * crust);
  // Mud lies in every crease of it.
  albedo *= mix(1.0, mix(0.5, 1.08, smoothstep(0.2, 0.7, grain)), uMudded);
  // And where the mud has dried the longest, on its back, the salt has come out of it white.
  albedo = mix(albedo, vec3(0.26, 0.24, 0.22) * (0.5 + 0.8 * grain), 0.5 * uMudded * (1.0 - damp) * smoothstep(0.2, 0.8, ng.y) * smoothstep(0.45, 0.7, vnoise3(q * 4.3 + uSeed * 3.0)));
  // A dead one: the hide has dried dark and tight, and salt has grown over most of it in clumps.
  #ifdef CRUSTED
  // The hide under it has dried to the colour of old bone and leather; the salt on it is dirty white, pink in its hollows.
  vec3 dried = mix(vec3(0.2, 0.125, 0.085), vec3(0.085, 0.05, 0.036), smoothstep(0.55, 0.3, grain)) * (0.75 + 0.5 * patchy);
  vec3 saltC = vec3(0.335, 0.292, 0.272) * mix(vec3(1.0), rime, 0.85) * (0.72 + 0.4 * rimeH);
  albedo = mix(dried, saltC, saltOn);
  // Where it meets the crust the brine wicks up into the salt: pink at the foot.
  float foot = 1.0 - smoothstep(0.0, 0.3, vWorld.y - uFloorY + 0.12 * (patchy - 0.5));
  albedo = mix(albedo, albedo * vec3(0.8, 0.5, 0.46), 0.7 * foot);
  #endif
  // The claws: old ivory, grooved, stained at the root.
  vec3 ivory = vec3(0.15, 0.115, 0.08) * (0.7 + 0.5 * height) * mix(vec3(1.0), tone, 0.35);
  albedo = mix(albedo, mix(ivory, albedo * 1.3, 0.5 * side), horn);
  // The claws of the feet are never clean: they are black with the mud they stand in.
  albedo = mix(albedo, vec3(0.03, 0.017, 0.013) * (0.6 + 0.8 * grain), 0.85 * horn * vInfo.z);
  albedo = mix(albedo, albedo * vec3(0.6, 0.46, 0.41), damp * (1.0 - wet) * (1.0 - uMudded));
  // (One of the herd, seen from far off: darker than the salt it walks on, or it is one more pale stone on it.)
  albedo *= uShade;
  // The stuck one's head is the wettest of it: it has been under and come up again.
  float headWet = uMudded * smoothstep(0.5, 0.82, vRest.x / uPic.x) * (1.0 - horn);
  albedo = mix(albedo, vec3(0.15, 0.09, 0.07) * (0.5 + 0.8 * grain), 0.55 * headWet);
  vec3 soaked = mix(albedo * mix(vec3(0.27, 0.15, 0.12), vec3(0.4, 0.185, 0.14), uTile) + vec3(0.004, 0.002, 0.001), albedo * 0.55, uMudded);
  albedo = mix(albedo, soaked, wet);
  albedo = mix(albedo, albedo * vec3(0.6, 0.36, 0.3), 0.6 * thread * damp * (1.0 - wet));
  // Thick mud on whatever stands in it.
  float deep = 1.0 - smoothstep(0.02, 0.2 + 0.25 * lane, wy);
  // A leg that is dragged up out of the mud wears it to the line it stood in to: dark, and dull beside the wet hide, which shows the white of the sky.
  // Only a leg that is lifted by one that is acted has a vRaise above 0.
  float carried = 0.0;
  if (vRaise > 0.0) {
    carried = smoothstep(0.0, 0.03 * kk, vRaise) * (1.0 - smoothstep(uMud + 0.1 * kk + 0.25 * ragged, uMud + 0.34 * kk + 0.25 * ragged, wy));
    albedo = mix(albedo, vec3(0.017, 0.008, 0.006) * (0.6 + 0.8 * grain), 0.9 * carried);
  }
  // And it is dark with the red mud of the brine it lay in, thickest low on it.
  if (uTurned.x > 0.0) albedo = mix(albedo, albedo * vec3(0.6, 0.36, 0.3) + vec3(0.008, 0.002, 0.002), was * (0.6 + 0.3 * (1.0 - smoothstep(uTurned.y - 0.4, uTurned.y, vRest.y))));
  // Clotted: it hangs on the foot in lumps, dull where it is thick and wet in the hollows between.
  float clod = vnoise3(q * 9.0 + uSeed * 5.0);
  albedo = mix(albedo, mix(vec3(0.022, 0.01, 0.008), vec3(0.05, 0.022, 0.018), uMudded) * (0.55 + 0.5 * grain + 0.5 * clod), 0.88 * deep);

  // Wet hide does not shine all over under a white sky: it glistens on the tops of its folds.
  float glint = smoothstep(0.55, 0.95, grain);
  float rough = mix(0.93, mix(0.62, 0.32, glint), max(wet, 0.7 * thread * damp));
  rough = mix(rough, 0.7, headWet * glint);
  // Where it meets what it stands or lies in, the brine has climbed the hide a finger's width: a dark wet line, ragged, that shines.
  float meet = (1.0 - smoothstep(0.012, 0.07 + 0.07 * lane, wy - uLine)) * smoothstep(-0.06, -0.01, wy - uLine);
  albedo = mix(albedo, albedo * vec3(0.32, 0.2, 0.18) + vec3(0.012, 0.002, 0.002), 0.85 * meet);
  rough = mix(rough, 0.22, 0.8 * meet);
  // One that lies in the brine is dark with it for a hand above the line it stands at: ragged, and deepest where it goes under.
  float under = uTile * (1.0 - uMudded) * (1.0 - smoothstep(0.02, 0.2 + 0.12 * lane, wy - uLine + 0.12 * (patchy - 0.5)));
  albedo *= 1.0 - 0.72 * under;
  rough = mix(rough, 0.35, 0.5 * under * glint);
  // The stuck one is wet and dark with the slurry it lies in to a hand above it, and that shines.
  float sunkIn = uMudded * (1.0 - smoothstep(0.0, 0.3 + 0.2 * lane, wy - uLine));
  albedo *= 1.0 - 0.55 * sunkIn;
  rough = mix(rough, 0.3, 0.6 * sunkIn);
  rough = mix(rough, mix(mix(0.62, 0.38, uMudded), mix(0.92, 0.8, uMudded), smoothstep(0.35, 0.7, clod)), deep);
  rough = mix(rough, mix(0.6, 0.92, vInfo.z), horn * mix(1.0 - deep, 1.0, vInfo.z));
  #ifdef STUCK_FRONT
  rough = mix(rough, mix(0.96, 0.79, coatHeight), shoulderCoat * (1.0 - 0.72 * damp));
  #endif
  rough = mix(rough, 1.0, max(0.7 * pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0), graze));
  // What a fold hides from the sky, and what the body hides from it: the belly, the throat, the insides of the legs. The picture brings its own shade.
  float occ = mix(1.0, 0.55 + 0.45 * smoothstep(0.0, 0.85, fold), mix(0.45, 1.0, smoothstep(0.4, 0.9, uNear))) * (0.5 + 0.5 * smoothstep(-0.95, 0.25, ng.y)) * mix(crease, 1.0, side);
  #ifdef CRUSTED
  occ = mix(occ, (0.6 + 0.4 * smoothstep(0.15, 0.6, rimeH)) * (0.6 + 0.4 * smoothstep(-0.9, 0.2, ng.y)) * (0.55 + 0.45 * smoothstep(0.0, 0.25, vWorld.y - uFloorY)), saltOn);
  rough = mix(rough, 0.97, saltOn);
  #endif
  #ifndef CRUSTED
  // By number: the live hide before the lens of the wallowers is half as light again in the approved picture as it was drawn. Far off the haze does it.
  albedo *= 1.0 + mix(0.08, 0.32, uTile) * (1.0 - uMudded) * smoothstep(0.5, 0.9, uNear);
  // And it is wet skin, not dry hair: it holds a dull light from the sky on every fold.
  rough = mix(rough, min(rough, 0.6), 0.8 * near1 * (1.0 - 0.7 * pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0)));
  #endif
  if (vRaise > 0.0) rough = mix(max(rough, 0.5), mix(0.72, 0.96, smoothstep(0.3, 0.7, clod)), carried);
  // One stuck in mud shows the root of a leg as it rears, and the hide there is pulled long: it wears the mud whole, with no grain to be drawn out into streaks.
  albedo = mix(albedo, vec3(0.062, 0.046, 0.037) * (0.75 + 0.5 * patchy), 0.92 * uMudded * smoothstep(0.03, 0.3, vInfo.z) * (1.0 - horn) * (1.0 - smoothstep(0.35, 0.75, wy - uLine)));
  vec3 c = rigShade(vWorld, n, v, albedo, rough, occ);
  // What looks down is lit by the wet red ground under it: the belly and the insides of the legs are red brown, not black.
  c += albedo * skyIrradiance(vec3(0.0, 1.0, 0.0)) / 3.14159 * vec3(0.72, 0.42, 0.34) * (0.5 - 0.5 * ng.y) * skyOpen(vWorld) * (1.0 - 0.6 * uMudded);
  c = clamp(c, 0.0, 8.0);
  gl_FragColor = vec4(rigOut(c), 1.0);
}`;

const FEELER_VERTEX = /* glsl */ `
attribute vec3 iAt;
attribute vec3 iOut;
attribute vec4 iShape;
uniform mat4 uHead;
uniform float uSeconds;
uniform float uSplay;
uniform float uCurl;
uniform float uFloor;
uniform float uHang;
uniform float uDroop;
uniform float uTint;
uniform float uTrail;
#ifdef STUCK_FRONT
uniform vec2 uTipCatch;
#endif
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vLook;
void main() {
  float s = position.x;
  float a = iShape.z * 40.0;
  // Each rakes to its own time: curled, then flicked out.
  float curl = max(0.3, 1.15 * uCurl + 0.16 * sin(uSeconds * (1.3 + 1.2 * fract(a)) + a) + 0.05 * sin(uSeconds * 3.3 + a * 2.3));
  // They hang: whatever way the head is held, each bends toward the ground under it.
  vec3 down = normalize(transpose(mat3(uHead)) * vec3(0.0, -1.0, 0.0));
  // On one that wades they are the fingers of a spread hand: each goes out to its own side of the lip, and its tip turns out, not in.
  float wading = 1.0 - smoothstep(0.6, 0.9, uTint);
  vec3 dir = normalize(iOut * vec3(1.0, 1.0, 1.0 + 1.3 * wading) + vec3(0.5, 0.35, 0.0) * uSplay + down * (0.9 * uHang + uDroop));
  vec3 c = down + vec3(-0.25, 0.0, mix(-0.25, 0.45, wading) * iOut.z);
  #ifdef STUCK_FRONT
  // Grow out of the head before following gravity, or the lift turns the first bend back through the skin.
  dir = normalize(mix(dir, iOut, 0.67));
  c = down;
  #endif
  vec3 bend = normalize(c - dir * dot(c, dir));
  curl *= 1.0 + 0.5 * uHang;
  float t = curl * s;
  vec3 centre = iAt + iShape.x * ((sin(t) / curl) * dir + ((1.0 - cos(t)) / curl) * bend);
  // One that hangs is no rod: it wanders off its curve, each its own way.
  centre += cross(dir, bend) * (0.05 * iShape.x * uHang * s * sin(s * 6.0 + a * 3.1)) + bend * (0.035 * iShape.x * uHang * s * sin(s * 9.0 + a * 1.7));
  vec3 tangent = cos(t) * dir + sin(t) * bend;
  vec3 n1 = -sin(t) * dir + cos(t) * bend;
  if (uTrail != 0.0) {
    // Loose tips lag behind the jaw; their roots are carried by the jaw without slipping.
    vec3 give = uTrail * (0.12 * cross(dir, bend) * sin(2.3 * a) + (0.09 + 0.14 * fract(a)) * bend);
    centre += iShape.x * give * (s * s);
    tangent = normalize(tangent + 2.0 * s * give);
    n1 = normalize(n1 - tangent * dot(n1, tangent));
  }
  #ifdef STUCK_FRONT
  if ((gl_InstanceID == 5 && uTipCatch.x > 0.0) || (gl_InstanceID == 9 && uTipCatch.y > 0.0)) {
    // Two low fingers meet the mire separately. The buried tips briefly lag the descending jaw;
    // the curve gives only along its last third and the roots stay seated.
    float caught = gl_InstanceID == 5 ? uTipCatch.x : uTipCatch.y;
    float distal = smoothstep(0.49, 1.0, s);
    vec3 give = caught * (-0.035 * down - 0.022 * dir);
    centre += give * distal;
    float tTip = clamp((s - 0.49) / 0.51, 0.0, 1.0);
    tangent = normalize(tangent + (6.0 / 0.51) * tTip * (1.0 - tTip) * give / iShape.x);
    n1 = normalize(n1 - tangent * dot(n1, tangent));
  }
  #endif
  vec3 n2 = cross(tangent, n1);
  // Thick where it leaves the lip, a long taper, a blunt tip.
  float knuckle = exp(-pow((s - 0.3) / 0.05, 2.0)) + 0.7 * exp(-pow((s - 0.58) / 0.045, 2.0));
  float radius = iShape.y * (mix(0.035, 0.1, uHang) + 0.9 * pow(1.0 - s, mix(mix(1.15, 0.7, uHang), 0.62, wading))) * (1.0 + mix(0.06, 0.1, wading) * sin(s * mix(23.0, 34.0, wading) + a) + mix(0.16, 0.22, wading) * knuckle * (1.0 - uHang) + uHang * (0.22 * sin(s * 11.0 + a * 5.0) + 0.14 * sin(s * 29.0 + a * 2.0)));
  vec3 rim = n1 * position.y + n2 * position.z;
  // Where it has gone under the mud it is not there: a tube pressed flat on the surface draws as specks at a low lens.
  float sunk = smoothstep(0.0, 0.5 * radius + 0.004, uFloor - (uHead * vec4(centre, 1.0)).y);
  vec4 world = uHead * vec4(centre + rim * radius * (1.0 - sunk), 1.0);
  world.y = max(world.y, uFloor + 0.004 * position.y * (1.0 - sunk));
  vWorld = world.xyz;
  // The end of a blunt finger faces along it, not out from it: without this the tip of one that points at the lens takes the sky at a skim and stands white.
  vec3 facing = rim + tangent * (1.3 * smoothstep(0.7, 1.0, s) * wading);
  // The middle of an end has no way out from the line: it faces along it. (Left without one, it has no direction at all, and the end of a finger
  // seen from behind stood on the muzzle as a white tooth.)
  if (dot(facing, facing) < 1e-6) facing = s > 0.5 ? tangent : -tangent;
  #ifdef STUCK_FRONT
  // At the seat the strand turns out of the same hide, so its first exposed slope meets the head's slope.
  facing = normalize(mix(facing, iOut, 0.46 * (1.0 - smoothstep(0.025, 0.18, s))));
  #endif
  vNormal = normalize(mat3(uHead) * facing);
  vLook = vec3(s, atan(position.z, position.y), iShape.w);
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const FEELER_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vLook;
uniform float uWet;
uniform float uHang;
uniform float uSalted;
uniform float uTint;
uniform float uTrailMud;
${NOISE_GLSL}
${RIG_GLSL}
void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(cameraPosition - vWorld);
  float s = vLook.x;
  // Old ivory: grooved along its length, ringed where it grew, stained dark at the root and red where it has been in the mud.
  float groove = vnoise(vec2(vLook.y * 3.0 + vLook.z * 9.0, s * 2.0));
  float ring = vnoise(vec2(s * 46.0 + vLook.z * 5.0, vLook.y * 0.7));
  vec3 albedo = vec3(0.27, 0.2, 0.15) * (0.55 + 0.4 * groove + 0.25 * ring);
  albedo = mix(albedo, vec3(0.07, 0.042, 0.03), 0.75 * (1.0 - smoothstep(0.0, 0.14, s)));
  // Creased at its joints like a finger, and the mud it rakes dries on it.
  float crease = exp(-pow((s - 0.26) / 0.012, 2.0)) + exp(-pow((s - 0.34) / 0.012, 2.0)) + exp(-pow((s - 0.55) / 0.012, 2.0)) + exp(-pow((s - 0.62) / 0.012, 2.0));
  albedo *= 1.0 - 0.5 * min(crease, 1.0) * (1.0 - uHang);
  albedo = mix(albedo, mix(vec3(0.1, 0.06, 0.035), vec3(0.2, 0.14, 0.07), smoothstep(0.05, 0.4, s)) * (0.7 + 0.5 * groove), min(1.0, 1.6 * uHang));
  albedo = mix(albedo, vec3(0.1, 0.075, 0.06), 0.5 * smoothstep(0.45, 0.7, vnoise(vec2(s * 9.0 + vLook.z * 30.0, vLook.y * 1.5))));
  float wet = 1.0 - smoothstep(uWet - 0.05, uWet + 0.12 + 0.1 * groove, vWorld.y);
  // One that wades rakes the mud all day: they carry it when the head comes up, thinner toward the root.
  wet = max(wet, (0.25 + 0.75 * smoothstep(0.4, 0.85, s)) * (1.0 - smoothstep(0.6, 0.9, uTint)));
  albedo = mix(albedo, albedo * vec3(0.6, 0.3, 0.22) + vec3(0.008, 0.001, 0.001), 0.45 * wet);
  // The mud they rake clings to them in clots, thickest toward the tips.
  albedo = mix(albedo, vec3(0.1, 0.064, 0.05) * (0.6 + 0.8 * groove), wet * (1.0 - uHang) * smoothstep(0.3, 0.55, vnoise(vec2(s * 7.0 + vLook.z * 40.0, vLook.y * 1.2)) + 0.35 * s));
  albedo = mix(albedo, vec3(0.03, 0.017, 0.012), 0.45 * smoothstep(0.85, 1.0, s));
  // On a dead one they are bare bone-yellow with salt grown on the upper side in knobs.
  float knobs = smoothstep(0.42, 0.6, vnoise(vec2(s * 14.0 + vLook.z * 50.0, vLook.y * 2.0)) + 0.25 * n.y);
  albedo = mix(albedo, mix(vec3(0.26, 0.17, 0.105) * (0.6 + 0.5 * groove), vec3(0.33, 0.29, 0.27), knobs), uSalted);
  // No two alike: each its own tone, and the grooves and rings break the light along it.
  albedo *= (0.78 + 0.44 * fract(vLook.z * 7.31 + 0.2)) * uTint;
  // On one that wades in mud they are the brown of the mud, not ivory.
  albedo *= mix(vec3(1.0, 0.8, 0.62), vec3(1.0), smoothstep(0.6, 0.9, uTint));
  // Fingers of hide, not horn: the brown of the animal, and the red of the liquid mud where they carry it.
  float wade = 1.0 - smoothstep(0.6, 0.9, uTint);
  // (Paler than the wet hide they hang from, ringed where they grew and grooved along; the mud they stand in is on the last third.)
  float grown = 0.5 + 0.5 * sin(s * 34.0 + vLook.z * 40.0);
  // (Hide, and it folds across like the hide of a trunk: a dark crease every two fingers, none straight, none whole round.)
  // (A line and not a band: bands of dark and pale read as the stripes of a tiger.)
  float folds = 1.0 - smoothstep(0.86, 0.98, sin(s * 150.0 + 14.0 * vnoise(vec2(vLook.y * 1.1 + vLook.z * 20.0, s * 9.0))));
  folds = mix(1.0, folds, wade * smoothstep(0.3, 0.6, vnoise(vec2(vLook.y * 0.9 + vLook.z * 11.0, s * 6.0)) + 0.1));
  albedo = mix(albedo, mix(vec3(0.092, 0.068, 0.05) * (0.5 + 0.55 * groove + 0.3 * ring) * (0.72 + 0.28 * grown) * (0.6 + 0.4 * folds) * (1.0 - 0.45 * min(crease, 1.0)), vec3(0.042, 0.021, 0.015) * (0.75 + 0.6 * groove), wet), wade);
  n = normalize(n + 0.45 * (vec3(ring, groove, vnoise(vec2(s * 31.0 + vLook.z * 13.0, vLook.y * 2.0))) - 0.5));
  // (On one that wades they are wet with mud, not with water: no white sheen stands on them.)
  float rough = mix(0.95, mix(0.9, mix(0.93, 0.58, smoothstep(0.6, 0.9, uTint)), clamp(groove * ring * 2.0, 0.0, 1.0)), wet);
  rough = mix(rough, 0.92, wade);
  rough = mix(rough, 1.0, wade * 0.8 * pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.0));
  #ifdef STUCK_FRONT
  // A dirty, folded junction gives way to the strand's paler interior. The grain follows each circumference.
  float seat = 1.0 - smoothstep(0.03, 0.24, s);
  vec2 around = vec2(cos(vLook.y), sin(vLook.y));
  float grit = vnoise3(vec3(s * 67.0 + vLook.z * 31.0, around * 6.2));
  float gum = vnoise3(vec3(s * 22.0 + vLook.z * 11.3, around * 2.8));
  vec3 stainedRoot = mix(vec3(0.083, 0.048, 0.035), vec3(0.192, 0.129, 0.099), smoothstep(0.26, 0.73, 0.56 * gum + 0.44 * grit));
  albedo = mix(albedo, stainedRoot * (1.0 - 0.27 * wet), 0.94 * seat);
  rough = mix(rough, mix(0.91, 0.75, smoothstep(0.38, 0.7, grit)), seat);
  #endif
  if (uTrailMud > 0.5) {
    vec2 uv = vec2(s * 23.0 + vLook.z * 17.0, 8.0 * cos(vLook.y) + 5.0 * sin(vLook.y));
    float crumbs = 0.66 * vnoise(uv) + 0.34 * vnoise(2.6 * uv + vLook.z * 7.0);
    float cover = smoothstep(0.53, 0.75, crumbs + 0.14 * s) * wet;
    float stained = smoothstep(0.23, 0.9, s) * wet * (0.31 + 0.69 * ring);
    albedo = mix(albedo, vec3(0.078, 0.030, 0.018) * (0.65 + 0.6 * groove), stained * 0.56);
    albedo = mix(albedo, vec3(0.066, 0.034, 0.024) * (0.61 + 0.75 * crumbs), 0.81 * cover);
    rough = mix(rough, 0.62, 0.63 * stained * (1.0 - 0.8 * cover));
  }
  float occ = (0.5 + 0.5 * smoothstep(0.0, 0.3, s)) * (0.55 + 0.45 * smoothstep(-0.9, 0.3, n.y));
  // The head stands over them and shuts off most of the sky: darkest at the lip, more open toward the tips.
  occ *= mix(1.0, mix(0.38, 0.72, s) * (0.75 + 0.25 * folds), wade);
  vec3 c = rigShade(vWorld, n, v, albedo, rough, occ);
  if (uTrailMud > 0.5) {
    // Warm return from the surrounding mire on the exposed half of the fingers; no isolated white knuckle.
    float return_ = smoothstep(0.12, 0.70, s) * smoothstep(-0.40, 0.30, n.y);
    c += albedo * skyIrradiance(vec3(0.0, 1.0, 0.0)) * vec3(0.022, 0.017, 0.014) * return_;
  }
  c = clamp(c, 0.0, 8.0);
  gl_FragColor = vec4(rigOut(c), 1.0);
}`;

// Two tubes: one for those the lens stands by, with rings enough for the bend to be a curve and the growth rings to stand in its
// outline, and a plain one for the herd.
const feelerTubes: (THREE.BufferGeometry | null)[] = [null, null];
function tube(fine: boolean): THREE.BufferGeometry {
  const made = feelerTubes[fine ? 1 : 0];
  if (made) return made;
  const rings = fine ? 36 : 14;
  const sides = fine ? 12 : 9;
  const position: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      position.push(i / (rings - 1), Math.cos(a), Math.sin(a));
      if (i < rings - 1) {
        const p = i * sides + j;
        const q = i * sides + ((j + 1) % sides);
        index.push(p, q, p + sides, q, q + sides, p + sides);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(position), 3));
  geometry.setIndex(index);
  feelerTubes[fine ? 1 : 0] = geometry;
  return geometry;
}

export interface Look {
  /** The size of a cell of the skin's grid, metres at size 1: small for one the lens stands by. */
  cell: number;
  /** Use a wider continuous bind around the shoulder only in the adult close shot. */
  closeBind?: boolean;
  /** The level, in the world, under which it is soaked. */
  wet: number;
  /** 1 for the one stuck in grey mud. */
  mudded?: number;
  /** What the dry hide is darkened by, red green blue; nothing when not given. For the herd in the wide views. */
  shade?: [number, number, number];
  /** 0 a live one. A dead one is grown over with salt, the hide dark and dried where it shows through. */
  crust?: number;
  /** How many thin feelers hang from its lip in place of the hand of thick ones. */
  tendrils?: number;
  /** On one that wears the coats: how dark its feelers are, 0.44 unless said. */
  tint?: number;
  /** How wide the fan of its fingers stands to the sides; 2 when not given. One that lies on its side keeps them together, away from the lens. */
  fan?: number;
  /** How many of its fingers, from the first of the row, it goes without. On the one that lies on its side the first two hook back over the cheek, and their ends stood there pale as a pair of eyes. */
  skip?: number;
  /** With tendrils: how far they hang, 1 straight down as a comb (the default), 0.3 a fan that rakes forward. And how thick, 1 as the comb. */
  hang?: number;
  thick?: number;
  /** With tendrils: how long, 1 as built. */
  long?: number;
  /** How long the hand of thick feelers is, 1 as built. */
  reach?: number;
  /** How far the hand of thick feelers is turned down toward the ground, 0 as built. */
  droop?: number;
  /** The height of what it stands or lies in, metres: the brine at 0 as built, or the mud of a pocket. */
  line?: number;
  /** How far the hide picture lifts the skin, metres. 0 for one seen from afar. */
  relief?: number;
  /** A photographed tile over the whole of it in place of the flank picture: matted hair, or mud drying on the folds. And how much of it, 0 to 1. */
  tile?: 'hair' | 'mud';
  cover?: number;
  /** The three coats of slick.ts in place of the flank picture: how high the wet mud stands on the trunk and where the dry cake begins, metres on the body
   * as built; 1 for one that is wet all over; 0 for the red mud of the vein, 1 for the grey slurry of the thin crust. */
  coat?: [number, number, number, number];
  /** How far the strands of mud stand up its hide above the line, against what the coat gives; 1 when not given. */
  strand?: number;
}

const m = new THREE.Matrix4();
const phaseEase = (start: number, end: number, u: number): number => {
  const t = Math.max(0, Math.min(1, (u - start) / (end - start)));
  return t * t * (3 - 2 * t);
};
const t1 = new THREE.Matrix4();
const t2 = new THREE.Matrix4();
const q1 = new THREE.Quaternion();
const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const vc = new THREE.Vector3();
const vd = new THREE.Vector3();
const ve = new THREE.Vector3();
const euler = new THREE.Euler();

/** Turn by `rot` about the point `at`, written into `out`. */
function about(out: THREE.Matrix4, at: V3, rot: THREE.Matrix4): THREE.Matrix4 {
  return out.makeTranslation(at[0], at[1], at[2]).multiply(rot).multiply(t2.makeTranslation(-at[0], -at[1], -at[2]));
}

export class Beast {
  readonly mesh: THREE.Mesh;
  readonly feelers: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;
  readonly feelerMaterial: THREE.ShaderMaterial;
  readonly stood: Stood = { x: 0, z: 0, yaw: 0, feet: [0, 1, 2, 3].map(() => ({ x: 0, z: 0, lift: 0 })), muzzle: { x: 0, y: 0, z: 0 }, belly: { x: 0, y: 0, z: 0 } };
  readonly padLoads = new THREE.Vector4(0, 0, 0, 0);
  private readonly skeleton: Skeleton;
  private readonly spans: (readonly [number, number])[];
  private readonly bones = new Float32Array(BONES * 16);
  private readonly mats: THREE.Matrix4[] = Array.from({ length: BONES }, () => new THREE.Matrix4());
  private readonly world = new THREE.Matrix4();
  private readonly trunk = new THREE.Matrix4();
  private readonly head = new THREE.Matrix4();
  /** The one stuck in the crust holds its head up clear of it, the fan hanging from the snout: how far above what its Drive asks, in radians. */
  private readonly rise: number;

  constructor(
    ctx: Context,
    readonly b: Build,
    look: Look,
  ) {
    const stuckStrands = look.mudded ? (look.tendrils ?? 0) : 0;
    const hide = hideOf(b.young > 0.5 ? 1 : 0, 1, look.cell * (b.young > 0.5 ? 1.3 : 1), look.closeBind, stuckStrands);
    this.skeleton = hide.skeleton;
    this.spans = this.skeleton.hip.map((hip, l) => {
      const knee = this.skeleton.knee[l] as V3;
      const ankle = this.skeleton.ankle[l] as V3;
      return [Math.hypot(knee[0] - hip[0], knee[1] - hip[1], knee[2] - hip[2]), Math.hypot(ankle[0] - knee[0], ankle[1] - knee[1], ankle[2] - knee[2])] as const;
    });
    this.rise = look.mudded ? 0.6 : 0;
    const seed = b.seed;
    const lx = b.young > 0.5 ? 0.9 : 1;
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        ...ctx.rig.uniforms,
        tPic: { value: ctx.assets.texture('mat/wallower.jpg', { kind: 'colour', repeat: false, anisotropy: 4 }) },
        tPicA: { value: ctx.assets.texture('mat/wallower-a.png', { kind: 'data', repeat: false }) },
        tHide: { value: ctx.assets.texture(look.tile === 'hair' ? 'mat/hairhide.jpg' : look.tile === 'mud' ? 'mat/mudhide.jpg' : 'mat/hide.jpg', { kind: 'colour', anisotropy: 4 }) },
        tHideNh: { value: ctx.assets.texture(look.tile === 'hair' ? 'mat/hairhide-nh.png' : look.tile === 'mud' ? 'mat/mudhide-nh.png' : 'mat/hide-nh.png', { kind: 'data', anisotropy: 4 }) },
        uTile: { value: look.tile ? (look.cover ?? 0.8) : 0 },
        uTileGain: { value: look.tile === 'mud' ? 0.8 : 1.0 },
        uShade: { value: new THREE.Vector3(...(look.shade ?? [1, 1, 1])) },
        uPic: { value: new THREE.Vector4(2.5 * lx, -2.14 * lx, 0.76 * lx, -1.24 * lx) },
        uBones: { value: this.bones },
        ...(look.closeBind || stuckStrands ? { uCloseBind: { value: 0 } } : {}),
        uK: { value: b.k },
        uBreath: { value: 0 },
        uDisp: { value: look.relief ?? 0 },
        uShift: { value: new THREE.Vector3(seed * 0.37, seed * 0.19, seed * 0.53) },
        uSeconds: { value: 0 },
        uWet: { value: look.wet },
        uLine: { value: look.line ?? 0 },
        uSalt: { value: b.salt },
        uMudded: { value: look.mudded ?? 0 },
        uRaise: { value: new THREE.Vector4(0, 0, 0, 0) },
        uBlade: { value: this.padLoads },
        ...(stuckStrands ? { uBrace: { value: 0 } } : {}),
        uGirdle: { value: new THREE.Vector2((this.skeleton.ankle[1] as V3)[0] - 0.03, (this.skeleton.ankle[0] as V3)[0] - 0.03) },
        uBank: { value: 0 },
        uTurned: { value: new THREE.Vector2(0, 0) },
        uMud: { value: -1e9 },
        uCrust: { value: look.crust ?? 0 },
        uFloorY: { value: look.wet + 5 },
        uSeed: { value: seed },
        uNear: { value: look.relief ? 1 : 0.4 },
        ...(look.coat || stuckStrands
          ? {
              tCake: { value: ctx.assets.texture('mat/mudhide.jpg', { kind: 'colour', anisotropy: 4 }) },
              tCakeNh: { value: ctx.assets.texture('mat/mudhide-nh.png', { kind: 'data', anisotropy: 4 }) },
            }
          : {}),
        ...(look.coat ? { uCoat: { value: new THREE.Vector4(...look.coat) }, uStrand: { value: look.strand ?? 1 } } : {}),
        ...(look.crust
          ? {
              tRime: { value: ctx.assets.texture('mat/rime.jpg', { kind: 'colour', anisotropy: 4 }) },
              tRimeNh: { value: ctx.assets.texture('mat/rime-nh.png', { kind: 'data', anisotropy: 4 }) },
            }
          : {}),
      },
      defines: { ...(look.crust ? { CRUSTED: 1, RIME_SCALE: '1.3' } : look.relief ? { FINE: 1 } : {}), ...(look.closeBind || stuckStrands ? { CLOSE_BIND: 1 } : {}), ...(stuckStrands ? { STUCK_FRONT: 1 } : {}) },
      vertexShader: VERTEX,
      fragmentShader: look.coat ? SLICK_FRAGMENT : FRAGMENT,
    });
    this.mesh = new THREE.Mesh(hide.geometry, this.material);
    this.mesh.frustumCulled = false;

    const rng = ctx.rng(`wallower-feelers-${seed.toFixed(3)}`);
    // The fringe of the lip as the body gives it: a hand of thick claws. Or, on one that asks for it, three times as many, thin and long.
    const base = this.skeleton.lip;
    const many = look.tendrils ?? 0;
    const lip = many && !stuckStrands
      ? Array.from({ length: many }, (_, i) => {
          const f = (i / (many - 1)) * (base.length - 1);
          const a = base[Math.min(base.length - 2, Math.floor(f))] as (typeof base)[number];
          const b2 = base[Math.min(base.length - 2, Math.floor(f)) + 1] as (typeof base)[number];
          const w = f - Math.min(base.length - 2, Math.floor(f));
          const row = (i % 3) * 0.045;
          return {
            at: [a.at[0] + (b2.at[0] - a.at[0]) * w - row, a.at[1] + (b2.at[1] - a.at[1]) * w + rng.range(-0.02, 0.05) + row * 0.6, a.at[2] + (b2.at[2] - a.at[2]) * w] as V3,
            // On one that wades the fan is broad: the outer ones stand out to the sides like the fingers of a spread hand.
            out: [a.out[0] + (b2.out[0] - a.out[0]) * w + rng.range(-0.45, 0.45) + (look.coat ? 0.7 * ((((i * 7) % many) / (many - 1)) - 0.5) : 0), a.out[1] + (b2.out[1] - a.out[1]) * w - rng.range(0, 0.3), a.out[2] + (b2.out[2] - a.out[2]) * w + rng.range(-0.45, 0.45) + (look.coat || look.mudded ? (look.fan ?? 2.0) * (i / (many - 1) - 0.5) : 0)] as V3,
          };
        })
      : base;
    const at = new Float32Array(lip.length * 3);
    const out = new Float32Array(lip.length * 3);
    const shape = new Float32Array(lip.length * 4);
    lip.forEach((l, i) => {
      at.set(l.at, i * 3);
      out.set(l.out, i * 3);
      const mid = 1 - Math.abs(i / (lip.length - 1) - 0.5) * 0.6;
      // Thin as a finger and long: a fan of them, never the four tusks of a walrus.
      // The stuck one's are a third longer and half as thick again than it asks: its head is held up now and they hang clear to the crust.
      if (many) shape.set([rng.range(0.6, 1.15) * mid * (look.long ?? 1) * (look.mudded ? 1.35 : 1), (0.0065 + 0.004 * rng.next()) * (look.thick ?? 1) * (look.mudded ? 1.5 : 1), rng.next(), rng.next()], i * 4);
      else shape.set([rng.range(0.56, 0.86) * mid * (1 - 0.25 * b.young) * (look.reach ?? 1), (0.042 + 0.016 * rng.next()) * (1 + 0.2 * b.young), rng.next(), rng.next()], i * 4);
    });
    // The first of the row that an animal asks to go without are drawn with no thickness: nothing of them reaches the frame.
    for (let i = 0; i < Math.min(look.skip ?? 0, lip.length); i++) shape[i * 4 + 1] = 0;
    const geometry = new THREE.InstancedBufferGeometry();
    const tendrilTube = tube(!!look.coat || stuckStrands > 0);
    geometry.index = tendrilTube.index;
    geometry.setAttribute('position', tendrilTube.getAttribute('position'));
    geometry.setAttribute('iAt', new THREE.InstancedBufferAttribute(at, 3));
    geometry.setAttribute('iOut', new THREE.InstancedBufferAttribute(out, 3));
    geometry.setAttribute('iShape', new THREE.InstancedBufferAttribute(shape, 4));
    geometry.instanceCount = lip.length;
    this.feelerMaterial = new THREE.ShaderMaterial({
      uniforms: { ...ctx.rig.uniforms, uHead: { value: this.head }, uSeconds: { value: 0 }, uSplay: { value: 0.3 }, uCurl: { value: 1 }, uFloor: { value: -1e9 }, uWet: { value: look.wet }, uHang: { value: many ? (look.hang ?? 1) : 0 }, uDroop: { value: look.droop ?? 0 }, uSalted: { value: look.crust ? 1 : 0 }, uTint: { value: look.coat ? (look.tint ?? 0.3) : look.shade ? 0.75 : 1 }, uTrail: { value: 0 }, uTrailMud: { value: 0 } },
      defines: stuckStrands ? { STUCK_FRONT: 1 } : {},
      vertexShader: FEELER_VERTEX,
      fragmentShader: FEELER_FRAGMENT,
    });
    if (stuckStrands) this.feelerMaterial.uniforms.uTipCatch = { value: new THREE.Vector2() };
    this.feelers = new THREE.Mesh(geometry, this.feelerMaterial);
    this.feelers.frustumCulled = false;
  }

  /** Stand as the Drive says, at `seconds` (for what runs and rakes). */
  pose(d: Drive, seconds: number): Stood {
    const k = this.b.k;
    const sk = this.skeleton;
    const yaw = Math.atan2(-d.dir[1], d.dir[0]);
    this.world.makeRotationY(yaw).scale(va.set(k, k, k * this.b.bulk)).setPosition(d.ox, d.oy, d.oz);
    // The trunk's own motion: pitch about its middle, roll about the ground under it, then the shifts.
    this.trunk
      .makeTranslation(d.surge / k, d.bob / k, d.shift / k)
      .multiply(m.makeRotationX(d.roll))
      .multiply(t1.makeTranslation(0, MID, 0))
      .multiply(m.makeRotationZ(-d.pitch))
      .multiply(t1.makeTranslation(0, -MID, 0));
    const M = this.mats;
    (M[PELVIS] as THREE.Matrix4).copy(this.trunk).multiply(about(t1, sk.joint[BELLY] as V3, m.makeRotationY(-d.bend)));
    (M[BELLY] as THREE.Matrix4).copy(this.trunk).multiply(t1.makeTranslation(0, 0, d.sway / k));
    (M[CHEST] as THREE.Matrix4).copy(this.trunk).multiply(about(t1, sk.joint[CHEST] as V3, m.makeRotationY(d.bend)));
    const support = d.support;
    if (support) {
      const { fore, side, ribs } = support;
      const pelvis = M[PELVIS] as THREE.Matrix4;
      const chest = M[CHEST] as THREE.Matrix4;
      const belly = M[BELLY] as THREE.Matrix4;
      // The girdles settle in opposite directions around the belly. Their uneven roll bends the near knee first.
      pelvis.multiply(t1.makeTranslation(0, 0.043 * fore, 0.029 * side)).multiply(about(t1, sk.joint[PELVIS] as V3, m.makeRotationX(0.032 * side)));
      chest.multiply(t1.makeTranslation(0, -0.103 * fore + 0.041 * ribs, 0.056 * side)).multiply(about(t1, sk.joint[CHEST] as V3, m.makeRotationX(0.066 * side)));
      belly.multiply(t1.makeTranslation(0, -0.029 * fore + 0.033 * ribs, 0.022 * side));
      // Stop the trunk inside the reach of the planted pads. An ankle must not follow a hip when the leg reaches full length.
      let excess = 0;
      for (let l = 0; l < 4; l++) {
        const hip = sk.hip[l] as V3;
        const foot = d.feet[l] as V3;
        const H = va.set(...hip).applyMatrix4(l % 2 === 0 ? pelvis : chest);
        const [upper, lower] = this.spans[l] as readonly [number, number];
        const span = (upper + lower) * 0.9945;
        const dx = H.x - foot[0] / k;
        const dz = H.z - foot[2] / k / this.b.bulk;
        const high = foot[1] / k + (sk.ankle[l] as V3)[1] + Math.sqrt(Math.max(0, span * span - dx * dx - dz * dz));
        excess += Math.max(0, H.y - high) ** 2;
      }
      if (excess > 0) {
        const drop = Math.sqrt(excess);
        this.trunk.elements[13] -= drop;
        pelvis.elements[13] -= drop;
        chest.elements[13] -= drop;
        belly.elements[13] -= drop;
      }
    }
    (M[NECK] as THREE.Matrix4).copy(M[CHEST] as THREE.Matrix4).multiply(about(t1, sk.joint[NECK] as V3, m.makeRotationFromEuler(euler.set(0, d.headYaw * 0.4, -(d.headPitch - this.rise) * 0.4, 'YZX'))));
    (M[HEAD] as THREE.Matrix4).copy(M[NECK] as THREE.Matrix4).multiply(about(t1, sk.joint[HEAD] as V3, m.makeRotationFromEuler(euler.set(0, d.headYaw * 0.6, -(d.headPitch - this.rise) * 0.6, 'YZX'))));

    for (let l = 0; l < 4; l++) {
      const hind = l % 2 === 0;
      const hip = sk.hip[l] as V3;
      const knee = sk.knee[l] as V3;
      const ankle = sk.ankle[l] as V3;
      const foot = d.feet[l] as [number, number, number];
      // The hip rides on the trunk; the foot is where the gait put it, on the ground.
      const H = va.set(hip[0], hip[1], hip[2]).applyMatrix4(M[hind ? PELVIS : CHEST] as THREE.Matrix4);
      const A = vb.set(foot[0] / k, foot[1] / k + ankle[1], foot[2] / k / this.b.bulk);
      const [l1, l2] = this.spans[l] as readonly [number, number];
      const HA = vc.copy(A).sub(H);
      const far = Math.min(HA.length(), (l1 + l2) * 0.995);
      HA.normalize();
      // A hind knee stands forward of the line from hip to foot and a fore elbow behind it, both a little out from the body.
      const pole = vd.set(hind ? 1 : -1, 0.1, 0.35 * Math.sign(hip[2]));
      pole.addScaledVector(HA, -pole.dot(HA)).normalize();
      const along = (l1 * l1 - l2 * l2 + far * far) / (2 * far);
      const off = Math.sqrt(Math.max(0, l1 * l1 - along * along));
      const K = ve.copy(H).addScaledVector(HA, along).addScaledVector(pole, off);
      A.copy(H).addScaledVector(HA, far);
      const bone = LEG + 3 * l;
      q1.setFromUnitVectors(vc.set(knee[0] - hip[0], knee[1] - hip[1], knee[2] - hip[2]).normalize(), vd.copy(K).sub(H).normalize());
      (M[bone] as THREE.Matrix4).makeRotationFromQuaternion(q1).setPosition(0, 0, 0);
      (M[bone] as THREE.Matrix4).premultiply(t1.makeTranslation(H.x, H.y, H.z)).multiply(t2.makeTranslation(-hip[0], -hip[1], -hip[2]));
      q1.setFromUnitVectors(vc.set(ankle[0] - knee[0], ankle[1] - knee[1], ankle[2] - knee[2]).normalize(), vd.copy(A).sub(K).normalize());
      (M[bone + 1] as THREE.Matrix4).makeRotationFromQuaternion(q1);
      (M[bone + 1] as THREE.Matrix4).premultiply(t1.makeTranslation(K.x, K.y, K.z)).multiply(t2.makeTranslation(-knee[0], -knee[1], -knee[2]));
      // A lifted foot hangs toe down, but for one that is acted: its pad is held as it is told.
      const lift = foot[1] / k;
      (M[bone + 2] as THREE.Matrix4).makeRotationZ(d.acted > 0 ? -(d.toe[l] as number) : -Math.min(0.7, lift * 2.6));
      (M[bone + 2] as THREE.Matrix4).premultiply(t1.makeTranslation(A.x, A.y, A.z)).multiply(t2.makeTranslation(-ankle[0], -ankle[1], -ankle[2]));
      const f = this.stood.feet[l] as (typeof this.stood.feet)[number];
      va.set(A.x, 0, A.z).applyMatrix4(this.world);
      f.x = va.x;
      f.z = va.z;
      f.lift = foot[1];
    }
    for (let i = 0; i < BONES; i++) {
      m.multiplyMatrices(this.world, M[i] as THREE.Matrix4);
      m.toArray(this.bones, i * 16);
    }
    this.head.multiplyMatrices(this.world, M[HEAD] as THREE.Matrix4);
    const u = this.material.uniforms;
    if (u.uCloseBind) u.uCloseBind.value = this.rise > 0 || d.acted > 0 ? 1 : 0;
    (u.uBreath as THREE.IUniform<number>).value = 0.022 * d.breath;
    const lifts = d.feet as [number, number, number][];
    (u.uRaise as THREE.IUniform<THREE.Vector4>).value.set(d.acted * (lifts[0] as number[])[1]!, d.acted * (lifts[1] as number[])[1]!, d.acted * (lifts[2] as number[])[1]!, d.acted * (lifts[3] as number[])[1]!);
    // How much of the weight each leg has: all of it while its fellow across the body is in the air, and more as the trunk leans over it.
    const up = (l: number): number => Math.min(1, Math.max(0, (lifts[l] as number[])[1]! / (0.08 * k)));
    const load = (l: number): number => {
      const stress = support ? 0.28 * support.fore * (l % 2 ? 1 : -1) + 0.26 * support.side * (l < 2 ? -1 : 1) : 0;
      return (1 - up(l)) * Math.min(1, Math.max(0, 0.3 + 0.7 * up((l + 2) % 4) + (l < 2 ? -2 : 2) * (d.shift / k) + stress));
    };
    this.padLoads.set(load(0), load(1), load(2), load(3));
    const bank = d.acted > 0 && support !== null;
    (u.uBank as THREE.IUniform<number>).value = bank ? 1 : 0;
    (u.uTurned as THREE.IUniform<THREE.Vector2>).value.set(d.acted > 0 && d.under !== 0 ? 1 : 0, d.under);
    (u.uMud as THREE.IUniform<number>).value = d.acted > 0 ? d.mud : -1e9;
    (u.uSeconds as THREE.IUniform<number>).value = seconds;
    const fu = this.feelerMaterial.uniforms;
    (fu.uSeconds as THREE.IUniform<number>).value = seconds;
    (fu.uSplay as THREE.IUniform<number>).value = d.splay;
    (fu.uCurl as THREE.IUniform<number>).value = d.curl[0] ?? 1;
    (fu.uFloor as THREE.IUniform<number>).value = d.floor;
    (fu.uTrail as THREE.IUniform<number>).value = support?.trail ?? 0;
    (fu.uTrailMud as THREE.IUniform<number>).value = bank ? 1 : 0;
    if (u.uBrace) {
      const phase = heavePhase(seconds);
      const gather = phaseEase(0.10, 0.18, phase) * (1 - phaseEase(0.23, 0.35, phase));
      const settle = phaseEase(0.62, 0.71, phase) * (1 - phaseEase(0.73, 0.80, phase));
      u.uBrace.value = gather + 0.42 * settle;
      (fu.uTipCatch as THREE.IUniform<THREE.Vector2>).value.set(
        phaseEase(0.64, 0.685, phase) * (1 - phaseEase(0.715, 0.775, phase)),
        0.82 * phaseEase(0.665, 0.72, phase) * (1 - phaseEase(0.748, 0.805, phase)),
      );
    }

    const s = this.stood;
    va.set(0, 0, 0).applyMatrix4(m.multiplyMatrices(this.world, this.trunk));
    s.x = va.x;
    s.z = va.z;
    s.yaw = yaw;
    va.set(sk.muzzle[0], sk.muzzle[1], sk.muzzle[2]).applyMatrix4(this.head);
    s.muzzle.x = va.x;
    s.muzzle.y = va.y;
    s.muzzle.z = va.z;
    va.set(sk.belly[0], sk.belly[1], sk.belly[2]).applyMatrix4(m.multiplyMatrices(this.world, M[BELLY] as THREE.Matrix4));
    s.belly.x = va.x;
    s.belly.y = va.y;
    s.belly.z = va.z;
    return s;
  }

  dispose(): void {
    this.material.dispose();
    this.feelerMaterial.dispose();
    this.feelers.geometry.dispose();
  }
}
