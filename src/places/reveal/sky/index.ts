// Everything that stands over the surface: the cloud at its heights, the cyclone, the storm on the spine, the vapour of the throat, and at the
// edge of the planet the air and the black behind it. Each is a sheet at its own height, so the rise passes them at their own speeds.
// The cloud itself is one field of the world (shared/weather.ts): the surface takes its shade from the same field.
import * as THREE from 'three';
import { AT, KM, LIMB, LIMB_FOLLOW, LIVE_FROM, RISE_FIRST, X, Z, driftAt } from '../shared/anchors';
import { FPS } from '../../../config';
import type { Context, Piece } from '../shared/context';
import { NOISE_GLSL, RIG_GLSL } from '../shared/glsl';
import { BANK_KM, FOG_KM, GROUND_RECT, HIGH_KM, LOW_KM, TRADE_FROM_KM, TRADE_FULL_KM, WEATHER_GLSL } from '../shared/weather';

export const PARTS = ['cloud', 'cyclone', 'storm', 'vapour', 'space', 'atmosphere'] as const;
const MARINE_KM = 6.4;

const UV_VERTEX = /* glsl */ `
varying vec3 vWorld;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

// The light on a cloud top: the sun on the faces turned to it, the sky on all of it, and the air between it and the eye.
const CLOUD_LIGHT_GLSL = /* glsl */ `
// The beat of the Heart on the underside of the cloud that stands over the chest: a dull red, small, come and gone in a second.
vec3 beatOnCloud(vec2 xz) {
  vec2 fromHeart = xz - vec2(${X(AT.lava.x).toFixed(1)}, ${Z(AT.lava.y).toFixed(1)});
  // (By night the fire is on the underside of the cloud all the time, dull, and the beat swells it.)
  if (uDusk > 0.0) return vec3(1.0, 0.2, 0.04) * (0.3 * max(uBeat - 0.12, 0.0) + uEmber.x * 0.012 * (0.4 + 1.6 * uBeat) * (1.0 + emberWork())) * exp(-dot(fromHeart, fromHeart) / 90000.0);
  return vec3(1.0, 0.2, 0.04) * 0.3 * max(uBeat - 0.12, 0.0) * exp(-dot(fromHeart, fromHeart) / 90000.0);
}
// How much air lies between a cloud top and the eye: one over the cosine of the slant, to the thirty fold of the very edge of the
// planet, where the cloud is lost in the haze it is seen along.
float airPath(float mu) {
  float path = 1.0 / sqrt(mu * mu + 0.0009);
  float beyond = max(path - 1.5, 0.0);
  return 0.008 * path + 0.0006 * beyond * beyond;
}
vec3 cloudLight(vec2 xz, float facing, float thick, float high) {
  float mu = limbCos(xz);
  float day = dayAt(xz);
  if (uDusk > 0.0) {
    // Cloud stands over the ground: it keeps the sun a moment after the ground under it has lost it, the high cloud longest.
    // (A top 2.6 km up sees over the curve of the planet by the sine of 1.6 degrees, the ice at 10.5 km by the sine of 3.3.)
    float sunH = sunHeight(xz) + uTerm.w * (0.03 + 0.03 * high);
    float low = mix(uSunDir.y, 0.2 + 0.62 * max(sunH, 0.0), uTerm.w);
    vec3 lit = sunLightAt(sunH, day) * low * (0.3 + 1.3 * clamp(facing, 0.0, 1.0)) * (0.5 + 0.5 * thick);
    vec3 cDusk = 0.72 * (lit + uSkyColour * 0.9 * skyLightAt(sunH, day) + moonAt(sunH) * (0.1 + 0.26 * clamp(facing, 0.0, 1.0)) * (0.5 + 0.5 * thick)) / 3.14159;
    float airDusk = 1.0 - exp(-airPath(mu) * (1.0 - 0.6 * high));
    return exposed(mix(cDusk, uAirColour * 0.7 * airLightAt(sunH), airDusk));
  }
  float sun = uSunDir.y * (0.3 + 1.3 * clamp(facing, 0.0, 1.0)) * (0.5 + 0.5 * thick) * day;
  vec3 c = 0.72 * (uSunColour * mix(vec3(1.0, 0.8, 0.62), vec3(1.0), day) * sun + uSkyColour * 0.9 * (0.5 + 0.5 * day)) / 3.14159;
  float air = 1.0 - exp(-airPath(mu) * (1.0 - 0.6 * high));
  return mix(c, uAirColour * 0.7, air);
}`;

const CLOUD_FRAGMENT = /* glsl */ `
${RIG_GLSL}
${NOISE_GLSL}
${WEATHER_GLSL}
${CLOUD_LIGHT_GLSL}
// The maritime boundary is a pressure footprint, not the shape of the submerged terrain.
float maritimeInfluence(vec2 at) {
  float south = smoothstep(${Z(1560).toFixed(1)}, ${Z(1770).toFixed(1)}, at.y);
  float offArm = at.x - (${X(1740).toFixed(1)} + 0.60 * max(at.y - ${Z(1700).toFixed(1)}, 0.0));
  vec2 fromCyclone = at - vec2(${X(AT.cyclone.x).toFixed(1)}, ${Z(AT.cyclone.y).toFixed(1)});
  float farFromCyclone = smoothstep(1160.0 * 1160.0, 1500.0 * 1500.0, dot(fromCyclone, fromCyclone));
  return south * (1.0 - smoothstep(-135.0, 255.0, offArm)) * farFromCyclone;
}
// Open-air condensate is advected through two ray intersections. It can cross an island without drawing around it.
vec4 maritimeHaze(vec2 at, vec2 toSun, float region, bool above) {
  const mat2 LOW_WIND = mat2(0.86, -0.51, 0.51, 0.86);
  const mat2 HIGH_WIND = mat2(0.96, -0.28, 0.28, 0.96);
  mat2 wind = above ? HIGH_WIND : LOW_WIND;
  vec2 motion = above ? uTime * vec2(5.5, -1.8) + uWx * vec2(16.0, -7.0)
    : uTime * vec2(3.2, 2.7) + uWx * vec2(6.2, 4.4);
  vec2 w = wind * (at - motion);
  w.y += 40.0 * sin(w.x / 420.0 + 0.6) + 13.0 * sin(w.x / 130.0 + w.y / 210.0);
  w.y += (above ? 44.0 : 28.0) * (1.0 - exp(-0.035 * uWx)) * sin((at.x - (above ? 0.33 : -0.57) * at.y) / 880.0);
  vec2 deckUv = w / (above ? vec2(880.0, 620.0) : vec2(630.0, 345.0)) + (above ? vec2(0.43, 0.67) : vec2(0.86, 0.29));
  vec2 silkUv = vec2(w.x + 0.07 * w.y, w.y) / (above ? vec2(485.0, 230.0) : vec2(350.0, 180.0))
    + (above ? vec2(0.26, 0.82) : vec2(0.34, 0.61));
  vec4 deckFoot = GRADS(deckUv);
  vec4 silkFoot = GRADS(silkUv);
  vec2 fromShelf = (at - vec2(${X(1490).toFixed(1)}, ${Z(2120).toFixed(1)})) / vec2(1150.0, 770.0);
  float basin = (1.0 - smoothstep(0.45, 1.85, dot(fromShelf, fromShelf))) * region;
  if (basin <= 0.0) return vec4(0.0);
  vec2 pocketUv = (at - motion) / (above ? vec2(1350.0, 930.0) : vec2(920.0, 665.0))
    + (above ? vec2(0.81, 0.25) : vec2(0.63, 0.33));
  float pocket = smoothstep(0.32, 0.62, textureLod(uCloudTile, pocketUv, 4.3).b);
  float body = cloudAt(uMatVeil, deckUv, deckFoot, 0.27);
  float silk = cloudAt(uMatStreaks, silkUv, silkFoot, 0.31);
  float condensate = smoothstep(0.72, 1.62, body) * clamp(body - 0.63, 0.0, 2.0);
  float gaps = smoothstep(0.73, 1.65, silk);
  float depth = basin * pocket * (above ? 0.105 : 0.16) * condensate * (0.08 + 0.92 * gaps);
  if (depth <= 0.0) return vec4(0.0);
  vec2 normal = (pic(uMatVeilNh, deckUv, deckFoot).rg * 2.0 - 1.0) * wind;
  float facing = clamp(0.50 + 0.45 * dot(normal, toSun), 0.0, 1.0);
  float alpha = 1.0 - exp(-depth);
  vec3 colour = cloudLight(at, facing, 0.42 + 0.28 * smoothstep(0.0, 1.65, condensate), above ? 0.30 : 0.02)
    * (above ? vec3(0.82, 0.90, 0.99) : vec3(0.57, 0.69, 0.85));
  return vec4(colour * alpha, alpha);
}
vec3 placeAir(vec3 under, vec4 mist, float light) {
  if (mist.a <= 0.0) return under;
  return under * (1.0 - mist.a * light) + mist.rgb * light;
}
uniform sampler2D uGround;
uniform vec4 uGroundRect;
varying vec3 vWorld;
void main() {
  vec2 xz = vWorld.xz;
  vec2 toSun = normalize(uSunDir.xz);
  // What one ray meets on its way down: the ice, then the low field, each at its own height.
  vec2 lean = (cameraPosition.xz - xz) / max(cameraPosition.y - ${LOW_KM.toFixed(1)}, 1.0);
  vec2 up = xz + lean * ${(HIGH_KM - LOW_KM).toFixed(1)};

  // The low field. Its tops are relief: a flank that falls toward the sun is lit, the flank behind it is in its own shade, and the
  // ice above throws its shadow down on it.
  // (From orbit the field is read half again softer than the pixel: a tuft has form at two pixels and more.)
  lowSoft = mix(1.0, 1.5, smoothstep(500.0, 1300.0, uViewKm));
  vec2 low = lowField(xz);
  float flank = dot(lowSlope, toSun);
  float self = clamp(0.5 + 1.25 * flank, 0.0, 1.0);
  float high = highField(up);
  float highFlank = clamp(0.5 + 0.9 * dot(highSlope, toSun), 0.0, 1.0);
  // What the land holds: the banks on the ranges, above the low field, and the fog on the valley floors, under it.
  vec2 bankAt = xz + lean * ${(BANK_KM - LOW_KM).toFixed(1)};
  vec2 fogAt = xz - lean * ${(LOW_KM - FOG_KM).toFixed(1)};
  float bankIs = max(bankDepth(bankAt), 0.0);
  vec2 bankSlope = vec2(0.0);
  if (bankIs > 0.0) bankSlope = 0.8 * (pic(uMatPopcornNh, bankUvA, bankGA).rg * 2.0 - 1.0) * BANK_A;
  if (bankIs > 0.0 && bankNear > 0.0) bankSlope += bankNear * 0.7 * (pic(uMatSpecksNh, bankUvB, bankGB).rg * 2.0 - 1.0) * BANK_B;
  float bankSelf = clamp(0.5 + 1.25 * dot(bankSlope, toSun), 0.0, 1.0);
  float bankA = (1.0 - exp(-1.3 * bankIs)) * uArrive;
  // Stratus fills its pools to a level: what stands in the way of the light is how far the ground lies under that level.
  // (The height is the land's own widest relief, so the edge of the stratus is the contour of the valley it lies in.)
  float pool = fogDepth(fogAt);
  vec4 marineLow = vec4(0.0);
  vec4 marineHigh = vec4(0.0);
  float maritime = 0.0;
  // Start before the former in-climb correction loses its hold, so the floor cannot return between layers.
  float risen = smoothstep(628.0, 852.0, uViewKm);
  if (risen > 0.0) {
    vec2 frontAt = xz + ${(MARINE_KM - LOW_KM).toFixed(1)} * lean;
    maritime = risen * maritimeInfluence(fogAt);
    marineLow = maritimeHaze(fogAt, toSun, maritime, false);
    marineHigh = maritimeHaze(frontAt, toSun, risen * maritimeInfluence(frontAt), true);
  }
  vec2 uvGround = (fogAt - uGroundRect.xy) * uGroundRect.zw;
  // (The change of each place across the pixel, before the branch: see pic in shared/weather.ts.)
  uvGround = clamp(uvGround, 0.0, 1.0);
  vec4 gGround = GRADS(uvGround);
  float fogIs = 0.0;
  // The same valley fill remains inland. Neither marine layer reads the drowned ground.
  float valley = 1.0 - smoothstep(0.05, 0.79, maritime);
  if (pool > 0.0 && valley > 0.0) {
    float height = pic(uGround, uvGround, gGround).b;
    // (Only the floors fill: the level stays under the flanks, so the stratus is the branching of the valley and never a
    // sheet over a range. Nor over water: the relief holds the shelf and the sounds a little over its sea level.)
    // The height sets where the vapour fills, not whether there is vapour. Bring the optical depth to zero at the soft pool edge.
    float held = smoothstep(0.004, 0.16, pool);
    float column = 0.415 + 0.15 * pool - height;
    float skin = smoothstep(0.0, 0.022, column);
    float fibre = mix(0.57, 1.0, smoothstep(0.59, 1.29, fogVeil));
    fogIs = 7.0 * max(column, 0.0) * skin * smoothstep(0.34, 0.413, height) * held * fibre;
    if (uViewKm > 120.0 && uViewKm < 865.0) {
      // The southwest shelf lies under sea level in the risen view. Its baked relief is not the air's waterline.
      float shelfAir = smoothstep(0.012, 0.18, westSea(fogAt + vec2(-68.0, 32.0)))
        * smoothstep(120.0, 200.0, uViewKm) * (1.0 - smoothstep(650.0, 865.0, uViewKm));
      if (shelfAir > 0.0) {
        float broad = textureLod(uGround, uvGround, 4.1).b;
        float openWater = shelfAir * (1.0 - smoothstep(0.475, 0.65, broad));
        // Free of the valley, the same moisture travels as faint broken streaks rather than tracing the drowned floor.
        float frail = 0.052 * held * smoothstep(0.045, 0.63, pool) * smoothstep(0.74, 1.36, fogVeil);
        fogIs = mix(fogIs, frail, openWater);
      }
    }
    fogIs *= valley;
  }
  float fogA = 0.8 * (1.0 - exp(-1.2 * fogIs)) * uArrive;
  vec2 fogSlope = vec2(0.0);
  if (fogIs > 0.0) fogSlope = (pic(uMatVeilNh, fogUv, fogG).rg * 2.0 - 1.0) * mat2(0.5, 0.87, -0.87, 0.5);
  float fogSelf = clamp(0.5 + 0.3 * dot(fogSlope, toSun), 0.0, 1.0);
  // (Read in every pixel, cloud under it or not: read only under cloud, the pixels at the edge of a cloud took the fineness of
  // the read from neighbours that had not made it, and one of them came out a level different from one run to the next.)
  // (From orbit the shadow of the ice on the low field is too faint to see, and it is not read: it is eased out on the way up.)
  float under = 0.0;
  if (uViewKm < 1200.0) under = (1.0 - smoothstep(850.0, 1200.0, uViewKm)) * highDepth(xz + uSunDir.xz / max(uSunDir.y, 0.2) * ${(HIGH_KM - LOW_KM).toFixed(1)});

  vec3 lowColour = cloudLight(xz, 0.12 + 0.95 * self, 0.35 + 0.65 * low.x, 0.0) * (0.72 + 0.5 * low.y) * (1.0 - 0.3 * under);
#if !defined(TRADE_LEGACY)
  float crest = smoothstep(0.09, 0.66, low.y + 0.23 * flank);
  float face = clamp(0.47 + 2.3 * flank, 0.0, 1.0);
  vec3 deck = cloudLight(xz, 0.08 + 1.25 * face, 0.52 + 0.48 * low.y, 0.12);
  deck *= mix(vec3(0.54, 0.65, 0.82), vec3(1.28, 1.24, 1.18), crest);
  lowColour = mix(lowColour, deck, tradeBlend());
#endif
  vec3 highColour = cloudLight(up, 0.5 + 0.45 * highFlank, 0.5 + 0.5 * high, 1.0);
  // (By night the moon is on the ice, and it is seen to the last frame crossing the dark sea.)
  if (uDusk > 0.0) highColour *= 1.0 + 1.0 * uEmber.x;
  vec3 bankColour = cloudLight(bankAt, 0.12 + 0.95 * bankSelf, 0.35 + 0.65 * bankA, 0.25) * (0.72 + 0.5 * clamp(bankIs / 3.5, 0.0, 1.0));
  // (Fog is seen from above as a level pale floor, a little blue, with no relief of its own.)
  // (Stratus has a top all the same: long low swells that the sun grazes, and it is thin and blue toward its edge.)
  vec3 fogColour = cloudLight(fogAt, 0.22 + 0.6 * fogSelf, 0.4 + 0.5 * clamp(fogIs, 0.0, 1.0), 0.0) * mix(vec3(0.5, 0.6, 0.78), vec3(0.62, 0.68, 0.78), clamp(fogIs * 0.7, 0.0, 1.0));
#if !defined(TRADE_ONLY)
  // Preserve near-cut light. Through the climb it yields to the sea's reflected sun; the orbital air follows the limb instead.
  // The same sea image in a transparent layer over the surface drew a tall painted veil and obscured the islands.
  float image = sunImage(fogAt);
  float goldA = 0.7 * smoothstep(0.05, 0.7, image) * uArrive * (1.0 - tradeBlend());
  // (The lit air is not one smooth ramp, which an encoder cuts into bands: it lies in layers the wind has drawn out, thin
  // cloud and thicker air, a few percent either way, and they pass in the hold.)
  vec2 hazeAt = fogAt - uWx * vec2(9.0, 3.0);
  vec2 hazeUvA = mat2(0.91, 0.42, -0.42, 0.91) * hazeAt / vec2(1500.0, 520.0) + vec2(0.23, 0.61);
  vec2 hazeUvB = mat2(0.97, -0.24, 0.24, 0.97) * hazeAt / vec2(560.0, 230.0) + vec2(0.74, 0.12);
  vec4 hazeGA = GRADS(hazeUvA);
  vec4 hazeGB = GRADS(hazeUvB);
  if (goldA > 0.0) {
    float layers = dot(0.6 * pic(uMatVeil, hazeUvA, hazeGA, 1.0).rgb + 0.4 * pic(uMatVeil, hazeUvB, hazeGB, 1.0).rgb, vec3(0.3, 0.55, 0.15));
    goldA *= 0.92 + 0.08 * smoothstep(0.1, 0.42, layers) + 0.07 * (layers - 0.262);
  }
  vec3 gold = uSunColour * vec3(1.0, 0.8, 0.52) * (0.08 + 0.34 * image);
  if (uDusk > 0.0) {
    gold = exposed(gold * sunTint(max(uSunDir.y, 0.0)));
    goldA *= uCalm.z;
  }
  if (goldA > 0.0) {
    fogColour = (fogColour * fogA + gold * goldA * (1.0 - fogA)) / max(1.0 - (1.0 - fogA) * (1.0 - goldA), 1e-4);
    fogA = 1.0 - (1.0 - fogA) * (1.0 - goldA);
  }
#endif
  vec3 sunScatter = vec3(0.0);
#if !defined(TRADE_LEGACY)
  // The warm forward lobe has radiance but no surface opacity. Its weight follows the length of the slanted path through air.
  // The sea keeps the shape and contrast of its own reflection, and the islands are not painted over.
  float lightAxis = sunImage(fogAt);
  if (lightAxis > 0.012) {
    float slant = 1.0 - exp(-6.5 * airPath(limbCos(fogAt)));
    sunScatter = uSunColour * vec3(1.0, 0.82, 0.62) * (0.085 * slant * pow(lightAxis, 1.5) * tradeBlend());
    if (uDusk > 0.0) sunScatter = exposed(sunScatter * sunTint(max(uSunDir.y, 0.0)));
  }
#endif
  // (Against the sun's image on the sea a cloud is seen dark: its lit top is dimmer than the sheet of light under it.)
  vec2 sunOnSea = (xz - vec2(${X(5875).toFixed(1)}, ${Z(703).toFixed(1)}) - (uTime - 8.1) * vec2(-9.0, -8.0)) * vec2(1.0, 0.48);
  if (uLive > 0.0) sunOnSea -= uLive * vec2(-20.0, 0.0) * vec2(1.0, 0.48);
  lowColour *= 1.0 - 0.4 * smoothstep(0.2, 0.7, exp(-pow(dot(sunOnSea, sunOnSea) / 55000.0, 0.463)));
  float a = low.x * 0.96;
  float b = min(high * 0.46, 0.32);
  // (The ice is no thicker held than at the titan frame: it stands there already, and held it only travels, ten kilometres
  // over land and sea and across the wind of the low field.)
  // From the ground up: the fog, the low field, the banks, the ice.
  vec3 colour = (placeAir(fogColour * fogA, marineLow, 1.0) + sunScatter) * (1.0 - a);
  colour = (colour + lowColour * a + beatOnCloud(xz) * a) * (1.0 - bankA) + bankColour * bankA;
  colour = placeAir(colour, marineHigh, 1.0);
  colour = colour * (1.0 - b) + highColour * b;
  float heldA = 1.0 - (1.0 - fogA) * (1.0 - bankA);
  if (maritime > 0.0 || marineHigh.a > 0.0) heldA = 1.0 - (1.0 - heldA) * (1.0 - marineLow.a) * (1.0 - marineHigh.a);
  if (uDusk > 0.0) {
    // (Under a low sun and by night only the body of a cloud is seen, and its edge is soft: the thin of it and the veil of ice
    // take too little light to show over the ground.)
    float gone = uTerm.w * (1.0 - smoothstep(-0.1, 0.34, sunHeight(xz)));
    // (By night the low field is seen by the moon, dimmer and thinner than by day: its bodies stay, its thin is lost.)
    float sunk = 1.0 - smoothstep(-0.34, -0.06, sunHeight(xz));
    float aNight = a * mix(1.0, 0.45 + 0.5 * a, gone) * (1.0 - 0.35 * sunk);
    // (The thin ice far above is lost against the day; with the camera's eye open it is seen, a veil of fibres that catches the
    // moon and crosses the land on its own wind. It is the same ice as by day, the photograph's own, and it never hides the ground.)
    // (Brought up for the open eye it is eased toward its ceiling, never cut off at it: cut off, every sheet came out one even
    // grey to its edge, a flake, where the photograph's own fibre should carry through it.)
    float bNight = 0.5 * (1.0 - exp(-b * (1.0 - 0.5 * gone + 0.7 * (1.0 - smoothstep(-0.52, -0.3, sunHeight(xz)))) / 0.5));
    // (What the land holds goes the way of the low field: only its body is left to the moon.)
    float heldNight = mix(1.0, 0.5, gone) * (1.0 - 0.8 * sunk);
    bankA *= heldNight;
    fogA *= heldNight;
    colour = (placeAir(fogColour * fogA, marineLow, heldNight) + sunScatter) * (1.0 - aNight);
    colour = (colour + lowColour * aNight + exposed(beatOnCloud(xz)) * a) * (1.0 - bankA) + bankColour * bankA;
    colour = placeAir(colour, marineHigh, heldNight);
    colour = colour * (1.0 - bNight) + highColour * bNight;
    heldA = 1.0 - (1.0 - fogA) * (1.0 - bankA);
    if (maritime > 0.0 || marineHigh.a > 0.0) heldA = 1.0 - (1.0 - heldA) * (1.0 - heldNight * marineLow.a) * (1.0 - heldNight * marineHigh.a);
    a = aNight;
    b = bNight;
  }
  float alpha = 1.0 - (1.0 - a) * (1.0 - b) * (1.0 - heldA);
  gl_FragColor = vec4(colour * (1.0 - uSolo), alpha * (1.0 - uSolo)) * uArrive;
}`;

// The cyclone: drawn from the Builder's photographs of wind-drawn streaks and of small cumulus, wound round its eye (the cyclone of round 19:
// the photograph of a whole cyclone that stood here in round 25 read soft and flat at native size).
const CYCLONE_FRAGMENT = /* glsl */ `
${RIG_GLSL}
${NOISE_GLSL}
${CLOUD_LIGHT_GLSL}
uniform sampler2D uStreaks;
uniform sampler2D uMatVeil;
uniform sampler2D uCloudTile;
varying vec3 vWorld;
varying vec2 vUv;
float lum(vec3 c) {
  return dot(c, vec3(0.3, 0.55, 0.15));
}
// How thick the storm stands at a point. It is cloud of the same kinds as the field round it, wound round the eye: the photograph
// of soft drawn-out cloud (mat/veil.jpg) twice across one turn and read soft gives the arms, so they are unequal in number, width
// and length as the photograph's own bands are, and the photograph of streaks of small cells (mat/streaks.jpg) fills them. Outward
// only the strongest arms are left and they end where the photograph's bands end; between arms is open sea.
float storm(vec2 p, float turn, float lopsided, float shorter, float drawnIn) {
  float r = max(length(p), 1e-3);
  float around = atan(p.y, p.x) / 6.28318 - turn;
  float lr = log(r);
  // (The photographs are laid in the coordinates of a spiral that keep a square square: twice round the eye one way, once the
  // other, and the logarithm of the distance in the proportion that goes with those. Laid with any other proportion a cell is
  // drawn out along the arm, three to six times its width, and the storm is strokes. Whole multiples of the angle keep the
  // winding without a seam.)
  float phase = around - 0.3183 * lr;
  vec2 wound = vec2(2.0 * around + 0.1592 * lr, phase);
  vec2 bend = texture2D(uCloudTile, p * 0.3 + 0.3, 3.0).rg - 0.5;
  float grain = 1.0 / max(r, 0.05);
  vec2 gx = dFdx(vUv) * grain;
  vec2 gy = dFdy(vUv) * grain;
  // (The arms are the one lay drawn out, two to one along the winding: a band of cloud is longer than it is wide.)
  // (Watched, cloud is drawn in along the arms: the bands pass through the cells that fill them, so an arm swells, thins and
  // breaks as it turns and no arm is the same a few seconds on.)
  vec2 ua = vec2(wound.x + drawnIn, 2.0 * wound.y) + vec2(0.13, 0.41) + 0.03 * bend;
  float arms = lum(textureGrad(uMatVeil, ua, gx * 2.0, gy * 2.0).rgb) / 0.262;
  vec2 ub = wound + vec2(0.57, 0.22) + 0.02 * bend;
  vec2 uc = 2.0 * wound + vec2(0.21, 0.73) + 0.02 * bend;
  vec2 ud = 4.0 * wound + vec2(0.83, 0.37) + 0.02 * bend;
  // (The same photograph at three sizes, the finer the farther out, where the winding has drawn the coarse one out to strokes.)
  float outer = smoothstep(0.15, 0.65, r);
  float clumps = lum(textureGrad(uStreaks, ub, gx * 0.75, gy * 0.75).rgb);
  float fine = (mix(0.45, 0.2, outer) * clumps + mix(0.4, 0.5, outer) * lum(textureGrad(uStreaks, uc, gx * 2.0, gy * 2.0).rgb) + mix(0.15, 0.3, outer) * lum(textureGrad(uStreaks, ud, gx * 4.5, gy * 4.5).rgb)) / 0.304;
  // (Near the eye the wound lays have shrunk under a pixel and the bands were smooth. There the same cells are laid in
  // rings round the eye, a few pixels each, so the inner bands are crowds of tops.)
  float ringed = lum(textureGrad(uStreaks, vec2(8.0 * around, 9.0 * r) + vec2(0.31, 0.57), gx * 3.0, gy * 3.0).rgb) / 0.304;
  fine *= mix(1.0, 0.5 + 0.5 * ringed, 1.0 - smoothstep(0.12, 0.34, r));
  // (Left whole, the arms read from far off as five bold strokes of one weight. A second lay of the bands, finer and at
  // its own place along the winding, and the clumps of the cell photograph break each into lengths of unlike weight.)
  vec2 ue = vec2(2.0 * wound.x - 1.7 * drawnIn, 3.0 * wound.y) + vec2(0.67, 0.09) + 0.03 * bend;
  arms = (0.62 * arms + 0.38 * lum(textureGrad(uMatVeil, ue, gx * 3.0, gy * 3.0).rgb) / 0.262) * mix(1.0, clumps / 0.304, 0.45 * smoothstep(0.08, 0.3, r));
  float core = 1.0 - smoothstep(0.02, 0.14, r);
  // (A strong arm reaches farther out than a weak one, so the storm has no round rim.)
  // (Nor is it a disc: it stands in a wind of its own, which draws it out on one side and cuts it short on the other.)
  float reach = 1.0 - smoothstep(0.25, 0.8, r * shorter * (1.45 - 0.45 * min(arms, 2.0)));
  float least = mix(0.7, 1.3, smoothstep(0.05, 0.75, r));
  // (No storm is the same all the way round: as it is watched one side grows heavy and the side across from it thins.)
  least -= 0.25 * lopsided * cos(6.28318 * phase + 0.6);
  float band = smoothstep(least - 0.35, least + 0.35, arms);
  float cover = max(0.8 * core, band * (0.1 + 0.9 * reach));
  // (Outward the air between the cells widens, so an arm ends in separate cells and not in a drawn line.)
  float cells = smoothstep(0.45 + 0.45 * smoothstep(0.3, 0.8, r * shorter), 1.85, fine);
  // (Toward the eye a band is one body of cloud and its cells are the lumps of its top; outward it opens into rows of them.)
  // (Inside a band the cells still show: a band is a crowd of tops, not a smooth sheet.)
  float body = cover * mix(cells, 0.07 + 0.93 * cells, max(core, band * (1.0 - outer)));
  return body * smoothstep(0.006, 0.036, r) * (1.0 - smoothstep(0.8, 0.98, r * shorter));
}
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  // The whole storm turns, the middle faster than the rim, so its arms wind as the frame is held.
  float turn = uTime * (0.009 + 0.05 / (1.0 + 14.0 * r)) / 6.28318;
  // (Held from orbit it turns about its eye as one body, on the clock of the weather: every band, clump and gap goes round with it,
  // the inner bands faster than the outer, so the arms keep their shape and wind tighter. The slide of the streaks along the arms
  // stops where the body's own turn begins: a slide through arms that stand still is not seen as a turn.)
  vec2 body = p;
  float lopsided = 0.0;
  float drawnIn = 0.0;
  if (uLive > 0.0) {
    drawnIn = 0.011 * uWx;
    lopsided = smoothstep(0.0, 9.0, uWx);
    turn = ${LIVE_FROM.toFixed(6)} * (0.009 + 0.05 / (1.0 + 14.0 * r)) / 6.28318;
    float wound = uWx * (0.05 + 0.035 / (1.0 + 14.0 * r));
    body = mat2(cos(wound), sin(wound), -sin(wound), cos(wound)) * p;
  }
  vec2 sunStep = normalize(uSunDir.xz);
  // (How much shorter the storm stands on a side than on its longest: this stands on the planet and does not turn with it.)
  float side = atan(p.y, p.x);
  float shorter = 1.32 - 0.3 * cos(side - 3.4) - 0.12 * cos(2.0 * side + 1.0) + 0.5 * (texture2D(uCloudTile, p * 0.17 + vec2(0.71, 0.38), 3.0).b - 0.5);
  float thick = storm(body, turn, lopsided, max(shorter, 1.0), drawnIn);
  // Each band is lit on its side toward the sun and takes its neighbour's shade on the other; the wall round the eye stands highest.
  // (How its thickness falls toward the sun, from the change of it across the pixel.)
  vec2 across = vec2(dFdx(thick), dFdy(thick));
  vec2 sx = dFdx(p);
  vec2 sy = dFdy(p);
  float det = sx.x * sy.y - sx.y * sy.x;
  vec2 fall = abs(det) > 1e-12 ? vec2(sy.y * across.x - sx.y * across.y, sx.x * across.y - sy.x * across.x) / det : vec2(0.0);
  float self = clamp(0.62 - 0.6 * clamp(0.014 * dot(fall, sunStep), -0.6, 0.6), 0.0, 1.0);
  float tall = 1.0 - smoothstep(0.02, 0.2, r);
  vec3 colour = cloudLight(vWorld.xz, 0.74 + 0.1 * thick + 0.2 * self, 0.9 + 0.1 * tall, 0.5 * tall) * (0.74 + 0.34 * thick);
  // (By night the cyclone is a wheel under the moon, dimmer than by day and lit to the last frame: it is what is seen to turn.)
  if (uDusk > 0.0) colour *= 1.0 - 0.2 * uEmber.x;
  // Where it is thin it is haze over the sea, and blue as haze is; only the bands are white.
  // (A thin veil of high cloud lies over all of it and is drawn off one side, away down the wind, in long fine threads.)
  float veil = 0.04 * pow(1.0 - smoothstep(0.02, 0.85, r), 1.5) + 0.1 * (1.0 - smoothstep(0.004, 0.05, r));
  float bands = 0.96 * min(1.5 * thick, 1.0);
  float alpha = bands + veil * (1.0 - bands);
  colour = mix(dot(colour, vec3(0.3, 0.55, 0.15)) * vec3(0.6, 0.74, 0.98), colour, bands / max(alpha, 1e-3));
  gl_FragColor = vec4(colour * alpha * (1.0 - uSolo), alpha * (1.0 - uSolo)) * uArrive;
}`;

const STORM_FRAGMENT = /* glsl */ `
${RIG_GLSL}
${NOISE_GLSL}
${CLOUD_LIGHT_GLSL}
uniform sampler2D uPicture;
uniform sampler2D uCloudTile;
varying vec3 vWorld;
varying vec2 vUv;
// A flash inside the anvil: where and how bright, for one of the cells of the clock.
vec3 flash(float cell, float rate) {
  float n = floor(uTime * rate + cell * 0.37);
  float f = fract(uTime * rate + cell * 0.37);
  float lit = step(0.62, hash12(vec2(n, cell * 7.0)));
  vec2 at = vec2(0.2 + 0.6 * hash12(vec2(n, cell + 3.0)), 0.32 + 0.36 * hash12(vec2(n, cell + 9.0)));
  // Two strokes close together, then dark.
  float pulse = exp(-f * 16.0) + 0.7 * exp(-pow((f - 0.16) * 22.0, 2.0));
  return vec3(at, lit * pulse);
}
// The same convective photograph forms a joined anvil and a wider lee. Each layer has room to thin before its sheet ends.
float anvilPhoto(vec2 q, float lod) {
  vec2 m = min(q, 1.0 - q);
  return dot(textureLod(uPicture, clamp(q, 0.0, 1.0), lod).rgb, vec3(0.3, 0.55, 0.15)) * smoothstep(0.008, 0.12, min(m.x, m.y));
}
// Each updraft draws a different fold from the photograph, with its own lean and spread.
float risingHead(vec2 p, vec2 root, vec2 axes, vec2 fold, float lean, float lod) {
  vec2 d = (p - root) / axes;
  vec2 photoAt = fold + vec2(0.14 * d.x + lean * d.y, 0.17 * d.y - 0.08 * d.x);
  float value = anvilPhoto(photoAt, lod + 0.12);
  return exp(-1.45 * dot(d, d)) * smoothstep(0.29, 0.80, value) * (0.73 + 0.27 * value);
}
vec2 toweredAnvil(vec2 p, float lod, vec2 flow) {
  float y = p.y - 0.038 * sin(2.4 * p.x + 0.8) + 0.054 * p.x;
  float body = anvilPhoto(vec2(0.49 + 0.32 * p.x, 0.50 + 1.16 * y) + flow * 0.67, lod + 0.52);
  float fray = anvilPhoto(vec2(0.58 + 0.36 * p.x, 0.42 + 1.39 * y) - vec2(flow.x, -flow.y), lod + 0.78);
  float reach = (1.0 - smoothstep(0.92, 1.58, abs(p.x + 0.016))) * (1.0 - smoothstep(0.17, 0.42, abs(y)));
  float bed = (0.079 + 0.175 * body + 0.10 * fray) * reach;
  float west = 0.71 * risingHead(p - 0.38 * flow, vec2(-0.91, 0.061), vec2(0.206, 0.176), vec2(0.43, 0.57), 0.07, lod);
  float shoulder = 0.58 * risingHead(p + 0.24 * flow, vec2(-0.37, -0.017), vec2(0.227, 0.167), vec2(0.56, 0.49), -0.10, lod);
  float updraft = 0.91 * risingHead(p - 0.52 * flow, vec2(0.19, 0.077), vec2(0.285, 0.219), vec2(0.55, 0.60), 0.12, lod);
  float spent = 0.40 * risingHead(p + 0.36 * flow, vec2(0.87, -0.116), vec2(0.237, 0.151), vec2(0.52, 0.46), -0.13, lod);
  float crowns = 1.0 - (1.0 - west) * (1.0 - shoulder) * (1.0 - updraft) * (1.0 - spent);
  return vec2(1.0 - (1.0 - bed) * (1.0 - crowns), crowns);
}
vec2 lightOf(vec2 p, float lod, vec2 flow, float daylightTowers) {
  if (daylightTowers >= 1.0) return toweredAnvil(p, lod, flow);
  float ridge = 0.09 * sin(3.8 * p.x + 0.6) + 0.024 * sin(10.3 * p.x - 0.2);
  vec2 head = vec2(p.x + 0.40, p.y - 0.36 * ridge) * vec2(0.84, 1.27) + 0.5;
  vec2 fold = mat2(0.93, -0.37, 0.37, 0.93) * vec2(p.x - 0.28, p.y + 0.075 - 0.26 * ridge) * vec2(1.04, 1.62) + 0.5;
  vec2 lee = vec2(p.x - 0.04, p.y - 0.049 + 0.09 * p.x - 0.58 * ridge) * vec2(0.34, 1.40) + 0.5;
  float core = anvilPhoto(head + flow * vec2(0.55, 1.0), lod);
  float broken = anvilPhoto(fold - flow * vec2(0.66, 1.2), lod + 0.18);
  float tail = anvilPhoto(lee + vec2(flow.x, -flow.y) * vec2(0.86, 1.4), lod + 0.45);
  float joined = 1.0 - (1.0 - 0.80 * core) * (1.0 - 0.55 * broken) * (1.0 - 0.54 * tail);
  if (daylightTowers <= 0.0) return vec2(joined, 0.0);
  return mix(vec2(joined, 0.0), toweredAnvil(p, lod, flow), daylightTowers);
}
void main() {
  vec2 p = (vUv - 0.5) * vec2(3.2, 1.0);
  const vec2 uvScale = vec2(0.87, 1.53);
  vec2 gx = dFdx(p) * uvScale;
  vec2 gy = dFdy(p) * uvScale;
  float lod = log2(max(max(length(gx), length(gy)) * float(textureSize(uPicture, 0).x), 1.0));
  // A stationary updraft feeds the anvil. Its folds, and the low vapour pulled into its lee, do not share one motion.
  vec2 rise = textureLod(uCloudTile, vUv * vec2(1.5, 0.62) + uTime * vec2(0.005, -0.003) + uWx * vec2(0.002, 0.001), lod + 0.8).rg - 0.5;
  vec2 flow = rise * 0.085;
  // The rising heads join back into the quiet anvil as the daylight goes.
  float daylightTowers = smoothstep(820.0, 1270.0, uViewKm) * (1.0 - smoothstep(0.17, 0.86, uDusk));
  vec2 seen = lightOf(p, lod, flow, daylightTowers);
  float seenLight = seen.x;
  float thick = smoothstep(0.11, 0.69, seenLight);
  // The crest and leeside have unequal widths. The ground remains visible through the thin fringe.
  vec2 sunUv = normalize(uSunDir.xz) * vec2(1.0, -1.0);
  vec2 sunward = lightOf(p + sunUv * 0.039, lod, flow, daylightTowers);
  vec2 lee = lightOf(p - sunUv * 0.077, lod, flow, daylightTowers);
  float self = clamp(0.47 + 2.8 * (seenLight - sunward.x) - 1.18 * max(lee.x - seenLight, 0.0), 0.0, 1.0);
  vec3 colour = cloudLight(vWorld.xz, 0.13 + 0.89 * self, 0.54 + 0.42 * thick, 0.6);
  colour *= mix(vec3(0.48, 0.58, 0.75), vec3(1.14, 1.08, 1.01), smoothstep(0.17, 0.78, seenLight));
  if (daylightTowers > 0.0) {
    // The grey bed is translucent even under a rising head. Each cloud top is lit by its own profile.
    float raised = smoothstep(0.10, 0.62, seen.y);
    float foldLight = clamp(0.55 + 6.2 * (seen.y - sunward.y) - 2.1 * max(lee.y - seen.y, 0.0), 0.0, 1.0);
    vec3 bedTone = vec3(0.73, 0.80, 0.94);
    vec3 crownTone = mix(vec3(0.81, 0.86, 0.95), vec3(1.43, 1.35, 1.24), foldLight);
    colour *= mix(vec3(1.0), mix(bedTone, crownTone, raised), daylightTowers);
  }
  // The light of the strikes comes through the cloud from inside: soft, violet, brightest where the cloud is thin over it. Two of the
  // towers hold a low glimmer between the strikes, so the held frame is never without it.
  vec3 glow = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec3 f = flash(float(i), 0.55 + 0.17 * float(i));
    vec2 d = (vUv - f.xy) * vec2(3.2, 1.0);
    glow += vec3(0.6, 0.5, 1.0) * f.z * exp(-dot(d, d) * 26.0) * (0.4 + 0.6 * seenLight) * thick;
  }
  vec2 d1 = p - vec2(-0.2, 0.05);
  vec2 d2 = p - vec2(0.62, -0.06);
  float glimmer = (0.14 + 0.16 * vnoise(vec2(uTime * 0.9, 3.0))) * exp(-dot(d1, d1) * 40.0) + (0.1 + 0.16 * vnoise(vec2(uTime * 1.3, 11.0))) * exp(-dot(d2, d2) * 55.0);
  glow += vec3(0.55, 0.42, 1.0) * glimmer * thick;
  // (Held from orbit the storm is watched long enough to see it work: the strokes inside the anvils tell.)
  if (uLive > 0.0) glow *= 1.0 + 1.8 * smoothstep(0.0, 2.0, uLive);
  if (uDusk > 0.0) glow *= uCalm.x;
  // (The storm dies down with the day: by night its towers are no brighter than the bone.)
  if (uDusk > 0.0) colour *= 1.0 - 0.45 * uEmber.x;
  if (uDusk > 0.0) colour += exposed(beatOnCloud(vWorld.xz)) - beatOnCloud(vWorld.xz);
  colour += glow * 1.6 + beatOnCloud(vWorld.xz);
  float alpha = clamp(thick, 0.0, 0.98);
  gl_FragColor = vec4(colour * alpha * (1.0 - uSolo), alpha * (1.0 - uSolo)) * uArrive;
}`;

// The same extinction profile gives a grey lee skirt and a brighter ridge. Wind bends the ridge but cannot move the vent.
const STEAM_GLSL = /* glsl */ `
${RIG_GLSL}
${CLOUD_LIGHT_GLSL}
uniform sampler2D uCloudTile;
varying vec3 vWorld;
float steamFootprint(vec2 at, float repeatKm) {
  vec2 gx = dFdx(at);
  vec2 gy = dFdy(at);
  float texel = float(textureSize(uCloudTile, 0).x) / repeatKm;
  return 0.5 * log2(max(1.0, max(dot(gx, gx), dot(gy, gy)) * texel * texel));
}
vec4 steamLight(vec2 at, vec3 section, float visible) {
  float depth = section.x;
  float ridge = section.y / max(depth, 1e-3);
  float facing = clamp(0.48 + 0.76 * section.z / max(depth, 1e-3), 0.03, 0.98);
  vec3 light = cloudLight(at, facing, 0.58 + 0.33 * ridge, 0.21);
  light *= mix(vec3(0.49, 0.63, 0.82), vec3(1.21, 1.18, 1.12), ridge);
  float alpha = (1.0 - exp(-depth)) * visible * uArrive * (1.0 - uSolo);
  return vec4(light * alpha, alpha);
}`;

// A low wisp rolls up from the rim at the lake, before the lens is high enough to see the throat farther east.
const RIM_FRAGMENT = /* glsl */ `
${STEAM_GLSL}
uniform vec2 uRim;
void main() {
  vec2 at = vWorld.xz;
  float lod = steamFootprint(at, 19.0);
  const vec2 outflow = vec2(-0.935, -0.355);
  const vec2 crosswind = vec2(0.355, -0.935);
  vec2 from = at - uRim;
  float along = dot(from, outflow);
  float across = dot(from, crosswind);
  float present = smoothstep(-0.6, 3.4, along) * (1.0 - smoothstep(28.0, 47.0, along));
  if (present <= 0.0 || abs(across) > 15.0) {
    gl_FragColor = vec4(0.0);
    return;
  }
  float handoff = smoothstep(53.0, 66.0, uViewKm) * (1.0 - smoothstep(135.0, 222.0, uViewKm));
  // Advection bends the stream as a whole. It does not stamp high contrast flecks across the water.
  float span = max(along, 0.0);
  float drift = 0.41 * sin(span * 0.104 - uTime * 0.36 + 0.5) + 0.13 * sin(span * 0.23 - uTime * 0.59);
  float swell = (span - 12.0) / 9.0;
  float bend = (span - 23.0) / 9.0;
  float head = exp(-swell * swell);
  float turn = 2.0 * (1.0 - exp(-span / 7.0)) - 0.063 * span - 2.6 * exp(-bend * bend);
  turn += 1.18 * smoothstep(5.0, 35.0, span) * drift;
  float eddyLod = max(5.0, lod + 2.5);
  vec2 eddy = textureLod(uCloudTile, vec2((span - uTime * 2.2) / 103.0 + 0.61, (across - turn) / 28.0 + 0.17), eddyLod).rg;
  float turbulence = smoothstep(0.25, 0.73, eddy.x * 0.74 + eddy.y * 0.26);
  float mixing = smoothstep(3.0, 17.0, span);
  float width = (0.58 + 0.79 * head) * (1.0 - 0.24 * smoothstep(19.0, 43.0, span)) * mix(1.0, 0.83 + 0.35 * turbulence, mixing);
  float filament = (across - turn) / width;
  float rift = (span - 18.4 - 3.0 * drift) / 4.2;
  float breakUp = mix(1.0, (0.38 + 0.62 * turbulence) * (1.0 - 0.54 * exp(-rift * rift)), mixing);
  float ridge = (0.23 + 0.11 * head) * breakUp * exp(-0.028 * span - 1.42 * filament * filament);
  // A thin strand peels into the lee and disperses before the longer one.
  float off = (across - turn + 0.65 + 2.85 * smoothstep(8.0, 32.0, span)) / (0.69 + 0.16 * head);
  float peel = 0.091 * smoothstep(8.0, 16.0, span) * (1.0 - smoothstep(15.0, 33.0, span)) * (0.66 + 0.34 * turbulence) * exp(-1.12 * off * off);
  float veil = (0.040 + 0.038 * turbulence) * exp(-0.043 * span - 0.18 * (filament + 0.72) * (filament + 0.72));
  float sunlight = dot(crosswind, normalize(uSunDir.xz));
  vec3 section = vec3(veil + ridge + peel, ridge + 0.48 * peel, -(filament * ridge + 0.43 * off * peel) * sunlight);
  gl_FragColor = steamLight(at, section * present, handoff);
}`;

// Three streamlines peel apart as they rise. Little eddies travel inside the streamlines instead of turning the vents on and off.
const VAPOUR_FRAGMENT = /* glsl */ `
${STEAM_GLSL}
uniform vec2 uThroat;
vec3 streamer(vec2 p, vec2 vent, float span, float shear, float strength, float lod, float pulse, float sunlight) {
  vec2 from = p - vent;
  float along = -from.y;
  float s = along / span;
  float rate = smoothstep(-2.4, 10.0, along) * (1.0 - smoothstep(0.52, 1.0, s));
  if (rate <= 0.0 || abs(from.x) > 142.0) return vec3(0.0);
  float grown = smoothstep(13.0, 260.0, along);
  float pipe = 32.0 - (59.0 + 13.0 * strength) * exp(-pow(abs(s - 0.20 - 0.04 * strength) / 0.25, 2.0));
  pipe *= smoothstep(0.0, 33.0, along);
  pipe += shear * grown * (0.48 + 0.65 * s);
  vec2 gust = textureLod(uCloudTile, vec2((along - pulse * (0.85 + 0.14 * strength)) / 143.0, (from.x - pipe) / 71.0 + 0.38 + strength), lod).rg - 0.5;
  pipe += grown * (16.0 * gust.x + 5.0 * sin(0.051 * along - pulse * 0.028 + strength * 9.0));
  if (abs(from.x - pipe) > 76.0) return vec3(0.0);
  float fibres = textureLod(uCloudTile, vec2((along - pulse * 1.13) / 62.0 + strength, (from.x - pipe) / 28.0 + 0.42), lod + 1.25).b;
  float spread = 3.5 + (0.010 + 0.013 * strength) * along + grown * (4.0 * gust.y + 3.6 * (fibres - 0.5));
  float signedWidth = (from.x - pipe) / spread;
  float lee = signedWidth + 0.63 + grown * (fibres - 0.5);
  float fold = smoothstep(0.20, 0.65, fibres + 0.21 * gust.y);
  float ridge = 0.75 * exp(-1.04 * signedWidth * signedWidth) * mix(0.92, 0.46 + 0.65 * fold, grown);
  float base = (0.38 - 0.18 * grown) * exp(-0.29 * lee * lee) * (0.65 + 0.61 * fold);
  return vec3(base + ridge, ridge, -signedWidth * ridge * sunlight) * strength * rate;
}
void main() {
  vec2 at = vWorld.xz;
  float lod = steamFootprint(at, 71.0);
  vec2 p = at - uThroat;
  vec2 lean = (cameraPosition.xz - at) / max(cameraPosition.y, 1.0);
  float pulse = uTime * 11.0 + uWx * 6.2;
  float sunSide = normalize(uSunDir.xz).x - 0.50 * normalize(uSunDir.xz).y;
  vec3 section = streamer(p, vec2(-4.0, 0.0), 492.0, 8.0, 0.86, lod, pulse, sunSide);
  section += streamer(p + lean * 2.7, vec2(5.0, -5.0), 455.0, 59.0, 0.62, lod, pulse - 12.0, sunSide);
  section += streamer(p + lean * 4.2, vec2(-13.0, -9.0), 365.0, -43.0, 0.40, lod, pulse + 20.0, sunSide);
  float visible = smoothstep(138.0, 212.0, uViewKm) * (1.0 - 0.95 * smoothstep(850.0, 1470.0, uViewKm));
  gl_FragColor = steamLight(at, section, visible);
}`;

// The edge of the planet: the air inside it, the black beyond it and the stars behind the black. All of it is written in space.ts.
import { EDGE_AIR_FRAGMENT, EDGE_SPACE_FRAGMENT, createSpace } from './space';

export function create(ctx: Context): Piece {
  const data = (file: string, repeat: boolean): THREE.Texture => ctx.assets.texture(file, { kind: 'data', repeat });
  const tile = data('sky/cloud-tile.jpg', true);
  // Where the weather stands (assets-src/reveal/sky/make_cover.py), and the Builder's photographs of cloud from orbit (assets-src/reveal/mat/RECIPE.md).
  const shared: [string, string, boolean][] = [['uCover', 'sky/cover.png', false], ['uMatPopcorn', 'mat/popcorn.jpg', true], ['uMatStreaks', 'mat/streaks.jpg', true], ['uMatSpecks', 'mat/specks.jpg', true], ['uMatCellsNh', 'mat/cells-nh.png', true], ['uMatPopcornNh', 'mat/popcorn-nh.png', true], ['uMatSpecksNh', 'mat/specks-nh.png', true], ['uMatStreaksNh', 'mat/streaks-nh.png', true], ['uMatVeilNh', 'mat/veil-nh.png', true], ['uMatVeil', 'mat/veil.jpg', true], ['uBanks', 'sky/banks.png', false]];
  (ctx.rig.uniforms.uCloudTile as THREE.IUniform).value = tile;
  (ctx.rig.uniforms.uTradeDeck as THREE.IUniform).value = data('sky/trade-deck.webp', false);
  for (const [uniform, file, repeat] of shared) (ctx.rig.uniforms[uniform] as THREE.IUniform).value = data(file, repeat);

  const made: { geometry: THREE.BufferGeometry; material: THREE.ShaderMaterial }[] = [];
  let order = 10;
  const sheet = (part: string | THREE.Mesh, geometry: THREE.BufferGeometry, fragment: string, extra: Record<string, THREE.IUniform> = {}, additive = false): THREE.Mesh => {
    const material = new THREE.ShaderMaterial({
      uniforms: { ...ctx.rig.uniforms, ...extra },
      vertexShader: UV_VERTEX,
      fragmentShader: fragment,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: additive ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = order++;
    made.push({ geometry, material });
    if (typeof part === 'string') ctx.scene.add(ctx.parts.built(part, mesh));
    else part.add(mesh);
    return mesh;
  };
  const quad = (at: { x: number; y: number }, halfX: number, halfZ: number, height: number, turn: number): THREE.BufferGeometry =>
    new THREE.PlaneGeometry(2 * halfX * KM, 2 * halfZ * KM)
      .rotateX(-Math.PI / 2)
      .rotateY(turn)
      .translate(X(at.x), height, Z(at.y));

  // The mouths are fixed to the upwind rim of the throat, not the floating centre of the stock plume.
  const throat = { x: AT.throat.x - 136, y: AT.throat.y + 44 };
  const vapour = sheet('vapour', quad({ x: throat.x + 16 / KM, y: throat.y - 242 / KM }, 164 / KM, 258 / KM, 2.7, 0), VAPOUR_FRAGMENT, {
    uThroat: { value: new THREE.Vector2(X(throat.x), Z(throat.y)) },
  });
  const rim = { x: AT.lake.x + 44, y: AT.lake.y - 39 };
  const wisp = sheet(vapour, quad({ x: rim.x - 23 / KM, y: rim.y - 9 / KM }, 36 / KM, 34 / KM, 1.8, 0), RIM_FRAGMENT, {
    uRim: { value: new THREE.Vector2(X(rim.x), Z(rim.y)) },
  });
  // (The stratus is filled against the land's own widest relief, blue the height: the picture and its rectangle are the land's, read only.)
  const cloud = sheet('cloud', new THREE.PlaneGeometry(90000, 90000).rotateX(-Math.PI / 2).translate(0, LOW_KM, 0), CLOUD_FRAGMENT, {
    uGround: { value: data('land/relief-a.png', false) },
    uGroundRect: { value: new THREE.Vector4(...GROUND_RECT) },
  });
  const cloudCrossing = cloud.material as THREE.ShaderMaterial;
  const cloudLegacy = cloudCrossing.clone();
  cloudLegacy.uniforms = cloudCrossing.uniforms;
  cloudLegacy.defines = { WEATHER_LEGACY: 1 };
  const cloudTrade = cloudCrossing.clone();
  cloudTrade.uniforms = cloudCrossing.uniforms;
  cloudTrade.defines = { WEATHER_TRADE: 1 };
  sheet('storm', quad({ x: AT.storm.x - 40, y: AT.storm.y }, 256, 80, 7, 0.03), STORM_FRAGMENT, { uPicture: { value: data('mat/storm.jpg', false) } });
  sheet('cyclone', quad(AT.cyclone, 1250, 1250, 6, 0), CYCLONE_FRAGMENT, { uStreaks: { value: data('mat/streaks.jpg', true) } });
  const centre = { x: LIMB.cx, y: LIMB.cy };
  const ring = (inner: number, outer: number): THREE.BufferGeometry =>
    new THREE.RingGeometry(inner * LIMB.r * KM, outer * LIMB.r * KM, 720, 1).rotateX(-Math.PI / 2).translate(X(centre.x), 12, Z(centre.y));
  const edges = [sheet('space', ring(0.995, 4), EDGE_SPACE_FRAGMENT), sheet('atmosphere', ring(0.9, 1.03), EDGE_AIR_FRAGMENT, {}, true)];
  made.push(...createSpace(ctx, edges[0] as THREE.Mesh));

  return {
    // (As the camera drifts at the end the edge of the planet goes most of the way with it: shared/anchors.ts.)
    setTime: (seconds) => {
      const [driftX, driftZ] = driftAt(RISE_FIRST + seconds * FPS);
      for (const edge of edges) edge.position.set(LIMB_FOLLOW * driftX, 0, LIMB_FOLLOW * driftZ);
      const view = (ctx.rig.uniforms.uViewKm as THREE.IUniform<number>).value;
      cloud.material = view <= TRADE_FROM_KM ? cloudLegacy : view >= TRADE_FULL_KM ? cloudTrade : cloudCrossing;
      vapour.visible = view > 53.0;
      wisp.visible = view < 222.0;
    },
    dispose: () => {
      cloudLegacy.dispose();
      cloudTrade.dispose();
      for (const m of made) {
        m.geometry.dispose();
        m.material.dispose();
      }
    },
  };
}
