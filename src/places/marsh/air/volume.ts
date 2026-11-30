// The half-size pass of the marsh's air. It writes the light the air scatters toward the camera in rgb and how much of the scene it lets
// through in alpha: the haze that pales the flats toward the escarpment, the rain that hangs as a curtain over the far flats, and the steam
// of every source any folder has named (ctx.sources.steam).
import { HASH_GLSL } from '../../../core/post';
import { rel } from '../shared/anchors';
import { RIG_GLSL } from '../shared/glsl';

export const MAX_STEAM = 12;
export const STEAM_STEPS = 8;
export const MAX_MIST = 8;
/** True: the low steam is drawn as drifting sheets, each column is marched in its own stretch of the view, and the far flats lie under a bank
 *  of mist. False: the columns only, marched together (version 2 of this folder, the cheaper one). */
export const SHEETS: boolean = true;
/** The shade of what stands close: reads of the frame's depth round each texel, the reach as a share of the distance, how far off it
 *  ends (metres) and how deep it goes. */
export const OCC = { ways: 4, taps: 3, reach: 0.12, far: 420, depth: 2.0 };
/** How far the near air is counted over the sky, metres. */
// How fast the rain walks along the horizon, in radians a second. The sky's raining cloud keeps the same pace.
export const RAIN_WALK = 0.016;
// The place's second (uTime is 0 at the place's first frame) at which a shaft stands on the rain's bearing. Set so that one hangs right of
// the middle of the first lens at its key, where the approved picture has it, and behind the wallowers when the fourth comes to them.
export const RAIN_AT = -2.3;
// The shafts stand this far round from the rain's bearing, in radians, and the sky's far picture is turned with them (its sheet is laid by
// the bearing alone and stays where it was). Set so that the one curtain of the first lens hangs right of its middle at its key, where the
// approved picture has it, and so that the first lens sees the far picture as it was taken: the escarpment from its left hand to its middle.
export const RAIN_TURN = 1.142;
export const HAZE_OVER_SKY = 500;
// The shafts of rain stand this far apart along the horizon, in radians: wider than the widest lens, so no lens holds two.
export const RAIN_APART = 1.3;
// The overcast is not one weight: each shot after the first looks another way under it, and its sky and far air keep the share of their
// light that its approved picture shows. From the place's second `from` (the cuts of the film at frames 5833, 6048 and 6263 of a place
// that opens at 5618) the share is `share`. It changes on a cut and never inside a shot.
export const DUSK_SHOTS: { from: number; share: number }[] = [
  { from: (5833 - 5618) / 60, share: 0.62 },
  { from: (6048 - 5618) / 60, share: 0.75 },
  { from: (6263 - 5618) / 60, share: 0.52 },
];
/** GLSL: the share of its light the sky and the far air keep at the place's second t. Shared by the sky and the air pass. */
export const DUSK_GLSL = /* glsl */ `
float duskAt(float t) {
  float d = 1.0;
${DUSK_SHOTS.map((shot) => `  d = mix(d, ${shot.share.toFixed(4)}, step(${shot.from.toFixed(5)}, t));`).join('\n')}
  return d;
}`;
// The cast shade of what stands over the ground: ways up into the sky, reads on each, reach in metres as a share of the distance, depth.
export const CAST = { ways: 3, taps: 3, reach: 0.22, depth: 0.68 };

/** The low air: the vapour that lies on the warm brine and the wet flats, lit from under by them, so warm and pink where the sky's air over it
 *  is cool. How much of a surface's light a metre of it takes at the ground, the height in metres at which it has thinned to a third,
 *  its light, how far it is counted over the sky (metres) and the share of it that counts there (the far picture has its own air, and its
 *  escarpment is to be seen through this one), and how much of the dusk it takes. A lens that stands in it sees the distance
 *  close in it; a lens that stands over it sees through it to the near ground and loses the far flats in it. Near the lens it counts for
 *  the share `near`, and whole from the second of the two distances `whole` on (metres): the near ground keeps its darks. */
export const LOW_AIR = { density: 0.0012, height: 9, light: [0.45, 0.375, 0.405], overSky: 4000, skyShare: 0.28, dusk: 0.9, near: 0.15, whole: [60, 900] };
/** Steam is vapour, never a wall: the most of the view a whole depth of it may take, the metres from the lens between which it comes in
 *  (a lens that stands in a column sees through it), the light of its foot over the brine, the height in metres at which it is the sky's, how much of the dusk it takes and how much of the
 *  sky's light its top gives back (vapour is greyer than the sheet it stands against). */
export const STEAM_LOOK = { most: 0.7, near: [0.5, 2.5], foot: [0.56, 0.45, 0.46], whole: 1.6, dusk: 0.8, grey: 0.74 };
/** The rain hangs from its cloud to the flats and no higher: the top of the curtain as the tangent of its height over the horizon. */
export const RAIN_TOP = 0.1;

/** The raining cloud, for the sky that draws its dark belly and the air that hangs the veil from it: one function, so that the veil
 *  ends where the belly begins. lean is the bearing from the middle of the rain (radians), el the tangent of the height over the
 *  horizon, own the shaft's own number. Returns x how much of the belly stands there, y how far above its underside the direction
 *  is (0 under it, 1 inside it). Needs tNoise, uRain and uTime. */
export const RAIN_DECK_GLSL = /* glsl */ `
vec2 rainDeck(float lean, float el, float own) {
  float u = lean / (uRain.y * (0.9 + 0.4 * own));
  if (abs(u) > 4.0) return vec2(0.0, 1.0);
  // The mass of the cloud: wide, in lumps that close up toward the horizon as a level sheet's do, and slow.
  vec2 under = vec2(lean, 1.0) / (el + 0.12);
  float lumps = textureLod(tNoise, vec3(under * vec2(0.5, 0.11) + own, 0.3 + uTime * 0.004), 0.0).g;
  float billow = textureLod(tNoise, vec3(under * vec2(1.7, 0.37) + 0.3, 0.55 + uTime * 0.007), 0.0).r;
  float mass = exp(-u * u * 0.16) * smoothstep(4.0, 2.8, abs(u)) * smoothstep(0.22, 0.75, lumps * 0.75 + 0.5 * exp(-u * u * 0.5));
  // Its underside: lower in one place than in another, and never a line.
  float base = ${RAIN_TOP.toFixed(3)} * (0.72 + 0.8 * (lumps - 0.5) + 0.25 * (billow - 0.4));
  float above = smoothstep(base * 0.55, base * 1.5, el);
  return vec2(mass * above * (0.7 + 0.55 * billow) * smoothstep(0.7, 0.3, el), above);
}`;
/** The fourth shot (film frames 6263 to 6585 of a place that opens at 5618, 60 a second) stands low in the wallow's own vapour: the share
 *  of the view the near air takes there and nowhere else. It lifts that shot's darks to the picture's. */
export const WALLOW_VEIL = { from: (6263 - 5618) / 60, to: (6586 - 5618) / 60, share: 0 };
/** The banks of vapour that stand on the wet flats and over the brine: bodies some tens of metres across with a crown and a foot, which
 *  drift slowly (the place has no wind) while their crowns turn over. They are marched: `steps` stretches of the view between `near` and
 *  `far` metres, inside a layer `top` metres deep; a metre inside a bank takes `thick` of a surface's light. `drift` is their pace in
 *  metres a second and `rise` that of their crowns. Each shot has its own weather (it changes on a cut and never inside a shot): from the
 *  place's second `from`, `amount` of the banks stands, and none nearer the lens than `start` (they come in between its two distances,
 *  metres), so that whatever the lens is set on stands in clear air and the distance goes out behind it. */
export const BANKS = {
  steps: 10,
  near: 10,
  far: 420,
  top: 11,
  thick: 0.095,
  across: 170,
  lit: [0.45, 0.412, 0.426] as [number, number, number],
  deep: [0.3, 0.256, 0.25] as [number, number, number],
  drift: 0.9,
  rise: 0.3,
  shots: [
    { from: 0, amount: 0.22, start: [90, 210] },
    { from: (5833 - 5618) / 60, amount: 0.7, start: [16, 60] },
    { from: (6048 - 5618) / 60, amount: 0.15, start: [60, 220] },
    { from: (6263 - 5618) / 60, amount: 1.0, start: [26, 80] },
    { from: (6586 - 5618) / 60, amount: 0.85, start: [20, 64] },
  ] as { from: number; amount: number; start: [number, number] }[],
};
/** The first metres from any lens are clear air: the haze and the low air come in between these two distances (metres). A veil that near
 *  adds its light to the darks of whatever the lens is set on, and the fine detail of a dark hide or of wet mud goes out in it. */
export const NEAR_CLEAR: [number, number] = [6, 34];
/** The seconds of the place between which each zone that is kept clear of low steam holds: the wallow's from the fourth shot on, the
 *  colony's through the second shot (film frames 5833 to 6047). */
export const CLEAR_FROM = { wallow: (6263 - 5618) / 60, colony: [(5833 - 5618) / 60, (6048 - 5618) / 60] as [number, number] };

const f = (v: number): string => v.toFixed(5);
const v3 = (v: readonly number[]): string => `vec3(${v.map(f).join(', ')})`;
const v4 = (v: readonly number[]): string => `vec4(${v.map(f).join(', ')})`;
// Round the new cut gates as the shader uniform does, including a draw at the exact first frame time.
const cutAt = (seconds: number): string => Math.fround(seconds).toFixed(8);
const DRY_FROM = (6586 - 5618) / 60;
const seepShelfAt = (frame: number): string => cutAt((frame - 5618) / 60);

// World footprints on opposite sides of open gaps, each behind the subjects the lens holds.
const BANK_FOOTPRINTS = {
  flats: [[...rel(148, -39), 49, 55], [...rel(245, 47), 61, 54]],
  colony: [[10, -101, 36, 37], [77, -184, 47, 59]],
  wallow: [[47, -41, 26, 31], [118, -39, 30, 43]],
  crust: [[-14, -30, 26, 30], [8, -91, 29, 41]],
} as const;

/** Keep the seep close-up's shallow air and its open view through the far shore. */
export const LAYERED_AIR_GLSL = /* glsl */ `
bool layeredAirAt(float t) {
  return t < ${cutAt(CLEAR_FROM.colony[1])} || t >= ${cutAt(CLEAR_FROM.wallow)};
}`;

export const VOLUME_FRAGMENT = /* glsl */ `
precision highp float;
#define HAZE_OVER_SKY ${f(HAZE_OVER_SKY)}
#define RAIN_WALK ${f(RAIN_WALK)}
#define RAIN_AT ${f(RAIN_AT)}
#define RAIN_TURN ${f(RAIN_TURN)}
#define OCC_TAPS ${OCC.taps}
#define OCC_WAYS ${OCC.ways}
#define OCC_REACH ${f(OCC.reach)}
#define OCC_FAR ${f(OCC.far)}
#define OCC_DEPTH ${f(OCC.depth)}
#define CAST_WAYS ${CAST.ways}
#define CAST_TAPS ${CAST.taps}
#define CAST_REACH ${f(CAST.reach)}
#define CAST_DEPTH ${f(CAST.depth)}
#define RAIN_APART ${f(RAIN_APART)}
#define LOW_DENSITY ${f(LOW_AIR.density)}
#define LOW_K ${f(1 / LOW_AIR.height)}
#define LOW_LIGHT ${v3(LOW_AIR.light)}
#define LOW_OVER_SKY ${f(LOW_AIR.overSky)}
#define LOW_SKY_SHARE ${f(LOW_AIR.skyShare)}
#define LOW_DUSK ${f(LOW_AIR.dusk)}
#define LOW_NEAR ${f(LOW_AIR.near)}
#define LOW_WHOLE_A ${f(LOW_AIR.whole[0] as number)}
#define LOW_WHOLE_B ${f(LOW_AIR.whole[1] as number)}
#define STEAM_MOST ${f(STEAM_LOOK.most)}
#define STEAM_NEAR_A ${f(STEAM_LOOK.near[0] as number)}
#define STEAM_NEAR_B ${f(STEAM_LOOK.near[1] as number)}
#define STEAM_FOOT ${v3(STEAM_LOOK.foot)}
#define STEAM_WHOLE ${f(STEAM_LOOK.whole)}
#define STEAM_DUSK ${f(STEAM_LOOK.dusk)}
#define STEAM_GREY ${f(STEAM_LOOK.grey)}
#define RAIN_TOP ${f(RAIN_TOP)}
#define VEIL_FROM ${f(WALLOW_VEIL.from)}
#define VEIL_TO ${f(WALLOW_VEIL.to)}
#define VEIL_SHARE ${f(WALLOW_VEIL.share)}
#define BANK_STEPS ${BANKS.steps}
#define BANK_NEAR ${f(BANKS.near)}
#define BANK_FAR ${f(BANKS.far)}
#define BANK_TOP ${f(BANKS.top)}
#define BANK_THICK ${f(BANKS.thick)}
#define BANK_ACROSS ${f(BANKS.across)}
#define BANK_LIT ${v3(BANKS.lit)}
#define BANK_DEEP ${v3(BANKS.deep)}
#define BANK_DRIFT ${f(BANKS.drift)}
#define BANK_RISE ${f(BANKS.rise)}
#define NEAR_CLEAR_A ${f(NEAR_CLEAR[0])}
#define NEAR_CLEAR_B ${f(NEAR_CLEAR[1])}
#define WIDE_END ${f(CLEAR_FROM.colony[0])}
precision highp sampler3D;
uniform highp sampler2D tDepth;
uniform mat4 uInvProjection;
uniform mat4 uCameraWorld;
uniform int uSeq;
uniform int uSampleIndex;
uniform highp sampler3D tNoise;
// x air, y rain, z steam: 1 drawn, 0 not.
uniform vec3 uShow;
uniform int uSteamCount;
// x, y, z of the foot and its radius; lean on x and z, rise, thickness for a metre; own number, speed of rise, size of its lumps.
uniform vec4 uSteamA[${MAX_STEAM}];
uniform vec4 uSteamB[${MAX_STEAM}];
uniform vec4 uSteamC[${MAX_STEAM}];
// Where the rain hangs: bearing of its middle and half width in radians, distance in metres, thickness.
uniform vec4 uRain;
// The warm brine that breathes low steam: x, z of a patch, its radius, how thick its steam lies.
uniform int uMistCount;
uniform vec4 uMist[${MAX_MIST}];
// Where no low steam lies, whatever the patches say: x, z, radius in metres (the wallow, where the animals are to be seen whole).
uniform vec3 uClear[2];
varying vec2 vUv;
${HASH_GLSL}
${RIG_GLSL}
${DUSK_GLSL}
${LAYERED_AIR_GLSL}
${RAIN_DECK_GLSL}

void viewRay(out vec3 ro, out vec3 rd, out float far, out float open) {
  // The engine lays this half-size pass over the scene by depth, and takes each texel to have been marched to the depth of the full-size pixel at twice its index.
  ivec2 pixel = 2 * ivec2(gl_FragCoord.xy);
  float depth = texelFetch(tDepth, pixel, 0).r;
  vec2 uv = (vec2(pixel) + 0.5) / vec2(textureSize(tDepth, 0));
  vec4 view = uInvProjection * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec3 world = (uCameraWorld * vec4(view.xyz / view.w, 1.0)).xyz;
  ro = uCameraWorld[3].xyz;
  rd = world - ro;
  far = length(rd);
  rd /= far;
  open = depth >= 1.0 ? 1.0 : 0.0;
  if (depth >= 1.0) far = 60000.0;
}

// The place at a full-size pixel, as the camera sees it (x right, y up, the view down -z).
vec2 occTexel;
vec2 occLens;
vec3 seenAt(ivec2 px) {
  // (The lens is taken as square on its axis, which spares a whole matrix for each read.)
  px = clamp(px, ivec2(0), textureSize(tDepth, 0) - 1);
  vec2 ndc = (vec2(px) + 0.5) * occTexel * 2.0 - 1.0;
  float w = uInvProjection[2][3] * (texelFetch(tDepth, px, 0).r * 2.0 - 1.0) + uInvProjection[3][3];
  return vec3(ndc * occLens, uInvProjection[3][2]) / w;
}
float closedIn(ivec2 pixel) {
  occTexel = 1.0 / vec2(textureSize(tDepth, 0));
  occLens = vec2(uInvProjection[0][0], uInvProjection[1][1]);
  vec3 P = seenAt(pixel);
  float dist = -P.z;
  if (dist > OCC_FAR) return 1.0;
  // The surface's facing, from the nearer neighbour on each side, so that an edge does not bend it.
  vec3 l = seenAt(pixel - ivec2(2, 0));
  vec3 r = seenAt(pixel + ivec2(2, 0));
  vec3 d = seenAt(pixel - ivec2(0, 2));
  vec3 u = seenAt(pixel + ivec2(0, 2));
  vec3 dx = abs(r.z - P.z) < abs(P.z - l.z) ? r - P : P - l;
  vec3 dy = abs(u.z - P.z) < abs(P.z - d.z) ? u - P : P - d;
  vec3 n = normalize(cross(dx, dy));
  // The reach grows with distance, so that a far animal still stands on its own shade; near the lens it is a hand to a stride.
  float reach = clamp(OCC_REACH * dist, 0.5, 8.0);
  float pixels = 0.5 * reach / (dist * uInvProjection[1][1]) * float(textureSize(tDepth, 0).y);
  pixels = min(pixels, 0.2 * float(textureSize(tDepth, 0).y));
  ivec2 here = ivec2(gl_FragCoord.xy);
  float turn = 6.2832 / float(OCC_WAYS) * float(hash2(uint(here.x) + uint(uSampleIndex) * 977u, uint(here.y) + uint(uSampleIndex) * 331u) & 1023u) / 1024.0;
  // Four ways out from the point, turned for each texel and each sample of the frame; on each the highest thing within reach counts,
  // which is steadier from one texel to the next than a scatter of reads.
  float start = float(hash2(uint(here.y) + uint(uSampleIndex) * 193u, uint(here.x) + uint(uSampleIndex) * 59u) & 1023u) / 1024.0;
  float sum = 0.0;
  for (int i = 0; i < OCC_WAYS; i++) {
    float a = turn + 6.2832 * float(i) / float(OCC_WAYS);
    vec2 way = vec2(cos(a), sin(a));
    float high = 0.0;
    for (int k = 0; k < OCC_TAPS; k++) {
      float f = (float(k) + 0.3 + 0.7 * start) / float(OCC_TAPS);
      vec3 v = seenAt(pixel + ivec2(way * (2.0 + pixels * f * f))) - P;
      float len = length(v) + 1e-4;
      high = max(high, (dot(n, v) / len - 0.1) * max(1.0 - len * len / (reach * reach), 0.0));
    }
    sum += high;
  }
  float open = clamp(1.0 - OCC_DEPTH * sum / float(OCC_WAYS), 0.0, 1.0);
  // The cast shade: from ground that faces the sky, a few ways up into it, each leaning a different way; where a body or a stalk
  // stands in one, that part of the sky is gone. (What stands in the way is taken to be as thick as it is near: a body, not a wall.)
  vec3 up = vec3(uCameraWorld[0].y, uCameraWorld[1].y, uCameraWorld[2].y);
  // (Far off the shade of a body is smaller than a texel: none is looked for there.)
  float level = smoothstep(0.25, 0.7, dot(n, up)) * smoothstep(220.0, 140.0, dist);
  float shaded = 0.0;
  if (level > 0.0) {
    vec3 east = vec3(uCameraWorld[0].x, uCameraWorld[1].x, uCameraWorld[2].x);
    vec3 south = vec3(uCameraWorld[0].z, uCameraWorld[1].z, uCameraWorld[2].z);
    float high = clamp(CAST_REACH * dist, 0.9, 4.5);
    vec3 from = P + n * (0.012 * dist + 0.02);
    for (int i = 0; i < CAST_WAYS; i++) {
      float a = turn * float(OCC_WAYS) / float(CAST_WAYS) + 6.2832 * float(i) / float(CAST_WAYS);
      vec3 way = normalize(up + 0.75 * (cos(a) * east + sin(a) * south));
      for (int k = 0; k < CAST_TAPS; k++) {
        float f = (float(k) + 0.25 + 0.75 * start) / float(CAST_TAPS);
        float s = high * f * f;
        vec3 Q = from + way * s;
        vec2 ndc = Q.xy / (occLens * -Q.z);
        if (abs(ndc.x) > 1.0 || abs(ndc.y) > 1.0) break;
        float before = seenAt(ivec2((ndc * 0.5 + 0.5) / occTexel)).z - Q.z;
        if (before > 0.03 * dist + 0.1 * s && before < 0.5 + 1.2 * s) {
          shaded += 1.0 - 0.8 * f;
          break;
        }
      }
    }
  }
  open *= 1.0 - CAST_DEPTH * level * shaded / float(CAST_WAYS);
  return mix(1.0, 0.36 + 0.64 * open, smoothstep(OCC_FAR, OCC_FAR * 0.4, dist));
}

// How much of the haze counts at t metres: the near air is clear and the far closes, as over a salt flat on a still wet day.
float nearThin(float t) {
  return mix(0.45, 0.8, smoothstep(80.0, 1400.0, t)) * smoothstep(NEAR_CLEAR_A, NEAR_CLEAR_B, t);
}

// Thickness of the haze along the view from a to b metres: it thins with height, so the sum has a closed form.
float hazeBetween(vec3 ro, vec3 rd, float a, float b) {
  float k = uAir.y;
  float y = max(ro.y + rd.y * a, 0.0);
  float slope = rd.y * k;
  float len = b - a;
  float run = abs(slope * len) < 1e-3 ? len : (1.0 - exp(-slope * len)) / slope;
  return uAir.x * exp(-y * k) * run;
}
// The same sum for the low air.
float lowBetween(vec3 ro, vec3 rd, float a, float b) {
  float y = max(ro.y + rd.y * a, 0.0);
  float slope = rd.y * LOW_K;
  float len = b - a;
  float run = abs(slope * len) < 1e-3 ? len : (1.0 - exp(-slope * len)) / slope;
  return LOW_DENSITY * exp(-y * LOW_K) * run;
}

// The steam of source i at p: a column that widens and thins as it rises, torn into lumps that climb.
float steamShade;
float steamSide;
float steamAt(vec3 p, int i) {
  vec4 A = uSteamA[i];
  vec4 B = uSteamB[i];
  vec4 C = uSteamC[i];
  float y = p.y - A.y;
  float h = y / B.z;
  if (h < -0.02 || h > 1.0) return 0.0;
  h = max(h, 0.0);
  // Far from the column there is nothing, and nothing is read.
  float radius = A.w * (1.0 + 2.6 * h);
  vec2 off = p.xz - A.xz - B.xy * y;
  float reach = radius * 1.6 + (0.2 + 1.1 * h) * A.w;
  if (dot(off, off) > reach * reach) return 0.0;
  // A slow wander of the whole column, more the higher it is.
  vec2 wander = (textureLod(tNoise, vec3(C.x, y * 0.02 - uTime * 0.09, C.x * 1.7), 0.0).ga - 0.5) * (0.4 + 2.2 * h) * A.w;
  vec2 centre = A.xz + B.xy * y + wander;
  vec2 d = (p.xz - centre) / radius;
  float body = exp(-dot(d, d) * 1.7);
  if (body < 0.02) return 0.0;
  // Vapour is drawn out along its rise into strands: the lumps are read taller than they are wide, at two sizes.
  vec3 q = (p - vec3(B.x, 1.0, B.y) * C.y * uTime * 1.7) / C.z + C.x;
  q.y *= 0.45;
  float lumps = textureLod(tNoise, q, 0.0).r * 0.55 + textureLod(tNoise, q * 3.1 + 0.31, 0.0).b * 0.45;
  // Torn: there is clear air between the strands, more of it the higher they are.
  // (Soft strands: a hard edge on them is cut into dots by the few steps a view takes through a column.)
  float shape = smoothstep(0.27 + 0.26 * h + C.w, 0.82, lumps * (0.75 + 0.6 * body));
  // How deep in the column's heart this is: low and on the axis is deep, the top and the rim are not.
  steamShade = body * (1.0 - h) * (0.45 + 0.55 * shape);
  // The rim toward the brighter side of the overcast is the lit one.
  steamSide = dot(d, RIG_KEY) * (1.0 - body);
  return B.w * shape * body * pow(1.0 - h, 1.2) * smoothstep(-0.02, 0.1, h + 0.02);
}

vec3 pocketSpace(vec3 p, vec3 radii, vec2 along) {
  return vec3(dot(p.xz, along), p.y, dot(p.xz, vec2(-along.y, along.x))) / radii;
}

// A short march inside each seep's finite cloud. The crown rolls and the stem thins towards the brine, rather than cutting the ray at fixed heights.
void poolPocket(vec3 ro, vec3 rd, float far, float jitter, vec3 root, vec3 radii, vec2 along, float phase, float strength, vec3 foot, vec3 crown, inout vec3 sum, inout float trans) {
  vec2 crawl = along * (0.19 * uTime + 0.22 * sin(0.52 * uTime + phase));
  vec3 centre = root + vec3(crawl.x, 0.13 * sin(0.38 * uTime + phase), crawl.y);
  vec3 o = pocketSpace(ro - centre, radii, along);
  vec3 v = pocketSpace(rd, radii, along);
  float a = max(dot(v, v), 1e-6);
  float b = dot(o, v);
  float disc = b * b - a * (dot(o, o) - 1.0);
  if (disc <= 0.0) return;
  float edge = sqrt(disc);
  float lo = max(0.35, (-b - edge) / a);
  float hi = min(far, (-b + edge) / a);
  if (hi <= lo) return;
  float dt = (hi - lo) / 7.0;
  for (int i = 0; i < 7; i++) {
    float t = lo + (float(i) + mix(0.34, 0.66, jitter)) * dt;
    vec3 p = ro + rd * t;
    vec3 q = o + v * t;
    vec3 flow = vec3(p.xz - crawl * 0.5, p.y - 0.29 * uTime).xzy;
    vec3 tex = flow * vec3(0.26, 0.19, 0.26) + vec3(phase);
    vec4 folded = textureLod(tNoise, tex, 0.0);
    vec4 fringe = textureLod(tNoise, tex * 2.35 + folded.gba * 0.25, 0.0);
    float loft = smoothstep(-0.58, 0.44, q.y);
    float fold = sin(q.y * 2.8 + phase * 8.0 - uTime * 0.26);
    vec2 core = q.xz - vec2(0.29 * loft, 0.24 * fold * loft) + (folded.ga - 0.5) * 0.80;
    vec2 tuck = core / mix(0.49, 0.87, loft);
    float outer = 1.0 - dot(q, q);
    float stem = max(0.0, 1.0 - dot(tuck, tuck) - q.y * q.y);
    vec2 wing = (core + vec2(0.34, -0.46)) * vec2(1.95, 2.15);
    float raised = (q.y - 0.37) * 1.62;
    float curl = max(0.0, 1.0 - dot(wing, wing) - raised * raised);
    float body = max(stem, loft * curl * (0.48 + 0.22 * fold)) * smoothstep(0.0, 0.36, outer);
    float rag = smoothstep(0.33, 0.66, 0.37 * folded.r + 0.27 * folded.g + 0.36 * fringe.r);
    float cover = 1.0 - exp(-strength * rag * body * body * smoothstep(-0.02, 0.35, p.y) * dt);
    float light = smoothstep(-0.6, 0.85, q.y + 0.53 * dot(p.xz - centre.xz, RIG_KEY) / radii.x + 0.78 * (fringe.a - 0.5));
    sum += trans * cover * mix(foot * 0.69, crown * 0.90, light);
    trans *= 1.0 - cover;
  }
}

float bankFootprint(vec2 p, vec4 shape) {
  vec2 q = (p - shape.xy) / shape.zw;
  return 1.0 - smoothstep(0.08, 1.0, dot(q, q));
}

// How much of a shallow fold's shade the ray crosses, clipped by the surface it really meets. A stalk before the fold
// keeps its light, and the salt that crosses it takes the shade a little at a time.
vec2 farFold(vec3 ro, vec3 rd, float reach, vec3 centre, vec3 radii, float strength) {
  vec3 q = (ro - centre) / radii;
  vec3 v = rd / radii;
  float speed2 = dot(v, v);
  float middle = -dot(q, v) / speed2;
  vec3 closest = q + v * middle;
  float across = 1.0 - dot(closest, closest);
  if (middle < 0.0 || across <= 0.0) return vec2(0.0);
  float span = sqrt(across / speed2);
  float entry = max(middle - span, 0.0);
  float end = min(middle + span, reach);
  if (entry >= end) return vec2(0.0);
  // Integral of the parabolic profile along this chord. There is neither a screen-space seam nor a single common upper edge.
  float a = (entry - middle) / span;
  float b = (end - middle) / span;
  float crossed = across * span * max(0.0, (b - a) - (b * b * b - a * a * a) / 3.0);
  vec3 p = ro + rd * (0.45 * entry + 0.55 * end);
  vec4 folds = textureLod(tNoise, vec3(p.xz / 113.0 + vec2(0.19, 0.47), 0.64 + uTime * 0.002), 1.1);
  float flight = 0.54 + 0.58 * smoothstep(0.28, 0.68, folds.g * 0.61 + folds.r * 0.39);
  float top = smoothstep(0.13, 0.96, (p.y - centre.y) / radii.y + 0.39 * (folds.a - 0.5));
  return vec2(strength * crossed * flight, top);
}

void main() {
  vec3 ro;
  vec3 rd;
  float far;
  // 1 where the view ends on the sky. The sky's low band is a picture of the far distance with its own air in it: only the near air lies over it.
  float open;
  viewRay(ro, rd, far, open);
  vec3 airLight = uAirColour;
  // The far air greys with the sky as the rain comes on.
  float dusk = duskAt(uShotTime);
  bool layeredAir = layeredAirAt(uShotTime);
  vec3 sum = vec3(0.0);
  float trans = 1.0;

  // Steam takes the sky's light, so it greys with the sky as the rain comes on: it is never brighter than the overcast behind it.
  // Its foot takes the light the brine throws up.
  vec3 steamLit = (uSkyZenith * 0.6 + uSkyHorizon * 0.4) * STEAM_GREY * mix(1.0, dusk, STEAM_DUSK);
  vec3 steamFoot = STEAM_FOOT * mix(1.0, dusk, STEAM_DUSK);
  ivec2 here = ivec2(gl_FragCoord.xy);
  // (Half a step of play, and a different one for each sample of a frame: the frame's samples together are smoother than any one.)
  float jitter = 0.25 + 0.5 * float(hash2(uint(here.x) + uint(uSampleIndex) * 131u, uint(here.y) + uint(uSampleIndex) * 71u) & 1023u) / 1024.0;
#ifdef SHEETS
  // The steam of each source, nearest first, each marched in its own stretch of the view: a far column is cut as finely as a near one.
  // Offsets are tied to the pixel, never to the sample: thin vapour must not flicker.
  if (uShow.z > 0.5) {
    for (int i = 0; i < ${MAX_STEAM}; i++) {
      if (i >= uSteamCount || trans < 0.02) break;
      vec4 A = uSteamA[i];
      vec4 B = uSteamB[i];
      // Only the part of the view between the source's foot and its top is worth the steps, and of that only what lies inside a round
      // wall set about the column. (The column leans: in a space that leans with it it stands straight, and the view is still a line.)
      float t0 = 0.0;
      float t1 = far;
      if (abs(rd.y) > 1e-4) {
        float ta = (A.y - 0.02 * B.z - ro.y) / rd.y;
        float tb = (A.y + B.z - ro.y) / rd.y;
        t0 = max(t0, min(ta, tb));
        t1 = min(t1, max(ta, tb));
      } else if (ro.y < A.y - 0.02 * B.z || ro.y > A.y + B.z) continue;
      if (t1 <= t0) continue;
      // The wall is as wide as the column is at the highest point the view reaches in it (steamAt's own bound).
      float highest = clamp((ro.y + rd.y * (rd.y > 0.0 ? t1 : t0) - A.y) / B.z, 0.0, 1.0);
      float wall = A.w * (1.8 + 5.26 * highest);
      vec2 o = ro.xz - A.xz - B.xy * (ro.y - A.y);
      vec2 v = rd.xz - B.xy * rd.y;
      float vv = dot(v, v);
      if (vv < 1e-8) {
        if (dot(o, o) > wall * wall) continue;
      } else {
        float b = dot(o, v) / vv;
        float disc = b * b - (dot(o, o) - wall * wall) / vv;
        if (disc < 0.0) continue;
        disc = sqrt(disc);
        t0 = max(t0, -b - disc);
        t1 = min(t1, -b + disc);
      }
      if (t1 <= t0) continue;
      float dt = (t1 - t0) / float(${STEAM_STEPS});
      for (int k = 0; k < ${STEAM_STEPS}; k++) {
        float tk = t0 + (float(k) + jitter) * dt;
        vec3 p = ro + rd * tk;
        float sigma = steamAt(p, i);
        if (sigma <= 0.0) continue;
        float a = (1.0 - exp(-sigma * dt)) * smoothstep(STEAM_NEAR_A, STEAM_NEAR_B, tk);
        // Steam is white where the sky reaches it, on its top and its rim, and grey in its heart, where its own body stands over it.
        sum += trans * a * mix(steamFoot, steamLit, smoothstep(0.0, STEAM_WHOLE, p.y - A.y)) * (mix(1.1, 0.62, smoothstep(0.05, 0.7, steamShade)) + 0.12 * steamSide);
        trans *= 1.0 - a;
      }
    }
    // From the high opening lens, separate pockets rise over the inner brine. The lower lenses keep their current low sheets.
    if (uShotTime < WIDE_END) {
      poolPocket(ro, rd, far, jitter, vec3(0.05, 1.85, 2.98), vec3(3.05, 2.55, 2.45), vec2(-0.88, -0.475), 0.14, 0.58, steamFoot, steamLit, sum, trans);
      poolPocket(ro, rd, far, jitter, vec3(-3.6, 1.05, -1.55), vec3(3.4, 1.35, 2.0), vec2(-0.62, -0.7846), 0.61, 0.20, steamFoot, steamLit, sum, trans);
    } else if (uMistCount > 0 && abs(rd.y) > 1e-4) {
      vec2 wind = vec2(-0.96, -0.27);
      for (int k = 0; k < 6; k++) {
        // Below the lens the sheets are met from the top one down, above it from the lowest up.
        int level = rd.y < 0.0 ? 5 - k : k;
        float fl = float(level);
        float y = 0.1 + 0.26 * fl + 0.055 * fl * fl;
        float t = (y - ro.y) / rd.y;
        if (t <= 0.25 || t >= far) continue;
        vec3 p = ro + rd * t;
        // No sheet is level: it bellies and lifts, and the view meets it where it really is.
        float belly = textureLod(tNoise, vec3(p.xz / 19.0 + fl * 0.37, 0.4 + uTime * 0.011), 0.0).g - 0.5;
        t = clamp((y + belly * (0.25 + 0.14 * fl) - ro.y) / rd.y, 0.0, far);
        p = ro + rd * t;
        float cover = 0.0;
        for (int m = 0; m < ${MAX_MIST}; m++) {
          if (m >= uMistCount) break;
          vec2 d = (p.xz - uMist[m].xy - wind * y * 1.6) / (uMist[m].z * (1.0 + 0.3 * y));
          cover += uMist[m].w * exp(-dot(d, d));
        }
        cover *= smoothstep(uClear[0].z, uClear[0].z + 7.0, length(p.xz - uClear[0].xy)) * smoothstep(uClear[1].z, uClear[1].z + 7.0, length(p.xz - uClear[1].xy));
        if (cover < 0.004) continue;
        // Carried downwind at the pace of a walk, the upper sheets faster than the lower; pushed about by a second, slower field.
        // (One sheet's wisps stand nearly over the next one's, a little downwind: together they are plumes that lean, with clear brine
        // between them. Sheets torn each its own way lay one over another into an even film, a flat soft card.)
        vec2 at = p.xz - wind * (uTime * (0.34 + 0.05 * fl) + 1.1 * y);
        vec2 push = (textureLod(tNoise, vec3(at / 23.0, 0.13 + 0.04 * fl + uTime * 0.017), 0.0).ga - 0.5) * 5.0;
        float big = textureLod(tNoise, vec3((at + push) / 9.5, 0.21 + 0.05 * fl + uTime * 0.03), 0.0).g;
        float small = textureLod(tNoise, vec3((at + push * 1.6) / 2.7, 0.33 + 0.09 * fl - uTime * 0.05), 0.0).b;
        float wisp = smoothstep(0.66, 0.92, big * 0.72 + small * 0.4 + 0.1 * min(cover, 1.0));
        if (wisp <= 0.0) continue;
        // How much of a sheet the view crosses: more the flatter it looks along it, and nothing where a solid stands in it.
        float crossed = min((0.2 + 0.09 * fl) / abs(rd.y), 2.5);
        float a = 1.0 - exp(-wisp * cover * crossed * 0.05 * exp(-y / 1.5));
        a *= smoothstep(0.25, 1.6, t) * smoothstep(0.0, 0.5, far - t);
        sum += trans * a * mix(steamFoot, steamLit, smoothstep(0.0, STEAM_WHOLE, y)) * 0.98;
        trans *= 1.0 - a;
      }
    }
  }
#else
  // The steam, marched only where the view passes a source. Offsets are tied to the pixel, never to the sample: thin vapour must not flicker.
  if (uShow.z > 0.5 && uSteamCount > 0) {
    float t0 = 1e9;
    float t1 = -1.0;
    for (int i = 0; i < ${MAX_STEAM}; i++) {
      if (i >= uSteamCount) break;
      vec4 A = uSteamA[i];
      vec4 B = uSteamB[i];
      float reach = A.w * 3.6 + 0.5 * B.z * (1.0 + length(B.xy));
      vec3 c = A.xyz + vec3(B.x, 1.0, B.y) * B.z * 0.5;
      vec3 oc = ro - c;
      float b = dot(oc, rd);
      float disc = b * b - dot(oc, oc) + reach * reach;
      if (disc < 0.0) continue;
      disc = sqrt(disc);
      if (-b + disc < 0.0) continue;
      t0 = min(t0, max(-b - disc, 0.0));
      t1 = max(t1, -b + disc);
    }
    t1 = min(t1, far);
    if (t1 > t0) {
      float dt = (t1 - t0) / 12.0;
      for (int k = 0; k < 12; k++) {
        vec3 p = ro + rd * (t0 + (float(k) + jitter) * dt);
        float sigma = 0.0;
        for (int i = 0; i < ${MAX_STEAM}; i++) {
          if (i >= uSteamCount) break;
          sigma += steamAt(p, i);
        }
        if (sigma <= 0.0) continue;
        float a = 1.0 - exp(-sigma * dt);
        sum += trans * a * steamLit * (mix(1.1, 0.62, smoothstep(0.05, 0.7, steamShade)) + 0.12 * steamSide);
        trans *= 1.0 - a;
        if (trans < 0.02) break;
      }
    }
  }
#endif
  // However many columns and sheets a view crosses, what stands behind them is still seen through them.
  float steamed = 1.0 - trans;
  if (steamed > 0.0) {
    float keep = STEAM_MOST * (1.0 - exp(-steamed / STEAM_MOST)) / steamed;
    sum *= keep;
    trans = 1.0 - steamed * keep;
  }

  // The haze, and the rain inside it at its own distance.
  float curtain = uRain.z / max(length(rd.xz), 0.05);
  float az = atan(rd.x, -rd.z);
  // The shaft walks along the horizon with the wind, a degree a second, and the sky's raining cloud walks with it.
  // A shaft of rain is narrow at its foot and wide under its cloud, and the wind leans it.
  float elev = rd.y / max(length(rd.xz), 0.05);
  float walk = az - uRain.x - RAIN_TURN + RAIN_WALK * (uTime - RAIN_AT);
  // One shaft after another along the horizon, each its own width and weight; only the first is drawn: the place has one curtain, and
  // the lens of the thin crust, which the walk would bring a second one to, has a dry sky in its picture.
  float shaft = floor(walk / RAIN_APART + 0.5);
  walk -= shaft * RAIN_APART;
  float own = fract(sin(shaft * 12.9898 + 4.1) * 43758.5453);
  // The foot of a shaft trails behind its cloud: every streak leans the same way.
  // (Far off and seen square on, the trails hang straight.)
  float lean = walk + 0.02 * elev;
  // The rain hangs from the dark belly of its cloud, and the belly is drawn with it, by the same fields: the veil has no top of its own.
  // Over it and to either hand of it the overcast is a heavy mass with a ragged underside; under that underside the rain comes down as
  // veils of unlike width and weight, whole under the cloud and thinner toward the flats, where much of it never arrives.
  float rain = 0.0;
  float rainDepth = curtain;
  float u0 = lean / (uRain.y * (0.9 + 0.4 * own));
  if (uShow.y > 0.5 && far > curtain && rd.y > -0.02 && elev < RAIN_TOP * 2.0 && abs(u0) < 2.6 && abs(shaft) < 0.5) {
    float el = elev;
    float u = u0;
    float above = rainDeck(lean, el, own).y;
    float base = RAIN_TOP * 0.72;
    // The veils: each field slides through the tile's depth as it goes along the horizon, so that no veil and no trail comes again a
    // tile further on (read flat, the veil was a comb of the same few teeth).
    float veils = textureLod(tNoise, vec3(lean * 2.9 + own, el * 0.6 + uTime * 0.006, 0.4 + uTime * 0.012 + lean * 0.83), 0.0).g;
    float torn = textureLod(tNoise, vec3(lean * 8.5, el * 1.3 + 0.3 + uTime * 0.02, 0.8 + uTime * 0.016 + lean * 1.47), 0.0).a;
    float body = exp(-u * u * 0.9) * smoothstep(0.26, 0.7, veils * 0.62 + torn * 0.38 + 0.26 * exp(-u * u * 2.5));
    // The trails inside a veil: soft, each its own weight, and they come down (the height of the veil in some twenty seconds: it is far off).
    float fine = textureLod(tNoise, vec3(lean * 12.0, el * 4.0 + uTime * 0.03, 0.13 + lean * 4.86), 0.0).g;
    float fall = textureLod(tNoise, vec3(lean * 5.5 + 0.4, el * 7.0 + uTime * 0.06, 0.37 + uTime * 0.008 + lean * 2.89), 0.0).a;
    float trails = 0.72 + 0.56 * smoothstep(0.25, 0.75, fine * 0.5 + fall * 0.5);
    // How far down a veil comes: few come all the way, and each ends in a fringe.
    float reachDown = smoothstep(0.25, 0.7, torn * 0.6 + fine * 0.4);
    float hang = mix(0.25 + 0.75 * reachDown, 1.0, smoothstep(0.0, base * 0.8, el)) * smoothstep(-0.006, 0.012, el);
    rain = uRain.w * 1.6 * (0.7 + 0.6 * own) * body * hang * trails * (1.0 - above);
    if (layeredAir && uShotTime < ${cutAt(DRY_FROM)}) {
      // Two overlapping runs inside the original curtain. The farther one is wider, lower on the cloud and sheds out above the flats.
      // Keep the common belly and soft footprint; the thinner core between them admits a view through to the escarpment.
      float frontU = (u + 0.34 - 0.17 * (torn - 0.5)) / 0.40;
      float rearU = (u - 0.48 + 0.20 * (veils - 0.5)) / 0.57;
      float frontHang = smoothstep(0.006 + 0.012 * (1.0 - torn), 0.039, el);
      float rearHang = smoothstep(0.018 + 0.019 * (1.0 - fine), 0.065, el);
      float front = 0.81 * exp(-frontU * frontU) * mix(0.32, 1.0, frontHang);
      float rear = 0.84 * exp(-rearU * rearU) * rearHang * smoothstep(curtain * 1.03, curtain * 1.25, far);
      rain *= 0.58 + front + rear;
      rainDepth *= (0.58 + 0.84 * front + 1.24 * rear) / (0.58 + front + rear);
    }
  }
  float show = uShow.x;
  // Where the view ends on the sky only the near air lies over it (the far picture has its own), but for its foot: there the air closes
  // over the picture's own ground, so the flats run out into white and have no last line.
  float reach = min(far, mix(60000.0, HAZE_OVER_SKY, open));
  float foot = 2.2 * exp(-max(elev, 0.0) / 0.006) * open * show;
  // The far air is not one even sheet. The overcast lets more light down in one place than in another, and the vapour lies on the flats
  // in banks: both stand in stretches, half a kilometre across and a hundred metres across, that travel with the wind, and a lens a few
  // metres up sees them edge on, as band behind band to the horizon. The air also lies in strata, thicker and thinner, which a level
  // view sees as long bands along the horizon. Near the lens there is too little air for any of it to show.
  // (Each field is read no finer than the stretch of flat one row of a small screen covers there, by distance alone and not by the
  // frame's size: far off the bands close into their mean, and nothing in them can flicker.)
  float farShare = smoothstep(80.0, 500.0, far);
  float along = mix(min(far, 5000.0), 1400.0, open);
  vec2 over = ro.xz + rd.xz / max(length(rd.xz), 0.05) * along - vec2(-0.96, -0.27) * 2.4 * uTime;
  float grain = along * along / max(ro.y, 1.0) * 0.0009;
  vec2 patchy = smoothstep(vec2(0.32), vec2(0.68), textureLod(tNoise, vec3(over / 900.0, 0.23 + uTime * 0.004), clamp(log2(grain / 14.0), 0.0, 6.0)).rg);
  vec2 banks = smoothstep(vec2(0.32), vec2(0.68), textureLod(tNoise, vec3(over / 240.0 + 0.37, 0.57 + uTime * 0.006), clamp(log2(grain / 3.75), 0.0, 6.0)).rg);
  if (layeredAir) {
    // Break the old uniform strip at the sky's foot into patches that thin at different heights. This is sky only, not fog over a subject.
    float skirt = 0.006 + 0.006 * banks.r + 0.003 * patchy.r;
    float crest = elev + 0.003 * (0.5 - banks.g);
    float ascent = 0.5 * (crest + sqrt(crest * crest + 0.000004));
    foot = (1.62 + 0.47 * patchy.g) * exp(-ascent / skirt) * open * show;
  }
  float strata = smoothstep(0.32, 0.68, textureLod(tNoise, vec3(az * 1.3 + uTime * 0.003, elev * 22.0, 0.61 + uTime * 0.006), 0.0).b);
  float lightField = 0.5 * patchy.r + 0.5 * banks.r;
  float airLit = mix(1.0, 0.8 + 0.4 * lightField, farShare);
  float airBody = mix(1.0, 0.25 + 1.5 * mix(0.5 * patchy.g + 0.5 * banks.g, strata, 0.4), farShare);
  // (Low over the flats the far air takes the warm light of the low air: the flats fade into pink grey, not into white.)
  // (The first lens stands high and looks over kilometres of flat: from there the far air is the sky's, cool and grey, and the warm
  // light of the low air is seen only near. The far flats lie in plainer stretches of light and shade under it.)
  float first = step(uShotTime, WIDE_END);
  float farCool = first * smoothstep(120.0, 500.0, far);
  vec3 farLight = mix(airLight, LOW_LIGHT * 1.18, 0.55 * (1.0 - 0.6 * first) * exp(-abs(elev) / 0.03)) * airLit;
  // The same overcast lights the upper side of a shallow fold and shades the salt out beneath it. That overlapping light,
  // from two widely spaced places, interrupts the straight salt-to-sky boundary without drawing another layer over the hills.
  float foldShade = 0.0;
  float foldGlow = 0.0;
  if (uShotTime >= ${cutAt(CLEAR_FROM.wallow)} && uShotTime < ${cutAt(DRY_FROM)} && show > 0.5 && far > 120.0 && abs(elev) < 0.10) {
    vec3 drift = vec3(-0.47, 0.0, -0.13) * uTime;
    vec2 nearFold = farFold(ro, rd, far, vec3(150.0, 3.4, -192.0) + drift, vec3(57.0, 6.8, 43.0), 0.010);
    vec2 deepFold = farFold(ro, rd, far, vec3(274.0, 5.8, -120.0) + drift, vec3(57.0, 8.3, 37.0), 0.009);
    float shadow = nearFold.x * (1.0 - 0.64 * nearFold.y) + deepFold.x * (1.0 - 0.64 * deepFold.y);
    foldShade = 1.0 - exp(-1.75 * shadow);
    foldGlow = (1.0 - exp(-1.55 * (nearFold.x + deepFold.x))) * smoothstep(210.0, 1200.0, far);
    farLight *= 1.0 + 0.28 * foldGlow;
  }

  // The banks. A bank is a body: it stands where the slow fields say, as high as it is thick, its crown is cut into lumps that climb and
  // turn over, and the sky lights it from above, so its crown is white and its heart and its foot are grey and warm. The view is cut
  // into stretches that lengthen with distance, and each reads the fields no finer than its own length (the noise's smaller copies):
  // a near bank has its lumps, a far one is the mean of what the stretch crosses, and nothing in it can flicker.
  vec3 weather = vec3(0.0, 1.0, 2.0);
${BANKS.shots.map((shot) => `  weather = mix(weather, vec3(${f(shot.amount)}, ${f(shot.start[0])}, ${f(shot.start[1])}), step(${f(shot.from)}, uShotTime));`).join('\n')}
  float ta = BANK_NEAR;
  // (Over the sky the banks are marched to their own far end: they stand in front of the far picture and take its hills.)
  float tb = min(mix(reach, BANK_FAR, open), BANK_FAR);
  if (rd.y > 1e-4) tb = min(tb, (BANK_TOP - ro.y) / rd.y);
  if (ro.y > BANK_TOP) {
    if (rd.y < -1e-4) ta = max(ta, (BANK_TOP - ro.y) / rd.y);
    else tb = -1.0;
  }
  float done = 0.0;
  // What the banks leave of the view behind them.
  float past = 1.0;
  if (show > 0.5 && tb > ta * 1.02) {
    float a0 = 1.0 - exp(-hazeBetween(ro, rd, 0.0, ta) * nearThin(0.5 * ta));
    sum += trans * a0 * airLight;
    trans *= 1.0 - a0;
    float ratio = pow(tb / ta, 1.0 / float(BANK_STEPS));
    float t0 = ta;
    vec2 wind = vec2(-0.96, -0.27) * BANK_DRIFT * uTime;
    vec4 bankA = ${v4(BANK_FOOTPRINTS.flats[0])};
    vec4 bankB = ${v4(BANK_FOOTPRINTS.flats[1])};
    float shoulder = 0.0;
    if (uShotTime >= ${cutAt(CLEAR_FROM.colony[0])} && uShotTime < ${cutAt(CLEAR_FROM.colony[1])}) {
      bankA = ${v4(BANK_FOOTPRINTS.colony[0])};
      bankB = ${v4(BANK_FOOTPRINTS.colony[1])};
    } else if (uShotTime >= ${cutAt(DRY_FROM)}) {
      bankA = ${v4(BANK_FOOTPRINTS.crust[0])};
      bankB = ${v4(BANK_FOOTPRINTS.crust[1])};
      shoulder = 0.68;
    } else if (uShotTime >= ${cutAt(CLEAR_FROM.wallow)}) {
      bankA = ${v4(BANK_FOOTPRINTS.wallow[0])};
      bankB = ${v4(BANK_FOOTPRINTS.wallow[1])};
      shoulder = 0.84;
    }
    // (Seen from high up and far off the banks are thin and take the sky's cool light.)
    vec3 bankLit = mix(BANK_LIT, airLight * 0.84, first) * mix(1.0, dusk, 0.5);
    vec3 bankDeep = mix(BANK_DEEP, airLight * 0.7, first) * mix(1.0, dusk, 0.5);
    // (Where in its stretch each is read: the texel's own place, moved on by the golden share at each sample of a frame, so that the
    // frame's samples between them read the whole stretch evenly and the banks come out smooth.)
    float where = fract(float(hash2(uint(here.x), uint(here.y)) & 1023u) / 1024.0 + float(uSampleIndex) * 0.61803);
    for (int k = 0; k < BANK_STEPS; k++) {
      float t1 = t0 * ratio;
      float dt = t1 - t0;
      // (A near stretch is read about its middle, so that its banks keep their shape: read anywhere along it, the samples of a frame
      // made one even fog of them. A far stretch is read all along, and comes out as the mean of what it crosses.)
      float spread = mix(0.45, 1.0, smoothstep(36.0, 120.0, t0));
      float tk = t0 + dt * (0.5 + (where - 0.5) * spread);
      vec3 p = ro + rd * tk;
      vec2 at = p.xz - wind;
      vec4 big = textureLod(tNoise, vec3(at / BANK_ACROSS, 0.37 + uTime * 0.0018), clamp(log2(dt * spread / (BANK_ACROSS / 28.0)), 0.0, 6.0));
      // Its lumps, which climb: the crown is cut by them, and so is its side. (Never read at the tile's finest: a lump is metres across.)
      vec4 lump = textureLod(tNoise, vec3(at.x, p.y * 1.3 - uTime * BANK_RISE, at.y) / 28.0 + vec3(0.0, 0.0, uTime * 0.004), clamp(log2(dt * spread / 3.5), 1.0, 6.0));
      float h;
      float body;
      if (layeredAir) {
        // The slow field leaves holes. Within each island a curved cross-section joins foot, shaded belly, and rolling crown.
        // Unlike a common height cutoff, both surfaces bend with the world's bank field and its smaller convecting folds.
        vec2 bent = at + (big.ra - 0.5) * 27.0;
        float pocket = max(bankFootprint(bent, bankA), 0.86 * bankFootprint(bent, bankB));
        float roll = smoothstep(0.36, 0.64, dot(big.rga, vec3(0.35, 0.53, 0.12)));
        float island = clamp(roll * 0.37 + pocket * (0.63 + 0.22 * roll), 0.0, 1.0);
        float radiusY = mix(0.85, 4.35, island) * (0.82 + 0.36 * big.a);
        float liftY = 0.16 + (1.15 + 0.7 * pocket) * smoothstep(0.30, 0.66, big.b) + 0.48 * lump.b;
        float heightY = (p.y - liftY) / (2.0 * radiusY) + (0.49 - lump.r) * 0.31;
        float across = 2.0 * heightY - 1.0;
        float section = max(0.0, 1.0 - across * across);
        float ragged = mix(0.78, 1.0, smoothstep(0.30, 0.64, lump.r * 0.55 + lump.a * 0.45));
        body = island * section * (0.32 + 0.68 * section) * ragged * (1.0 + shoulder * pocket);
        h = heightY;
      } else {
        // Stock seep air: keep the existing light, coverage and portal through the distant stalks.
        float stand = max(smoothstep(0.42, 0.57, big.g * 0.72 + big.a * 0.28), 0.5 * smoothstep(110.0, 340.0, tk));
        float top = BANK_TOP * (0.12 + 0.88 * stand) * (0.4 + 1.0 * big.a);
        h = max(p.y, 0.0) / top;
        float lift = top * 0.38 * smoothstep(0.28, 0.5, big.r);
        body = smoothstep(1.0, mix(0.6, 0.15, spread * spread), h + (0.5 - lump.r) * 1.4) * smoothstep(0.0, 0.5, stand * 0.55 + (lump.r - 0.38) * 1.3) * smoothstep(lift * 0.4, lift * 1.2 + 0.01, p.y + (lump.b - 0.5) * lift);
      }
      float sigma = weather.x * BANK_THICK * body * smoothstep(weather.y, weather.z, tk);
      float tau = sigma * dt + hazeBetween(ro, rd, t0, t1) * nearThin(t0 + 0.5 * dt);
      float a = 1.0 - exp(-tau);
      past *= exp(-sigma * dt);
      // The sky lights the crown; the heart and the underside have the bank's own body over them and are grey and warm.
      // (Far off a bank is seen whole and from outside, in the sky's light all through: the distance goes out pale, with no dark band
      // over the horizon.)
      float lit = mix(smoothstep(0.3, 1.0, h + (0.5 - lump.r) * 0.5) * (0.85 + 0.3 * lump.b), 0.9, smoothstep(60.0, 240.0, tk));
      // (No two banks stand in one light: the sheet over one is thinner than over the next.)
      vec3 light = mix(bankDeep, bankLit, lit) * airLit * (0.8 + 0.4 * lump.a);
      // (What of the stretch is plain haze takes the haze's light.)
      float share = sigma * dt / max(tau, 1e-6);
      vec3 scattered = mix(mix(LOW_LIGHT * 1.12, airLight, smoothstep(0.0, 10.0, p.y)) * airLit * mix(1.0, dusk, smoothstep(200.0, 2000.0, t0)), light, share);
      if (foldGlow > 0.0) scattered *= 1.0 + 0.30 * foldGlow * smoothstep(48.0, 176.0, tk);
      sum += trans * a * scattered;
      trans *= 1.0 - a;
      t0 = t1;
    }
    done = tb;
  }
  float a = 1.0 - exp(-hazeBetween(ro, rd, done, max(reach, done)) * nearThin(0.5 * (done + max(reach, done))) * show - foot);
  sum += trans * a * farLight * mix(1.0, dusk, smoothstep(200.0, 2000.0, 0.5 * (done + max(reach, done))));
  trans *= 1.0 - a;
  if (rain > 0.0) {
    // The veil and its cloud hang far off, behind all the air drawn so far, and are seen through it. Falling rain under an overcast is
    // darker than whatever is behind it, the sky or the far flats: it takes their light and gives little of its own.
    float r = 0.8 * (1.0 - exp(-rain)) * exp(-0.3 * hazeBetween(ro, rd, 0.0, rainDepth) * show);
    sum += trans * r * airLight * 0.3 * dusk;
    trans *= 1.0 - r;
  }
  // The low air lies over all of it: the foot of the rain and the last of the flats go out in it, and the horizon has no line.
  float low = lowBetween(ro, rd, 0.0, mix(far, LOW_OVER_SKY, open)) * mix(LOW_NEAR, 1.0, smoothstep(LOW_WHOLE_A, LOW_WHOLE_B, far)) * smoothstep(NEAR_CLEAR_A, NEAR_CLEAR_B, far) * mix(1.0, LOW_SKY_SHARE, open) * airBody;
  low += VEIL_SHARE * step(VEIL_FROM, uShotTime) * step(uShotTime, VEIL_TO) * (1.0 - exp(-far * 0.4));
  // (The low air lies far off for the most part, and a bank that stands before it hides it as it hides the flat.)
  float lowTaken = (1.0 - exp(-low)) * show * mix(0.2, 1.0, past);
  sum = sum * (1.0 - lowTaken) + mix(LOW_LIGHT, airLight * 0.86, 0.55 * farCool) * airLit * mix(1.0, dusk, LOW_DUSK) * lowTaken * (1.0 + 0.21 * foldGlow);
  trans *= 1.0 - lowTaken;
  // What the nearness of things takes from a surface's light is taken before the air lies over it.
  // So is the slow shade of the cloud that crosses the flats.
  // (And the far flats stand in the same lit and shaded stretches as the air over them: a white flat in shade is grey, and has distance.)
  if (open < 0.5) trans *= closedIn(2 * here) * mix(rigCloud((ro + rd * far).xz), 1.0, smoothstep(2000.0, 6000.0, far)) * mix(1.0, 0.52 + 0.6 * lightField, farShare) * mix(1.0, 0.64 + 0.62 * strata, first * smoothstep(100.0, 400.0, far)) * (1.0 - 0.35 * foldShade);
  // A little light reaches the raised shelf beyond the seep's right shore. It falls away before the lens reaches the dome:
  // the intervening bank, the wader and the brine all keep their own darks.
  if (uShotTime > ${seepShelfAt(6064)} && uShotTime < ${seepShelfAt(6152)} && show > 0.5 && open < 0.5 && far > 65.0 && far < 123.0) {
    vec3 p = ro + rd * far;
    vec2 shelf = (p.xz - vec2(49.0, -72.0)) / vec2(16.0, 22.0);
    float ground = smoothstep(0.12, 0.58, p.y) * (1.0 - smoothstep(2.6, 4.6, p.y));
    float footprint = (1.0 - smoothstep(0.25, 1.12, dot(shelf, shelf))) * (0.86 + 0.14 * shelf.x);
    float reachShelf = smoothstep(65.0, 78.0, far) * (1.0 - smoothstep(103.0, 123.0, far));
    float visit = smoothstep(${seepShelfAt(6064)}, ${seepShelfAt(6090)}, uShotTime) * (1.0 - smoothstep(${seepShelfAt(6115)}, ${seepShelfAt(6152)}, uShotTime));
    float veil = 0.32 * footprint * ground * reachShelf * visit;
    if (veil > 0.0) {
      sum += trans * veil * mix(vec3(0.387, 0.346, 0.325), airLight, 0.18);
      trans *= 1.0 - veil;
    }
  }
  // Past the last stalks of the thin crust view, pale light comes back off shallow, staggered reaches of the north flat.
  // This is receiver light, not opacity: the upper escarpment, brine before the flat and all near silhouettes keep their air.
  if (uShotTime >= ${cutAt(DRY_FROM)} && show > 0.5 && open < 0.5 && far > 145.0 && far < 480.0) {
    vec3 p = ro + rd * far;
    if (p.x > -44.0 && p.x < 115.0 && p.z < -130.0 && p.z > -422.0 && abs(p.y) < 0.58) {
      vec2 drift = uTime * vec2(-0.23, -0.085);
      vec4 shape = textureLod(tNoise, vec3((p.xz - drift) / vec2(115.0, 140.0) + vec2(0.33, 0.61), 0.37), 1.25);
      float low = (1.0 - smoothstep(0.16, 0.58, abs(p.y))) * smoothstep(145.0, 172.0, far) * (1.0 - smoothstep(440.0, 480.0, far));
      float across = smoothstep(-44.0, -9.0, p.x) * (1.0 - smoothstep(68.0, 115.0, p.x));
      float margin = -221.0 + 37.0 * (shape.r - 0.5) + 23.0 * (shape.a - 0.5);
      float bankA = 1.0 - smoothstep(5.0, 24.0, abs(p.x - 7.0 - 8.0 * (shape.b - 0.5)));
      float bankB = 1.0 - smoothstep(7.0, 27.0, abs(p.x - 48.0 + 7.0 * (shape.g - 0.5)));
      float lit = (1.0 - smoothstep(8.0, 48.0 + 9.0 * shape.g, abs(p.z - margin))) * (0.76 + 0.30 * max(bankA, bankB));
      float away = 1.0 - smoothstep(12.0, 56.0 + 13.0 * shape.b, abs(p.z - margin + 99.0));
      sum += trans * 0.38 * airLight * lit * across * low;
      trans *= 1.0 - 0.115 * away * across * low;
    }
  }
  gl_FragColor = vec4(sum, trans);
}`;
