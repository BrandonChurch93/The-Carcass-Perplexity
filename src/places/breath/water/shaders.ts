// The water in the light of the rig: what the sky puts on it, what shows through it, and the low sun's glitter.
import { NOISE_GLSL, RIG_GLSL } from '../shared/glsl';
import { FASTEST } from './flow';
import { COLLAR_GLSL } from './collar';
import { PACKETS_GLSL } from './packets';
import { REFLECTION_GLSL } from './reflection';
import { WATERLINE_GLSL } from './waterline';

export const VERTEX = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vWorld;
uniform sampler2D tBedFar;
uniform vec4 uBedFar;
uniform sampler2D tWave;
uniform sampler2D tRipple;
uniform float uSea;
#ifdef WIDE_OPTICS
const float uHigh = 1.0;
const float uContactClose = 0.0;
#else
uniform float uHigh;
uniform float uContactClose;
#endif
uniform vec2 uWind;
uniform sampler2D tMirror;
#ifndef WIDE_OPTICS
uniform mat4 projectionMatrix;
#endif
uniform sampler2D tRings;
uniform vec2 uFrame;
uniform sampler2D tLines;
uniform sampler2D tCarried;
uniform vec4 uFlowRect;
${NOISE_GLSL}
${RIG_GLSL}
${PACKETS_GLSL}
${WATERLINE_GLSL}
#ifndef WIDE_OPTICS
${REFLECTION_GLSL}
#endif
// Drawn twice: as the level sheet, and with COLLAR as the lifted discs round what stands in the water (collar.ts).
#ifdef COLLAR
varying vec2 vAway;
varying vec4 vSrc;
varying vec2 vDrift;
varying float vFade;
${COLLAR_GLSL}
#endif
// One band of waves (maps.ts): waves of nearly one length that run nearly one way. The square is read where the band's group has been carried to,
// at the band's group speed and with the stream, and its two halves are turned against each other at what is left of the band's frequency:
// so every crest runs at its own phase speed, which is the speed water gives a wave of that length. Nothing is slid as a picture.
// The level of the square is worked out from the pixel's footprint, taken once at the top of main: a read that chooses its own level
// inside a branch takes its derivatives from pixels that did not go that way, and the frame does not come out the same twice.
vec2 band(sampler2D map, vec2 xz, vec2 dir, float tile, float group, float omega, vec2 stream, float foot) {
  vec2 p = xz - (stream + dir * group) * uTime;
  vec2 across = vec2(-dir.y, dir.x);
  vec4 w = textureLod(map, vec2(dot(p, dir), dot(p, across)) / tile, log2(max(foot, 1e-5) * 256.0 / tile) - 0.35) * 2.0 - 1.0;
  float turn = omega * uTime;
  vec2 s = w.rg * cos(turn) + w.ba * sin(turn);
  return dir * s.x + across * s.y;
}
vec2 turned(vec2 d, float by) {
  return vec2(d.x * cos(by) - d.y * sin(by), d.x * sin(by) + d.y * cos(by));
}
// The water at a pixel that has water: everything after the test of the depth, kept apart so that a pixel of dry land costs only that test.
vec4 water(vec2 xz, float depth, vec4 land, float shelf, float foot, vec2 dx, vec2 dy) {
  // The water begins along a ragged line, and the line is not still: the swell lifts it a finger up the rock and lets it fall.
  float lineDepth = waterlineDepth(xz, depth);
  float cover = waterlineCover(lineDepth);
  if (cover <= 0.0) return vec4(-1.0);

  vec3 toEye = cameraPosition - vWorld;
  float far = length(toEye);
  vec3 v = toEye / far;
  float contacts = uContactClose * (1.0 - smoothstep(26.0, 44.0, far));
  float above = uSea - land.r;
  float open = mix(land.g, 1.0, clamp(above / 30.0, 0.0, 1.0)) * (1.0 - (far < 60.0 ? contactDrawn(vWorld) * smoothstep(60.0, 45.0, far) : 0.0) * smoothstep(4.0, 0.0, above));
  float sunHere = sunSeen(land, uSea + 0.3) * sunCloud(xz);

  // The wind does not lie evenly on the water: it comes down on it in patches that travel with it, and between them the water is nearly glass.
  vec2 gone = uWind * uTime;
  float airs = 0.6 * vnoise((xz - gone * 2.6) * 0.085) + 0.4 * vnoise((xz - gone * 3.4) * vec2(0.31, 0.23) + 7.0);
  float broad = vnoise((xz - gone * 1.2) * 0.011 + 3.0);
  float gust = smoothstep(0.42, 0.7, airs + 0.3 * (broad - 0.5));
  // From the high wide view a gust is a patch with an edge: ruffled water inside it, near glass outside, and the patches cross the pool.
  gust = mix(gust, smoothstep(0.44, 0.58, airs + 0.3 * (broad - 0.5)), uHigh);
  // Shallow water over a bed carries less of a wave, and a film over a plate none. Ankle deep it is still ruffled all over: the picture of the
  // feeding waders has no glass in it.
  float deep = smoothstep(0.004, 0.05, depth) * (0.5 + 0.5 * smoothstep(0.03, 0.25, depth));
  // The stream: the channel runs out to the sea, slowly.
  vec2 stream = vec2(0.03, 0.12);

  // The stream (flow.ts): where it goes, how fast, where it breaks, and what it carries.
  vec2 fu = (xz - uFlowRect.xy) * uFlowRect.zw;
  vec2 fe = min(fu, 1.0 - fu);
  float inStream = smoothstep(0.0, 0.02, min(fe.x, fe.y)) * (1.0 - smoothstep(110.0, 170.0, far)) * smoothstep(0.01, 0.05, depth);
  float slick = 0.0;
  float flecks = 0.0;
  float broken = 0.0;
  float lanes = 0.5;
  // How much water lies round the place, 0 to 1 (flow.ts). Outside the stream's map it is the depth under the pixel.
  float around = smoothstep(0.02, 0.3, depth);
  // Which way the water deepens, for each metre gone: off the bank, the bar or the shelf.
  vec2 lean = vec2(0.0);
  if (inStream > 0.0) {
    vec4 ln = texture2D(tLines, fu);
    vec4 ca = texture2D(tCarried, fu);
    if (ca.a > 0.01 && ca.a < 0.8) lean = vec2(texture2D(tCarried, fu + vec2(uFlowRect.z, 0.0)).a, texture2D(tCarried, fu + vec2(0.0, uFlowRect.w)).a) - ca.a;
    float speed = ca.r * ${FASTEST.toFixed(2)};
    around = mix(around, ca.a, inStream);
    float moving = smoothstep(0.015, 0.06, speed) * inStream;
    broken = ca.b * inStream;
    // What floats goes down with the stream: the pattern is read where the fleck was a moment ago. Two readings half a turn apart, each
    // faded out before it has been carried far enough to tear, and each turn a new place in the pattern, so nothing comes round again.
    vec2 vel = ln.gb;
    stream += 0.49 * uHigh * inStream * vel;
    float level = log2(max(foot, 1e-5) * 256.0 / 1.7);
    float load = min(ca.g * 2.0, 1.0);
    // Lanes many metres long of smooth water between ruffled water lie along the lines of the stream and go down with it too.
    // They are a noise of two sizes across the stream, a metre and three. A square of waves read here drew them as stripes of one
    // spacing along every line of the stream, a pressed record metres wide in the high view: do not go back to it.
    lanes = smoothstep(0.22, 0.78, 0.62 * vnoise(vec2(ln.r * 0.3 + 0.61, 0.12 * xz.y - 0.023 * uTime)) + 0.38 * vnoise(vec2(ln.r * 0.85 + 4.0, 0.31 * xz.y - 0.06 * uTime)));
    // Froth: small pale rafts a hand long, few, in drifts, thick below a stone or a bar. Open water that nothing has broken carries
    // none, and its two readings are not made there.
    float there = moving * (1.0 - smoothstep(0.03, 0.12, foot)) * smoothstep(0.03, 0.14, load);
    if (there > 0.0) {
      float turn = uTime / 3.2 + 1.7 * vnoise(xz * 0.19);
      float turn2 = turn + 0.5;
      float n1 = floor(turn);
      float n2 = floor(turn2);
      float p1 = turn - n1;
      float p2 = turn2 - n2;
      float w1 = 1.0 - abs(2.0 * p1 - 1.0);
      vec4 f1 = textureLod(tWave, (xz - vel * (3.2 * (p1 - 0.5))) / 1.7 + vec2(0.37, 0.61) * n1, level);
      vec4 f2 = textureLod(tRipple, (xz - vel * (3.2 * (p2 - 0.5))) / 1.7 + vec2(0.37, 0.61) * n2 + 0.5, level);
      float cut = mix(0.96, 0.66, load) - 0.3 * (lanes - 0.5);
      flecks = there * mix(smoothstep(cut, cut + 0.14, f2.r + f2.b - 1.0 + 0.5 * (f2.a - 0.5)),
                           smoothstep(cut, cut + 0.14, f1.r + f1.b - 1.0 + 0.5 * (f1.a - 0.5)), w1);
    }
    // Lightly: a lane that lost all its ripples lay in the high view as a dark blotch with a hard edge.
    slick = 0.5 * smoothstep(0.1, 0.95, lanes) * moving;
  }

  // Five bands, from a swell five metres long to ripples a hand long. Each is read only where a pixel can show it. [length, root mean square of its slope]
  vec2 slope = vec2(0.0);
  float lost = 0.0;
  // Between the gusts the water is not glass: a light air lies on all of it and keeps every band alive. A gust doubles the short ones.
  // The swell is the sea's: on the shelf, in a channel twenty metres wide, a wave five metres long has no room.
  float a5 = (0.022 + 0.02 * broad) * (1.0 - 0.88 * shelf);
  // Where it is too low to be seen it is not read.
  a5 *= smoothstep(0.0035, 0.007, a5);
  // From the high wide view the light air is not seen as a grain over the whole channel: the water lies silky there between the gusts,
  // which cross it as darker ruffled patches.
  float air = 1.0 - 0.7 * uHigh;
  float a1 = (0.016 * air + 0.012 * gust * air) * deep * (1.0 - 0.3 * slick);
  float a04 = (0.032 * air + 0.05 * gust * (0.5 + 0.5 * air)) * deep * (1.0 - 0.55 * slick);
  // Fast water over a shallow bar is broken: the short bands stand up there whatever the wind does.
  float a016 = (0.036 * air + 0.085 * gust + 0.1 * broken) * deep * (1.0 - 0.7 * slick);
  float a008 = (0.028 * air + 0.085 * gust + 0.11 * broken) * deep * (1.0 - 0.8 * slick);
  // A band alone is corduroy: ridges of one spacing as far as the eye goes. Water over an uneven bed bends its ripples and gathers them
  // into groups, so the short bands are read a little aside, by a field that stays where the bed is, and stand high and low by turns.
  float bend1 = vnoise(xz * 0.7 + 2.0);
  float bend2 = vnoise(xz * 1.9 + 8.0);
  vec2 bent = xz + (vec2(bend1, bend2) - 0.5) * vec2(0.7, 0.35);
  a04 *= 0.45 + 1.1 * bend1;
  a016 *= 0.45 + 1.1 * bend2;
  a008 *= 0.45 + 1.1 * bend2;
  // Toward a bank, a bar or a shelf the ripples slow: their crests fall behind there and swing round to face it, and they shorten and
  // stand up before the shelf takes them. Seen from the high view the margins are the busier, brighter water.
  float shore = 1.0 - smoothstep(0.08, 0.6, around);
  bent += uWind * (1.5 * shore / max(length(uWind), 1e-3));
  float shoal = uHigh * shore;
  // And the deep middle carries the longer waves the margins cannot: the size of the ripple follows the bed.
  float middle = uHigh * smoothstep(0.35, 0.9, around);
  a1 *= 1.0 + 1.3 * middle;
  a04 *= 1.0 + 0.6 * middle;
  a008 *= 1.0 - 0.45 * middle;
  // Inside a gust the water is not one grain either: a few metres of longer ripple, then a few of fine, and the places drift with the air.
  float size = uHigh * (vnoise(xz * 0.27 - 0.4 * gone + 11.0) - 0.5);
  a04 *= 1.0 + 1.6 * size;
  a016 *= 1.0 - 0.7 * size;
  a008 *= 1.0 - 1.6 * size;
  a04 *= 1.0 + 0.9 * shoal;
  a016 *= 1.0 + 1.4 * shoal;
  a008 *= 1.0 + 1.4 * shoal;
  // A film of water over a low shelf is not glass either: it runs in thin sheets, finely ruffled.
  float thin = smoothstep(0.003, 0.012, depth) * (1.0 - smoothstep(0.03, 0.1, depth));
  a016 += 0.03 * thin;
  a008 += 0.06 * thin;
  // A bank the ripples run at sends them back: short crests that lie along it and leave it, in groups, strongest on the side the wind
  // drives the water at, bent by the bed like the rest, and gone two or three crests out. Only off a bank that drops: over a flat bar
  // they would lie in even rows as far as the bar goes.
  float back = length(lean) * inStream;
  float aBack = 0.0;
  float kBack = 0.0;
  vec2 off = vec2(0.0);
  if (back > 0.02) {
    off = lean / length(lean);
    float facing = clamp(-dot(off, uWind) / max(length(uWind), 1e-3), 0.0, 1.0);
    float groups = smoothstep(0.3, 0.7, vnoise(xz * 0.45 - 0.5 * gone + 5.0));
    float crest = 6.2832 / (120.0 * back);
    kBack = 1.0 - smoothstep(0.25 * crest, crest, foot);
    aBack = 0.2 * (1.0 - smoothstep(0.06, 0.2, around)) * smoothstep(0.05, 0.14, back) * smoothstep(0.01, 0.05, around) * (0.25 + 0.75 * facing) * groups * deep;
  }
  // From the wide lens the long shape of the water is resolved. In the channel, replace the two metre-scale texture bands with
  // groups whose crests cross. The bed turns the short groups at the shoal and damps the long ones before the waterline.
  float wideWaves = uHigh * shelf * (1.0 - smoothstep(112.0, 210.0, far));
  float curvature = 0.0;
  float waveLift = 0.0;
  vec2 packetSlope = vec2(0.0);
  if (wideWaves > 0.0) {
    float bank = shore * smoothstep(0.024, 0.125, back);
    vec2 against = dot(off, uWind) >= 0.0 ? off : -off;
    vec2 d0 = normalize(mix(turned(uWind, -0.23), against, 0.29 * bank));
    vec2 d1 = normalize(mix(turned(uWind, 1.52), against, 0.21 * bank));
    vec2 d2 = normalize(mix(turned(uWind, -0.91), against, 0.24 * bank));
    vec2 here = xz - vec2(-51.0, 13.0) + (vec2(bend1, bend2) - 0.5) * vec2(0.37, 0.24);
    float strength = deep * (0.63 + 0.40 * gust);
    float shoaling = bank * (1.0 - 0.2 * bend1);
    vec4 waves = windPacket(here, d0, stream, dx, dy, 2.12, strength * (0.039 + 0.077 * middle) * (1.0 - 0.76 * shore), 1.8, 0.6 * shoaling);
    waves += windPacket(here, d1, stream, dx, dy, 1.13, strength * (0.057 + 0.038 * middle) * (0.64 + 0.36 * bend1), 10.3, 1.3 * shoaling);
    waves += windPacket(here, d2, stream, dx, dy, 0.63, strength * (0.047 + 0.047 * shore) * (0.60 + 0.40 * bend2), 24.1, 2.6 * shoaling);
    packetSlope = wideWaves * waves.xy;
    slope += packetSlope;
    curvature = wideWaves * waves.z;
    waveLift = wideWaves * waves.w;
    a1 *= 1.0 - 0.91 * wideWaves;
    a04 *= 1.0 - 0.87 * wideWaves;
    a016 *= 1.0 - 0.24 * wideWaves;
    a008 *= 1.0 - 0.33 * wideWaves;
  }
  // In the shallows among the feeding waders the short cross-wave interrupts the long grazing-light runs.
  // It is strongest where the current still goes through and dies on the smallest shelves.
  float feedingWater = contacts * deep * (0.45 + 0.55 * inStream) * (1.0 - smoothstep(0.040, 0.095, foot));
  if (feedingWater > 0.0) {
    vec2 p = xz - vec2(-51.0, -27.0) + (vec2(bend1, bend2) - 0.5) * vec2(0.12, 0.18);
    vec2 axis = turned(uWind, 1.18 + 0.23 * (bend1 - 0.5));
    vec4 sideWave = windPacket(p, axis, stream, dx, dy, 0.46, feedingWater * (0.025 + 0.018 * gust), 16.7, 0.56 * shore);
    slope += sideWave.xy;
    a1 *= 1.0 - 0.16 * feedingWater;
    a04 *= 1.0 - 0.24 * feedingWater;
  }
  // Well beyond the channel the long aligned crests fall below a pixel before they run together into bands.
  a5 *= 1.0 - 0.68 * uHigh * smoothstep(62.0, 190.0, far);
  float k5 = 1.0 - smoothstep(1.3, 5.3, foot);
  float k1 = 1.0 - smoothstep(0.36, 1.42, foot);
  float k04 = 1.0 - smoothstep(0.1, 0.42, foot);
  float k016 = 1.0 - smoothstep(0.04, 0.16, foot);
  float k008 = 1.0 - smoothstep(0.02, 0.08, foot);
  if (k5 > 0.0 && foot > 0.02 && a5 > 0.0) slope += band(tWave, xz, turned(uWind, 0.14), 64.0, 1.6, 1.2, stream, foot) * (4.0 * a5);
  if (k1 > 0.0) slope += band(tRipple, xz, turned(uWind, -0.25), 17.0, 0.75, 3.2, stream, foot) * (4.0 * a1);
  if (k04 > 0.0) slope += band(tWave, bent, turned(uWind, 0.38), 5.0, 0.4, 6.1, stream, foot) * (4.0 * a04);
  if (k016 > 0.0) slope += band(tRipple, bent, turned(uWind, -0.52), 1.9, 0.27, 9.1, stream, foot) * (4.0 * a016);
  if (k008 > 0.0) slope += band(tWave, bent, turned(uWind, 0.66), 0.96, 0.235, 9.95, stream, foot) * (4.0 * a008);
  if (kBack > 0.0) slope += off * (aBack * kBack * cos(120.0 * around - 9.0 * uTime + 4.0 * bend1 + 2.0 * bend2));
  // What the pixel could not show of them stays in the water as roughness: the variance of the slope it has lost.
  lost = 2.0 * (a5 * a5 * (1.0 - k5) + a1 * a1 * (1.0 - k1) + a04 * a04 * (1.0 - k04) + a016 * a016 * (1.0 - k016) + a008 * a008 * (1.0 - k008)) + aBack * aBack * (1.0 - kBack);
  // The rings round what stands in the water, as the waders folder drew them for this camera.
  // They are read a little aside by the wind's own slope, so a ring crosses the ripples as a bent, broken line and not as a drawn circle.
  // A second, slower push aside makes their spacing uneven, and they stand only in short arcs: where the small ripples stand high (bend2) a ring is lost.
  // Far off a ring is a pixel wide and is read where it lies.
  float nearBy = 1.0 - smoothstep(40.0, 60.0, far);
  float part = bend2;
  vec2 aside = vec2(0.0);
  if (nearBy > 0.0) aside = (vec2(vnoise(xz * 4.3 + 0.3 * gone), part) - 0.5) * nearBy;
  vec2 screen = gl_FragCoord.xy / uFrame;
  vec2 ringOffset = (slope * vec2(0.012, 0.03) + aside * vec2(0.02, 0.016)) * min(1.0, 8.0 / far);
  vec4 rings = texture2D(tRings, screen + ringOffset * (1.0 - 0.54 * contacts));
  float held = clamp(rings.a, 0.0, 1.0);
  float wetRoot = 0.0;
  if (contacts > 0.0) {
    // The phase can bend with the wind; the skin's wet root cannot. Read that coverage where the source put it.
    vec4 roots = texture2D(tRings, screen);
    wetRoot = clamp(roots.a, 0.0, 1.0);
    held = mix(held, wetRoot, contacts);
    rings.rg = mix(rings.rg, roots.rg, 0.83 * contacts * smoothstep(0.015, 0.43, held));
    rings.b = max(rings.b, 0.85 * contacts * roots.b);
  }
  float arcs = 1.0 - smoothstep(0.34, 0.56, part);
  // Where a ring is steep, and hard against a leg or a mop, the water is worked into small steep faces.
  float stirred = min(1.0, smoothstep(0.04, 0.2, rings.b) + smoothstep(0.0, 0.25, held));
  // From the high wide view a ring is a faint thing: whole circles metres wide round every animal read as a pressed record.
  slope += rings.rg * mix(2.4 * (0.05 + 0.95 * arcs) * (1.0 - 0.55 * uHigh), 1.66 * (0.21 + 0.79 * arcs), contacts);
#ifdef COLLAR
  // The lifted surface: its slope is taken from the same height the vertex stage lifted it by.
  float h0 = collarHeight(vAway, vSrc, vDrift, uTime, uContactClose);
  vec2 lifted = vec2(collarHeight(vAway + vec2(0.003, 0.0), vSrc, vDrift, uTime, uContactClose) - h0, collarHeight(vAway + vec2(0.0, 0.003), vSrc, vDrift, uTime, uContactClose) - h0) / 0.003;
  slope += lifted;
  // Froth: a broken line where the water parts round the leg, thicker in its lee, and bits of it carried off down the stream.
  float cd = length(vAway);
  float cOut = max(cd - vSrc.x, 0.0);
  float cLee = dot(vAway / max(cd, 1e-4), vDrift);
  float cLeg = 1.0 - smoothstep(0.07, 0.12, vSrc.x);
  float cAng = atan(vAway.y, vAway.x);
  float cBits = vnoise(vec2(cAng * 2.2 + vSrc.w, cOut * 55.0 - 0.7 * uTime)) * 0.6 + 0.4 * vnoise(xz * 61.0 + 0.4 * uTime);
  float cTail = smoothstep(0.45, 0.95, cLee) * exp(-cOut / 0.3);
  float cEvent = 4.0 * vSrc.y * (1.0 - vSrc.y);
  float cHug = cLeg * exp(-cOut / (0.045 + 0.05 * max(cLee, 0.0) + 0.1 * cEvent)) + (1.0 - cLeg) * (1.0 - smoothstep(0.6 * vSrc.x, 2.4 * vSrc.x, cd)) * 0.7;
  float cFlecks = vSrc.y * smoothstep(0.5, 0.72, cBits * (0.4 + 0.6 * max(cHug, 0.9 * cTail)) + 0.42 * cHug);
  if (uContactClose > 0.5) {
    float beadWidth = exp(-cOut / (0.013 + 0.022 * cEvent));
    float stirredTuft = (1.0 - cLeg) * 0.74 * cFlecks;
    cFlecks = stirredTuft + cLeg * vSrc.y * cEvent * beadWidth * 0.42 * smoothstep(0.53, 0.8, cBits);
  }
  flecks = max(flecks, cFlecks);
  stirred = max(stirred, vSrc.y * min(1.0, 3.0 * length(lifted)));
#endif
  vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
  float rough = sqrt(lost);

  // A mirror that is rough to the eye shows the sky higher up than a flat one would, and never mirrors whole however low the eye.
  float nv = max(dot(n, v), 1.3 * rough + 0.03);
  float fresnel = 0.02 + 0.98 * pow(1.0 - min(nv, 1.0), 5.0);
  vec3 r = reflect(-v, n);
  r.y = abs(r.y) + 0.01 + 1.6 * rough;
  r = normalize(r);
  vec3 mirror = skyRadiance(r) * open;
#ifdef WIDE_OPTICS
  // In the troughs the short faces interrupt one another's reflection. The packet height supplies their phase;
  // lost slope and disturbed flow supply their density. The direct solar lobe below is kept intact.
  float trough = deep * smoothstep(0.002, 0.016, -waveLift) * min(1.0, 0.39 + 3.6 * rough + 0.57 * broken);
  mirror *= 1.0 / (1.0 + 0.88 * trough);
#endif
  vec3 skyUp = skyIrradiance(vec3(0.0, 1.0, 0.0)) / 3.14159;
  // Where the mirrored ray meets the land the water shows the land: dark rock, paler with the fog between.
  vec2 way = r.xz / max(length(r.xz), 1e-4);
  float rise = r.y / max(length(r.xz), 1e-4);
  float hit = 0.0;
  float reach = 2.4;
  for (int i = 0; i < 2; i++) {
    if (far > 260.0) break;
    vec2 at2 = (xz + way * reach - uLandRect.xy) * uLandRect.zw;
    float over = texture2D(tLand, at2).r - (uSea + rise * reach);
    hit = max(hit, smoothstep(0.0, 0.5 + 0.03 * reach, over) * exp(-reach / 45.0));
    reach *= 7.0;
  }
  mirror = mix(mirror, vec3(0.16, 0.14, 0.12) * skyUp, hit * 0.7);

  // The sun on the water. A face of the water throws the sun to the lens when its slope is the one slope that does; the faces of a pixel are
  // spread round the slope drawn by as much as the pixel has lost, and the sun in this fog is a disc some degrees wide. So near the lens the gold
  // lies along the crests that are turned right, wave by wave, and far off it gathers into the sun's path, cut by every swell and every gust.
  vec3 h = normalize(v + uSunDir);
  vec2 want = h.xz / max(h.y, 0.05);
  // Near the lens the gold is in points: the smallest ripples, a thumb long, each turn a face to the sun for a moment. They are too small to
  // bend the mirror and are read for the sun alone.
  // A crest broad enough to turn the mirror is itself covered with finer facets. They break up its direct sun catch.
  vec2 facet = slope - packetSlope * (0.24 + 0.35 * gust);
  float many = vnoise(xz * 2.3 - 0.9 * gone);
  float kPoint = 1.0 - smoothstep(0.004, 0.016, foot);
  // Read only where a facet could reach the sun's slope at all: a band is the dearest thing in this shader.
  vec2 miss0 = -slope - want;
  // Stirred water has many more of them and steeper: some face the sun from well off its path, so what stands or falls in the water is
  // ringed with lit points.
  if (kPoint > 0.0 && dot(miss0, miss0) < 0.25 + 1.5 * stirred) facet += band(tRipple, xz, turned(uWind, 1.1), 0.33, 0.18, 14.0, stream, foot) * (4.0 * kPoint * (0.05 + 0.07 * gust + 0.45 * stirred) * deep * (0.3 + 1.5 * many));
  vec2 miss = -facet - want;
  // Not every face is one size: here the water throws needle points, a pace on a broad soft flare, and the patches go with the wind.
  float spread = (0.0022 + 0.0015 * uHigh + lost) * mix(0.5, 3.0, many * many);
  float faces = exp(-dot(miss, miss) / spread) / (3.14159 * spread);
  float hy2 = max(h.y * h.y, 0.01);
  float vh = clamp(dot(v, h), 0.0, 1.0);
  float glint = (0.02 + 0.98 * pow(1.0 - vh, 5.0)) * faces / (4.0 * max(v.y, 0.04) * hy2 * hy2);
  float glintCap = uHigh > 0.5 ? 10.3 : mix(5.0, 24.0, vnoise(xz * 7.0 + 1.3 * gone));
  vec3 sunGlitter = uSunColour * vec3(1.0, 0.66, 0.3) * (min(glint, glintCap) * sunHere * (1.0 - hit));
  float low = 1.0 - smoothstep(3.0, 7.0, cameraPosition.y - uSea);
  vec4 otherShotImage = vec4(0.0);
#ifndef WIDE_OPTICS
  if (uContactClose > 0.5) {
    // Wet rock, sky and the animals occupy the same reflected lobe, not another coat of opaque water.
    vec4 image = reflectedWader(screen, v, slope, far, depth, rough, rings.b, wetRoot, hit);
    mirror = mirror * (1.0 - image.a) + mix(0.4, 0.26, low) * image.rgb + sunGlitter;
  } else
#endif
  {
    // This one-tap mirror is also the only reflection representation compiled for the wide shot.
    float reachMirror = smoothstep(0.0, 6.0, far) * min(1.0, 14.0 / far);
    vec2 at = screen + vec2(slope.x * 0.05, slope.y * 0.12) * reachMirror;
    otherShotImage = texture2D(tMirror, at);
    mirror = (mirror + sunGlitter) * (1.0 - mix(0.85, 0.96, low) * otherShotImage.a) + mix(0.4, 0.26, low) * otherShotImage.rgb;
  }

#ifdef WIDE_OPTICS
  // There is a real bed under the sheet. Snell's law gives the length inside the water rather than the grazing
  // angle in air. Both that length and sediment carried by the flow set the absorption, not a painted depth ramp.
  float cosI = clamp(dot(n, v), 0.0, 1.0);
  float depthAtWave = max(0.0, depth + waveLift * smoothstep(0.025, 0.12, depth));
  float path = depthAtWave * inversesqrt(1.0 - 0.5625 * (1.0 - cosI * cosI));
  float inColumn = 0.94 * smoothstep(0.025, 0.115, depth);
  float sediment = max(inColumn, smoothstep(0.075, 0.72, around)) * (1.0 - 0.18 * inStream * lanes);
  vec3 extinction = vec3(2.31, 1.86, 2.03) + (12.5 * sediment + 1.1 * trough) * vec3(1.08, 0.91, 0.96);
  vec3 transmit = exp(-extinction * path);
  float clear = dot(transmit, vec3(0.18, 0.65, 0.17));
  vec3 mineral = mix(vec3(0.145, 0.193, 0.183), vec3(0.113, 0.152, 0.147), sediment);
  // A submerged column takes proportionally more from the overhead sky than the grazing sun.
  // The thin film keeps its light, and the separate golden surface lobe never takes this path.
  vec3 columnSky = mix(skyUp, 2.1 * uSkyZenith * uFill, inColumn);
  float columnSun = 0.06 * sunHere / (1.0 + 9.0 * depth * sediment);
  vec3 body = mineral * (columnSky * open + uSunColour * columnSun);
  vec3 colour = fresnel * mirror + (1.0 - fresnel) * (1.0 - transmit) * body;
#else
  // What is in the water. It is clear: a hand deep the bed shows whole, knee deep the water's own colour has taken its place, and that
  // colour is teal, a little milky with silt, darker where the channel has depth.
  float path = max(0.0, depth + waveLift * smoothstep(0.025, 0.12, depth)) / max(nv, 0.25);
  // It is milky: in the body of the channel the silt hides the bed a hand deep. With clearer water there the wide view showed the gravel of
  // the bed through the whole channel as a speckle. Toward a bank, a bar or a shelf the water thins and clears, and the rock shows through it.
  float clear = exp(-path * mix(4.0, 14.0, smoothstep(0.05 + 0.05 * uHigh, 0.35 + 0.1 * uHigh, around)));
  // Its colour goes with how much of it there is: a pale green wash at the margins, the milky teal over the flats, a dark one in the deep lane.
  vec3 tone = mix(mix(vec3(0.19, 0.31, 0.27), vec3(0.24, 0.345, 0.285), uHigh), mix(vec3(0.085, 0.27, 0.27), vec3(0.03, 0.16, 0.18), smoothstep(0.45 + 0.05 * uHigh, 0.9, around)), smoothstep(0.05 + 0.05 * uHigh, 0.4 + 0.12 * uHigh, around));
  // Seen from low down and against the light the body of shallow water is not green: what comes back out of it is the low sun in its silt,
  // a dull warm olive, as under the feeding waders in the picture. From above it is the teal of the wide view.
  // Only where the eye is low and the look is flat: looked down on by more than a quarter of a right angle the teal comes through again,
  // except from the wading camera, a man's height over the water, whose picture has no green in it at all.
  float eyeUp = cameraPosition.y - uSea;
  float flat2 = mix(1.0 - smoothstep(0.26, 0.42, v.y), 1.0, 1.0 - smoothstep(2.4, 3.2, eyeUp));
  tone = mix(tone, vec3(0.15, 0.13, 0.095), 0.92 * flat2 * (1.0 - smoothstep(2.6, 5.0, eyeUp)));
  // The low sun goes into the water as well and lights the silt in it.
  // The silt goes down in the same lanes: the water's colour is streaked along the stream, milkier and clearer by turns.
  tone *= 1.0 + (0.05 + 0.025 * uHigh) * inStream * (lanes - 0.5);
  vec3 body = tone * (skyUp * open + uSunColour * (0.06 * sunHere));

  vec3 colour = fresnel * mirror + (1.0 - fresnel) * (1.0 - clear) * body;
#endif
  // The surface bends sunlight into and away from shallow grit and the first lit layer of silt. The same crests that tip the sky drive it.
  if (wideWaves > 0.0) {
    float focusPath = 0.36 * (1.0 - exp(-4.0 * depth));
    float focus = 1.0 / clamp(1.0 - 1.34 * focusPath * curvature, 0.76, 1.30);
    colour += (1.0 - fresnel) * body * (0.49 * (1.0 - clear) + 0.41 * clear) * sunHere * (focus - 1.0);
  }
#ifdef WIDE_OPTICS
  // Premultiplied blending returns the actual bed through one scalar transmittance. Only the thin wet interface
  // dulls that return; do not lay a second dark strip over the ribbon.
  float keepBed = mix(0.67, 0.82, smoothstep(0.001, 0.029, lineDepth));
  float alpha = 1.0 - (1.0 - fresnel) * clear * keepBed;
#else
  // A wet bed is darker than a dry one: under the thinnest film of water the rock has already lost a third of its light, so the water
  // has a dark glossy margin where it meets the dry rock.
  float alpha = 1.0 - (1.0 - fresnel) * clear * 0.62;
  // And where the water meets what stands in it, it climbs it a hair and turns the sky away: a thin dark line along every bank and stone.
  float meet = 1.0 - smoothstep(0.0, 0.022, lineDepth);
  alpha = max(alpha, 0.6 * meet);
  colour *= 1.0 - 0.7 * meet;
#endif
  // The same round a leg or a wet mop that stands in it (the waders folder says where): a dark line where the water climbs it.
  float touch = mix(smoothstep(0.1, 0.55, held), smoothstep(0.25, 0.93, held), contacts);
  alpha = max(alpha, mix(0.9, 0.60, contacts) * touch);
  colour *= 1.0 - mix(0.85, 0.47, contacts) * touch;
#ifndef WIDE_OPTICS
  if (uContactClose < 0.5)
#endif
  {
    colour = mix(colour * (1.0 - 0.35 * otherShotImage.a), mix(0.4, 0.26, low) * otherShotImage.rgb, mix(0.5, 0.75, low) * otherShotImage.a);
    alpha = mix(alpha, 1.0, 0.6 * otherShotImage.a);
  }
  // What the stream carries is drawn on the water: pale, matt, lit by the sky and the low sun.
  if (flecks > 0.0) {
    vec3 pale = vec3(0.6, 0.58, 0.52) * (skyUp * open + uSunColour * (0.22 * sunHere));
    // Against the glare a raft of froth is still the paler thing: it is wet, and takes part of the shine of the water it rides.
    pale = max(pale, 1.2 * colour);
    colour = mix(colour, pale, 0.6 * flecks);
    alpha = mix(alpha, 1.0, 0.6 * flecks);
  }
  alpha *= cover;
  colour *= cover;
  float keep = 1.0 - uSolo;
#ifdef COLLAR
  return vec4(rigOut(colour), alpha * keep) * vFade;
#else
  return vec4(rigOut(colour), alpha * keep);
#endif
}
void main() {
  vec2 xz = vWorld.xz;
  // How much water a pixel covers, on its longer side: a wave shorter than that is not seen as a wave but as a roughness.
  vec2 dx = dFdx(xz);
  vec2 dy = dFdy(xz);
  float foot = max(length(dx), length(dy));
  // On the shelf the depth is the rig's own land, known to the millimetre; beyond it, the coarse map of the sea bed.
  vec2 un = (xz - uLandRect.xy) * uLandRect.zw;
  vec2 edge = min(un, 1.0 - un);
  float inNear = smoothstep(0.0, 0.02, min(edge.x, edge.y));
  vec4 land = texture2D(tLand, un);
  float depth = uSea - land.r;
  if (inNear < 1.0) {
    vec4 bedF = texture2D(tBedFar, (xz - uBedFar.xy) * uBedFar.z);
    depth = mix(bedF.g > 0.5 ? 9.0 : bedF.r * 2.5 - 0.5, depth, inNear);
  }
  // The wall of the shaft falls through the level of the sea: no water hangs on it.
  float steep = length(vec2(dFdx(depth), dFdy(depth))) / max(length(vec2(length(dx), length(dy))), 1e-5);
  if (depth <= 0.0 || depth > 1.6 || steep > 2.0) {
    discard;
  } else {
    vec4 drawn = water(xz, depth, land, inNear, foot, dx, dy);
    if (drawn.a < 0.0) discard;
    gl_FragColor = drawn;
  }
}`;
