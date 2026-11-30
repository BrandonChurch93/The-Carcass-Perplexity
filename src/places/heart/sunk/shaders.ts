// The surfaces of the one that sank. Both read the relief baked in shape.ts: the crust reads its own slope and hollows from it,
// the carcass reads how high it stands over the crust, which is where the lava that climbed it stops and where it is in shade.
import { NOISE_GLSL, RIG_GLSL } from '../shared/glsl';
import { BODY, CORD, FOOT_A, FOOT_B } from './shape';

const COMMON = /* glsl */ `
// Ash, on the skin and on the hide.
const vec3 ASH = vec3(0.15, 0.145, 0.142);
// The back of a rope of the skin: brown-black, read about 70 60 55 where it lies open and level.
const vec3 ROPE = vec3(0.058, 0.05, 0.045);
// The ash on the skin is thin: a pale line on a crest, not a coat.
const vec3 ASH_SKIN = vec3(0.125, 0.118, 0.112);
uniform sampler2D tRelief;
uniform sampler2D tMask;
uniform sampler2D tLines;
uniform sampler2D tAlong;
uniform vec4 uField;
uniform vec2 uTurn;
uniform vec2 uOrigin;
uniform float uTearKelvin;
uniform float uTearGain;
// 0 at rest; up to 1 as the hull settles and the split opens and breathes out.
uniform float uTearOpen;
// blackbody(uTearKelvin), worked out once: the light of the split is of one colour.
uniform vec3 uTearColour;
// The middles of the three lengths of the split, in the local frame.
uniform vec3 uTear[3];
uniform vec3 uAsh;
// Staged by shot: 1 everywhere but in the shot of the one that sank, where the light on it is lifted.
uniform float uLift;
uniform sampler2D tSkin;
uniform sampler2D tSkinNh;
uniform sampler2D tRopy;
uniform sampler2D tRopyNh;

// The count of the cords along their phase and the width of the cord there: the sums of shape.ts.
float cordCount(float u) {
  float th = ${CORD.turn.toFixed(1)} * u;
  return ${CORD.base.toFixed(1)} * u + ${CORD.swing.toFixed(1)} * (0.375 * u - 0.5 * cos(th) / ${CORD.turn.toFixed(1)} - sin(2.0 * th) / ${(16 * CORD.turn).toFixed(1)});
}
vec2 fieldUv(vec2 l) { return (l - uField.xy) * uField.z; }
// The local frame to the world, for directions on the ground.
vec2 turned(vec2 l) { return vec2(l.x * uTurn.x - l.y * uTurn.y, l.x * uTurn.y + l.y * uTurn.x); }

// The light of the tear on a point near it, in the local frame: the glow map says the same to the rest of the place, but its
// texel is wider than the tear, and what is a metre from open lava is lit by it far harder than a mean over that texel says.
vec3 tearLight(vec3 p, vec3 n) {
  float e = 0.0;
  for (int i = 0; i < 3; i++) {
    vec3 d = uTear[i] - p;
    float d2 = dot(d, d) + 0.05;
    float inv = inversesqrt(d2);
    float facing = clamp((dot(n, d) * inv + 0.2) / 1.2, 0.0, 1.0);
    // Open lava sends most of its light up; its lips and the hot air over it send a little along the ground.
    float sent = 0.25 + 0.75 * clamp(-d.y * inv, 0.0, 1.0);
    e += 0.17 * facing * sent / d2;
  }
  return uTearColour * e * uTearGain * uCast;
}

// The light of the place on a surface of the carcass or of its folds. The same sums as rigShade, but the sky is hidden by what
// is baked here (the hollows, the body over the crust) and not by the round shades, which are for the crust beyond.
vec3 sunkShade(vec3 p, vec3 n, vec3 v, vec3 albedo, float rough, float occ) {
  vec4 land = landAt(p.xz);
  float open = mix(land.g, 1.0, clamp((p.y - land.r) / 80.0, 0.0, 1.0)) * occ;
  vec3 e = skyIrradiance(n) * open + (lakeIrradiance(p, n) + emitterIrradiance(p, n)) * occ;
  vec3 c = albedo * e * uLift / 3.14159;
  float nv = clamp(dot(n, v), 0.0, 1.0);
  float f = (0.04 + 0.96 * pow(1.0 - nv, 5.0)) * (1.0 - 0.8 * rough);
  vec3 r = reflect(-v, n);
  r.y = abs(r.y);
  vec3 env = mix(skyRadiance(r), skyIrradiance(n) / 3.14159, rough * rough);
  return c + f * env * open;
}
`;

export const FIELD_VERTEX = /* glsl */ `
varying vec3 vWorld;
varying vec3 vLocal;
// The broad patches of the skin, far wider than a cell of the sheet: its age, its tone, the patches of the folds, the wander of the rim.
varying vec4 vSlow;
// The light of the round lights, which are far off: worked out at each corner of the sheet, on the slope of the relief there, and
// not at each pixel. It was a third of what the sheet cost. The fibres are too fine for it and take the sky and the lake only.
varying vec3 vEmit;
// The slab that breaks off beside the split: 1 on it, 0 off it, so the face of the break lies where this is between the two;
// how far the point is from the line of the break; the slope the slab takes as it tilts in.
varying vec3 vBreak;
uniform vec2 uTurn;
uniform vec2 uOrigin;
uniform sampler2D tRelief;
uniform vec4 uField;
// The line of the break in the local frame (from x, z to x, z), and how far the slab has gone down, 0 to 1.
uniform vec4 uBranch;
uniform float uSlab;
#if !defined(AFAR) && !defined(RIM)
uniform vec2 uBedPress;
varying vec2 vBedGrade;
// Metres of sag and its two slopes. The raised rim of neither collar is in these compact support ellipses.
vec3 bedPressure(vec2 offset, vec2 radius, float fall) {
  vec2 p = offset / radius;
  float k = max(0.0, 1.0 - dot(p, p));
  return fall * vec3(k * k, -4.0 * k * p / radius);
}
#endif
${NOISE_GLSL}
${RIG_GLSL}
void main() {
  vLocal = position;
  vec2 l = position.xz;
  vec2 q = uOrigin + vec2(l.x * uTurn.x - l.y * uTurn.y, l.x * uTurn.y + l.y * uTurn.x);
  vSlow = vec4(0.65 * vnoise(q / 110.0 + 4.0) + 0.35 * vnoise(q / 37.0 + 9.0), vnoise(q / 3.1 + 13.0), vnoise(l * 0.4 + 2.0), vnoise(l * 0.31));
  vec2 ba = uBranch.zw - uBranch.xy;
  float bl = length(ba);
  vec2 pa = l - uBranch.xy;
  float tb = dot(pa, ba) / (bl * bl);
  // A ragged line, and the slab is the side of it toward the bench: it goes down along the break and hangs by its near edge.
  float sd = (ba.x * pa.y - ba.y * pa.x) / bl + 0.14 * (vnoise(l * 2.3 + 17.0) - 0.5) + 0.05 * (vnoise(l * 7.0 + 3.0) - 0.5);
  float span = smoothstep(0.0, 0.1, tb) * smoothstep(1.0, 0.88, tb);
  float side = step(0.0, sd) * step(0.02, tb) * step(tb, 0.98);
  float hang = smoothstep(1.15, 0.0, sd);
  // Before it breaks off the slab already stands a thumb's width low along the line: a fine seam.
  float fall = (0.035 + 0.095 * uSlab) * span;
  // Past the ends of the line there is no seam: the distance to it is put out of reach there.
  vBreak = vec3(side, mix(9.0, sd, step(0.02, tb) * step(tb, 0.98)), side * fall * step(sd, 1.15) / 1.15);
  // The corners of the sheet beside the line are drawn onto it, so the seam runs as the line does and not in the steps of the sheet.
  float drawn = (1.0 - step(0.045, abs(sd))) * step(0.02, tb) * step(tb, 0.98);
  vec2 onLine = l - vec2(-ba.y, ba.x) / bl * (sd - sign(sd) * 0.004) * drawn;
  #ifdef RIM
  float carried = 0.0;
  #else
  vec2 g = (textureLod(tRelief, (l - uField.xy) * uField.z, 0.0).rg - 0.5) * 2.0 * uField.w;
  // A corner drawn onto the line takes the height of the ground where it now is, by the slope where it was. Left at its own
  // height, each corner on the flank of a rope stood a finger over or under its neighbour and the seam ran as a zigzag.
  float carried = dot(g, onLine - l);
  #endif
  float height = position.y + carried - fall * side * hang;
  #if !defined(AFAR) && !defined(RIM)
  vec3 press = vec3(0.0);
  if (uBedPress.x + uBedPress.y < 0.0) {
    press = bedPressure(l - vec2(-2.56, 3.62), vec2(1.25, 0.76), uBedPress.x)
          + bedPressure(l - vec2(1.42, 2.15), vec2(1.20, 0.69), uBedPress.y);
  }
  height += press.x;
  g += press.yz;
  vBedGrade = press.yz;
  #endif
  vec4 w = modelMatrix * vec4(onLine.x, height, onLine.y, 1.0);
  vWorld = w.xyz;
  #ifdef RIM
  vec3 n = vec3(0.0, 1.0, 0.0);
  #else
  vec3 n = normalize(vec3(-(g.x * uTurn.x - g.y * uTurn.y), 1.0, -(g.x * uTurn.y + g.y * uTurn.x)));
  #endif
  vEmit = emitterIrradiance(vec3(w.x, max(w.y, 0.02), w.z), n);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const FIELD_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vWorld;
varying vec3 vLocal;
varying vec4 vSlow;
varying vec3 vEmit;
varying vec3 vBreak;
uniform vec4 uBranch;
uniform float uSlab;
// 1 as the break opens, falling to 0 as its face cools to black.
uniform float uFlare;
#ifndef AFAR
uniform float uBreakReach;
#endif
// How hot the seam stands before the slab goes: it warms through the near shot, and jumps each time the crust gives.
uniform float uSeam;
#if !defined(AFAR) && !defined(RIM)
varying vec2 vBedGrade;
#endif
${NOISE_GLSL}
${RIG_GLSL}
${COMMON}

// What the lake's crust mirrors, as the lake folder draws it: the rim of the folds is that crust and has to shine as it does.
vec3 crustMirror(vec3 r, float rough) {
  float wall = 0.16 + 0.2 * max(-r.z, 0.0);
  float soft = 0.05 + 0.5 * rough;
  float sky = smoothstep(wall - soft, wall + soft, r.y);
  float w = max(dot(normalize(vec3(r.x, max(r.y, 0.0), r.z)), uWarmDir), 0.0);
  vec3 low = uSkyHorizon * 0.3 + uWarmColour * w * w * w * 0.6;
  return mix(low, skyRadiance(vec3(r.x, max(r.y, wall), r.z)), sky);
}

void main() {
  vec2 l = vLocal.xz;
  float halfSpan = 0.5 / uField.z;
  float r = length(l - (uField.xy + halfSpan));
  vec3 v = normalize(cameraPosition - vWorld);
  vec2 q = uOrigin + turned(l);
  // The lake's own skin, by the lake's own sums (lake/index.ts): black and glassy where young, grey and rough where old, in the
  // same broad patches. At the rim the sheet is nothing but that, so no edge shows where the lake's plates take over.
  float age = clamp(0.5 + 1.6 * (vSlow.x - 0.5), 0.0, 1.0);
  float tone = 0.9 + 0.2 * vSlow.y;
  float broad = vSlow.z;
  // From afar the lake is one dark dry field (lake/skin.ts): the sheet does the same sums, or it stands on the lake as a pale disc.
  float wideView = smoothstep(30.0, 130.0, length(cameraPosition - vWorld));
  age = mix(age, 0.32, 0.4 * wideView);
  vec3 dry = mix(vec3(1.0), vec3(0.86, 0.8, 0.77), wideView);

  #ifdef RIM
  // The relief has died away well inside the rim: the last metres only hand the surface over to the lake's own crust, and read
  // nothing of the relief or of the folds, so they cost what the lake's crust costs. Keep this the full sums below with the
  // folds at nought.
  float alpha = smoothstep(halfSpan - 2.3, halfSpan - 4.4, r + 1.2 * (vSlow.w - 0.5) + 0.4 * (vnoise(l * 1.7) - 0.5));
  vec3 albedo = mix(vec3(0.037, 0.0355, 0.0365), vec3(0.07, 0.067, 0.068), age) * tone * dry;
  vec3 n = vec3(0.0, 1.0, 0.0);
  vec3 ns = n;
  float occ = 1.0;
  float rough = clamp(0.22 + 0.45 * age, 0.15, 0.92);
  #else
  float alpha = 1.0;
  vec4 rl = texture2D(tRelief, fieldUv(l));
  vec4 mk = texture2D(tMask, fieldUv(l));
  vec4 ln = texture2D(tLines, fieldUv(l));
  vec2 grad = (rl.rg - 0.5) * 2.0 * uField.w;
  #ifndef AFAR
  grad += vBedGrade;
  #endif
  // The slab that broke off leans down toward the break.
  vec2 across = vec2(-(uBranch.w - uBranch.y), uBranch.z - uBranch.x);
  grad += normalize(across) * vBreak.z;
  float far = length(cameraPosition - vWorld);
  float close = smoothstep(70.0, 18.0, far);
  float folded = rl.a;

  // The skin between the cords: the lake's own ropy skin at the lake's own size, so the pad is the same stuff as the plates.
  float grainSize = max(length(dFdx(q)), length(dFdy(q)));
  // Across the view a pixel is far narrower than it is deep at this low angle: the grit is seen by its width.
  float gritSize = min(length(dFdx(q)), length(dFdy(q)));
  float near = 1.0 - smoothstep(0.03, 0.14, grainSize);
  float mid = 1.0 - smoothstep(0.4, 2.5, grainSize);
  // On a rope the textures are laid by the rope's own length and girth, and turn round it with its fibres: laid flat they
  // would be drawn out down its flanks.
  float sheet = mk.a;
  float onRope = step(0.03, ln.a);
  vec2 ropeAt = vec2(texture2D(tAlong, fieldUv(l)).r, ln.r) + sheet * 37.0;
  // A steep face of the skin that is no rope is laid by its own height and its run along the ground, so the ropy skin
  // hangs round it in folds and is not drawn out down it.
  float steep = smoothstep(1.0, 1.6, length(grad)) * (1.0 - onRope) * folded;
  vec2 lean = abs(grad);
  float faces = step(lean.x, lean.y);
  vec2 wallAt = vec2(mix(l.y, l.x, faces), vWorld.y * 1.4) + 11.0;
  // Along a rope the ropy skin is drawn out to nearly twice its length: its fibres run half a metre and more along the rope, as the
  // picture's do, and do not curl like knit.
  vec2 uvA = mix(mix(q / 6.1, ropeAt * vec2(0.55, 1.0) / 1.7, onRope), wallAt / 2.2, steep);
  vec4 nhA = texture2D(tRopyNh, uvA);
  vec2 qd = mix(mix(q, ropeAt, onRope), wallAt, steep);
  vec2 uvD = vec2(qd.x * 0.8 - qd.y * 0.6, qd.x * 0.6 + qd.y * 0.8) / 1.37 + 0.13;
  vec4 grainNh = vec4(0.5);
  // The derivatives are taken out here, not in the branch, and the sheet is read a little finer than they ask.
  vec2 uvDx = dFdx(uvD) * 0.6156;
  vec2 uvDy = dFdy(uvD) * 0.6156;
  if (near > 0.0) grainNh = textureGrad(tSkinNh, uvD, uvDx, uvDy);
  vec2 lr = mix(l, ropeAt, onRope);
  float small = vnoise(lr * 2.0 + 7.0);
  // Each sheet of the folded skin is of its own age.
  age = clamp(age + folded * (0.9 * (sheet - 0.5) + 0.25 * (broad - 0.5)), 0.0, 1.0);
  // Where the skin is not folded it is the plain crust of the lake as the lake draws it now: grey, and grained all over.
  // From far off it is a shade under the lake's plates as the lake paints them now: the sheet lay on them as a pale disc.
  vec3 plain = mix(vec3(0.052, 0.053, 0.056), vec3(0.128, 0.129, 0.133), age) * (1.0 - 0.2 * smoothstep(28.0, 75.0, length(cameraPosition - vWorld))) * clamp(1.0 + 1.5 * (nhA.b - 0.5) + 0.5 * (small - 0.5) + 0.8 * (grainNh.b - 0.5), 0.4, 1.8);
  // Seen close the folded skin between the ropes is the lake's young black skin; from afar that was a dark apron round the heap,
  // which the picture has not: there it stays the plain crust.
  vec3 albedo = mix(plain * dry, mix(vec3(0.037, 0.0355, 0.0365), vec3(0.07, 0.067, 0.068), age), folded * (1.0 - 0.8 * wideView)) * tone;
  // The ropy skin has a grain the lake's plain plates have not.
  // On the flank of a rope the textures, which are laid flat, would be drawn out down it: there the fibres carry the surface.
  float wall = smoothstep(0.7, 1.8, length(grad)) * (1.0 - onRope) * (1.0 - steep);
  grainNh = mix(vec4(0.5), grainNh, 1.0 - 0.6 * wall);
  // On the sheer flank of a rope the fibres crowd into a few cells of the baked field and break into steps: they fade there.
  float sheer = smoothstep(1.4, 2.6, length(grad)) * onRope;
  float flat2 = folded * mid * (1.0 - 0.5 * wall) * (1.0 - 0.6 * sheer);
  vec2 fromBody = l - vec2(${BODY.centre.x.toFixed(2)}, ${BODY.centre.z.toFixed(2)});
  // Toward the bench the old skin goes on to where the folds end; round the back it gives way to the lake's plates sooner.
  // From far off the folds before the bench are the lake's own grey: an apron of old skin as wide as that would stand pale on the lake.
  float benchward = smoothstep(-0.2, 0.5, fromBody.y / max(length(fromBody), 1e-3)) * (1.0 - wideView);
  // The old skin does not end on a circle round the body: it runs out in three unequal tongues and breaks up at its edge, and from far
  // off it goes over to the lake's own tone, so that no round pale patch lies on the crust in the wide view.
  float round_ = atan(fromBody.y, fromBody.x);
  float tongues = 1.0 + 0.3 * sin(3.0 * round_ + 1.3) + 0.2 * sin(5.0 * round_ + 0.4) + 0.12 * sin(11.0 * round_ + 2.1);
  float ashed = smoothstep(mix(8.0, 10.5, benchward), mix(3.5, 5.5, benchward), length(fromBody) * tongues + 3.2 * (broad - 0.5) + 1.2 * (vnoise(l * 0.9 + 17.0) - 0.5));
  ashed *= 1.0 - 0.75 * smoothstep(28.0, 75.0, far);
  // A rope is old skin, greyer than the plates of the lake. They die out before the rim, so nothing of this reaches it.
  // The skin that stands up against the hull without being a rope is of the same old brown stuff.
  float roped = max(clamp(ln.a, 0.0, 1.0), smoothstep(0.15, 0.45, vWorld.y)) * ashed * folded;
  // The skin that was pushed up is older and greyer than the lake's plates the nearer it lies to the body; at the rim it is theirs.
  albedo *= mix(vec3(1.0), vec3(0.92, 0.86, 0.82), folded);
  albedo = mix(albedo, ROPE * (0.8 + 0.4 * small), 0.9 * roped);
  // The tone of the ropy skin goes with its height closely enough to be had from it: a tap less on half the frame.
  float lum = max(3.2 * nhA.b - 0.42, 0.1);
  // The skin is broken up at 5 to 20 cm as well, by the ground's own measure and not the rope's, so no rope is one long streak.
  // Between the ropes, where the lake's skin is laid 6 m wide, that break-up is most of the tone when the lens is near.
  float lumpSeen = folded * (1.0 - smoothstep(0.03, 0.09, gritSize));
  float lumps = vnoise(l * 11.0 + 5.0);
  lum = mix(lum, 0.45 + 1.1 * (lumps - 0.5), 0.7 * lumpSeen * (1.0 - onRope));
  // A steep face that is no rope carries grit and not the lines of the ropy skin, which would run round it as contours.
  // Its grit is the same in every direction on the face, so it does not follow the height either.
  float wallGrit = 0.6 * vnoise(wallAt * 5.0 + 3.0) + 0.4 * vnoise(wallAt * 13.0);
  grainNh = mix(grainNh, vec4(0.5, 0.5, wallGrit, 0.5), steep);
  lum = mix(lum, 0.5 + 0.7 * (wallGrit - 0.5) + 0.2 * (small - 0.5), steep);
  // A face that leans away from the lens is seen nearly edge on: the tones laid on it would be drawn out into long streaks
  // across the view, so there they go to their mean and the relief alone speaks.
  float graze = smoothstep(0.17, 0.07, gritSize / max(grainSize, 1e-5)) * folded;
  lum = mix(lum, 0.42, 0.85 * graze);
  // On a rope the tone of the laid skin is held back: its short curls over a rope a third of a metre thick read as wool. The rope's own
  // cords, drawn below, carry it.
  albedo *= mix(1.0, mix(0.35 + 0.65 * lum, mix(0.2 + 0.9 * lum * lum, 0.32 + 0.72 * lum, onRope * (1.0 - steep)), max(onRope, steep)) * (0.85 + 0.3 * grainNh.b), flat2);

  // Grit of 1 to 3 cm on all of the folded skin, and a pale fleck here and there: seen where the lens is sharp, gone where a
  // pixel is wider than a grain.
  float fineSeen = folded * (1.0 - smoothstep(0.007, 0.022, gritSize));
  float fine = 1.6 * vnoise(lr * 55.0 + 3.0);
  albedo *= 1.0 + 0.9 * fineSeen * (fine - 0.8);
  albedo = mix(albedo, ASH_SKIN * 1.2, 0.45 * fineSeen * smoothstep(1.2, 1.42, fine) * smoothstep(0.35, 0.6, small));
  albedo *= 1.0 + 0.8 * lumpSeen * (lumps - 0.5);

  // The cords: each bundle is counted along its own phase; a cord is a rounded strip, the crease between two a line of shade.
  float count = cordCount(ln.r + sheet * 94.0);
  float seen = smoothstep(0.7, 0.25, fwidth(count));
  // A fibre does not run the whole length of a rope: it shows for a way and is lost again.
  float amp = clamp(ln.a, 0.0, 1.0) * seen * (0.5 + 0.5 * smoothstep(0.3, 0.65, vnoise(lr * 2.7 + 31.0))) * (1.0 - 0.6 * lumpSeen * smoothstep(0.55, 0.35, lumps)) * (1.0 - 0.7 * graze);
  float x = 2.0 * fract(count) - 1.0;
  float k = 1.0 - x * x;
  float cordTone = fract(sin(floor(count) * 12.9898) * 43758.5453);
  float stands = 0.55 + 0.9 * cordTone;
  vec2 cordSlope = ln.gb * (-0.8 * x * pow(max(k, 0.04), -0.3) * amp * stands);
  float x2 = x * x;
  float crease = x2 * x2 * abs(x) * amp;
  float crown = k * k * amp;
  // Between two cords the skin is black, and no two cords are of one tone: seen sharp, a rope is a bundle and not a roll.
  albedo *= (1.0 - 0.8 * crease) * (1.0 + amp * 0.7 * (cordTone - 0.5));

  // What stands up and lies level has gone grey and carries the ash that fell since; what is down in a crease is black.
  float lying = smoothstep(0.15, 0.6, inversesqrt(1.0 + dot(grad, grad)));
  float stood = smoothstep(0.4, 0.55, mk.b);
  // Before the bench, where the lens is nearest and least sharp, what lies low between two folds is black and wide enough to stay black
  // through the blur, and the old skin is darker than the lake's plates: without that the folds were one pale heap.
  float outer = smoothstep(5.0, 7.5, length(fromBody)) * (1.0 - wideView);
  albedo *= mix(1.0, mix(0.38 + 0.62 * smoothstep(0.27, 0.5, mk.b), 0.62 * (0.16 + 0.84 * smoothstep(0.34, 0.6, mk.b)), outer), folded);
  // On a rope it lies on the backs of the fibres and not between them.
  float backs = mix(1.0, 1.25 * smoothstep(0.45, 0.7, nhA.b), onRope);
  float ash = folded * ashed * (1.0 - crease) * clamp(lying * stood * backs * (0.6 + 0.4 * smoothstep(0.25, 0.7, small + 0.5 * (broad - 0.5))) + crown * 0.7 * smoothstep(0.35, 0.5, mk.b) * (0.4 + 0.6 * small), 0.0, 1.0);
  ash *= 0.6;
  albedo = mix(albedo, ASH_SKIN * (0.75 + 0.5 * grainNh.b), ash);
  // The old skin under the ash is darker than the lake's plates: by the picture the folds are black with pale backs.
  albedo *= mix(1.0, 0.8, folded * ashed * (1.0 - ash));

  vec2 nd = nhA.rg - 0.5;
  // Laid on a rope, the slopes of the texture lie along it and round it; round it they are steeper on the ground than on the rope.
  vec2 onIt = turned(vec2(-ln.b, ln.g) * nd.x + ln.gb * nd.y) * (1.0 + min(dot(grad, grad), 3.0)) * 1.3;
  vec2 onWall = turned(mix(vec2(0.0, 1.0), vec2(1.0, 0.0), faces) * nd.x + grad / max(length(grad), 1e-3) * nd.y * 2.0) * 1.5;
  vec2 detail = mix(mix(nd * (1.0 - 0.6 * lumpSeen), onIt, onRope), onWall * 0.1, steep) * 0.7 * mid * (1.0 - 0.6 * amp) * (1.0 - 0.85 * wall);
  detail += vec2(0.8 * (grainNh.r - 0.5) + 0.6 * (grainNh.g - 0.5), -0.6 * (grainNh.r - 0.5) + 0.8 * (grainNh.g - 0.5)) * 0.35 * near;
  vec2 gl = grad + cordSlope;
  vec2 sw = turned(gl) - detail * mix(0.7, 1.0, folded);
  vec3 n = normalize(vec3(-sw.x, 1.0, -sw.y));
  // The shine comes off a surface gentler than the cords, each of which carries a strip of the sky along its crown.
  vec2 ss = sw * mix(1.0, 0.45, folded);
  vec3 ns = normalize(vec3(-ss.x, 1.0 + 0.6 * folded, -ss.y));

  float occ = mix(1.0, mix(0.5 + 0.5 * rl.b, 0.1 + 0.9 * rl.b * rl.b, close) * (0.8 + 0.2 * nhA.b) * (1.0 - 0.45 * crease), folded);
  // Where a foot stands in the skin the skin is dark against it: a rim of shade a hand wide, so the foot is in the ground.
  float atFoot = min(length(l - vec2(${FOOT_A[0].toFixed(2)}, ${FOOT_A[1].toFixed(2)})) - 0.3, length(l - vec2(${FOOT_B[0].toFixed(2)}, ${FOOT_B[1].toFixed(2)})) - 0.2);
  occ *= 1.0 - 0.6 * smoothstep(0.3, 0.02, atFoot);
  // Dead matte, as the lake's crust is wherever it is not fresh glass.
  float rough = 0.93;
  #endif

  vec4 land = landAt(vWorld.xz);
  float open = land.g * occ;
  // The lake's glow from afar reaches only the faces that are turned toward it, as on the lake's own crust.
  float wallFace = 1.0 - smoothstep(0.35, 0.9, n.y);
  vec3 light = skyIrradiance(n) * open + lakeIrradianceFar(vec3(vWorld.x, 1.5, vWorld.z), n) * mix(1.0, occ, 0.5) * (0.12 + 0.6 * wallFace) + vEmit * mix(1.0, occ, 0.7);
  #ifndef RIM
  light *= mix(1.0, uLift, folded * (0.3 + 0.7 * ashed));
  light += tearLight(vLocal, normalize(vec3(-gl.x, 1.0, -gl.y))) * (0.4 + 0.6 * occ);
  #endif
  vec3 c = albedo * light / 3.14159;
  // The shine is the lake's satin one.
  float nv = clamp(dot(ns, v), 0.0, 1.0);
  // By the crust's own sums (lake/skin.ts): a rough face does not turn into a mirror at a grazing angle, or the folds
  // would stand pale on the crust from the wide view.
  float satin = 1.0 - smoothstep(0.4, 0.9, rough);
  float fresnel = mix(0.01, 0.06, satin) + 0.1 * satin * pow(1.0 - nv, 3.0);
  vec3 rf = reflect(-v, ns);
  rf.y = abs(rf.y);
  c += fresnel * crustMirror(rf, rough) * open;

  #ifndef RIM
  // The split: open lava at the bottom, a skin that still glows on its walls.
  float heat = mk.r * (1.0 + 2.2 * uTearOpen);
  // The heat comes spread a hand wide. The bright of it is broken by a grain of 4 to 12 cm into cracks and beads that join and
  // part, so no line is drawn along the facets of the sheet; the rest of the patch is skin that glows dull from under.
  // Sums only, and only where there is heat: nothing in the branch reads a texture or a slope of the picture.
  float bead = 0.5;
  float vein = 0.5;
  if (mk.r > 0.004) {
    bead = vnoise(l * 23.0 + 5.0);
    vein = 1.0 - abs(2.0 * vnoise(l * 17.0 + 11.0) - 1.0);
  }
  float hot = smoothstep(0.34, 0.74, heat * (0.3 + 0.2 * bead + 0.9 * vein * vein * vein) * (0.8 + 0.4 * small));
  // The fire of the split wavers, each length of it in its own time. Every rate is a whole count of turns in 8 s.
  float breath = 22.0 * sin(uTime * 1.5708 + 6.0 * small) + 20.0 * sin(uTime * 3.927 + 4.0 * l.x) + 14.0 * sin(uTime * 8.6394 + 7.0 * l.y + 2.0);
  float kelvin = mix(965.0 + 90.0 * bead + 0.5 * breath, uTearKelvin - 50.0 + 60.0 * small + breath + 50.0 * uTearOpen, hot);
  float lit = smoothstep(0.1, 0.5, heat * (0.85 + 0.3 * bead));
  c *= 1.0 - 0.9 * lit;
  c += blackbody(kelvin) * lit;
  // The face of the break. Before the slab goes it is a fine seam, hot in lengths at its foot; when the slab goes the whole
  // face shows the hot inside of the crust, which cools to black and leaves the seam at its foot as it was.
  float fallen = 0.035 + 0.095 * uSlab;
  float onFace = smoothstep(0.1, 0.32, vBreak.x) * (1.0 - smoothstep(0.8, 0.98, vBreak.x)) * step(abs(vBreak.y), 0.09);
  // From the wide view the seam would be under a pixel and a row of red chips: it is lit for the near lens only.
  float seamLit = smoothstep(0.26, 0.4, 0.5 + 0.3 * sin(l.x * 2.1 + 1.0) + 0.2 * sin(l.x * 3.7 + 4.0) + 0.12 * uSeam) * smoothstep(0.22, 0.42, 0.5 + 0.3 * sin(l.x * 9.3 + 2.0) + 0.2 * sin(l.x * 15.1 + l.y * 4.0) + 0.1 * uSeam) * smoothstep(40.0, 25.0, far);
  float standing = onFace * smoothstep(fallen - 0.036, fallen - 0.024, vBreak.x * fallen) * seamLit;
  float faceFlare = uFlare;
  #ifndef AFAR
  // Heat runs along the newly uncovered face, not the resting seam, the buried seats or the open lava behind it.
  if (uBreakReach < 1.0 && onFace > 0.0) {
    vec2 alongBreak = vec2(across.y, -across.x);
    float phase = dot(l - uBranch.xy, alongBreak) / dot(alongBreak, alongBreak);
    float fromOpening = abs(phase - 0.31) + 0.05 * (small - 0.5);
    faceFlare *= 1.0 - smoothstep(uBreakReach - 0.12, uBreakReach, fromOpening);
  }
  #endif
  float flaring = onFace * smoothstep(0.0, 0.25, faceFlare);
  // The seam is not of one heat: a grain of 2 to 5 cm along it sets lengths of it dull and lengths bright, as a crack over lava is.
  float fleck = 0.5;
  if (onFace > 0.0) fleck = vnoise(l * 29.0 + 3.0);
  float seamKelvin = 900.0 + 190.0 * uSeam + 300.0 * (0.5 + 0.3 * sin(l.x * 6.7 + 5.0) + 0.2 * sin(l.x * 11.9 + 1.0)) + 60.0 * (small - 0.5) + 0.6 * breath + 320.0 * (fleck - 0.5);
  float faceKelvin = mix(760.0, 1310.0, faceFlare) + 70.0 * (small - 0.5) + 60.0 * (grainNh.b - 0.5) + 0.5 * breath * faceFlare;
  // What glows, lights: the skin within a hand or two of the seam is warmed by it.
  c += albedo * blackbody(seamKelvin) * (0.2 * seamLit * (1.0 + 1.2 * uFlare)) * exp(-abs(vBreak.y) / 0.22) * (1.0 - onFace) * step(0.02, vBreak.z + vBreak.x + step(vBreak.y, 0.0));
  c = mix(c * (1.0 - 0.7 * onFace), blackbody(mix(faceKelvin, max(faceKelvin, seamKelvin), standing)), max(flaring, standing));
  #endif

  #ifdef AFAR
  // From afar only the folded heap is the sheet's: the thin skin round it is left to the lake's own crust, slabs, cracks and all,
  // so no patch with an outline lies on the lake. In the carcass's own shot this material is not used.
  alpha = max(smoothstep(0.04, 0.4, folded), 1.0 - smoothstep(0.3, 1.2, abs(vBreak.y)));
  #endif
  gl_FragColor = vec4(rigOut(c), alpha);
  // Last, so the pixels beside a dropped one still have their derivatives.
  #ifdef RIM
  if (alpha < 0.004) discard;
  #endif
}`;

export const CARCASS_VERTEX = /* glsl */ `
attribute vec4 aMap;
attribute vec4 aSurf;
varying vec3 vWorld;
varying vec3 vLocal;
varying vec3 vNormal;
varying vec3 vLocalNormal;
varying vec4 vMap;
varying vec4 vSurf;
uniform float uTime;
#ifndef HULL
uniform vec3 uGiveFront;
uniform vec3 uGiveRear;
#endif
void main() {
  vLocal = position;
  vMap = aMap;
  vSurf = aSurf;
  // What hangs by one end stirs in the air that rises off the crust: most at its free end, never the same twice in eight seconds.
  float hangs = step(1.5, aMap.w) * aMap.y / 1.6;
  float stir = hangs * hangs * (0.05 * sin(uTime * 2.3562 + position.x * 1.7) + 0.025 * sin(uTime * 5.4978 + position.z * 2.3));
  vec3 p = position + vec3(0.35, 0.0, 1.0) * stir;
  vec3 n = normal;
#ifndef HULL
  // The buried sections are pinned. A hanging scrap follows its point of attachment, not the displacement at its tip.
  float rag = step(1.5, aMap.w);
  float a = clamp((mix(position.y, aSurf.w, rag) - 0.78) / 4.6, 0.0, 1.0);
  float b = clamp((position.z + 1.95) / 0.8, 0.0, 1.0);
  float lift = a * a * (3.0 - 2.0 * a);
  vec3 d = mix(uGiveRear, uGiveFront, b * b * (3.0 - 2.0 * b));
  p += d * lift;
  // Normal from the cofactors of the displacement gradient, without a geometry update.
  vec3 ty = vec3(0.0, 1.0, 0.0) + d * (6.0 * a * (1.0 - a) / 4.6) * (1.0 - rag);
  vec3 tz = vec3(0.0, 0.0, 1.0) + (uGiveFront - uGiveRear) * (6.0 * b * (1.0 - b) / 0.8) * lift;
  n = n.x * cross(ty, tz) + n.y * vec3(0.0, tz.z, -tz.y) + n.z * vec3(0.0, -ty.z, ty.y);
#endif
  vec4 w = modelMatrix * vec4(p, 1.0);
  vWorld = w.xyz;
  vLocalNormal = n;
  vNormal = normalize(mat3(modelMatrix) * n);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

/** How light the char of the hull is: the sheet's charcoal is about 0.03 and comes out near 0.07, as charred wood is. */
const HULL_CHAR = 1.85;
/** How pale a plate left on a limb is, of what it was: the critics had the plates as pale scale patches. */
const LEG_PLATE = 0.86;
/** How much of the pale dried plate is left on a plate of the hull, 0 to 1. */
const HULL_SLAT = 0.1;
export const CARCASS_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vWorld;
varying vec3 vLocal;
varying vec3 vNormal;
varying vec3 vLocalNormal;
varying vec4 vMap;
varying vec4 vSurf;
uniform sampler2D tHide;
uniform sampler2D tHideNh;
uniform sampler2D tFlake;
uniform sampler2D tFlakeNh;
${NOISE_GLSL}
${RIG_GLSL}
${COMMON}
void main() {
  vec3 n = normalize(vNormal);
  vec3 nl = normalize(vLocalNormal);
  vec3 v = normalize(cameraPosition - vWorld);
  float far = length(cameraPosition - vWorld);
  float close = smoothstep(90.0, 20.0, far);
  float isBody = step(0.5, vMap.w) * step(vMap.w, 1.5);
  float isLeg = step(vMap.w, 0.5);

  // On the body the streaks of the hide run with the cords it dried in, and wind round the hull as they do; on a limb along the limb.
  float lump = vnoise3(vLocal * 1.1 + 4.0);
  float lump2 = vnoise3(vLocal * 2.7 + 11.0);
#ifdef HULL
  // The charred sheet lies on the hull in blocks a hand to a forearm long, wound round it as the cords are.
  vec2 uvH = vec2(vMap.x * 6.4 + 0.57 * vMap.y + 0.25 * lump, vMap.y * 0.64 + 0.2 * lump2);
#else
  vec2 uvH = mix(vec2(vMap.x * vMap.z, vMap.y / 0.6), vec2(vMap.x * 6.0 + 0.86 * vMap.y + 0.25 * lump, vMap.y * 0.55 + 0.2 * lump2), isBody);
#endif
  vec2 uvP = mix(vec2(vMap.x * vMap.z + 0.37, vMap.y / 0.52 + 0.11), vec2(vMap.y * 1.4 + 0.37, vMap.x * 11.0 + 0.11), isBody);
  vec3 hide = texture2D(tHide, uvH).rgb;
  vec4 hideNh = texture2D(tHideNh, uvH);
  vec3 flake = texture2D(tFlake, uvP).rgb;
  vec4 flakeNh = texture2D(tFlakeNh, uvP);
  float grey = dot(hide, vec3(0.33));
  float tone = dot(flake, vec3(0.33));
  // A charred bark of hide: near black on the trunks, grey-brown on the hull, where the creases between its cords hold the soot.
  vec3 bark = vec3(0.118, 0.08, 0.054) * (0.3 + 9.0 * grey) * (0.45 + 1.25 * hideNh.b * hideNh.b) * 0.7;
  // The hull is one dark mass, as dark as the crust round it: its ropes carry the form and the hide only mottles them.
#ifdef HULL
  // Burnt through: charcoal on the blocks, a scorched brown where it burnt less, soot in the splits between them. The sheet has its own tones.
  bark = mix(hide, vec3(dot(hide, vec3(0.3, 0.5, 0.2))) * vec3(1.06, 1.0, 0.94), 0.55) * ${HULL_CHAR.toFixed(2)} * (0.75 + 0.5 * flakeNh.b) * (0.8 + 0.4 * lump2);
#else
  bark = mix(bark, vec3(0.066, 0.046, 0.033) * (0.55 + 0.9 * hideNh.b) * (0.45 + 1.1 * flakeNh.b) * (0.8 + 0.4 * lump2), isBody);
#endif
  // The plates that lift off it are the same hide, dried pale.
  float plateTone = 0.68 + 0.5 * smoothstep(0.72, 1.0, vSurf.y);
  // A limb has kept scraps of ash-pale hide, broken and lifted over the black beneath it. The hull is burnt through.
  vec3 scab = mix(vec3(0.30, 0.252, 0.204) * ${LEG_PLATE.toFixed(2)}, vec3(0.225, 0.168, 0.11) * 0.9, isBody) * (0.55 + 5.0 * tone) * (0.7 + 0.5 * flakeNh.b) * plateTone;

  // From across the lake the plates are not pale slats on a dark hull: the fume between takes their ash tone down to the hull's, and
  // the carcass is one dark grey-brown thing, as the wide picture has it.
  scab *= mix(0.4, 1.0, smoothstep(60.0, 28.0, far));
  float plated = smoothstep(0.35, 0.6, vSurf.y - isLeg * 0.18 * (1.0 - smoothstep(0.16, 0.52, flakeNh.b)));
  float furrow = isBody * vSurf.w;
  // A limb is burnt as the hull is: half the brown is out of its bark and of the plates on it, so it reads as char and not as wood.
  bark = mix(bark, vec3(dot(bark, vec3(0.3, 0.5, 0.2))) * vec3(1.05, 1.0, 0.94), 0.62 * isLeg) * mix(1.0, 0.73, isLeg);
  scab = mix(scab, vec3(dot(scab, vec3(0.3, 0.5, 0.2))) * vec3(1.05, 1.0, 0.94), 0.5 * isLeg);
#ifdef HULL
  // A plate that lifts off the hull is the same char, a little greyer on its back: never a pale slat on it.
  scab = mix(bark * 1.5, scab, ${HULL_SLAT.toFixed(2)});
#endif
  vec3 albedo = mix(bark, scab, plated);
  vec2 bump = mix((hideNh.rg - 0.5) * mix(2.6, 1.4, isBody) + (flakeNh.rg - 0.5) * 2.2 * isBody, (flakeNh.rg - 0.5) * 2.6, plated) * (0.35 + 0.65 * close);
  float cavity = mix(0.6 + 0.4 * hideNh.b, 0.6 + 0.4 * flakeNh.b, plated);
#ifdef HULL
  // The splits between the blocks are deep: they take the bump of the sheet whole, and no light gets down them.
  bump = mix((hideNh.rg - 0.5) * 2.5 + (flakeNh.rg - 0.5) * 1.2, bump, 0.5 * plated) * (0.35 + 0.65 * close);
  cavity = mix(0.3 + 0.7 * smoothstep(0.08, 0.5, hideNh.b), cavity, 0.5 * plated);
#endif

  // Where a plate has gone from a leg: dried flesh, almost black, strung with sinew along the limb.
  float cordAt = vMap.x * vMap.z * 21.0 + 1.5 * vnoise(vec2(vMap.x * vMap.z * 3.0, vMap.y * 0.9));
  float cordTone = fract(sin(floor(cordAt) * 78.233) * 43758.5453);
  float cordRun = smoothstep(0.35, 0.6, vnoise(vec2(floor(cordAt) * 7.3, vMap.y * 0.8 + cordTone * 9.0)));
  float cs = 2.0 * fract(cordAt) - 1.0;
  float cord = (1.0 - cs * cs) * cordRun * step(0.3, cordTone) * smoothstep(1.2, 0.5, fwidth(cordAt)) * isLeg;
  vec3 sinew = vec3(0.075, 0.052, 0.036) * (0.55 + 0.6 * hideNh.b);
  float bare = isLeg * (1.0 - plated);
  albedo = mix(albedo, mix(bark, sinew, 0.5 * smoothstep(0.3, 0.9, cord)), bare);
  bump = mix(bump, (hideNh.rg - 0.5) * 0.8 + vec2(-0.9 * cs * cord, 0.0), bare);
  // The torn edge of a plate stands over what is under it and shades it.
  float under = smoothstep(0.03, 0.3, vSurf.y) * (1.0 - smoothstep(0.3, 0.62, vSurf.y));
  // Between the plates the cords of the hull's hide are dry and grey-brown on their backs; the furrows between them are black.
  // No stripe on the cords: only a thin pale line along the top of a rope here and there, where the low light catches it.
  float ridge = isBody * (1.0 - plated) * (1.0 - smoothstep(0.0004, 0.0025, furrow)) * smoothstep(0.1, 0.5, nl.y) * smoothstep(0.42, 0.6, lump2 + 0.4 * (lump - 0.5)) * smoothstep(0.35, 0.55, vnoise3(vLocal * 5.0 + 19.0));
  // The hide is cracked across and blotched: dark in the cracks, greyer where the soot has rubbed off.
  float cracks = 1.0 - abs(2.0 * vnoise3(vLocal * 6.5 + 40.0) - 1.0);
  albedo *= 1.0 - isBody * (1.0 - plated) * (0.65 * smoothstep(0.86, 0.98, cracks) + 0.35 * (1.0 - smoothstep(0.25, 0.6, vnoise3(vLocal * 15.0 + 7.0))));
  albedo = mix(albedo * (1.0 - 0.6 * smoothstep(0.1, 0.7, furrow)), vec3(0.24, 0.19, 0.14) * (0.8 + 0.4 * hideNh.b), 0.5 * ridge);

  // The lava that climbed it and froze. Its edge is cut by the grain of the skin so it is not a drawn line.
  vec2 uvL = vec2(vMap.x * vMap.z * 0.5, vMap.y / 1.9);
  vec4 lavaNh = texture2D(tRopyNh, uvL);
  float coat = smoothstep(0.36, 0.64, vSurf.x + 0.3 * (lavaNh.b - 0.5));
  // Its tone is had from its height: a tap less on every pixel of the carcass.
  vec3 lava = vec3(0.045, 0.045, 0.047) * (0.35 + 1.3 * lavaNh.b);
  albedo = mix(albedo, lava * (0.75 + 0.5 * lavaNh.b), coat);
  bump = mix(bump, (lavaNh.rg - 0.5) * 1.2, coat);
  cavity = mix(cavity, 0.75 + 0.25 * lavaNh.b, coat);

  // The end of the body by the tear is stained by its heat.
  vec2 fromTear = vLocal.xz - uTear[1].xz;
  albedo *= mix(vec3(1.0), vec3(1.1, 0.9, 0.8), isBody * exp(-dot(fromTear, fromTear) / 9.0));
  // Ash lies on whatever faces up: thick on the tops of the plates and the cords, none underneath.
  float grit = vnoise3(vLocal * 9.0);
  // Grit of 1 to 3 cm on all of it, seen where the lens is sharp.
  float fine = 1.6 * vnoise3(vLocal * 55.0) - 0.8;
  albedo *= 1.0 + mix(0.7, 1.0, isBody) * close * fine;
  float up = mix(smoothstep(0.1, 0.7, nl.y), smoothstep(-0.1, 0.45, nl.y), isLeg);
  float dust = up * (0.2 + 0.8 * smoothstep(0.3, 0.65, 1.0 - lump + 0.4 * (grit - 0.5) + 0.5 * (flakeNh.b - 0.5))) * mix(0.3, 1.0, plated) * (1.0 - 0.7 * furrow) * (1.0 - 0.5 * coat) * (1.0 - 0.85 * isBody * (1.0 - plated));
#ifdef HULL
  dust *= 0.3;
#endif
  albedo = mix(albedo, mix(ASH, uAsh * plateTone * mix(${LEG_PLATE.toFixed(2)}, 1.0, isBody), plated) * (0.7 + 0.5 * grit) * (0.7 + 0.6 * mix(hideNh.b, flakeNh.b, plated)), dust * mix(0.4, 0.6, plated) * mix(0.4, 1.0, smoothstep(60.0, 28.0, far)));

  // The bump is laid on the surface along its own directions.
  vec3 along = normalize(cross(n, vec3(0.31, 0.9, 0.29)));
  vec3 round2 = cross(n, along);
  n = normalize(n + (along * bump.x + round2 * bump.y) * 0.9);

  float occ = cavity * vSurf.z * (1.0 - 0.9 * under * (1.0 - coat));
  float rough = mix(0.9 - 0.4 * cord * bare, 0.78, coat);
  vec3 c = sunkShade(vWorld, n, v, albedo, rough, occ);
  c += albedo * tearLight(vLocal, nl) * (0.5 + 0.5 * occ) / 3.14159;
  gl_FragColor = vec4(rigOut(c), 1.0);
}`;

export const GLOW_VERTEX = /* glsl */ `
void main() {
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}`;

export const GLOW_FRAGMENT = /* glsl */ `
precision highp float;
uniform vec3 uRadiance;
void main() {
  gl_FragColor = vec4(uRadiance, 1.0);
}`;
