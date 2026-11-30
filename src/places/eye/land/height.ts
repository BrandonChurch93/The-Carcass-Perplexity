// The true ground of the Eye: the floor of the shallows, the beach, the scree aprons, the cliffs of the socket with their beds and gullies,
// the plateau behind them, the spur the wide camera stands on, the ravine of the stream beside it and the bluff of the last shot.
// One function, used by the mesh, the rig's maps, the cameras and whatever stands on the ground.
import { BLUFF, DEEP, DEG, SHORE, bump, shoreAt, smooth } from '../layout';
import { fbm, ridged, vnoise } from '../shared/noise';

/** The radial the wide camera stands on, and the frame of the spur and the ravine: metres out from the shore along it, metres to the right of a camera that looks at the lake. */
export const AXIS = { bearing: 198 };
const OUT: [number, number] = [Math.sin(AXIS.bearing * DEG), -Math.cos(AXIS.bearing * DEG)];
const RIGHT: [number, number] = [OUT[1], -OUT[0]];
const ORIGIN: [number, number] = [OUT[0] * shoreAt(AXIS.bearing), OUT[1] * shoreAt(AXIS.bearing)];

export function onAxis(along: number, across: number): [number, number] {
  return [ORIGIN[0] + OUT[0] * along + RIGHT[0] * across, ORIGIN[1] + OUT[1] * along + RIGHT[1] * across];
}

export function axisOf(x: number, z: number): [number, number] {
  const px = x - ORIGIN[0];
  const pz = z - ORIGIN[1];
  return [px * OUT[0] + pz * OUT[1], px * RIGHT[0] + pz * RIGHT[1]];
}

/** The stream: it leaves the lake left of the spur and runs out through the rim. `across` of its middle at `along`, and the level of its bed. */
// Down the fan it keeps to the left shoulder, where the wide camera sees it fall past the foot of the left knob, and it turns to its mouth
// only on the beach: the mouth itself lies where it lay.
export function streamAcross(along: number): number {
  const old = -11.5 - 15.5 * smooth(138, 108, along) - 10.5 * smooth(62, 22, along) + 2.2 * Math.sin(along / 11 + 0.6) * smooth(150, 120, along) + 1.2 * Math.sin(along / 4.7 + 2);
  const lower = smooth(7, 26, along) * smooth(124, 105, along);
  const channel = -38 + 20.5 * smooth(23, 104, along) - 1.4 * Math.sin(along / 9 + 1.4) + 0.6 * Math.sin(along / 3.4);
  return old + lower * (channel - old);
}
export const streamBed = (along: number): number =>
  -0.35 + 0.012 * Math.min(17, Math.max(0, along)) + 33.5 * smooth(17, 105, along) + 9 * smooth(150, 320, along) + 0.9 * smooth(112, 116, along) + 1.1 * smooth(127, 130, along) + 1.3 * smooth(141, 145, along);

/** The depth of the shelf of the shallows, metres below the water: knee-deep, with hollows and bare bars. */
export function shelfDepth(x: number, z: number, inFromShore: number): number {
  const hollows = 0.3 + 0.32 * fbm(x / 46, z / 46, 3);
  const depth = Math.min(inFromShore * 0.04, hollows);
  // At the lip the floor ends in a rim of pale crust that stands out of the water in places.
  const w = Math.hypot(x, z) - lipAt(Math.atan2(x, -z));
  if (w > 10) return depth;
  const crust = -0.17 + 0.3 * fbm(x / 1.9, z / 1.9, 3) + 0.12 * fbm(x / 0.43 + 7, z / 0.43, 3) - 0.1 * smooth(1.6, 0.2, w);
  const s = smooth(1.2, 10, w);
  return crust * (1 - s) + depth * s;
}

/** The edge of the deep: an irregular lip, metres from the centre at that angle. */
export function lipAt(a: number): number {
  const cx = Math.cos(a);
  const cz = Math.sin(a);
  const b = (((a / DEG) % 360) + 360) % 360;
  // A tongue of the shelf stands out into the deep beside the place of the edge shot, so that the wall of the shaft under it is seen from the lip.
  const bay = 34 * smooth(LIP_BAY - 1.2, LIP_BAY + 2.6, b) * (1 - smooth(LIP_BAY + 5.5, LIP_BAY + 9.5, b));
  return DEEP + 9 * (vnoise(cx * 9 + 3, cz * 9 + 7) - 0.5) + 5 * (vnoise(cx * 31 + 1, cz * 31 + 5) - 0.5) + 2.4 * (vnoise(cx * 110, cz * 110) - 0.5) - bay;
}

/** The bearing at which the bay in the lip begins: the edge shot stands just short of it. */
export const LIP_BAY = 197.2;

/** Metres from the shore to the foot of the cliff at that angle, the height of the scree at the foot, and the height of the top. */
export function wallAt(a: number): { foot: number; scree: number; top: number } {
  const cx = Math.cos(a);
  const cz = Math.sin(a);
  const east = bump(a, 92, 52);
  const west = bump(a, 270, 48);
  const south = bump(a, 182, 50);
  // Buttresses and bays: the wall stands in blocks, forward and back, at three sizes, with sharp corners.
  const block = (f: number, o: number, lo: number, hi: number): number => smooth(lo, hi, vnoise(cx * f + o, cz * f + o * 1.7));
  const blocks = 56 * (block(11, 3.1, 0.38, 0.62) - 0.5) + 16 * (block(29, 8.3, 0.3, 0.7) - 0.5);
  const foot = BROW.recess * browAt(a) + 64 + 150 * west + 470 * south - 20 * east + 22 * Math.sin(5 * a + 0.7) + 14 * Math.sin(11 * a + 2.1) + 46 * (vnoise(cx * 7 + 11, cz * 7 + 4) - 0.5) + blocks * (1 - 0.6 * browAt(a));
  const scree = 24 + 50 * west + 76 * south - 12 * east + 9 * Math.sin(7 * a + 2) + 22 * (vnoise(cx * 16 + 5, cz * 16) - 0.5);
  const top =
    214 +
    20 * Math.sin(3 * a + 0.5) +
    11 * Math.sin(8 * a + 1.9) -
    62 * west -
    84 * south -
    170 * bump(a, 224, 30) -
    70 * bump(a, 326, 20) +
    34 * (fbm(cx * 38 + 4, cz * 38 + 2, 3) - 0.5) +
    (44 + 120 * smooth(48, 96, a / DEG)) * browAt(a) +
    64 * (block(9, 5.7, 0.3, 0.7) - 0.5) +
    22 * (block(27, 2.2, 0.38, 0.62) - 0.5) +
    9 * (block(90, 7.1, 0.4, 0.6) - 0.5);
  return { foot: Math.max(46, foot), scree: Math.max(3, Math.min(scree, 0.6 * Math.max(26, top))), top: Math.max(26, top) };
}

/** The bench of the fan's left shoulder: the level of its top at its end, and where it ends, metres along the axis. */
export const BENCH = { level: 24.5, end: 74 };

const BEACH = 30;
const FACE = 62;

/** 0 to 1 along the wall: where the brow hangs over the east shore. */
export function browAt(a: number): number {
  const b = (((a / DEG) % 360) + 360) % 360;
  return smooth(24, 50, b) * (1 - smooth(118, 144, b));
}

/** How far the wall stands back under the brow, metres, and the profile of the brow itself: the level of the under side of its lip and how far the lip hangs out from the wall behind. */
export const BROW = { recess: 90, lipLevel: 168, reach: 128, thick: 36 };

/** The height below which the brow hides the sun, at a point on the ground. It is baked into the rig's map with the shadows of the cliffs. */
export function browCover(x: number, z: number): number {
  const a = Math.atan2(x, -z);
  const e = browAt(a);
  if (e <= 0.01) return -1000;
  const r = Math.hypot(x, z);
  const lip = shoreAt(a / DEG) + wallAt(a).foot - BROW.reach * e;
  const front = lip - r;
  // Under the roof everything below the lip is in shade; in front of it the shade falls away with the distance.
  return (BROW.lipLevel + 10) * Math.min(1, e * 2) - Math.max(0, front) * 0.42;
}

/** The ground before the stream has cut its bed in it. */
function landBase(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const a = Math.atan2(x, -z);
  const ds = r - shoreAt(a / DEG);

  if (ds < -1) {
    if (r < lipAt(a)) return -400;
    return -shelfDepth(x, z, -ds);
  }

  const wall = wallAt(a);
  let y: number;
  if (ds < BEACH) y = 0.03 * ds + 0.25 * smooth(4, 30, ds) * (fbm(x / 7, z / 7, 3) - 0.5);
  else {
    const s = Math.min(1, (ds - BEACH) / (wall.foot - BEACH));
    const face = smooth(wall.foot, wall.foot + FACE, ds);
    const far = Math.max(0, ds - wall.foot - FACE);
    // The scree stands in cones under the gullies and thin under the buttresses.
    const cone = 0.5 + 2.8 * vnoise(Math.cos(a) * 14 + 3, Math.sin(a) * 14 + 8) ** 2.2;
    y = 0.03 * BEACH + wall.scree * cone * s ** 1.3 + (wall.top - wall.scree * cone) * face + far * 0.02 + 14 * smooth(0, 500, far) * Math.sin(x * 0.0041 + 1.2) * Math.cos(z * 0.0037);
    y += 5 * s * (fbm(x / 60, z / 60, 3) - 0.5) + 9 * smooth(0, 300, far) * (fbm(x / 130, z / 130, 3) - 0.5);
    // The beds of the cliff: ledges and risers, their level wandering along the wall.
    const onFace = smooth(0, 0.06, face) * (1 - smooth(0.9, 1, face));
    if (onFace > 0) {
      const bed = 19 + 7 * vnoise(Math.cos(a) * 5 + 1, Math.sin(a) * 5 + 2);
      const t = y / bed + 0.6 * vnoise(Math.cos(a) * 30, Math.sin(a) * 30 + 6) + 0.25 * vnoise(x / 26, z / 26);
      const whole = Math.floor(t);
      const stepped = (whole + smooth(0.34, 0.66, t - whole) - (t - y / bed)) * bed;
      y += (stepped - y) * (0.3 + 0.4 * vnoise(Math.cos(a) * 19 + 4, Math.sin(a) * 19)) * onFace;
      // Flutes down the face.
      y -= 1.5 * onFace * ridged(Math.cos(a) * 150, Math.sin(a) * 150, 2) * (0.4 + 0.6 * vnoise(Math.cos(a) * 12 + 9, Math.sin(a) * 12));
    }
  }

  // The bluff of the last shot, on the shore at x = 0.
  if (z > 0) y += BLUFF * smooth(6, 70, ds) * (1 - smooth(95, 150, ds)) * Math.exp(-((x / 44) ** 2));

  const [along, across] = axisOf(x, z);
  if (along > -40 && along < 2600 && Math.abs(across) < 400) {
    // The spur the wide camera stands on: bedrock ribs that step down to the beach. Its two shoulders stand forward of its middle,
    // so that the camera looks down a notch between them, and the stream comes down the left one.
    const lateral = across > 0 ? Math.exp(-((across / 78) ** 2)) : Math.exp(-((across / 70) ** 2));
    const side = Math.abs(across + 1.5 * Math.sin(along / 9));
    const shift = 9 * smooth(6, 21 + 6 * vnoise(along / 13, 2.2), side);
    const crest = 42 * smooth(62 - shift, 150 - shift, along) + 14 * smooth(150, 320, along);
    const rough = 0.9 + 0.2 * fbm(x / 21, z / 21, 3);
    let spur = crest * rough;
    const ledge = 3.2;
    const t = spur / ledge + 0.8 * vnoise(x / 15, z / 15);
    const whole = Math.floor(t);
    spur += ((whole + smooth(0.3, 0.7, t - whole) - (t - spur / ledge)) * ledge - spur) * 0.12;
    if (spur > y) y += (spur - y) * lateral * smooth(10, 40, along);

    // Under the spur a fan of fallen stone runs down to the beach, steeper the higher it stands and higher at its two sides: the wide camera
    // looks down its length, so that the foot of its frame is broken stone near at hand and not the flat of the beach far below.
    if (along > 30 && along < 135) {
      const g = along - 30;
      const sides = (1 - smooth(58, 90, across)) * (1 - smooth(72, 110, -across));
      const shoulder = 1 + 0.6 * smooth(14, 52, Math.abs(across + 6 * Math.sin(along / 17)));
      const fan = (0.2 * g + 0.0016 * g * g) * shoulder * (0.9 + 0.2 * fbm(x / 19, z / 19, 3)) * sides * (1 - smooth(118, 135, along));
      if (fan > y) y = fan;
      // The left shoulder of the fan is a bench of bedrock: a step of the spur that lies nearly level and ends in a drop to the beach. The wide
      // camera looks down on its top, where the fan itself runs away under the foot of its picture: the stream crosses the bench in its
      // sight and falls from the end, and the left knob stands on it.
      const top = BENCH.level + (along > BENCH.end ? 0.16 : 0.05) * (along - BENCH.end) + 0.7 * (fbm(x / 9, z / 9, 3) - 0.5);
      const inside = -8 - 13 * smooth(121, 97, along);
      const on = smooth(inside, inside - 11, across) * smooth(-68, -55, across) * smooth(BENCH.end - 14, BENCH.end, along + 3 * (vnoise(across / 4.1, 4.4) - 0.5)) * smooth(122, 108, along);
      if (top > y) y += (top - y) * on;
    }

    // Irregular toes of the slide run past the older fan. They rise into the right shoulder and leave open
    // wet gravel beside the herd and in the notch. The lowest toe ends well above the waterline.
    if (along > 7 && along < 135 && across > -40 && across < 106) {
      const s = along - 24;
      const right = Math.exp(-(((across - 34 - 0.17 * s) / 16) ** 2));
      const flank = across - 55 - 0.13 * s + 3 * Math.sin(along / 11);
      const escarpment = smooth(20, 79, across) * smooth(102, 90, across);
      const talweg = across + 6 - 0.4 * s;
      const middle = Math.exp(-((talweg / 10.5) ** 2));
      const lobe = 0.54 + 0.67 * vnoise(along / 8.1, (across - 0.44 * along) / 4.9 + 8);
      const toe = smooth(8, 36 - 15 * smooth(32, 66, across), along) * smooth(135, 98, along);
      const coarse = 0.68 + 0.61 * vnoise(along / 3.9 + 12, across / 3.15);
      const wash = smooth(3.5, 10, Math.abs(across - streamAcross(along)));
      const waviness = 0.26 * (vnoise(x / 4.1, z / 4.1 + 14) - 0.5);
      const nose = (3.5 + 9 * escarpment) * Math.exp(-((flank / 19) ** 2)) * (0.9 + 0.15 * vnoise(along / 11, across / 8)) * smooth(8, 48, along);
      const cuts = escarpment * (0.38 + 0.9 * smooth(24, 60, along)) * smooth(0.37, 0.64, vnoise(along / 5.5, (across - 0.77 * along) / 9)) * Math.sin((across - 0.27 * along) / 6.8 + 0.8);
      const rise = 7.2 * smooth(34, 82, along) * Math.exp(-(((across - 38 - 0.09 * (along - 62)) / 11) ** 2));
      const apron = 1.38 * smooth(13, 25, along) * smooth(53, 34, along) * Math.exp(-(((across - 16 + 0.33 * (along - 30)) / 14) ** 2));
      const tongues = 0.70 + 0.52 * vnoise(along / 5.4 + 2.7, (across + 0.73 * along) / 4.9);
      y += toe * wash * ((2.5 + 2.5 * smooth(24, 52, along)) * right * lobe + nose + cuts + rise + 1.15 * middle * coarse + waviness) + apron * tongues;
    }

  }
  return y;
}

/** The bed of the stream as the ground lets it lie. Above the fan it is the bed of the ravine; down the fan and over the beach it is cut a
 * little into the ground it crosses, and on the fan it goes down in steps, a pool and a fall, so that the water has something to break on. */
function cutFloor(along: number): number {
  // In the ravine it goes down by small falls, a pool between each and the next.
  const even = streamBed(along);
  const drop = 0.34;
  const u = even / drop + 0.35 * Math.sin(along / 3.7);
  const level = Math.floor(u);
  const bed = even + ((level + smooth(0.36, 0.64, u - level) - (u - even / drop)) * drop - even) * 0.85 * smooth(120, 136, along);
  if (along >= 140) return bed;
  // The lowest ground across its width, so that it has a bank on both sides where it crosses a slope.
  const mid = streamAcross(along);
  let low = Infinity;
  for (const off of [-4.6, -2.3, 0, 2.3, 4.6]) {
    const [x, z] = onAxis(along, mid + off);
    low = Math.min(low, landBase(x, z));
  }
  const lie = low - 0.24 - 0.3 * smooth(26, 44, along);
  const rise = 0.8;
  const t = lie / rise;
  const whole = Math.floor(t);
  const cut = lie + ((whole + smooth(0.2, 0.8, t - whole)) * rise - lie) * 0.6 * smooth(30, 46, along) * (1 - smooth(100, 112, along));
  // The run-out is shallow and long. Its bed makes one continuous grade through the inner wall of the old bench.
  const run = -0.22 + 0.014 * Math.max(0, along) + 21.2 * smooth(21, 101, along) + 10.3 * smooth(81, 122, along);
  const cutIn = smooth(3, 22, along) * smooth(129, 115, along);
  const tooth = (vnoise(along / 1.5 + 31, 13.8) - 0.5) * 0.38;
  const channel = Math.min(run + tooth, Math.min(bed, cut) + 1.0);
  const upper = smooth(132, 140, along);
  return (Math.min(bed, cut) * (1 - cutIn) + channel * cutIn) * (1 - upper) + bed * upper;
}

// Water does not run uphill: from the lake up, the floor is never lower than it was below. Hollows of the ground fill to their sills.
const FLOOR = { from: -6, to: 330, each: 0.5 };
let floors: Float32Array | null = null;
export function streamFloor(along: number): number {
  if (along >= FLOOR.to) return cutFloor(along);
  if (!floors) {
    const count = Math.round((FLOOR.to - FLOOR.from) / FLOOR.each) + 1;
    floors = new Float32Array(count);
    let high = -Infinity;
    for (let i = 0; i < count; i++) {
      high = Math.max(high, cutFloor(FLOOR.from + i * FLOOR.each));
      floors[i] = high;
    }
  }
  const t = Math.max(0, (along - FLOOR.from) / FLOOR.each);
  const i = Math.min(floors.length - 2, Math.floor(t));
  const f = Math.min(1, t - i);
  const filled = (floors[i] as number) * (1 - f) + (floors[i + 1] as number) * f;
  // Far up the ravine, where no camera looks, it goes back to the bed as cut.
  const back = smooth(FLOOR.to - 30, FLOOR.to, along);
  return filled * (1 - back) + cutFloor(along) * back;
}

/** The key place of the shore camera and its line of sight on the ground: the flooded bay and the lip are laid out from it. */
export const BAY = { x: -19.277, z: 638.209, fx: 0.087155, fz: -0.996195 };
export const HEAPS: [number, number, number, number][] = [
  // Broad and low: the outcrop is cut from them as a height field (outcrop.ts), which cannot hold a face that stands upright.
  // Low too: the wide camera stands a few metres from them, and one swell of a man's height fills a third of its picture with one back.
  [135, 8.8, 5.4, 1.5],
  [129.5, 13.5, 6.5, 1.7],
  [131, -8.4, 7.0, 1.9],
  [136.8, -8.2, 6.2, 1.3],
  [131, -20, 6.5, 1.4],
];

export function landHeight(x: number, z: number): number {
  let y = landBase(x, z);
  if (Math.hypot(x, z) - shoreAt(Math.atan2(x, -z) / DEG) < -1) return y;
  const [along, across] = axisOf(x, z);
  if (along > -6 && along < 2600 && Math.abs(across) < 400) {
    const off = Math.abs(across - streamAcross(along));
    const openBench = 5.4 * smooth(20, 48, along) * smooth(119, 92, along);
    const reach = 7 + 5 * vnoise(along / 31, 7.7) + openBench;
    if (off < reach) {
      // On the beach it has cut itself a narrow bed with short banks; on the fan and in the ravine the ground opens wide to it.
      // Over the bench it spreads: bedrock gives it no bed to keep to.
      const wet = 1.35 + 1.2 * vnoise(along / 9, 3.3) + 1.4 * smooth(8, 32, along) * smooth(124, 110, along);
      const open = smooth(wet, wet + 1.5 + (reach - wet - 1.5) * smooth(20, 50, along), off);
      const floor = streamFloor(along);
      const bed = floor + 0.4 * (vnoise(x / 2.3, z / 2.3) - 0.5) * smooth(18, 40, along);
      // It runs all the way to the lake: its bed dies out only at the water.
      const from = smooth(-4, 3, along);
      if (bed < y) y = y * (1 - from) + (bed * (1 - open) + y * open) * from;
      // Where the ground falls away beside it, the stones it has thrown out stand as a low bank and keep it in.
      const bank = floor + 0.54 * smooth(wet - 0.75, wet + 0.5, off) * (1 - smooth(4.6, reach, off)) * smooth(19, 40, along) * (1 - smooth(130, 140, along));
      // Beyond its crest the bank goes down to the ground it lies on as a slope of its own stones, here and past the reach (below).
      // Held level out to the reach and stopped there, it stood as a wall as high as the ground lies below the bed.
      const fill = bank - 0.75 * Math.max(0, off - 4.6);
      if (y < fill) y = fill;
    } else if (off < reach + 10) {
      const fill = streamFloor(along) - 0.75 * (off - 4.6);
      if (y < fill) y = fill;
    }
  }
  // Heaps of fallen rock stand at the corners of the wide picture, right and left of the camera's way, and the blocks lie on them.
  // They are laid after the stream has cut its bed, and keep clear of the water itself.
  // They fall to the stream over several metres: over two, the side of a heap is a wall along the water.
  const clear = smooth(2.2, 7.5, Math.abs(across - streamAcross(along)));
  for (const [a, c, wide, tall] of HEAPS) {
    const d = Math.hypot(along - a, across - c) / wide;
    if (d < 2.5) y += clear * tall * Math.exp(-d * d) * (0.8 + 0.4 * vnoise(x / 3.1 + 7, z / 3.1));
  }
  // Before the shore camera the lake has flooded the beach: a rocky lip stays at the lower left of its picture, the rest lies a hand deep.
  const ahead = (x - BAY.x) * BAY.fx + (z - BAY.z) * BAY.fz;
  const aside = (z - BAY.z) * BAY.fx - (x - BAY.x) * BAY.fz;
  if (ahead > -3 && ahead < 13 && Math.abs(aside) < 9) {
    const edge = -0.5 - 0.45 * (ahead - 5.5) + 0.9 * (vnoise(ahead / 1.1 + 3, 1.7) - 0.5) + 0.3 * (vnoise(ahead / 0.3, 5.1) - 0.5);
    const w = smooth(0, 1.1, aside - edge) * smooth(8.5, 6, aside) * smooth(-3, 0.5, ahead);
    const floor = -0.12 + 0.08 * vnoise(x / 0.8, z / 0.8);
    if (floor < y) y += (floor - y) * w;
  }
  return y;
}

/** The slope of the ground, for normals: the unit vector that points up out of it. */
export function landNormal(x: number, z: number, reach = 0.75): [number, number, number] {
  const dx = landHeight(x + reach, z) - landHeight(x - reach, z);
  const dz = landHeight(x, z + reach) - landHeight(x, z - reach);
  const nx = -dx;
  const nz = -dz;
  const ny = 2 * reach;
  const l = Math.hypot(nx, ny, nz);
  return [nx / l, ny / l, nz / l];
}

export { SHORE };
