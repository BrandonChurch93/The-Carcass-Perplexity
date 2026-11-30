// The weather of the Ribs: the sky after the storm (a dome: slate, broken cloud that moves with the wind, pale where the sun stands behind it),
// the air (haze that ends in the colour of the horizon, thicker low over the water where the spray hangs, and every source of spray and mist)
// and the cloud's light in that air (shafts: the sun reaches the haze only through the gaps of the cloud and between the blades).
import * as THREE from 'three';
import { QUAD_VERTEX, volumeUniforms } from '../../../core/engine';
import { config } from '../../../config';
import { BORE, BORE_FRONT, COLONY, DROWNED, T0, WIND, shotSpan } from '../shared/anchors';
import type { Context, Piece, SteamSource } from '../shared/context';
import { partAtHeight, ribByName, surface } from '../layout';
import { loopPhase, stagedSeconds } from '../shared/stage';
import { STRIKE, strikeAge } from '../shared/opening';
import { RIG_GLSL } from '../shared/glsl';
import { variant } from '../shared/variant';
import { VEILS_GLSL } from './veils';

export const PARTS = ['sky', 'air', 'cloud'] as const;

const MAX_SOURCES = 20;
const STEPS = 6;
const FOG_STEPS = 14;
/** The air of the strait: haze in a metre at the sea and the height it thins over, low mist in a metre under a bank and its depth, how much thicker the haze stands in the colony's shot, how much thicker the mist lies round a blade's foot and how many of its own depths taller, and how much of the sky the land sees where that begins and where it is whole. */
const AIR = { haze: 0.00036, high: 280, mist: 0.0022, low: 14, colony: 4, pool: 1.8, poolHigh: 3.5, bankHigh: 3, poolFrom: 0.85, poolTo: 0.5 };
/** The opening's sea fog in a metre at the water, where it lies whole. */
const FOG_THICK = 0.011;
/** The blades whose feet the opening's sea fog pools round and peels off: the two the lens opens on, and the two that stand out in the sea. */
const FOG_FEET = ['L1', 'R1', 'OL', 'OR'] as const;
const glslFloat = (x: number): string => (Number.isInteger(x) ? x.toFixed(1) : String(x));
const drownedX = glslFloat(DROWNED.at()[0]);

const SKY_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
#ifdef RIBS_STORM_LAYERS
  gl_Position = vec4(p.xy, p.w * 0.999998, p.w);
#else
  gl_Position = p.xyww;
#endif
}`;

const SKY_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vDir;
${RIG_GLSL}
uniform sampler2D tFar;

#ifdef RIBS_STORM_LAYERS
float cloudMip(vec2 uv) {
  vec2 a = dFdx(uv);
  vec2 b = dFdy(uv);
  return clamp(0.5 * log2(max(dot(a, a), dot(b, b)) * 262144.0 + 1e-5), 0.0, 8.0);
}

vec4 stormBank(vec2 uv, float opening, float cutoff, float weight, float horizon) {
  float level = cloudMip(uv);
  vec3 mass = textureLod(tCloudShade, uv, level).rgb;
  vec3 shred = textureLod(tCloudShade, uv * 2.31 + vec2(0.19, 0.52), level + 1.2).rgb;
  float dense = 0.64 * (1.0 - mass.r) + 0.26 * mass.g + 0.10 * shred.b - 0.17 * opening;
  float load = max(dense - cutoff, 0.0);
  float cover = (1.0 - exp(-load * weight)) * horizon;
  float relief = smoothstep(-0.28, 0.33, mass.b - shred.r + 0.07);
  float thin = smoothstep(0.0, 0.06, load) * exp(-15.0 * load);
  vec3 base = mix(uSkyZenith * 0.24, uSkyZenith * 0.68, relief);
  vec3 edge = vec3(1.0, 0.91, 0.74) * (opening * thin) * (0.47 + 3.85 * relief);
  return vec4(base + edge, cover);
}

vec3 stormSky(vec3 d) {
  float opening = weatherAperture(d, 0.0);
#ifdef RIBS_DROWN_SKY
  // A second, small rent under the deck, beyond the last two hooks. Only the cloud edges read through it.
  float lean = (d.y - 0.191) - 0.24 * (d.x - 0.259);
  float rent = smoothstep(0.972, 0.998, dot(d, vec3(0.259, 0.191, -0.947))) * (1.0 - smoothstep(0.012, 0.108, abs(lean)));
#endif
#ifdef RIBS_BORE_SKY
  // The lit edge is a tear above the blades, not a bank of white over the whole gate.
  float broad = opening;
  vec2 across = vec2(-uSkyBreak.z, uSkyBreak.x);
  float below = smoothstep(0.006, 0.108, uSkyBreak.y - d.y);
  float beside = smoothstep(0.038, 0.158, abs(dot(d.xz, across)));
  opening *= (1.0 - 0.89 * below) * (1.0 - 0.74 * beside);
#endif
  // Oblique sections through deep banks, rather than looking along a flat sheet at the horizon.
  vec3 a = cameraPosition + d * 8750.0;
  vec3 b = cameraPosition + d * 3900.0;
  vec2 deckAt = vec2(a.x + 0.21 * a.z, 1.21 * a.y - 0.12 * a.z) / 7800.0 - uCloudShade.xy;
  vec2 scudAt = vec2(b.x - 0.31 * b.z, 1.45 * b.y + 0.16 * b.z) / 6100.0 + vec2(0.42, 0.21) - uScud.x * vec2(0.0023, 0.0051);
#ifdef RIBS_DROWN_SKY
  vec2 tearAt = deckAt * vec2(3.4, 4.1) + vec2(0.12, 0.38);
  float tear = smoothstep(0.23, 0.69, textureLod(tCloudShade, tearAt, cloudMip(tearAt) + 0.65).g);
  opening = max(opening, rent * (0.49 + 0.26 * tear));
#endif
  vec4 deck = stormBank(deckAt, opening, 0.37, 5.1, smoothstep(0.04, 0.19, d.y));
  vec4 scud = stormBank(scudAt, opening, 0.51, 4.9, smoothstep(0.055, 0.19, d.y));
  vec3 high = skyCloud(d);
#ifdef RIBS_BORE_SKY
  high *= 1.0 - 0.53 * smoothstep(0.11, 0.61, broad * (1.0 - opening));
#endif
  float bright = smoothstep(0.065, 0.24, dot(high, vec3(0.25, 0.52, 0.23)));
  high *= mix(0.68, 1.42, opening);
  float glancing = smoothstep(0.012, 0.16, uSkyBreak.y);
  float gold = smoothstep(0.12, 0.26, uSkyBreak.y) * (1.0 - smoothstep(0.29, 0.35, uSkyBreak.y));
  vec3 rim = mix(vec3(1.04, 1.01, 0.94), vec3(1.52, 1.20, 0.72), gold);
#ifdef RIBS_DROWN_SKY
  rim = mix(rim, vec3(0.87, 1.0, 1.14), 0.84 * rent);
#endif
  high += rim * (opening * opening * (0.10 + 1.27 * bright) * glancing * smoothstep(0.015, 0.067, d.y));
  return mix(mix(high, deck.rgb, deck.a), scud.rgb, scud.a);
}
#endif

void main() {
  vec3 d = normalize(vDir);
#ifdef RIBS_STORM_LAYERS
  vec3 c = stormSky(d);
#ifdef RIBS_STORM_ENTRY
  c = mix(skyDome(d), c, uSkyTurn.w);
#endif
#else
  vec3 c = skyDome(d);
#endif
  // Beyond the last blades that are built, down the strait: the far pairs and the light at the end of them, a picture on the dome.
  float az = atan(d.x, -d.z);
  vec2 fu = vec2(0.5 + az / 0.41, 0.455 + asin(clamp(d.y, -1.0, 1.0)) / 0.2307);
  float on = smoothstep(0.25, 0.34, fu.x) * smoothstep(0.75, 0.66, fu.x) * smoothstep(0.44, 0.47, fu.y) * smoothstep(0.82, 0.6, fu.y);
  c = mix(c, texture2D(tFar, clamp(fu, 0.0, 1.0)).rgb * 1.1, on);
  gl_FragColor = vec4(rigOut(c), 1.0);
}`;

// What a frame has no use for is left out of the program by a name (shared/variant.ts). RIBS_LOOP: the card loop's second sheet of
// banks. RIBS_SOURCES: the columns of spray. RIBS_FOG: the opening's sea fog.
const VOLUME_FRAGMENT = /* glsl */ `
precision highp float;
uniform highp sampler2D tDepth;
uniform mat4 uInvProjection;
uniform mat4 uCameraWorld;
uniform vec4 uAir;
uniform vec3 uScatter;
uniform float uShowAir;
uniform float uShowCloud;
uniform int uSourceCount;
uniform vec4 uSourceA[${MAX_SOURCES}];
uniform vec4 uSourceB[${MAX_SOURCES}];
uniform vec4 uSourceC[${MAX_SOURCES}];
// The sea fog of the opening: fog in a metre at the water, the seconds the wind has carried it, and how far the breaking swell has blown it off its place (0 to 1).
uniform vec3 uFog;
// The feet it pools round: x, z, the radius of the foot.
uniform vec3 uFeet[${FOG_FEET.length}];
// The breaking swell: x, z, and the radius the burst keeps clear.
uniform vec3 uFogHole;
// The colony's shot: how many times thicker the haze stands past the colony's rock (0 elsewhere).
uniform float uFarAir;
uniform float uBoreEdge;
uniform vec3 uDrift;
${RIG_GLSL}

// The sea fog goes with the wind as water goes round a pile: the field is read in the coordinates of the flow itself (how far along the
// wind, and which streamline), so every lump of it bends round a blade's foot instead of passing through it. Before a foot and round it
// the fog pools; behind it, down the wind, it peels off in a tail that swings from side to side. x, y: the flow's coordinates; pool, tail: 0 to 1.
vec2 fogFlow(vec2 x, out float pool, out float tail) {
  const vec2 w = vec2(${glslFloat(WIND.to[0])}, ${glslFloat(WIND.to[1])});
  const vec2 n = vec2(${glslFloat(-WIND.to[1])}, ${glslFloat(WIND.to[0])});
  vec2 f = vec2(dot(x, w), dot(x, n));
  pool = 0.0;
  tail = 0.0;
  for (int i = 0; i < ${FOG_FEET.length}; i++) {
    vec2 d = x - uFeet[i].xy;
    float r = uFeet[i].z;
    float along = dot(d, w);
    float across = dot(d, n);
    float d2 = max(along * along + across * across, 0.6 * r * r);
    float k = r * r / d2;
    f += vec2(along, -across) * k;
    pool = max(pool, exp(-max(sqrt(d2) - r, 0.0) / (0.8 * r)));
    float lee = max(along, 0.0);
    float swing = across + 0.4 * r * sin(along / (1.6 * r) - 0.45 * uFog.y + 1.7 * float(i)) * smoothstep(0.0, 2.0 * r, along);
    float wide = r * (0.6 + lee / (6.0 * r));
    tail = max(tail, smoothstep(-0.2 * r, 1.3 * r, along) * exp(-swing * swing / (wide * wide)) * exp(-lee / (8.0 * r)));
  }
  return f;
}

// The fog at a place on the water: x fog in a metre at the water, y the height it thins over, metres. Its small eddies drag on the water
// and fall behind its big lumps, so the field works as it goes and no shape in it is kept. far is the length of the march's stride there:
// what is finer than the stride is left out.
vec2 fogAt(vec2 x, float far) {
  float pool;
  float tail;
  vec2 f = fogFlow(x, pool, tail);
  vec2 q = vec2(f.x - ${glslFloat(WIND.speed)} * uFog.y, f.y);
  // The level of the picture is named: read by the screen's own slope it would change from one block of pixels to the next.
  float level = clamp(log2(far / 2.5), 1.0, 9.0);
  float big = textureLod(tCloudShade, q / 1500.0 + 0.13, 1.0).r;
  float sheet = smoothstep(0.36, 0.7, big);
  float body = 0.16 * sheet + pool * (0.3 + 0.7 * sheet) + 1.2 * tail;
  if (body < 0.02) return vec2(0.0, 1.0);
  float mid = textureLod(tCloudShade, q / 430.0 + vec2(0.37, 0.61), level).g;
  float fine = textureLod(tCloudShade, vec2(q.x + ${glslFloat(WIND.speed * 0.4)} * uFog.y, q.y) / 150.0 + 0.29, level + 1.5).g;
  float lump = mix(mid, 0.5 * mid + 0.8 * fine - 0.15, smoothstep(240.0, 70.0, far));
  float torn = smoothstep(0.3, 0.72, lump);
  vec2 h = x - uFogHole.xy;
  float blown = 1.0 - exp(-dot(h, h) / (uFogHole.z * uFogHole.z));
  return vec2(uFog.x * body * (0.12 + 1.6 * torn * torn) * blown, (3.0 + 3.0 * pool + 5.0 * tail * (0.35 + 0.65 * mid)) * (0.6 + 0.7 * torn));
}

void viewRay(out vec3 ro, out vec3 rd, out float reach) {
  ivec2 pixel = 2 * ivec2(gl_FragCoord.xy);
  float depth = texelFetch(tDepth, pixel, 0).r;
  vec2 uv = (vec2(pixel) + 0.5) / vec2(textureSize(tDepth, 0));
  vec4 view = uInvProjection * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec3 world = (uCameraWorld * vec4(view.xyz / view.w, 1.0)).xyz;
  ro = uCameraWorld[3].xyz;
  rd = world - ro;
  reach = length(rd);
  rd /= reach;
  if (depth >= 1.0) reach = 30000.0;
}

// The depth of one layer of air along a stride: the layer is 1 in a metre at the sea and thins over h metres; the stride starts at the
// height y, runs t metres and climbs dy in a metre. Summed whole, not read at one height: a low layer has no level top and shows no slab,
// however long the stride.
float layerDepth(float y, float dy, float t, float h) {
  float ya = max(y, 0.0);
  float yb = max(y + dy * t, 0.0);
  float k = (yb - ya) / h;
  float ea = exp(-ya / h);
  return t * (abs(k) < 0.002 ? ea * (1.0 - 0.5 * k) : (ea - exp(-yb / h)) / k);
}
${VEILS_GLSL}
// For the columns of spray: the air in a metre at a height.
float thickness(float y) {
  float h = max(y, 0.0);
  return uAir.x * exp(-h / uAir.y) + uAir.z * exp(-h / uAir.w);
}

float erfLike(float x) {
  return sign(x) * sqrt(1.0 - exp(-1.2732 * x * x));
}

void main() {
  vec3 ro;
  vec3 rd;
  float reach;
  viewRay(ro, rd, reach);
  // The dome carries its own veil (domeTone): the air is summed only before what is built, and the dome, the far sea and the last blades
  // end in one colour with no line between them.
  bool open = reach >= 30000.0;
  float span = min(reach, 3600.0);
  // Every stride is a share of the way to what the ray meets, so the places the march reads go smoothly from pixel to pixel: it needs
  // no offset of its own, and one that differed from pixel to pixel laid the screen's weave over the mist at a blade's foot.
  float mu = max(dot(rd, uSunDir), 0.0);
  float mu2 = mu * mu;
  float phase = 0.45 + 0.6 * mu2 * mu2 + 0.8 * mu2 * mu2 * mu2 * mu2 * mu2 * mu2;
  vec3 ambient = uHaze * uScatter.x * uShowAir;
  // The air takes the sun's own warmth only toward the sun: across its light and away from it the mist is the sky's cool silver.
  vec3 sunAir = mix(vec3(0.82, 0.93, 1.06) * dot(uSunColour, vec3(0.3, 0.5, 0.2)), uSunColour, 0.3 * smoothstep(0.8, 0.98, mu));
  vec3 sunlit = sunAir * (uScatter.y * phase) * uShowCloud;
  if (uSkyTurn.w > 0.0) {
    float window = uSkyTurn.w * weatherAperture(rd, 1.0);
    ambient *= 1.0 - 0.13 * uSkyTurn.w + 0.10 * window;
    sunlit += uSunColour * (0.046 * window * uShowCloud);
  }
  vec3 sum = vec3(0.0);
  float trans = 1.0;
  float t0 = 0.0;
  if (!open) {
    for (int i = 0; i < ${STEPS}; i++) {
      float f = (float(i) + 1.0) / float(${STEPS});
      // Short strides at both ends: before the lens, and before what the ray meets, where the mist that lies round a foot is.
      float t1 = span * f * f * (3.0 - 2.0 * f);
      float dt = t1 - t0;
      float tm = 0.5 * (t0 + t1);
      vec3 p = ro + rd * tm;
      // Two airs. The haze stands as high as the blades and thins over uAir.y: by it each blade is fainter than the one before, to its
      // tip. The low mist lies on the wet floor and the water, uAir.w deep, in banks that go with the wind (a bank passes a blade in
      // some ten seconds): thick under a bank and taller there, nearly gone between two. Each is summed whole along the stride by its
      // own fall with height, so neither has a top that shows, and the bank is read at the level a stride can follow.
      float level = clamp(log2(dt) - 2.6, 3.5, 9.0);
      float banks = textureLod(tCloudShade, p.xz / 640.0 - uDrift.x * vec2(0.011, 0.019), level).r;
      // The gusts cross the strait faster than the banks go down it: where the two meet the mist stands up, and it works as it goes,
      // so no bank keeps its shape for longer than a few seconds.
      float gusts = textureLod(tCloudShade, p.xz / 410.0 + 0.37 - uDrift.x * vec2(0.049, 0.015), level).g;
      float bank = smoothstep(0.1, 0.42, banks * gusts);
      // uDrift: the seconds the banks stand at. In the card loop they go twice, a loop apart: the banks that leave thin as the ones
      // behind them come up (z their share), so mist goes down the strait all through the loop and its last frame meets its first.
#ifdef RIBS_LOOP
      if (uDrift.z > 0.0) {
        float banks2 = textureLod(tCloudShade, p.xz / 640.0 - uDrift.y * vec2(0.011, 0.019), level).r;
        float gusts2 = textureLod(tCloudShade, p.xz / 410.0 + 0.37 - uDrift.y * vec2(0.049, 0.015), level).g;
        bank = mix(bank, smoothstep(0.1, 0.42, banks2 * gusts2), uDrift.z);
      }
#endif
      // It pools where a blade's foot shuts the land's horizon, and the pool goes and comes with the banks that pass over it.
      vec4 land = landAt(p.xz);
      float foot = smoothstep(${glslFloat(AIR.poolFrom)}, ${glslFloat(AIR.poolTo)}, land.g) * (0.3 + 0.7 * bank);
      float y0 = ro.y + rd.y * t0;
      // Under the shut deck the air takes the storm's slate, in a gap it also takes the sun.
      float gap = deckShade(p, clamp(log2(dt) - 4.4, 1.0, 8.0));
      // What stands within a stone's throw keeps its blacks: the low mist is thin round the lens.
      float longAir = 1.0 + uFarAir * smoothstep(140.0, 460.0, tm);
      vec3 fill = ambient * (0.7 + 0.5 * gap);
      float lightThrough = 1.0;
#ifdef RIBS_COLONY_VEIL
      // The middle blade holds its dark planes. The final blades recede into successive banks, not one pale wall.
      float distanceAir = smoothstep(150.0, 470.0, tm);
      float middle = distanceAir * (1.0 - smoothstep(460.0, 730.0, tm));
      float back = smoothstep(490.0, 1060.0, tm);
      longAir = 1.0 + uFarAir * (0.34 * distanceAir + 0.27 * middle * bank + back * (0.65 + 0.58 * gusts));
      // Only the furthest rock approaches the sky's neutral veil; its slate edge does not sit on a blue matte.
      float recess = smoothstep(270.0, 970.0, reach);
      vec3 slate = dot(fill, vec3(0.25, 0.52, 0.23)) * (0.76 + 0.20 * bank) * vec3(0.98, 1.0, 1.025);
      fill = mix(fill, slate, (0.42 + 0.56 * back) * distanceAir * recess);
      // One bank lies between the ledges and the lit blade, another runs down the far aisle. The deck shuts the sun out of both.
      float along = ${glslFloat(COLONY.z)} - p.z + 0.21 * (p.x - ${glslFloat(COLONY.x)});
      float entry = smoothstep(88.0, 167.0, along);
      float flank = 1.0 - smoothstep(116.0, 331.0, abs(along - 292.0));
      float aisle = 1.0 - smoothstep(150.0, 586.0, abs(along - 862.0));
      float lifted = 0.72 + 0.60 * smoothstep(62.0, 202.0, p.y);
      float rain = entry * 13.6 * flank * (0.61 + 0.39 * bank) * lifted;
      float farScud = 6.9 * aisle * smoothstep(505.0, 705.0, along) * (0.67 + 0.33 * gusts);
      float sheet = rain + farScud;
      longAir += sheet;
      float shadow = sheet / longAir;
      float ivory = farScud / max(0.001, sheet);
      vec3 shut = dot(ambient, vec3(0.25, 0.52, 0.23)) * mix(0.24 + 0.13 * bank, 1.32, ivory) * vec3(0.96, 1.0, 1.065);
      fill = mix(fill, shut, shadow);
      lightThrough = 1.0 - mix(0.96, 0.52, ivory) * shadow;
#elif defined(RIBS_FEEDER_VEIL)
      // Weather above the flat only. The front has a dark underside; past it the scud takes more light from the sky.
      float across = -p.z - 545.0 + 0.18 * p.x;
      float over = smoothstep(15.0, 53.0, p.y);
      float first = smoothstep(12.0, 118.0, across) * (1.0 - smoothstep(184.0, 421.0, across));
      float beyond = smoothstep(320.0, 567.0, across) * (1.0 - smoothstep(870.0, 1530.0, across));
      float nearSheet = 8.4 * over * first * (0.65 + 0.35 * bank);
      float farSheet = 4.6 * over * beyond * (0.61 + 0.39 * gusts);
      float sheet = nearSheet + farSheet;
      longAir += sheet;
      float blend = sheet / longAir;
      float pale = farSheet / max(0.001, sheet);
      vec3 slate = dot(ambient, vec3(0.25, 0.52, 0.23)) * mix(0.26 + 0.22 * bank, 1.0, pale) * vec3(0.96, 1.0, 1.065);
      fill = mix(fill, slate, blend);
      lightThrough = 1.0 - mix(0.83, 0.56, pale) * blend;
#elif defined(RIBS_DROWN_VEIL)
      // A clear lane under the deck lets the nearer hooks stay solid. Beyond it, scud cuts obliquely between the distant pairs.
      float along = -p.z + 0.19 * (p.x - (${drownedX}));
      float lane = smoothstep(190.0, 420.0, along) * (1.0 - smoothstep(640.0, 1100.0, along));
      float across = (p.x - (${drownedX}) - 0.23 * along) / 165.0;
      float lee = exp2(-1.6 * across * across) * (1.0 - 0.40 * bank);
      longAir *= 1.0 - 0.83 * lane * lee;
      float beyond = smoothstep(826.0, 1110.0, along) * (1.0 - smoothstep(1550.0, 2290.0, along));
      float billow = beyond * (0.98 + 3.18 * smoothstep(0.13, 0.73, bank));
      longAir += billow;
      float silver = billow / longAir;
      vec3 skyScud = dot(fill, vec3(0.25, 0.52, 0.23)) * (0.84 + 0.43 * gusts) * vec3(0.98, 1.0, 1.055);
      fill = mix(fill, skyScud, silver);
      lightThrough = 1.0 - 0.61 * silver;
#elif defined(RIBS_BORE_VEIL)
      // The veils are behind the advancing front, not on the crest or between it and the lens.
      float behind = uBoreEdge - p.z;
      float wake = smoothstep(58.0, 190.0, behind);
      float crosswind = behind - 0.18 * p.x;
      float middle = 1.0 - smoothstep(78.0, 230.0, abs(crosswind - 300.0));
      float further = 1.0 - smoothstep(110.0, 330.0, abs(crosswind - 780.0));
      float belt = wake * (1.0 - smoothstep(34.0, 151.0 + 83.0 * further, p.y));
      float sheet = belt * (0.25 + (2.0 * middle + 5.0 * further) * smoothstep(0.13, 0.71, bank));
      longAir += sheet;
      float silver = smoothstep(0.83, 0.992, dot(rd, uSkyBreak)) * smoothstep(0.16, 1.7, sheet);
      fill *= mix(vec3(1.0), vec3(0.90, 0.97, 1.055), silver);
#endif
      float tau = uAir.x * longAir * layerDepth(y0, rd.y, dt, uAir.y)
        + uAir.z * (0.06 + 2.6 * bank * bank + ${glslFloat(AIR.pool)} * foot) * smoothstep(30.0, 380.0, tm) * layerDepth(y0, rd.y, dt, uAir.w * (0.4 + max(${glslFloat(AIR.bankHigh)} * bank * bank, ${glslFloat(AIR.poolHigh)} * foot)));
      float a = 1.0 - exp(-tau);
      // A stride longer than a blade's shadow is wide takes the shadows' mean, not the one it happens to stand in, which would lay the
      // screen's weave over the air; and the shadow on the ground under a stride is only part of the shade in the air over it.
      float lit = mix(sunBaked(p, land), 0.55, max(0.6, smoothstep(30.0, 140.0, dt))) * gap;
      sum += trans * a * (fill + sunlit * (lit * lightThrough));
      trans *= 1.0 - a;
      t0 = t1;
    }
    // Past the march the air goes on to what the ray meets: the sea's far edge and the last blades go into it whole.
    if (reach > span) {
      float y0 = ro.y + rd.y * span;
      float a = 1.0 - exp(-uAir.x * (1.0 + uFarAir) * layerDepth(y0, rd.y, reach - span, uAir.y) - uAir.z * 0.8 * layerDepth(y0, rd.y, reach - span, uAir.w));
      sum += trans * a * (ambient * 0.85 + sunlit * 0.3);
      trans *= 1.0 - a;
    }
  }

#if defined(RIBS_COLONY_VEIL) || defined(RIBS_BORE_VEIL)
  // The lifted banks are clipped at the same opaque depth the base air uses.
  localVeils(sum, trans, ro, rd, span, ambient, sunlit);
#endif

  // Spray and mist: each source is a soft column, lit by the sky and by the sun where the sun reaches its foot.
#ifdef RIBS_SOURCES
  for (int i = 0; i < ${MAX_SOURCES}; i++) {
    if (i >= uSourceCount) break;
    vec4 a = uSourceA[i];
    vec4 b = uSourceB[i];
    vec4 c = uSourceC[i];
    vec3 size = vec3(a.w * 1.4, 0.5 * b.y + 0.5 * a.w, a.w * 1.4);
    vec3 centre = a.xyz + vec3(b.z, 1.0, b.w) * (0.4 * b.y);
    vec3 o = (ro - centre) / size;
    vec3 dd = rd / size;
    float dl = length(dd);
    dd /= dl;
    float tm = -dot(o, dd);
    float miss = dot(o, o) - tm * tm;
    float tau = b.x * c.y * exp(-miss) * 0.886 * (erfLike(reach * dl - tm) - erfLike(-tm)) / dl;
    float cover = 1.0 - exp(-tau);
    // The air between the lens and the column dims it; the air behind it is hidden by it.
    float near = exp(-thickness(0.5 * (ro.y + centre.y)) * clamp(tm, 0.0, reach));
    vec3 light = (uHaze * 1.25 * uScatter.x + sunAir * (c.x * (0.07 + 0.5 * uScatter.y * phase))) * uShowAir;
    sum = sum * (1.0 - cover * near) + light * (cover * near);
    trans *= 1.0 - cover;
  }
#endif
  // The sea fog of the opening stands nearer than the haze: it is summed on its own, only while it is up. The march runs from the lens to
  // what the ray meets or to where it leaves the fog's height, in strides that lengthen with the distance; the fog's fall with height is
  // summed whole inside each stride, so it has no level top and no slab shows.
#ifdef RIBS_FOG
  if (uFog.x > 0.0) {
    float t0 = 15.0;
    float t1 = min(reach, 2600.0);
    if (rd.y > 0.0) t1 = min(t1, (45.0 - ro.y) / rd.y);
    else if (ro.y > 45.0) t0 = max(t0, (ro.y - 45.0) / -rd.y);
    if (t1 > t0) {
      vec3 fogSum = vec3(0.0);
      float fogTrans = 1.0;
      float ta = t0;
      for (int i = 0; i < ${FOG_STEPS}; i++) {
        float f = (float(i) + 1.0) / float(${FOG_STEPS});
        float tb = t0 + (t1 - t0) * f * (0.3 + 0.7 * f);
        float far = tb - ta;
        vec3 p = ro + rd * (0.5 * (ta + tb));
        vec2 fog = fogAt(p.xz, far);
        if (fog.x > 0.0) {
          float ya = max(ro.y + rd.y * ta, 0.0);
          float yb = max(ro.y + rd.y * tb, 0.0);
          float k = (yb - ya) / fog.y;
          float through = far * exp(-ya / fog.y) * (abs(k) < 0.001 ? 1.0 : (1.0 - exp(-k)) / k);
          float a = 1.0 - exp(-fog.x * through);
          if (a > 0.002) {
            // The shaft of low sun stands in the fog: what lies in it burns, what lies in a blade's shadow or under the shut cloud keeps the storm's slate.
            // The shadow of a blade is read at two places in the stride: read at one, a whole stride would stand lit or dark, a block in the fog.
            vec3 pa = ro + rd * mix(ta, tb, 0.22);
            vec3 pb = ro + rd * mix(ta, tb, 0.78);
            float gap = smoothstep(0.11, 0.31, cloudBreaks(p.xz - uSunDir.xz * (p.y / uSunDir.y)));
            float lit = 0.5 * (sunBaked(pa, landAt(pa.xz)) + sunBaked(pb, landAt(pb.xz)));
            // Deep in a lump the light is the fog's own grey; its top and its torn edges take the sky and the sun.
            float top = 0.45 + 0.55 * clamp(p.y / fog.y, 0.0, 1.0);
            fogSum += fogTrans * a * top * (uHaze * 0.62 + mix(sunAir, uSunColour, 0.5) * ((0.035 + 0.09 * phase) * (0.25 + 0.75 * lit) * gap)) * uShowAir;
            fogTrans *= 1.0 - a;
          }
        }
        ta = tb;
      }
      sum = fogSum + fogTrans * sum;
      trans *= fogTrans;
    }
  }
#endif
  gl_FragColor = vec4(sum * uScatter.z, trans);
}`;

/** How much thicker the air stands at the middle of the card loop than at its ends. */
const LOOP_MIST = 0.7;
/** How many times faster than in the film the banks go down the strait in the card loop. */
const LOOP_BANKS = 3;

export function create(ctx: Context): Piece {
  const picture = ctx.assets.texture('air/sky.jpg');
  picture.wrapS = THREE.MirroredRepeatWrapping;
  picture.wrapT = THREE.MirroredRepeatWrapping;
  picture.needsUpdate = true;
  (ctx.rig.uniforms.tDome as THREE.IUniform).value = picture;
  const sky = new THREE.ShaderMaterial({
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    uniforms: { ...ctx.rig.uniforms, tFar: { value: ctx.assets.texture('mat/far.jpg', { repeat: false }) } },
    side: THREE.BackSide,
    depthTest: false,
    depthFunc: THREE.LessDepth,
    depthWrite: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), sky);
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  ctx.scene.add(ctx.parts.built('sky', dome));

  const showAir = { value: 1 };
  const showCloud = { value: 1 };
  const sourceA: THREE.Vector4[] = [];
  const sourceB: THREE.Vector4[] = [];
  const sourceC: THREE.Vector4[] = [];
  for (let i = 0; i < MAX_SOURCES; i++) {
    sourceA.push(new THREE.Vector4());
    sourceB.push(new THREE.Vector4());
    sourceC.push(new THREE.Vector4());
  }
  const count = { value: 0 };
  // Staged for the opening shot only: sea fog pools round the feet of the near blades and peels off them down the wind; it thins as the lens comes in.
  const fog = new THREE.Vector3(0, 0, 0);
  const feet = FOG_FEET.map((name) => {
    const rib = ribByName(name);
    return new THREE.Vector3(rib.x, rib.z, 0.5 * (rib.a + rib.b) + (rib.flare ?? 0));
  });
  const fogHole = new THREE.Vector3(STRIKE.foot[0], STRIKE.foot[2], 2.4 * STRIKE.half);
  const farAir = { value: 0 };
  const boreEdge = { value: BORE_FRONT.gateZ };
  const driftAt = new THREE.Vector3(0, 0, 0);
  const openingShot = shotSpan('ribs-01');
  // Staged for the colony's shot only: the air itself stands thicker, so that the blade behind the colony's rock is a pale shape far off
  // and the roosts read against it. (It was a column of mist round that blade, which read as a flat card.)
  const colonyShot = shotSpan('ribs-03');
  const feedingShot = shotSpan('ribs-04');
  const drownedShot = shotSpan('ribs-05');
  const boreShot = shotSpan('ribs-06');
  const air = new THREE.Vector4(AIR.haze, AIR.high, AIR.mist, AIR.low);
  const volume = new THREE.ShaderMaterial({
    vertexShader: QUAD_VERTEX,
    fragmentShader: VOLUME_FRAGMENT,
    uniforms: {
      ...ctx.rig.uniforms,
      ...volumeUniforms(),
      // Haze in a metre at sea level and the height it thins over; spray haze in a metre at sea level and the height it hangs to.
      uAir: { value: air },
      // How much of the horizon's colour a metre of air gives back, how much of the sun, and the whole.
      uScatter: { value: new THREE.Vector3(0.8, 0.085, 1) },
      uShowAir: showAir,
      uShowCloud: showCloud,
      uFog: { value: fog },
      uFeet: { value: feet },
      uFogHole: { value: fogHole },
      uFarAir: farAir,
      uBoreEdge: boreEdge,
      uDrift: { value: driftAt },
      uSourceCount: count,
      uSourceA: { value: sourceA },
      uSourceB: { value: sourceB },
      uSourceC: { value: sourceC },
    },
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
    toneMapped: false,
  });
  ctx.parts.effect('air', 'built');
  ctx.parts.effect('cloud', 'built');

  return {
    volume,
    setTime: (seconds) => {
      const staged = stagedSeconds();
      const up = staged >= openingShot.from && staged < openingShot.to;
      const since = seconds - openingShot.from;
      // Whole through the first five seconds, gone by the twelfth: the lens comes in over it and the strait's own haze takes over.
      const fade = Math.min(1, Math.max(0, (12 - since) / 7));
      // Each burst of the breaking swell blows the fog off its foot, and it closes again slowly.
      const burst = Math.max(...STRIKE.times.map((_, n) => {
        const age = strikeAge(seconds, n as 0 | 1);
        return age < 0 ? 0 : Math.min(1, age / 0.6) * Math.max(0, 1 - age / (2 * STRIKE.hangs));
      }));
      fog.set(up ? FOG_THICK * fade * fade * (3 - 2 * fade) : 0, since, burst);
      fogHole.set(STRIKE.foot[0], STRIKE.foot[2], (2.4 + 1.2 * burst) * STRIKE.half);
      const thick = staged >= colonyShot.from && staged <= colonyShot.to;
      const bore = staged >= boreShot.from && staged < boreShot.to;
      // In the card loop the mist between the blades thickens once and thins again.
      const phase = loopPhase();
      const feeding = phase === null && staged >= feedingShot.from && staged < feedingShot.to;
      const drowned = phase === null && staged >= drownedShot.from && staged < drownedShot.to;
      const mist = phase === null ? 1 : 1 + LOOP_MIST * (1 - Math.cos(phase * Math.PI * 2)) * 0.5;
      farAir.value = thick ? AIR.colony - 1 : 0;
      boreEdge.value = BORE_FRONT.gateZ + (seconds - BORE) * BORE_FRONT.speed;
      if (phase === null) driftAt.set(seconds, 0, 0);
      else driftAt.set(T0 + LOOP_BANKS * config.deliver.cardLoop.seconds * phase, T0 + LOOP_BANKS * config.deliver.cardLoop.seconds * (phase - 1), phase);
      air.set(AIR.haze * mist, AIR.high, AIR.mist * mist, AIR.low);
      const steam = ctx.sources.steam;
      // In the card loop what travels one way stands where the loop's first frame has it.
      const run = loopPhase() === null ? seconds : staged;
      // The heaviest columns first: there is room for MAX_SOURCES of them.
      const list = steam.map((s, i) => ({ s, i })).sort((p, q) => q.s.strength * q.s.radius * q.s.radius - p.s.strength * p.s.radius * p.s.radius || p.i - q.i).map((p) => p.s);
      const n = Math.min(MAX_SOURCES, list.length);
      for (let i = 0; i < n; i++) {
        const s = list[i] as (typeof list)[number];
        const z = s.at[2] + (s.speed ?? 0) * (run - (s.since ?? 0));
        (sourceA[i] as THREE.Vector4).set(s.at[0], s.at[1], z, s.radius);
        (sourceB[i] as THREE.Vector4).set(s.strength, s.rise, s.lean?.[0] ?? 0, s.lean?.[1] ?? 0);
        const lit = ctx.rig.land.sun(s.at[0], z) * ctx.rig.cloudShade(s.at[0], z, seconds);
        (sourceC[i] as THREE.Vector4).set(lit, s.kind === 'spray' ? 0.045 : 0.02, 0, 0);
      }
      count.value = n;
      variant(volume, {
        RIBS_LOOP: driftAt.z > 0,
        RIBS_SOURCES: n > 0,
        RIBS_FOG: fog.x > 0,
        RIBS_COLONY_VEIL: thick,
        RIBS_FEEDER_VEIL: feeding,
        RIBS_DROWN_VEIL: drowned,
        RIBS_BORE_VEIL: bore,
      });
      const clearing = (ctx.rig.uniforms.uSkyTurn as THREE.IUniform<THREE.Vector4>).value.w;
      // The denser sky only shades uncovered pixels, before the transparent water and spray.
      sky.depthTest = clearing > 0;
      dome.renderOrder = clearing > 0 ? 8 : -10;
      variant(sky, {
        RIBS_LOOP: (ctx.rig.uniforms.uScud as THREE.IUniform<THREE.Vector3>).value.z > 0,
        RIBS_STORM_LAYERS: clearing > 0,
        RIBS_STORM_ENTRY: clearing > 0 && clearing < 1,
        RIBS_DROWN_SKY: drowned,
        RIBS_BORE_SKY: bore,
      });
    },
    solo: (part) => {
      showAir.value = part === 'ribs/cloud' ? 0 : 1;
      showCloud.value = part === 'ribs/air' ? 0 : 1;
    },
    dispose: () => {
      dome.geometry.dispose();
      sky.dispose();
      volume.dispose();
    },
  };
}
