// The sea of cloud under the ridge, as the half-size air pass (volume.ts) draws it: the deck's shape, the march of a view ray to it, and
// its light. volume.ts lays the three pieces into its shader where they stood; everything here reads only what that shader declares
// before them (noise, ridgeAt, the rig, the dome's cloud).
import * as THREE from 'three';
import { secondsInPlace, shotById } from '../../../film/cut';
import { keySeconds, STRIKES, UNIT } from '../shared/anchors';
import type { Context } from '../shared/context';
import { closeContact, CONTACT_GLSL } from '../strikes/contact';
import { bakeHeaps } from './heaps';

const TELE_ROLL_CLOCK = (keySeconds('spine-3') + 10 / 60).toFixed(8);
const TELE_ROLL_STEADY = (keySeconds('spine-3') + 28 / 60).toFixed(8);
const TELE_ROLL_FROM = secondsInPlace(UNIT, shotById('spine-04').first).toFixed(8);
const TELE_ROLL_FULL = (keySeconds('spine-3') - 1 / 60).toFixed(8);
const TELE_ROLL_FADE = ((STRIKES[4] as number) - 17 / 60).toFixed(8);
const TELE_ROLL_OUT = ((STRIKES[4] as number) - 5 / 60).toFixed(8);

const LEE_SHELF_FROM = (keySeconds('spine-2') - 80 / 60).toFixed(8);
const LEE_SHELF_DIM = ((STRIKES[2] as number) - 20 / 60).toFixed(8);
const LEE_SHELF_OUT = ((STRIKES[2] as number) - 1 / 60).toFixed(8);
const WIDE_UNTIL = secondsInPlace(UNIT, shotById('spine-02').first).toFixed(8);
const WIDE_BANK_GROW_FROM = (keySeconds('spine-0') - 91 / 60).toFixed(8);
const WIDE_BANK_GROW_ON = (keySeconds('spine-0') - 39 / 60).toFixed(8);

/** The pictures the sea is read from. The air folder lays them among the volume's uniforms and disposes of them with it. */
export function seaUniforms(ctx: Context): { uniforms: Record<string, THREE.IUniform>; dispose(): void } {
  const heaps = bakeHeaps(ctx.rng('air/heaps'));
  const contact = closeContact(ctx);
  return {
    uniforms: {
      tDeck: { value: ctx.assets.texture('mat/cloudsea.jpg') },
      tSeaNh: { value: ctx.assets.texture('mat/cloudsea-nh.png', { kind: 'data' }) },
      tHeaps: { value: heaps },
      uCloseContact: contact.at,
      uCloseContactAge: contact.age,
    },
    dispose: () => heaps.dispose(),
  };
}

/** The deck's shape: its uniforms, its constants and what stands how high where. Laid before main. */
export const SEA_GLSL = /* glsl */ `
uniform sampler2D tDeck;
uniform sampler2D tSeaNh;
uniform sampler2D tHeaps;
${CONTACT_GLSL}
// Nothing of the cloud under the crest stands higher than this.
const float BANK_TOP = 240.0;
// On the storm's side the deck climbs into the storm: by so much, kilometres out, and to so much over the height the dusk side stops at.
const float WALL_RISE = 1000.0;
const float WALL_TOP = 1100.0;
// The top of the cloud under the crest: far out the sea itself, billowed; against the lee of the ridge a bank some hundreds of metres under the crest,
// so that the flank goes down into cloud; and in the saddles the storm's cloud, which comes over the crest and falls down the lee into the bank.
const float CLOUD_UNDER = 130.0;
// Out from the ridge the deck falls away: it is banked against the rock and lies this much deeper a kilometre off, so that the lens on
// the crest looks down into it.
const float CLOUD_DEEP = 360.0;
// The rock goes into the deck's mist from this far under the crest, and is gone in it this much deeper, metres.
const float MIST_FROM = 85.0;
const float MIST_RISE = 150.0;
// seaLod is how small the deck is read at a place, by its distance: 0 at 2.9 km, one more for each doubling, under 0 nearer.
// The deck's own light: what the sky gives its heads, and what the dusk gives the faces that look at it.
const vec3 SEA_COLD = vec3(0.115, 0.125, 0.18);
const vec3 SEA_WARM = vec3(0.3, 0.165, 0.09);
// The heaps of the deck (air/heaps.ts): metres a repeat, and metres from the floor of a hollow to the crown of a head.
const float HEAP_SPAN = 2300.0;
const float HEAP_TALL = 180.0;
// How far the grain of the real deck turns a face of a heap, and how far it moves a place between hollow and crown.
const float GRAIN_TILT = 0.5;
const float GRAIN_HEAD = 0.9;
// Metres of the mist over the tops that hide two thirds of what lies behind.
const float MIST_LONG = 240.0;
// What the deck takes of a stroke's key (the land's uStrikeAt): its share, the metres past which it falls off with the square of
// the distance, and the radiance it closes on.
const float SEA_KEY = 0.05;
const float SEA_KEY_REACH = 1800.0;
const float SEA_KEY_CEIL = 0.3;
// The puffs on the heaps are cut from the storm's own noise (its red: round lumps at three sizes), which is a body and not a
// picture: it flows through the heaps down the gale faster than they travel, and upward, so a head's top turns over as it goes.
// Metres a repeat, their height as a share of a heap's, and metres a second along the gale and upward.
const float PUFF_SPAN = 600.0;
const float PUFF_TALL = 0.4;
const float PUFF_RUN = 78.0;
const float PUFF_CLIMB = 13.0;
float seaLod = 1.0;
// Laid a little turned from the ridge, so that no row of heads runs along it or straight away from the lens.
vec2 heapUv(vec2 at) {
  return vec2(0.891 * at.x + 0.454 * at.y, -0.454 * at.x + 0.891 * at.y) / HEAP_SPAN;
}
// How high the deck stands over its own mean at a place, in shares of HEAP_TALL. detail 0 is the heaps alone (what the march walks
// to), 1 adds the billows on them. swell reads the long swell anew; without it the last one
// read is kept, which over a few hundred metres is the same. It leaves seaN at what it returns and seaHead at how far the place
// stands over the body of the heaps round it: under 0 in a hollow, over 0 on a head.
float seaHead = 0.0;
float seaN = 0.0;
float seaSwell = 0.5;
// Left by seaTop: metres of height for each share seaLift returns (a head is pressed down beside the ridge and stands taller far from it).
float seaTall = HEAP_TALL;
// Left by the march: how thick the thin cloud lies over land that stands in a hollow of the deck, 0 where the ray met the deck itself.
float seaCover = 0.0;
// Left by seaTop: the deck's own level at the place, under its heaps.
float seaLevel = 0.0;
// Left by main: how far the deck has gone into the sky at the place the ray met it, the share of a metre one pixel sees at one metre
// (times a constant), and how long the lens is against the usual one.
float seaGone = 0.0;
float seaPix = 0.00035;
float seaLens = 1.0;
// Left by the march: how much of the mist that lies over the tops the ray went through on its way (metres of it), and the same weighted
// by the distance, so that the place of it can be found.
float seaMist = 0.0;
float seaMistAt = 0.0;
#if PLATE == 0
float wideBankMask(vec3 p) {
  return smoothstep(230.0, 390.0, p.x) * (1.0 - smoothstep(770.0, 1120.0, p.x))
    * smoothstep(365.0, 477.0, p.z) * (1.0 - smoothstep(760.0, 1010.0, p.z));
}
vec4 wideBankBody(vec3 p, out vec3 q, out vec4 roll) {
  float turnover = uTime - 1.25;
  q = vec3((p.x - 9.0 * uTime) / 860.0, p.y / 390.0 - 0.098 * uTime - 0.056 * turnover, (p.z - 32.0 * uTime) / 730.0) + vec3(0.27, 0.47, 0.73);
  vec4 body = noise(q);
  vec3 turn = (q - vec3(0.27, 0.47, 0.73)) * vec3(1.36, 1.57, 1.38) + vec3(0.31 + 0.18 * body.g, -0.107 * uTime - 0.097 * turnover, 0.19 + 0.22 * body.a);
  roll = noise(turn);
  return body;
}
#endif
float seaLift(vec3 p, int detail, bool swell) {
  // Its long swell is that of the picture of a cloud deck seen from above (mat/cloudsea, 10 km a repeat), read soft: where it stands
  // high the heaps are tall, where it lies low they are small, so no two kilometres of the deck are alike.
  if (swell) seaSwell = textureLod(tSeaNh, (p.xz - uWind.xz * (uTime * 38.0)) / 10000.0, max(seaLod, 2.5)).b;
  vec3 q2 = p - vec3(0.42, 0.0, 0.91) * (uTime * 31.0);
  // The heaps: round heads with hollows between, read smaller with the distance so that the deck goes flat toward the horizon.
  vec4 heap = textureLod(tHeaps, heapUv(q2.xz), max(seaLod + 1.25, 0.0));
  float n = 0.3 * (seaSwell - 0.5) + (0.45 + 1.1 * seaSwell) * (heap.r - 0.42);
  seaHead = heap.r - heap.b;
#if PLATE == 0
  // The shoulder beyond the near curls lies beside the next length of ridge, not at a fixed angle from the lens. Its slow mass
  // goes with the sea, but separate, rising condensate sets the lip and the hollows instead of dragging a complete silhouette.
  if (uTime < ${WIDE_UNTIL} && p.x > 230.0 && p.x < 1120.0 && p.z > 365.0 && p.z < 1010.0) {
    float mid = wideBankMask(p);
    vec3 q;
    vec4 roll;
    vec4 body = wideBankBody(p, q, roll);
    float crest = 0.54 * body.r + 0.46 * roll.r;
    float torn = 0.73 * (crest - 0.467) + 0.15 * (roll.b - 0.43);
    float mass = 0.3 * (seaSwell - 0.5) + 0.33 * (heap.b - 0.42);
    n = mix(n, mass + torn, 0.91 * mid);
    seaHead = mix(seaHead, crest - 0.473 + 0.16 * (roll.b - 0.43), 0.82 * mid);
  }
#endif
  // The billows on a head run faster than the heap and a little across it, and stand on its crown more than in its creases: the deck rolls.
  if (detail > 0) {
    vec3 q3 = p - vec3(0.2, 0.0, 0.98) * (uTime * 47.0);
    float small = textureLod(tHeaps, heapUv(q3.zx) * 3.7 + 0.37, max(seaLod + 2.25, 0.0)).g - 0.45;
    n += 0.14 * small * (0.35 + 1.3 * heap.r);
    seaHead += 0.1 * small;
    // (Read at one size: they are there only as far as the lens holds them, and fade out with the distance.)
    float seen = 1.0 - smoothstep(-0.8, 1.2, seaLod);
    if (seen > 0.0) {
      float puff = (noise(vec3(p.x - 0.2 * PUFF_RUN * uTime, p.y - PUFF_CLIMB * uTime, p.z - 0.98 * PUFF_RUN * uTime) / PUFF_SPAN).r - 0.5) * seen;
      n += PUFF_TALL * puff * (0.3 + 1.2 * heap.r);
      seaHead += 0.34 * puff;
    }
  }
  seaN = n;
  return n;
}
float seaTop(vec3 p, bool swell) {
  float n = seaLift(p, 0, swell);
  vec3 ridge = ridgeAt(p.x);
  float lee = p.z - ridge.x;
  // The sea lies close under the crest on both hands, level to the horizon, and stands a little higher against the rock:
  // the ridge is a knife out of cloud, and its flanks go down into it.
  float bank = smoothstep(900.0, 120.0, abs(lee));
  // Kilometres out from the ridge its heads stand taller, in ranges, some of them over the height of the lens: the far edge of the
  // deck is rows of heads against the sky and not a ruled line.
  float out_ = smoothstep(1800.0, 6500.0, abs(lee));
  // The ranges stand where the long swell is high and leave gaps where it is low, so they are seen at different distances.
  float range = out_ * (0.3 + 1.0 * smoothstep(0.4, 0.75, seaSwell)) * (lee > 0.0 ? 1.5 : 1.0);
  // (In the storm the heads are low and broad: the deck climbs there, the lens looks at its face, and a steep head on a steep face is
  // stepped over by the march.)
  float calm = lee < 0.0 ? 1.0 - 0.9 * smoothstep(200.0, 1300.0, -lee) : 1.0;
  seaTall = HEAP_TALL * calm * (1.0 + (n > 0.0 ? range : 0.0));
  float lift = HEAP_TALL * calm * (n + 0.1 * out_ + range * max(n, 0.0)) + 40.0 * bank;
  // On the storm's side it dips a little under the crest and then climbs into the storm, a dark wall and no level: left level there it
  // lay to the horizon as a ruled plane. The dusk side is as it was.
  float wall = lee < 0.0 ? smoothstep(350.0, 5200.0, -lee) : 0.0;
  // Beside the ridge no billow stands over the crest: a head that rolled up there stood as a dark hill before the spires for a quarter
  // of a second. A head that would is pressed down, the more the higher it reaches, and keeps its shape; farther out the deck may
  // heap as it likes.
  float room = CLOUD_UNDER - 28.0 + 0.2 * max(abs(lee) - 200.0, 0.0) + 0.5 * WALL_RISE * wall;
  if (lift > 0.4 * room) {
    float press = exp(-(lift - 0.4 * room) / (0.6 * room));
    seaTall *= press;
    lift = room - 0.6 * room * press;
  }
  // Kilometres out it stands up again: the lens looks down into a trough of the deck and across it to banks at its own height. Left
  // low to the horizon, the last of it was a level dark band under the sky with a ruled edge, like water.
  // (By the place alone and not by the long swell: the march reads the swell at every other stride and keeps it between, and a
  // height that hung on it stood in terraces, one to a stride.)
  float back = smoothstep(3500.0, 8500.0, abs(lee));
  float top = ridge.y - CLOUD_UNDER - CLOUD_DEEP * smoothstep(150.0, 2000.0, abs(lee)) * (1.0 - 0.8 * back) * (1.0 - wall) + WALL_RISE * wall + lift;
  // The tallest of the far heads stop short of the height nothing of this cloud stands over, rounded and not cut.
  float ceil_ = BANK_TOP + WALL_TOP * wall;
  float high = top - (ceil_ - 170.0);
  if (high > 0.0) top = ceil_ - 170.0 + 160.0 * (1.0 - exp(-high / 160.0));
  // (The pour is read only where it could stand over the deck: at its fullest it is 110 m under the crest's own height in a saddle.)
  float gone = 1.0 - ridge.z * smoothstep(-700.0, -160.0, lee) * smoothstep(1500.0, 150.0, lee);
  if (ridge.z > 0.01 && lee > -700.0 && lee < 1500.0 && ridge.y + 110.0 * ridge.z - 0.5 * max(lee, 0.0) - 700.0 * gone * gone > top) {
    vec3 c = p - uWind.xyz * (uTime * uWind.w);
    float m = 0.45 * noise(vec3(c.xz / 520.0, 0.37)).r + 0.2 * noise(vec3(c.xz / 140.0, 0.81)).b + 0.35 * textureLod(tSeaNh, c.xz / 1300.0 + 0.11, max(seaLod, 0.0)).b;
    float pour = ridge.y + (140.0 * m - 30.0) * ridge.z - 0.5 * max(lee, 0.0) - 700.0 * gone * gone;
    top = max(top, pour);
  }
  seaLevel = top - seaTall * n;
  return top;
}
// How much of what lies behind the mist it hides, and its place along the ray. The grain of the real deck tears it.
float seaVeil(vec3 ro, vec3 rd, out float at) {
  at = seaMistAt / max(seaMist, 1e-3);
  vec3 pm = ro + rd * at;
  vec2 gm = (pm.xz - vec2(0.2, 0.98) * (uTime * 39.0)) / 1700.0;
  float torn = textureLod(tSeaNh, vec2(0.629 * gm.x - 0.777 * gm.y, 0.777 * gm.x + 0.629 * gm.y) + 0.61, max(log2(max(at, 30.0) * seaPix) + 2.6, 1.0)).b;
  return 1.0 - exp(-seaMist * (0.45 + 1.5 * smoothstep(0.15, 0.95, torn)) / MIST_LONG);
}
// Over the walked deck stands its fog, a body of cloud asked at four distances from the lens (not quite twice as far each time): banks
// of it, cut from the storm's noise in the world, rise off the deck to just under the crest, go down the gale and turn over upward,
// and stand before whatever the ray meets behind them, so the lower spires go into them. rgb: light, a: what they hide.
const float FOG_SPAN = 950.0;
const float FOG_TALL = 110.0;
vec4 seaFog(vec3 ro, vec3 rd, float until, float before) {
  vec3 c = vec3(0.0);
  float kept = 1.0;
  vec2 round_ = rd.xz * inversesqrt(max(dot(rd.xz, rd.xz), 1e-6));
  float toDusk = max(dot(round_, vec2(cos(DUSK_AZ), sin(DUSK_AZ))), 0.0);
  vec3 pale = SEA_COLD * vec3(1.5, 1.52, 1.5) + SEA_WARM * (0.2 + 0.4 * toDusk * toDusk);
  for (int i = 0; i < 4; i++) {
    float ts = 600.0 * exp(0.6 * float(i));
    if (ts > until) break;
    vec3 p = ro + rd * ts;
    vec3 ridge = ridgeAt(p.x);
    float lee = p.z - ridge.x;
    // (Over the heads of the walked deck, which stand to some sixty metres over its level: under them it is not seen.)
    float level = ridge.y - CLOUD_UNDER + 70.0 - CLOUD_DEEP * smoothstep(150.0, 2000.0, abs(lee));
    float h = (p.y - level) / FOG_TALL;
    if (h > 1.3 || h < -1.5 || lee < 20.0) continue;
    vec4 body = noise(vec3((p.x - 0.2 * 44.0 * uTime) / FOG_SPAN, (p.y - 9.0 * uTime) / (0.6 * FOG_SPAN), (p.z - 0.98 * 44.0 * uTime) / FOG_SPAN));
    float inside = body.r + 0.3 * (body.b - 0.5) - 0.42 - 0.5 * max(h, 0.0);
    // (It comes in over the first two distances: begun whole at the first, that one's edge lay on the deck as a ruled line.)
    float thick = before * smoothstep(0.0, 0.3, inside) * smoothstep(-1.5, -0.6, h) * smoothstep(20.0, 200.0, lee) * smoothstep(450.0, 1100.0, ts);
    if (thick <= 0.0) continue;
    // A bank is pale on its top and blue in its foot, and takes a stroke as the deck's heads do.
    float up = smoothstep(-0.8, 1.0, h);
    vec3 tone = pale * mix(vec3(0.42, 0.5, 0.7), vec3(1.0), up) * (1.0 + 0.6 * (body.b - 0.5));
    tone += STRIKE_COLOUR * min(uStrikeTop.w * 0.03, 0.06) * up;
    c += kept * thick * tone;
    kept *= 1.0 - thick;
  }
  return vec4(c, 1.0 - kept);
}
// Kilometres out the deck is not walked to as a surface: it is a body of cloud, asked at eight distances from the lens (a sixth
// farther each time, the same for every ray) how thick it stands there. Its towers are cut from the storm's noise in the world, so
// they pass one before another as the lens moves, drift down the gale and turn over upward; the long swell of the real deck says
// where a range of them stands and where a gap lies. Each is lit on its crown and dark in its body. rgb: light, a: what they hide.
const float CROWN_SPAN = 6800.0;
const float CROWN_TALL = 200.0;
vec4 seaCrowns(vec3 ro, vec3 rd, float until) {
  vec3 c = vec3(0.0);
  float kept = 1.0;
  // (From a little under the height the deck's own far heads stop at, upward: that height is a level, and stood as a ruled line.
  // Under it the deck is the walked surface's and they have no body: laid over its hollows they were a slab.)
  float base = BANK_TOP - 60.0;
  vec2 round_ = rd.xz * inversesqrt(max(dot(rd.xz, rd.xz), 1e-6));
  float toDusk = max(dot(round_, vec2(cos(DUSK_AZ), sin(DUSK_AZ))), 0.0);
  vec3 pale = SEA_COLD * vec3(1.05, 1.1, 1.26) + SEA_WARM * (0.12 + 0.3 * toDusk * toDusk);
  // Toward the dusk there are none: the band lies clear over the deck's own far banks. (Low mounds there stood on the band as
  // flat slabs at 7418, and from the low lens of 7579 as pale boxes with ruled sides.)
  float low = 1.0 - smoothstep(0.3, 0.65, toDusk);
  if (low <= 0.0) return vec4(0.0);
  vec3 dark = SEA_COLD * vec3(0.4, 0.46, 0.66);
  for (int i = 0; i < 8; i++) {
    float ts = 5000.0 * exp(0.16 * float(i));
    if (ts > until) break;
    vec3 p = ro + rd * ts;
    float h = (p.y - base) / CROWN_TALL;
    if (h > 1.6 || h < -0.6) continue;
    vec2 at = p.xz - vec2(0.42, 0.91) * (uTime * 31.0);
    float range = textureLod(tSeaNh, at / 11000.0 + 0.27, 3.0).b;
    vec4 body = noise(vec3(at.x / CROWN_SPAN, p.y / (0.5 * CROWN_SPAN) - uTime * 0.004, at.y / CROWN_SPAN));
    // A tower stands only where the noise is at its fullest: between two of them the deck is low and the band of the dusk is seen over
    // it. Its fine billows (the noise's blue) bite its outline and model its face.
    float billow = body.b - 0.5;
    float inside = smoothstep(0.38, 0.75, range) * 1.5 * smoothstep(0.4, 0.8, body.r) * low + 0.2 * billow - max(h, 0.0);
    float thick = smoothstep(0.0, 0.3, inside) * smoothstep(-0.6, -0.1, h) * smoothstep(4400.0, 6200.0, ts);
    if (thick <= 0.0) continue;
    // Its crown takes the sky and the dusk and its foot is in the shade of the row before it (by its height, not by its edge: lit
    // round its edge, each tower was a pale ring). The rows behind go into the air's slate, as the deck under them does.
    float up = smoothstep(-0.3, 1.0, h);
    vec3 tone = pale * (0.55 + 0.4 * up - 0.15 * smoothstep(0.1, 0.7, inside)) * (1.0 + 0.7 * billow);
    tone = mix(tone, dark * (0.8 + 0.5 * up) * (1.0 + 0.5 * billow), 1.0 - exp(-ts * ts / 5.0e7));
    tone += STRIKE_COLOUR * min(uStrikeTop.w * 0.02, 0.04) * up;
    c += kept * thick * tone;
    kept *= 1.0 - thick;
    if (kept < 0.02) break;
  }
  return vec4(c, 1.0 - kept);
}

#if PLATE == 0
// The mid-distance foot of each spire is in a different bank. The ray stops at the real rock or the first dense deck,
// including inside a sampling segment, so the same torn volume is seen on both sides of a silhouette.
vec4 recessMist(vec3 ro, vec3 rd, float end_) {
  float begin = 1440.0;
  float kept = 1.0;
  vec3 sum = vec3(0.0);
  vec3 drift = vec3(10.0, 8.0, 34.0) * uTime;
  for (int i = 0; i < 15; ++i) {
    float ds = min(102.0 + 0.052 * begin, end_ - begin);
    if (ds < 1.0 || kept < 0.045) break;
    float t = begin + 0.5 * ds;
    vec3 p = ro + rd * t;
    begin += ds;
    float deep = smoothstep(2200.0, 5600.0, t);
    float lee = p.z - ridgeAt(p.x).x;
    if (lee <= 65.0) continue;
    float floor_ = -173.0 + 42.0 * deep;
    float tall = 180.0 + 40.0 * deep;
    float h = (p.y - floor_) / tall;
    if (h <= -0.18 || h >= 1.31) continue;
    vec3 at = p - drift;
    vec3 scale = vec3(890.0, 235.0, 1180.0) + vec3(900.0, 95.0, 690.0) * deep;
    vec3 q = vec3(0.93 * at.x + 0.36 * at.z, at.y, -0.36 * at.x + 0.93 * at.z) / scale + vec3(0.31, 0.54, 0.23);
    vec4 body = noise(q);
    vec4 frill = noise(q * vec3(1.65, 2.2, 1.52) + 0.19 * (body.gba - 0.5) + vec3(0.32, 0.41 - 0.087 * uTime, 0.25));
    float bulge = h - 0.48 - 0.51 * (body.a - 0.5) - 0.33 * (frill.g - 0.5);
    float shape = 0.71 * body.r + 0.29 * frill.r + 0.22 * (frill.b - 0.5) - 0.342 - 0.76 * bulge * bulge;
    float density = smoothstep(-0.046, 0.179, shape) * smoothstep(65.0, 280.0, lee)
      * smoothstep(-0.18, 0.21, h) * (1.0 - smoothstep(0.96, 1.31, h));
    if (density < 1e-4) continue;
    float sunset = noise(q + vec3(0.06, 0.10, 0.054)).r;
    float key = smoothstep(-0.095, 0.17, body.r - sunset + 0.21 * (frill.r - 0.48)) * smoothstep(0.10, 0.98, h);
    vec3 tint = mix(vec3(0.041, 0.056, 0.086), vec3(0.119, 0.131, 0.167), key * (1.0 - 0.42 * deep));
    tint += STRIKE_COLOUR * min(uStrikeTop.w * (0.005 + 0.014 * key), 0.020);
    float alpha = 1.0 - exp(-0.0040 * ds * density);
    sum += kept * alpha * tint;
    kept *= 1.0 - alpha;
  }
  return vec4(sum, 1.0 - kept);
}

// A ragged shoulder hangs above the dense deck. It can hide a hollow incompletely, and stops at the terrain or the dense deck.
vec4 wideBankAir(vec3 ro, vec3 rd, float end_) {
  float kept = 1.0;
  vec3 sum = vec3(0.0);
  vec3 toLight = vec3(cos(DUSK_AZ), 0.45, sin(DUSK_AZ));
  float t0 = 610.0;
  for (int i = 0; i < 10; i++) {
    float span = min(118.0, end_ - t0);
    if (span < 1.0 || kept < 0.12) break;
    vec3 p = ro + rd * (t0 + 0.5 * span);
    t0 += span;
    if (p.x < 230.0 || p.x > 1120.0 || p.z < 365.0 || p.z > 1010.0) continue;
    float h = (p.y + 188.0 + 0.023 * p.x) / 144.0;
    if (h < -0.06 || h > 1.41) continue;
    float mid = wideBankMask(p);
    vec3 q;
    vec4 roll;
    vec4 body = wideBankBody(p, q, roll);
    float fold = h - (0.54 + 0.33 * (roll.g - 0.5) + 0.24 * (body.g - 0.5));
    float core = 0.62 * body.r + 0.38 * roll.r + 0.18 * (roll.b - 0.5) - 0.43 - 0.72 * fold * fold;
    float density = mid * smoothstep(0.012, 0.228, core) * smoothstep(-0.06, 0.33, h) * (1.0 - smoothstep(0.86, 1.41, h));
    if (density < 1e-4) continue;
    float alpha = 1.0 - exp(-0.0042 * span * density);
    float toward = noise(q + toLight * vec3(0.073, 0.18, 0.082)).r;
    float shade = exp(-3.7 * max(toward - 0.30, 0.0));
    float edge = smoothstep(-0.12, 0.19, body.r - toward + 0.42 * (roll.r - 0.45));
    float lit = shade * (0.17 + 0.92 * edge) * (0.44 + 0.56 * smoothstep(0.10, 1.0, h));
    vec3 tone = mix(vec3(0.037, 0.050, 0.081), vec3(0.187, 0.181, 0.205), lit);
    tone += STRIKE_COLOUR * min(uStrikeTop.w * (0.018 + 0.012 * edge), 0.044);
    sum += kept * alpha * tone;
    kept *= 1.0 - alpha;
  }
  return vec4(sum, 1.0 - kept);
}

// As the camera clears the shoulder, rays enter the rolling bank rather than ending at a heightfield.
// The opaque deck is left underneath it; the body in front has receding layers and a self-shadowed interior.
vec4 wideBankVolume(vec3 ro, vec3 rd, float end_) {
  float kept = 1.0;
  vec3 sum = vec3(0.0);
  const vec3 scale = vec3(584.0, 239.0, 491.0);
  const vec3 turnScale = vec3(1.91, 1.53, 1.93);
  const vec3 dusk = vec3(0.67, 0.50, 0.56);
  float t0 = 745.0;
  for (int i = 0; i < 20; ++i) {
    float ds = min(32.0 + 0.023 * t0, end_ - t0);
    if (ds < 1.0 || kept < 0.018) break;
    float t = t0 + 0.5 * ds;
    vec3 p = ro + rd * t;
    t0 += ds;
    if (p.x <= 230.0 || p.x >= 1120.0 || p.z <= 365.0 || p.z >= 1010.0) continue;
    float shoulder = wideBankMask(p);
    float floor_ = -253.0 + 0.068 * (p.x - 470.0) + 0.125 * (p.z - 540.0);
    float h = (p.y - floor_) / 202.0;
    if (h < -0.12 || h > 1.42) continue;
    vec3 at = p - vec3(9.0, 16.0, 32.0) * uTime;
    vec3 q = at / scale + vec3(0.36, 0.54, 0.69);
    vec4 body = noise(q);
    vec3 turn = q * turnScale + 0.26 * (body.gba - 0.5) + vec3(0.32, 0.58 - 0.118 * uTime, 0.33 - 0.036 * uTime);
    vec4 billow = noise(turn);
    vec3 lip = 1.68 * turn + vec3(0.29, 0.41, 0.25);
    float fray = noise(lip).b;
    float raised = h - 0.65 - 0.92 * (body.a - 0.5) - 0.62 * (billow.g - 0.5);
    float shape = 0.74 * body.r + 0.26 * billow.r + 0.30 * (billow.b - 0.5) + 0.19 * (fray - 0.49) - 0.359 - 0.82 * raised * raised;
    float rim = smoothstep(-0.12, 0.20, h) * (1.0 - smoothstep(1.07, 1.42, h));
    float density = shoulder * rim * smoothstep(-0.047, 0.151, shape) * smoothstep(745.0, 855.0, t);
    if (density < 1e-4) continue;
    float atLight = 32.0 + 25.0 * smoothstep(0.3, 1.0, h);
    vec3 towardLight = dusk * atLight / scale;
    vec4 toward = noise(q + towardLight);
    vec4 curl = noise(turn + towardLight * turnScale);
    float crown = smoothstep(0.28, 1.07, h);
    float fraySun = noise(lip + towardLight * turnScale * 1.68).b;
    float upSun = (dusk.y - 0.068 * dusk.x - 0.125 * dusk.z) / 202.0;
    float turnSun = raised + upSun * atLight + 0.92 * (body.a - toward.a) + 0.62 * (billow.g - curl.g);
    float ahead = shape + 0.74 * (toward.r - body.r) + 0.26 * (curl.r - billow.r) + 0.30 * (curl.b - billow.b)
      + 0.19 * (fraySun - fray) + 0.82 * (raised * raised - turnSun * turnSun);
    // The sun path crosses the next roll as well as the curl at the ray sample. Only exposed lips take the warm edge.
    const float beyond = 128.0;
    vec4 over = noise(q + dusk * beyond / scale);
    float overH = raised + upSun * beyond + 0.92 * (body.a - over.a);
    float overcast = 0.78 * over.r + 0.22 * curl.r - 0.379 - 0.82 * overH * overH;
    float sunPath = max(ahead, 0.0) + 0.67 * max(overcast, 0.0);
    float edge = exp(-6.6 * sunPath) * smoothstep(-0.012, 0.116, shape - ahead);
    float hollow = smoothstep(0.028, 0.25, sunPath);
    float key = (0.39 + 1.44 * crown) * edge + (0.052 + 0.11 * crown) * (1.0 - 0.9 * hollow);
    vec3 tone = mix(vec3(0.013, 0.024, 0.044), vec3(0.143, 0.158, 0.197), clamp(key, 0.0, 1.0))
      + vec3(0.045, 0.020, 0.003) * edge * crown;
    tone += STRIKE_COLOUR * min(uStrikeTop.w * (0.008 + 0.024 * edge * crown), 0.026);
    float alpha = 1.0 - exp(-0.027 * ds * density);
    sum += kept * alpha * tone;
    kept *= 1.0 - alpha;
  }
  return 0.95 * vec4(sum, 1.0 - kept);
}

// Lee billows are bounded in world metres and turn over at several heights. Their skirts haze away before the old deck.
vec4 leeShelf(vec3 ro, vec3 rd, float end_, float lower) {
  vec3 light = vec3(0.0);
  float kept = 1.0;
  vec2 sun = vec2(cos(DUSK_AZ), sin(DUSK_AZ));
  vec2 side = vec2(sun.y, -sun.x);
  float t0 = mix(2650.0, 1830.0, lower);
  float age = uTime - ${LEE_SHELF_FROM};
  for (int i = 0; i < 40; i++) {
    if (i >= 23 && lower == 0.0) break;
    float ds = min(mix(210.0 + 0.065 * t0, 81.0 + 0.039 * t0, lower), end_ - t0);
    if (ds <= 0.0 || kept < 0.03) break;
    float t = t0 + 0.5 * ds;
    t0 += ds;
    vec3 p = ro + rd * t;
    float reach = dot(p.xz, sun);
    float near_ = 1.0 - smoothstep(4900.0, 6500.0, reach);
    float mid_ = smoothstep(4700.0, 6600.0, reach) * (1.0 - smoothstep(9100.0, 11800.0, reach));
    float field = smoothstep(mix(2300.0, 1620.0, lower), mix(3850.0, 2830.0, lower), reach) * near_ + mid_ + smoothstep(8900.0, 11500.0, reach) * (1.0 - smoothstep(15300.0, 19100.0, reach));
    float down = lower * smoothstep(mix(2240.0, 1550.0, lower), mix(4050.0, 2810.0, lower), reach) * (1.0 - smoothstep(9000.0, 14000.0, reach));
    float skirt = lower * (1.0 - smoothstep(4900.0, 12400.0, reach));
    float floor_ = -19.0 + 57.0 * near_ + 32.0 * mid_;
    float tall = 163.0 - 34.0 * near_ - 10.0 * mid_;
    // The lower skirts bend down across the open sea while the upper rolls keep their height at the horizon.
    float h = (p.y - floor_ + 83.0 * skirt + down * (16.0 + 63.0 * mid_)) / (tall + 51.0 * down);
    if (h < -0.23 || h > 1.31 || field < 1e-4) continue;
    vec3 scale = vec3(1520.0 - 906.0 * near_ - 490.0 * mid_, 156.0 - 53.0 * near_, 1990.0 - 950.0 * near_ - 329.0 * mid_) * mix(vec3(1.0), vec3(0.56, 1.3, 0.48), down);
    vec3 q = vec3(dot(p.xz, side) - age * (14.0 - 41.0 * near_ + 24.0 * mid_), p.y - age * (4.5 + 8.0 * mid_), reach - age * (28.0 + 14.0 * near_ + 27.0 * mid_)) / scale;
    q += vec3(0.67 - 0.21 * near_, 0.21 + 0.46 * mid_, 0.41 + 0.29 * near_);
    vec4 body = noise(q);
    vec3 churn = q * 2.1 + 0.13 * (body.gba - 0.5) + vec3(0.43, 0.28 - 0.027 * age, 0.17 - 0.018 * age);
    vec4 plume = noise(churn);
    float bent = h - (0.48 + 0.22 * down) * (body.b - 0.47) - (0.2 + 0.22 * down) * (plume.b - 0.49);
    float bulge = (bent - (0.39 + 0.23 * down * (body.a - 0.37))) * (1.1 + 0.36 * down);
    // A shallow look down into the lee should see through gaps between distinct rolls, not an uninterrupted sheet of fog.
    float core = body.r + (0.38 + 0.48 * down) * (plume.r - 0.48) - (0.33 + 0.105 * down) - bulge * bulge;
    float density = field * smoothstep(-0.035 - 0.055 * down, 0.29, core) * smoothstep(-0.23, 0.12, h);
    float cavity = smoothstep(0.35, 0.67, 0.70 * body.g + 0.30 * plume.b);
    density *= 1.0 - 0.62 * down * cavity;
    if (density < 1e-5) continue;
    float alpha = 1.0 - exp(-0.0085 * ds * density);
    vec4 toward = noise(q + vec3(-0.02, 0.13 + 0.068 * down, 0.18 - 0.064 * down));
    float litCurl = plume.r - noise(churn + vec3(-0.03, 0.14, 0.24)).r;
    float facing = smoothstep(-0.18, 0.25, 0.77 * (body.r - toward.r) + 0.49 * litCurl + 0.07);
    float top_ = smoothstep(0.12, 0.99, bent);
    float blocked = smoothstep(0.38, 0.76, toward.r + 0.3 * (toward.g - 0.5));
    // For the lower rolls, compare the signed density across the lit face instead of brightening the whole crown.
    float raised = bulge + 0.25 + 0.53 * (body.b - toward.b);
    float sunCore = core + toward.r - body.r + bulge * bulge - raised * raised;
    float litEdge = smoothstep(-0.008, 0.20, core - sunCore) * exp(-5.2 * max(sunCore, 0.0)) * (1.0 - 0.52 * blocked);
    float key = clamp((0.13 + 0.46 * top_) * (0.15 + 1.12 * facing) * (1.0 - 0.47 * down * blocked)
      + 0.13 * smoothstep(0.43, 0.8, plume.r) + down * litEdge * (0.15 + 0.37 * top_), 0.0, 1.0);
    vec3 shade = mix(vec3(0.034, 0.041, 0.062) - down * vec3(0.011, 0.010, 0.011), vec3(0.128, 0.146, 0.181) + down * vec3(0.056, 0.048, 0.032), key);
    shade = mix(shade, vec3(0.058, 0.074, 0.107), (0.47 - 0.14 * down) * smoothstep(5800.0, 18200.0, t));
    light += kept * alpha * shade;
    kept *= 1.0 - alpha;
  }
  return vec4(light, 1.0 - kept);
}

// At a grazing angle the angular deck image is longer than the space the ray can actually see. Its old bright streak is replaced
// by the low scattering from two rows of differently advected banks. Sample in world metres, independently of the last surface hit.
float leeUnderlight(vec3 ro, vec3 rd) {
  float age = uTime - ${LEE_SHELF_FROM};
  vec3 drift = vec3(11.0, 4.0, 37.0) * age;
  float first = mix(6150.0, 3230.0, smoothstep(0.026, 0.095, -rd.y));
  vec3 a = (ro + rd * first - drift) / vec3(620.0, 206.0, 820.0);
  vec3 b = (ro + rd * 10900.0 - 1.34 * drift) / vec3(1500.0, 285.0, 1910.0);
  vec4 A = noise(a + vec3(0.37, 0.19, 0.21));
  vec4 B = noise(b + vec3(0.74, 0.39, 0.53));
  float front = smoothstep(0.27, 0.72, A.r + 0.2 * (A.b - 0.45));
  float rear = smoothstep(0.16, 0.76, B.r + 0.15 * (B.g - 0.5));
  return 0.62 + 0.51 * front + (1.0 - 0.62 * front) * 0.42 * rear;
}
#endif

#if PLATE == 1
// The field is signed around a rounded body, not a fog gradient. Small rising cells carve the head as the body passes them.
float teleCondensation(vec3 q, float h, vec4 body, float age, out float lint) {
  vec3 curl = vec3(body.g, body.b, body.a) - 0.5;
  lint = noise(q * vec3(1.6, 1.39, 1.73) + 0.12 * curl + vec3(0.17, -0.039 * age, 0.43 - 0.024 * age)).r;
  float lift = 0.32 * (body.r - 0.44) + 0.17 * (body.b - 0.49);
  float roundBody = (h - 0.38 - lift) * 1.07;
  return 0.82 * body.r + 0.18 * body.a - 0.43 - roundBody * roundBody + 0.56 * (lint - 0.48);
}
// The long lens crosses lower banks at several distances. Light faces the dusk; farther banks scatter through the same slate air.
vec4 teleSeaBanks(vec3 ro, vec3 rd, float end_) {
  vec3 sum = vec3(0.0);
  float kept = 1.0;
  float begin = 2140.0;
  vec2 galeAxis = vec2(0.2, 0.98);
  vec2 crossAxis = vec2(0.98, -0.2);
  vec2 toLight = vec2(cos(DUSK_AZ), sin(DUSK_AZ));
  vec3 towards = normalize(vec3(dot(toLight, crossAxis) * 0.87 - 0.25, 0.41, dot(toLight, galeAxis) * 0.87 - 0.25));
  float age = uTime - ${TELE_ROLL_CLOCK};
  for (int i = 0; i < 36; i++) {
    float span = min(63.0 + 0.046 * begin, end_ - begin);
    if (span <= 0.0 || kept < 0.015) break;
    float t = begin + 0.5 * span;
    begin += span;
    vec3 p = ro + rd * t;
    float nearBank = 1.0 - smoothstep(4400.0, 5100.0, p.x);
    float midBank = smoothstep(4400.0, 5100.0, p.x) * (1.0 - smoothstep(7700.0, 9100.0, p.x));
    float inner = smoothstep(2140.0, 2680.0, p.x) * (1.0 - smoothstep(3890.0, 5200.0, p.x));
    float outer = smoothstep(4650.0, 5600.0, p.x) * (1.0 - smoothstep(7250.0, 9000.0, p.x));
    float beyond = smoothstep(8450.0, 9900.0, p.x);
    float field = inner + outer + beyond;
    float floor_ = -147.0 + 116.0 * nearBank + 83.0 * midBank;
    float tall = 186.0 + 43.0 * nearBank + 24.0 * midBank;
    float h = (p.y - floor_) / tall;
    if (h > 1.48 || h < -0.42 || field < 0.001) continue;

    // The crown shears over its foot; the fine billows rise through the broad advected body instead of sliding on it.
    float shear = 18.0 + 22.0 * nearBank + 34.0 * midBank + 14.0 * smoothstep(0.0, 1.0, h);
    float crossDrift = 5.0 - 39.0 * nearBank + 22.0 * midBank;
    vec3 scale = vec3(1530.0 - 670.0 * nearBank - 350.0 * midBank, 235.0 - 128.0 * nearBank + 25.0 * midBank, 1140.0 - 820.0 * nearBank - 405.0 * midBank);
    vec3 q = vec3(dot(p.xz, crossAxis) - age * crossDrift, p.y - (5.0 + 6.0 * midBank) * age, dot(p.xz, galeAxis) - age * shear) / scale;
    q += vec3(0.11 + 0.41 * midBank, 0.37, 0.35 + 0.32 * nearBank);
    vec4 body = noise(q);
    float lint;
    float core = teleCondensation(q, h, body, age, lint);
    if (core < -0.13) continue;
    // Project only microstructure through the volume. Its body still comes from the advecting, three-dimensional density.
    vec2 grainAt = vec2(0.21 * q.x - 0.34 * q.z + 0.55 * q.y, 0.29 * q.x + 0.34 * q.z + 0.57 * q.y);
    vec3 grain = textureLod(tSeaNh, grainAt + vec2(0.37, 0.55), 1.7 + 1.8 * smoothstep(3100.0, 15100.0, t)).rgb;
    core += (0.24 + 0.07 * nearBank) * (grain.b - 0.43);
    float density = field * smoothstep(-0.058, 0.225, core) * smoothstep(-0.35, 0.14, h);
    if (density < 1e-5) continue;

    float cover = 1.0 - exp(-0.0066 * span * density);
    float lightRun = 38.0 + 0.014 * t;
    vec3 qLight = q + towards * (lightRun / scale);
    float lightLint;
    float blocked = teleCondensation(qLight, h + lightRun * towards.y / tall, noise(qLight), age, lightLint);
    float facing = smoothstep(0.24, 0.81, 0.36 + (core - blocked) * 4.1 + dot(grain.rg - 0.5, vec2(1.0, 1.3)));
    float crown = smoothstep(0.21, 0.99, h);
    float open = exp(-8.0 * max(blocked, 0.0));
    float key = (0.020 + 1.02 * crown * crown * crown) * facing * facing * open;
    // Scattering fills torn crown edges. It does not turn the whole upper half of the cloud into one light floor.
    float filling = 0.004 + crown * crown * (0.015 + 0.105 * smoothstep(0.45, 0.77, lint));
    vec3 shade = mix(vec3(0.00046, 0.00105, 0.00395), vec3(0.046, 0.061, 0.102), key + filling);
    shade = mix(shade, vec3(0.0012, 0.0021, 0.0058), 0.38 * smoothstep(4350.0, 15100.0, t));
    if (uStrikeAt.w > 0.0) {
      vec3 atBolt = uStrikeAt.xyz - p;
      float flash = uStrikeAt.w * SEA_KEY / (1.0 + dot(atBolt, atBolt) / (SEA_KEY_REACH * SEA_KEY_REACH));
      shade += STRIKE_COLOUR * min(flash * (0.35 + 0.65 * crown), 0.08);
    }
    sum += kept * cover * shade;
    kept *= 1.0 - cover;
  }
  return vec4(sum, 1.0 - kept);
}
#endif
`;

/** In main, first: the march of the view ray to the deck. It leaves seaAt, the distance to it, or under zero. */
export const SEA_MARCH_GLSL = /* glsl */ `
  bool walkSea = true;
#if PLATE == 1
  if (uShow.x > 0.0 && uCloseContact.w > 0.015 && uCloseContactAge > 0.0) {
    vec4 fume = contactFume(ro, rd, far);
    light += through * fume.rgb;
    through *= 1.0 - fume.a;
  }
  // The keyed strike looks across the far deck's foot. Start dissolving that foot when the long lens arrives, then hand off to the rolling banks.
  float teleSea = 0.0;
  float teleEntrance = 0.0;
  if (uShow.y > 0.0 && through > 0.01 && uTime > ${TELE_ROLL_FROM} && uTime < ${TELE_ROLL_OUT} && rd.y < 0.0 && far > 2140.0) {
    vec2 uvTele;
    plateAt(atan(rd.z, rd.x), asin(clamp(rd.y, -1.0, 1.0)), uvTele);
    // The plate's vertical atlas edge is not an edge of the vapour.
    teleSea = uPlate.w * (1.0 - smoothstep(0.44, 0.5, abs(uvTele.x - 0.5))) * (1.0 - smoothstep(0.237, 0.272, uvTele.y));
    float normalRoll = smoothstep(${TELE_ROLL_CLOCK}, ${TELE_ROLL_STEADY}, uTime);
    teleEntrance = teleSea * smoothstep(${TELE_ROLL_FROM}, ${TELE_ROLL_FULL}, uTime) * (1.0 - normalRoll);
    teleSea *= normalRoll * (1.0 - smoothstep(${TELE_ROLL_FADE}, ${TELE_ROLL_OUT}, uTime));
    // The near rock keeps its own haze. Only the outer, sparse part of the banks can cross farther silhouettes.
    if (far <= 50000.0) teleSea *= 0.38 * smoothstep(5500.0, 8300.0, far);
    // The new banks and their distant air are opaque as a whole, so an open ray below the slit need not trace both decks.
    walkSea = far <= 50000.0 || teleSea < 1.0;
  }
#endif
  // The cloud under the crest: a surface with a soft top, found by walking to it.
  float seaAt = -1.0;
  // Whether the ray came to a head of the deck, or only to the level it lies at far out.
  float seaCeil = BANK_TOP + (rd.z < 0.0 ? WALL_TOP : 0.0);
  float tSea = ro.y > seaCeil ? (rd.y < -1e-4 ? (seaCeil - ro.y) / rd.y : 1e9) : 0.0;
  if (walkSea && tSea < far && uShow.y > 0.0) {
    float t = tSea;
    float fall = max(-rd.y, 0.0) + 0.6;
    // A long lens sees a far head as large as a short one sees a near head: it reads the deck as finely, and its haze stands as much farther off.
    seaLens = max(0.466 / uInvProjection[1][1], 1.0);
    // It reads no finer than its pixel is deep on the deck: a ray that grazes it takes in a long strip of it, many heads to a pixel
    // row, and read fine there each row of the picture is a different slice of them, drawn as dashes. So the lens's gain is given
    // back as the ray lies flatter, and a short lens reads as it did.
    seaPix = 0.00035 / seaLens * clamp(0.12 / max(-rd.y, 1e-3), 1.0, seaLens);
    vec3 p = ro + rd * t;
    bool found = false;
    float before = t;
    // How far over the deck the ray stood at the last place it asked, and how far under it stands inside a head: the face lies
    // between the two, found by halves and then by the straight line between the last two, so that no stride shows as a terrace.
    float over = 1.0;
    bool out_ = false;
    for (int i = 0; i < 20; i++) {
      seaLod = log2(max(t, 30.0) * seaPix);
      float d = p.y - seaTop(p, (i & 1) == 0);
      if (d < 2.0 + 0.003 * t) {
        // A head is steep: a stride may end inside one.
        if (d < -(2.0 + 0.003 * t) && i > 0) {
          float lo = before;
          float hi = t;
          float under = d;
          for (int j = 0; j < 3; j++) {
            t = 0.5 * (lo + hi);
            p = ro + rd * t;
            float dm = p.y - seaTop(p, false);
            if (dm < 0.0) {
              hi = t;
              under = dm;
            } else {
              lo = t;
              over = dm;
            }
          }
          t = lo + (hi - lo) * over / (over - under);
        }
        found = true;
        break;
      }
      before = t;
      over = d;
      float stride = max(0.9 * d, 4.0 + 0.022 * t) / fall;
      // Over every top lies mist, thinning upward: a ray that passes low over a head goes a long way through it and a ray that falls
      // steeply into one hardly any. The march's own strides add it up, so a head has no cut edge against what stands behind it.
      float soft = 18.0 + 0.02 * t;
      // (Only near: far out a stride is longer than a head is wide, and the sum of a few of them changed from one pixel row to the next, as dashes.)
      float w = max(1.0 - d / soft, 0.0) * min(stride, 2.0 * soft) * exp(-t * t / 8.0e5);
      seaMist += w;
      seaMistAt += w * t;
      t += stride;
      p = ro + rd * t;
      if (t > far || (rd.y > 0.0 && p.y > seaCeil)) {
        out_ = true;
        break;
      }
    }
    // Far out the deck is looked at so low that only its heads are seen, one row behind another. There the ray asks at fixed
    // distances from the lens, an eighth farther each time and the same for every ray, whether it is inside a head: the rows it finds
    // are whole and smooth along their tops, and a head between two of them is passed over, which so far off is not seen.
    if (!found && !out_) {
      float k = ceil(log(max(t, 400.0) / 400.0) / 0.12);
      for (int i = 0; i < 32; i++) {
        float ts = 400.0 * exp(0.12 * (k + float(i)));
        if (ts > far || ts > 16000.0) break;
        p = ro + rd * ts;
        if (rd.y > 0.0 && p.y > seaCeil) break;
        // The rows stand an eighth of their distance apart, and a head narrower than that was met by some rays and stepped over by their
        // neighbours: it stood as a slab with stepped sides. So the heaps are read here no finer than a row can find them.
        seaLod = log2(ts * seaPix) + 2.6;
        float d = p.y - seaTop(p, (i & 1) == 0);
        if (d < 0.0) {
          float lo = before;
          float hi = ts;
          float under = d;
          for (int j = 0; j < 3; j++) {
            t = 0.5 * (lo + hi);
            p = ro + rd * t;
            float dm = p.y - seaTop(p, false);
            if (dm < 0.0) {
              hi = t;
              under = dm;
            } else {
              lo = t;
              over = dm;
            }
          }
          t = lo + (hi - lo) * over / (over - under);
          found = true;
          break;
        }
        before = ts;
        over = d;
        t = ts;
      }
    }
    p = ro + rd * t;
    // A ray that has not come down to it by then meets it far out, where it is level.
    // Where the ray comes to land that lies under the deck's own level, in a hollow between two heads, the hollow is not empty:
    // thin cloud lies in it, the thicker the deeper the land stands under the level. Without it the land shows as pale floes.
    if (!found && far < 50000.0) {
      vec3 h = ro + rd * far;
      seaLod = log2(max(far, 30.0) * seaPix);
      float top = seaTop(h, true);
      // And over the level the deck's mist climbs the flank: the rock goes down into it and is not cut by it.
      // (By its depth under the crest, whatever the deck does there: the flank is built to go into cloud and not to be seen low.)
      float sunk = max(top - seaTall * seaN - h.y, ridgeAt(h.x).y - MIST_FROM - h.y);
      if (sunk > 0.0) {
        seaCover = 1.0 - exp(-sunk * sunk / (0.55 * MIST_RISE * MIST_RISE));
        t = far - 0.5;
        found = true;
      }
    }
    if (!found && rd.y < -1e-4) {
      t = max(t, (ridgeAt(p.x).y - CLOUD_UNDER - CLOUD_DEEP - ro.y) / rd.y);
      found = true;
    }
    if (found && t < far) seaAt = t;
  }
`;

/** In main, after the storm's air is measured: the deck's light, laid over what stands behind it. */
export const SEA_SHADE_GLSL = /* glsl */ `
#if PLATE == 1
  if (teleSea > 0.0) {
    vec4 banks = teleSeaBanks(ro, rd, min(15100.0, far - 120.0));
    // The last open rays have the same atmospheric return whether the old horizon march hit or missed its far limit.
    if (far > 50000.0) {
      vec3 beyond = (ro + rd * 17700.0 - vec3(5.0, 13.0, 26.0) * (uTime - ${TELE_ROLL_CLOCK})) / vec3(2560.0, 610.0, 1830.0);
      vec4 last = noise(beyond + vec3(0.28, 0.65, 0.34));
      float hazeKey = smoothstep(0.27, 0.72, 0.8 * last.r + 0.2 * last.a);
      vec3 air = mix(vec3(0.00053, 0.00112, 0.0036), vec3(0.0016, 0.0028, 0.0068), hazeKey);
      air += STRIKE_COLOUR * min(0.004 * uStrikeTop.w, 0.022);
      banks.rgb += (1.0 - banks.a) * air;
      banks.a = 1.0;
      seaGone = max(seaGone, teleSea);
      stormAir *= 1.0 - teleSea;
    }
    light += through * teleSea * banks.rgb;
    through *= 1.0 - teleSea * banks.a;
  }
#endif
#if PLATE == 0
  if (uShow.y > 0.0 && uTime < ${WIDE_UNTIL} && rd.y < -0.045 && rd.y > -0.34 && rd.x > 0.68 && rd.z > 0.045 && through > 0.01) {
    float deeper = smoothstep(${WIDE_BANK_GROW_FROM}, ${WIDE_BANK_GROW_ON}, uTime);
    float oldEnd = min(min(far, 1750.0), seaAt > 0.0 ? seaAt : 1750.0);
    vec4 shoulder = wideBankAir(ro, rd, mix(oldEnd, min(oldEnd, 785.0), deeper));
    if (deeper > 0.0) {
      vec4 bank = wideBankVolume(ro, rd, min(far, 1750.0));
      shoulder += (1.0 - shoulder.a) * deeper * bank;
    }
    float spare = smoothstep(0.045, 0.062, -rd.y) * (1.0 - smoothstep(0.31, 0.34, -rd.y));
    light += through * spare * shoulder.rgb;
    through *= 1.0 - spare * shoulder.a;
  }
#endif
  // The far towers of the deck stand before whatever the ray meets behind them: the deck's own far level, the land, the sky.
  if (uShow.y > 0.0 && rd.y < 0.05 && through > 0.01 && uInvProjection[1][1] > 0.29) {
    // (Before the land it is thick, before the deck's own heads thin: laid whole on them it took their modelling.)
    vec4 fog = seaFog(ro, rd, seaAt > 0.0 ? min(seaAt, far) : far, seaAt > 0.0 || far > 50000.0 ? 0.22 : 0.65);
    light += through * fog.rgb;
    through *= 1.0 - fog.a;
  }
#if PLATE == 0
  float wideHorizon = 0.0;
  if (uShow.y > 0.0 && uTime > ${WIDE_BANK_GROW_FROM} && uTime < ${WIDE_UNTIL} && rd.y < -0.003 && rd.y > -0.072 && rd.z > 0.035 && through > 0.01) {
    float stage = smoothstep(${WIDE_BANK_GROW_FROM}, ${WIDE_BANK_GROW_ON}, uTime);
    float dip = -rd.y;
    float lee = smoothstep(0.035, 0.17, rd.z) * (1.0 - stormSide(rd));
    float weight = 0.73 * stage * lee * smoothstep(0.008, 0.019, dip) * (1.0 - smoothstep(0.048, 0.072, dip));
    if (weight > 0.001) {
      vec4 mist = recessMist(ro, rd, seaAt > 0.0 ? min(seaAt, far) : far);
      light += through * weight * mist.rgb;
      through *= 1.0 - weight * mist.a;
    }
    // At the very last heads an uncovered ray and a hit on the far deck cross the same dusk-side vapour.
    // Keep that return below the slit; the two underlying horizon paths must not draw their seam through it.
    if (far > 50000.0 && (seaAt <= 0.0 || seaAt > 6400.0) && dip > 0.004 && dip < 0.035) {
      wideHorizon = 0.95 * stage * lee * smoothstep(0.004, 0.010, dip) * (1.0 - smoothstep(0.019, 0.035, dip));
      if (seaAt > 0.0) wideHorizon *= smoothstep(6400.0, 9800.0, seaAt);
      vec3 draft = vec3(8.0, 7.0, 35.0) * uTime;
      vec4 back = noise((ro + rd * 14300.0 - draft) / vec3(1850.0, 390.0, 1520.0) + vec3(0.22, 0.47, 0.74));
      vec4 last = noise((ro + rd * 22100.0 - 1.26 * draft) / vec3(2900.0, 550.0, 2250.0) + vec3(0.58, 0.21, 0.43));
      float relief = smoothstep(0.24, 0.76, 0.61 * back.r + 0.39 * last.r + 0.22 * (back.b - 0.5));
      vec3 haze = mix(vec3(0.047, 0.063, 0.099), vec3(0.093, 0.108, 0.144), relief);
      light += through * wideHorizon * haze;
      through *= 1.0 - wideHorizon;
    }
  }
#endif
  // (Not behind the long lens of the strike: its few degrees hold one tower, which stood in the picture's dark sky as a pale ball.)
  if (uShow.y > 0.0 && rd.y > -0.075 && rd.y < 0.06 && through > 0.01 && stormSide(rd) < 0.98 && uInvProjection[1][1] > 0.29) {
    vec4 crowns = seaCrowns(ro, rd, seaAt > 0.0 ? min(seaAt, far) : far);
    float hid = crowns.a * (1.0 - stormSide(rd));
    light += through * crowns.rgb * (1.0 - stormSide(rd));
    through *= 1.0 - hid;
  }
#if PLATE == 0
  float leeRepair = 0.0;
  if (uShow.y > 0.0 && uTime > ${LEE_SHELF_FROM} && uTime < ${LEE_SHELF_OUT} && far > 1830.0 && rd.y < -0.003 && rd.y > -0.122 && through > 0.01) {
    // Fade below the orange lane and into the nearer deck; the keyed stroke keeps its original return.
    float stage = smoothstep(${LEE_SHELF_FROM}, ${LEE_SHELF_FROM} + 0.23, uTime) * (1.0 - smoothstep(${LEE_SHELF_DIM}, ${LEE_SHELF_OUT}, uTime));
    float nearLip = smoothstep(0.012, 0.028, -rd.y);
    float weight = 0.95 * stage * (1.0 - smoothstep(-0.0105, -0.003, rd.y)) * smoothstep(-0.122, -0.068, rd.y) * (1.0 - stormSide(rd));
    leeRepair = 0.89 * weight * smoothstep(0.0093, 0.021, -rd.y);
    if (weight > 0.001) {
      float end_ = min(far, seaAt > 0.0 ? min(19500.0, seaAt) : 19500.0);
      vec4 banks = leeShelf(ro, rd, end_, nearLip);
      // A miss and a strike on a very distant head see the same low cloud behind the nearer shapes.
      if (far > 50000.0) {
        float match = seaAt > 0.0 ? smoothstep(9500.0, 19500.0, seaAt) : 1.0;
        float tail = (1.0 - banks.a) * match * (1.0 - 0.87 * nearLip);
        vec3 at = (ro + rd * 21900.0 - vec3(17.0, 8.0, 35.0) * (uTime - ${LEE_SHELF_FROM})) / vec3(3500.0, 485.0, 2810.0);
        float air = smoothstep(0.29, 0.8, noise(at + vec3(0.2, 0.53, 0.71)).r);
        vec3 last = mix(vec3(0.055, 0.068, 0.091), vec3(0.085, 0.101, 0.126), air);
        banks.rgb += tail * last;
        banks.a += tail;
      }
      light += through * weight * banks.rgb;
      through *= 1.0 - weight * banks.a;
    }
  }
#endif
#if RIDGE_GUSTS == 1
  // At the low lens, distant open rays trace either the end of the walked deck or the old horizon bank.
  // Give both the same last optical layer, made from world-space rows beneath the slit, not a horizontal surface.
  float leeFoot = 0.0;
  if (uShow.y > 0.0 && far > 50000.0 && (seaAt <= 0.0 || seaAt > 7500.0) && rd.y > -0.039 && rd.y < -0.006 && through > 0.01) {
    float horizon = -rd.y;
    vec2 bearing = normalize(rd.xz);
    float towardDusk = smoothstep(0.56, 0.9, dot(bearing, vec2(cos(DUSK_AZ), sin(DUSK_AZ))));
    leeFoot = towardDusk * smoothstep(0.006, 0.0105, horizon) * (1.0 - smoothstep(0.023, 0.039, horizon));
    if (seaAt > 0.0) leeFoot *= smoothstep(7500.0, 11500.0, seaAt);
    if (leeFoot > 0.0) {
      vec3 a = (ro + rd * 12300.0 - vec3(4.0, 3.0, 37.0) * uTime) / vec3(1150.0, 245.0, 1460.0);
      vec3 b = (ro + rd * 20600.0 - vec3(8.0, 4.0, 31.0) * uTime) / vec3(1830.0, 350.0, 2230.0);
      vec4 n1 = noise(a + vec3(0.34, 0.27, 0.13));
      vec4 n2 = noise(b + vec3(0.58, 0.17, 0.75));
      float shape = 0.62 * n1.r + 0.38 * n2.r + 0.14 * (n1.b - 0.5);
      float top = 0.009 + 0.011 * smoothstep(0.25, 0.75, shape);
      float cloud = smoothstep(top - 0.008, top + 0.007, horizon);
      vec3 scattered = mix(vec3(0.065, 0.079, 0.109), vec3(0.12, 0.137, 0.168), smoothstep(0.24, 0.77, shape));
      float haze = leeFoot * mix(0.56, 0.89, cloud);
      light += through * haze * scattered;
      through *= 1.0 - haze;
    }
  }
#endif
  if (seaAt > 0.0 && through > 0.01) {
    float t = seaAt;
    vec3 p = ro + rd * t;
    seaLod = log2(max(t, 30.0) * seaPix);
    float az = atan(rd.z, rd.x);
    float dip = asin(clamp(-rd.y, 0.0, 1.0));
    // The march walked to the heaps; the billows on them are found from there, two short strides along the ray. The deck's level
    // and its swell are kept from that place: only the heaps and their billows are read again.
    seaLod = log2(max(t, 30.0) * seaPix);
    float level = seaLevel;
    float tall = seaTall;
    if (seaLod < 0.5 && seaCover <= 0.0) {
      float slant = max(-rd.y, 0.0) + 0.45;
      for (int i = 0; i < 2; i++) {
        t += clamp((p.y - level - tall * seaLift(p, 1, false)) / slant, -60.0, 60.0);
        p = ro + rd * t;
      }
      seaLod = log2(max(t, 30.0) * seaPix);
    }
    float n0 = seaLift(p, 1, false);
    // 0 on the floor of a hollow, 1 on the crown of a head.
    // Where the deck has climbed into the storm it is the storm's own cloud: dark, soft, without the dusk.
    // (Some way off only: close under the lens the deck on that side is the deck as on the other. Dark from the ridge's foot, it lay
    // at the foot of the first spire's cliff as a dark wedge.)
    // (Not where the lens looks into the dusk itself: the deck beyond the ridge, seen there between two far spires, is lit by the dusk
    // before it and takes the air's pale haze as they do. Dark as the wall's foot, it stood between them as a notch of blue water.)
    float intoDusk = dot(rd.xz, vec2(cos(DUSK_AZ), sin(DUSK_AZ))) * inversesqrt(max(dot(rd.xz, rd.xz), 1e-6));
    float wallAt = smoothstep(150.0, 1400.0, ridgeAt(p.x).x - p.z) * smoothstep(500.0, 2000.0, t);
    float inWall = wallAt * (1.0 - smoothstep(0.6, 0.9, intoDusk));
    float inStorm = max(stormSide(rd), inWall);
    float head = mix(smoothstep(-0.2, 0.55, seaHead), 0.45, 0.5 * inWall);
    // The way a face of it looks, from the heights a little way off on two hands: wider with the distance, as the lens sees less of it.
    float e = 5.0 + 0.012 * t;
    vec3 facing = normalize(vec3(tall * (n0 - seaLift(p + vec3(e, 0.0, 0.0), 1, false)), e, tall * (n0 - seaLift(p + vec3(0.0, 0.0, e), 1, false))));
    // What a baked heap cannot have: the grain of real cloud. The picture of a deck seen from above (mat/cloudsea-nh: its slope in red and
    // green, its height in blue) lies on the heaps at two sizes and goes with them, the smaller a little faster, so that the tops change
    // as they travel. Its slope turns the faces, so the small billows take the dusk on one side; its height tells crown from crease.
    vec2 g1 = (p.xz - vec2(0.42, 0.91) * (uTime * 31.0)) / 3400.0;
    vec2 g2 = (p.xz - vec2(0.2, 0.98) * (uTime * 39.0)) / 980.0;
    vec3 grainA = textureLod(tSeaNh, vec2(0.891 * g1.x + 0.454 * g1.y, -0.454 * g1.x + 0.891 * g1.y), max(seaLod + 1.6, 2.2)).rgb;
    vec3 grainB = textureLod(tSeaNh, vec2(0.629 * g2.x - 0.777 * g2.y, 0.777 * g2.x + 0.629 * g2.y) + 0.37, max(seaLod + 3.4, 2.6)).rgb;
    // The smaller grain is gone where the lens cannot hold it: far out the deck keeps only its banks.
    float fineSeen = 1.0 - smoothstep(-1.0, 1.5, seaLod);
    vec2 tilt = (grainA.rg - 0.5) * 1.5 + (grainB.rg - 0.5) * (1.1 * fineSeen);
    // (And the larger goes soft far out, where the march finds a head only to an eighth of its distance: sharp there, it showed each row as a cut slab.)
    float coarseSeen = (1.0 - 0.8 * smoothstep(0.0, 2.5, seaLod)) * (1.0 - 0.8 * inWall);
    tilt *= coarseSeen;
    float grain = (0.62 * (grainA.b - 0.5) + 0.38 * fineSeen * (grainB.b - 0.5)) * coarseSeen;
    facing = normalize(facing + vec3(0.891 * tilt.x - 0.454 * tilt.y, 0.0, 0.454 * tilt.x + 0.891 * tilt.y) * GRAIN_TILT);
    float headBroad = clamp(head + 0.3 * GRAIN_HEAD * grain, 0.0, 1.0);
    head = clamp(head + GRAIN_HEAD * grain, 0.0, 1.0);
    // The last light comes low over the deck from the dusk: a face that looks at it is lit, a face turned away is in its own shade, and a
    // head that stands between a place and the dusk shades it. Cloud is lit through, so the light goes a little round each head.
    vec3 toDusk = vec3(cos(DUSK_AZ), 0.0, sin(DUSK_AZ));
    vec3 toLight = normalize(toDusk + vec3(0.0, 0.24, 0.0));
    float r1 = 110.0 + 0.02 * t;
    float rise = tall * (seaLift(p + toDusk * r1, 0, false) - n0) / r1;
    float open = 1.0 - smoothstep(0.04, 0.42, rise);
    float dusk = clamp(0.22 + 0.78 * dot(facing, toLight), 0.0, 1.0) * open;
    // The sky from above reaches a crown whole and the floor of a hollow hardly at all: the hollows are deep blue-violet.
    float above = (0.3 + 0.7 * facing.y) * (0.03 + 0.97 * head * head);
    vec3 cold = SEA_COLD * (0.03 + 2.05 * above + 1.75 * dusk * (0.12 + 0.88 * head)) * mix(vec3(0.5, 0.68, 1.3), vec3(0.97, 0.98, 1.03), head);
    // The crown of a head that the dusk reaches is warm.
    // (By the crown of the heap and by what stands between it and the dusk, and not by the way each billow faces: lit by its facing,
    // the warm lay on the deck as thin bright crescents, one to a billow, which read as specks.)
    vec3 warm = SEA_WARM * (0.15 + 0.85 * open) * (0.06 + 0.94 * headBroad * headBroad) * 1.8 * (1.0 - 0.7 * inStorm);
    vec3 sea = cold + warm;
#if PLATE == 0
    if (uTime < ${WIDE_UNTIL} && p.x > 230.0 && p.x < 1120.0 && p.z > 365.0 && p.z < 1010.0) {
      // The lower fold lies in the body of the next roll. Its shadow survives even where the lofted crest passes above it.
      float shadow = (0.19 + 0.23 * (1.0 - headBroad)) * (1.0 - 0.36 * dusk);
      sea *= 1.0 - wideBankMask(p) * shadow;
    }
#endif
    // What lies deep under the crest lies in the shade of the ridge and of the banks round it: the hollows down there are dark blue
    // and only the heads stand pale in the last light. It is this, more than its height, that tells the lens how far down the deck is.
    float deep = smoothstep(70.0, 420.0, ridgeAt(p.x).y - p.y);
    vec3 shade = mix(vec3(1.0), vec3(0.3, 0.42, 0.85), max(deep, 0.5) * (1.0 - 0.8 * head));
    sea *= shade;
    // The mist the ray came through over the heads before this one: pale and warm toward the dusk, cold toward the storm.
    vec3 mistTone = mix(SEA_COLD * vec3(1.55, 1.55, 1.4) + 0.55 * SEA_WARM, SEA_COLD * vec3(1.55, 1.65, 1.95), inStorm);
    // On the rock over the deck it is mist alone, torn by the grain; only deep under the level is it the deck's own cloud.
    if (seaCover > 0.0) {
      sea = mix(mistTone * (0.8 + 0.5 * head) * mix(vec3(1.0), shade, 0.7), sea, seaCover * seaCover);
      seaCover = clamp(seaCover * (1.0 + 1.0 * grain * (1.0 - seaCover)), 0.0, 1.0);
    }
    if (seaMist > 0.0) {
      float mistAt;
      sea = mix(sea, mistTone, 0.48 * seaVeil(ro, rd, mistAt));
    }
    // The air over the deck is thick with its own vapour: row behind row the heads go paler and bluer and their hollows fill.
    // (The vapour takes the contrast of a far bank and leaves its form: the banks of the real deck are read large there, lit on top.)
    float farBank = 0.62 + 0.76 * grainA.b;
    // Kilometres out the lens looks along the deck, and heads laid on a level lie down there to dashes: ripples on water. There the
    // deck is the real deck's own picture, which was taken as low, laid round the lens by bearing and by dip: its banks stand row
    // behind row as they stood for that camera, large and soft, and drift down the gale. (Four pictures round the circle, each the mirror
    // of the next, so no seam stands anywhere before a short lens.)
    float lowSeen = smoothstep(3000.0, 8500.0, t) * (1.0 - inStorm);
    if (lowSeen > 0.0) {
      float turnP = az * 1.27324 + uTime * 0.0011;
      // (A long lens sees a few degrees of it: the picture is laid finer for it, or one bank filled the frame.)
      float finer = pow(seaLens, 0.6);
      // (Behind the long lens its rows are read larger and softer: thin and sharp there they were ripples on water.)
      float longP = clamp(seaLens - 1.6, 0.0, 1.0);
      float downP = 0.13 + mix(3.0, 2.2, longP) * finer * tan(dip);
      vec2 uvLow = vec2(abs(fract(0.5 * turnP * finer) * 2.0 - 1.0), 1.0 - abs(fract(0.5 * downP) * 2.0 - 1.0));
      float bankP = dot(textureLod(tDeck, uvLow, 1.5 + 0.8 * longP).rgb, vec3(0.3, 0.5, 0.2)) / 0.135;
      farBank = mix(farBank, mix(0.2 + 0.85 * bankP * bankP, 0.3 + 0.62 * bankP * bankP, longP), lowSeen);
#if PLATE == 0
      if (leeRepair > 0.0) farBank = mix(farBank, leeUnderlight(ro, rd), leeRepair * lowSeen);
#endif
    }
    // (What the air's own vapour does not pale is the deck in the dusk under a dark sky: slate, its banks told by a little light on
    // their tops. Paled whole, behind a long lens and far from any stroke it lay under the dark sky as a lit plane, like open water.)
    // (Only behind the long lens of the strike, where the sky is the picture's: slate under the paler dusk of the plain it stood
    // between the far spires as a notch of blue water.)
    vec2 uvP = vec2(0.0);
    float plate = uPlate.w > 0.0 ? plateAt(az, -dip, uvP) : 0.0;
    float paled = 0.8 * (1.0 - exp(-t / (6000.0 * seaLens * seaLens)));
    float hazed = max(paled, 0.85 * lowSeen);
    vec3 farTone = mix(SEA_COLD * vec3(0.3, 0.34, 0.43) * (0.55 + 0.45 * farBank), (SEA_COLD * vec3(0.95, 1.0, 1.1) + 0.2 * SEA_WARM * (1.0 - inStorm)) * farBank, mix(1.0, clamp(paled / max(hazed, 1e-4), 0.0, 1.0), plate));
    sea = mix(sea, farTone, hazed);
    // Toward the storm the deck lies under the wall, darker; it takes the flash and each strike.
    float lit = clamp(cloudLit(ro, normalize(vec3(rd.x, 0.03, rd.z))) + 0.12 * min(dot(uFlash, vec3(0.33)), 1.0) * inStorm, 0.0, 1.5);
    sea = sea * (1.0 - 0.5 * inStorm) * mix(vec3(1.0), vec3(0.8, 0.88, 1.06), inStorm) * (1.0 + 0.7 * lit) + vec3(0.05, 0.035, 0.1) * lit * 0.5 + min(strikeLight(p) * 0.02, vec3(0.01));
    // In the flash of a stroke the heads of the deck that stand up toward the channel are lit and its hollows are not.
    // (By the light the storm's cloud keeps of a stroke, which builds and dies over some frames, and to kilometres off: the whole deck
    // answers a strike, its tops most. Lit only close under the channel and only on the stroke's own frame, the sea kept its exposure
    // through a flash.)
    vec3 flare = vec3(0.0);
    if (uStrikeTop.w > 0.0) {
      vec2 toStroke = uStrikeTop.xz - p.xz;
      float span2 = dot(toStroke, toStroke);
      // The stroke's key, from the channel by direction as the land takes it (uStrikeAt): cloud is lit through, so it goes more
      // than half round a head, and the hollows behind the heads stay in the dusk. It closes on a ceiling: the deck goes pale in a
      // stroke and never white.
      vec3 toKey = uStrikeAt.xyz - p;
      float key2 = dot(toKey, toKey);
      float faceS = clamp((dot(facing, toKey) * inversesqrt(max(key2, 1.0)) + 0.6) / 1.6, 0.0, 1.0);
      float keyS = uStrikeAt.w * SEA_KEY * faceS * faceS * (0.08 + 0.92 * head * head) / (1.0 + key2 / (SEA_KEY_REACH * SEA_KEY_REACH));
      float fillS = min(uStrikeTop.w * 0.05 * (0.2 + 0.8 * head) * (0.6 + 0.6 * facing.y) * (0.35 + 0.65 / (1.0 + span2 / 9.0e6)), 0.09);
      float sumS = keyS + fillS;
      flare = STRIKE_COLOUR * vec3(0.86, 0.84, 1.0) * (sumS / (1.0 + sumS / SEA_KEY_CEIL));
      sea += flare;
    }
    // At the horizon it goes into the dome's own cloud.
    float gone = 1.0 - exp(-t * t / (1.1e8 * seaLens * seaLens * seaLens));
    // The sky's foot is read only where the deck goes into it: near the lens on the dusk side it has no part.
    // (By the way the lens looks and not by where the deck stands: looked at from a spire toward the dusk, the deck under the storm
    // given the sky's foot whole lay at the cliff's foot as a flat dark wedge.)
    float toWall = stormSide(rd) * (1.0 - exp(-t / 1500.0));
    bool needFoot = gone > 0.003 || toWall > 0.003 || uPlate.w > 0.0;
    // (Read soft: read sharp, each mass of the sky's foot stood on the deck as an upright streak under itself, like a reflection in water.)
    vec3 domeFar = needFoot ? skyCloud(ro, normalize(vec3(rd.x, 0.0003, rd.z)), 2.5) : vec3(0.0);
    // Behind the long lens of the strike the sea is the picture's own: the surface here only rolls it, and far out it is the picture alone.
#if PLATE == 1
    if (plate > 0.0) {
      vec3 seaP = skyCloud(ro, rd, 0.0);
      // (A share of it: the picture's own sea is a dark level, and the deck's banks stand in it to the last.)
      sea = mix(sea, seaP * (0.55 + 0.9 * head * head) * (0.75 + 0.5 * dusk), 0.35 * plate);
      domeFar = mix(domeFar, seaP, plate);
      gone = mix(gone, smoothstep(6000.0, 16000.0, t), plate);
    }
#endif
    // The last rows are the sky's own value at its foot, read as sharp as the sky over them, and keep a little of their shape under
    // it: the band of the dusk lies on them, and no line stands between the deck and the sky.
    float crown = mix(head, clamp(0.5 + 1.6 * n0, 0.0, 1.0), smoothstep(0.5, 2.5, seaLod));
    float shape = mix(0.66 + 0.62 * crown * (0.4 + 0.6 * dusk), 1.0, 1.0 - exp(-t * t / (9.0e8 * seaLens * seaLens)));
    // (Behind the long lens the rows the march finds are thin level lines: the banks there are the deck picture's alone.)
    shape = mix(shape, 1.0, 0.8 * plate);
    // The far deck is cloud to the last: it pales and takes a share of the dusk's own colour as the air thickens, and only in its last
    // sliver under the horizon is it the sky's foot. Given the foot's colour two degrees deep it lay there as a level of bright water.
    if (needFoot) {
      sea = mix(sea, mix(mix(SEA_COLD * vec3(1.2, 1.25, 1.4), SEA_COLD * vec3(0.3, 0.34, 0.44), plate), domeFar, 0.42) * shape * mix(farBank, 1.0, 1.0 - exp(-t * t / (9.0e8 * seaLens * seaLens))), gone);
      // (Under the storm the foot is the dark wall's and the deck goes into it whole: kept pale there it stood as a ruled line against it.)
      sea = mix(sea, domeFar, plate > 0.0 ? 0.4 * gone : mix(1.0 - exp(-t * t / (1.3e9 * seaLens * seaLens * seaLens)), gone, inStorm));
    }
    // (Behind the long lens the deck is slate under the dark sky, and pale only while a stroke lights it.)
    sea += flare * (0.7 * plate);
    // Under the storm wall the sea goes into the wall's own foot: no line stands between them.
    if (needFoot) sea = mix(sea, domeFar, toWall);
    // Under the wall the air's haze stays on the deck to its last degree and thins only there, into the sky's foot. Thinned as on the
    // dusk side, the far deck stood bare behind the last hazed head as a dark level band with that head's stepped outline on it.
    // (By how low the ray lies, not by how far its head stands: a head met short of the last level takes the air of the level behind it.)
    float lastAt = (ro.y - ridgeAt(ro.x + rd.x * 16000.0).y + CLOUD_UNDER + CLOUD_DEEP) / max(-rd.y, 1e-5);
    // (The air there is many times thicker than it takes to hide the deck: thinned evenly it stayed whole to the last and ended in a line.)
    float last = 1.0 - smoothstep(15000.0, 50000.0, lastAt);
    last *= last * last;
    seaGone = mix(gone, 1.0 - last * last, inStorm);
    // Where the deck has climbed into the storm it takes the air the open sky behind it takes: the ridge's veil laid over it as over
    // a far spire stood on its face in pale bands.
    seaGone = max(seaGone, max(toWall, smoothstep(0.0, 0.45, inWall)));
    stormAir *= 1.0 - seaGone;
    // Its edge against the land is soft: the cloud thins where it laps the rock.
    // (By the depth of cloud before the rock, as cloud hides: forty metres of it hide nearly all. Thinned evenly over some hundreds of
    // metres, the flank under the deck showed through every near head as a weave.)
    // (Before the open sky it does not thin: the last row the march walks to lies at the sky's own distance, and thinned there it
    // let the sky's dark foot through as a hairline along the horizon.)
    float lap = 0.985 * max(1.0 - exp(-max((far > 50000.0 ? 1.0e9 : far) - t, 0.0) * (1.0 + 1.4 * grain) / (40.0 + 0.03 * t)), seaCover);
    // Where it has climbed into the storm its last heads thin into the wall's own air: they have no edge against the sky.
    lap *= 1.0 - inStorm * smoothstep(0.03, 0.15, rd.y);
    // And far along the ridge, where the lens looks down the wall's length, it is the sky's own dark foot and no more: kept whole there,
    // its top stood against the band of the dusk as a slab with a ruled edge.
    lap *= 1.0 - wallAt * smoothstep(3500.0, 8500.0, t) * smoothstep(-0.012, 0.012, rd.y);
    // (Seen toward the dusk through an opening in the land, the wall's deck takes the air's haze as the land beside it does: left the
    // storm's blue, it stood in the opening as a patch of water.)
    float hazedW = wallAt * smoothstep(0.2, 0.5, intoDusk) * (1.0 - plate);
    sea = mix(sea, dot(sea, vec3(0.3, 0.5, 0.2)) * vec3(0.92, 0.97, 1.13) + 0.03 * SEA_WARM, 0.85 * hazedW);
    float hitForAir = 1.0;
#if PLATE == 0
    hitForAir *= 1.0 - wideHorizon;
#endif
#if PLATE == 1
    if (teleEntrance > 0.0 && far > 50000.0 && t > 5900.0) {
      // A grazing ray has no near opaque cloud wall. At the last deck the plate and the hit see the same slate air.
      // Small distant rolls govern the transition, rather than whether the marcher came back with a hit on this row.
      vec3 beyond = (ro + rd * 16700.0 - vec3(5.0, 13.0, 26.0) * (uTime - ${TELE_ROLL_CLOCK})) / vec3(980.0, 310.0, 1230.0);
      float fold = 0.0028 * (noise(beyond + 0.29).r - 0.5);
      float lastRows = smoothstep(0.0175 + fold, 0.028 + fold, -rd.y);
      hitForAir = 1.0 - teleEntrance * (1.0 - lastRows) * smoothstep(5900.0, 10800.0, t);
      lap *= hitForAir;
    }
#endif
#if RIDGE_GUSTS == 1
    hitForAir *= 1.0 - leeFoot;
    lap *= 1.0 - leeFoot;
#endif
    light += through * sea * lap;
    through *= 1.0 - lap;
    // (And what is drawn after it, the scud and the glow of a stroke in the air, is drawn there as before the open sky.)
    far = inWall > 0.5 ? max(far, 60001.0) : mix(far, min(far, t), hitForAir);
  } else if (seaAt <= 0.0 && far > 50000.0 && rd.y > -0.04 && rd.y < 0.03 && through > 0.01 && stormSide(rd) < 0.98) {
    // Past the last of the deck stand the tops of banks too far off to be walked to: a low uneven line of them before the band of
    // the dusk, each some degrees wide, which rise and sink slowly. Without them the deck ended against the band in a ruled line.
    vec2 round_ = normalize(rd.xz);
    float b1 = textureLod(tSeaNh, round_ * 0.7 + vec2(uTime * 0.0006, 0.31), 3.0).b;
    float b2 = textureLod(tSeaNh, round_ * 2.3 - vec2(0.77, uTime * 0.0011), 2.0).b;
    // (Only before a short lens: a long one sees a few degrees of them, which is a level band.)
    float lensS = max(0.466 / uInvProjection[1][1], 1.0);
    // (Their line is told wide: read as it came, the two fields stood near their middle and the line of the tops was level.)
    float b3 = textureLod(tSeaNh, round_ * 6.1 + vec2(0.13, uTime * 0.0017), 1.0).b;
    float topS = 0.0015 + 0.02 * smoothstep(0.2, 0.9, 0.5 + 2.2 * (0.55 * b1 + 0.3 * b2 + 0.15 * b3 - 0.5));
    float bankS = smoothstep(topS, 0.55 * topS - 0.002, rd.y) * (1.0 - stormSide(rd)) * 0.9 * clamp(2.6 - 1.6 * lensS, 0.0, 1.0);
#if RIDGE_GUSTS == 1
    bankS *= 1.0 - leeFoot;
#endif
    // They are the far deck's own pale vapour with a share of the sky's foot, and their tops take the band.
    vec3 footS = skyCloud(ro, normalize(vec3(rd.x, 0.0003, rd.z)), 2.5);
    vec3 toneS = mix(footS, SEA_COLD * vec3(1.1, 1.15, 1.3) + 0.3 * SEA_WARM, 0.55) * (0.85 + 0.3 * smoothstep(0.4 * topS, topS, rd.y));
    // (They stand from the last row the march walks to, sixty kilometres out, which from a high lens lies a degree under the
    // horizon, and their foot has that row's tone: begun at the horizon they left the sky's dark foot bare under them, a level
    // band with a ruled edge on either hand.)
    toneS *= mix(vec3(1.17, 1.22, 1.27), vec3(1.0), smoothstep(-0.02, 0.006, rd.y));
    light += through * toneS * bankS;
    through *= 1.0 - bankS;
  } else if (seaMist > 0.0 && through > 0.01) {
    // A ray that passed low over a head and went on to the rock or the sky: the mist over that head lies before what it met.
    float mistAt;
    float veil = 0.85 * seaVeil(ro, rd, mistAt) * exp(-mistAt * mistAt / (1.1e8 * seaLens * seaLens * seaLens));
    vec3 mist = mix(SEA_COLD * vec3(1.55, 1.55, 1.4) + 0.55 * SEA_WARM, SEA_COLD * vec3(1.55, 1.65, 1.95), stormSide(rd)) * (1.0 - 0.5 * stormSide(rd)) * mix(vec3(1.0), vec3(0.8, 0.88, 1.06), stormSide(rd));
    light += through * mist * veil;
    through *= 1.0 - veil;
  }
#if PLATE == 0
  seaGone = max(seaGone, wideHorizon);
  stormAir *= 1.0 - wideHorizon;
#endif
`;
