// The hide of a wader in the light of the rig: thin pale bare skin, like a plucked bird's, over ribs and joints; wet, clumped tendrils.
import { NOISE_GLSL, RIG_GLSL } from '../shared/glsl';

export const VERTEX = /* glsl */ `
attribute vec2 aUv;
attribute vec4 aInfo;
attribute vec2 aLook;
attribute float aHeat;
attribute float aWho;
attribute vec3 aRest;
attribute vec3 aRestN;
attribute vec4 aPic;
attribute float aLimb;
attribute vec3 aBake;
varying vec3 vBake;
varying vec4 vPic;
varying vec2 vLimb;
varying vec3 vRest;
varying vec3 vRestN;
uniform float uPixel;
uniform float uMirror;
uniform float uSea;
uniform vec4 uVeiled;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vUv;
varying vec4 vInfo;
varying vec2 vLook;
varying float vWet;
void main() {
  vec3 n = normalize(normal);
  vec3 p = position;
  // A leg or a strand a long way off is thinner than a pixel and would flicker: it is never drawn thinner than a pixel and a half.
  float far = length(cameraPosition - p);
  bool strand = aLook.x > 1.5 && aLook.x < 2.5;
  float least = strand ? 0.6 : 0.55;
  // The one lit far off in the vapour is out of focus there: its legs and neck would be lost in the blur at a pixel wide.
  least += 1.2 * uVeiled.z * step(length(p.xz - uVeiled.xy), 8.0);
  p += n * max(0.0, least * uPixel * far - aInfo.z);
  vWorld = p;
  vNormal = n;
  vUv = aUv;
  vInfo = aInfo;
  vLook = aLook;
  vWet = aHeat;
  vRest = aRest;
  vRestN = aRestN;
  vPic = aPic;
  vLimb = vec2(aLimb, aWho);
  vBake = aBake;
  // The mirror image: the same animal upside down under the level of the water.
  if (uMirror > 0.5) p.y = 2.0 * uSea - p.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  // Beyond sixty metres a mop is smaller than a pixel and, drawn at a pixel, is a red dot: there it is left off.
  if (strand && far > 60.0 + 90.0 * uVeiled.z * step(length(p.xz - uVeiled.xy), 8.0)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

/** The skin cuts no holes in the film's own picture (only in the water's mirror), so its depth can be laid before the picture, where the fog reads it. */
export const DEPTH_FRAGMENT = 'void main() { gl_FragColor = vec4(0.0); }';

export const FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vUv;
varying vec4 vInfo;
varying vec2 vLook;
varying float vWet;
varying vec3 vRest;
varying vec3 vRestN;
uniform float uSea;
uniform float uPixel;
uniform float uDead;
uniform vec4 uVeiled;
uniform vec2 uHideFinish;
uniform float uRaisedTuft;
uniform float uMirror;
uniform sampler2D tHide;
uniform sampler2D tHideNh;
uniform sampler2D tWader;
uniform sampler2D tWaderA;
uniform sampler2D tRelief;
varying vec3 vBake;
varying vec4 vPic;
varying vec2 vLimb;
${NOISE_GLSL}
${RIG_GLSL}
// A relief given as a height in metres turns the face: the slope is taken on the screen.
vec3 relief(vec3 p, vec3 n, float h) {
  vec3 dpx = dFdx(p);
  vec3 dpy = dFdy(p);
  vec3 r1 = cross(dpy, n);
  vec3 r2 = cross(n, dpx);
  float det = dot(dpx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * n - g);
}
void main() {
  // In the water's mirror only what stands above the water is seen, from the mirrored eye.
  vec3 eye = cameraPosition;
  if (uMirror > 0.5) {
    eye.y = 2.0 * uSea - eye.y;
  }
  vec3 n = normalize(vNormal);
  vec3 toEye = eye - vWorld;
  float far = length(toEye);
  vec3 v = toEye / far;
  // The dead one is drawn from both sides: whatever the lens sees of it faces the lens.
  if (uDead > 0.5 && dot(n, v) < 0.0) n = -n;
  // Where the skin folds over at the root of a leg its inner side is seen: it is skin facing the lens, in the shade of the fold.
  float inner = gl_FrontFacing || uMirror > 0.5 || uDead > 0.5 || dot(n, v) >= 0.0 ? 0.0 : 1.0;
  n = mix(n, -n, inner);
  float kind = vLook.x;
  float u = vLook.y;
  float seed = vInfo.w;
  float closeTrio = (1.0 - step(2.5, vLimb.y)) * (1.0 - uDead);
  float tendril = kind > 1.5 && kind < 2.5 ? 1.0 : 0.0;
  // How many metres a pixel covers here: detail finer than that is left out, not drawn as noise.
  float px = uPixel * far;
  float fine = smoothstep(0.014, 0.003, px);
  float mid = smoothstep(0.06, 0.012, px);

  float whole = step(3.5, kind);
  // One skin has no seam to lay a picture along: everything on it is laid by where the skin is on the animal at rest, on three axes.
  vec3 rn = normalize(vRestN + vec3(1e-5));
  vec3 tw = pow(abs(rn), vec3(4.0));
  tw /= tw.x + tw.y + tw.z;
  vec2 q = mix(vUv, vRest.xy + vRest.z * vec2(0.83, 0.41), whole) + seed * 1.37;
  float blotch = fbm(q * vec2(2.6, 3.4));
  float mottle = fbm(q * vec2(9.0, 11.0) + 5.0);
  float pimple = smoothstep(0.72, 0.9, vnoise(q * 95.0)) * fine;
  float vein = (1.0 - smoothstep(0.0, 0.05, abs(vnoise(q * vec2(4.0, 6.0) + 7.3) - 0.5))) * smoothstep(0.35, 0.6, vnoise(q * 1.7 + 2.0));
  // The picture of bare skin, one repeat 0.6 m wide, read at that size and at a third of it: its colour, its veins and its wrinkles.
  vec2 uvH = vUv / 0.6 + seed * 0.731;
  vec2 uvF = vUv.yx / 0.19 + seed * 0.417;
  vec3 hideC = vec3(0.693, 0.585, 0.53);
  vec3 hideF = hideC;
  float grain = 0.5;
  float swell = 0.5;
  if (whole > 0.5) {
    vec3 r6 = vRest / 0.6 + seed * 0.731;
    vec3 r2 = vRest / 0.19 + seed * 0.417;
    hideC = tw.x * texture2D(tHide, r6.zy).rgb + tw.y * texture2D(tHide, r6.xz).rgb + tw.z * texture2D(tHide, r6.xy).rgb;
    swell = tw.x * texture2D(tHideNh, r6.zy).b + tw.y * texture2D(tHideNh, r6.xz).b + tw.z * texture2D(tHideNh, r6.xy).b;
    vec2 one = tw.z > max(tw.x, tw.y) ? r2.xy : tw.y > tw.x ? r2.xz : r2.zy;
    hideF = texture2D(tHide, one).rgb;
    grain = texture2D(tHideNh, one).b;
  } else if (tendril < 0.5) {
    hideC = texture2D(tHide, uvH).rgb;
    hideF = texture2D(tHide, uvF).rgb;
    swell = texture2D(tHideNh, uvH).b;
    grain = texture2D(tHideNh, uvF).b;
  }
  // What the picture says of the skin beside its own mean: applied to the colour the shader sets for each part.
  vec3 told = mix(vec3(1.0), (0.85 * hideC + 0.15 * hideF) / vec3(0.693, 0.585, 0.53), mid);
  told = mix(vec3(dot(told, vec3(0.333))), told, 1.1);
  float crack = clamp(dot(told, vec3(0.333)), 0.0, 2.0);

  vec3 pale = mix(vec3(0.55, 0.38, 0.35), vec3(0.8, 0.65, 0.59), smoothstep(0.25, 0.7, blotch)) * (0.78 + 0.44 * mottle) * clamp(mix(vec3(1.0), told, kind > 2.5 ? 0.45 : 1.0), 0.0, 2.0);
  vec3 raw = vec3(0.58, 0.34, 0.3);
  vec3 albedo;
  float rough = 0.7;
  float height = 0.0;
  float occ = vInfo.y;
  float wet = 0.0;
  float wetRough = 0.22;
  float dampShank = 0.0;
  float siltCoat = 0.0;
  float hideGraze = 0.0;
  float thin = 0.5;
  float soaked = 0.0;
  if (whole > 0.5) {
    // One skin over the whole animal: bare, pale, thin. The ribs and the bones are in its shape; here they are sharpened and coloured.
    float legT = vInfo.x;
    float neckU = vLook.y;
    float cage = vUv.y;
    float bridge = 0.0;
    if (uHideFinish.x > 0.0 || uHideFinish.y > 0.0) {
      float rimAnimal = 1.0 - step(0.5, abs(vLimb.y - uVeiled.w));
      float upper = (uHideFinish.x * closeTrio + uHideFinish.y * rimAnimal) * (1.0 - smoothstep(0.045, 0.22, legT));
      if (upper > 0.0) {
        // Oblique bridges of fascia interrupt the grooves in rest space; they move with the hide, not with the light.
        vec2 tissue = vec2(q.x + 0.43 * q.y, q.y - 0.35 * q.x);
        float crossGrain = vnoise(tissue * vec2(8.6, 13.4) + 11.0);
        float tissueMask = smoothstep(0.31, 0.69, 0.58 * crossGrain + 0.42 * mottle);
        bridge = upper * smoothstep(0.09, 0.48, cage) * mix(0.22, 0.92, tissueMask);
        float neckSkin = 1.0 + 0.2 * smoothstep(0.04, 0.22, neckU);
        hideGraze = min(0.94, upper * neckSkin * mix(0.33, 0.91, smoothstep(0.32, 0.67, 0.72 * blotch + 0.28 * mottle)));
      }
    }
    // On these three torsos the live ribs provide the spacing; the common side plate supplies flesh, not another set of ribs.
    float fascia = closeTrio * (1.0 - smoothstep(0.05, 0.18, legT))
      * (1.0 - smoothstep(0.015, 0.10, neckU)) * smoothstep(0.06, 0.45, cage) * mix(0.48, 0.76, blotch);
    float each = 0.45 + 0.55 * hash12(vec2(floor(vUv.x + 0.5) * 3.7, seed));
    float rib = pow(0.5 + 0.5 * cos(vUv.x * 6.2832), 1.6) * each;
    float between = cage * (each - rib);
    float drape = fbm(q * vec2(5.0, 7.0) + 9.0) - 0.5;
    float crease = fbm(q * vec2(23.0, 31.0) + 3.0) - 0.5;
    // Slack skin in folds across the neck where it leaves the chest, and round every joint.
    float joint = exp(-pow((legT - 0.47) / 0.05, 2.0)) + exp(-pow((legT - 0.94) / 0.03, 2.0));
    float shank = smoothstep(0.4, 0.66, legT + 0.07 * (blotch - 0.5) + 0.04 * (mottle - 0.5));
    float fold = 0.5 * (vnoise(vec2(dot(vRest.xy, vec2(0.89, 0.45)) * 46.0 + 3.0 * vnoise(q * 7.0), vRest.z * 9.0 + dot(vRest.xy, vec2(-0.45, 0.89)) * 7.0) + seed) - 0.5) * smoothstep(0.02, 0.12, neckU);
    // Its own relief, sculpted on its own shape and baked as seen from the side: every rib its own height, the folds where a leg leaves the
    // trunk, cords and plates down the shank, old scars. Read at the size a pixel covers here, so it asks nothing of the pixels beside it.
    float flank = smoothstep(0.1, 0.42, abs(rn.z)) * vBake.z * (1.0 - uDead) * (1.0 - 0.91 * fascia);
    vec3 cut = textureLod(tRelief, vBake.xy, clamp(log2(px / 0.0023), 0.0, 7.0)).rgb;
    float tissueRelief = flank * (1.0 - bridge);
    float sculpt = (cut.r - 0.5) * 0.0132 * tissueRelief;
    float open = mix(1.0, min(cut.g / 0.88, 1.15), tissueRelief * mid);
    float scar = cut.b * flank * mid;
    // Fill part of the live rib trough in the shading normal, without moving the flesh or its silhouette.
    float ribRelief = mix(0.002 * rib * cage * (1.0 - flank), -0.0042 * (rib - 0.26 * each) * cage, bridge);
    height = (ribRelief + 0.0045 * (swell - 0.5) + 0.0012 * (grain - 0.5) + 0.012 * drape * (1.0 - 0.7 * cage) * (1.0 - 0.8 * shank) + 0.0035 * crease + 0.004 * fold) * mid + 1.3 * sculpt * mid;
    pale = mix(vec3(0.74, 0.63, 0.58), vec3(0.95, 0.89, 0.82), smoothstep(0.2, 0.65, blotch)) * (0.84 + 0.32 * mottle) * clamp(told, 0.0, 2.0);
    albedo = pale * (0.78 + 0.22 * crack) * (1.0 + (0.42 * drape + 0.34 * crease + 0.34 * fold) * mid);
    occ *= (1.0 - 0.14 * between * mid * (1.0 - flank) * (1.0 - 0.70 * bridge)) * open;
    albedo *= mix(vec3(1.0), vec3(0.8, 0.66, 0.62), clamp(1.6 * (1.0 - open), 0.0, 1.0));
    albedo = mix(albedo, vec3(0.6, 0.27, 0.25), 0.6 * scar);
    albedo = mix(albedo, vec3(0.4, 0.4, 0.52), 0.42 * vein * mid * (1.0 - shank));
    // Raw where bone rubs the skin from inside: the points of the hips, the spine, the joints, the end of the neck.
    float bony = smoothstep(0.55, 0.95, rn.y) * (1.0 - step(0.01, legT)) * (1.0 - smoothstep(0.0, 0.1, neckU));
    float sore = smoothstep(0.42, 0.66, mottle) * (0.25 + 0.45 * smoothstep(0.4, 0.65, blotch)) + 0.5 * smoothstep(0.52, 0.7, fbm(q * vec2(1.3, 1.9) + 3.0)) + 0.3 * bony + 0.75 * joint + smoothstep(0.62, 1.0, neckU) * (0.5 + 0.4 * blotch);
    albedo = mix(albedo, raw, 0.46 * clamp(sore, 0.0, 0.9));
    albedo = mix(albedo, vec3(0.62, 0.3, 0.28), 0.35 * pimple * smoothstep(0.4, 0.7, mottle));
    // The belly and the legs are splashed grey with silt; the foot is dark horn.
    float belly = smoothstep(-0.3, -0.9, rn.y) * (1.0 - step(0.01, legT)) * (1.0 - step(0.02, neckU));
    albedo = mix(albedo, vec3(0.36, 0.34, 0.31), belly * (0.3 + 0.4 * smoothstep(0.35, 0.65, vnoise(q * 13.0))));
    albedo = mix(albedo, vec3(0.42, 0.33, 0.29) * (0.6 + 0.6 * mottle), 0.5 * shank);
    float horn = smoothstep(0.955, 0.972, legT + 0.01 * (mottle - 0.5));
    albedo = mix(albedo, vec3(0.07, 0.055, 0.05) * (0.7 + 0.6 * crack), horn);
    rough = mix(rough, 0.45, horn);
    // The side view picture of a living one, laid on the skin where it is at rest: the trunk in its box, each leg down its own line,
    // the neck along its arc. It gives the skin its wrinkles, its ribs as soft shadows, its knees and its hooves.
    float limb = smoothstep(0.2, 0.8, vLimb.x);
    vec3 shot = mix(texture2D(tWader, vPic.xy).rgb, texture2D(tWader, vPic.zw).rgb, limb);
    float cover = mix(texture2D(tWaderA, vPic.xy).r, texture2D(tWaderA, vPic.zw).r, limb);
    float shown = smoothstep(0.5, 0.95, cover) * smoothstep(0.02, 0.06, dot(shot, vec3(0.333))) * mid * (1.0 - uDead) * (1.0 - 0.84 * fascia) * (1.0 - 0.80 * bridge);
    // The picture is of a whole animal and gives out before the lens is close: the sheet of bare skin, pores, creases, veins and blotches, is laid over it.
    albedo = mix(albedo, mix(shot, dot(shot, vec3(0.333)) * vec3(1.04, 1.0, 0.93), 0.66) * 3.0 * (0.92 + 0.16 * mottle) * mix(vec3(1.0), clamp(told, 0.0, 2.0), 0.8), 0.88 * shown * (1.0 - 0.6 * vBake.z * (1.0 - limb)));
    // Bare skin with little blood in it: grey cream, the red left to the blotches and the creases.
    albedo = mix(dot(albedo, vec3(0.3, 0.5, 0.2)) * vec3(1.06, 0.97, 0.93), albedo, 0.56) * vec3(1.21, 1.13, 1.1);
    height = height * (1.0 - 0.3 * shown) + 0.0035 * (dot(shot, vec3(0.333)) - 0.3) * shown * fine * (1.0 - 0.8 * flank);
    // Below the joint the leg is hard, scaled and grey with silt; the joints are knotted and raw; the foot is dark horn.
    float scaled = vnoise(q * vec2(70.0, 110.0));
    vec3 shankC = mix(vec3(0.4, 0.3, 0.27), vec3(0.64, 0.52, 0.47), mottle) * (0.7 + 0.6 * scaled);
    albedo = mix(albedo, shankC, 0.6 * shank * (1.0 - 0.6 * min(joint, 1.0)) * (1.0 - 0.7 * smoothstep(55.0, 140.0, far)));
    // The skin over a joint is slack and creased across the leg.
    float knuckle = vnoise(vec2(legT * 60.0, q.x * 30.0 + seed));
    albedo = mix(albedo, vec3(0.6, 0.31, 0.28) * (0.75 + 0.5 * knuckle), 0.5 * min(joint, 1.0));
    height += 0.003 * (knuckle - 0.5) * min(joint, 1.0) * mid;
    albedo = mix(albedo, vec3(0.07, 0.055, 0.05) * (0.7 + 0.6 * crack), horn);
    height += 0.0016 * (scaled - 0.5) * shank * fine;
    // No two are one colour: one is chalk pale, the next ruddy, the next grey with old silt.
    float own = hash12(vec2(seed, 1.7));
    albedo *= mix(vec3(0.88, 0.85, 0.84), vec3(1.08, 1.03, 1.0), own) * mix(vec3(1.0), vec3(1.04, 0.95, 0.92), step(0.6, hash12(vec2(seed, 6.1))));
    // Wet from the foot up to where it last stood deeper, and dark with it: the line is on the leg and goes with it when the foot is lifted.
    // Above it the leg has dried: salt in patches where the water stood, and pale silt caked on the shank above the salt. Only on those
    // that stand in the water or by it.
    float up = vWorld.y - uSea;
    float along = legT + 0.05 * (blotch - 0.5) + 0.015 * (scaled - 0.5) + 0.09 * (vnoise(vec2(vRest.x * 80.0 + vRest.z * 67.0, seed)) - 0.5);
    float leg = smoothstep(0.3, 0.42, legT) * (1.0 - horn);
    float below = smoothstep(0.7, 0.9, along) * smoothstep(0.95, 0.6, up);
    wet = leg * below;
    float dry = leg - wet;
    albedo = mix(albedo, vec3(0.6, 0.54, 0.48) * (0.7 + 0.6 * scaled), 0.34 * dry * smoothstep(1.3, 0.5, up) * (0.4 + 0.6 * mottle));
    float salt = smoothstep(0.66, 0.76, along) * smoothstep(1.3, 0.8, up) * smoothstep(0.42, 0.7, 0.6 * blotch + 0.4 * scaled + 0.3 * crack);
    albedo = mix(albedo, vec3(0.78, 0.76, 0.71), 0.6 * dry * salt);
    albedo *= 1.0 - 0.2 * wet;
    // Silt in the pores leaves a rough, broad sheen on the damp shank instead of a sharp transmitted rim. The horn is outside this band.
    dampShank = closeTrio * leg * smoothstep(0.49, 0.74, along) * (1.0 - smoothstep(0.74, 1.39, up));
    float grit = smoothstep(0.39, 0.67, 0.61 * mottle + 0.39 * scaled);
    albedo = mix(albedo, vec3(0.60, 0.53, 0.47) * (0.84 + 0.32 * scaled), 0.28 * dampShank * grit);
    height += 0.00125 * (scaled - 0.5) * dampShank * fine;
    rough = mix(rough, 0.50 + 0.24 * scaled, 0.72 * dampShank);
    wetRough = mix(wetRough, 0.38 + 0.11 * scaled, dampShank);
    // The surveyor's shank is skin over a bony plane, with fine creases and dabs of mud on the side that left the water.
    // At the very end the mask dies before it reaches the horn; neither the foot nor its contact belongs to this material pass.
    if (uHideFinish.x > 0.0 && abs(vLimb.y - 1.0) < 0.4) {
      float aboveHorn = 1.0 - smoothstep(0.895, 0.951, legT);
      float lower = smoothstep(0.46, 0.59, legT) * aboveHorn;
      float knuckleSide = joint * smoothstep(0.29, 0.41, legT) * aboveHorn;
      vec3 sideN = vec3(rn.x, rn.y, rn.z * sign(vRest.z));
      float facet = dot(sideN, vec3(0.78, 0.23, 0.54));
      float bone = smoothstep(-0.03, 0.41, facet);
      float cord = smoothstep(0.17, 0.39, facet) * (1.0 - smoothstep(0.43, 0.62, facet));
      float silted = vnoise(vec2(q.x * 34.0 + vRest.z * 6.9, q.y * 54.0) + 4.1);
      float fleck = smoothstep(0.38, 0.70, 0.72 * silted + 0.28 * mottle);
      float seep = lower * smoothstep(0.51, 0.78, along + 0.1 * (silted - 0.5))
        * (0.48 + 0.52 * dampShank) * mix(0.25, 0.91, fleck) * (0.69 + 0.31 * (1.0 - bone));
      albedo *= 1.0 + 0.16 * lower * (bone - 0.52) + 0.24 * knuckleSide * (bone - 0.56);
      albedo = mix(albedo, vec3(0.19, 0.14, 0.10) * (0.80 + 0.39 * mottle), 1.18 * seep);
      height += mid * (0.0025 * (cord - 0.25 * bone) * max(lower, knuckleSide) + 0.0019 * (fleck - 0.45) * seep);
      rough = mix(rough, 0.48 + 0.14 * silted, seep);
      wetRough = mix(wetRough, 0.30 + 0.13 * silted, seep);
    }
    wet = max(wet, smoothstep(0.3, 0.42, legT) * horn * smoothstep(0.95, 0.6, up));
    thin = mix(0.5, 0.75, smoothstep(0.1, 0.5, neckU)) * (1.0 - 0.3 * shank);
    // Settled silt on the two near channel waders. Height along the resting leg is a mark on the hide, not the current water or foot height.
    // The broken upper edge and horn fissure stay on the same skin even as a foot rotates; the water's reflection pass stays untouched.
    if (uHideFinish.x > 0.0 && uMirror < 0.5 && closeTrio > 0.0 && vLimb.y > 0.5 && legT > 0.65) {
      vec2 siltUV = vec2(vRest.x - 0.82 * vRest.z, vRest.y + 0.32 * vRest.z);
      float tongue = vnoise(siltUV * vec2(33.0, 10.0) + vec2(0.28 * seed, 5.3));
      float clots = vnoise(siltUV * vec2(35.0, 31.0) + 0.17 * seed + 2.4);
      float grits = vnoise(siltUV * vec2(82.0, 68.0) + 0.37 * seed);
      float tideMark = legT + 0.24 * (tongue - 0.5) + 0.10 * (clots - 0.5);
      float wicking = smoothstep(0.73, 0.89, tideMark) * smoothstep(0.65, 0.748, legT);
      float crust = smoothstep(0.29, 0.71, 0.72 * clots + 0.28 * grits);
      float toe = smoothstep(0.899, 0.965, legT);
      float split = (1.0 - smoothstep(0.06, 0.38, abs(rn.z + 0.33 * (clots - 0.5)))) * smoothstep(-0.2, 0.42, rn.x);
      // The mud-filled cleft and dabs in the horn are broader than individual grains; a few exposed plates still catch the light.
      float chip = vnoise(siltUV * vec2(49.0, 38.0) + vec2(8.7, 0.23 * seed));
      float fault = 1.0 - smoothstep(0.026, 0.115, abs(chip + 0.14 * (grits - 0.5) - 0.52));
      float plates = smoothstep(0.30, 0.60, max(clots, 0.80 * chip)) * (1.0 - 0.94 * max(split, 0.82 * fault));
      vec3 clay = mix(vec3(0.028, 0.024, 0.020), vec3(0.127, 0.099, 0.070), crust);
      vec3 shell = mix(vec3(0.016, 0.013, 0.012), vec3(0.161, 0.128, 0.094), plates);
      albedo = mix(albedo, mix(clay, shell, toe), max(wicking * mix(0.87, 0.97, crust), 0.99 * toe));
      float coat = max(wicking, toe);
      siltCoat = coat * (1.0 - 0.29 * mix(crust, plates, toe));
      wet = mix(wet, mix(0.96, 0.73, crust), coat);
      rough = mix(rough, 0.55 + 0.19 * crust, coat);
      wetRough = mix(wetRough, mix(0.49 - 0.12 * crust, 0.69 - 0.27 * plates, toe), coat);
      height += mid * (0.0075 * wicking * (clots - 0.5) + 0.002 * fine * coat * (grits - 0.5) + 0.0033 * toe * (plates - 0.6 * max(split, fault)));
      thin *= 1.0 - 0.91 * coat;
    }
    float dampBelly = closeTrio * belly * (0.31 + 0.52 * mottle);
    rough = mix(rough, 0.46 + 0.18 * grain, dampBelly);
    albedo *= 1.0 - 0.10 * dampBelly;
    // The back is damp with the breath of the shaft: it takes a sheen from the low sun.
    rough = mix(rough, 0.36, 0.7 * smoothstep(0.1, 0.8, n.y) * (1.0 - step(0.01, legT)));
    rough = mix(rough, max(rough, 0.74 + 0.16 * mottle), hideGraze);
  } else if (kind < 0.5) {
    // The trunk: the ribs show through the skin as fine ridges that curve down the flank, each a little unlike the next;
    // the points of the hips and the spine are rubbed raw, the belly is splashed grey with silt.
    float sn = sin(vUv.y / 0.32);
    float down = abs(cos(vUv.y / 0.32));
    float cage = smoothstep(0.36, 0.5, u) * smoothstep(0.92, 0.78, u) * smoothstep(0.55, 0.95, down) * smoothstep(-0.75, -0.25, sn) * smoothstep(0.6, 0.2, sn) * (0.55 + 0.45 * smoothstep(0.3, 0.6, blotch)) * (1.0 - uDead);
    // They lean back as they go down the flank, and none is quite the width of the next.
    float ribAt = (u - 0.2 * sn - 0.1 * sn * sn + 0.03 * (mottle - 0.5)) * 62.0 + 2.6 * vnoise(vec2(u * 7.0 + seed, vUv.y * 2.3));
    float rib = pow(0.5 + 0.5 * cos(ribAt), 2.0);
    float each = 0.35 + 0.65 * vnoise(vec2(floor(ribAt / 6.2832) * 7.1 + seed, vUv.y * 3.0));
    // The knuckles of the spine along the back, and the hollow of the flank behind the last rib.
    float back = smoothstep(0.9, 1.0, sn) * smoothstep(0.08, 0.2, u) * smoothstep(0.95, 0.8, u);
    float knuckle = back * pow(0.5 + 0.5 * cos(u * 70.0 + 2.0 * vnoise(vec2(u * 9.0, seed))), 2.0);
    // Between two ribs the skin is drawn in and sees less of the sky, whatever the light.
    float between_ = cage * (1.0 - rib) * each * mid;
    height = 0.017 * rib * each * cage * mid + 0.008 * knuckle * mid + (0.004 * (swell - 0.5) + 0.0008 * (grain - 0.5)) * mid;
    // Nothing under the skin is smooth: muscle gone slack, the heads of bones, old scars.
    float drape = fbm(q * vec2(5.0, 7.0) + 9.0) - 0.5;
    float crease = fbm(q * vec2(17.0, 23.0) + 3.0) - 0.5;
    height += (0.03 * drape + 0.003 * crease) * mid * (1.0 - 0.6 * cage);
    albedo = pale * (0.82 + 0.18 * crack) * (1.0 - 0.12 * between_) * (1.0 + (0.4 * drape + 0.12 * crease) * mid);
    float between = between_;
    occ *= 1.0 - 0.16 * between - 0.07 * back * (1.0 - knuckle) * mid;
    albedo = mix(albedo, vec3(0.4, 0.42, 0.52), 0.2 * vein * mid);
    float sore = smoothstep(0.42, 0.66, mottle) * (0.3 + 0.5 * smoothstep(0.4, 0.65, blotch)) + 0.55 * smoothstep(0.52, 0.7, fbm(q * vec2(1.3, 1.9) + 3.0)) + 0.4 * smoothstep(0.86, 1.0, u) + 0.3 * smoothstep(0.1, 0.0, u) + 0.3 * smoothstep(0.86, 1.0, sn);
    albedo = mix(albedo, raw, 0.55 * clamp(sore, 0.0, 0.8));
    albedo = mix(albedo, vec3(0.62, 0.3, 0.28), 0.35 * pimple * smoothstep(0.4, 0.7, mottle));
    float belly = smoothstep(-0.35, -0.95, sn);
    albedo = mix(albedo, vec3(0.36, 0.34, 0.31), belly * (0.35 + 0.45 * smoothstep(0.35, 0.65, vnoise(q * 13.0))));
  } else if (kind < 1.5) {
    // The neck: slack skin in folds where it leaves the chest, tighter and pinker along it, raw at the end where the tendrils root.
    float fold = vnoise(vec2(vUv.x * 34.0 + 3.0 * vnoise(vUv * 7.0 + seed), vUv.y * 9.0) + seed) - 0.5;
    height = 0.006 * fold * (1.0 - 0.45 * smoothstep(0.0, 0.4, u)) * mid + (0.003 * (swell - 0.5) + 0.0006 * (grain - 0.5)) * mid;
    albedo = pale * (0.82 + 0.18 * crack);
    albedo = mix(albedo, vec3(0.4, 0.42, 0.52), 0.16 * vein * mid);
    albedo = mix(albedo, raw, clamp(0.3 * smoothstep(0.5, 0.75, mottle) + smoothstep(0.6, 1.0, u) * (0.5 + 0.4 * blotch), 0.0, 0.85));
    albedo = mix(albedo, vec3(0.62, 0.3, 0.28), 0.3 * pimple * smoothstep(0.4, 0.7, mottle));
    albedo *= 1.0 + 0.22 * fold * (1.0 - 0.45 * smoothstep(0.0, 0.4, u)) * mid;
    thin = 0.7;
  } else if (kind < 2.5) {
    // The mop: roots of the same bare flesh as the neck where they leave it, rose down their length and dark tan at the thread of the tip;
    // the fine ends are redder; weed is weed. Wet, they are darker and shine. Thin as they are, the low sun comes through them.
    float type = floor(vInfo.x + 0.001);
    float tone = fract(vInfo.x);
    float own = hash12(vec2(seed, 9.0));
    soaked = mix(step(0.25, vWet), smoothstep(0.18, 0.82, vWet), closeTrio);
    float under = clamp(vWet * 2.0 - 1.0, 0.0, 1.0);
    float along = u + 0.16 * (vnoise(vec2(u * 6.0, seed * 13.0)) - 0.5);
    vec3 flesh = mix(vec3(0.82, 0.64, 0.62), vec3(0.74, 0.52, 0.52), own);
    vec3 rose = mix(vec3(0.66, 0.49, 0.5), vec3(0.8, 0.63, 0.62), tone);
    vec3 blood = mix(vec3(0.3, 0.17, 0.16), vec3(0.42, 0.27, 0.24), tone);
    flesh = mix(flesh, mix(vec3(0.83, 0.66, 0.65), vec3(0.97, 0.83, 0.80), own), closeTrio);
    rose = mix(rose, mix(vec3(0.75, 0.54, 0.53), vec3(0.94, 0.75, 0.73), tone), closeTrio);
    blood = mix(blood, mix(vec3(0.46, 0.29, 0.29), vec3(0.64, 0.43, 0.41), tone), closeTrio);
    albedo = mix(flesh, rose, smoothstep(0.1, 0.55, along));
    albedo = mix(albedo, blood, mix(0.7, 0.46, closeTrio) * smoothstep(0.66, 1.0, along));
    // Ringed and blotched like a worm, not one even colour down its length.
    albedo *= 0.86 + 0.28 * vnoise(vec2(vUv.x * 70.0, seed * 7.0));
    // No two strands are one colour: some are pale and some dark with blood.
    albedo *= mix(mix(vec3(0.72, 0.66, 0.62), vec3(0.86, 0.83, 0.81), closeTrio), vec3(1.1), hash12(vec2(seed * 3.7, 9.0)));
    // Soaked, a strand is darker and keeps its pink: the dark on a wet mop is the weed caught on it.
    vec3 darkDamp = mix(vec3(0.4, 0.25, 0.24), vec3(0.52, 0.37, 0.35), closeTrio);
    albedo = mix(albedo, darkDamp * (0.7 + 0.6 * tone), (0.15 + 0.3 * smoothstep(0.35, 1.0, along)) * soaked);
    // The thick ones at the heart of the mop are not one cord each: each is a hank of fine ones stuck together, and reads as strands.
    float hank = smoothstep(0.008, 0.02, vInfo.z);
    float lines = vnoise(vec2(vUv.y * 900.0 + 2.0 * vnoise(vec2(vUv.x * 9.0, seed)), vUv.x * 4.0 + seed));
    albedo *= mix(1.0, mix(0.55 + 0.9 * lines, 0.74 + 0.52 * lines, closeTrio), hank);
    occ *= mix(1.0, mix(0.6, 0.74, closeTrio) + mix(0.4, 0.26, closeTrio) * smoothstep(0.3, 0.6, lines), hank);
    float isWeed = step(1.5, type);
    // What has been dragged through the water has weed caught on its lower half, in patches.
    float caught = soaked * smoothstep(0.4, 0.6, vnoise(vec2(u * 5.0 + seed * 3.0, tone * 20.0))) * smoothstep(0.25, 0.5, u) * mix(0.88, 0.39 * smoothstep(0.59, 0.94, u), closeTrio);
    float middleTuft = (1.0 - step(0.4, abs(vLimb.y - 1.0))) * step(0.01, uHideFinish.x) * smoothstep(uSea + 0.6, uSea + 1.1, vWorld.y);
    float raised = uRaisedTuft * middleTuft;
    float tangle = middleTuft * smoothstep(0.68 - 0.26 * raised, 0.87 - 0.16 * raised, own)
      * smoothstep(0.26 - 0.12 * raised, 0.49 - 0.14 * raised, along)
      * mix(0.3 + 0.7 * smoothstep(0.31, 0.60, lines), 0.66 + 0.34 * smoothstep(0.30, 0.58, lines), raised);
    float weed = max(isWeed, max(caught, (0.85 + 0.15 * raised) * tangle));
    albedo = mix(albedo, mix(vec3(0.05, 0.055, 0.02), vec3(0.12, 0.105, 0.04), tone), weed);
    albedo *= 1.0 - raised * (0.08 + 0.29 * own) * smoothstep(0.12, 0.63, along);
    rough = mix(mix(0.5, 0.47 + 0.22 * tone, closeTrio), 0.88 - 0.32 * raised, weed);
    // Far off the mop is one mass: no strand of it is seen for itself.
    albedo = mix(mix(vec3(0.62, 0.42, 0.37), vec3(0.42, 0.25, 0.22), soaked), albedo, smoothstep(0.03, 0.008, px));
    wet = max(soaked * (0.55 + 0.45 * under), raised * (0.39 + 0.24 * weed));
    occ *= 0.72 + 0.28 * u;
    thin = mix(mix(0.3, 0.55, smoothstep(0.15, 0.8, u)), 0.08, weed);
  } else {
    // A leg: the thigh is the skin of the trunk; below the joint it is hard, scaled and grey with dried silt, the joints knotted and raw.
    float shank = smoothstep(0.36, 0.5, u + 0.08 * (blotch - 0.5));
    float joint = exp(-pow((u - 0.47) / 0.06, 2.0)) + exp(-pow((u - 0.93) / 0.04, 2.0));
    float scale = vnoise(vUv * vec2(55.0, 110.0) + seed);
    // Cords stand under the skin above and below the joint.
    float cord = pow(0.5 + 0.5 * cos(vUv.y / max(vInfo.z, 0.004) * 3.0 + seed), 3.0) * exp(-pow((u - 0.47) / 0.16, 2.0)) * (1.0 - 0.6 * joint);
    height = (0.002 * (swell - 0.5) + 0.0005 * (grain - 0.5)) * mid + 0.0018 * (scale - 0.5) * shank * fine + 0.006 * cord * mid;
    occ *= 1.0 - 0.25 * cord;
    albedo = pale * (0.8 + 0.2 * crack);
    albedo = mix(albedo, vec3(0.4, 0.42, 0.52), 0.16 * vein * mid * (1.0 - shank));
    albedo = mix(albedo, raw, 0.5 * joint + 0.25 * smoothstep(0.5, 0.75, mottle) * (1.0 - shank));
    albedo = mix(albedo, vec3(0.1, 0.065, 0.058) * (0.7 + 0.5 * crack), shank * (0.75 + 0.25 * mottle) * (1.0 - 0.3 * joint));
    // Wet from the water up to where it last stood deeper.
    wet = smoothstep(uSea + 0.5, uSea + 0.08, vWorld.y + 0.2 * (blotch - 0.5));
    thin = 0.35;
  }
  if (uDead > 0.5) {
    // Dead some days: the colour gone out of it, the skin dried to parchment and drawn into wrinkles, brown where it has leaked,
    // salt in every hollow and on every upward face; the weed on it is nearly black.
    wet = 0.0;
    if (tendril > 0.5) {
      albedo = vInfo.x > 1.5 ? mix(vec3(0.13, 0.11, 0.06), vec3(0.22, 0.18, 0.1), hash12(vec2(seed, 2.0))) : mix(albedo * 0.8, vec3(0.2, 0.1, 0.085), 0.45 + 0.4 * hash12(vec2(seed, 4.0)));
    } else {
      float grey = dot(albedo, vec3(0.3, 0.5, 0.2));
      albedo = mix(albedo, grey * vec3(0.98, 0.9, 0.78), 0.8) * mix(0.56, 0.8, whole);
      float grime = fbm(vWorld.xz * 5.0 + vWorld.y * 7.0 + seed);
      albedo *= 0.5 + 0.85 * grime;
      // One skin has no seam: what dries on it is laid by where the skin is on the animal.
      vec2 duv = whole > 0.5 ? q : vUv;
      float scale_ = kind > 0.5 && kind < 1.5 ? smoothstep(0.25, 0.6, vnoise(duv * vec2(120.0, 90.0) + seed)) : 0.5;
      albedo *= 0.8 + 0.4 * scale_;
      float neckD = whole * smoothstep(0.05, 0.2, vLook.y);
      float wrinkle = kind < 0.5 || (whole > 0.5 && neckD < 0.5) ? fbm(duv * 26.0 + seed) - 0.5 : vnoise(vec2(dot(vRest.xy, vec2(0.89, 0.45)) * 70.0 + 3.0 * vnoise(duv * 9.0), duv.y * 16.0) + seed) - 0.5;
      float crease = vnoise(duv * vec2(21.0, 57.0) + seed) - 0.5;
      // On the trunk the skin hangs in folds from the spine; on the neck it has dried in rings; the legs are bone with a little skin on.
      float drape = kind < 0.5 || whole > 0.5 ? fbm(duv * vec2(7.0, 9.0) + seed + 5.0) - 0.5 : 0.0;
      float ringed = kind < 0.5 || whole > 0.5 ? 0.9 : kind < 1.5 ? 0.4 : 0.2;
      height += (0.007 * ringed * wrinkle + 0.004 * crease + 0.03 * drape * (1.0 - 0.6 * whole) + 0.004 * (swell - 0.5)) * mid;
      albedo *= 1.0 + (0.4 * ringed * wrinkle + 0.35 * drape) * mid;
      float hollow = 1.0 - vInfo.y;
      float rot = smoothstep(0.42, 0.68, fbm(q * vec2(3.1, 2.3) + 11.0) + 0.3 * hollow);
      albedo = mix(albedo, vec3(0.17, 0.08, 0.06), 0.8 * rot);
      // The shanks and the feet have gone dark and hard.
      if (kind > 2.5) albedo = mix(albedo, vec3(0.13, 0.1, 0.085), whole > 0.5 ? 0.6 * smoothstep(0.42, 0.56, vInfo.x) : 0.35 + 0.5 * smoothstep(0.4, 0.6, u));
      // Where it lies on the rock it is dark with what ran out of it and with the damp.
      albedo *= 0.45 + 0.55 * smoothstep(0.02, 0.2, vWorld.y - landAt(vWorld.xz).r);
      albedo = mix(albedo, vec3(0.3, 0.2, 0.15), 0.5 * hollow);
      float salt = smoothstep(0.45, 0.75, fbm(vWorld.xz * 9.0 + seed) + 0.3 * n.y - 0.15 + 0.2 * hollow);
      albedo = mix(albedo, vec3(0.8, 0.78, 0.74), 0.5 * salt);
    }
    rough = 0.92;
    thin *= 0.3;
  }
  albedo *= 1.0 - (0.62 - 0.44 * tendril - 0.3 * whole) * wet;
  rough = mix(rough, mix(wetRough, max(rough, 0.45), tendril), wet);
  // The slope is taken for every pixel, not behind a test that differs from one pixel to the next.
  vec3 turned = relief(vWorld, n, height);
  if (mid > 0.01 && tendril < 0.5) n = turned;
  // The mop is matted: it takes the light as one wet mass, not strand by strand.
  if (tendril > 0.5) n = normalize(mix(n, v, 0.25));

  // The shade an animal throws on the water under it is not on the animal: the light is asked for above the reach of that shade.
  occ *= 1.0 - 0.4 * inner;
  vec3 colour = rigShade(vWorld + vec3(0.0, 5.0, 0.0), n, v, albedo, rough, occ);
  // The bright water and the fog all round throw the low sun back up at them, and a little of it wraps round through the thin skin.
  float lit = sunAt(vWorld);
  float wrap = clamp((dot(n, uSunDir) + 0.75) / 1.75, 0.0, 1.0);
  // Round the low sun the fog itself is bright: what faces up and toward it is lit by more than the disc.
  float halo = pow(clamp(0.5 + 0.5 * dot(n, normalize(uSunDir + vec3(0.0, 0.8, 0.0))), 0.0, 1.0), 2.0) * 0.7;
  // The fog they stand in is itself the brightest thing about them: it lights them from every side, more from the side of the sun.
  vec3 flat_ = normalize(vec3(uSunDir.x, 0.0, uSunDir.z));
  // Far off across the bright shallows the light comes at them from the water and the vapour on every side: they are pale there, not cut-outs.
  float across = smoothstep(55.0, 140.0, far) * (1.0 - uVeiled.z);
  float fogLight = 0.5 * max(0.05, mix(0.54, 0.4, smoothstep(22.0, 110.0, far)) + 0.34 * dot(n, flat_) + 0.08 * n.y) * (1.0 + 3.0 * across);
  vec3 fogColour = skyIrradiance(normalize(flat_ + vec3(0.0, 0.4, 0.0))) * vec3(1.14, 1.0, 0.86) / 3.14159;
  colour += albedo * (uSunColour * ((0.2 + 0.44 * whole) * wrap * wrap + 3.0 * (1.0 - 0.3 * tendril) * halo * halo * halo) + fogColour * (4.9 * (1.0 - 0.45 * tendril) * fogLight * (1.0 + 1.2 * (1.0 - lit)))) * (occ * (0.7 + 0.3 * lit) * (1.0 - 0.6 * uDead));
  // Thin bare skin against a low sun: the light comes a little way through at the edge of every limb, warm, and the edge reads bright.
  float nv = clamp(dot(n, v), 0.0, 1.0);
  float against = clamp(dot(v, -uSunDir), 0.0, 1.0);
  float edge = pow(1.0 - nv, 2.0) + (0.3 + 1.1 * smoothstep(0.3, 0.7, vnoise(vWorld.xy * 3.1 + vWorld.z * 2.3))) * pow(1.0 - nv, 3.0) * (1.0 - tendril) * smoothstep(-0.1, 0.5, n.y + 0.6 * dot(n, flat_));
  // The rim is the sun's own colour come through skin and blood, and only on the side the sun is on: the relief of the hide breaks it.
  vec3 through = mix(vec3(1.0, 0.52, 0.36), vec3(1.0, 0.6, 0.58), tendril);
  // Silt scatters light across the curved shank, not only at its outermost pixels. Keep this on skin, not on the horn.
  edge = mix(edge, 0.58 * (1.0 - nv), dampShank);
  through = mix(through, vec3(1.0, 0.74, 0.63), dampShank);
  // Thicker patches of upper hide scatter the grazing light into the curve instead of outlining it.
  edge = mix(edge, (0.50 + 0.22 * mottle) * (1.0 - nv), hideGraze);
  through = mix(through, vec3(1.0, 0.70, 0.58), 0.65 * hideGraze);
  // A strand is thin all through, not only at its edge.
  edge = mix(edge, 0.24, tendril);
  colour += albedo * through * uSunColour * ((1.0 - 0.8 * uMirror) * thin * (2.3 + 0.8 * whole) * (0.3 + 0.7 * against * against) * edge * max(lit, 0.6) * (0.5 + 0.5 * occ) * mix(smoothstep(-0.2, 0.5, dot(n, uSunDir)), 0.3, tendril));
  // Silt in the clefts absorbs the broad reflected light; exposed horn keeps a little sheen.
  colour *= 1.0 - 0.32 * siltCoat;
  // Staged: the sun breaks through on the one far off in the vapour, so it is paler than the vapour it stands in, and it keeps its body:
  // the back that faces the sun is brightest and the belly and the side in its own shade the least.
  float veil = uVeiled.z * smoothstep(8.0, 5.0, length(vWorld.xz - uVeiled.xy));
  if (veil > 0.0) {
    float faceLight = clamp(0.45 + 0.4 * n.y + 0.3 * dot(n, flat_), 0.0, 1.0);
    vec3 glow = max(colour * 8.0, (0.66 * albedo + vec3(0.2, 0.16, 0.14) * (1.0 - tendril)) * fogColour * mix(8.5, 25.0, faceLight) * (0.75 + 0.25 * occ));
    // Keep the lit crest and airy neck, but take the veil off the interior of the flank and tassel.
    float ownVeil = 1.0 - step(0.5, abs(vLimb.y - uVeiled.w));
    float flank = (1.0 - smoothstep(0.23, 0.79, faceLight)) * (1.0 - 0.80 * smoothstep(0.17, 0.56, vInfo.x));
    float inside = 0.18 + 0.82 * smoothstep(0.10, 0.65, nv);
    float neck = 1.0 - 0.56 * whole * smoothstep(0.025, 0.16, u);
    float shade = ownVeil * mix(0.58 * flank * inside * neck, 0.21 + 0.14 * smoothstep(0.25, 0.9, u), tendril);
    colour = mix(colour, glow * (1.0 - shade), veil);
  }
  if (uMirror > 0.5) {
    if (vWorld.y < uSea) discard;
    gl_FragColor = vec4(colour * (1.0 - uSolo), 1.0);
    return;
  }
  gl_FragColor = vec4(rigOut(colour), 1.0);
}`;
