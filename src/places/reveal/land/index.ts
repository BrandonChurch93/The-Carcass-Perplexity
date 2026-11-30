// The surface of the planet: the sea, the continent that is the body, the salt pan of the hips, the lake of the Eye and the lava of the Heart.
// One sheet at sea level draws all five from the Builder's four nested satellite maps (public/assets/reveal/maps): colour by level, and the
// relief of each level as a slope picture (assets-src/reveal/land/make_relief.py). Where a map is enlarged, the ground photographs under
// public/assets/reveal/mat are laid under it by world position. The light is the rig's: one sun, the air, the shade of the cloud.
import * as THREE from 'three';
import { FPS } from '../../../config';
import { AT, FILM_ASPECT, KM, LIVE_FROM, RISE_FIRST, X, Z, halfHeightAt, handoff, rise, startOffsetAt } from '../shared/anchors';
import type { Context, Piece } from '../shared/context';
import { NOISE_GLSL, RIG_GLSL, RIG_VERTEX } from '../shared/glsl';
import { WEATHER_GLSL } from '../shared/weather';
import { LEVELS, pairFor, type Level } from './levels';
import { OCEAN_GLSL, oceanUniforms } from './ocean';
import { GEOLOGY_GLSL } from './geology';
import { BODY_BIAS, BODY_CAST, BODY_FROM, BODY_COARSE, BODY_GROUND, BODY_LIGHT, BODY_PAN, BODY_PILE, BODY_PILE_END, BODY_PROVINCES, BODY_READ, BODY_SURF, BODY_UNIFORMS, BODY_VENTS, BODY_WET } from './body';

// The window of the first approved picture in the master (references/approved/7-reveal/pullback.json): the bed map covers it.
const BED = { x: 1126.18, y: 1498.28, w: 293.34, h: 165.09 };
// The window of the map of the basins (land/basins.png) in the master: that of the second approved picture.
const BASINS = { x: 737.71, y: 1279.65, w: 1070.28, h: 602.35 };
// Footprint of the local facies bake in master pixels (land/body/make_provinces.py).
const PROVINCES = { x: 1480, y: 1000, w: 1190, h: 830 };
// The feeder of the lake, traced on that picture from its head in the valley to its mouth on the upper left shore: master px.
const FEEDER: [number, number][] = [[1224.0, 1440.0], [1226.8, 1468.5], [1221.0, 1484.0], [1218.81, 1498.28], [1220.92, 1508.81], [1224.25, 1518.81], [1229.87, 1524.95], [1233.2, 1532.14], [1234.95, 1542.32], [1235.3, 1550.91], [1233.55, 1558.81], [1233.9, 1562.4]];

// How strongly the relief of the body is lit from orbit (1 is the old maps' strength), how far its ranges throw their shadows, and
// how much of the old maps' coarser reading from orbit is taken off for the body's pictures.
const BODY_RELIEF = Number(import.meta.env.VITE_BODY_RELIEF ?? 1.6);
const BODY_SHADOW = Number(import.meta.env.VITE_BODY_SHADOW ?? 1.0);
const BODY_FINE = Number(import.meta.env.VITE_BODY_FINE ?? 0.7);
const BODY_NIGHT = Number(import.meta.env.VITE_BODY_NIGHT ?? 0.024);

export const PARTS = ['sea', 'continent', 'salt', 'lake', 'lava'] as const;

const FRAGMENT = /* glsl */ `
${RIG_GLSL}
${NOISE_GLSL}
${WEATHER_GLSL}
${GEOLOGY_GLSL}
uniform sampler2D uMapWide;
uniform sampler2D uReliefWide;
uniform vec4 uRectWide;
uniform sampler2D uMapClose;
uniform sampler2D uReliefClose;
uniform vec4 uRectClose;
uniform float uClose;
// The baked fields (assets-src/reveal/land/make_bake.py): the signed distance to the shore; and the horizon toward the day's sun
// (red) with the open sky (green).
uniform sampler2D uShoreWide;
uniform sampler2D uShoreClose;
uniform sampler2D uLightWide;
uniform sampler2D uLightClose;
uniform sampler2D uTalusWide;
uniform sampler2D uTalusClose;
uniform vec2 uTalusCradle;
// Km of one texel of the wide and of the close shore picture.
uniform vec2 uBakeKm;
${BODY_UNIFORMS}
// Km of one texel of the wide map, of the close map, and of the widest.
uniform vec3 uTexelKm;
uniform sampler2D uMatRange;
uniform sampler2D uMatPlain;
uniform sampler2D uMatBadland;
uniform sampler2D uMatShelf;
uniform sampler2D uMatRangeNh;
uniform sampler2D uMatGlitter;
uniform sampler2D uMatLakewater;
uniform sampler2D uBed;
uniform sampler2D uBathymetry;
uniform vec4 uBedRect;
uniform float uBedKm;
uniform sampler2D uBasins;
uniform vec4 uBasinsRect;
uniform float uBasinsKm;
uniform float uOnly;
uniform vec3 uHandWater;
uniform vec2 uHand;
uniform vec2 uLake;
uniform vec2 uLakeSize;
uniform vec2 uLakeMid;
uniform vec2 uLava;
uniform vec2 uThroat;
uniform vec2 uSalt;
uniform vec2 uGlint;
varying vec3 vWorld;

// The deep sea under the sky of this planet: what comes back from the water itself, as a reflectance.
const vec3 DEEP = vec3(0.0022, 0.0065, 0.0135);
// The dearer land: false lays no ground photograph under an enlarged map (both costs in HANDOVER.md).
const bool GROUND_DETAIL = true;
// The height of the highest ground, km, as the shadows of dusk are thrown: drawn taller than it stands, as relief is on a map.
const float RELIEF_KM = 16.0;
// How much taller than that the land throws its day shadows, so a range is read as a range from orbit.
const float RELIEF_DRAWN = 1.5;
// How tall the relief of a ground photograph stands, as a share of its width.
const float TILE_RELIEF = 0.085;
// (How much of the rib ranges the low country buries below the top of the rise. Off: it read as a wash, away from the approved pictures.)
const float RIB_BURIAL = 0.0;
// The lesser vents: x and z from the Heart, km, and their size beside it.
const vec3 VENTS[6] = vec3[6](vec3(-42.0, -98.0, 0.5), vec3(76.0, -33.0, 0.55), vec3(170.0, -66.0, 0.45), vec3(124.0, 24.0, 0.4), vec3(-52.0, 50.0, 0.45), vec3(43.0, 79.0, 0.4));

const vec2 FEED[12] = vec2[12](${FEEDER.map(([x, y]) => `vec2(${X(x).toFixed(2)}, ${Z(y).toFixed(2)})`).join(', ')});

// Km from the shore out of the bake's red: over 0 on land, under it on water.
float shoreKm(float r, float texelKm) {
  float d = 2.0 * (r - 0.5);
  return sign(d) * d * d * 160.0 * texelKm;
}

float inside(vec2 uv, float edge) {
  vec2 m = min(uv, 1.0 - uv);
  return smoothstep(0.0, edge, min(m.x, m.y));
}

// Cracks: bright along the lines where two cells of the crust meet.
float cracks(vec2 p) {
  vec2 q = p + 0.9 * vec2(vnoise(p * 0.7 + 3.1), vnoise(p * 0.7 - 7.3));
  float a = abs(vnoise(q) - 0.5) * 2.0;
  float b = abs(vnoise(q * 2.3 + 11.0) - 0.5) * 2.0;
  return max(1.0 - smoothstep(0.0, 0.16, a), 0.6 * (1.0 - smoothstep(0.0, 0.12, b)));
}

// The screen derivatives of the ground, taken once at the top of main, before any branch. Every map and tile is read with them
// (textureGrad), never with the level the renderer would find for itself inside a branch: that level depends on the neighbours
// of a pixel, and a neighbour that did not take the branch holds no coordinate.
vec2 groundDx;
vec2 groundDy;
vec2 wideDx;
vec2 wideDy;
vec2 closeDx;
vec2 closeDy;
// (The level of a map at which one of its texels is a pixel, less the logarithm of its width: set once at the top of main.)
float wideLevel = 0.0;
float closeLevel = 0.0;
float groundLevel = 0.0;
vec4 readWide(sampler2D t, vec2 uv, float bias) {
  return textureLod(t, uv, wideLevel + log2(float(textureSize(t, 0).x)) + bias);
}
vec4 readClose(sampler2D t, vec2 uv, float bias) {
  return textureLod(t, uv, closeLevel + log2(float(textureSize(t, 0).x)) + bias);
}
vec4 readTile(sampler2D t, vec2 uv, float perKm, float bias) {
  return textureLod(t, uv, groundLevel + log2(perKm * float(textureSize(t, 0).x)) + bias);
}

${OCEAN_GLSL}
void main() {
  // The country is not laid out with a ruler: the maps are read through a bend of the ground itself, at three sizes, so no two
  // ranges keep one spacing or one line, no shore is a circle, and no rib is the twin of the next. (None in the country round the
  // lake that the first approved picture holds: there the maps lie as they were drawn, lake, feeder and pools in their places. It
  // comes in over a wide band beyond, so no ridge has a kink where it starts.)
  vec2 real = vWorld.xz;
  vec2 bendA = vec2(sin(real.y / 173.0 + 1.3) + 0.6 * sin(real.x / 97.0 + real.y / 211.0), sin(real.x / 151.0 + 4.1) + 0.6 * sin(real.y / 83.0 - real.x / 239.0 + 2.0));
  vec2 bendB = vec2(sin(real.y / 41.0 + real.x / 67.0 + 0.7), sin(real.x / 37.0 - real.y / 59.0 + 3.3));
  // (The smallest bend is under a pixel from orbit and is left out there.)
  vec2 bendC = uViewKm < 900.0 ? vec2(sin(real.y / 11.3 + real.x / 23.0 + 5.1), sin(real.x / 9.7 - real.y / 19.0 + 0.4)) : vec2(0.0);
  vec2 xz = real + (14.0 * bendA + 5.0 * bendB + 1.3 * bendC) * smoothstep(2.8, 9.0, length((real - uLakeMid) / uLakeSize));
  // (And each range is of its own kind: one worn smooth, one deeply cut, one dark, one pale, one under snow.)
  vec3 kind = vec3(0.5);
  vec3 view = normalize(cameraPosition - vWorld);
  groundDx = dFdx(xz);
  groundDy = dFdy(xz);
  wideDx = groundDx * uRectWide.zw;
  wideDy = groundDy * uRectWide.zw;
  closeDx = groundDx * uRectClose.zw;
  closeDy = groundDy * uRectClose.zw;
  float pixelKm = max(abs(groundDx.x) + abs(groundDy.x), abs(groundDx.y) + abs(groundDy.y));
  // (The maps' texels are square on the ground: a map's rows are fewer than its columns as its rectangle is lower than wide.)
  groundLevel = 0.5 * log2(max(max(dot(groundDx, groundDx), dot(groundDy, groundDy)), 1e-12));
  wideLevel = groundLevel + log2(uRectWide.z);
  closeLevel = groundLevel + log2(uRectClose.z);

  // ---- the maps: the colour of the ground, and its relief (slope in red and green, height in blue) ----
  vec2 uvWide = (xz - uRectWide.xy) * uRectWide.zw;
  vec2 uvClose = (xz - uRectClose.xy) * uRectClose.zw;
  float inWide = inside(uvWide, 0.04);
  float inClose = inside(uvClose, 0.1) * uClose;
  // (From orbit a texel of the wide map is about a pixel, and its grain sparkled from pixel to pixel: there the maps are read a
  // little coarser, at the size the picture can hold.)
  float orbitBias = 0.6 * smoothstep(700.0, 1300.0, uViewKm);
${BODY_BIAS}
  vec3 ground = readWide(uMapWide, clamp(uvWide, 0.0, 1.0), orbitBias).rgb;
  vec3 relief = readWide(uReliefWide, clamp(uvWide, 0.0, 1.0), orbitBias).rgb;
  // (Below 100 km the baked light, the surf, the shelf and the places are not in the picture: they are not read.)
  bool high = uViewKm > 100.0;
  vec3 bake = vec3(0.0, 0.5, 0.0);
  // (Where the close map covers the ground whole, the wide one's light and coast are not read.)
  // (From orbit the baked horizon is read a level coarser than the country: the shadows keep a soft edge, the rock its grain.)
  if (high && inClose < 1.0) bake = readWide(uLightWide, clamp(uvWide, 0.0, 1.0), 2.0 * orbitBias).rgb;
${BODY_READ}
  float coastKm = 0.0;
  // (Where the bed map of the lake rules whole, the shore is its own and the baked shores are not read: the map's own water
  // says land or not until the bed is laid.)
  vec2 uvBed = (xz - uBedRect.xy) * uBedRect.zw;
  float inBed = inside(uvBed, 0.03) * (1.0 - smoothstep(1.53, 1.6, uvBed.x + 0.9 * uvBed.y));
  bool bedRules = inBed >= 1.0;
  if (inClose < 1.0 && !bedRules) coastKm = shoreKm(readWide(uShoreWide, clamp(uvWide, 0.0, 1.0), 0.0).r, uBakeKm.x);
  float texel = uTexelKm.x;
  if (inWide < 1.0) {
    // Past the edge of the wide map lies the open sea.
    ground = mix(vec3(0.0, 0.004, 0.009), ground, inWide);
    relief = mix(vec3(0.5, 0.5, 0.0), relief, inWide);
    bake = mix(vec3(0.0, 0.5, 0.0), bake, inWide);
    coastKm = mix(-160.0 * uBakeKm.x, coastKm, inWide);
  }
  if (inClose > 0.0) {
    if (!bedRules) coastKm = mix(coastKm, shoreKm(readClose(uShoreClose, clamp(uvClose, 0.0, 1.0), 0.0).r, uBakeKm.y), inClose);
    if (high) bake = mix(bake, readClose(uLightClose, clamp(uvClose, 0.0, 1.0), 0.0).rgb, inClose);
    ground = mix(ground, readClose(uMapClose, clamp(uvClose, 0.0, 1.0), 0.0).rgb, inClose);
    relief = mix(relief, readClose(uReliefClose, clamp(uvClose, 0.0, 1.0), 0.0).rgb, inClose);
    texel = mix(texel, uTexelKm.y, inClose);
  }
  // (Whole provinces are worn smooth: old fans and plains with no ridge in them. There the map is read drawn together, colour and
  // relief alike, so only the broad form of the country is left, and the coast keeps its own line.)
  float worn = 0.0;
  // (The country drawn together, relief and colour: read once, for the worn provinces, the air and the height of the country at large.)
  vec3 coarse = readWide(uReliefWide, clamp(uvWide, 0.0, 1.0), 4.5).rgb;
  vec3 coarseGround = readWide(uMapWide, clamp(uvWide, 0.0, 1.0), 4.5).rgb;
${BODY_COARSE}
  if (inWide > 0.0 && uViewKm > 46.0 && uViewKm < 900.0) {
    float wornAt = 0.5 + 0.5 * sin(xz.x / 231.0 + 1.1 + 1.5 * sin(xz.y / 173.0 + 0.6)) * sin(xz.y / 197.0 + 2.9 + 1.2 * sin(xz.x / 311.0));
    float open = smoothstep(46.0, 90.0, uViewKm) * inWide * smoothstep(0.6, 1.5, length((real - uLakeMid) / uLakeSize));
    if (open > 0.0) {
      // (The red plains are the flattest of them: old lava, level, with pits in it.)
      float red = smoothstep(0.3, 0.6, (coarseGround.r - coarseGround.b) / max(dot(coarseGround, vec3(0.3, 0.55, 0.15)), 0.02));
      // (And in some provinces the high ground too: broad smooth uplands, no fluting on them, beside ranges cut sharp.)
      float upland = smoothstep(0.5, 0.66, 0.5 + 0.5 * sin(xz.x / 277.0 + 4.0 + 1.6 * sin(xz.y / 211.0 + 1.3)) * sin(xz.y / 163.0 + 0.7 + 1.3 * sin(xz.x / 349.0)));
      worn = open * max(0.8 * smoothstep(0.42, 0.6, wornAt), 0.9 * red) * smoothstep(0.3, 0.36, coarse.b) * (1.0 - smoothstep(0.5 + 0.22 * upland, 0.75 + 0.2 * upland, coarse.b));
      relief = mix(relief, vec3(0.5 + 2.2 * (coarse.rg - 0.5), coarse.b), worn);
      ground = mix(ground, coarseGround, 0.9 * worn);
    }
  }
  // Between the ground and orbit the country is seen through air: the map's own hard light and dark, crest by crest, is drawn
  // toward the light of the country round it, so a range is one soft pale body with fine lines in it and no etched thing.
  float soften = mix(0.04, 0.86, smoothstep(90.0, 240.0, uViewKm)) * smoothstep(30.0, 60.0, uViewKm) * (1.0 - smoothstep(450.0, 900.0, uViewKm)) * inWide;
  if (soften > 0.0) {
    vec3 around = coarseGround;
    if (inClose > 0.0) around = mix(around, readClose(uMapClose, clamp(uvClose, 0.0, 1.0), 4.5).rgb, inClose);
    ground *= pow(max(dot(around, vec3(0.3, 0.55, 0.15)), 0.01) / max(dot(ground, vec3(0.3, 0.55, 0.15)), 0.01), soften);
  }
  // Blue of the relief: over 0.3 the height of the land, under 0.25 water and how shallow it is.
  // The shore is a line: the distance to it is read, so it stays fine however far the map is enlarged, and the rivers with it.
  // The strait of the Ribs: the sea stands in the valley under the spine here and runs up between the ribs, so their arches stand
  // with their feet in it and the surf breaks along them.
  vec2 fromStrait = (xz - vec2(${X(AT.strait.x).toFixed(1)}, ${Z(AT.strait.y).toFixed(1)})) / vec2(200.0, 85.0);
  float strait = exp(-dot(fromStrait, fromStrait)) * smoothstep(100.0, 200.0, uViewKm);
  if (strait > 0.002) {
    coastKm -= 7.0 * strait * (0.15 + 1.5 * vnoise(xz / 46.0 + 3.0)) * (0.7 + 0.6 * vnoise(xz / 9.0 + 1.0));
    // (It fills the low ground: where the country lies in a hollow the water stands, and its shore is the foot of the slopes.)
    coastKm = min(coastKm, mix(coastKm, (relief.b - 0.36 - 0.09 * strait) * 260.0 + (bake.g - 0.45) * 12.0, smoothstep(0.08, 0.3, strait)));
  }
  if (bedRules) coastKm = relief.b > 0.275 ? 6.0 : -6.0;
  float shoreEdge = max(0.75 * pixelKm, 0.02);
  // (A river is water the bake drew where the map has land. Where the bake is coarser than the picture a river's bank is taken
  // soft over most of a texel of it, so a thin stream thins away and is never a row of dashes.)
  float riverBed = smoothstep(0.3, 0.34, relief.b) * step(-12.0, coastKm) * (1.0 - smoothstep(0.08, 0.3, strait));
  if (riverBed > 0.0) shoreEdge = mix(shoreEdge, max(shoreEdge, 0.7 * mix(uBakeKm.x, uBakeKm.y, inClose)), riverBed);
  float land = smoothstep(-shoreEdge, shoreEdge, coastKm);
  // (The waters the land shuts in are lakes: no surf on them and no pale shelf.)
  float shut = smoothstep(0.3, 0.7, bake.b);
  // (Where a river has built its delta out into the water the map has no ground to show: silt, and green on the older part of it.)
  float built = land * (1.0 - smoothstep(0.24, 0.31, relief.b));
  if (built > 0.0) ground = mix(ground, mix(vec3(0.2, 0.19, 0.1), vec3(0.42, 0.36, 0.22), smoothstep(0.35, 0.65, vnoise(xz / 6.0 + 2.0))), built);
  float river = (1.0 - land) * riverBed;
  float drowned = 0.0;
  float height = clamp((relief.b - 0.3) / 0.7, 0.0, 1.0);
  // (The height of the country at large, its valleys and crests drawn together: what says range or lowland.)
  float broadB = coarse.b;
  float broad = clamp((mix(0.0, broadB, inWide) - 0.3) / 0.7, 0.0, 1.0);
  float shallow = clamp(relief.b / 0.25, 0.0, 1.0) * (1.0 - land);
  // West and south of the skull the map's low islands are under the sea: open deep water there, as the picture has it, and the
  // pale of the skull stands out of it alone. (The sea stands higher the farther out: so the coast it leaves follows the land.)
  vec2 fromSkull = (xz - vec2(${X(1350).toFixed(1)}, ${Z(1566).toFixed(1)})) / vec2(${(330 * KM).toFixed(1)}, ${(270 * KM).toFixed(1)});
  // (North of the skull the limit of that sea is a straight line, and it showed: as a ruled coast off the far shoulder and as an
  // edge in open water. There it is bent into bays and headlands, and far out to the north it is let go.)
  float ragged = 0.0;
  if (xz.y < ${Z(1330).toFixed(1)} && abs(xz.x - ${X(1700).toFixed(1)}) < 480.0) ragged = smoothstep(0.0, 250.0, ${Z(1330).toFixed(1)} - xz.y) * (300.0 * (vnoise(xz / 260.0 + 3.0) - 0.5) + 120.0 * (vnoise(xz / 80.0 + 11.0) - 0.5));
  float west = uViewKm > 50.0 && xz.x < ${X(2700).toFixed(1)} ? westSea(xz + vec2(ragged, 0.0) + 150.0 * (readTile(uCloudTile, xz / 900.0 + 0.3, 1.0 / 900.0, 5.0).rg - 0.5)) * smoothstep(50.0, 120.0, uViewKm) : 0.0;
  if (west > 0.0 && xz.y < ${Z(900).toFixed(1)}) west *= 1.0 - smoothstep(-900.0, -150.0, xz.x - ragged - ${X(1700).toFixed(1)}) * smoothstep(0.0, 250.0, ${Z(900).toFixed(1)} - xz.y);
  float shelf = 0.0;
  if (west > 0.0) {
    float stand = 0.3 * height + broad;
    // (Only the lowest of it: the higher ground is left as islands off the coast, each with its own shore.)
    float flood = 1.0 - smoothstep(0.55 * west - 0.1, 0.55 * west - 0.04, stand);
    drowned = flood;
    coastKm = mix(coastKm, min(coastKm, -45.0 * west), flood);
    land *= 1.0 - flood;
    river *= 1.0 - flood;
    // (The drowned ground shows as a soft shelf under the water near the body, and is gone farther out: no line round it.)
    shallow *= 1.0 - 0.94 * west;
    shelf = flood * (1.0 - smoothstep(0.0, 0.7, west)) * smoothstep(-1.2, 0.0, stand - 3.0 * west);
  }
  // The stream of the Eye: it leaves the lake through the gap in its rim at the upper left and winds away up the valley.
  vec2 fromLake = (xz - uLakeMid) / uLakeSize;
  float lakeFar = length(fromLake);
  float stream = 0.0;
  // The lake and the pools beside it have their shore from the bed map: a signed distance, km, traced where the approved picture
  // has water. (The arm of the sea at the lower right of that window is the maps' own.)
  float shoreR = lakeFar;
  // (Four noises of the lake country, each used by all that is broken there: shores, shoals, sand, the depth of the water.)
  float nWide = vnoise(xz / 17.0 + 3.0);
  float nBay = vnoise(xz / 7.1 + 11.0);
  float nMid = vnoise(xz / 2.9 + 5.0);
  float nFine = vnoise(xz / 0.9 + 5.0);
  vec3 bedMap = vec3(1.0, 0.0, 0.0);
  float bedKm = 40.0;
  float stain = 0.0;
  if (inBed > 0.0) {
    bedMap = textureLod(uBed, clamp(uvBed, 0.0, 1.0), groundLevel + log2(uBedRect.z * float(textureSize(uBed, 0).x))).rgb;
    // (Finer than the map holds, the shore is notched by the ground itself.)
    bedKm = shoreKm(bedMap.r, uBedKm);
    if (abs(bedKm) < 16.0) {
      // (Under the east wall, where the picture's shore is one smooth line, it is broken into coves and spurs of fallen rock.)
      float east = smoothstep(-0.25, 0.5, fromLake.x) * (1.0 - smoothstep(1.3, 1.6, lakeFar)) * (1.0 - smoothstep(8.0, 16.0, abs(bedKm)));
      if (east > 0.0) bedKm += east * (13.0 * (nWide - 0.5) + 8.0 * (nBay - 0.5));
      // (The fine notches of a shore are worked only near it: farther off they move nothing that is seen.)
      float fine = 1.0 - smoothstep(1.8, 2.6, abs(bedKm));
      if (fine > 0.0) {
        bedKm += fine * (0.16 * (vnoise(xz * 1.3 + 8.0) - 0.5) + 0.07 * (vnoise(xz * 4.1 + 1.0) - 0.5));
        if (east > 0.0) bedKm += fine * east * (2.4 * (nMid - 0.5) + 0.6 * (nFine - 0.5));
      }
    }
    float keep = smoothstep(-shoreEdge, shoreEdge, bedKm);
    // (The map's own picture of a water's margin, where it lies outside this shore, is dry ground: its blue is taken to sand.)
    float mapLum = dot(ground, vec3(0.3, 0.55, 0.15));
    // (Where the map has open water under what is now a spur of the shore, it has no ground to give: sand as light as the rim's, with grain in it.)
    float sandLum = max(mapLum, keep > 0.0 && mapLum < 0.22 ? 0.21 + 0.1 * nMid + 0.06 * nFine : 0.0);
    ground = mix(ground, vec3(0.33, 0.27, 0.19) * (0.45 + 1.6 * sandLum), max(smoothstep(0.0, 0.22, (ground.b - ground.r) / max(mapLum, 0.02)), (1.0 - smoothstep(0.07, 0.16, mapLum)) * (1.0 - smoothstep(1.2, 1.5, lakeFar))) * keep * inBed * (1.0 - smoothstep(6.0, 16.0, bedKm)));
    // (And the silt of the shallows does not stop at the water: it stains the rock of the shore, far in one reach and hardly in the next.)
#ifdef NEAR
    if (bedKm > -0.5 && bedKm < 4.6 && uViewKm < 600.0) {
      float stainKm = (0.3 + 4.2 * vnoise(xz * 0.31 + 9.0) * vnoise(xz * 0.83 + 27.0)) * smoothstep(0.12, 0.5, bedMap.g);
      stain = (1.0 - smoothstep(0.1 * stainKm, stainKm, bedKm)) * keep * inBed * (0.4 + 0.6 * vnoise(xz * 3.3 + 2.0));
    }
#endif
    coastKm = mix(coastKm, bedKm, inBed);
    land = mix(land, keep, inBed);
    river *= 1.0 - inBed;
    shallow *= 1.0 - inBed;
    shut = max(shut, inBed);
    shoreR = mix(shoreR, 0.93 + bedKm / uLakeSize.x, inBed);
  }
  // The basins of the skull country: dark round pools where the second approved picture has them, each traced from it. They are
  // the lake's kind of water, shut in, and the relief maps hold a bowl for each. (From near the lake none is in the frame. uViewKm is half the height of the frame, km.)
  float isPool = 0.0;
  if (uViewKm > 52.0) {
    vec2 uvBasins = (xz - uBasinsRect.xy) * uBasinsRect.zw;
    float inBasins = inside(uvBasins, 0.02) * smoothstep(52.0, 63.0, uViewKm);
    if (inBasins > 0.0) {
      float poolKm = shoreKm(textureLod(uBasins, clamp(uvBasins, 0.0, 1.0), groundLevel + log2(uBasinsRect.z * float(textureSize(uBasins, 0).x))).r, uBasinsKm);
      if (abs(poolKm) < 4.0) poolKm += 1.1 * (nMid - 0.5) + 0.4 * (nFine - 0.5);
      poolKm = mix(40.0, poolKm, inBasins);
      if (poolKm < 6.0 && poolKm < bedKm) {
        float dry = smoothstep(-shoreEdge, shoreEdge, poolKm);
        float nearPool = 1.0 - smoothstep(3.0, 6.0, poolKm);
        land = min(land, dry);
        coastKm = min(coastKm, poolKm);
        river *= dry;
        shallow *= dry;
        shut = max(shut, 1.0 - dry);
        bedKm = poolKm;
        inBed = max(inBed, nearPool);
        isPool = 1.0;
      }
    }
  }
  // (The feeder: a traced line, bent a little by the ground, wide at its mouth and a thread at its head.)
#ifdef NEAR
  if (uViewKm < 420.0 && abs(xz.x - FEED[1].x) < 13.5 && xz.y > FEED[0].y - 6.0 && xz.y < FEED[11].y + 2.0) {
    vec2 at = xz + 0.9 * (vec2(vnoise(xz / 2.9 + 4.0), vnoise(xz / 2.9 + 17.0)) - 0.5) + 0.3 * (vec2(vnoise(xz / 0.8 + 9.0), vnoise(xz / 0.8 + 31.0)) - 0.5);
    float feedD = 1e3;
    float feedT = 0.0;
    for (int i = 0; i < 11; i++) {
      vec2 ab = FEED[i + 1] - FEED[i];
      float h = clamp(dot(at - FEED[i], ab) / dot(ab, ab), 0.0, 1.0);
      float d = length(at - FEED[i] - ab * h);
      if (d < feedD) { feedD = d; feedT = (float(i) + h) / 11.0; }
    }
    float wideness = mix(0.28, 0.8, smoothstep(0.1, 1.0, feedT)) * (0.75 + 0.5 * vnoise(vec2(feedT * 37.0, 3.0))) * smoothstep(0.0, 0.2, feedT);
    float edgeKm = max(pixelKm, 0.05);
    stream = (1.0 - smoothstep(wideness - edgeKm, wideness + edgeKm, feedD)) * smoothstep(-0.5, 0.4, bedKm);
    // (Its valley: the ground falls to it, darker and damp at its banks.)
    float banks = (1.0 - smoothstep(wideness, wideness + 4.5, feedD)) * smoothstep(0.0, 0.25, feedT);
    ground *= 1.0 - 0.28 * banks * land;
    land *= 1.0 - stream;
    shallow = mix(shallow, 0.5, stream);
  }
#endif
  // (North of the lake of the Eye a second crater holds water: a long dark lake, its shore uneven.)
  vec2 inUpper = (xz - uLakeMid - vec2(40.0, -146.0)) / vec2(50.0, 29.0);
  float upperR = 9.0;
  float upper = 0.0;
  if (dot(inUpper, inUpper) < 2.5) {
    upperR = length(inUpper) + 0.34 * (vnoise(xz / 11.0 + 4.0) - 0.5) + 0.62 * (vnoise(xz / 27.0 + 14.0) - 0.5);
    // (A bar of rock and scree crosses it aslant: two unlike waters, not one round one.)
    float bar = inUpper.x * 0.8 + inUpper.y * 0.6 - 0.12 + 0.3 * (vnoise(xz / 17.0 + 2.0) - 0.5);
    upperR += 0.8 * exp(-bar * bar / 0.03);
    upper = (1.0 - smoothstep(0.86, 0.98, upperR)) * smoothstep(120.0, 200.0, uViewKm);
    land *= 1.0 - upper;
    // (It is a lake as the others are: shut in, deep in its middle, its bed dark.)
    coastKm = mix(coastKm, min(coastKm, -(0.98 - upperR) * 29.0), upper);
    shut = max(shut, upper);
    shallow = mix(shallow, 0.0, upper);
  }
  // (The bay east of the lake is an arm of the sea over a drowned valley: shoal and pale green far out from its shores, deep only
  // in the channel, so it is no twin of the lake.)
  vec2 inBay = (xz - uLakeMid - vec2(195.0, 45.0)) / vec2(160.0, 100.0);
  if (dot(inBay, inBay) < 1.6) shallow = max(shallow, (1.0 - smoothstep(0.8, 1.25, length(inBay))) * (1.0 - land) * smoothstep(2.15, 2.5, lakeFar) * (1.0 - smoothstep(8.0, 30.0 + 60.0 * vnoise(xz / 27.0 + 5.0), -coastKm)));
  // (East and north of the skull the red country is old lava with its roof fallen in: pools stand in the pits of it, a few
  // kilometres to fifty across, each of its own size and outline, none in line.)
  vec2 fromPitted = (xz - uThroat - vec2(-40.0, -60.0)) / vec2(400.0, 430.0);
  float pittedAt = uViewKm > 120.0 && uViewKm < 1300.0 && land > 0.0 ? exp(-dot(fromPitted, fromPitted)) * smoothstep(0.95, 1.2, length(fromSkull)) : 0.0;
  float pitRim = 0.0;
  float pitDry = 0.0;
  if (pittedAt > 0.05) {
    vec3 bowl = collapseField(xz, pixelKm);
    float field = smoothstep(0.05, 0.55, pittedAt) * smoothstep(120.0, 220.0, uViewKm) * (1.0 - smoothstep(900.0, 1300.0, uViewKm)) * smoothstep(1.25, 1.6, lakeFar) * land;
    float damp = (1.0 - smoothstep(0.00, 0.09, height - broad)) * (1.0 - smoothstep(0.22, 0.34, broad));
    float pool = bowl.x * damp * field;
    pitRim = bowl.y * field;
    pitDry = bowl.x * (1.0 - damp) * field * (1.0 - smoothstep(0.22, 0.38, height));
    land *= 1.0 - pool;
    coastKm = mix(coastKm, min(coastKm, bowl.z), pool);
    shut = max(shut, pool);
    shallow = mix(shallow, 0.08 + 0.14 * nBay, pool);
  }
  if (land > 0.0) kind = 0.5 + 0.5 * vec3(
    sin(xz.x / 143.0 + 0.9 + 1.7 * sin(xz.y / 201.0)) * sin(xz.y / 117.0 + 2.2),
    sin(xz.x / 187.0 + 3.1) * sin(xz.y / 97.0 + 0.3 + 1.4 * sin(xz.x / 263.0)),
    sin(xz.x / 109.0 + 5.0 + 1.9 * sin(xz.y / 151.0)) * sin(xz.y / 171.0 + 4.4));
  vec2 slope = relief.rg * 2.0 - 1.0;
  // How many pixels of the frame one texel of the map covers: past one, the map is soft and the ground photographs carry the detail.
  float enlarged = texel / max(pixelKm, 1e-5);
  // (A worn province has lost the map's relief: the ground photographs give it its own, finer and of another kind.)
  // (And near the ground the photographs are laid wherever the camera looks: the map is soft at its own size.)
  // (From orbit the grain of the ground photographs is under a pixel: they are not read for the worn provinces there.)
  float detail = max(max(smoothstep(0.9, 2.0, enlarged), worn * (1.0 - smoothstep(560.0, 900.0, uViewKm))), 0.8 * (1.0 - smoothstep(110.0, 200.0, uViewKm)));

  // ---- the ground photographs under the map ----
  // Each is laid by world position at the size at which one of its texels is about a pixel, in octaves of its real size and cross-faded
  // between two octaves, each octave turned against the last, so no repeat shows and the detail keeps arriving as the eye rises.
  float lum = dot(ground, vec3(0.3, 0.55, 0.15));
  float tileLit = 1.0;
  if (GROUND_DETAIL && detail > 0.0) {
    float octave = log2(max(pixelKm * 1024.0 * 1.3 / 40.0, 0.25));
    float lower = floor(octave);
    float share = smoothstep(0.15, 0.85, octave - lower);
    float layA = 40.0 * exp2(lower);
    float layB = layA * 2.0;
    float odd = mod(lower, 2.0);
    mat2 turnA = odd < 0.5 ? mat2(0.8, 0.6, -0.6, 0.8) : mat2(-0.28, 0.96, -0.96, -0.28);
    mat2 turnB = odd < 0.5 ? mat2(-0.28, 0.96, -0.96, -0.28) : mat2(0.8, 0.6, -0.6, 0.8);
    vec2 pa = turnA * xz / layA + vec2(0.17, 0.52) * (lower + 3.0);
    vec2 pb = turnB * xz / layB + vec2(0.17, 0.52) * (lower + 4.0);
    if (land > 0.0) {
      // Bare rock on the pale high ground, braided plain on the dark low ground, canyon land where the map is dry and ochre.
      float dry = smoothstep(0.05, 0.3, (ground.r - ground.b) / max(lum, 0.02));
      float high = smoothstep(0.3, 0.6, height) * (1.0 - 0.6 * dry);
      vec3 ofRange = mix(readTile(uMatRange, pa, 1.0 / layA, 0.0).rgb, readTile(uMatRange, pb, 1.0 / layB, 0.0).rgb, share) / vec3(0.122, 0.126, 0.125);
      vec3 ofLow = mix(
        mix(readTile(uMatPlain, pa * 0.667, 0.667 / layA, 0.0).rgb, readTile(uMatPlain, pb * 0.667, 0.667 / layB, 0.0).rgb, share) / vec3(0.182, 0.157, 0.12),
        mix(readTile(uMatBadland, pa * 1.333, 1.333 / layA, 0.0).rgb, readTile(uMatBadland, pb * 1.333, 1.333 / layB, 0.0).rgb, share) / vec3(0.235, 0.199, 0.191),
        dry);
      vec3 country = clamp(mix(ofLow, ofRange, high), 0.35, 2.4);
      // (Only the light and dark of the photograph: the colour of the ground stays the map's.)
      float tone = dot(country, vec3(0.3, 0.55, 0.15));
      ground *= mix(vec3(1.0), mix(vec3(tone), country, 0.35), 0.88 * detail * land);
      vec3 nhA = readTile(uMatRangeNh, pa, 1.0 / layA, 0.0).rgb;
      vec3 nhB = readTile(uMatRangeNh, pb, 1.0 / layB, 0.0).rgb;
      vec2 a1 = nhA.rg * 2.0 - 1.0;
      vec2 a2 = nhB.rg * 2.0 - 1.0;
      // Near the ground the relief of the photographs is marched toward the sun: a ridge of it throws its shadow on the ground
      // behind it, and the edge of that shadow is the broken line of the ridge.
#ifdef NEAR
      float marched = 1.0 - smoothstep(100.0, 150.0, uViewKm);
      if (marched > 0.0) {
        // Southwest foreland deposits do not cast the range photograph's
        // relief. Mapped shadows are separate; keep tile contact on hard
        // faces only when the local and hill-scale normals agree.
        float contact = 1.0;
        if (uTime > 0.82) {
          float southwest = (1.0 - smoothstep(-0.76, -0.32, fromLake.x)) *
            smoothstep(0.16, 0.51, fromLake.y) * smoothstep(1.05, 1.33, lakeFar) *
            smoothstep(0.9, 4.2, coastKm) * smoothstep(0.82, 1.17, uTime);
          if (southwest > 0.0) {
            vec2 hill = coarse.rg * 2.0 - 1.0;
            float tilt = dot(slope, hill) / max(length(slope) * length(hill), 1e-4);
            float exposedRock = smoothstep(0.085, 0.26, length(hill)) *
              smoothstep(0.45, 0.88, tilt) * smoothstep(0.32, 0.56, height);
            contact = mix(1.0, 0.10 + 0.90 * exposedRock, southwest);
          }
        }
        vec2 sunWay = normalize(uSunDir.xz);
        float climb = uSunDir.y / max(length(uSunDir.xz), 1e-3) / TILE_RELIEF;
        vec2 wayA = turnA * sunWay;
        vec2 wayB = turnB * sunWay;
        float litA = 1.0;
        float litB = 1.0;
        for (int i = 0; i < 2; i++) {
          float reach = i == 0 ? 0.006 : 0.02;
          litA = min(litA, 1.0 - smoothstep(0.0, 0.06, contact * (readTile(uMatRangeNh, pa + wayA * reach, 1.0 / layA, 0.0).b - nhA.b) - reach * climb));
          litB = min(litB, 1.0 - smoothstep(0.0, 0.06, contact * (readTile(uMatRangeNh, pb + wayB * reach, 1.0 / layB, 0.0).b - nhB.b) - reach * climb));
        }
        tileLit = mix(1.0, mix(litA, litB, share), marched * detail * land * (0.5 + 0.5 * high));
      }
#endif
      vec2 small = mix(vec2(a1.x, a1.y) * turnA, vec2(a2.x, a2.y) * turnB, share);
      slope += small * mix(mix(1.15, 0.62, smoothstep(90.0, 150.0, uViewKm)), 1.5, smoothstep(150.0, 260.0, uViewKm) * (1.0 - smoothstep(600.0, 900.0, uViewKm))) * detail * land * (0.4 + 0.6 * high);
    } else {
      // Under shallow water: bars, channels and silt.
      vec3 ofShelf = mix(readTile(uMatShelf, pa * 0.5, 0.5 / layA, 0.0).rgb, readTile(uMatShelf, pb * 0.5, 0.5 / layB, 0.0).rgb, share) / vec3(0.055, 0.159, 0.148);
      ground *= mix(vec3(1.0), clamp(ofShelf, 0.4, 2.2), 0.6 * detail * smoothstep(0.05, 0.4, shallow));
    }
  }

  // (The country as the map has it, before this place's colour is laid on it: kept for the lowland seen from orbit.)
  vec3 natural = ground;

  // ---- the colour of this place: cold. The growth of the lowlands is dark slate and teal, the rock blue grey, the high crests the pale of old bone. ----
${BODY_PILE}
  lum = dot(ground, vec3(0.3, 0.55, 0.15));
  // (The red of the map itself, before this place's colour is laid on it: the brine of the pan.)
  float rawBrine = (ground.r - ground.g) / max(lum, 0.02);
  float growth = clamp((ground.g - max(ground.r, ground.b)) / max(lum, 0.02) * 4.0, 0.0, 1.0) * land;
  ground = mix(ground, lum * vec3(0.3, 0.7, 0.62), 0.4 * growth);
  ground = mix(ground, mix(vec3(lum), ground, 0.85) * mix(vec3(0.97, 1.0, 1.03), vec3(1.0), smoothstep(0.2, 0.5, height)), land);
  // Only near the top of the rise does the body come together: the great ranges stand pale as old bone, the country between them falls dark and cold.
  // Near the ground the country is warm tan under a soft light, its shade open.
  float near = (1.0 - smoothstep(110.0, 300.0, uViewKm)) * land;
  ground = mix(ground, pow(ground, vec3(0.72)) * 0.47 * mix(vec3(0.8, 0.92, 1.1), vec3(1.1, 0.97, 0.8), smoothstep(0.08, 0.34, lum)), 0.85 * near);
  // The rock of this country is grey, cold in its shade: the maps' warmth is taken down.
  ground = mix(ground, vec3(dot(ground, vec3(0.3, 0.55, 0.15))) * vec3(0.95, 1.0, 1.07), mix(0.3, mix(0.15, 0.75, smoothstep(0.2, 0.55, height)), smoothstep(110.0, 300.0, uViewKm)) * land * (1.0 - smoothstep(600.0, 1300.0, uViewKm)));
  // East of the skull, round the throat, the plain is rust red.
  vec2 fromThroat = (xz - uThroat - vec2(-60.0, -30.0)) / vec2(250.0, 300.0);
  float rust = exp(-dot(fromThroat, fromThroat)) * land * (1.0 - smoothstep(0.4, 0.7, height));
  ground = mix(ground, dot(ground, vec3(0.3, 0.55, 0.15)) * vec3(0.6, 0.27, 0.2), 0.9 * min(1.0, 1.4 * rust));
  // Between the ground and orbit the country is seen under a low sun through cold air: darker, its shade blue.
  float midway = smoothstep(90.0, 240.0, uViewKm) * (1.0 - smoothstep(700.0, 1300.0, uViewKm)) * land;
  // (The low country dark teal and green, the dry pans red brown, the pale kept for the crests and the bone.)
  float lowMid = (1.0 - smoothstep(0.26, 0.5, broad)) * (1.0 - smoothstep(0.38, 0.62, height));
  float dryPan = smoothstep(0.12, 0.4, (ground.r - ground.b) / max(lum, 0.02)) * smoothstep(0.0, 0.12, ground.r - ground.g) * lowMid;
  ground = mix(ground, lum * vec3(0.2, 0.52, 0.52), 0.8 * growth * midway);
  ground = mix(ground, lum * vec3(0.95, 0.4, 0.29), 0.8 * dryPan * midway);
  ground *= mix(vec3(1.0), mix(mix(vec3(0.36, 0.5, 0.6), vec3(0.7, 0.95, 1.1), smoothstep(240.0, 640.0, uViewKm)), vec3(0.6, 0.59, 0.57), 1.0 - lowMid), midway);
  ground = mix(ground, dot(ground, vec3(0.3, 0.55, 0.15)) * vec3(0.3, 1.15, 1.2), 0.8 * lowMid * midway * smoothstep(200.0, 480.0, uViewKm));
  ground = mix(ground, dot(ground, vec3(0.3, 0.55, 0.15)) * vec3(2.3, 0.85, 0.5), 0.7 * dryPan * midway);
  ground = mix(ground, dot(ground, vec3(0.3, 0.55, 0.15)) * vec3(2.4, 0.8, 0.5), 0.8 * min(1.0, 1.4 * rust) * midway);
  // (The bone is seen through air: its own light and dark drawn together, so it is one pale body cut by fine lines.)
  float boneLum = dot(ground, vec3(0.3, 0.55, 0.15));
  float crestMid = smoothstep(-0.03, 0.1, height - broad);
  ground *= mix(1.0, pow(max(boneLum, 0.01) / 0.3, -0.3) * mix(0.72, 0.95, crestMid), midway * (1.0 - lowMid));
  // (Its shade is brown, never grey: old bone, stained.)
  ground = mix(ground, dot(ground, vec3(0.3, 0.55, 0.15)) * vec3(0.96, 1.0, 1.08), 0.5 * midway * (1.0 - lowMid) * (1.0 - crestMid));
  // (From the height at which a range is seen whole its flanks are red brown, old stained bone, and only its crest is pale:
  // so the bones stand thin.)
  float flank = (1.0 - lowMid) * (1.0 - mix(crestMid, smoothstep(0.03, 0.17, height - broad), smoothstep(680.0, 1380.0, uViewKm))) * smoothstep(300.0, 600.0, uViewKm) * land;
  // (The skull keeps its pale whole, so its two sockets stand dark in it from any height.)
  flank *= smoothstep(0.7, 1.1, length(fromSkull));
  // From the height at which country is seen and no longer ground, the low country lies dark: wet, grown over, teal and slate.
  float wide = smoothstep(240.0, 640.0, uViewKm) * land;
  float lowness = (1.0 - smoothstep(0.12, 0.5, height)) * (1.0 - 0.85 * min(1.0, 1.4 * rust));
  // (And by value: the middle tones of the country fall away, the pale of the high ground stays.)
  ground *= mix(1.0, mix(0.6, 1.0, smoothstep(0.22, 0.55, lum)), wide);
  ground = mix(ground, lum * vec3(0.28, 0.62, 0.82), 0.7 * lowness * wide);
  ground *= mix(1.0, 0.5, lowness * wide);
  // The bones are ivory and tan, never chalk: the brightest of the map is taken down.
  ground *= mix(1.0, 0.74, smoothstep(0.4, 0.8, lum) * wide);
  slope *= mix(1.0, 0.55, lowness * wide);
  // (And even: from that height the low country is one dark body of growth, its small features gone into it.)
  ground = mix(ground, mix(vec3(0.011, 0.045, 0.06), vec3(0.02, 0.07, 0.078), smoothstep(680.0, 1380.0, uViewKm)) * (0.6 + 1.6 * lum), mix(0.5, 0.72, smoothstep(680.0, 1380.0, uViewKm)) * lowness * wide);
  // (Between the ranges the dark of the country is teal, never grey: wet ground under cold air.)
  float darkLum = dot(ground, vec3(0.3, 0.55, 0.15));
  float darkCountry = (1.0 - smoothstep(0.03, 0.13, darkLum)) * smoothstep(240.0, 520.0, uViewKm) * (1.0 - smoothstep(900.0, 1380.0, uViewKm)) * land * (1.0 - min(1.0, 1.4 * rust));
  ground = mix(ground, darkLum * vec3(0.3, 1.0, 1.3), 0.65 * darkCountry);
  float top = smoothstep(940.0, 1380.0, uViewKm) * land;
  float crest = smoothstep(0.3, 0.62, height);
  // (From orbit the dry plains are dark rust, never tan: the pale is the bone's alone.)
  float topLum = dot(ground, vec3(0.3, 0.55, 0.15));
  float dryTop = smoothstep(0.1, 0.35, (ground.r - ground.b) / max(topLum, 0.02)) * (1.0 - crest);
  ground = mix(ground, min(topLum, 0.1 + 0.3 * topLum) * vec3(0.4, 0.42, 0.33), 0.85 * dryTop * top);
  ground *= mix(1.0, mix(0.8, 1.0, crest), top);
  ground = mix(ground, vec3(0.6, 0.54, 0.44), 0.25 * top * smoothstep(0.5, 0.85, height));
  // The high ground is old bone: its pale is warm, never the white of snow.
  ground *= mix(vec3(1.0), vec3(0.98, 0.84, 0.66), land * smoothstep(0.25, 0.7, height) * smoothstep(0.2, 0.5, lum));

  // From orbit the warm of the land is the bone's alone: where the country is orange it is taken down to dark green brown, so the
  // pale ranges carry the figure. (The rust of the throat stays.)
  float warmLum = dot(ground, vec3(0.3, 0.55, 0.15));
  float warm = smoothstep(0.2, 0.5, (ground.r - ground.b) / max(warmLum, 0.02)) * (1.0 - smoothstep(0.3, 0.5, warmLum)) * (1.0 - min(1.0, 1.4 * rust)) * top;
  ground = mix(ground, min(warmLum, 0.03 + 0.35 * warmLum) * vec3(0.42, 0.52, 0.46), 0.85 * warm);
  // (And seen through the air of orbit the low country is cold: blue green, its red taken down.)
  ground *= mix(vec3(1.0), vec3(0.8, 1.0, 1.12), top * lowMid * (1.0 - min(1.0, 1.4 * rust)));
  // The flanks of the ranges, and the plain round the throat, laid last so nothing after takes their red away.
  float lateLum = dot(ground, vec3(0.3, 0.55, 0.15));
  ground = mix(ground, mix(lateLum * vec3(1.05, 0.6, 0.44), min(lateLum, 0.03 + 0.5 * lateLum) * vec3(0.86, 0.7, 0.58), top), mix(0.7, 0.62, top) * flank);
  ground = mix(ground, min(lateLum, 0.02 + 0.6 * lateLum) * vec3(1.9, 0.62, 0.4), 0.75 * min(1.0, 1.4 * rust) * smoothstep(200.0, 420.0, uViewKm));
  // (From orbit the land is a country and no one stuff: here a range stands in dark forest, there in grey scree, there red brown;
  // the low ground between is green grey plain in one province and wet dark teal in the next, and pale silt lies along some shores.)
  float forest = smoothstep(0.5, 0.72, kind.g) * top;
  float scree = smoothstep(0.55, 0.8, kind.r) * (1.0 - forest) * top;
  ground = mix(ground, (0.012 + 0.5 * lateLum) * vec3(0.5, 0.64, 0.58), 0.8 * forest * flank);
  ground = mix(ground, (0.02 + 0.8 * lateLum) * vec3(0.84, 0.8, 0.74), 0.7 * scree * flank);
  float plainAt = smoothstep(0.42, 0.7, kind.b) * lowness * top * (1.0 - flank) * (1.0 - min(1.0, 1.4 * rust));
  ground = mix(ground, vec3(0.03, 0.052, 0.05) * (0.7 + 2.2 * lum), 0.7 * plainAt);
  float siltShore = (1.0 - smoothstep(0.0, 0.14, height)) * smoothstep(0.55, 0.8, 1.0 - kind.g) * top * (1.0 - min(1.0, 1.4 * rust));
  if (siltShore > 0.01) siltShore *= smoothstep(0.38, 0.62, readTile(uCloudTile, xz / 260.0 + vec2(0.3, 0.9), 1.0 / 260.0, 1.0).r);
  ground = mix(ground, vec3(0.2, 0.18, 0.13) * (0.7 + 1.2 * lum), 0.36 * siltShore);
  // (The crests of the great ranges are pale rock, and snow on the highest: they carry the figure, the land round them dark.)
  float crestHi = smoothstep(0.02, 0.15, height - broad) * (1.0 - lowMid) * wide * (0.3 + 0.7 * smoothstep(0.3, 0.6, kind.b));
  ground = mix(ground, vec3(0.68, 0.6, 0.5) * (0.36 + 1.0 * lateLum), 0.45 * crestHi);
  // (From orbit the crest is a thin line of pale rock: the snow is on the highest only.)
  ground *= mix(1.0, 0.82, top * smoothstep(0.25, 0.6, lateLum));
  // (The low country in the colours of the approved pictures, which hold no green: tan, rust in patches on the flanks and where the
  // map is dry and red, and on the low floors, where the map is grown over, a dark teal grey. The map's own light and dark stays in
  // it, so fans, channels and dry beds are still read.)
  float lowLum = dot(natural, vec3(0.3, 0.55, 0.15));
  float overgrown = clamp((natural.g - max(natural.r, natural.b)) / max(lowLum, 0.02) * 4.0, 0.0, 1.0);
  float dryMap = smoothstep(0.04, 0.34, (natural.r - natural.b) / max(lowLum, 0.02)) * (1.0 - overgrown);
  float rustAt = max(0.55 * dryMap, smoothstep(0.08, 0.2, height) * (1.0 - smoothstep(0.36, 0.52, height)) * smoothstep(0.4, 0.62, vnoise(xz / 150.0 + 41.0)));
  float lowFloor = (1.0 - smoothstep(0.08, 0.3, height)) * (0.4 + 0.6 * overgrown);
  // (Province by province the country differs, as a continent's does: one is red desert up to its passes, one wet and dark far up
  // its valleys, one pale sand. The provinces lie where they lie, east of the head, and are the same from every height.)
  float eastward = smoothstep(-760.0, -80.0, xz.x);
  float provinceRed = eastward * smoothstep(0.5, 0.66, vnoise(xz / 560.0 + 17.0));
  float provinceWet = eastward * smoothstep(0.52, 0.68, vnoise(xz / 430.0 + 73.0));
  float provinceSand = eastward * (1.0 - smoothstep(0.34, 0.5, vnoise(xz / 560.0 + 17.0))) * (1.0 - provinceWet);
  rustAt = max(rustAt, 0.9 * provinceRed * (1.0 - smoothstep(0.42, 0.62, height)));
  lowFloor = max(lowFloor, 0.85 * provinceWet * (1.0 - smoothstep(0.22, 0.48, height)));
  vec3 floorTone = mix(mix(mix(vec3(0.3, 0.265, 0.225), vec3(0.42, 0.35, 0.25), 0.8 * provinceSand), vec3(0.3, 0.16, 0.11), rustAt), vec3(0.05, 0.082, 0.095), lowFloor);
  // From orbit the land is a continent first: round and between the ranges lies low country of its own colours, province by
  // province (dark growth, olive plain, ochre dry ground), darker and lower in contrast than the ranges that stand out of it.
  // Below the top of the rise the body has not come together: the ranges are rock, grey brown, with snow on the highest crests
  // only, and the country between them is as light as they are, so what is seen is a land of ranges and plains and no figure.
  float unjoined = smoothstep(150.0, 320.0, uViewKm) * (1.0 - smoothstep(980.0, 1340.0, uViewKm)) * land * (1.0 - min(1.0, 1.4 * rust));
  // (No range runs whole from the divide to the coast: each is broken where the low country climbs over it, into crests of
  // uneven length with passes between, and the country that buries a span is forest or plain like the valley beside it.)
  float buried = 0.0;
  float eased = 0.0;
  if (unjoined > 0.0) {
    float across = 0.5;
    float paleRange = 1.0;
    if (RIB_BURIAL > 0.0 && xz.x > -900.0) {
      vec2 over = xz + 46.0 * vec2(vnoise(xz / 74.0 + 3.0), vnoise(xz / 74.0 + 11.0));
      // (Along a range, so that here and there a whole one is gone and the spacing is uneven; and across, so that crests end.)
      float along = vnoise(over / vec2(52.0, 170.0) + 5.0);
      across = 0.6 * vnoise(over / 80.0 + 31.0) + 0.4 * vnoise(over / 33.0 + 21.0);
      buried = RIB_BURIAL * max(smoothstep(0.44, 0.58, along), smoothstep(0.4, 0.54, across)) * smoothstep(-900.0, -760.0, xz.x) * unjoined;
      paleRange = mix(1.0, smoothstep(0.3, 0.6, vnoise(over / vec2(60.0, 210.0) + 47.0)), RIB_BURIAL * smoothstep(-900.0, -760.0, xz.x));
    }
    // (And seen from that height under a sun a third of the way up, their relief is quiet: a lit side and a shaded side, no bars.)
    eased = RIB_BURIAL * smoothstep(-900.0, -760.0, xz.x) * unjoined;
    float naturalLum = dot(natural, vec3(0.3, 0.55, 0.15));
    // (The map's own light and dark is the bars of the ribs: the rock here is read with most of it taken out.)
    vec3 rock = vec3(0.3, 0.27, 0.235) * (0.62 + 0.55 * mix(naturalLum, 0.36, 0.78 * eased));
    // (Range by range the rock is paler or darker, and one stands in forest.)
    rock *= mix(vec3(0.5, 0.6, 0.5), vec3(1.0), paleRange);
    vec3 plain = floorTone * (0.34 + 2.3 * naturalLum);
    // (Where the crests stand, the valleys between them are dry and nearly as light: high country, one mass, not stripes.)
    plain = mix(plain, rock * vec3(0.86, 0.9, 0.84), 0.72 * eased);
    plain = mix(plain, vec3(0.105, 0.125, 0.082) * (0.72 + 0.5 * across), buried);
    vec3 unjoinedColour = mix(plain, rock, 0.85 * smoothstep(0.28, 0.6, height) * (1.0 - smoothstep(0.82, 0.95, height)) * (1.0 - buried));
    ground = mix(ground, 0.62 * unjoinedColour, 0.85 * unjoined);
  }
  // One land at every height: the great ranges are the highest of the country, and they alone carry pale bare rock and old snow;
  // the oblique ranges and foothills between them are lower, darker rock. (The height of the country drawn together over about
  // 30 km, read at one size from any height: a range is great or it is not, wherever the eye stands.)
  vec3 provinceTint = mix(mix(mix(vec3(1.0), vec3(1.5, 1.32, 1.0), provinceSand), vec3(1.45, 0.74, 0.5), provinceRed), vec3(0.5, 0.82, 0.95), provinceWet);
  ground *= mix(vec3(1.0), provinceTint, land * (1.0 - 0.7 * smoothstep(0.5, 0.8, height)) * (1.0 - min(1.0, 1.4 * rust)));
  float greatB = uViewKm > 150.0 ? textureLod(uReliefWide, clamp(uvWide, 0.0, 1.0), log2(45.0 / uTexelKm.x)).b : 0.3;
  // (The chest is the highest country of all: more of its ranges are great, so each side carries five or six, unlike and broken.)
  float chestAt = (1.0 - smoothstep(0.7, 1.1, length((xz - vec2(-339.0, -123.0)) / vec2(560.0, 470.0)))) * (1.0 - 0.75 * provinceRed);
  // (Of the chest's ranges some stand higher and carry pale rock, some do not, and each for a part of its length only.)
  float pick = chestAt > 0.0 ? vnoise(vec2(xz.x / 95.0 + xz.y / 600.0, xz.y / 330.0) + 31.0) - 0.5 : 0.0;
  float great = smoothstep(0.43, 0.53, (greatB - 0.3) / 0.7 + chestAt * (0.04 + 0.22 * pick)) * inWide * land * smoothstep(150.0, 320.0, uViewKm);
  float lesser = (1.0 - smoothstep(0.38, 0.48, (greatB - 0.3) / 0.7)) * smoothstep(0.3, 0.55, height) * land * smoothstep(150.0, 320.0, uViewKm) * smoothstep(0.9, 1.2, length(fromSkull));
  ground = mix(ground, vec3(0.5, 0.455, 0.39) * (0.5 + 1.1 * min(lowLum, 0.45)) * (1.0 + 0.2 * chestAt), mix(0.7, 0.9, chestAt) * great * smoothstep(0.34 - 0.06 * chestAt, 0.62 - 0.1 * chestAt, max(height, (greatB - 0.3) / 0.7 + 0.06)) * (1.0 - min(1.0, 1.4 * rust)));
  ground *= mix(vec3(1.0), vec3(0.62, 0.58, 0.56), lesser);
  float lowCountry = top * (1.0 - smoothstep(0.22, 0.5, height)) * (1.0 - min(1.0, 1.4 * rust)) * (1.0 - 0.85 * great);
  // (The same low country as on the way up, a little darker under the air of orbit: no change of colour at the top of the rise.)
  vec3 countryColour = 0.55 * floorTone * (0.34 + 2.3 * lowLum);
  ground = mix(ground, countryColour, 0.7 * lowCountry);
${BODY_PILE_END}
${BODY_GROUND}
  // From orbit the skull is one pale dome of old bone, its valleys gone into it, and the basin beside the lake of the Eye lies in
  // shade: the second socket. (Only from that height: lower down it is a massif like any other.)
  vec2 inSkull = (xz - vec2(-1474.2, -106.2)) / vec2(231.3, 201.3);
  float dome = length(inSkull) < 1.1 ? (1.0 - smoothstep(0.62, 1.0, length(inSkull) + 0.12 * (vnoise(xz / 60.0 + 3.0) - 0.5))) * top : 0.0;
  float domeLum = dot(ground, vec3(0.3, 0.55, 0.15));
  ground = mix(ground, vec3(0.6, 0.54, 0.45) * (0.24 + 0.8 * domeLum), 0.62 * dome);
  // (Lower down that basin is a lake district, four lakes of unlike sizes in the map: only from orbit do they run together.)
  vec2 inSocket = (xz - vec2(-1475.0, -233.9)) / vec2(62.0, 40.0);
  float socket = length(inSocket) < 1.3 ? 1.0 - smoothstep(0.7, 1.1, length(inSocket) + 0.3 * (vnoise(xz / 14.0 + 9.0) - 0.5)) : 0.0;
  float sunk = socket * top * land;
  ground = mix(ground, vec3(0.006, 0.02, 0.03) * (0.6 + 0.8 * domeLum), 0.8 * sunk);

  // The chest round the Heart is old lava: a black crust between the ribs, which stand out of it pale.
  vec2 fromHeart = xz - uLava;
  float crust = exp(-dot(fromHeart * vec2(0.75, 1.0), fromHeart * vec2(0.75, 1.0)) / 150000.0) * (1.0 - smoothstep(0.24, 0.5, height)) * land * (1.0 - 0.8 * eased);
  // (Flows, not a floor: the lava lies in tongues down some of the valleys and leaves the others tan and rust.)
  if (crust > 0.01) crust *= mix(0.12, 1.0, smoothstep(0.38, 0.62, 0.65 * vnoise(xz / vec2(150.0, 95.0) + 17.0) + 0.35 * vnoise(xz / 37.0 + 5.0) + 0.3 * exp(-dot(fromHeart, fromHeart) / 26000.0)));
  ground = mix(ground, mix(vec3(0.028, 0.031, 0.033), vec3(0.013, 0.043, 0.05), smoothstep(800.0, 1380.0, uViewKm)) * (0.5 + 2.2 * lum), min(1.0, 1.2 * crust));
  // The pan of the pelvis: salt, white under the sun, and the red brine that veins it. East of it the red runs out over the low ground
  // and into the sea, in streaks drawn along the fall of the land.
  vec2 fromPan = xz - uSalt;
  float panAt = dot(fromPan, fromPan) < 90000.0 ? (1.0 - smoothstep(0.6, 1.15, length(fromPan / vec2(212.0, 168.0)) + 0.36 * (readTile(uCloudTile, xz / 420.0, 1.0 / 420.0, 1.0).b - 0.5))) * land : 0.0;
${BODY_PAN}
  float brine = smoothstep(0.17, 0.42, rawBrine);
  float saltFlat = panAt * (1.0 - brine);
  // (Salt in the air of the land round it: white where it is new, grey and tan where the crust is old or wet, never a blank.)
  if (saltFlat > 0.0) ground = mix(ground, mix(vec3(0.5, 0.47, 0.41), vec3(0.7, 0.7, 0.67), smoothstep(0.3, 0.7, vnoise(xz / 31.0 + 6.0) + 0.5 * (vnoise(xz / 7.0 + 2.0) - 0.5))) * (0.78 + 0.5 * lum), 0.92 * saltFlat);
  ground = mix(ground, vec3(0.27, 0.014, 0.022), 0.94 * panAt * brine);
  vec2 run = vec2(0.965, 0.26);
  float alongRun = dot(fromPan, run) / 1150.0;
  float grown = clamp((uTime - 6.0) / 30.0, 0.0, 1.0);
  float acrossRun = dot(fromPan, vec2(-run.y, run.x));
  if (alongRun > 0.05 && alongRun < 1.25) acrossRun += 150.0 * grown * alongRun * alongRun * sin(3.0 * alongRun + 0.05 * uTime);
  acrossRun /= 60.0 + 170.0 * alongRun;
  float plume = 0.0;
  if (alongRun > 0.05 && alongRun < 1.25 && abs(acrossRun) < 2.2) plume = exp(-acrossRun * acrossRun * 1.6) * smoothstep(0.06, 0.16, alongRun) * (1.0 - smoothstep(0.35 * (0.9 + 0.6 * grown), 0.9 + 0.34 * grown, alongRun)) * smoothstep(0.3, 0.75, readTile(uCloudTile, vec2(alongRun * 0.9 - 0.006 * uTime, acrossRun * 0.55 + 0.3) + 0.04 * slope, 0.55 / (60.0 + 170.0 * alongRun), 1.0).b + 0.25 * (1.0 - alongRun));
  ground = mix(ground, vec3(0.3, 0.07, 0.035) * (0.5 + 1.6 * lum), 0.8 * plume * (1.0 - 0.6 * smoothstep(0.35, 0.6, height)));

  // ---- the light ----
  // The maps hold soft light from the upper left, and the place's sun stands on that side: the relief is lit from the slope, on top of it.
  // Near the ground the relief is gentle, as low sun on old worn country; from orbit it is drawn stronger, as relief is on a map.
  slope *= mix(0.25, 0.4, smoothstep(300.0, 1200.0, uViewKm)) * (1.0 - 0.5 * smoothstep(110.0, 240.0, uViewKm) * (1.0 - smoothstep(450.0, 900.0, uViewKm))) * (1.0 - 0.6 * smoothstep(0.3, 0.62, height));
  // (Kind by kind: worn or cut, and darker or paler rock.)
  float cut = mix(1.0, mix(0.22, 1.2, smoothstep(0.25, 0.75, kind.r)), land * (1.0 - smoothstep(900.0, 1380.0, uViewKm)) * smoothstep(30.0, 60.0, uViewKm));
  slope *= cut * (1.0 - 0.55 * buried) * (1.0 - 0.1 * eased);
#ifndef BODYONLY
  float cradleFill = 0.0;
  float exposure = smoothstep(0.80, 1.14, uTime) * (1.0 - smoothstep(680.0, 1010.0, uViewKm)) * land;
  if (exposure > 0.0) {
    vec3 talus = vec3(0.5, 0.5, 0.0);
    vec3 faciesColour = vec3(0.0);
    float runoff = 0.0;
    if (inClose < 1.0) {
      vec3 wideTalus = readWide(uTalusWide, clamp(uvWide, 0.0, 1.0), 0.0).rgb;
      talus = mix(talus, wideTalus, inWide);
      runoff = talus.b * uTalusCradle.x;
      faciesColour = readWide(uMapWide, clamp(uvWide, 0.0, 1.0), 3.2).rgb;
    }
    if (inClose > 0.0) {
      vec3 closeTalus = readClose(uTalusClose, clamp(uvClose, 0.0, 1.0), 0.0).rgb;
      talus = mix(talus, closeTalus, inClose);
      runoff = mix(runoff, closeTalus.b * uTalusCradle.y, inClose);
      faciesColour = mix(faciesColour, readClose(uMapClose, clamp(uvClose, 0.0, 1.0), 3.2).rgb, inClose);
    }
    vec2 massSlope = talus.rg * 2.0 - 1.0;
    float crest = smoothstep(0.038, 0.135, height - broad) * smoothstep(0.27, 0.48, height);
    float spread = smoothstep(0.02, 0.115, length(massSlope));
    float flank = exposure * (1.0 - 0.9 * crest) * (0.45 + 0.55 * spread);
    float oldLight = dot(ground, vec3(0.3, 0.55, 0.15));
    float localLight = dot(faciesColour, vec3(0.3, 0.55, 0.15));
    // Remove directional contrast from the colour before relighting, without flooding valley chroma into the crests.
    float bleach = clamp((0.060 + oldLight) / (0.060 + localLight), 0.54, 1.85);
    ground *= mix(1.0, 1.0 / bleach, 0.84 * flank * (1.0 - smoothstep(0.8, 8.0, -coastKm)));
    vec2 landformSlope = massSlope;
#ifdef NEAR
    // The talus normal exaggerates every side cut on these slopes. Derive
    // the load-bearing slope from the actual mapped elevation instead, and
    // keep local talus only where it agrees with a wall or incised headwater.
    float southeast = smoothstep(0.32, 0.76, fromLake.x) * smoothstep(0.19, 0.54, fromLake.y) *
      smoothstep(1.06, 1.38, lakeFar) * smoothstep(3.2, 7.0, coastKm) *
      (1.0 - smoothstep(148.0, 192.0, uViewKm));
    if (southeast > 0.0) {
      const float reach = 4.8;
      vec4 levels = vec4(0.3);
      if (inClose < 1.0) {
        vec2 a = vec2(reach * uRectWide.z, 0.0);
        vec2 b = vec2(0.0, reach * uRectWide.w);
        levels = vec4(readWide(uReliefWide, clamp(uvWide - a, 0.0, 1.0), 3.0).b,
                      readWide(uReliefWide, clamp(uvWide + a, 0.0, 1.0), 3.0).b,
                      readWide(uReliefWide, clamp(uvWide - b, 0.0, 1.0), 3.0).b,
                      readWide(uReliefWide, clamp(uvWide + b, 0.0, 1.0), 3.0).b);
      }
      if (inClose > 0.0) {
        vec2 a = vec2(reach * uRectClose.z, 0.0);
        vec2 b = vec2(0.0, reach * uRectClose.w);
        vec4 nearLevels = vec4(readClose(uReliefClose, clamp(uvClose - a, 0.0, 1.0), 3.0).b,
                              readClose(uReliefClose, clamp(uvClose + a, 0.0, 1.0), 3.0).b,
                              readClose(uReliefClose, clamp(uvClose - b, 0.0, 1.0), 3.0).b,
                              readClose(uReliefClose, clamp(uvClose + b, 0.0, 1.0), 3.0).b);
        levels = mix(levels, nearLevels, inClose);
      }
      vec2 shoulder = (RELIEF_KM / (1.4 * reach)) * (levels.yw - levels.xz);
      vec2 nativeSlope = relief.rg * 2.0 - 1.0;
      float aspect = dot(nativeSlope, shoulder) / max(length(nativeSlope) * length(shoulder), 1e-4);
      float wall = smoothstep(0.19, 0.43, length(shoulder)) * smoothstep(0.56, 0.93, aspect);
      float concavity = max(dot(levels, vec4(0.25)) - relief.b, 0.0);
      float tributary = smoothstep(0.105, 0.40, runoff) * smoothstep(0.004, 0.043, concavity);
      float incision = max(wall, 0.68 * tributary);
      vec2 drape = 1.15 * shoulder + mix(0.13, 0.32, wall) * nativeSlope;
      landformSlope = mix(massSlope, drape, southeast * (0.88 - 0.67 * incision));
    }
#endif
    slope = mix(slope, 2.15 * landformSlope, 0.65 * flank);
    float coal = smoothstep(534.0, 603.0, uViewKm) * smoothstep(1.0, 1.55, fromSkull.x) * (1.0 - 0.65 * pitDry);
    // Split the blue channel according to the actual map blend. Only the wide bakes carry
    // broad channels; the close bakes carry fine headwaters, under a separate shore mask.
    float channel = smoothstep(0.075, 0.43, talus.b - runoff) * flank;
    ground *= mix(vec3(1.0), vec3(0.59, 0.65, 0.70), 0.66 * channel);
    weatheredRock(xz, pixelKm, height, broad, relief.rg * 2.0 - 1.0, massSlope, landformSlope, exposure, coal, slope, ground);
    float cradle = smoothstep(1.0, 6.0, coastKm) * (1.0 - smoothstep(1.55, 2.18, length(fromSkull))) *
      (1.0 - smoothstep(390.0, 550.0, uViewKm)) * exposure * mix(uTalusCradle.x * inWide, uTalusCradle.y, inClose);
    if (cradle > 0.0) {
      vec2 middleSlope = inClose < 1.0 ? readWide(uReliefWide, clamp(uvWide, 0.0, 1.0), 3.0).rg : vec2(0.5);
      vec2 hillSlope = inClose < 1.0 ? readWide(uReliefWide, clamp(uvWide, 0.0, 1.0), 6.2).rg : vec2(0.5);
      vec3 hillColour = inClose < 1.0 ? readWide(uMapWide, clamp(uvWide, 0.0, 1.0), 6.2).rgb : vec3(0.0);
      if (inClose > 0.0) {
        middleSlope = mix(middleSlope, readClose(uReliefClose, clamp(uvClose, 0.0, 1.0), 3.0).rg, inClose);
        hillSlope = mix(hillSlope, readClose(uReliefClose, clamp(uvClose, 0.0, 1.0), 6.2).rg, inClose);
        hillColour = mix(hillColour, readClose(uMapClose, clamp(uvClose, 0.0, 1.0), 6.2).rgb, inClose);
      }
      vec2 broadNormal = middleSlope * 2.0 - 1.0;
      vec2 nativeNormal = relief.rg * 2.0 - 1.0;
      vec2 hillNormal = hillSlope * 2.0 - 1.0;
      // A steep wall with the same aspect at fine and middle scales keeps all its depth.
      float sameAspect = dot(nativeNormal, broadNormal) / max(length(nativeNormal) * length(broadNormal), 1e-4);
      float escarpment = smoothstep(0.05, 0.20, length(broadNormal)) * smoothstep(0.58, 0.94, sameAspect);
      float threads = smoothstep(0.095, 0.43, runoff) * cradle * (1.0 - 0.88 * escarpment);
      float trunk = smoothstep(0.42, 0.72, runoff);
      vec3 channelTone = mix(vec3(1.24, 1.17, 1.10), vec3(0.78, 0.85, 0.89), trunk);
      ground *= mix(vec3(1.0), channelTone, 0.66 * threads);
      slope += 0.28 * threads * (nativeNormal - broadNormal);
      // Reduce repeated dip faces at one scale only. The hill, cliff silhouette and
      // sub-band drainage keep their shape; the shelf's fine material is untouched.
      vec2 middleBand = broadNormal - hillNormal;
      float hillWall = smoothstep(0.034, 0.17, length(hillNormal));
      float hardFace = max(hillWall, escarpment * (0.48 + 0.52 * hillWall));
      float fluted = smoothstep(0.021, 0.13, length(middleBand)) * (1.0 - hardFace);
      float echo = cradle * fluted * (1.0 - 0.67 * threads);
      float hillLight = dot(hillColour, vec3(0.3, 0.55, 0.15));
      float bakedBand = clamp((0.074 + hillLight) / (0.074 + localLight), 0.72, 1.37);
      ground *= mix(1.0, bakedBand, 0.37 * echo);
      slope -= 0.60 * echo * middleBand;
      // Light scattered from pale dry terraces fills shallow, shadow-facing gullies and
      // their fans without depositing warm pigment across the rock or in the wet rim.
      float aboveFan = height - broad;
      float fan = smoothstep(-0.17, -0.045, aboveFan) * (1.0 - smoothstep(0.029, 0.13, aboveFan));
      float shadowFace = smoothstep(-0.14, 0.23, dot(broadNormal, normalize(uSunDir.xz)));
      cradleFill = cradle * (1.0 - 0.91 * hardFace) * (0.39 + 0.61 * fan) *
        (0.57 + 0.43 * shadowFace) * (0.50 + 0.50 * smoothstep(0.055, 0.28, hillLight));
    }
    ground *= 1.0 - 0.61 * pitDry * smoothstep(0.11, 0.36, (ground.r - ground.b) / max(lum, 0.02));
    ground += vec3(0.011, 0.004, 0.002) * pitRim * land;
  }
#endif
${BODY_LIGHT}
  ground *= mix(vec3(1.0), mix(vec3(0.8, 0.86, 0.95), vec3(1.1, 1.04, 0.95), smoothstep(0.25, 0.75, kind.g)), land * smoothstep(30.0, 60.0, uViewKm) * (1.0 - smoothstep(600.0, 1300.0, uViewKm)));
  // Near the ground the country is seen in its great forms: whole mountainsides stand in the sun, warm, and whole valleys lie in
  // cool blue shade with haze in them, their small relief gone soft. (The height of the country at large, read toward and away from the sun.)
  float forms = (1.0 - smoothstep(200.0, 420.0, uViewKm)) * smoothstep(22.0, 45.0, uViewKm) * land;
  float facing = 0.5;
#ifdef NEAR
  if (forms > 0.0) {
    vec2 sunXZ = normalize(uSunDir.xz) * 9.0;
    float hTo = mix(readWide(uReliefWide, clamp(uvWide + sunXZ * uRectWide.zw, 0.0, 1.0), 5.0).b, readClose(uReliefClose, clamp(uvClose + sunXZ * uRectClose.zw, 0.0, 1.0), 5.0).b, inClose);
    float hFrom = mix(readWide(uReliefWide, clamp(uvWide - sunXZ * uRectWide.zw, 0.0, 1.0), 5.0).b, readClose(uReliefClose, clamp(uvClose - sunXZ * uRectClose.zw, 0.0, 1.0), 5.0).b, inClose);
    facing = clamp(0.5 + 5.0 * (hFrom - hTo) + 1.2 * (height - 0.5 * (hTo + hFrom - 0.6) / 0.7), 0.0, 1.0);
    slope *= mix(1.0, mix(0.45, 1.15, facing), forms);
  }
#endif
  // The rim of the lake of the Eye: a wall of rock thrown up round the water, steep on the side of the lake and long on the other,
  // uneven in height, in width and in plan, low where the stream leaves it and slumped on one side. From near only.
#ifdef NEAR
  float rimSeen = (1.0 - smoothstep(260.0, 520.0, uViewKm)) * land;
  if (rimSeen > 0.0 && fromLake.x * fromLake.x + fromLake.y * fromLake.y < 4.0) {
    float rimR = length(fromLake);
    vec2 rimOut = fromLake / max(rimR, 0.05);
    float tall = 0.25 + 1.1 * vnoise(rimOut * 1.7 + 5.0) * (1.0 - 0.85 * (1.0 - smoothstep(0.0, 0.5, length(rimOut - vec2(-0.5, -0.87))))) * (1.0 - 0.7 * (1.0 - smoothstep(0.0, 0.7, length(rimOut - vec2(0.3, 0.95)))));
    float crestAt = 1.17 + 0.09 * (vnoise(rimOut * 2.6 + 11.0) - 0.5) + 0.04 * (vnoise(xz / 5.0) - 0.5) - 0.8 * (shoreR + 0.07 - rimR) * (1.0 - smoothstep(1.05, 1.4, rimR));
    // (On the side of the sun it is low and worn: its inner face there would lie in one long shade, a moat round the water.)
    tall *= mix(1.0, 0.18, smoothstep(-0.1, 0.7, dot(rimOut, vec2(-0.6, -0.8))));
    // (It stands in blocks, with gaps where it has fallen.)
    tall *= 0.3 + 0.7 * smoothstep(0.3, 0.52, vnoise(rimOut * 6.5 + 23.0));
    float off = rimR - crestAt;
    float fall = off < 0.0 ? 0.075 : 0.17 + 0.12 * vnoise(rimOut * 2.1 + 31.0);
    float wall = exp(-off * off / (fall * fall)) * tall;
    slope += rimOut * (-2.0 * off / fall) * wall * mix(1.5, 0.7, smoothstep(110.0, 220.0, uViewKm)) * rimSeen;
    // (Cut by gullies that run down it, close set, each of its own depth.)
    float gully = vnoise(rimOut * 37.0 + vec2(1.7 * rimR, 0.0)) + 0.5 * vnoise(rimOut * 83.0 + vec2(0.0, 2.3 * rimR)) - 0.75;
    slope += vec2(-rimOut.y, rimOut.x) * gully * 0.8 * wall * rimSeen * (1.0 - smoothstep(110.0, 190.0, uViewKm));
    ground = mix(ground, vec3(0.62, 0.57, 0.5) * (0.5 + 1.3 * dot(ground, vec3(0.3, 0.55, 0.15))), 0.6 * wall * rimSeen);
  }
#endif
${BODY_PROVINCES}
  // The throat: dark round mouths in the ground, each in its own steps of pale terrace that go down to it.
  float mouths = 0.0;
  vec3 mouthTone = vec3(0.0);
  float mouthLit = 0.0;
  vec2 atThroat = xz - uThroat;
  if (dot(atThroat, atThroat) < 90.0 * 90.0 && land > 0.0) {
    vec2 toSun = normalize(uSunDir.xz);
    for (int i = 0; i < 4; i++) {
      vec3 mouth = i == 0 ? vec3(0.0, 0.0, 13.0) : i == 1 ? vec3(35.0, -21.0, 9.0) : i == 2 ? vec3(-31.0, 19.0, 10.5) : vec3(17.0, 37.0, 7.0);
      vec2 q = atThroat - mouth.xy;
      // (No mouth is a circle: each is drawn out its own way, and its edge is broken.)
      float lean = 1.3 * float(i) + 0.4;
      vec2 drawnOut = mat2(cos(lean), sin(lean), -sin(lean), cos(lean)) * q * vec2(0.78, 1.22);
      float wobble = 1.0 + 0.5 * (vnoise(q / (0.7 * mouth.z) + 7.3 * float(i)) - 0.5) + 0.16 * (vnoise(q / (0.2 * mouth.z) + 3.1 * float(i)) - 0.5);
      float d = length(drawnOut) / (mouth.z * wobble);
      if (d < 2.4) {
        // (The side of a step that faces the sun is lit and the side that faces away is dark: the steps face inward.)
        float facing = 0.5 - 0.5 * dot(q / max(length(q), 1e-3), toSun);
        float down = clamp((d - 1.0) / 1.3, 0.0, 1.0);
        float tread = fract(down * 4.0);
        float riser = smoothstep(0.0, 0.12, tread) * (1.0 - smoothstep(0.2, 0.34, tread));
        float around = (1.0 - smoothstep(1.35, 2.4, d + 0.9 * (vnoise(q / (0.6 * mouth.z) + 1.7) - 0.5))) * smoothstep(0.95, 1.02, d);
        vec3 stone = mix(ground * 1.15, vec3(0.46, 0.4, 0.3), 0.7) * (0.5 + 0.6 * (floor(down * 4.0) + 0.5) / 4.0) * (0.8 + 0.4 * vnoise(q / 1.7));
        stone *= mix(1.0, mix(0.3, 1.7, facing), riser);
        ground = mix(ground, stone, 0.92 * around);
        // (The lip stands a little over the ground: its outer slope is lit on the side of the sun and shaded on the other.)
        float lip = smoothstep(0.94, 1.03, d) * (1.0 - smoothstep(1.06, 1.34, d));
        ground *= mix(1.0, mix(1.55, 0.5, smoothstep(0.2, 0.8, facing)), lip);
        float pit = 1.0 - smoothstep(0.95, 1.02, d);
        if (pit > 0.0) {
          // The mouth: a wall that goes down in three steps to a floor. The rim on the side of the sun throws its shadow down the
          // near wall and over the near part of the floor; the far wall and the rest of the floor stand in the light.
          float sink = clamp((1.0 - d) / 0.5, 0.0, 1.0);
          float tread3 = fract(sink * 3.0);
          float onFloor = step(1.0, sink);
          float stepped = mix((floor(sink * 3.0) + smoothstep(0.5, 1.0, tread3)) / 3.0, 1.0, onFloor);
          float fall = 0.62 * stepped * mouth.z / max(uSunDir.y / max(length(uSunDir.xz), 1e-3), 0.2);
          float seesSun = 1.0 - smoothstep(0.86, 1.04, length(drawnOut + mat2(cos(lean), sin(lean), -sin(lean), cos(lean)) * toSun * vec2(0.78, 1.22) * fall) / (mouth.z * wobble));
          float riser3 = smoothstep(0.5, 0.7, tread3) * (1.0 - onFloor);
          vec3 wall = mix(vec3(0.42, 0.36, 0.28), vec3(0.24, 0.2, 0.17), stepped) * (0.75 + 0.5 * vnoise(q / 1.3 + 4.0));
          vec3 tone = mix(wall, vec3(0.14, 0.12, 0.105) * (0.7 + 0.6 * vnoise(q / 2.1 + 8.0)), onFloor);
          mouthTone = mix(mouthTone, tone, pit);
          mouthLit = mix(mouthLit, seesSun * mix(1.0, mix(0.3, 1.5, smoothstep(0.3, 0.8, facing)), riser3), pit);
          mouths = max(mouths, pit);
        }
      }
    }
  }
  // The spine: one ridge of ice along its crest, lit on the side of the sun, with its shadow laid along its other side.
  vec2 fromSpine = xz - vec2(${X(AT.storm.x).toFixed(1)}, ${Z(AT.storm.y).toFixed(1)});
  float spineBand = smoothstep(-390.0, -300.0, fromSpine.x) * (1.0 - smoothstep(250.0, 330.0, fromSpine.x)) * (1.0 - smoothstep(10.0, 24.0, abs(fromSpine.y - 10.0 - 0.05 * fromSpine.x))) * land;
  float ice = 0.0;
  if (spineBand > 0.0) ice = spineBand * smoothstep(0.54, 0.72, height + 0.08 * (vnoise(xz / 4.0) - 0.5));
  if (ice > 0.0) ground = mix(ground, vec3(0.6, 0.7, 0.82) * (0.7 + 0.5 * vnoise(xz / 2.3 + 5.0)), 0.9 * ice);
  vec3 n = normalize(vec3(-slope.x, 0.8, -slope.y));
  // (The cloud's shadow comes in with the height: there is no cloud over the lake where the rise begins, and it is not read there.)
  float shadeIn = smoothstep(100.0, 160.0, uViewKm);
  float shade = 1.0;
  if (shadeIn > 0.0) shade = mix(1.0, cloudShade(real), shadeIn);
  float cloudLit = shade;
  // The ranges throw their shadows on the country and on the sea beside it: the baked horizon toward the sun is read against the
  // height of the sun here, so the shadows are short by day and grow as it goes down. Hollows see less of the sky than crests.
  float castKm = bake.r * bake.r * 2.0 * RELIEF_DRAWN * (1.0 - 0.6 * buried) * (1.0 - 0.25 * eased);
${BODY_CAST}
  float sunTan = uSunDir.y / max(length(uSunDir.xz), 1e-3);
  float skyShare = clamp(0.5 + 1.3 * (bake.g - 0.5), 0.0, 1.0);
  skyShare = mix(skyShare, 0.8, 0.5 * max(buried, 0.5 * eased));
#ifdef BODY
  // Concave landforms see less open sky. The direct light keeps its separately baked horizon.
  skyShare *= 1.0 - 0.28 * bodyCavity;
#endif
  // The end of the day: the height of the sun here, and how far its light rakes (the relief stands out as it does under a low sun).
  float sunH = 0.0;
  float rake = 0.0;
  if (uDusk > 0.0) {
    sunH = sunHeight(xz);
    // (Salt under a moon would outshine the bone and the fire both: the pan lies damp by night.)
    ground *= 1.0 - 0.62 * saltFlat * uEmber.x;
    // (By night the low wet plain along the coasts lies nearly as dark as the sea, and the high country stands out of it: the land is read by its relief, not by its outline.)
    ground *= mix(1.0, mix(1.0, 1.25, smoothstep(0.0, 0.3, height)), uEmber.x * land);
    rake = uTerm.w * (1.0 - smoothstep(0.04, 0.4, sunH));
    n = normalize(vec3(-slope.x * (1.0 + 2.0 * rake + 2.5 * uEmber.x), 0.8, -slope.y * (1.0 + 2.0 * rake + 2.5 * uEmber.x)));
    // The ranges throw their shadows, longer as the sun goes down: the height of the land is read toward the sun, farther and
    // coarser at each reach, for the highest thing that stands between this place and the sun. (Only where the sun still rakes.)
    if (rake > 0.0 && inWide > 0.0) {
      // (Once the sun is gone from a place the same reading is made toward the moon, and the ranges throw the moon's shadows.)
      bool byMoon = sunH <= -0.05;
      vec2 toward = normalize(byMoon ? uMoonDir.xz : uSunDir.xz);
      float here = height * land;
      float horizon = 0.0;
      float reach = 5.0;
      for (int i = 0; i < 10; i++) {
        vec2 at = (xz + toward * reach - uRectWide.xy) * uRectWide.zw;
        float there = clamp((readWide(uReliefWide, clamp(at, 0.0, 1.0), 0.6 * float(i)).b - 0.3) / 0.7, 0.0, 1.0);
        horizon = max(horizon, (there - here) * RELIEF_KM / reach);
        reach *= 1.62;
      }
      float low = max(sunH, 0.0) + 0.012;
      if (byMoon) {
        float moonLow = uMoonDir.y / length(uMoonDir.xz);
        moonShade = mix(1.0, smoothstep(horizon - 0.16, horizon + 0.16, moonLow), 1.0 - smoothstep(-0.2, -0.05, sunH));
      } else {
        shade *= mix(1.0, smoothstep(horizon - 0.02 - 0.25 * low, horizon + 0.02 + 0.25 * low, low), rake * smoothstep(-0.05, 0.03, sunH));
      }
    }
  }
  if (uDusk > 0.0) sunTan = max(sunH, 0.0) / sqrt(max(1.0 - sunH * sunH, 1e-3));
  // (Below orbit the baked horizon is coarser than the picture: its shadow is taken with a wide soft edge and less depth, so no
  // dark blot with a hard rim lies behind each spur.)
  float softEdge = 0.34 * (1.0 - smoothstep(700.0, 1300.0, uViewKm));
  float thrown = smoothstep(castKm - 0.08 - 0.3 * sunTan - softEdge, castKm + 0.04 + 0.2 * sunTan + softEdge, sunTan);
  shade *= mix(1.0, thrown, smoothstep(100.0, 200.0, uViewKm) * mix(0.5, 0.85, smoothstep(700.0, 1300.0, uViewKm)) * (1.0 - 0.5 * dome));
  // (The shadow of the ice ridge is the darkest thing on the spine, and nothing softens it.)
  shade *= mix(1.0, thrown, 0.85 * spineBand * (1.0 - ice));
  shade *= mix(1.0, tileLit, 0.8);
  // (The shadows the cloud threw were the sun's: they go with it.)
  if (uDusk > 0.0) shade = mix(shade, 1.0, min(1.0, 1.7 * uEmber.x));
  float mu = limbCos(xz);
  vec3 level = vec3(0.0, 1.0, 0.0);
  // (By night the pale rock of the ranges is not a white line on black: under the moon it is grey stone, the palest of it most taken down.)
  if (uDusk > 0.0) ground *= 1.0 - 0.34 * uEmber.x * smoothstep(0.1, 0.4, dot(ground, vec3(0.3, 0.55, 0.15)));
  vec3 earth = rigShade(vWorld, mix(level, n, land), view, ground, 0.92, shade);
#ifndef BODYONLY
  if (cradleFill > 0.0) {
    float value = dot(earth, vec3(0.3, 0.55, 0.15));
    float midtone = 1.0 - smoothstep(0.035, 0.26, value);
    vec3 bounce = earth * vec3(0.70, 0.53, 0.38) + vec3(0.010, 0.010, 0.011);
    earth += cradleFill * midtone * cloudLit * bounce;
  }
#endif
#ifdef NEAR
  if (forms > 0.0) {
    float earthLum = dot(earth, vec3(0.3, 0.55, 0.15));
    vec3 inShade = mix(earth, vec3(earthLum), 0.45) * vec3(0.68, 0.77, 0.9) + uAirColour * 0.04;
    vec3 inSun = mix(earth, vec3(earthLum), 0.2) * vec3(1.16, 1.07, 0.95);
    earth = mix(earth, mix(inShade, inSun, smoothstep(0.25, 0.7, facing)), 0.85 * forms);
  }
#endif
#ifdef NEAR
  if (uViewKm < 240.0 && lakeFar < 9.0) {
    // (Round the lake, from near: the low sun stands full on the wall east of the water, and the valleys west and south west of it
    // lie under cool blue haze, their relief gone soft in it.)
    float nearLake = land * (1.0 - smoothstep(110.0, 240.0, uViewKm));
    float hazed = smoothstep(0.4, 1.7, -0.7 * fromLake.x + 0.85 * fromLake.y + 0.5 * (vnoise(xz / 38.0 + 2.0) - 0.5)) * (1.0 - 0.35 * smoothstep(0.4, 0.7, height));
    float litSide = smoothstep(0.2, 1.5, fromLake.x - 0.3 * fromLake.y) * (1.0 - smoothstep(1.6, 3.2, lakeFar));
    earth = mix(earth, vec3(dot(earth, vec3(0.3, 0.55, 0.15))) * vec3(0.6, 0.74, 0.98) * 0.8 + uAirColour * 0.04, 0.7 * hazed * nearLake);
    earth *= 1.0 + 0.3 * litSide * nearLake * vec3(1.0, 0.92, 0.8);
  }
#endif

  // The lava of the Heart: vents in the black crust of the chest. The great one is the Heart, and it swells with the beat; the heat shows
  // along the cracks round it. Each is a few kilometres of molten rock: from orbit a point of orange light, and its light on the slopes that face it.
  // (Between beats the fire does not keep time: its glow wanders, slow and uneven, so nothing in the chest pulses like a lamp.)
  float pulse = 1.1 * max(uBeat - 0.12, 0.0) + 0.06;
  if (dot(xz - uLava, xz - uLava) < 640000.0) pulse += 0.12 * (0.5 * vnoise(vec2(uTime * 0.21, 77.0)) + 0.3 * vnoise(vec2(uTime * 0.53, 13.0)) - 0.25);
  vec2 fromLava = xz - uLava;
  // (The molten rock works: its light wavers, never the same from one second to the next.)
  float waver = 1.0;
  if (dot(xz - uLava, xz - uLava) < 160000.0) waver = 0.8 + 0.4 * vnoise(vec2(uTime * 1.7, 5.0)) + 0.2 * vnoise(vec2(uTime * 4.3, 9.0));
  // (By night the working is calmer, so that the one beat is not lost in it.)
  // (While the frame is held the fire is seen to breathe, slow and uneven.)
  if (uLive > 0.0) waver *= mix(1.0, 0.62 + 0.76 * vnoise(vec2(uTime * 0.6, 21.0)), smoothstep(0.0, 1.5, uLive));
  if (uDusk > 0.0) waver = mix(1.0, waver, uCalm.w);
  float swell = (0.8 + 0.9 * pulse) * waver;
  float seenFar = 1.0 + 2.2 * smoothstep(500.0, 1380.0, uViewKm);
  float d0 = dot(fromLava, fromLava);
  float heat = exp(-d0 / (26.0 * seenFar)) * 1.5 * swell;
  float halo = exp(-d0 / (700.0 * seenFar)) * (0.5 + 1.5 * pulse) * waver;
  if (d0 < 160000.0) for (int i = 0; i < 6; i++) {
    vec3 vent = VENTS[i];
    vec2 q = fromLava - vent.xy;
    float dd = dot(q, q);
    // (The lesser vents work each on its own, slow and out of step.)
    float answer = 0.72 + 0.2 * vnoise(vec2(uTime * (0.17 + 0.06 * float(i)), 31.0 + 7.3 * float(i))) + 0.3 * pulse * (0.5 + 0.5 * sin(float(i) * 2.4));
    heat += exp(-dd / (11.0 * vent.z * seenFar)) * 2.2 * vent.z * answer;
    halo += exp(-dd / (260.0 * vent.z)) * 0.3 * vent.z * answer;
  }
  float vein = d0 < 18000.0 ? cracks(xz / 7.0) * exp(-d0 / 2200.0) * (0.2 + 0.6 * pulse) : 0.0;
  heat = (heat + vein) * land;
  vec3 glow = blackbody(1080.0 + 380.0 * clamp(heat, 0.0, 1.4)) * 0.17 * smoothstep(0.03, 0.6, heat);
  vec3 glowCore = glow;
  // (The beat itself: a dull red swell in the whole chest, on the ground and on the flanks of the ribs that face the Heart.)
  glow += vec3(1.0, 0.16, 0.03) * 0.09 * max(pulse - 0.12, 0.0) * exp(-d0 / 30000.0) * land * (0.6 + 0.8 * clamp(0.5 + 2.6 * dot(slope, fromLava / (length(fromLava) + 1.0)), 0.0, 1.0));
  vec3 glowSwell = glow;
  glow += vec3(1.0, 0.3, 0.06) * 0.26 * halo * land * clamp(0.4 + 2.6 * dot(slope, fromLava / (length(fromLava) + 1.0)), 0.0, 1.8);
${BODY_VENTS}

  // By night the Heart is the brightest thing on the planet: the ember swells with the beat, its fire lights the rock and the
  // flanks of the ribs that face it, falling off with distance, and veins of fire run out between the ribs.
  // (What the day drew of it was drawn for the day's exposure; and the day's swell lights the black crust as much as the bone,
  // which the night would show as a red disc: by night the fire's light is the ground's own colour, below.)
  if (uDusk > 0.0) glow = (glowCore * (1.0 - 0.93 * uEmber.x) + (glowSwell - glowCore) * mix(1.0, 0.2, uEmber.x) + (glow - glowSwell)) * pow(uGain, -1.0);
  float lakeNight = 0.0;
#ifdef NIGHT
  if (uDusk > 0.0 && uEmber.x > 0.0) {
    float far0 = sqrt(d0);
    // The beat starts at the middle of the lake and runs outward: the net of cracks in a few frames, the fume and the flanks after it.
    float breath = min(pulse, 0.12);
    float hit = max(pulse - 0.12, 0.0);
    float beatNear = breath + hit * (uEmber.y > 0.0 ? smoothstep(0.0, 1.0, (uEmber.y * 420.0 - far0) / 60.0 + 1.0) : 1.0);
    float beatFar = breath + hit * (uEmber.y > 0.0 ? smoothstep(0.0, 1.0, (uEmber.y * 1100.0 - far0) / 150.0 + 1.0) : 1.0);
    float facing = clamp(0.35 + 3.0 * dot(slope, fromLava / (far0 + 1.0)), 0.0, 2.0);
    float reach = exp(-d0 / 200000.0) / (1.0 + d0 / 8000.0);
    // (After the beat it breathes, and never evenly: two slow swells that do not keep step. The light on the flanks goes with it.)
    float breathe = mix(1.0, 0.45 + 0.7 * vnoise(vec2(uTime * 1.1, 5.0)) + 0.4 * vnoise(vec2(uTime * 2.6, 9.0)), smoothstep(1.4, 3.2, uEmber.y));
    // (The swell of the fire between its beats; while the beat itself runs it stands aside, so the beat is the strongest.)
    float aside = clamp(2.5 * hit, 0.0, 1.0);
    float work = emberWork() * (1.0 - aside);
    glow += vec3(1.0, 0.3, 0.06) * ground * (0.22 * (0.3 + 0.5 * beatFar) * mix(1.0, breathe, 0.7) * reach * facing * uEmber.x * land);
    float crowd = 0.0;
    if (d0 < 250000.0) {
      // The Heart itself: a lake of fire under a cracked skin, no two sides of its shore alike. The skin glows dull red, the cracks
      // bright, hottest at the middle; and the beat widens it.
      // (And between the beats it works: the lake swells and sinks back, slow and uneven, and its shore is never still.)
      float shore = length(fromLava * mat2(0.82, 0.38, -0.5, 1.25)) / (58.0 * (1.0 + 0.9 * beatNear + 0.38 * work)) * (0.5 + 1.0 * vnoise(xz / 24.0 + 2.0) + 0.14 * sin(xz.x / 9.0 + 3.1 * uTime) * sin(xz.y / 7.0 - 2.3 * uTime));
      float lake = 1.0 - smoothstep(0.45, 1.0, shore);
      lakeNight = lake * uEmber.x * land;
      crowd = lake * (1.5 + 0.2 * beatNear);
      float net = sqrt(cracks(xz / 27.0));
      float skin = 0.25 + 0.75 * vnoise(xz / 6.0 + 9.0);
      float hot = breathe * lake * (0.12 * skin + (0.3 + 1.9 * beatNear) * net * (0.4 + 0.45 * exp(-d0 / 1500.0)));
      glow += vec3(1.0, 0.24, 0.025) * 0.3 * hot * uEmber.x * land;
      // (The fume that stands over it, lit red from under: a soft dome, uneven as smoke is.)
      glow += vec3(1.0, 0.17, 0.035) * breathe * (0.008 + 0.05 * beatNear) * exp(-dot(fromLava - vec2(22.0, -14.0), fromLava - vec2(22.0, -14.0)) / 14000.0) * (0.35 + 1.3 * vnoise(xz / 38.0 + vec2(0.05 * uTime, 3.0))) * uEmber.x;
      // (Fire in the cracks of the crust round it, broken along its length; the beat runs out along it, as a pulse does.)
      float pulse = uEmber.y > 0.0 ? exp(-pow((far0 - 380.0 * uEmber.y) / 90.0, 2.0)) * exp(-uEmber.y / 0.7) : 0.0;
      float broken = smoothstep(0.3, 0.75, vnoise(xz / 34.0 + 4.0));
      float veins = cracks(xz / 44.0) * broken * min(1.0, 1.6 * crust) * exp(-d0 / 60000.0) * (0.3 + 0.3 * beatFar + 1.1 * pulse);
      glow += blackbody(980.0 + 220.0 * clamp(veins, 0.0, 1.0)) * 0.03 * smoothstep(0.03, 0.55, veins) * uEmber.x;
    }
    // (Fire seen by an open camera goes to a deep orange, never to white: the red is held and the rest follows it.)
    // (The whole lake is held down together when it swells, so the net of cracks keeps standing over the skin between them.)
    glow *= mix(1.0, 1.0 / ((1.0 + (0.3 - 0.17 * min(hit, 1.0) * min(crowd, 1.0)) * glow.r * uGain) * (1.0 + 0.9 * crowd)), uEmber.x);
    glow.gb = mix(glow.gb, min(glow.gb, glow.r * vec2(0.58, 0.13)), uEmber.x);
    // (Between its beats the fire lies low: the beat is seen against it.)
    glow *= mix(1.0, 0.5 + 0.5 * clamp(1.4 * hit, 0.0, 1.0), uEmber.x);
    glow *= 0.5 + 0.5 * uEmber.w;
    // (Held down as it is for the open camera, the fire would lie flat: its swell is laid on after, on the lake and on the rock it lights.)
    glow *= 1.0 + 0.12 * (1.0 - aside) + 0.7 * work;
    // (Once the beat is past the fire is seen to work: its light rises and sinks, never evenly, and round each lesser vent on its
    // own time, none in step with the Heart or with another.)
    float rise = 1.15 + 0.55 * sin(uTime * 2.9 + 0.7) + 0.38 * sin(uTime * 4.7 + 2.1) + 0.4 * (vnoise(vec2(uTime * 2.3, 63.0)) - 0.5);
    for (int i = 0; i < 6; i++) {
      vec2 q = fromLava - VENTS[i].xy;
      rise += 1.6 * exp(-dot(q, q) / 6000.0) * (smoothstep(0.2, 0.8, vnoise(vec2(uTime * (1.15 + 0.31 * float(i)), 41.0 + 9.3 * float(i)))) - 0.5);
    }
    glow *= mix(1.0, max(rise, 0.1), smoothstep(1.4, 3.2, uEmber.y));
  }
#endif

  // ---- the water ----
  // What comes back from under the surface: the map's own shallows, bars and silt over the deep, lit by the sun and the sky.
  // (The lake lies flat: the spits the map ran out into it are under water and throw no shadow on it.)
  if (lakeFar < 1.3) shade = mix(shade, cloudLit, (1.0 - land) * (1.0 - smoothstep(1.1, 1.3, lakeFar)));
  // (So do the pools: the bakes of light know nothing of them.)
  // (Deep water throws little of the sun back toward the eye: a cloud's shadow on it is faint, never a blot.)
  if (inBed > 0.0) shade = mix(shade, mix(cloudLit, 1.0, 0.7), (1.0 - land) * inBed);
  float day = dayAt(xz);
  vec3 light = uSunColour * uSunDir.y * shade * day + skyIrradiance(level) * (0.5 + 0.5 * day);
  if (uDusk > 0.0) light = sunLightAt(sunH, day) * mix(uSunDir.y, max(sunH, 0.0), uTerm.w) * shade + skyIrradiance(level) * skyLightAt(sunH, day) + moonAt(sunH) * uMoonDir.y;
  shallow = mix(shallow, 0.06, river);
  // (The strait shoals to its shores and is dark down its middle: the map has land there and tells nothing of its depth.)
  shallow = mix(shallow, 0.75 * exp(min(coastKm, 0.0) / 4.0) * (1.0 - land), smoothstep(0.05, 0.25, strait));
  float pale = pow(shallow, 1.3);
  // (From far the shallows along the coasts are a clear teal.)
  vec3 shoal = mix(max(ground * 0.34, vec3(0.006, 0.035, 0.04)), vec3(0.011, 0.075, 0.085) * (0.5 + 0.9 * pale * (1.0 - 0.45 * pale)), 0.6 * smoothstep(240.0, 640.0, uViewKm));
  // (From orbit the open sea has a bed of its own, and other land and ice stand in it: land/ocean.ts.)
  vec3 seaDeep = DEEP;
  float seaAir = 1.0;
#ifdef ORBIT
  float seaSeen = oceanSeen(uViewKm);
  vec3 seaBed = oceanBedAt(xz);
  vec3 seaLand = oceanLandAt(xz);
  seaDeep = oceanDeep(seaBed, seaSeen);
  seaAir = oceanAir(seaBed, seaSeen);
#endif
  vec3 bed = mix(seaDeep, shoal, pale);
  // The shelf: the water is pale over the ground that runs out under it from the shore, a few km here and tens of km there, and the
  // rivers (which the bake draws as water) lie shallow in their beds.
  float shelfLen = 6.0;
  if (high && land < 1.0) shelfLen = mix(6.0, 55.0, smoothstep(0.25, 0.75, readTile(uCloudTile, xz / 620.0 + vec2(0.71, 0.13), 1.0 / 620.0, 2.0).r));
  // The inlet beside the Eye is a flooded valley. Only its slip-sided banks hold a thin visible shelf.
  float inlet = (1.0 - smoothstep(0.70, 1.24, length(inBay))) * smoothstep(2.1, 2.55, lakeFar)
    * smoothstep(104.0, 250.0, uViewKm) * (1.0 - smoothstep(740.0, 1060.0, uViewKm));
  float inletBottom = inlet * (1.0 - land) * smoothstep(1.5, 17.0 + 9.0 * nBay, -coastKm);
  shelfLen = mix(shelfLen, 8.5, inlet);
  // (Not over the drowned ground west of the skull, which has its own shelf below: its low islands would show as spots.)
  float onShelf = exp(min(coastKm, 0.0) / shelfLen) * (1.0 - land) * smoothstep(100.0, 200.0, uViewKm) * (1.0 - smoothstep(0.0, 0.22, west)) * (1.0 - shut) * (1.0 - 0.55 * smoothstep(0.05, 0.3, strait));
#ifdef BODY
  onShelf *= 1.0 - bodyDrain;
#endif
  bed = mix(bed, mix(vec3(0.006, 0.04, 0.052), vec3(0.03, 0.105, 0.1), onShelf * onShelf), 0.75 * onShelf);
  // (A river carries the country's silt: brown green water, dark beside its banks, paler where it runs wide toward its mouth.)
  if (river > 0.0) bed = mix(bed, mix(vec3(0.012, 0.026, 0.024), vec3(0.06, 0.05, 0.026), smoothstep(-0.2, -2.5, coastKm) * (0.4 + 0.6 * vnoise(xz / 14.0))), 0.9 * river);
  // (The strait is deep down its middle.)
  bed *= mix(1.0, 0.4, strait * smoothstep(0.8, 6.0, -coastKm));
  // (A lake the land shuts in is pale at its edge only and dark over its deep.)
  bed *= mix(1.0, mix(0.85, 0.3, smoothstep(0.5, 9.0, -coastKm)), shut * smoothstep(100.0, 200.0, uViewKm) * smoothstep(1.3, 1.8, lakeFar));
  // (From orbit the coasts stand on wide shelves: the water pales to teal over them by depth, broken by shoals and channels, no line.)
  float shelfWide = (1.0 - land) * smoothstep(0.1, 0.34, mix(0.0, broadB, inWide)) * smoothstep(600.0, 1100.0, uViewKm) * (1.0 - smoothstep(0.0, 0.35, west)) * smoothstep(0.95, 1.3, length(inSkull));
#ifdef BODY
  shelfWide *= 1.0 - bodyDrain;
#endif
  if (shelfWide > 0.0) {
    float shoalAt = readTile(uCloudTile, xz / 330.0 + vec2(0.45, 0.25), 1.0 / 330.0, 1.0).g;
    bed = mix(bed, mix(vec3(0.008, 0.05, 0.062), vec3(0.03, 0.115, 0.11), shelfWide * smoothstep(0.4, 0.7, shoalAt)), 0.6 * shelfWide * (0.4 + 0.6 * smoothstep(0.3, 0.6, shoalAt)));
  }
  // (From orbit the waters inside the skull lie dark: its sockets.)
  bed = mix(bed, DEEP, 0.8 * (1.0 - smoothstep(0.85, 1.15, length(inSkull))) * smoothstep(600.0, 1100.0, uViewKm));
  // (The drowned shelf west of the skull: teal over pale ground, deepening away from the coast.)
  bed = mix(bed, vec3(0.01, 0.06, 0.07) * (0.55 + 0.75 * shelf), 0.88 * shelf);
  bed = mix(bed, vec3(0.0024, 0.0075, 0.0195), 0.89 * inletBottom * (1.0 - river));
  // The red of the pan carried out to sea: sediment in the water, thinning as it goes.
  bed = mix(bed, vec3(0.3, 0.06, 0.02), 0.85 * plume * (1.0 - land));
  // (South of it, round the lower leg, three rivers reach the sea and the current carries their silt away: land/ocean.ts.)
#ifdef ORBIT
  bed = oceanSilt(bed, seaBed, seaSeen * (1.0 - land));
#endif
  // The lake of the Eye and the pools beside it, one water: its colour is its depth and what stands in it. Deep navy over the
  // deep, darkest far from any shore; a shelf at the shore where the bed shows through, grey green; over the shelf the silt the
  // bed map holds, amber, dense at the shore and thinning out in threads, broken into grain; and the pale bars of the delta.
  vec2 lakeAt = (xz - uLakeMid) / uLakeSize;
  float lakeR = length(lakeAt);
  float lakeFinish = 0.0;
#ifndef BODYONLY
  lakeFinish = smoothstep(0.80, 1.11, uTime) * (1.0 - smoothstep(610.0, 1030.0, uViewKm))
    * inBed * (1.0 - isPool) * (1.0 - smoothstep(1.07, 1.40, lakeR));
#endif
#ifdef BODYONLY
  // From orbit the Eye still shoals over its own bed, but the sediment below the centre never glows through.
  float eyeOrbit = 0.38 * provinceSeen * inBed * (1.0 - isPool)
    * (1.0 - smoothstep(1.07, 1.40, lakeR)) * (1.0 - 0.90 * uEmber.x);
#endif
  if (inBed > 0.0 && land < 1.0) {
    float depthKm = max(-bedKm, 0.0);
    float grainA = vnoise(xz * 0.9 + 3.0 + vec2(uTime * 0.01, 0.0));
    float grainB = vnoise(xz * 3.1 + 11.0);
    float grainC = pixelKm < 0.2 ? vnoise(xz * 9.7 + 5.0) : 0.5;
    float grain = 0.45 * grainA + 0.35 * grainB + 0.2 * grainC;
    float siltIn = bedMap.g + 0.3 * (grain - 0.5) * smoothstep(0.0, 0.25, bedMap.g);
    // (Under the east wall the shoal is as wide as on the west, in tongues of unlike length: the picture hides it under mist.)
    if (lakeAt.x > -0.1 && lakeR < 1.35 && depthKm < 19.5) {
      float eastShoal = smoothstep(-0.1, 0.5, lakeAt.x) * (1.0 - smoothstep(1.15, 1.35, lakeR)) * (1.0 - smoothstep(0.15, 1.0, depthKm / (0.6 + 16.0 * nBay * (1.0 - nMid) + 2.5 * grainA * grainB)));
      siltIn = max(siltIn, eastShoal * (0.35 + 0.9 * grain));
    }
    // (The lake north east of it carries its silt along its south and east shore, as the first approved picture has it.)
    if (lakeR > 1.25 && lakeAt.y < -0.05) {
      float northShoal = smoothstep(1.25, 1.5, lakeR) * (1.0 - smoothstep(0.0, 0.5, lakeAt.y + 0.55)) * smoothstep(-0.5, 0.5, lakeAt.x + lakeAt.y - 0.2 + 0.4 * (grainA - 0.5)) * (1.0 - smoothstep(0.15, 1.0, depthKm / (0.8 + 9.0 * nBay * nMid)));
      siltIn = max(siltIn, northShoal * (0.4 + 0.9 * grain));
    }
    float dens = smoothstep(0.08, 0.62, siltIn);
    // (The shelf under the shore is seen through the water, grey green; it falls away over some kilometres to navy, and the
    // middle of the lake, far from any shore, is near black.)
    // (From high up the lake is a few hundred pixels: there it is the dark eye of the second and third approved pictures.)
    float fromHigh = smoothstep(90.0, 200.0, uViewKm);
    // (A pool a few kilometres across has a shelf of some hundreds of metres.)
    float shelfKm = (3.2 + 3.0 * (1.0 - nBay)) * mix(1.0, 0.25, fromHigh) * mix(1.0, 0.3, isPool);
    vec3 deep = mix(mix(vec3(0.03, 0.058, 0.062), vec3(0.018, 0.03, 0.033), fromHigh), mix(vec3(0.0052, 0.019, 0.042), vec3(0.002, 0.0068, 0.0175), fromHigh), 1.0 - exp(-depthKm / shelfKm));
    float farOut = 0.5 - nWide;
    deep = mix(deep, vec3(0.0005, 0.0022, 0.0075), 0.55 * smoothstep(3.0, 14.0, depthKm + 6.0 * farOut) + 0.45 * (1.0 - smoothstep(0.2, 0.85, lakeR + 0.3 * farOut)) * step(lakeR, 1.0));
    // (Thin silt over the deep is a dark olive veil; where it stands thick, and over the shelf, it is ochre.)
    vec3 amber = mix(vec3(0.03, 0.026, 0.014), vec3(0.22, 0.108, 0.018), smoothstep(0.3, 0.95, siltIn) * (0.45 + 0.55 * exp(-depthKm / 4.0))) * (0.7 + 0.6 * grain);
    // (From high up the band is a few pixels wide: it holds its colour there, as the second approved picture has it.)
    amber *= 1.0 + 0.4 * smoothstep(90.0, 230.0, uViewKm);
    vec3 eye = mix(deep, amber, dens);
    float bars = smoothstep(0.12, 0.55, bedMap.b * (0.75 + 0.5 * grainB));
    eye = mix(eye, mix(vec3(0.16, 0.115, 0.06), vec3(0.34, 0.28, 0.18), smoothstep(0.45, 0.9, bedMap.b)) * (0.7 + 0.6 * grainB), 0.85 * bars);
    float bottomSeen = lakeFinish;
#ifdef BODYONLY
    bottomSeen = max(bottomSeen, eyeOrbit);
#endif
    if (bottomSeen > 0.0) {
      vec3 bottom = textureLod(uBathymetry, clamp(uvBed, 0.0, 1.0),
        groundLevel + log2(uBedRect.z * float(textureSize(uBathymetry, 0).x))).rgb;
      // The east wall's notches are made at run time. Correct just their lip, not the enclosed floor of the lake.
      float bankCorrection = clamp(depthKm - max(-shoreKm(bedMap.r, uBedKm), 0.0), -3.5, 3.5);
      float bath = max(0.0, 42.0 * bottom.r * bottom.r + bankCorrection * (1.0 - smoothstep(2.0, 8.0, depthKm)));
      vec3 sediment = mix(vec3(0.041, 0.092, 0.087), vec3(0.34, 0.158, 0.034), bottom.g);
      sediment *= 0.76 + 0.40 * bottom.b + 0.17 * (grain - 0.5);
      vec3 transmission = exp(-bath * vec3(0.89, 0.45, 0.29) * mix(1.16, 0.74, bottom.g));
      vec3 bathColour = vec3(0.0009, 0.0042, 0.0136) + sediment * transmission;
      float suspended = smoothstep(0.15, 0.65, bedMap.g) * (0.26 + 0.74 * exp(-bath / 7.0));
      bathColour += vec3(0.101, 0.058, 0.015) * suspended * (0.79 + 0.31 * grain);
      // The southwest hook is a silt bar, not a stripe cut across the depth field.
      float hook = smoothstep(-0.88, -0.49, lakeAt.x) * (1.0 - smoothstep(-0.37, -0.19, lakeAt.x))
        * smoothstep(0.14, 0.40, lakeAt.y) * (1.0 - smoothstep(0.62, 0.83, lakeAt.y))
        * smoothstep(0.22, 0.65, bedMap.g);
      bathColour = mix(bathColour, eye, max(0.95 * hook, 0.87 * bars));
      eye = mix(eye, bathColour, bottomSeen);
    }
    bed = mix(bed, eye, inBed);
  }
  // (The crater lake north of it: its shallows amber on one side, thin on the other.)
  bed = mix(bed, mix(vec3(0.11, 0.05, 0.005), vec3(0.3, 0.17, 0.03), smoothstep(0.8, 0.98, upperR)), upper * smoothstep(0.5 + 0.3 * vnoise(inUpper * 2.3 + 7.0), 0.98, upperR) * (0.35 + 0.65 * smoothstep(-0.6, 0.6, inUpper.x + inUpper.y)));
  // (The stream runs clear and cold out of the lake: blue green over its bed.)
  bed = mix(bed, vec3(0.004, 0.015, 0.032), 0.92 * stream);
  vec3 water = bed * light / 3.14159;
  // The surface is a photograph of sea under the sun from orbit (mat/glitter.jpg), read for how much each patch of it throws back:
  // lanes of wind, slicks, swell. It is laid at the size at which one of its texels is about a pixel, in octaves, and it drifts.
  float seaOctave = max(log2(max(pixelKm * 1024.0 * 1.2 / 400.0, 1e-3)), -2.0);
  float seaLower = floor(seaOctave);
  float seaShare = smoothstep(0.15, 0.85, seaOctave - seaLower);
  vec2 sw = xz - uTime * vec2(0.5, 0.22);
  float layS = 400.0 * exp2(seaLower);
  // (Read only where there is water, and one lay only where the other has no share.)
  float sparkle = 1.0;
  if (land < 1.0) {
    vec3 gl = vec3(0.0);
    if (seaShare < 1.0) gl += (1.0 - seaShare) * readTile(uMatGlitter, mat2(0.8, 0.6, -0.6, 0.8) * sw / layS + 0.37 * seaLower, 1.0 / layS, 0.0).rgb;
    if (seaShare > 0.0) gl += seaShare * readTile(uMatGlitter, mat2(-0.28, 0.96, -0.96, -0.28) * sw / (2.0 * layS) + 0.37 * (seaLower + 1.0), 0.5 / layS, 0.0).rgb;
    sparkle = clamp(dot(gl, vec3(0.3, 0.55, 0.15)) / 0.0575, 0.4, 2.6);
  }
  // The water of the lake, from near: a photograph of dark still water under wind (mat/lakewater.jpg), 20 km a repeat, and again at 7.
  float inLakeWater = max(1.0 - smoothstep(1.0, 1.25, lakeR), inBed);
  float ruffle = 0.0;
#ifdef NEAR
  if (inLakeWater > 0.0 && pixelKm < 0.6 && land < 1.0) {
    // (Laid at the size at which one of its texels is about a pixel, in octaves, as the sea is: two lays that cross, each on its own wind.)
    float lakeOctave = max(log2(pixelKm * 1024.0 * 1.1 / 20.0), -1.0) - 1.4;
    float lakeLower = floor(lakeOctave);
    float lakeShare = smoothstep(0.15, 0.85, lakeOctave - lakeLower);
    float layL = 20.0 * exp2(lakeLower);
    vec2 la = mat2(0.8, 0.6, -0.6, 0.8) * (xz - uTime * vec2(0.22, 0.09));
    vec2 lb = mat2(-0.28, 0.96, -0.96, -0.28) * (xz + uTime * vec2(0.05, 0.16));
    float l1 = mix(dot(readTile(uMatLakewater, la / layL + 0.37 * lakeLower, 1.0 / layL, 0.0).rgb, vec3(0.3, 0.55, 0.15)), dot(readTile(uMatLakewater, la / (2.0 * layL) + 0.37 * (lakeLower + 1.0), 0.5 / layL, 0.0).rgb, vec3(0.3, 0.55, 0.15)), lakeShare) / 0.0138;
    float l2 = mix(dot(readTile(uMatLakewater, lb / (1.6 * layL) + 0.4 + 0.21 * lakeLower, 0.625 / layL, 0.0).rgb, vec3(0.3, 0.55, 0.15)), dot(readTile(uMatLakewater, lb / (3.2 * layL) + 0.4 + 0.21 * (lakeLower + 1.0), 0.3125 / layL, 0.0).rgb, vec3(0.3, 0.55, 0.15)), lakeShare) / 0.0138;
    // (And broad lanes where the wind lies on the water, a few kilometres across.)
    float lanes = readTile(uCloudTile, mat2(0.9, 0.44, -0.44, 0.9) * (xz - uTime * vec2(0.3, 0.1)) / vec2(64.0, 47.0), 1.0 / 47.0, 3.5).b;
    float lakeLight = clamp(0.7 + 0.3 * (0.55 * l1 + 0.45 * l2) * (0.85 + 0.3 * lanes), 0.6, 1.9);
    // (From high up it is dark still water, at any size of frame.)
    ruffle = inLakeWater * (1.0 - smoothstep(0.2, 0.6, pixelKm)) * (1.0 - smoothstep(100.0, 230.0, uViewKm));
    sparkle = mix(sparkle, lakeLight, ruffle);
  }
#endif
  // The sky on the surface, and the sun on its waves: the glint lies where the surface of the planet leans half way to the sun.
  float calm = readTile(uCloudTile, xz / 1900.0 + vec2(0.5, 0.2), 1.0 / 1900.0, 2.0).b;
  // The image of the sun on the sea: a small hot core, silver round it, falling away softly with no edge. It slides west along the
  // coast as the planet turns under the sun (uGlint is where it lies on the titan frame).
  // (It is drawn out toward the edge of the planet, as the sun's image is on a curved sea.)
  vec2 glintAt = (xz - uGlint - (uTime - 8.1) * vec2(-9.0, -8.0)) * vec2(1.0, 0.48);
  // (As the sun sets its image slides off toward it, and dies.)
  if (uDusk > 0.0) glintAt = (xz - uGlint - (uTime - 8.1) * vec2(-9.0, -8.0) - uCalm.y * normalize(uSunDir.xz)) * vec2(1.0, 0.48);
  if (uLive > 0.0) glintAt -= uLive * vec2(-20.0, 0.0) * vec2(1.0, 0.48);
  float glint = exp(-pow(dot(glintAt, glintAt) / 55000.0, 0.463));
  float fresnel = 0.02 + 0.98 * pow(1.0 - mu * 0.9, 5.0);
  vec3 waterBed = water;
  water += uSkyColour * (0.003 + 0.028 * fresnel) * sparkle * (0.4 + 0.6 * shade) * (0.5 + 0.5 * seaAir);
  // On the lake, from near, the wind is seen on the water: lanes of ruffled surface that take the sky.
#ifdef NEAR
  water += uSkyColour * 0.006 * max(sparkle - 0.7, 0.0) * ruffle;
  // (And the sky lies on it by the angle it is seen at: a sheen that grows toward the side of the sun, and there, soft and wide
  // on the ruffled water, the sun's own image.)
  if (inBed > 0.0 && land < 1.0 && lakeR < 1.3 && uViewKm < 230.0) {
    // (The water is ruffled, so the sun's image is not a point far off toward the sun but a wide soft patch well up from it.)
    // (From this height the whole lake is seen at nearly one angle, so the sheen is laid by place: it grows across the water
    // toward the sun, and the sun's image lies on that side, shifted a little as the eye moves.)
    vec2 sunSide = normalize(uSunDir.xz);
    float sheen = smoothstep(-1.3, 1.1, dot(lakeAt, sunSide));
    vec2 glintOff = lakeAt - 0.42 * sunSide - vec2(-0.16, 0.0) + 0.5 * view.xz / max(view.y, 0.2);
    glintOff = vec2(dot(glintOff, sunSide), dot(glintOff, vec2(-sunSide.y, sunSide.x)) * 0.62);
    float lanes = (0.62 + 0.38 * smoothstep(0.2, 0.8, vnoise(xz * vec2(0.05, 0.19) + 17.0))) * (0.6 + 0.4 * sparkle);
    float sunOn = exp(-pow(dot(glintOff, glintOff) / 0.06, 0.62)) * lanes;
    water += inBed * (uSkyColour * 0.006 * sheen * sheen * (0.5 + 0.5 * sparkle) + uSunColour * vec3(0.9, 0.95, 1.0) * 0.003 * sunOn) * (0.85 + 0.15 * shade) * (1.0 - smoothstep(100.0, 230.0, uViewKm)) * step(lakeR, 1.3) * (1.0 - lakeFinish);
  }
  if (lakeFinish > 0.0 && land < 1.0) {
    vec2 windAt = xz - uTime * vec2(0.27, 0.07);
    vec3 wind = rockField((mat2(0.91, -0.42, 0.42, 0.91) * windAt) / vec2(10.8, 1.65));
    vec3 crosswind = rockField((mat2(0.44, 0.90, -0.90, 0.44) * windAt) / vec2(4.8, 0.77) + 17.0);
    float gust = readTile(uCloudTile, windAt / 67.0 + 0.22, 1.0 / 67.0, 2.4).b;
    float calmBank = smoothstep(0.0, 4.0, -bedKm);
    vec2 slopeWater = calmBank * (wind.yz * 0.034 + crosswind.yz * 0.048
      * (1.0 - smoothstep(0.21, 0.73, pixelKm))) * (0.35 + gust);
    vec3 waterNormal = normalize(vec3(-slopeWater.x, 1.0, -slopeWater.y));
    float cosView = clamp(dot(view, waterNormal), 0.0, 1.0);
    float interfaceLight = 0.020 + 0.98 * pow(1.0 - cosView, 5.0);
    vec3 reflected = reflect(-view, waterNormal);
    float horizon = pow(1.0 - max(reflected.y, 0.0), 2.8);
    float intoSun = smoothstep(0.20, 0.89, dot(reflected, uSunDir));
    float raked = pow(max(dot(waterNormal, normalize(view + uSunDir)), 0.0), mix(24.0, 100.0, calmBank));
    vec3 skyRadiance = uSkyColour * (0.072 + 0.94 * horizon + 0.21 * intoSun);
    // Wind slicks change the roughness of the reflected sky, never the colour of the lake floor.
    float slick = mix(0.58, 1.42, smoothstep(0.32, 0.68, 0.62 * wind.x + 0.19 * crosswind.x + 0.19 * gust));
    skyRadiance *= mix(1.0, slick, calmBank);
    vec3 lakeReflection = interfaceLight * skyRadiance + uSunColour * (0.028 * raked) * (0.5 + 0.5 * gust);
    water += lakeFinish * lakeReflection * (0.6 + 0.4 * shade);
  }
#endif
  // (Near its middle the sea is one sheet of light; out in the skirt the wind lanes and slicks of the surface show in it.)
  vec3 glare = uSunColour * mix(mix(vec3(0.86, 0.93, 1.0), vec3(1.0, 0.84, 0.6), smoothstep(700.0, 1300.0, uViewKm)), vec3(1.0, 0.9, 0.78), smoothstep(0.03, 0.5, glint)) * mix(0.25, 0.4, smoothstep(0.25, 0.7, glint)) * glint * (0.9 + 0.2 * calm);
  vec3 waterSky = water;
  if (uDusk > 0.0) glare *= sunTint(max(uSunDir.y, 0.0)) * uCalm.z;
  // (From orbit no wave is seen in the sun's image: it is smooth, and what breaks it is slicks of calm water, darker, and the
  // long lanes of the wind.)
  float surface = mix(0.4 + 0.6 * sparkle, 0.5 + 0.5 * sparkle, glint);
  float fromOrbit = smoothstep(500.0, 1100.0, uViewKm);
  if (fromOrbit > 0.0 && glint > 0.004 && land < 1.0) {
    vec2 lane = mat2(0.86, 0.5, -0.5, 0.86) * (xz + uTime * vec2(2.0, 0.7)) / vec2(420.0, 70.0);
    float slicks = mix(0.74, 0.98, smoothstep(0.1, 0.9, calm)) * (0.86 + 0.28 * vnoise(lane)) * (0.92 + 0.16 * vnoise(xz / 37.0 + 11.0));
    surface = mix(surface, slicks, fromOrbit);
  }
  water += glare * (0.35 + 0.65 * shade) * surface;
  vec3 waterGlare = water;

  // (From orbit the sea is seen through the blue of the air over it.)
  water += mix(vec3(0.0028, 0.0062, 0.0085) * smoothstep(150.0, 450.0, uViewKm), vec3(0.003, 0.007, 0.011), smoothstep(700.0, 1300.0, uViewKm)) * (0.5 + 0.5 * shade) * seaAir;
  if (uDusk > 0.0) {
    // The sky's image on the sea goes with the sky, the air over it with the air; and at night a faint cold sheen lies toward the moon.
    vec2 fromSheen = xz - uTerm.xy - 1500.0 * normalize(uMoonDir.xz);
    vec3 sheen = moonAt(sunH) * (0.002 + 0.006 * exp(-dot(fromSheen, fromSheen) / 3.0e6) * (0.6 + 0.4 * sparkle)) * (0.5 + 0.5 * shade);
    // (The moon does not reach the bed of the sea: by night only the surface is seen.)
    water = waterBed * (1.0 - 0.9 * uEmber.x) + (waterSky - waterBed) * skyLightAt(sunH, day) + (waterGlare - waterSky) + (water - waterGlare) * airLightAt(sunH) + sheen;
    // (Under the moon the sea has almost no colour.)
    water = mix(water, vec3(dot(water, vec3(0.3, 0.55, 0.15))) * vec3(0.8, 0.96, 1.2), 0.8 * uEmber.x);
  }
#ifdef ORBIT
  water = oceanOther(water, seaLand, seaBed, light, glare, xz, mu, seaSeen);
#endif
  // (The air over the glint is bright too: the land that stands in it is seen through that light.)
  // (A hollow is darker than a crest: less of the sky reaches it.)
  earth *= mix(1.0, 0.62 + 0.76 * skyShare, smoothstep(100.0, 200.0, uViewKm));
  if (mouths > 0.0) earth = mix(earth, mouthTone * light / 3.14159 * (0.1 + 0.9 * mouthLit), mouths);
  // The shore: a pale line of beach on the land's side, broken where the coast is rock, and surf on the water's side, broken too.
  float lineKm = max(1.1 * pixelKm, 0.25);
  float coastSeen = smoothstep(100.0, 200.0, uViewKm) * (1.0 - uEmber.x);
  bool shoreNear = high && abs(coastKm) < lineKm;
  float beachAt = 0.0;
  if (shoreNear) beachAt = smoothstep(0.35, 0.6, readTile(uCloudTile, xz / 310.0 + vec2(0.11, 0.57), 1.0 / 310.0, 1.0).g);
  float beach = (1.0 - smoothstep(0.2 * lineKm, 0.9 * lineKm, coastKm)) * land * beachAt * coastSeen * smoothstep(1.3, 1.8, lakeFar) * (1.0 - inBed) * (1.0 - smoothstep(0.05, 0.25, strait));
#ifdef BODY
  beach *= 1.0 - 0.96 * bodyDrain;
#endif
  earth = mix(earth, vec3(0.42, 0.38, 0.3) * light / 3.14159, 0.5 * beach);
  // (Surf stands where the open sea meets the coast, on some reaches of it and not on others, and never up a river.)
  float surfAt = 0.0;
  if (shoreNear) surfAt = smoothstep(0.45, 0.7, readTile(uCloudTile, xz / 230.0 + vec2(0.63, 0.21) + uTime * vec2(0.0004, 0.0003), 1.0 / 230.0, 0.0).b) * smoothstep(0.35, 0.6, vnoise(xz / 9.0 + uTime * 0.05));
  float surf = (1.0 - smoothstep(0.15 * lineKm, 0.8 * lineKm, -coastKm)) * step(coastKm, 0.0) * (1.0 - land) * (1.0 - river) * (1.0 - drowned) * surfAt * coastSeen * (1.0 - shut) * smoothstep(1.3, 1.8, lakeFar);
#ifdef BODY
  surf *= 1.0 - bodyDrain;
#endif
${BODY_SURF}
  water = mix(water, vec3(0.62, 0.66, 0.68) * light / 3.14159, 0.7 * surf);
  vec3 colour = mix(water, earth + 0.4 * glare, land);
  // (By night the low coast has no line: the wet plain is a shade over the sea beside it and the land rises out of that into the moon's light.)
  if (uDusk > 0.0) colour = mix(colour, max(colour, water) * 0.35 + water * 0.95, 0.8 * (1.0 - smoothstep(0.04, ${BODY_WET}, height)) * land * uEmber.x);
  // (A pale crust lies at the foot of the lake's rim, where the water has stood higher.)
  // (And below it, at the water, a narrow band of wet ground, dark, wide in one reach and a thread in the next.)
#ifdef NEAR
  float wetW = 0.02;
  if (inBed > 0.0) wetW = 0.006 + 0.034 * vnoise(fromLake * 9.0 + 2.0) * vnoise(fromLake * 23.0 + 12.0);
  colour *= 1.0 + 0.4 * (1.0 - smoothstep(0.0, 0.035, abs(shoreR - 0.975 - wetW))) * smoothstep(0.35, 0.6, vnoise(xz * 0.23 + 3.0)) * land * (1.0 - smoothstep(150.0, 400.0, uViewKm)) * (1.0 - lakeFinish);
  colour *= mix(vec3(1.0), vec3(0.5, 0.46, 0.42), (1.0 - smoothstep(0.93 + 0.5 * wetW, 0.93 + wetW, shoreR)) * land * (1.0 - smoothstep(250.0, 600.0, uViewKm)) * (1.0 - lakeFinish));
  if (lakeFinish > 0.0 && bedKm < 3.0 && land > 0.0) {
    float crack = vnoise(mat2(0.8, -0.6, 0.6, 0.8) * xz * vec2(0.29, 0.83));
    float roughBand = 0.39 + 1.36 * bedMap.g * (0.2 + 0.8 * nFine);
    float wetPatch = smoothstep(0.27, 0.78, crack + 0.19 * nMid) * (1.0 - smoothstep(0.18 * roughBand, roughBand, bedKm));
    colour *= mix(vec3(1.0), vec3(0.53, 0.56, 0.57), lakeFinish * wetPatch * land);
  }
  // (The stain of the silt on the rock of the shore.)
  colour *= mix(vec3(1.0), vec3(1.02, 0.7, 0.4), 0.85 * stain * land * (1.0 - smoothstep(250.0, 600.0, uViewKm)));
#endif

  // ---- the air between the surface and the eye: more of it toward the edge of the planet, less over the high ground ----
  float path = 1.0 / max(mu, 0.12);
  float far = smoothstep(120.0, 900.0, uViewKm);
  // From orbit the haze is thin straight down and grows toward the edge of the planet, where it lifts the darks to blue grey.
  float beyond = max(path - 1.5, 0.0);
  float air = 1.0 - exp(-(mix(0.014, 0.011, far) * path + 0.0005 * far * beyond * beyond) * (1.0 - 0.5 * height * land));
  vec3 underAir = colour;
  colour = mix(colour, mix(uAirColour, vec3(0.08, 0.19, 0.27), 0.6 * far) * (0.4 + 0.6 * shade), air);
  if (uDusk > 0.0) colour = mix(underAir, mix(uAirColour, vec3(0.08, 0.19, 0.27), 0.6 * far) * (0.4 + 0.6 * shade) * airLightAt(sunH), air);
  // (The skin of the lake of fire is black rock: the moon shows nothing of it.)
  if (uDusk > 0.0) colour *= 1.0 - 0.85 * lakeNight;
  colour += glow * (1.0 - 0.5 * air);

  // ---- the handoff: the rise begins inside the cloud that lies over the lake (join/). Under it, until the maps of the lake are near
  // enough to their own size to be water, the lake is its own deep colour with the wind on it ----
  // (Only the deep water: the shore, the amber rim and the land round them are in the frame from the first frame of the rise.)
#ifdef NEAR
  if (uHand.x > 0.0) colour = mix(colour, uHandWater * (0.62 + 0.5 * sparkle), uHand.x * (1.0 - land) * (1.0 - smoothstep(0.5, 0.82, shoreR + 0.07)));
#endif

  // ---- one part drawn alone ----
  vec2 inLake = (xz - uLakeMid) / uLakeSize;
  float lake = (1.0 - land) * (1.0 - smoothstep(1.0, 1.12, length(inLake)));
  vec2 inPan = (xz - uSalt) / vec2(150.0, 118.0);
  float pan = land * (1.0 - smoothstep(0.8, 1.1, length(inPan)));
  float show = 1.0;
  if (uOnly > 0.5) show = (1.0 - land) * (1.0 - lake);
  if (uOnly > 1.5) show = land * (1.0 - pan);
  if (uOnly > 2.5) show = pan;
  if (uOnly > 3.5) show = lake;
  if (uOnly > 4.5) { show = 1.0; colour = glow; }
  colour *= show;

  gl_FragColor = vec4(rigOut(colour), 1.0);
}`;

export function create(ctx: Context): Piece {
  const maps = LEVELS.map((l) => ctx.assets.texture(`maps/map-${l.name}.jpg`, { kind: 'colour', repeat: false }));
  const shores = LEVELS.map((l) => ctx.assets.texture(`land/shore-${l.name}.png`, { kind: 'data', repeat: false }));
  const lights = LEVELS.map((l) => ctx.assets.texture(`land/light-${l.name}.jpg`, { kind: 'data', repeat: false }));
  const bakeKm = (i: number): number => {
    const image = (shores[i] as THREE.Texture).image as { width?: number } | undefined;
    return ((LEVELS[i] as Level).width * KM) / (image?.width ?? 2048);
  };
  const reliefs = LEVELS.map((l) => ctx.assets.texture(`land/relief-${l.name}.jpg`, { kind: 'data', repeat: false }));
  const talus = LEVELS.map((l) => ctx.assets.texture(`land/talus-${l.name}.jpg`, { kind: 'data', repeat: false }));
  const rect = (l: Level): THREE.Vector4 => new THREE.Vector4(...l.rect);
  const rects = LEVELS.map(rect);
  // Km of one texel of each map: read from the picture once it is in, since larger copies of the maps may replace these.
  const texelKm = (i: number): number => {
    const image = (maps[i] as THREE.Texture).image as { width?: number } | undefined;
    return ((LEVELS[i] as Level).width * KM) / (image?.width ?? 1672);
  };

  const own = { value: 0 };
  const uniforms: Record<string, THREE.IUniform> = {
    ...ctx.rig.uniforms,
    uSolo: own,
    uMapWide: { value: maps[0] },
    uReliefWide: { value: reliefs[0] },
    uRectWide: { value: rects[0] },
    uMapClose: { value: maps[1] },
    uShoreWide: { value: shores[0] },
    uShoreClose: { value: shores[1] },
    uLightWide: { value: lights[0] },
    uLightClose: { value: lights[1] },
    uTalusWide: { value: talus[0] },
    uTalusClose: { value: talus[1] },
    uTalusCradle: { value: new THREE.Vector2() },
    uBakeKm: { value: new THREE.Vector2(1, 1) },
    uReliefClose: { value: reliefs[1] },
    uRectClose: { value: rects[1] },
    uClose: { value: 0 },
    uTexelKm: { value: new THREE.Vector3(1, 1, 1) },
    // The Builder's photographs of ground (assets-src/reveal/mat/RECIPE.md): colour, and the slope of the range.
    uMatRange: { value: ctx.assets.texture('mat/range.jpg', { kind: 'colour', repeat: true }) },
    uMatPlain: { value: ctx.assets.texture('mat/plain.jpg', { kind: 'colour', repeat: true }) },
    uMatBadland: { value: ctx.assets.texture('mat/badland.jpg', { kind: 'colour', repeat: true }) },
    uMatShelf: { value: ctx.assets.texture('mat/shelf.jpg', { kind: 'colour', repeat: true }) },
    uMatRangeNh: { value: ctx.assets.texture('mat/range-nh.png', { kind: 'data', repeat: true }) },
    uMatGlitter: { value: ctx.assets.texture('mat/glitter.jpg', { kind: 'colour', repeat: true }) },
    uMatLakewater: { value: ctx.assets.texture('mat/lakewater.jpg', { kind: 'colour', repeat: true }) },
    // The bed of the lake of the Eye and of the pools beside it (assets-src/reveal/land/lake/make_lakebed.py): the shore, the silt, the delta.
    uBed: { value: ctx.assets.texture('land/lakebed.png', { kind: 'data', repeat: false }) },
    uBathymetry: { value: ctx.assets.texture('land/bathymetry.jpg', { kind: 'data', repeat: false }) },
    uBedRect: { value: new THREE.Vector4(X(BED.x), Z(BED.y), 1 / (BED.w * KM), 1 / (BED.h * KM)) },
    uBedKm: { value: (BED.w * KM) / 2048 },
    uBasins: { value: ctx.assets.texture('land/basins.png', { kind: 'data', repeat: false }) },
    uBasinsRect: { value: new THREE.Vector4(X(BASINS.x), Z(BASINS.y), 1 / (BASINS.w * KM), 1 / (BASINS.h * KM)) },
    uBasinsKm: { value: (BASINS.w * KM) / 2048 },
    uOnly: { value: 0 },
    uHandWater: { value: new THREE.Color(handoff.water) },
    // x: how much of the deep water of the handoff is left.
    uHand: { value: new THREE.Vector2(1, 0) },
    uLake: { value: new THREE.Vector2(X(AT.lake.x), Z(AT.lake.y)) },
    // The lake as map-d draws it (make_relief.py prints these): its middle, and its half axes.
    uLakeMid: { value: new THREE.Vector2(X(AT.lake.x - 5.9), Z(AT.lake.y + 5.6)) },
    uLakeSize: { value: new THREE.Vector2(62.5 * KM, 57.7 * KM) },
    uLava: { value: new THREE.Vector2(X(AT.lava.x), Z(AT.lava.y)) },
    uThroat: { value: new THREE.Vector2(X(AT.throat.x), Z(AT.throat.y)) },
    uSalt: { value: new THREE.Vector2(X(AT.salt.x), Z(AT.salt.y) + 10 * KM) },
    // Where on the sea the sun's own image lies on the titan frame.
    uGlint: { value: new THREE.Vector2(X(5875), Z(703)) },
    ...oceanUniforms(ctx),
  };
  // Three programs of the one sheet, for cost: what is drawn only from near (the feeder, the rim, the stain, the wind on the lake)
  // is left out of the ones for the heights where none of it is seen, the silt out of the one for near, and the fire of the night
  // out of both until the planet lives. Where one takes over from another all that it leaves out is exactly nothing, so the
  // picture is the same to the bit as that of one program.
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: RIG_VERTEX, fragmentShader: FRAGMENT, defines: { NEAR: 1 } });
  const orbit = new THREE.ShaderMaterial({ uniforms, vertexShader: RIG_VERTEX, fragmentShader: FRAGMENT, defines: { ORBIT: 1 } });
  const night = new THREE.ShaderMaterial({ uniforms, vertexShader: RIG_VERTEX, fragmentShader: FRAGMENT, defines: { ORBIT: 1, NIGHT: 1 } });
  // Three more for the body seen whole (body.ts): one that crosses from the old maps to the body's own pictures as the rise nears
  // its top, and from there one by day and one by night that read the body's pictures alone, in the old ones' places.
  const bodyMap = ctx.assets.texture('land/body-colour.jpg', { kind: 'colour', repeat: false });
  const bodyRelief = ctx.assets.texture('land/body-relief.jpg', { kind: 'data', repeat: false });
  const bodyLight = ctx.assets.texture('land/body-light.jpg', { kind: 'data', repeat: false });
  uniforms.uBodyMap = { value: bodyMap };
  uniforms.uBodyRelief = { value: bodyRelief };
  uniforms.uBodyLight = { value: bodyLight };
  uniforms.uBodyProvinces = { value: ctx.assets.texture('land/provinces.png', { kind: 'data', repeat: false }) };
  uniforms.uBodyWatersheds = { value: ctx.assets.texture('land/body-watersheds.jpg', { kind: 'data', repeat: false }) };
  uniforms.uProvinceRect = { value: new THREE.Vector4(X(PROVINCES.x), Z(PROVINCES.y), 1 / (PROVINCES.w * KM), 1 / (PROVINCES.h * KM)) };
  uniforms.uBodyRelief2 = { value: new THREE.Vector4(BODY_RELIEF, BODY_SHADOW, BODY_FINE, BODY_NIGHT) };
  const crossing = new THREE.ShaderMaterial({ uniforms, vertexShader: RIG_VERTEX, fragmentShader: FRAGMENT, defines: { ORBIT: 1, BODY: 1 } });
  const whole = new THREE.ShaderMaterial({ uniforms, vertexShader: RIG_VERTEX, fragmentShader: FRAGMENT, defines: { ORBIT: 1, BODY: 1, BODYONLY: 1 } });
  const wholeNight = new THREE.ShaderMaterial({ uniforms, vertexShader: RIG_VERTEX, fragmentShader: FRAGMENT, defines: { ORBIT: 1, NIGHT: 1, BODY: 1, BODYONLY: 1 } });
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(90000, 90000).rotateX(-Math.PI / 2), material);
  sheet.frustumCulled = false;
  sheet.renderOrder = 0;
  ctx.scene.add(ctx.parts.built('continent', sheet));
  for (const name of ['sea', 'salt', 'lake', 'lava']) ctx.parts.effect(name, 'built');

  const ONLY: Record<string, number> = { 'reveal/sea': 1, 'reveal/continent': 2, 'reveal/salt': 3, 'reveal/lake': 4, 'reveal/lava': 5 };
  const startWidth = rise.at(RISE_FIRST).w;
  const ease = (a: number, b: number, x: number): number => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

  return {
    setTime: (seconds) => {
      const window = rise.at(RISE_FIRST + seconds * FPS);
      const halfHeight = halfHeightAt(Math.max(0, seconds));
      const seenWhole = halfHeight >= 1380;
      sheet.material = halfHeight < 600 ? material : seenWhole ? (seconds > LIVE_FROM ? wholeNight : whole) : seconds > LIVE_FROM ? night : halfHeight >= BODY_FROM ? crossing : orbit;
      const width = window.w;
      // (As the rise begins the camera may stand off its path: the maps are chosen for where it stands.)
      const [offX, offZ] = startOffsetAt(RISE_FIRST + seconds * FPS);
      const pair = pairFor(window.cx + offX / KM, window.cy + offZ / KM, width, FILM_ASPECT);
      (uniforms.uMapWide as THREE.IUniform).value = maps[pair.coarse];
      (uniforms.uReliefWide as THREE.IUniform).value = reliefs[pair.coarse];
      (uniforms.uRectWide as THREE.IUniform).value = rects[pair.coarse];
      (uniforms.uMapClose as THREE.IUniform).value = maps[pair.fine];
      (uniforms.uReliefClose as THREE.IUniform).value = reliefs[pair.fine];
      (uniforms.uShoreWide as THREE.IUniform).value = shores[pair.coarse];
      (uniforms.uShoreClose as THREE.IUniform).value = shores[pair.fine];
      (uniforms.uLightWide as THREE.IUniform).value = lights[pair.coarse];
      (uniforms.uLightClose as THREE.IUniform).value = lights[pair.fine];
      (uniforms.uTalusWide as THREE.IUniform).value = talus[pair.coarse];
      (uniforms.uTalusClose as THREE.IUniform).value = talus[pair.fine];
      (uniforms.uTalusCradle as THREE.IUniform<THREE.Vector2>).value.set(pair.coarse >= 2 ? 1 : 0, pair.fine >= 2 ? 1 : 0);
      if (seenWhole) {
        (uniforms.uMapWide as THREE.IUniform).value = bodyMap;
        (uniforms.uReliefWide as THREE.IUniform).value = bodyRelief;
        (uniforms.uLightWide as THREE.IUniform).value = bodyLight;
      }
      (uniforms.uBakeKm as THREE.IUniform<THREE.Vector2>).value.set(bakeKm(pair.coarse), bakeKm(pair.fine));
      (uniforms.uRectClose as THREE.IUniform).value = rects[pair.fine];
      (uniforms.uClose as THREE.IUniform<number>).value = pair.mix;
      (uniforms.uTexelKm as THREE.IUniform<THREE.Vector3>).value.set(texelKm(pair.coarse), texelKm(pair.fine), texelKm(0));
      const wide = width / startWidth;
      (uniforms.uHand as THREE.IUniform<THREE.Vector2>).value.set(1 - ease(1, 1.7, wide), 0);
    },
    solo: (part) => {
      const mine = part !== null && part in ONLY;
      (uniforms.uOnly as THREE.IUniform<number>).value = mine ? (ONLY[part] as number) : 0;
      // Four of the five are effects of this one sheet: drawn alone, the sheet must not black itself.
      own.value = mine ? 0 : (ctx.rig.uniforms.uSolo as THREE.IUniform<number>).value;
    },
    dispose: () => {
      sheet.geometry.dispose();
      material.dispose();
      orbit.dispose();
      night.dispose();
      crossing.dispose();
      whole.dispose();
      wholeNight.dispose();
    },
  };
}
