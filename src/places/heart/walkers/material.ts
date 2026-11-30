// The hide of a crust-walker in the light of the rig.
import { NOISE_GLSL, RIG_GLSL } from '../shared/glsl';

export const VERTEX = /* glsl */ `
attribute vec2 aUv;
attribute vec4 aInfo;
attribute vec2 aLook;
attribute float aHeat;
attribute float aWho;
attribute vec3 aBake;
uniform float uPixel;
uniform vec4 uPools[14];
uniform vec4 uFeet[56];
uniform highp sampler2D tGround;
uniform float uFeetN;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vUv;
varying vec4 vInfo;
varying vec2 vLook;
varying float vHeat;
varying float vWho;
varying vec3 vBake;
void main() {
  vec3 n = normalize(normal);
  vec3 p = position;
  // A foot stands on the plate of crust it is over, whatever that plate's level: the leg below the knee goes up or down with it.
  if (aLook.x > 2.5 && aLook.x < 4.5 && p.y < 4.0) {
    float first = floor(aWho + 0.5) * 4.0;
    float near = 1e9;
    float top = 0.0;
    float off = 0.0;
    for (int j = 0; j < 4; j++) {
      vec2 at = vec2((first + float(j) + 0.5) / uFeetN, 0.5);
      vec4 foot = uFeet[int(first) + j];
      float d = distance(foot.xy, p.xz);
      if (d < near) {
        near = d;
        top = texture2D(tGround, at).r;
        off = foot.z;
      }
    }
    // A foot in the air is not on a plate: it comes down on the next one.
    top = mix(top, 0.1, smoothstep(0.02, 0.3, off));
    p.y += top * (1.0 - smoothstep(1.2, 4.0, p.y));
  }
  // A leg a long way off is thinner than a pixel and would flicker: it is never drawn thinner than two pixels.
  float far = length(cameraPosition - p);
  // A leg or a neck is never thinner than three pixels, a root never thinner than four: far off the roots are a few stout cords, not threads.
  float least = aLook.x > 2.5 && aLook.x < 3.5 || aLook.x > 0.5 && aLook.x < 1.5 ? 1.5 : aLook.x > 1.5 && aLook.x < 2.5 ? 1.9 : 1.25;
  p += n * max(0.0, least * uPixel * far - aInfo.z);
  vWorld = p;
  vNormal = n;
  vUv = aUv;
  vInfo = aInfo;
  vLook = aLook;
  vHeat = aHeat;
  vWho = aWho;
  vBake = aBake;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  // One that is not in this shot is not drawn.
  if (uPools[int(aWho + 0.5)].w > 0.5) gl_Position = vec4(0.0, 0.0, 3.0, 1.0);
}`;

/** The top of the crust under each foot, one texel a foot. `crust` is the crust's own height function (lake/index.ts). */
export const GROUND_VERTEX = /* glsl */ `
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;
export const GROUND_FRAGMENT = (crust: string): string => /* glsl */ `
precision highp float;
${NOISE_GLSL}
${RIG_GLSL}
${crust}
uniform vec4 uFeet[56];
void main() {
  vec4 foot = uFeet[int(gl_FragCoord.x)];
  // The highest of the plates under the pad: a foot does not go down into a gap, it bears on what stands highest.
  float top = crustAt(crustPoint(foot.xy)).y;
  for (int i = 0; i < 4; i++) {
    float a = 1.5708 * float(i) + 0.6;
    top = max(top, crustAt(crustPoint(foot.xy + 0.3 * foot.w * vec2(cos(a), sin(a)))).y);
  }
  gl_FragColor = vec4(clamp(top, -0.5, 1.2), 0.0, 0.0, 1.0);
}`;

export const FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vUv;
varying vec4 vInfo;
varying vec2 vLook;
varying float vHeat;
varying float vWho;
varying vec3 vBake;
uniform float uPixel;
uniform sampler2D tTorso;
uniform sampler2D tTorsoNh;
uniform sampler2D tLimb;
uniform sampler2D tLimbNh;
uniform sampler2D tHide;
uniform sampler2D tHideNh;
uniform sampler2D tFlake;
uniform sampler2D tFlakeNh;
uniform vec4 uPools[14];
${NOISE_GLSL}
${RIG_GLSL}
// The pool a tuft stands in is a small light on the animal that feeds there: x and z of it, and how far it is open.
// What comes back is the light a face of that albedo sends on, the dull part and a wet glint, before the colour of the heat.
vec3 poolLight(vec4 q, vec3 p, vec3 n, vec3 v, vec3 albedo, float wrap, float gloss) {
  vec3 d = vec3(q.x, 0.15, q.y) - p;
  float d2 = dot(d, d);
  vec3 l = d * inversesqrt(d2);
  float facing = max(mix(dot(n, l), 1.0, wrap), 0.0);
  float nh = max(dot(n, normalize(l + v)), 0.0);
  // It is a small light: past eight metres the fume has most of it, as it has of the rig's round lights. Without that the pool, twelve metres
  // from the body, lit a flank as hard as the sky did, in red, wherever the grain of the hide happened to face it.
  float q2 = d2 / 64.0;
  // A root stands in the pool: its foot is in the full glare and its top, a few metres up in the fume, has little of it.
  float e = q.z * 3.14159 * 2.25 / (d2 + 2.25) * facing / (1.0 + q2 * q2) * mix(1.0, 2.6 / (1.0 + 2.5 * p.y * p.y), gloss);
  return (albedo / 3.14159 + vec3(gloss * 0.2 * pow(nh, 20.0))) * e * uCast;
}
// The lake's light on a face that looks down or sideways at it: the rig's own taps (lakeIrradiance) without its share for faces that look up.
vec3 lakeBelow(vec3 p, vec3 n) {
  float h = max(p.y, 0.35);
  float side = length(n.xz);
  vec2 dir = side > 1e-4 ? n.xz / side : vec2(0.0);
  vec2 reach = dir * h * side;
  vec3 e = lakeGlow(p.xz + reach * 0.9, h * 0.8) * 2.0;
  e += lakeGlow(p.xz + reach * 2.6, h * 1.6) * 1.2;
  e += lakeGlow(p.xz + reach * 6.5, h * 4.0) * 0.2;
  return e * 3.14159 * lakeReach(h);
}
// The share of the round lights (the fountains, the fall) that an animal takes. A round light has no shade in it and wraps a quarter of the
// way round whatever it lights, so a flank that faces a row of fountains 75 m off was as red as its belly. The pictures have them dark against
// the glow: smoke and the animal's own legs stand between.
const float FAR_FIRE = 0.08;
// The share of the same lights that a face seen edge on takes: the warm rim of the pictures, on the side turned to the fire only.
const float FIRE_RIM = 3.0;
// The share of the lake's light under it that a down face takes, and the share of the sky that the crust sends back up. Measured on the
// flank of the feeding picture's hero: 36 26 23 there.
const float LAKE_UNDER = 0.25;
const float LEG_RIM = 0.8;
const float CRUST_BOUNCE = 0.45;
// How hard the pool lights the animal that feeds at it, against a bare round light of its size.
const float POOL = 1.6;
void main() {
  vec3 ng = normalize(vNormal);
  vec3 v = normalize(cameraPosition - vWorld);
  float far = length(cameraPosition - vWorld);
  float kind = vLook.x;
  float body = 1.0 - smoothstep(0.4, 0.6, kind);
  float neck = smoothstep(0.5, 0.9, kind) * (1.0 - smoothstep(1.1, 1.5, kind));
  float tendril = smoothstep(1.5, 1.9, kind) * (1.0 - smoothstep(2.1, 2.5, kind));
  float pad = smoothstep(3.5, 3.9, kind) * (1.0 - smoothstep(4.1, 4.5, kind));
  float rag = smoothstep(4.5, 4.9, kind);
  float limb = 1.0 - max(body, rag);
  float seed = vInfo.w;
  float woven = clamp(-vBake.z, 0.0, 1.0);

  // Which way the skin's own two directions run in the world here, so that relief drawn on the skin can turn the normal.
  vec3 dpx = dFdx(vWorld);
  vec3 dpy = dFdy(vWorld);
  vec2 dux = dFdx(vUv);
  vec2 duy = dFdy(vUv);
  vec3 r1 = cross(dpy, ng);
  vec3 r2 = cross(ng, dpx);
  float det = dot(dpx, r1);
  det = (det < 0.0 ? -1.0 : 1.0) * max(abs(det), 1e-10);
  vec3 gu = (r1 * dux.x + r2 * duy.x) / det;
  vec3 gv = (r1 * dux.y + r2 * duy.y) / det;
  vec3 hu = gu * inversesqrt(max(dot(gu, gu), 1e-12));
  vec3 hv = gv * inversesqrt(max(dot(gv, gv), 1e-12));
  gu /= max(1.0, length(gu));
  gv /= max(1.0, length(gv));

  // The skin is two photographs of dry hide, drawn at their own contrast: on the trunk a sheet of shrunken, cracked, peeling hide; on the legs
  // and the neck a sheet of dry cords and bark whose grain runs along the limb and winds round it a little as it goes down.
  float onLimb = 1.0 - max(body, rag);
  vec2 uvS = mix(vUv.yx / vec2(3.0, 3.4) + seed * 3.1, vec2(vUv.y + 0.07 * vUv.x, vUv.x) / vec2(1.05, 1.3) + seed * 1.7, onLimb);
  vec2 sx = dFdx(uvS);
  vec2 sy = dFdy(uvS);
  vec2 bakeUv = vec2(vBake.x, (clamp(vBake.y, 0.003, 0.997) + floor(vBake.z + 0.5)) / 3.0);
  vec2 bx = dFdx(bakeUv);
  vec2 by = dFdy(bakeUv);
  vec2 uvP = vUv / vec2(1.9, 1.5) + seed * 5.3;
  vec2 px = dFdx(uvP);
  vec2 py = dFdy(uvP);
  float fine = smoothstep(260.0, 60.0, far);
  vec3 skinC;
  vec3 nh;
  vec3 slopeW;
  float plate = 0.0;
  if (onLimb > 0.5) {
    skinC = textureGrad(tLimb, uvS, sx, sy).rgb;
    nh = textureGrad(tLimbNh, uvS, sx, sy).rgb;
    // Across the sheet is round the limb, down the sheet is along it.
    slopeW = (gv * (nh.r - 0.5) - gu * (nh.g - 0.5)) * 2.6 * fine;
    // Over the cords what is left of the hide: plates with cracks between them, some lifted at an edge, the cords bare where a plate has gone.
    vec3 plateN = textureGrad(tTorsoNh, uvP, px, py).rgb;
    vec3 plateC = textureGrad(tTorso, uvP, px, py).rgb;
    // A leg is not one bark from the trunk to the pad: the thigh keeps most of its plated hide, the shin has lost it and is bare cord,
    // and the last metre over the pad is caked with what the pad kicks up.
    float legUp = smoothstep(2.0, 7.0, vWorld.y) * (1.0 - neck) * (1.0 - tendril);
    float shin = (1.0 - smoothstep(2.0, 7.0, vWorld.y)) * (1.0 - neck) * (1.0 - tendril);
    plate = smoothstep(0.42, 0.58, plateN.b + 0.25 * (vnoise(vUv * vec2(0.5, 0.9) + seed * 3.0) - 0.5) + 0.16 * legUp - 0.2 * shin) * (1.0 - tendril);
    slopeW = mix(slopeW, slopeW * 0.35 + (gu * (plateN.r - 0.5) - gv * (plateN.g - 0.5)) * 3.0 * fine, plate);
    skinC = mix(skinC * 0.8, plateC * 1.7, plate);
    nh.b = mix(nh.b * 0.8, 0.25 + 0.75 * plateN.b, plate);
  } else {
    skinC = textureGrad(tTorso, uvS, sx, sy).rgb;
    nh = textureGrad(tTorsoNh, uvS, sx, sy).rgb;
    slopeW = (gv * (nh.r - 0.5) - gu * (nh.g - 0.5)) * 2.2 * fine;
  }
  float high = nh.b;
  // The sheets are browner than the animals of the pictures, which are the grey of old bone and ash with a little umber in it.
  skinC = mix(vec3(dot(skinC, vec3(0.3, 0.55, 0.15))), skinC, mix(0.6, 0.3, onLimb));

  // Rings round the neck, closer and deeper toward the crown; creases across a joint.
  float crown = smoothstep(0.62, 0.95, vLook.y) * neck;
  float ringAt = vUv.x * 6.2832 / 0.42 + mix(11.0, 2.5, neck) * vnoise(vUv * vec2(0.9, 5.0) + seed) + mix(5.0, 1.0, neck) * vnoise(vUv * vec2(2.3, 11.0) + seed * 1.7);
  float crease = (1.0 - neck) * limb * (1.0 - tendril) * vLook.y * 0.55;
  float ringAmp = (0.04 * crown + crease + 0.015 * neck) * fine * (1.0 - 0.92 * woven);
  slopeW += gu * ringAmp * sin(ringAt) * 1.1;
  float ridge = 0.5 + 0.5 * cos(ringAt);
  vec3 n = normalize(ng + slopeW * (1.0 - 0.8 * tendril));

  // No two alike: each is sootier or browner than the next.
  float crack = mix(smoothstep(0.1, 0.5, high), 0.75, 0.7);
  float sooty = fract(sin(vWho * 12.9898 + 4.1) * 43758.5453);
  float warm = fract(sin(vWho * 78.233 + 1.7) * 43758.5453);
  float pale = vInfo.x;
  vec3 tone = mix(vec3(1.07, 1.0, 0.93), vec3(0.95, 1.0, 1.06), warm) * (0.78 + 0.5 * sooty);
  // The trunk is ash grey and umber; a leg is darker and browner (45 29 23 in its shade on the picture's hero, about 70 50 40 where the sky finds it).
  vec3 albedo = skinC * tone * mix(vec3(0.37), vec3(0.215, 0.195, 0.18), onLimb) * (0.9 + 0.25 * (pale - 0.4));
  albedo *= 1.0 - 0.3 * ringAmp * (1.0 - ridge);
  // The thigh is the ash grey of the trunk; the shin is darker and sootier the nearer the crust.
  float lowLeg = limb * (1.0 - neck) * (1.0 - tendril);
  albedo *= mix(vec3(1.0), mix(vec3(0.62, 0.58, 0.56), vec3(1.25, 1.27, 1.3), smoothstep(1.2, 7.5, vWorld.y)), lowLeg);
  // The pits of the grain are black and its ridges worn pale.
  float pit = smoothstep(0.2, 0.62, high);
  albedo *= mix(1.0, mix(0.6, 1.12, pit), (1.0 - tendril) * fine);
  // The trunk keeps its first skin: flaking hide in broad patches and cracked hide finer, over folds and strands drawn here.
  vec2 uvF = vUv / 2.5 + seed * 3.1;
  vec2 uvH = vec2(vUv.y * 0.8 - vUv.x * 0.25, vUv.x * 0.9 + vUv.y * 0.2) / 2.2 + seed * 1.7;
  vec2 dFx = dFdx(uvF);
  vec2 dFy = dFdy(uvF);
  vec2 dHx = dFdx(uvH);
  vec2 dHy = dFdy(uvH);
  float ownBody = 1.0;
  if (body > 0.5) {
    // Two pictures of skin: flaking hide in broad patches, and cracked hide finer. On a limb the fine one is drawn out along it
    // and winds round it a little as it goes down, as a dried root does.
    vec3 flakeC = textureGrad(tFlake, uvF, dFx, dFy).rgb;
    vec3 hideC = textureGrad(tHide, uvH, dHx, dHy).rgb;
    vec3 nhF = textureGrad(tFlakeNh, uvF, dFx, dFy).rgb;
    vec3 nhH = textureGrad(tHideNh, uvH, dHx, dHy).rgb;
    // The grain of the two pictures is a few centimetres across: two or three pixels of the hero. Turned as far as the pictures have it, it
    // put half of those pixels in the dark and the hide came out as red and black sand. It is kept as a faint tooth; the relief that reads is the folds.
    vec2 slopeF = (nhF.rg - 0.5) * 0.4;
    vec2 slopeH = (nhH.rg - 0.5) * 0.35 * fine;
    // On a limb of the hero the grain is what the lens is focused on: it is turned up there, and its pits are darkened below.
    vec2 slope = mix(slopeF + vec2(slopeH.x * 0.8 + slopeH.y * 0.6, slopeH.y * 0.8 - slopeH.x * 0.6), slopeF.yx * 1.6 + slopeH.yx * 2.4, limb);
    high = mix(nhF.b, nhH.b, 0.5 * fine);

    slope.y += 0.9 * neck * smoothstep(0.3, 0.8, vLook.y) * fine * (vnoise(vec2(vUv.x * 0.3, vUv.y * 60.0 + 0.25) + seed * 1.3) - vnoise(vec2(vUv.x * 0.3, vUv.y * 60.0 - 0.25) + seed * 1.3));

    // Where the hide is drawn together at the two ends of the body its pattern would pinch: it lies plain there.
    float pole = body * smoothstep(0.4, 0.8, vLook.y);
    slope *= 1.0 - pole;
    // Leather: folds that run along a limb and hang down a flank, finer ones across them, and rings of slack skin round a joint.
    float px = far * uPixel;
    // Bald places, where the hide is drawn tight and dry over what is under it: no folds there, a pale cracked parchment.
    float bald = smoothstep(0.5, 0.62, vnoise(vUv * 0.42 + seed * 11.0) + 0.2 * (nhF.b - 0.5)) * (1.0 - pole);
    float folds = (1.0 - tendril) * (1.0 - rag) * (1.0 - pole) * smoothstep(0.12, 0.03, px) * (1.0 - 0.8 * bald);
    float fold = 0.5;
    if (folds > 0.0) {
      // On a limb they are the grain of dead wood: short, and they wander round it, so that no line runs the length of a bone.
      // On the body they are lumps and short wrinkles that run no one way: torn dry flesh, not cloth that hangs.
      vec2 fu = mix(vec2(vUv.x * 1.8 + 1.3 * vnoise(vUv * vec2(0.9, 1.1) + seed), vUv.y * 1.5 + 1.3 * vnoise(vUv * vec2(1.3, 0.8) + seed * 2.0)), vec2(vUv.x * 2.6 + 1.6 * vnoise(vUv * vec2(1.7, 6.0) + seed * 3.1), vUv.y * 13.0 + 4.5 * vnoise(vUv * vec2(2.3, 3.0) + seed * 2.3)), limb) + seed * 5.3;
      float f1 = vnoise(fu);
      float f2 = vnoise(fu * vec2(2.3, 2.1) + 7.0);
      fold = 0.65 * f1 + 0.35 * f2;
      vec2 across = mix(vec2(1.0, 0.0), vec2(0.0, 1.0), limb);
      // The body is shrivelled: its folds are deeper and cross one another.
      float f3 = vnoise(fu.yx * vec2(1.7, 1.3) + 3.0);
      slope += folds * across * ((f1 - 0.5) * 1.5 + (f2 - 0.5) * 0.9) * (1.0 + 1.3 * body);
      slope += folds * across.yx * (f3 - 0.5) * 1.6 * body;
      fold = mix(fold, 0.6 * fold + 0.4 * f3, body);
    }
    // The body is dried flesh: strands that run along it, each a ridge with a dark gap beside it, none straight.
    float strand = 1.0;
    float flesh = body * (1.0 - pole) * folds;
    if (flesh > 0.0) {
      vec2 su = vec2(vUv.x * 0.8 + 0.7 * vnoise(vUv * vec2(1.3, 2.9) + seed * 2.0), vUv.y * 3.4 + 2.6 * vnoise(vUv * vec2(1.5, 2.1) + seed * 4.0)) + seed * 2.3;
      float s0 = 1.0 - abs(2.0 * vnoise(su) - 1.0);
      float s1 = 1.0 - abs(2.0 * vnoise(su + vec2(0.0, 0.22)) - 1.0);
      float t0 = 1.0 - abs(2.0 * vnoise(su * vec2(2.6, 2.3) + 5.0) - 1.0);
      float t1 = 1.0 - abs(2.0 * vnoise(su * vec2(2.6, 2.3) + vec2(5.0, 5.22)) - 1.0);
      strand = 0.65 * s0 + 0.35 * t0;
      slope.y += flesh * ((s1 - s0) * 1.8 + (t1 - t0) * 1.4);
    }
    // The torso sheet's own torn hide turns the light on the trunk too, under the folds: flakes of a hand's width with lifted edges.
    n = normalize(ng + mix((gu * slope.x + gv * slope.y) * mix(0.75, 1.15, fine) + slopeW * mix(0.55, 0.9, fine) * (1.0 - pole), slopeW * 1.5, bald));

    // A hide the colour of the crust it walks on: charcoal, a little brown, darker in its folds. No two alike: each is sootier or browner than the next.
    float lum = 0.55 * dot(flakeC, vec3(4.0)) + 0.45 * dot(hideC, vec3(5.2));
    lum = mix(lum, 0.9, pole);
    crack = mix(smoothstep(0.1, 0.5, high), 0.8, pole);
    crack = mix(crack, 0.75, 0.7);
    float mottle = vnoise(vUv * 0.9 + seed * 7.0);
    // The look of the place deepens the colour of what is dark: a hide a tenth warmer than grey comes out brown-black, as in the pictures.
    vec3 hide = vec3(0.128, 0.112, 0.1) * mix(vec3(1.05, 1.0, 0.95), vec3(0.97, 1.0, 1.03), warm) * (0.84 + 0.42 * sooty);
    // pale: a little lighter at the joints and where the skin is worn, never bone.
    albedo = hide * (0.86 + 0.14 * lum) * (0.6 + 0.4 * crack) * (0.82 + 0.3 * mottle + 0.25 * (pale - 0.4)) * (0.8 + 0.4 * fold) * (1.0 - 0.35 * body * smoothstep(0.55, 0.3, fold)) * mix(1.0, 0.5 + 0.75 * strand, flesh);
    // Dried fibre: threads of two or three centimetres that run along the trunk and wander, pale on their backs and black between,
    // and the torn flakes of the torso sheet over them at its own contrast. Far off they are gone before they can flicker.
    float near = smoothstep(0.035, 0.009, px) * (1.0 - pole) * (1.0 - rag);
    if (near > 0.0) {
      // The fibre of the hide runs along the trunk and wanders: a faint tone only, since drawn as lines it reads as stripes.
      vec2 fb = vec2(vUv.x * 0.5 + 0.5 * vnoise(vUv * vec2(0.6, 1.4) + seed * 6.0), vUv.y * 21.0 + 5.0 * vnoise(vUv * vec2(0.8, 1.7) + seed * 4.0) + 2.0 * fold);
      float thread = 0.6 * vnoise(fb + seed) + 0.4 * vnoise(fb * vec2(2.1, 2.3) + 3.0);
      // What carries the fine structure is the torso sheet's own relief, at the contrast a dry torn hide has: its pits and the cracks between
      // its flakes are black, its flakes charcoal, and the lifted edge of a flake holds the ash, pale.
      float keep = near * (1.0 - 0.6 * bald);
      albedo *= mix(1.0, mix(0.26, 1.3, smoothstep(0.2, 0.72, nh.b)) * mix(0.7, 1.08, smoothstep(0.3, 0.65, thread)), keep);
      float edge = smoothstep(0.64, 0.82, nh.b) * (0.5 + 0.5 * smoothstep(0.4, 0.7, nhF.b));
      albedo = mix(albedo, vec3(0.34, 0.31, 0.28) * (0.7 + 0.5 * nhF.b), edge * 0.6 * keep * smoothstep(-0.6, 0.2, ng.y));
    }
    // Dry sinew and torn flesh: the pits of the grain are black, its ridges worn pale, and ash is caked on it in scabs with hard edges.
    float rough = (1.0 - tendril) * (1.0 - rag) * (1.0 - pole) * fine * (1.0 - 0.75 * neck * smoothstep(0.3, 0.9, vLook.y));
    pit = smoothstep(0.22, 0.62, high);
    albedo *= mix(1.0, mix(0.42, 1.12, pit), rough);
    albedo *= mix(1.0, mix(0.68, 1.1, smoothstep(0.3, 0.7, fold)), rough * limb);
    // A leg is darker and browner than the back: measured on the picture's hero, 45 29 23 in its shade and about 70 50 40 where the sky finds it.
    albedo *= mix(vec3(1.0), vec3(0.7, 0.6, 0.54), limb * (1.0 - tendril));
    float cake = smoothstep(0.56, 0.6, vnoise(vUv * vec2(1.6, 4.5) + seed * 9.0) + 0.3 * (high - 0.5) + 0.12 * (fold - 0.5)) * rough;
    albedo = mix(albedo, vec3(0.125, 0.115, 0.105) * (0.55 + 0.6 * high), 0.6 * cake * mix(0.7, 0.8, limb));
    // Ash lies pale on every ridge of the trunk that looks up, and the hollows between are black.
    float crest = body * (1.0 - pole) * smoothstep(0.52, 0.72, fold + 0.25 * (high - 0.5)) * smoothstep(-0.35, 0.45, n.y) * fine;
    // The one the long lens looks at carries the most of it; on the others it is thin and grey.
    float ashy = 1.0 - smoothstep(0.05, 0.3, abs(seed - 1.988));
    albedo = mix(albedo, mix(vec3(0.2, 0.185, 0.17), vec3(0.3, 0.245, 0.2), ashy) * (0.6 + 0.5 * high), mix(0.3, 0.5, ashy) * crest);
    albedo *= 1.0 - 0.45 * body * (1.0 - pole) * fine * smoothstep(0.42, 0.22, fold);
    albedo = mix(albedo, skinC * tone * 0.36 * mix(0.55, 1.1, smoothstep(0.2, 0.6, nh.b)), 0.85 * bald);
    // Scab like the crust's own skin, in patches on the back and the rump.
    float scab = (1.0 - bald) * body * smoothstep(-0.1, 0.5, ng.y) * smoothstep(0.5, 0.68, vnoise(vUv * 0.55 + seed * 3.0) + 0.25 * (nhF.b - 0.5)) * (1.0 - pole);
    albedo = mix(albedo, vec3(0.1, 0.097, 0.094) * (0.6 + 0.4 * dot(flakeC, vec3(4.0))) * (0.7 + 0.3 * crack), 0.8 * scab);
    ownBody = mix(1.0, 0.5 + 0.5 * strand, flesh) * (0.75 + 0.25 * smoothstep(0.2, 0.6, fold));
  }
  float stain = smoothstep(0.35, 0.75, vnoise(vUv * vec2(1.3, 9.0) + seed * 2.0));
  // The last third of the neck pales to bone and is ribbed like a spine; the roots are pale fibre, cream with brown stains. They do not glow:
  // they are pale things in the light of the pool.
  vec3 bone = vec3(0.38, 0.33, 0.265) * mix(1.0, 0.5, stain) * (0.7 + 0.3 * crack);
  float crownPale = neck * mix(0.04, 1.0, smoothstep(0.28, 0.93, vLook.y));
  // The lower neck and the crown are dry wood, brown, with pale worn cords that run down them into the roots and dark gaps between.
  // The grain runs along the neck: each cord holds for metres, so that none steps across to the next in a zigzag.
  float cord = 0.55 * vnoise(vec2(vUv.x * 0.3, vUv.y * 44.0) + seed * 1.3) + 0.45 * vnoise(vec2(vUv.x * 0.7, vUv.y * 110.0) + seed * 2.1);
  vec3 wood = vec3(0.2, 0.158, 0.122) * mix(1.0, 0.6, stain) * (0.6 + 0.4 * crack);
  albedo = mix(albedo, wood * mix(0.4, 1.25, smoothstep(0.26, 0.5, cord)) * (0.8 + 0.2 * ridge) * (0.8 + 0.24 * vnoise(vUv * vec2(2.6, 15.0) + seed)) * (0.55 + 0.9 * pit), 0.6 * crownPale);
  // A root is dark where it leaves the crown and tan below, where the pool finds it.
  // A tuft that is not over a pool has nothing to light it from below: its roots are dull and brown there, not pale specks under the sky.
  float fed = uPools[int(vWho + 0.5)].z;
  vec3 fibre = bone * mix(vec3(0.5, 0.4, 0.3), vec3(1.0, 0.95, 0.85), fed);
  // A root is brown wood where it leaves the crown and pale fibre lower down, streaked along its length.
  // A root is a bundle of fibres as thick as a finger: five or six of them round it, each with a dark groove beside it that turns the
  // light, and finer threads on their backs. They wind round the root a little as they go down.
  vec2 rootAt = vec2(vUv.x * 1.6, (vUv.y + 0.035 * vUv.x) * 15.0) + seed;
  float streak = 0.65 * vnoise(rootAt) + 0.35 * vnoise(vec2(vUv.x * 2.0, vUv.y * 55.0) + seed);
  float streakUp = 0.65 * vnoise(rootAt + vec2(0.0, 0.3)) + 0.35 * vnoise(vec2(vUv.x * 2.0, vUv.y * 55.0 + 0.3) + seed);
  n = normalize(n + hv * (streakUp - streak) * 2.4 * tendril * fine);
  float groove = smoothstep(0.3, 0.56, streak);
  albedo = mix(albedo, mix(vec3(0.2, 0.158, 0.122), fibre * vec3(1.5, 1.55, 1.6), smoothstep(0.1, 0.55, vLook.y)) * mix(0.14, 1.35, groove) * (0.85 + 0.3 * vnoise(vUv * vec2(3.0, 40.0) + seed)), tendril);

  // Ash lies on whatever faces the sky, in the hollows first, and dust is carried up the legs from the crust.
  float grit = vnoise(vUv * 9.0 + seed);
  float up = smoothstep(0.2, 0.8, ng.y);
  float ash = up * smoothstep(0.95, 0.35, high + 0.4 * grit - 0.6 * up) * (1.0 - tendril) * (0.55 - 0.1 * body);
  float dust = smoothstep(2.6, 0.1, vWorld.y) * (0.25 + 0.5 * grit) * (1.0 - tendril);
  albedo = mix(albedo, vec3(0.146, 0.146, 0.15) * (0.7 + 0.3 * grit), 0.55 * ash * smoothstep(0.4, 3.0, vWorld.y));
  // The dust is the crust's own: a foot is as dark as what it stands on, and the shin over it is stained with it.
  albedo = mix(albedo, vec3(0.07, 0.062, 0.056) * (0.6 + 0.6 * grit), dust * (0.45 + 0.4 * (1.0 - pit)));
  // Charred ash is caked on the shins in broken scabs with hard edges, thickest over the pad and gone by the hock: dark grey brown,
  // a little lighter than the cord under it, never pale.
  float scabAt = vnoise(vUv * vec2(2.3, 5.5) + seed * 4.0) + 0.5 * (vnoise(vUv * vec2(7.0, 13.0) + seed * 8.0) - 0.5) + 0.3 * (high - 0.5);
  float shinAsh = smoothstep(0.5, 0.56, scabAt) * smoothstep(5.2, 2.2, vWorld.y) * smoothstep(0.35, 1.0, vWorld.y) * lowLeg * fine;
  albedo = mix(albedo, vec3(0.104, 0.088, 0.076) * (0.55 + 0.7 * grit) * (0.6 + 0.55 * pit), 0.7 * shinAsh);
  // The foot itself is caked black with what it treads in: wet crust, not ash.
  // A crumb that falls from a pad is dry crust and its dust: grey brown, lighter than the wet cake on the pad.
  float crumb = smoothstep(4.15, 4.25, kind) * (1.0 - smoothstep(4.35, 4.45, kind));
  float foot = max(smoothstep(0.9, 0.25, vWorld.y) * (1.0 - body), smoothstep(3.4, 3.9, kind) * (1.0 - rag)) * (1.0 - tendril) * (1.0 - crumb);
  albedo = mix(albedo, vec3(0.16, 0.14, 0.125) * (0.6 + 0.7 * grit), crumb);
  albedo = mix(albedo, vec3(0.034, 0.03, 0.028) * (0.55 + 0.7 * grit) * (0.6 + 0.5 * pit), 0.85 * foot);
  if (woven > 0.001) {
    // These coordinates follow the longitudinal fibres across the solid junction and down each branch.
    vec2 weave = vBake.xy;
    float twist = vnoise(weave * vec2(2.7, 5.6) + seed * 2.8);
    vec2 yarn = vec2(weave.x * 2.1, weave.y * 35.0 + 2.3 * twist);
    float fold = vnoise(yarn + seed);
    float foldAcross = vnoise(yarn + vec2(0.0, 0.34) + seed);
    float tooth = mix(high, vnoise(weave * vec2(18.0, 53.0) + seed), 0.48);
    float dark = smoothstep(0.24, 0.66, fold * 0.55 + twist * 0.28 + tooth * 0.17);
    vec3 hide = mix(vec3(0.082, 0.062, 0.047), vec3(0.215, 0.165, 0.119), dark);
    hide *= mix(1.0, 0.6 + 0.78 * smoothstep(0.26, 0.73, tooth), 0.67 * fine);
    albedo = mix(albedo, hide, woven * 0.88);
    n = normalize(mix(n, normalize(ng + (1.65 * (foldAcross - fold) * hv + (tooth - 0.5) * 0.20 * hu) * fine), woven * 0.74));
  }

  float own = ownBody * (0.5 + 0.5 * crack) * (1.0 - 0.35 * ringAmp * (1.0 - ridge));
  float occ = vInfo.y * own;
  // The hide is dull: no shine on it at all. Only the roots are wet.
  // The rig's light, put together here from its own parts and not by rigShade: its lake light gives a face that looks up a share of the
  // lava round it, which is right for rough ground at the lake's level and wrong for a back ten metres over it. An animal takes the sky
  // on what faces up and the lake on what faces down: the belly, the inside of the legs, the under side of the neck.
  float open = skyOpen(vWorld) * occ;
  float ny = mix(ng.y, n.y, 0.3);
  // On the trunk only what looks well down counts as under: a flank that leans in a little is still a flank.
  float under = mix(smoothstep(0.05, -0.7, ny), smoothstep(-0.45, -0.9, ny), body);
  // The fire's rim: a leg near a seam takes its light on the faces turned to it, low down, where a flank high over the lake does not.
  float rim = LEG_RIM * smoothstep(0.55, -0.25, ny) * smoothstep(5.5, 0.8, vWorld.y) * (1.0 + 0.7 * smoothstep(2.2, 0.3, vWorld.y)) * (1.0 - body) * (1.0 - tendril * (0.55 + 0.4 * smoothstep(0.3, 1.8, vWorld.y))) * (1.0 - 0.8 * neck);
  // The flank and the back of the trunk are dark grey brown with ash on them: the warm light belongs under the belly and on the inner legs.
  float flank = body * (1.0 - under);
  // The fires behind it (the fall, the river on the far slope, the fountains) rake it from the side and from behind: what is turned to them
  // AND seen edge on takes their light as a warm rim, broken by the relief of the hide, and what is turned away stays dark. The round lights
  // are read with the relief's own normal for the rim, so a ridge has a lit side and a dark one.
  vec3 fireN = normalize(mix(ng, n, 0.25));
  vec3 fire = emitterIrradiance(vWorld, fireN);
  float nvg = clamp(dot(ng, v), 0.0, 1.0);
  float edgeOn = pow(1.0 - nvg, 1.5);
  float fireRim = FIRE_RIM * edgeOn * (1.0 - tendril) * (1.0 - rag) * mix(0.35, 1.3, smoothstep(0.25, 0.7, high)) * (1.0 - 0.62 * woven);
  vec3 e = skyIrradiance(n) * open + ((LAKE_UNDER * under * (1.0 - 0.5 * body) * (1.0 - 0.6 * neck) + rim) * lakeBelow(vWorld, mix(ng, n, 0.3)) + (FAR_FIRE * (1.0 - 0.6 * flank) + fireRim) * fire) * occ;
  // The pool it feeds at lights it from below at any reach (the rig's apron): the belly takes it, the legs and the neck a little less, the back and the flanks next to none.
  // The roots and the crown have the pool's own glare already (poolLight below).
  vec2 poolWay;
  e += poolApron(vWorld, normalize(mix(ng, n, 0.3)), 14.0, poolWay) * own * mix(0.1, 0.045 * mix(0.1, 1.0, under), body) * (1.0 - 0.85 * tendril) * (1.0 - 0.7 * crown);
  // The grey crust under it sends some of the sky back up at what faces down or sideways: without it a flank has only the red of the lake.
  e += CRUST_BOUNCE * skyIrradiance(vec3(0.0, 1.0, 0.0)) * (0.5 - 0.5 * n.y) * open;
  vec3 c = albedo * e / 3.14159;
  vec3 rs = reflect(-v, n);
  // Dull, with the faint sheen of old leather on what faces the sky.
  float topside = smoothstep(0.15, 0.8, n.y) * (1.0 - tendril) * (1.0 - 0.7 * dust);
  if (topside > 0.01) {
    float nvs = clamp(dot(n, v), 0.0, 1.0);
    c += topside * (0.012 + 0.1 * pow(1.0 - nvs, 4.0)) * skyIrradiance(normalize(rs + n)) / 3.14159 * open;
  }
  if (tendril > 0.01 && rs.y > 0.15) {
    float nv = clamp(dot(n, v), 0.0, 1.0);
    c += tendril * 0.12 * (0.04 + 0.96 * pow(1.0 - nv, 5.0)) * skyRadiance(rs) * smoothstep(0.15, 0.7, rs.y) * own;
  }
  // The pool under its tuft lights what faces it: the roots, the lower neck, the inside of the legs, the belly.
  // A root takes the pool's glare over its last metre only: higher up it is pale fibre under the sky, as the picture has it.
  vec4 pool = uPools[int(vWho + 0.5)];
  float wovenPool = 0.29 + 0.23 * smoothstep(2.2, 0.50, vWorld.y);
  if (pool.z > 0.0) c += blackbody(1350.0) * poolLight(pool, vWorld, normalize(mix(ng, n, 0.3 + 0.7 * tendril)), v, albedo, 0.08 * tendril + 0.045 * woven, tendril * (1.0 - 0.15 * woven)) * own * POOL * (1.0 - 0.2 * tendril) * (1.0 - 0.75 * flank) * (1.0 - 0.7 * body) * mix(1.0, 0.5 + 0.4 * smoothstep(0.3, 1.6, vWorld.y), tendril) * mix(1.0 - 0.8 * neck, wovenPool, woven);
  // The roots are thin: the heat under them shows through them.
  float thin = tendril * 0.08 * smoothstep(1.2, 0.15, vWorld.y);
  if (thin > 0.01) c += thin * albedo * lakeIrradianceFar(vWorld, vec3(0.0, -1.0, 0.0)) * occ / 3.14159;
  // Nothing on the animal glows by itself but the tips of the roots that are in the melt. The pose says which rings are down in a seam;
  // the lake's own map must agree that it is open there: a texel of it must carry at least a sixth of what lava under a thin skin sends out.
  if (vHeat > 0.001) {
    float hot = min(vHeat, 1.0);
    c += blackbody(mix(1020.0, 1180.0, hot)) * hot;
  }
  // A root is round and pale: its middle takes the light and its two edges turn from it, so each stands dark edged against the next, and the
  // fibre sends the pool's light on paler than it came, cream and not fire, as the picture has it.
  if (tendril > 0.01) {
    float round2 = mix(0.22, 1.0, smoothstep(0.15, 0.85, dot(normalize(vNormal), v)));
    float lum = dot(c, vec3(0.3, 0.5, 0.2));
    // Fire at its foot, cream over its middle, brown where it leaves the crown.
    float up2 = smoothstep(0.15, 1.1, vWorld.y);
    c = mix(c, mix(c, lum * vec3(1.5, 0.9, 0.56), 0.7 * up2) * round2 * mix(0.7, 0.24, up2) * (0.75 + 0.5 * vnoise(vec2(vUv.x * 1.3, seed * 7.0))), tendril * (1.0 - 0.44 * woven));
  }
  // The crown is worn wood, grey and tan: the pool warms it and does not paint it.
  if (crownPale > 0.01) {
    float lumC = dot(c, vec3(0.3, 0.5, 0.2));
    c = mix(c, lumC * vec3(1.22, 0.97, 0.8), 0.55 * crownPale * (1.0 - tendril) * (1.0 - 0.34 * woven));
    // Brown along the neck, and pale only at the knot, where the cords part into roots.
    c *= mix(1.0, mix(0.5, 0.9, smoothstep(0.8, 0.98, vLook.y)), crownPale * (1.0 - tendril));
  }
  // A crumb in the air is seen against the lit haze behind it: a dark speck, as the picture has them under the lifted pad.
  c *= mix(1.0, 0.16, crumb);
  gl_FragColor = vec4(rigOut(c), 1.0);
}`;

// The dust a pad throws up as it comes down: a low dark roll that creeps out along the crust and thins. One card a pad, turned to the camera.
export const PUFF_VERTEX = /* glsl */ `
attribute vec2 aCorner;
attribute float aFoot;
uniform vec4 uPuffs[56];
uniform vec4 uPuffSize[56];
uniform highp sampler2D tGround;
varying vec2 vCard;
varying vec3 vWorld;
varying vec3 vPuff;
void main() {
  vec4 q = uPuffs[int(aFoot + 0.5)];
  vec4 e = uPuffSize[int(aFoot + 0.5)];
  // x, z, the top of the crust there, how far it is through its life; its width and height, how thick it is, its own number.
  vec3 right = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
  float top = texture2D(tGround, vec2((aFoot + 0.5) / 56.0, 0.5)).r;
  vec3 p = vec3(q.x, top, q.z) + right * aCorner.x * e.x + vec3(0.0, 1.0, 0.0) * (aCorner.y * 0.5 + 0.5) * e.y;
  vCard = aCorner;
  vWorld = p;
  vPuff = vec3(q.w, e.z, e.w);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  if (e.z <= 0.0) gl_Position = vec4(0.0, 0.0, 3.0, 1.0);
}`;
export const PUFF_FRAGMENT = /* glsl */ `
precision highp float;
varying vec2 vCard;
varying vec3 vWorld;
varying vec3 vPuff;
${NOISE_GLSL}
${RIG_GLSL}
void main() {
  float life = vPuff.x;
  // It hugs the crust: thick at its foot, a ragged top no higher than the ankle, and it rolls outward both ways as it ages.
  vec2 c = vec2(vCard.x, vCard.y * 0.5 + 0.5);
  float out_ = abs(c.x);
  float roll = vnoise(vec2(out_ * 3.2 - life * 2.4 + vPuff.z * 7.0, c.y * 2.2 + vPuff.z * 3.0)) * 0.6 + vnoise(vec2(out_ * 8.0 - life * 3.6 - vPuff.z * 3.0, c.y * 5.5 - life * 0.8)) * 0.4;
  float top = 0.35 + 0.65 * roll;
  float body = (1.0 - smoothstep(0.35, 1.0, out_)) * (1.0 - smoothstep(0.15 * top, top, c.y)) * smoothstep(0.0, 0.06, c.y);
  // Hollow in the middle once it has spread: the dust goes out from under the pad in a ring.
  body *= mix(1.0, 0.3 + 0.7 * smoothstep(0.05, 0.5, out_), smoothstep(0.15, 0.6, life));
  float a = smoothstep(0.08, 0.9, body * (0.55 + 0.9 * roll)) * min(vPuff.y, 0.8);
  if (a < 0.003) discard;
  // The crust's own dust, dark, in the light of the place: the sky on it from above, the lake under it.
  vec3 e = skyIrradiance(vec3(0.0, 1.0, 0.0)) * skyOpen(vWorld) * 0.8 + 0.35 * lakeIrradianceFar(vWorld, vec3(0.0, -1.0, 0.0));
  vec3 col = vec3(0.17, 0.155, 0.145) * e / 3.14159;
  gl_FragColor = vec4(rigOut(col) * a, a);
}`;
