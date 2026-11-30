// The evening banks below the lid. Their footprint and the height of their heads come from the photographs in cloud.data.ts.
// The rising lens leaves the banks behind until it can see the rim vapour through them. Measures are the lid's: one unit across is
// half the height of the view on the water at the cut, one unit up is the height of the camera at the cut.
import * as THREE from 'three';

/** The one deck and the height range of its heads. */
export const BANK_DECK = { low: 0.82, top: 0.9, relief: 0.012 };

/** The half axes, in units across, of the lake about the line of the climb: the banks are fewest over it at first. */
export const BANK_LAKE = [1.17, 0.84];

/** How high the lens is, in heights of the camera at the cut, when the banks begin to come, and when they stand whole. */
export const BANK_FROM = 1.015;
export const BANK_FULL = 1.075;

/** How high the lens is when nothing is left of the banks: from there on they are not drawn. */
export const BANK_GONE = 1.68;

/**
 * The uniforms of the banks, from those of the lid: the same frame, colours, shade and photographs, lit by the sun of the rise.
 */
export function banksUniforms(lid: Record<string, THREE.IUniform>, sun: readonly number[]): Record<string, THREE.IUniform> {
  const of = (name: string): THREE.IUniform => lid[name] as THREE.IUniform;
  return {
    uBankFrame: of('uLidFrame'),
    uBankSun: { value: new THREE.Vector3(sun[0], sun[1], sun[2]).normalize() },
    uBankSunlit: of('uLidSunlit'),
    uBankShade: of('uLidShade'),
    uBankInside: of('uLidInside'),
    uBankShadow: of('uLidShadow'),
    uBankWater: of('uLidWater'),
    uBankMap: of('uLidMap'),
    // The rows of pixels the banks are read for at the height of the cut; as the lens climbs they are read finer.
    uBankRows: { value: 720 },
    uBankRasterRows: { value: 720 },
  };
}

const G = (n: number): string => n.toFixed(4);

export const BANKS_GLSL = /* glsl */ `
uniform vec4 uBankFrame;
uniform vec3 uBankSun;
uniform vec3 uBankSunlit;
uniform vec3 uBankShade;
uniform vec3 uBankInside;
uniform float uBankShadow;
uniform vec4 uBankWater;
uniform sampler2D uBankMap;
uniform float uBankRows;
uniform float uBankRasterRows;

const float BANK_LOW = ${G(BANK_DECK.low)};
const float BANK_TOP = ${G(BANK_DECK.top)};
const float BANK_RELIEF = ${G(BANK_DECK.relief)};
const float BANK_TILE = ${G(512)};
const vec2 BANK_LAKE = vec2(${BANK_LAKE.map(G).join(', ')});

// The deck at a place, read from the photographs of banks of cumulus. x: how much cloud stands there: banks of two sizes with their
// smaller heads, and open places between them, some wide and some narrow. y: how high its heads stand, 0 to 1: the banks, the same banks
// smaller on them, and smaller again, so the top has heads of every size the lens is near enough to see. 'lod' is how coarse the eye
// sees the place: nothing finer than a pixel is read, so nothing swims.
vec2 bankHeads(vec2 p, float lod, bool fine, float soft) {
  float big = textureLod(uBankMap, p * 1.6 + vec2(0.31, 0.62), max(lod + 0.68, 0.0) + 0.7 * soft).r;
  vec2 p2 = vec2(0.8 * p.x - 0.6 * p.y, 0.6 * p.x + 0.8 * p.y);
  float mid = textureLod(uBankMap, p2 * 5.3 + 0.37, max(lod + 2.41, 0.0)).r;
  float small = textureLod(uBankMap, p2.yx * 13.0 + vec2(0.63, 0.18), max(lod + 3.7, 0.0)).r;
  float h = 0.4 * big + 0.34 * mid + 0.26 * small;
  if (fine) h += 0.12 * (textureLod(uBankMap, p.yx * 31.0 + 0.11, max(lod + 4.95, 0.0)).r - 0.3) * (1.0 - smoothstep(4.0, 7.0, lod + 4.95));
  // From far over it the eye takes the deck by its banks: the small heads no longer break their edges into flecks.
  return vec2(max(big, 0.85 * mid * (1.0 - 0.75 * soft)) * (0.74 + 0.26 * mix(small, 0.6, soft)), h);
}

// How much of the banks stands at a place of the deck, 0 to 1, for a lens at a height. The open places of the photographs are open air
// and only their banks stand. As the lens sees more of the deck at once the open places widen.
float bankStands(vec2 p, float n, float camA, float opening) {
  float above = camA - BANK_TOP;
  // About the first open place the banks are few; farther out more of them stand, and thin with the height like the rest.
  float first = mix(0.5, 0.3, smoothstep(1.0, 2.2, length(p / (BANK_LAKE * uBankWater.w * (1.0 - BANK_TOP)))));
  float open = mix(first, 0.95, smoothstep(0.15, 0.7, above)) + opening;
  // The edge of a bank is a soft one, softer from far over it.
  float feather = smoothstep(0.12, 0.3, above);
  float cloud = smoothstep(open - 0.12 - 0.08 * feather, open + 0.18 + 0.2 * feather, n);
  return cloud;
}

// The shallow layer loses its thin bridges first over the socket. The gap stays in the bank's world plane,
// following the open air beside the climb, while the outer folds still pass beneath the lens.
float bankSocketAir(vec2 p, float camA) {
  if (camA <= 1.044) return 0.0;
  vec2 socket = (p - vec2(0.155, 0.055)) / vec2(0.25, 0.22);
  float core = 1.0 - smoothstep(0.43, 2.65, dot(socket, socket));
  return core * smoothstep(1.044, 1.106, camA);
}

// Retire the bank on both the view and shadow paths by thinning optical depth, not by shrinking one selected cloud.
float bankColumn(float opacity, float camA, float air) {
  if (camA <= 1.20 && air == 0.0) return opacity;
  float mass = (1.0 - smoothstep(1.20, ${G(BANK_GONE)}, camA)) * (1.0 - 0.35 * air);
  return 1.0 - pow(max(1.0 - opacity, 1e-4), mass);
}

// A tongue in the bank's own plane runs north of the socket while the slower flanks stay behind.
// The broad falloff keeps the map monotone along the wind; this moves the existing heads, rather than repainting new ones.
vec3 bankAdvection(vec2 p, float camA) {
  if (camA <= 1.155) return vec3(p, 0.0);
  float pace = smoothstep(1.155, 1.445, camA);
  float reach = 1.0 - smoothstep(0.19, 0.88, abs(p.x - 0.295));
  float run = 0.310 * pace * reach;
  float carry = 1.0 - smoothstep(0.160, 0.85, abs(p.y - 0.035 + 0.5 * run));
  return vec3(p + vec2(0.035 * pace, run) * carry * vec2(reach, 1.0), pace * reach * carry);
}

// Keep the transported heads in the northern part of the deck, but do not carry a new wall in from the south.
float bankOpening(vec3 passage) {
  float south = smoothstep(0.11, 0.32, passage.y);
  return mix(-0.105, 0.27, south) * passage.z;
}

vec3 bankTransport(vec2 q, float above, float heightAcross, vec2 sunSide, float soft, float opacity, float swell) {
  // The downward view is linear on the bank plane. Use its raster footprint, not the more conservative silhouette footprint.
  float lod = log2(max(2.0 * (above + 0.5 * BANK_RELIEF) * BANK_TILE / uBankRasterRows, 0.125));
  const vec3 span = vec3(0.005, 0.019, 0.052);
  vec2 here = bankHeads(q, lod, true, soft);
  vec2 nearHead = bankHeads(q + sunSide * span.x, lod + 0.25, true, soft);
  vec2 midHead = bankHeads(q + sunSide * span.y, lod + 0.7, true, soft);
  vec2 farHead = bankHeads(q + sunSide * span.z, lod + 1.4, true, soft);
  float thick = smoothstep(0.08, 0.72, opacity);
  float sunAcross = length(uBankSun.xz);
  float reliefRise = BANK_RELIEF * heightAcross;
  vec2 slope = (here.yy - vec2(nearHead.y, midHead.y)) * reliefRise / span.xy;
  vec2 facing = (uBankSun.y + sunAcross * slope) * inversesqrt(1.0 + slope * slope);
  // A cloud head scatters across both faces, rather than clipping away the side turned from the sun.
  float wrap = 0.5 + 0.5 * dot(facing, vec2(0.58, 0.42));
  // Along the sun ray, each neighbouring head can block the light passing through the scattering surface.
  vec3 sunHeight = here.y - (0.025 + 0.09 * thick) + span * (uBankSun.y / (reliefRise * sunAcross));
  vec3 shadow = smoothstep(vec3(-0.045), vec3(0.12), vec3(nearHead.y, midHead.y, farHead.y) - sunHeight);
  shadow *= smoothstep(vec3(0.19), vec3(0.76), vec3(nearHead.x, midHead.x, farHead.x));
  float beam = exp(-dot(shadow, vec3(0.58, 0.95, 0.74)));
  float surround = smoothstep(0.42, 0.73, mix(midHead.x, farHead.x, 0.30));
  vec3 ambient = mix(uBankShade * vec3(0.84, 0.92, 1.0), uBankInside * 1.12, 0.20 + 0.28 * here.y);
  ambient = mix(ambient, uBankSunlit, 0.055) * (0.86 + 0.22 * swell) * (1.0 - 0.18 * surround * thick);
  float crown = smoothstep(0.23, 0.64, here.y);
  float lit = mix(0.18, 1.0, wrap) * mix(0.12, 1.0, beam) * mix(0.63, 1.0, thick) * mix(0.76, 1.0, crown);
  return mix(ambient, uBankSunlit * 1.13, lit);
}

// The banks between the eye and whatever lies at 'far' along the ray: rgb is their light, a is how much of what lies behind comes through.
vec4 banksOver(vec3 ro, vec3 rd, float far) {
  float camA = ro.y / uBankFrame.w;
  vec2 from = (ro.xz - uBankFrame.xy) / uBankFrame.z;
  // The ray in the lid's measure, by the height it has come down to.
  vec2 lean = rd.xz / uBankFrame.z / (rd.y / uBankFrame.w);
  // How far a pixel reaches across, for each unit of height under the lens: reckoned from the lens and the rows of the picture, not
  // measured between neighbouring pixels, which under a branch is not the same twice. As the lens leaves the deck below it is read finer.
  float narrow = uBankFrame.w / uBankFrame.z;
  float rows = uBankRows * (1.0 + 2.0 * smoothstep(1.0, 1.3, camA));
  float reach = min((2.0 / rows) * (1.0 + dot(lean, lean) / (narrow * narrow)), 0.2);
  float floorA = camA + rd.y * far / uBankFrame.w;
  vec2 sunSide = normalize(uBankSun.xz);
  float above = camA - BANK_TOP;
  float come = smoothstep(${G(BANK_FROM)}, ${G(BANK_FULL)}, camA);
  vec3 sum = vec3(0.0);
  float tr = 1.0;
  if (camA > BANK_LOW && floorA < BANK_LOW) {
    float soft = smoothstep(0.12, 0.3, above);
    float lod = log2(max(reach * max(above, 0.0) * BANK_TILE, 1.0));
    // Where the ray meets the deck: on its top. The heads stand to the top and the folds
    // between them lie lower, so a leaning ray meets a fold a little farther on: the heads slide against the folds as the lens moves.
    vec2 at = from - lean * above;
    vec2 h = bankHeads(bankAdvection(at, camA).xy, lod, true, soft);
    at = from - lean * (above + BANK_RELIEF * (1.0 - h.y));
    vec3 passage = bankAdvection(at, camA);
    vec2 q = passage.xy;
    h = bankHeads(q, lod, true, soft);
    float kept = bankOpening(passage);
    float alpha = bankStands(at, h.x, camA, kept);
    if (alpha > 0.0) {
      // One low sun: a head is lit where the cloud a little way toward the sun stands no higher, and in its own shade on the other side.
      // How far toward the sun the eye compares: by how much of the deck it sees, so a head has a lit and a shaded side at any height.
      float span = clamp(above / 0.3, 0.25, 1.5);
      vec2 hs = bankHeads(q + sunSide * 0.02 * span, lod + 0.5, true, soft);
      vec2 hf = bankHeads(q + sunSide * 0.005 * span, lod, true, soft);
      vec2 hb = bankHeads(q + sunSide * 0.06 * span, lod + 1.5, true, soft);
      // Slow swells in the top of the deck, wider than the heads: no place of it is one flat tone.
      float swell = 0.6 * vnoise(q * 23.0 + 3.7) + 0.4 * vnoise(q * 61.0 + 8.1);
      // The photographs are of cloud in the light: where they are bright a head stands in the sun, where they are dark lies a fold.
      // Near the deck the heads of every size tell; from high over it, the banks as the photographs have them, with their own soft light.
      float far = smoothstep(0.15, 0.6, above);
      float tone = smoothstep(0.25, 1.0, h.x);
      float lit = mix(0.06 + 0.2 * h.y + 0.3 * tone, 0.1 + 0.45 * tone + 0.2 * (h.y - 0.3), far) + mix(1.7, 1.5, far) * (1.0 * (h.y - hs.y) + 1.0 * (h.y - hf.y) + 0.9 * (h.y - hb.y));
      // A head throws its shade on the lower cloud behind it.
      lit -= 0.45 * smoothstep(0.06, 0.3, hb.y - h.y);
      // A bank is lit on its side toward the sun and in its own shade on the other, and so is the edge of the deck.
      lit += 0.8 * clamp(h.x - hs.x, -0.3, 0.3) + 0.55 * clamp(h.x - hb.x, -0.3, 0.3);
      // The edge of an open place is a side of cloud: lit where it faces the sun, in shade where it faces away.
      lit += 0.5 * clamp(alpha - bankStands(at + sunSide * 0.02 * span, hs.x, camA, kept), -1.0, 1.0);
      // What is left at the last is thin and in shade.
      float late = smoothstep(0.35, 0.8, above);
      lit *= 1.0 - 0.55 * late;
      // The low cloud between the heads lies in their shade, and is not one tone either.
      lit = clamp(max(lit, -0.04) + 0.06 + 0.24 * swell, 0.0, 1.0);
      // The shade of a bank is not one blue: the light that comes through the cloud warms it where the bank is heaped.
      vec3 shade = mix(uBankShade, uBankInside * 1.25, 0.5 * smoothstep(0.35, 0.95, h.y));
      // The top of a deck lies under the whole sky and beside lit cloud: its folds are in soft shade, never dark.
      shade = mix(shade, uBankSunlit, 0.22);
      // The eye reads light by its ratio: the half tones of a bank lie low between its shade and its sunlit heads.
      float bright = smoothstep(0.0, 1.1, lit);
      vec3 colour = mix(shade, uBankSunlit * 1.05, bright * bright * (0.35 + 0.65 * bright));
      // Where the cloud is thin the light goes through it: a veil is pale, not a sheet of shade.
      colour = mix(colour, mix(uBankShade, uBankSunlit, 0.42 + 0.4 * lit), 0.3 * (1.0 - smoothstep(0.1, 0.9, alpha)) * (1.0 - late));
      if (camA > 1.065) {
        vec3 transport = bankTransport(q, above, narrow, sunSide, soft, alpha, swell);
        colour = mix(colour, transport, smoothstep(1.065, 1.11, camA));
      }
      // The banks come as the mist over them goes: thin at first, whole by the time the mist is gone.
      float air = bankSocketAir(at, camA);
      if (air > 0.0) alpha = bankStands(at, h.x, camA, 0.29 * air + kept);
      alpha *= come;
      alpha *= 1.0 - 0.6 * late;
      alpha = bankColumn(alpha, camA, air);
      sum = alpha * colour;
      tr = 1.0 - alpha;
    }
  }
  // The shade of the banks lies on the water and the shore under them, thrown away from the sun, and comes down soft: they stand high.
  float shadeIn = uBankShadow * come * smoothstep(1.0, 1.1, camA);
  vec2 g = from + lean * (floorA - camA);
  if (shadeIn > 0.0 && tr > 0.02 && floorA < 0.45) {
    vec2 at = g + sunSide * 0.42 * (BANK_TOP - floorA);
    vec3 passage = bankAdvection(at, camA);
    float lod = log2(max(reach * (camA - floorA) * BANK_TILE, 1.0));
    vec2 h = bankHeads(passage.xy, lod + 2.6, false, 1.0);
    float air = bankSocketAir(at, camA);
    float shadow = bankStands(at, h.x, camA, 0.29 * air + bankOpening(passage)) * (1.0 - 0.6 * smoothstep(0.35, 0.8, above));
    tr *= 1.0 - 0.62 * shadeIn * bankColumn(shadow, camA, air);
  }
  return vec4(sum, tr);
}`;
