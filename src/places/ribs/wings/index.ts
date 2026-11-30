// The kite-wings: feeders wading the pools, the colony on the ledges of its rock, the flock round the rib tops, a skein coming in from the sea,
// the ones that land, and the ones that run from the bore. The waders are bodies (body.ts) that stand and step on their own feet (gait.ts); the
// rest are still the Builder's pictures of the animal, stood in the place and bent about their joints. Every pose is a function of the time
// of the place alone.
import * as THREE from 'three';
import { config } from '../../../config';
import { resolve } from '../../../core/cameras';
import { partOfFrame, secondsInPlace, shotById, shotsOf } from '../../../film/cut';
import { approachAsScattered, approachEye, openingCamera, shots } from '../cameras';
import { BORE, COLONY, LEVELS, RIBS, STATIONS, T0, UNIT, WIND, keySeconds, shotSpan } from '../shared/anchors';
import { CRAG } from '../shared/crag';
import type { Context, Piece } from '../shared/context';
import { FLOCK, OPENING_END, inOpening } from '../shared/opening';
import { gone, launchLegs, launchPrints, launchSails, leaving, type Leaver } from './leaving';
import { loopPhase, stagedSeconds } from '../shared/stage';
import { variant } from '../shared/variant';
import { partAtHeight, ribByName, surface } from '../layout';
import { foamTexture } from '../sea/chop';
import { Spray, rand } from '../sea/spray';
import { RING_SOURCE } from '../sea/tide';
import type { Ring } from '../sea/tide';
import { BONES, Bodies, HEAD_REST, WaderWater, bodyMaterials, headInPlace, pose } from './body';
import type { Pose } from './body';
import { CONTACTS, MAX_CONTACTS } from './contacts';
import type { Contact } from './contacts';
import { perchAction, perchWeight } from './colony-action';
import { attachedFilm, feedingFootFit, feedingStep, transferFeedingWeight, weightFeed } from './feeding';
import { FeedingPull } from './pull';
import { FEEDER_C, FLIERS, Figures, PERCHED, figureMaterials, placed } from './figure';
import type { Placed } from './figure';
import { Flight, flierMaterials, flying } from './flier';
import { STANDS, footAt, ramp, wayAt } from './gait';
import { perchContacts, rockFoot, rockPads, rockTop, type RockFoot } from './ledge';
import { SEAT, roostPose } from './roost';
import { Thrown } from './water';
import { nestMats } from './nest';
import { tideReach, tideStep, wideStride, wideWeight } from './wide-action';
import type { Roosting, Stance } from './roost';
import type { At, Step, Way } from './gait';

/** The kite-wing of the approved pictures stands twice a man at the back: the old measure of its size, kept for the flock's scatter. */
const GROW = 1.35;

export const PARTS: readonly string[] = ['kite-wings'];

const FEEDERS = 44;
const FLIERS_N = 451;
const SPECKS = 560;
const PASSERS = 6;
const LOW = 6;
const FLEEING = 9;
/** Drops thrown and shed by one that leaves the flats. */
const KICK_DROPS = 36;
const COLONISTS = 40;
/** With those that sit low round them in clumps. */
const ROOKERY = 130;
/** Those of them nearest the colony's lens that are bodies while its shot runs: the rest, and all of them in every other shot, are sheets. */
const ROOSTING = 84;
/** And those put down beside them on the same ledges. */
const MATES = 50;
/** Whether the crouched bodies of the colony are drawn in place of its nearest sheets: not until they sit right. */
const ROOSTED: boolean = true;
/** Which of them, counted from the colony's lens, are the large ones with their sails part open: not neighbours. */
const LARGE = [0, 3, 7, 12];
const SKEIN = 22;
/** Metres a flier keeps from every lens. */
const CLEAR = 45;
/** Seconds the shutter is open, for the softness of what crosses the lens fast. */
const SHUTTER = 1 / 50;
/** The approach: no flier is near enough to be read as a model. The widest a wing stands at the lens as the film opens (radians), the metres of wing to a unit of size, and the seconds between which that limit grows away (by e to the `grow`). */
const FAR = { wing: 0.0017, span: 4.5, from: 4.5, to: 10.5, grow: 7 };

/** The approach: a colony lifts off a ledge of the first blade. Where the ledge is, the metres round it from which its fliers come, when the first leaves, over how many seconds they leave, and how long each takes to be on its own way. */
const LIFT = { at: [-236, 236, 34] as const, within: 320, from: 0.4, spread: 3, takes: 8 };
const TAU = Math.PI * 2;
const LOOP_SECONDS = config.deliver.cardLoop.seconds;

// The card loop. In the film `lp` is null and every animal is a function of the seconds of the place, as it always was.
// In the loop it is the loop's phase, 0 to 1, and every animal is a function of it alone: at phase 0 it is what the film has at the establishing key,
// and every cycle is fitted to a whole number of turns to the loop. So the world of a frame and the world one loop length earlier hold the same
// animal in the same pose, and the engine's cross-fade never shows one twice.
let lp: number | null = null;

/** The angle t * rate + shift (+ more) of a cycle. In the loop: the angle the film has at the key, and a whole number of turns round the loop. */
const turns = (t: number, rate: number, shift: number, more = 0): number =>
  lp === null ? t * rate + shift + more : T0 * rate + shift + more + Math.max(1, Math.round((Math.abs(rate) * LOOP_SECONDS) / TAU)) * Math.sign(rate) * TAU * lp;
const wave = (t: number, rate: number, shift: number, more = 0): number => Math.sin(turns(t, rate, shift, more));

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const hash = (a: number, b: number): number => {
  const s = Math.sin(a * 127.1 + b * 311.7 + 1.3) * 43758.5453;
  return s - Math.floor(s);
};
/** A value held, then changed: a new one every `every` seconds, moved to over `over` of the span. */
const held = (t: number, every: number, key: number, over = 0.22): number => {
  const u = t / every + key * 17.3;
  const n = Math.floor(u);
  return hash(n, key) + (hash(n + 1, key) - hash(n, key)) * smooth(1 - over, 1, u - n);
};
/** `held`, and in the loop the same run of values begun where the film is at the key and brought round after a whole number of them. */
const heldAt = (t: number, every: number, key: number, over = 0.22): number => {
  if (lp === null) return held(t, every, key, over);
  const count = Math.max(1, Math.round(LOOP_SECONDS / every));
  const u0 = T0 / every + key * 17.3;
  const n0 = Math.floor(u0);
  const u = u0 - n0 + lp * count;
  const k = Math.floor(u);
  const a = hash(n0 + (k % count), key);
  return a + (hash(n0 + ((k + 1) % count), key) - a) * smooth(1 - over, 1, u - k);
};

interface Spot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  roll: number;
}

/** What a feeder does: 0 feeds with its tuft in the pool and lifts its head between, 1 stands on one leg and shakes its tuft dry, 2 runs with its sails up. */
type Habit = 0 | 1 | 2;
interface Feeder {
  x: number;
  z: number;
  yaw: number;
  size: number;
  habit: Habit;
  seed: number;
  period: number;
  offset: number;
  /** In the card loop a feeder's cycle is the loop's length: where in it the feeder is at the loop's start. */
  loopStart: number;
  /** A runner is at its station at this second, and is in the place only for `span` seconds either side of it. */
  at: number;
  span: number;
  /** The length of its step, the way it wades (it is at its station half a step along it), and the steps it takes each time its head is up. */
  step: number;
  way: Way;
  walks: number;
  /** In the card loop: the closed way one of the walkers goes round. */
  round: Way | null;
  /**
   * How it wades through one cycle of its own clock, in steps: `a` with the tuft in the pool, a halt, `b` more, and `c` with the head up.
   * Each bout begins at its own second of the cycle and lasts its own seconds; `each` is the seconds of one step.
   */
  gait: { a: number; a0: number; aLong: number; b: number; b0: number; bLong: number; c: number; c0: number; cLong: number; each: number };
}
const RUN_SPEED = 5.2;
/** A runner's step, metres at size 1. */
const RUN_STEP = 1.72;
/** A feeder's hips stand this high over its ankles at size 1, and the root of its tuft this high over the bed when it feeds. */
const HIPS_HIGH = 2.0;
const TUFT_HIGH = 1.1;

export function create(ctx: Context): Piece {
  const rig = ctx.rig;
  const scatter = ctx.rng('kite-wings');
  // What a foot stands on. Where the bed lies deep under a pool the water is murky and the wader keeps to what bears it a hand under the surface.
  const ground = (x: number, z: number): number => Math.max(rig.land.height(x, z), LEVELS.pool - 0.2);

  // Where the cameras go: nothing flies through a lens, nothing stands on a track.
  const eyes: { t: number; at: [number, number, number] }[] = [];
  for (const shot of shotsOf(UNIT)) {
    const path = shots[shot.id];
    if (!path) continue;
    for (let frame = shot.first; frame <= shot.last; frame += 6) {
      eyes.push({ t: secondsInPlace(UNIT, frame), at: resolve(path, partOfFrame(shot, frame), frame).position });
    }
  }
  const nearTrack = (x: number, z: number, reach: number): boolean => eyes.some((e) => Math.hypot(x - e.at[0], z - e.at[2]) < reach);
  /** Where the lens is at t, to the tenth of a second: which side of itself a flier shows it. */
  const eyeAt = (t: number): [number, number, number] => {
    let best = eyes[0] as (typeof eyes)[number];
    for (const e of eyes) {
      if (e.t > t + 1e-6) break;
      best = e;
    }
    return best.at;
  };

  // ---- Feeders ----
  const feeders: Feeder[] = [];
  const addFeeder = (x: number, z: number, yaw: number, size: number, habit: Habit, at = -1, span = 1e9): void => {
    const period = scatter.range(8, 13);
    const seed = scatter.next();
    const step = 1.1 * size * (0.92 + 0.16 * hash(seed, 31));
    const way: Way = { x, z, yaw, s0: 0.5 * step, pieces: [[1e6, (hash(seed, 33) - 0.5) * 0.12]], closed: false };
    const walks = habit === 0 ? ([0, 1, 1, 2, 2][Math.floor(hash(seed, 35) * 5)] as number) : 0;
    // Its pace: a kite-wing stands twice a man at the hips and takes a second and a half or two over a step. With the head up it takes
    // a step or two more, and one that stands on a leg sets it down and wades on a few steps once in its cycle.
    const staged = at >= 0 && habit === 0;
    const down = period - 3.5;
    const a0 = 0.25 + 0.5 * hash(seed, 53);
    const each = 1.45 + 0.6 * hash(seed, 51);
    const steps = habit === 0 ? Math.min(5, Math.max(1, Math.floor((down - a0 - 0.9) / each))) : 0;
    const a = Math.ceil(steps / 2);
    const b = steps - a;
    const slack = Math.max(0, down - a0 - steps * each);
    const c = habit === 0 ? Math.max(1, walks) : habit === 1 ? 1 + Math.floor(hash(seed, 57) * 2.99) : 0;
    const cLong = habit === 0 ? 1.3 * c : c * each;
    // The one stationed for a key is wading as the key comes: four steps, two before it and two after, so that the key has it on both
    // feet at its station with its hips going over them. The bout begins in the cycle before.
    const gait = staged
      ? { a: 4, a0: 0.5 - 2.5 * each, aLong: 5 * each, b: 0, b0: 0, bLong: 1, c: 0, c0: 0, cLong: 1, each }
      : { a, a0, aLong: Math.max(1, a) * each, b, b0: a0 + a * each + slack * (0.55 + 0.4 * hash(seed, 55)), bLong: Math.max(1, b) * each, c, c0: habit === 0 ? period - 0.9 - cLong : period - 1.1 - cLong, cLong, each };
    const f: Feeder = { x, z, yaw, size, habit, seed, period, offset: scatter.range(0, 40), loopStart: 0, at, span, step, way, walks, round: null, gait };
    // One stationed for a key has had its tuft in the water for half a second when the key comes.
    if (at >= 0 && habit === 0) f.offset = period - ((at - 0.5) % period);
    // The loop's cycle ends as the film's does (the head up, then down again), so a feeder is at the loop's start what it is at the key.
    // One that the film has more than a loop's length from lifting its head probes, as there, and lifts it later in the loop.
    const left = period - ((((T0 + f.offset) % period) + period) % period);
    f.loopStart = left <= LOOP_SECONDS ? LOOP_SECONDS - left : (left - LOOP_SECONDS) % (LOOP_SECONDS - 3.4);
    feeders.push(f);
  };
  const feedKey = keySeconds('ribs-2');
  const feedShot = shotById('ribs-04');
  const feedEye = resolve(shots['ribs-04'] as (typeof shots)[string], 0.5, feedShot.first).position;
  // The three before the feeding camera show it their sides, each a little off the square.
  const sideOn = (x: number, z: number, off: number): number => Math.atan2(z - feedEye[2], -(x - feedEye[0])) + off;
  // Staged for the establishing key: the eight of the wide picture stand off their stations, no two at one distance, so that they do not read as a row.
  STATIONS.feeders.forEach((s, i) => {
    if (i >= 8) return;
    const x = s[0] + scatter.range(-9, 9);
    const z = s[1] + scatter.range(-14, 14);
    addFeeder(x, z, s[2] + scatter.range(-0.5, 0.5), scatter.range(0.82, 1.08), i % 3 === 1 ? 1 : 0, i % 3 === 1 ? -1 : T0 + scatter.range(-2, 2));
  });
  {
    const from = STATIONS.establish;
    const out = (bearing: number, far: number): [number, number] => [from[0] + Math.sin((bearing * Math.PI) / 180) * far, from[1] - Math.cos((bearing * Math.PI) / 180) * far];
    // The second hero of the wide picture: feeding, right of centre, 47 m out.
    const hero = out(24, 47);
    addFeeder(hero[0], hero[1], -1.9, 1.05, 0, T0);
    // Staged for the establishing key: the far right one runs and lifts off with its sails spread. It is in the place for that shot alone.
    const runner = out(40, 64);
    addFeeder(runner[0], runner[1], 2.2, 1, 2, T0, 3.6);
  }
  const wideRunner = feeders[feeders.length - 1];
  const wideHero = feeders[feeders.length - 2];
  const wideNear = feeders[0];
  const wideWalkers = new Set(feeders.slice(0, -1));
  // Staged for the feeding key: the three stand nearer its lens than their stations. The first feeds, filling the right of the frame; the
  // second shakes its tuft dry; the third runs off with its sails up, and is in the place for that shot alone.
  const NEARER: [number, number][] = [[-54.83, -434.61], [-55.4, -455.2], [-61.5, -464]];
  const second = feeders.length + 1;
  const third = feeders.length + 2;
  NEARER.forEach(([x, z], i) => {
    if (i === 0) addFeeder(x, z, sideOn(x, z, 0.2), 0.92, 0, feedKey);
    else if (i === 1) addFeeder(x, z, sideOn(x, z, -0.25), 1, 1);
    else addFeeder(x, z, sideOn(x, z, 0.12), 0.95, 2, feedKey, 2.2);
  });
  const feederHero = feeders[second - 1] as Feeder;
  const feederMiddle = feeders[second] as Feeder;
  for (let tries = 0; feeders.length < FEEDERS && tries < 4000; tries++) {
    const x = scatter.range(-200, 300);
    const z = scatter.range(-1150, 90);
    const yaw = scatter.range(0, Math.PI * 2);
    const h = ground(x, z);
    if (nearTrack(x, z, 30) || h < 0.7 || h > 1.5 || Math.abs(ground(x + Math.sin(yaw) * 6, z + Math.cos(yaw) * 6) - h) > 0.5) continue;
    addFeeder(x, z, yaw, scatter.range(0.8, 1.05), scatter.next() < 0.62 ? 0 : 1);
  }
  /** In the card loop these of the wide picture walk a closed way of eight steps: out, round, back and round again into the stance of the key. */
  const walkers = [feeders[1], feeders[4], feeders[7]];
  for (const f of walkers) {
    if (!f) continue;
    const turn = 0.72 * f.size;
    const straight = 4 * f.step - Math.PI * turn;
    const side = hash(f.seed, 37) < 0.5 ? 1 : -1;
    f.round = { x: f.x, z: f.z, yaw: f.yaw, s0: 0.5 * f.step, pieces: [[straight, 0], [Math.PI * turn, side / turn], [straight, 0], [Math.PI * turn, side / turn]], closed: true };
  }
  const runnerSheet = figureMaterials(ctx, FEEDER_C, LEVELS.pool, 0.4);
  const runners = new Figures(runnerSheet, feeders.length, { mirror: true });
  const bodySheet = bodyMaterials(ctx, LEVELS.pool, 0.3);
  const bodies = new Bodies(bodySheet, feeders.length, true);
  const waderWater = new WaderWater(bodies, bodySheet);
  const discs = rig.contactDiscs(feeders.length + 4);

  const fig = placed();
  /** The body of the feeder last asked for. */
  const P: Pose = pose();
  /** Where the end of the tuft is, and how far it is in the water (0 to 1); for a runner, how hard its feet strike. */
  const tuft = { x: 0, y: 0, z: 0, dx: 0, dz: 0, wet: 0, reach: 0, shake: 0, here: true };
  const stood: Step = { x: 0, z: 0, yaw: 0, carry: 0, roll: 0 };
  const printFrom: Step = { x: 0, z: 0, yaw: 0, carry: 0, roll: 0 };
  const printTo: Step = { x: 0, z: 0, yaw: 0, carry: 0, roll: 0 };
  const hips: At = { x: 0, z: 0, yaw: 0 };
  const moved: [number, number, number] = [0, 0, 0];

  /**
   * A foot put somewhere else while the animal stands: where the foot of `leg` is from its place, [ahead, aside, lifted 0 to 1], and into
   * `lean` how far the weight has gone off it and how far the hips have dipped for it. `count` events to a cycle, each begun at its own time
   * in the cycle's first `span` seconds. In the film the legs take turns; in the loop one leg goes out and comes back, so that it comes round.
   */
  const lean = { off: 0, dip: 0 };
  const shuffle = (f: Feeder, leg: number, cycle: number, ph: number, span: number, count: number, out: [number, number, number]): void => {
    const own = hash(f.seed, 41) < 0.5 ? 0 : 1;
    const place = (j: number, o: [number, number]): void => {
      o[0] = (hash(f.seed + leg * 7.7, j * 3.1 + 50) - 0.5) * 0.56 * f.size;
      o[1] = (hash(f.seed + leg * 5.3, j * 2.3 + 60) - 0.35) * 0.12 * f.size;
    };
    const a: [number, number] = [0, 0];
    const b: [number, number] = [0, 0];
    let j = lp === null ? Math.floor((cycle * count + (leg === 0 ? 1 : 0)) / 2) : 0;
    let u = 0;
    const takes = 0.85;
    for (let e = 0; e < count; e++) {
      const whose = lp === null ? (cycle * count + e) % 2 : own;
      const from = 0.5 + ((e + 0.1 + 0.55 * hash(f.seed, 43 + e + (lp === null ? cycle * 3 : 0))) * span) / count;
      const side = whose === 0 ? -1 : 1;
      // The weight goes over the other foot and the hips dip before this one is lifted, and come back when it is down.
      const on = smooth(from - 0.7, from - 0.05, ph) * (1 - smooth(from + takes - 0.1, from + takes + 0.7, ph));
      if (leg === 0) {
        lean.off += side * on;
        lean.dip += smooth(from - 0.7, from - 0.2, ph) * (1 - smooth(from - 0.1, from + 0.3, ph));
      }
      if (whose !== leg) continue;
      if (ph < from) break;
      if (ph < from + takes) {
        u = (ph - from) / takes;
        break;
      }
      j++;
    }
    if (lp !== null) j %= 2;
    place(j, a);
    place(lp === null ? j + 1 : (j + 1) % 2, b);
    const e = u * u * (3 - 2 * u);
    out[0] = a[0] + (b[0] - a[0]) * e;
    out[1] = a[1] + (b[1] - a[1]) * e;
    out[2] = Math.sin(Math.PI * u);
  };
  const noNudge = (n: number, o: [number, number]): void => {
    o[0] = 0;
    o[1] = 0 * n;
  };

  // The film's shots, in seconds of the place, each with the second it is staged for: within a shot every wader is at its station at that
  // second and wades from there, so that none is ever far from the ground it was given.
  const SPANS = shotsOf(UNIT).map((shot) => {
    const span = shotSpan(shot.id);
    return { from: span.from, to: span.to, key: shot.key ? keySeconds(shot.key) : T0 };
  });
  const carcass = shotSpan('ribs-05');
  const feeding = shotSpan('ribs-04');
  const establishing = { ...shotSpan('ribs-02'), key: T0 };
  const byFeedingLens = (): boolean => lp === null && stagedSeconds() >= feeding.from && stagedSeconds() <= feeding.to;
  const byWideLens = (): boolean => lp === null && stagedSeconds() >= establishing.from && stagedSeconds() <= establishing.to;
  /** A step is not gone through evenly: the animal gathers on both feet, goes over the one that bears it, and gathers again. */
  const surge = (steps: number): number => {
    const n = Math.floor(steps);
    return n + (steps - n) - (0.5 * Math.sin(TAU * (steps - n))) / TAU;
  };
  /** The steps a feeder has waded by `at` seconds of its own clock: whole steps to a cycle, each bout picked up and slowed. */
  const waded = (f: Feeder, at: number): number => {
    const g = f.gait;
    const cycle = Math.floor(at / f.period);
    const ph = at - cycle * f.period;
    return cycle * (g.a + g.b + g.c) + g.a * (ramp((ph - g.a0) / g.aLong) + ramp((ph - f.period - g.a0) / g.aLong)) + g.b * ramp((ph - g.b0) / g.bLong) + g.c * ramp((ph - g.c0) / g.cLong, 0.25);
  };
  /** The second a feeder is at its station in the shot that t is in: its own if that is in the shot, or the one the shot is staged for. */
  const stationed = (f: Feeder, t: number): number => {
    // A lens held on the wide shot must not move the animals to their next stations as world time crosses the cut.
    if (byWideLens() && t > establishing.to) return f.at >= establishing.from && f.at <= establishing.to ? f.at : establishing.key;
    for (const span of SPANS) {
      if (t >= span.from && t <= span.to) return f.at >= span.from && f.at <= span.to ? f.at : span.key;
    }
    return T0;
  };
  /**
   * Whether it wades in the shot whose stationed second is `key`. One that stands on a leg does not if that second has its leg down:
   * it stands the shot through as it stood when the key was approved.
   */
  const wades = (f: Feeder, key: number): boolean => {
    if (f.habit !== 1) return f.habit === 0;
    const at = key + f.offset;
    const ph = at - Math.floor(at / f.period) * f.period;
    return ph < Math.min(f.gait.c0 - 1.2, f.period - 2.9);
  };
  /** The whole steps it has waded before `key`, and the part of a step it is into at `key`, eased as the step is gone through. */
  const part = { whole: 0, into: 0 };
  const partAt = (f: Feeder, key: number): void => {
    const at = waded(f, key + f.offset);
    part.whole = Math.floor(at + 1e-6);
    part.into = surge(at - part.whole);
  };
  const shifted: Way = { x: 0, z: 0, yaw: 0, s0: 0, pieces: [], closed: false };
  /** No two prints alike: every place of a foot after the first two is a little ahead or behind and a little aside. */
  let nudging: Feeder | null = null;
  const printNudge = (n: number, o: [number, number]): void => {
    const f = nudging;
    const far = f === null || n === 0 || n === 1 ? 0 : 1;
    o[0] = far * (hash((f?.seed ?? 0) * 9.1, n * 1.7 + 70) - 0.5) * 0.22 * (f?.step ?? 0);
    o[1] = far * (hash((f?.seed ?? 0) * 7.3, n * 2.9 + 80) - 0.5) * 0.07 * (f?.size ?? 0);
  };

  // Same numbered prints as the stock gait for this one close step, surveyed before timing either leg.
  const feedingPrints = (() => {
    const f = feederHero;
    partAt(f, feedKey);
    const way = { ...f.way, s0: f.way.s0 + f.step * part.into };
    const s = f.step * (0.5 + surge(waded(f, feedKey + 0.77 + f.offset) - part.whole));
    const mark = 2 * Math.floor(s / (2 * f.step)) * f.step;
    const bearing = (2 * Math.round((s - f.step) / (2 * f.step)) + 1) * f.step;
    const print = (leg: number, at: number): Step => {
      const out = { x: 0, z: 0, yaw: 0, carry: 0, roll: 0 };
      footAt(way, leg, at, f.step, 0.13 * f.size, printNudge, out);
      return out;
    };
    nudging = f;
    return { old: print(0, mark), next: print(0, mark + 2 * f.step), bearing: print(1, bearing) };
  })();
  const feedSwing = { carry: 0, roll: 0 };
  const closeFeet = (f: Feeder, t: number, p: Pose): number => {
    if (f !== feederHero || !byFeedingLens()) return 0;
    const age = t - feedKey;
    const fit = feedingFootFit(age);
    if (fit === 0) return 0;
    feedingStep(age, feedSwing);
    const { old, next, bearing } = feedingPrints;
    tideStep(p.feet[0], feedSwing, old, next, f.size, ground, fit);
    tideStep(p.feet[1], bearing, bearing, bearing, f.size, ground, fit);
    return fit;
  };

  /** What one that stands does with its neck, each in its own time: turned, raised, put out. Held a second or so and changed. */
  const fidgetAt = (f: Feeder, t: number, out: [number, number, number]): void => {
    out[0] = 2 * heldAt(t, 1.1 + 0.8 * hash(f.seed, 81), f.seed + 0.17, 0.4) - 1;
    out[1] = 2 * heldAt(t, 1.6 + 0.9 * hash(f.seed, 83), f.seed + 0.29, 0.45) - 1;
    out[2] = 2 * heldAt(t, 1.3 + 0.7 * hash(f.seed, 85), f.seed + 0.41, 0.4) - 1;
  };
  const fid: [number, number, number] = [0, 0, 0];
  const fid0: [number, number, number] = [0, 0, 0];

  /** The body of one feeder at t into `p`: where its feet are, then its hips over them, then its head. Not for a runner. */
  const stand = (f: Feeder, t: number, p: Pose): void => {
    const size = f.size;
    const period = lp === null ? f.period : LOOP_SECONDS;
    const wideLife = t > T0 + 0.055 && byWideLens() && wideWalkers.has(f);
    const strideTime = wideLife ? wideStride(t, t - T0, f.seed) : t;
    const at = lp === null ? strideTime + f.offset : f.loopStart + LOOP_SECONDS * lp;
    const cycle = lp === null ? Math.floor(at / period) : 0;
    const ph = at - Math.floor(at / period) * period;
    const walker = lp !== null && f.round !== null;
    let way = f.way;
    let s = 0.5 * f.step;
    let up = 0;
    let shake = 0;
    let dipHead = 0;
    let span = period - 4.6;
    if (walker) {
      // Four steps, a stand with the head put down, four steps more, and a stand: each at its own time in the loop.
      way = f.round as Way;
      const long = 0.8 + 0.1 * hash(f.seed, 3);
      const u = ((((lp as number) - 0.03 - (0.97 - long) * hash(f.seed, 5)) % 1) + 1) % 1 / long;
      s += f.step * surge(4 * (ramp(u / 0.43) + ramp((u - 0.55) / 0.43)));
      dipHead = smooth(0.42, 0.47, u) * (1 - smooth(0.53, 0.57, u)) + smooth(0.985, 1.02, u) * (1 - smooth(1 / long - 0.06, 1 / long, u));
      span = 0;
    } else if (f.habit === 0) {
      // Probing, then the head comes up streaming, looks about, and goes back in: and while it is up the animal wades on a step or two.
      up = smooth(period - 3.4, period - 2.5, ph) * (1 - smooth(period - 0.75, period - 0.1, ph));
      shake = smooth(period - 0.5, period - 0.1, ph) + (1 - smooth(0, 0.7, ph));
    } else {
      span = period - 3;
    }
    // In the film it wades: step by step with the tuft in the pool, halts, wades on, and takes a step or two with its head up.
    let moving = 0;
    let brace = 0;
    const key = lp === null ? stationed(f, t) : 0;
    const wading = lp === null && wades(f, key);
    if (wading) {
      // It is at its station at the stationed second, part of the way through a step if it is wading then: its way is laid so.
      partAt(f, key);
      const gone = surge(waded(f, strideTime + f.offset) - part.whole);
      s += f.step * gone;
      shifted.x = way.x;
      shifted.z = way.z;
      shifted.yaw = way.yaw;
      shifted.pieces = way.pieces;
      shifted.s0 = way.s0 + f.step * part.into;
      way = shifted;
      const earlierStride = wideLife ? wideStride(t - 0.2, t - 0.2 - T0, f.seed) : t - 0.2;
      moving = clamp01(Math.abs(gone - surge(waded(f, earlierStride + f.offset) - part.whole)) * 5 * f.gait.each * 0.8);
      span = 0;
      // Before the neck goes down the weight goes back over the feet and the hips sink: it comes forward again as the tuft goes in.
      if (f.habit === 0) brace = ph > 0.5 * period ? smooth(period - 1.7, period - 0.85, ph) : 1 - smooth(-0.2, 0.75, ph);
    }
    // Only the late stride of the wide hero: neither the establishing key nor any card rider enters this path.
    const tideFit = wideLife && wading && f === wideHero ? smooth(1.69, 1.99, t - T0) : 0;

    // In the card loop one that feeds cannot wade away: it treads round its tuft, which stays in the pool where it is. A step or two to
    // one side, the near foot out and the other brought up to it, and later the same way back, each at its own time in the loop.
    let tread = 0;
    const treads = lp !== null && f.habit === 0 && !walker;
    const treadWay = hash(f.seed, 63) < 0.5 ? 1 : -1;
    const treadTurn = (0.4 + 0.14 * hash(f.seed, 67)) / HEAD_REST[0];
    if (treads) {
      const far = hash(f.seed, 65) < 0.55 ? 2 : 1;
      const each = far === 2 ? 0.95 + 0.25 * hash(f.seed, 69) : 1.2 + 0.5 * hash(f.seed, 69);
      const out = 0.2 + (far === 2 ? 0.9 : 2.2) * hash(f.seed, 71);
      const back = out + far * each + 0.5 + (LOOP_SECONDS - 0.9 - out - 2 * far * each) * hash(f.seed, 73);
      const q = LOOP_SECONDS * (lp as number);
      tread = far * (ramp((q - out) / (far * each)) - ramp((q - back) / (far * each)));
      span = 0;
    }

    // One that stands works its neck from the pose it has at the second it is staged for, which stays as it was.
    fid[0] = fid[1] = fid[2] = 0;
    if (f.habit === 1 && !walker) {
      fidgetAt(f, t, fid);
      const keep = lp;
      if (lp !== null) lp = 0;
      fidgetAt(f, key, fid0);
      lp = keep;
      for (let k = 0; k < 3; k++) fid[k] = 0.6 * ((fid[k] as number) - (fid0[k] as number));
    }
    // A foot rolls: the ankle comes up over the toes before they leave the ground, and the toes are up as it is set down.
    const rolls = walker ? 1 : moving;

    // The feet.
    let lift = 0;
    let left = 0;
    let right = 0;
    lean.off = 0;
    lean.dip = 0;
    let bed = 0;
    for (let leg = 0; leg < 2; leg++) {
      const foot = p.feet[leg] as Pose['feet'][number];
      nudging = f;
      footAt(way, leg, s, f.step, 0.13 * size, wading ? printNudge : noNudge, stood);
      if (treads) {
        // The foot on the side it goes to is put out through the first half of a tread, the other brought up through the second:
        // and on the way back the other goes first, as it must. Each stands at its own place on the round between.
        const n = Math.floor(tread);
        const u = tread - n;
        const leads = (treadWay === 1) === (leg === 0);
        const c = leads ? clamp01(u / 0.5) : clamp01((u - 0.5) / 0.5);
        const turned = f.yaw + treadWay * treadTurn * (n + c * c * (3 - 2 * c));
        const reach = HEAD_REST[0] * size;
        const fore = (leg === 0 ? -0.5 : 0.5) * f.step - reach;
        const side = (leg === 0 ? 1 : -1) * 0.13 * size;
        stood.x = f.x + Math.sin(f.yaw) * reach + Math.sin(turned) * fore - Math.cos(turned) * side;
        stood.z = f.z + Math.cos(f.yaw) * reach + Math.cos(turned) * fore + Math.sin(turned) * side;
        stood.yaw = turned;
        stood.carry = c;
        // The weight goes over the foot that stays down while the other is in the air.
        const air = Math.sin(Math.PI * c);
        lean.off += (leg === 0 ? -1 : 1) * 1.1 * air;
        lean.dip += 0.5 * air;
      }
      // Drawn up out of the pool toes hanging, swung through, and set down flat.
      const peel = rolls * (stood.carry > 0 ? (1 - stood.carry) ** 3 : Math.max(0, stood.roll));
      const toesUp = rolls * (stood.carry > 0 ? smooth(0.6, 1, stood.carry) : Math.max(0, -stood.roll));
      let raised = (wading ? 0.3 : 0.24) * size * Math.sin(Math.PI * stood.carry) + 0.11 * size * peel;
      let droop = 0.7 * Math.sin(Math.PI * stood.carry) + 0.36 * peel - 0.3 * toesUp;
      if (span > 0) {
        shuffle(f, leg, cycle, ph, span, span > 5 && lp === null ? 4 : 2, moved);
        stood.x += Math.sin(stood.yaw) * moved[0] - Math.cos(stood.yaw) * moved[1] * (leg === 0 ? 1 : -1);
        stood.z += Math.cos(stood.yaw) * moved[0] + Math.sin(stood.yaw) * moved[1] * (leg === 0 ? 1 : -1);
        raised += 0.2 * size * moved[2];
        droop += 0.6 * moved[2];
      }
      if (f.habit === 1 && !walker && leg === (hash(f.seed, 47) < 0.5 ? 0 : 1)) {
        // It stands on one leg, the other drawn up under it, and once in its cycle sets that down, shifts, and draws it up again:
        // in the film it wades on a few steps while that leg is down.
        const first = wading ? f.gait.c0 - 0.9 : period - 2.6;
        const down = smooth(first, first + 0.7, ph) * (1 - smooth(period - 0.9, period - 0.2, ph));
        const tucked = 1 - down;
        stood.x += Math.sin(stood.yaw) * 0.22 * size * tucked;
        stood.z += Math.cos(stood.yaw) * 0.22 * size * tucked;
        raised += (0.72 + 0.05 * wave(t, 0.7, f.seed * 13) + 0.05 * (fid[1] as number)) * size * tucked;
        droop += (0.9 + 0.3 * (fid[2] as number)) * tucked;
        lean.off += (leg === 0 ? -1 : 1) * 1.5 * tucked;
        lift = tucked;
      }
      const g = ground(stood.x, stood.z);
      foot.x = stood.x;
      foot.z = stood.z;
      foot.y = g + BONES.ankle * size + raised;
      foot.yaw = stood.yaw;
      foot.droop = droop;
      foot.pads = undefined;
      foot.padWeight = undefined;
      if (tideFit > 0) {
        // Retake the two print centres from the same way and the same indexed nudges used by the stride.
        // In stance there is one print; in carry the fractional n is strictly between consecutive prints.
        if (stood.carry > 0) {
          const n = Math.floor((s / f.step - leg) / 2);
          const mark = (2 * n + leg) * f.step;
          footAt(way, leg, mark, f.step, 0.13 * size, printNudge, printFrom);
          footAt(way, leg, mark + 2 * f.step, f.step, 0.13 * size, printNudge, printTo);
          raised = tideStep(foot, stood, printFrom, printTo, size, ground, tideFit);
        } else {
          raised = tideStep(foot, stood, stood, stood, size, ground, tideFit);
        }
      }
      bed += 0.5 * g;
      // A carried or peeling leg cannot bear the same mass as a planted one.
      if (leg === 0) left = 1 - smooth(0.025, 0.25, raised / size);
      else right = 1 - smooth(0.025, 0.25, raised / size);
    }

    // The hips: over the way, off towards the foot that bears the weight, and highest as they pass over it.
    wayAt(way, s, hips);
    if (treads) {
      const turned = f.yaw + treadWay * treadTurn * tread;
      const reach = HEAD_REST[0] * size;
      hips.x = f.x + Math.sin(f.yaw) * reach - Math.sin(turned) * reach;
      hips.z = f.z + Math.cos(f.yaw) * reach - Math.cos(turned) * reach;
      hips.yaw = turned;
    }
    const along = (Math.PI * s) / f.step;
    const striding = Math.abs(Math.sin(along));
    // Standing, it is never square on both feet: the weight goes slowly from one to the other, and the hips sink and tip as it goes.
    // Wading, the stride carries the weight and the slow sway of one that stands all but goes.
    const idle = (1 - 0.75 * moving) * (0.05 * wave(t, 0.83, f.seed * 5) + 0.016 * wave(t, 1.9, f.seed * 17) + 0.06 * wave(t, 3.1, f.seed * 11) * (0.5 + 0.5 * wave(t, 0.6, f.seed * 3)));
    const aside = size * ((0.05 + 0.035 * moving) * Math.cos(along) + 0.075 * lean.off + idle);
    const fore = size * (0.03 * wave(t, 0.61, f.seed * 23) + 0.05 * dipHead - 0.03 * up - 0.09 * brace);
    p.yaw = hips.yaw + 0.04 * wave(t, 0.47, f.seed * 29) - 0.05 * lean.off + 0.045 * moving * Math.sin(along) + 0.05 * (fid[0] as number);
    p.x = hips.x - Math.cos(hips.yaw) * aside + Math.sin(hips.yaw) * fore;
    p.z = hips.z + Math.sin(hips.yaw) * aside + Math.cos(hips.yaw) * fore;
    p.y = bed + size * (HIPS_HIGH + 0.035 * Math.cos(2 * along) - 0.05 * lean.dip - 0.02 * Math.abs(lean.off) - 0.3 * Math.abs(idle) + 0.012 * wave(t, 1.3, f.seed * 3) - 0.05 * brace);
    p.roll = -0.5 * ((0.05 + 0.03 * moving) * Math.cos(along) + 0.06 * lean.off) - 0.7 * idle + 0.01 * wave(t, 0.9, f.seed * 7);
    p.size = size;
    p.tone = 0.56 + 0.12 * f.seed;
    p.seed = f.seed;

    // The head.
    const reach = HEAD_REST[0] * size;
    const under = ground(p.x + Math.sin(p.yaw) * reach, p.z + Math.cos(p.yaw) * reach);
    p.floor = under;
    const low = (Math.max(under, LEVELS.pool - 0.15) - p.y) / size + TUFT_HIGH;
    if (f.habit === 0 && !walker) {
      // Down, the tuft works the pool: along, across, and dipped; up, the animal looks about.
      const work = 1 - up;
      // Wading, the tuft is swept across the way from side to side, once to two steps, and hangs back as each foot takes the weight.
      const dx = HEAD_REST[0] + 0.1 * wave(t, 1.7, f.seed * 20) + 0.06 * wave(t, 3.9, f.seed * 7) - 0.07 * moving * Math.cos(2 * along + 0.6);
      const dy = low + 0.07 * wave(t, 2.3, f.seed * 9) + 0.05 * wave(t, 5.1, f.seed * 4) - 0.1 * shake * work;
      const dz = (1 - 0.6 * moving) * (0.3 * wave(t, 1.1, f.seed * 31) + 0.1 * wave(t, 2.9, f.seed * 37)) + 0.34 * moving * Math.sin(along + f.seed * 6);
      const look = wave(t, 0.9, f.seed * 3);
      p.head[0] = dx + (1.4 + 0.1 * look + 0.06 * moving * Math.cos(2 * along) - dx) * up;
      p.head[1] = dy + (1.72 + 0.06 * wave(t, 1.4, f.seed * 11) - dy) * up;
      p.head[2] = dz + (0.35 * look - dz) * up;
      p.headPitch = -0.8 + 0.1 * wave(t, 2.3, f.seed * 9) + (0.7 + 0.1 * wave(t, 1.4, f.seed * 11)) * up;
      p.headYaw = 0.25 * wave(t, 1.1, f.seed * 31) * work + 0.6 * look * up;
      p.pitch = 0.07 * work - 0.03 * up + 0.015 * wave(t, 1.7, f.seed * 20) - 0.05 * brace + 0.018 * moving * Math.cos(2 * along + 0.8);
      p.sail = 0.04 + 0.05 * up + 0.03 * wave(t, 0.37, f.seed * 41) + 0.03 * moving * Math.cos(2 * along + 1.2);
      p.shake = 0.5 * shake;
    } else {
      // Head up at half its height: it looks about, and in bouts shakes its tuft dry. A walker nods to its stride and puts its head down where it stands.
      const bout = walker ? 0 : smooth(0.52, 0.66, heldAt(t, 2.6, f.seed));
      const look = wave(t, 0.5, f.seed * 11);
      const nod = 0.06 * Math.cos(2 * along) * (walker ? striding : moving);
      const hx = 1.95 + 0.08 * look + nod + 0.1 * (fid[2] as number);
      const hy = 0.9 + 0.1 * wave(t, 0.8, f.seed * 7) + 0.06 * wave(t, 0.31, f.seed * 3) + 0.03 * bout * wave(t, 15, 0) + 0.14 * (fid[1] as number);
      const hz = 0.3 * look + 0.1 * bout * wave(t, 17, f.seed * 5) + 0.4 * (fid[0] as number);
      p.head[0] = hx + (HEAD_REST[0] - hx) * dipHead;
      p.head[1] = hy + (low - hy) * dipHead;
      p.head[2] = hz * (1 - dipHead);
      p.headPitch = -0.25 + 0.1 * wave(t, 0.8, f.seed * 7) - 0.5 * dipHead + 0.15 * bout * wave(t, 15, 0) + 0.18 * (fid[1] as number);
      p.headYaw = 0.45 * look * (1 - dipHead) + 0.3 * bout * wave(t, 17, f.seed * 5) + 0.5 * (fid[0] as number);
      p.pitch = 0.02 + 0.05 * dipHead + 0.012 * wave(t, 1.1, f.seed * 20) - 0.03 * lift;
      p.sail = 0.05 + 0.04 * wave(t, 0.43, f.seed * 41) + 0.1 * bout + 0.03 * moving * Math.cos(2 * along + 1.2);
      p.shake = bout;
      shake = bout;
    }
    p.clock = lp === null ? t : T0 + LOOP_SECONDS * lp;
    p.beat = lp === null ? 0 : TAU / LOOP_SECONDS;
    p.open[0] = p.open[1] = 0;
    tuft.wet = f.habit === 0 && !walker ? 1 - smooth(0.02, 0.3, up) : dipHead;
    tuft.shake = shake;
    if (wideLife) {
      const age = t - T0;
      const watch = f === wideHero ? smooth(2.35, 3.08, age) * (1 - smooth(3.55, 4.65, age))
        : f === wideNear ? 0.78 * smooth(0.77, 1.27, age) * (1 - smooth(1.58, 2.32, age)) : 0;
      p.neck = 1;
      wideWeight(p, age, moving, left, right, watch);
      if (tideFit > 0) tideReach(p, tideFit);
      tuft.wet *= 1 - 0.92 * smooth(0.14, 0.66, watch);
    }
    if (byFeedingLens()) {
      // The water queries use the same neck length as the visible mesh. Elsewhere the accepted staging keeps its old resolution.
      p.neck = f === feederMiddle ? 0.86 : 1;
      if (f === feederHero || f === feederMiddle) weightFeed(p, t - feedKey, f === feederHero, left, right);
    }
  };

  /** `stand` a little earlier: in the loop, earlier in the loop. */
  const Q: Pose = pose();
  const standEarlier = (f: Feeder, t: number, by: number, p: Pose): void => {
    const keep = lp;
    if (lp !== null) lp = (((lp - by / LOOP_SECONDS) % 1) + 1) % 1;
    stand(f, t - by, p);
    lp = keep;
  };

  /** A runner at t: it is at its station at its own second and runs straight through it, each foot on its own place of the ground. */
  const runs = (f: Feeder, t: number, p: Pose): void => {
    const size = f.size;
    const step = RUN_STEP * size;
    const s = RUN_SPEED * (t - f.at) + 0.5 * step;
    const along = (Math.PI * s) / step;
    let bed = 0;
    for (let leg = 0; leg < 2; leg++) {
      const foot = p.feet[leg] as Pose['feet'][number];
      footAt(f.way, leg, s, step, 0.1 * size, noNudge, stood);
      const g = ground(stood.x, stood.z);
      const swing = Math.sin(Math.PI * stood.carry);
      foot.pads = undefined;
      foot.padWeight = undefined;
      foot.x = stood.x;
      foot.z = stood.z;
      foot.y = g + BONES.ankle * size + 0.5 * size * swing;
      foot.yaw = stood.yaw;
      foot.droop = 1.1 * swing;
      bed += 0.5 * g;
    }
    wayAt(f.way, s, hips);
    // Over each foot in turn it rides up; between them it is low and thrown forward.
    p.x = hips.x - Math.cos(hips.yaw) * 0.04 * size * Math.cos(along);
    p.z = hips.z + Math.sin(hips.yaw) * 0.04 * size * Math.cos(along);
    p.y = bed + size * (HIPS_HIGH - 0.16 + 0.1 * Math.cos(2 * along));
    p.yaw = hips.yaw + 0.05 * Math.cos(along);
    p.roll = -0.05 * Math.cos(along);
    p.pitch = 0.16 + 0.04 * Math.cos(2 * along + 0.8);
    p.size = size;
    p.tone = 0.56 + 0.12 * f.seed;
    p.seed = f.seed;
    p.head[0] = 2.05 + 0.07 * Math.cos(2 * along + 0.5);
    p.head[1] = 0.62 + 0.07 * Math.cos(2 * along + 1.1);
    p.head[2] = 0.08 * Math.cos(along);
    p.headPitch = -0.12 + 0.08 * Math.cos(2 * along + 1.1);
    p.headYaw = 0.1 * Math.cos(along);
    p.floor = bed;
    p.sail = 0.24 + 0.16 * Math.sin((t - f.at) * 13 + f.seed * 9);
    p.shake = 0.25;
    p.clock = t;
    p.beat = 0;
    p.open[0] = p.open[1] = 0;
    if (byFeedingLens()) p.neck = f === feeders[third] ? 1.14 : 1;
  };

  /** One feeder at t: its body into `P`, its tuft into `tuft`. */
  const feederAt = (f: Feeder, t: number): void => {
    tuft.here = Math.abs((lp === null ? t : T0) - f.at) <= f.span || (f === wideRunner && t > establishing.to && byWideLens());
    if (f.habit === 2) {
      if (lp === null) {
        runs(f, t - 0.12, Q);
        const was = headInPlace(Q);
        runs(f, t, P);
        const head = headInPlace(P);
        P.trail[0] = Math.max(-0.6, Math.min(0.6, (was[0] - head[0]) * 1.2)) * f.size;
        P.trail[1] = 0.1 * f.size;
        P.trail[2] = Math.max(-0.6, Math.min(0.6, (was[2] - head[2]) * 1.2)) * f.size;
      } else {
        // In the loop it cannot run off: it stands where the key has it, shifts its feet, and beats its sails half open in the pool.
        stand(f, t, P);
        P.sail += 0.16 + 0.12 * Math.sin(8 * TAU * lp + f.seed * 9);
      }
      const stride = (Math.PI * RUN_SPEED * (lp === null ? t - f.at : T0 - f.at)) / (RUN_STEP * f.size) + (lp === null ? 0 : 0.55 * Math.sin(3 * TAU * lp));
      fig.x = P.x;
      fig.z = P.z;
      tuft.wet = 0;
      tuft.shake = Math.abs(Math.cos(stride));
      tuft.x = P.x;
      tuft.y = P.y;
      tuft.z = P.z;
      return;
    }
    // The strands trail after the head: where it was a moment ago.
    standEarlier(f, t, 0.12, Q);
    const was = headInPlace(Q);
    stand(f, t, P);
    const head = headInPlace(P);
    const k = 1.6;
    P.trail[0] = Math.max(-0.5, Math.min(0.5, (was[0] - head[0]) * k)) * f.size;
    P.trail[1] = Math.max(-0.1, Math.min(0.3, (was[1] - head[1]) * k * 0.5)) * f.size;
    P.trail[2] = Math.max(-0.5, Math.min(0.5, (was[2] - head[2]) * k)) * f.size;
    tuft.x = head[0];
    tuft.z = head[2];
    tuft.y = Math.max(LEVELS.pool + 0.02, head[1] - 0.95 * f.size);
    tuft.dx = (head[0] - was[0]) / 0.12;
    tuft.dz = (head[2] - was[2]) / 0.12;
    tuft.reach = head[1] - LEVELS.pool;
    if (byFeedingLens()) {
      const depth = LEVELS.pool - ground(head[0], head[2]);
      tuft.wet *= smooth(-0.02, 0.025, depth) * (1 - smooth(0.05, 0.18, head[1] - TUFT_HIGH * f.size - LEVELS.pool));
    }
  };

  // The pools ring the legs of the feeders nearest the feeding camera.
  const ringed = feeders
    .map((f, i) => ({ i, d: Math.hypot(f.x - feedEye[0], f.z - feedEye[2] + 20) + (f.habit === 2 ? 1e6 : 0) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 8)
    .map((e) => e.i);
  RING_SOURCE.at = (seconds: number, out: Ring[]): void => {
    lp = loopPhase();
    let n = 0;
    for (const i of ringed) {
      const f = feeders[i] as Feeder;
      feederAt(f, seconds);
      closeFeet(f, seconds, P);
      for (let leg = 0; leg < 2; leg++) {
        const foot = P.feet[leg] as Pose['feet'][number];
        const ring = out[n++];
        // A foot lifted clear of the pool rings nothing.
        const inWater = foot.y - BONES.ankle * f.size < LEVELS.pool ? 1 : 0;
        if (ring) Object.assign(ring, { x: foot.x, z: foot.z, phase: f.seed * 20 + leg * 4.2, strength: 0.3 * inWater, stand: undefined });
      }
      const ring = out[n++];
      if (ring) Object.assign(ring, { x: tuft.x, z: tuft.z, phase: f.seed * 31, strength: 0.75 * tuft.wet, stand: undefined });
    }
  };

  // What breaks the water, for whoever draws its answer: the feet and the tuft of every wader, nearest the feeding lens first.
  {
    const order = feeders
      .map((f, i) => ({ i, d: Math.hypot(f.x - feedEye[0], f.z - feedEye[2]) }))
      .filter((e) => (feeders[e.i] as Feeder).habit !== 2)
      .sort((a, b) => a.d - b.d)
      .map((e) => e.i);
    const R: Pose = pose();
    const BACK = 0.1;
    const LOOKS = 15;
    // For foot 0, foot 1 and the tuft: is it in the water, and where.
    const now = [false, false, false];
    const then = [false, false, false];
    const spot: [number, number][] = [[0, 0], [0, 0], [0, 0]];
    const old: [number, number][] = [[0, 0], [0, 0], [0, 0]];
    const look = (f: Feeder, seconds: number, by: number, wet: boolean[], where: [number, number][]): void => {
      standEarlier(f, seconds, by, R);
      closeFeet(f, seconds - by, R);
      for (let leg = 0; leg < 2; leg++) {
        const foot = R.feet[leg] as Pose['feet'][number];
        wet[leg] = foot.y - BONES.ankle * f.size < LEVELS.pool - 0.005;
        (where[leg] as [number, number])[0] = foot.x;
        (where[leg] as [number, number])[1] = foot.z;
      }
      const head = headInPlace(R);
      wet[2] = head[1] - TUFT_HIGH * f.size < LEVELS.pool - 0.005 && R.floor < LEVELS.pool;
      (where[2] as [number, number])[0] = head[0];
      (where[2] as [number, number])[1] = head[2];
    };
    CONTACTS.at = (seconds: number, out: Contact[]): number => {
      lp = loopPhase();
      let n = 0;
      for (const i of order) {
        if (n + 3 > Math.min(out.length, MAX_CONTACTS)) break;
        const f = feeders[i] as Feeder;
        look(f, seconds, BACK, then, old);
        look(f, seconds, 0, now, spot);
        const first = n;
        for (let k = 0; k < 3; k++) {
          const c = out[n++] as Contact;
          const at = spot[k] as [number, number];
          const was = old[k] as [number, number];
          c.x = at[0];
          c.z = at[1];
          c.kind = k === 2 ? 1 : 0;
          c.wide = (k === 2 ? 0.34 : 0.07) * f.size;
          c.speed = Math.hypot(at[0] - was[0], at[1] - was[1]) / BACK;
          c.since = now[k] ? 1.5 : -1;
          c.out = now[k] ? -1 : -1;
        }
        // When each last went in or came out: looked for back through a second and a half.
        const found = [false, false, false];
        for (let b = 1; b <= LOOKS && !(found[0] && found[1] && found[2]); b++) {
          look(f, seconds, b * BACK, then, old);
          for (let k = 0; k < 3; k++) {
            if (found[k] || then[k] === now[k]) continue;
            found[k] = true;
            const c = out[first + k] as Contact;
            if (now[k]) c.since = (b - 0.5) * BACK;
            else c.out = (b - 0.5) * BACK;
          }
        }
      }
      return n;
    };
  }

  // ---- The colony ----
  interface Sitter {
    x: number;
    y: number;
    z: number;
    yaw: number;
    size: number;
    seed: number;
    stands: boolean;
    /** One of a clump: it sits low by its neighbour. */
    low?: boolean;
  }
  const colonyEye = resolve(shots['ribs-03'] as (typeof shots)[string], 0.5, shotById('ribs-03').first).position;
  const facing = Math.atan2(COLONY.side[1], COLONY.side[0]);
  const colonyPose = resolve(shots['ribs-03'] as (typeof shots)[string], 0.5, shotById('ribs-03').first);
  const colonyLens = new THREE.PerspectiveCamera(colonyPose.fov, 16 / 9, 0.5, 5000);
  colonyLens.position.set(...colonyPose.position);
  colonyLens.lookAt(...colonyPose.aim);
  colonyLens.updateMatrixWorld();
  colonyLens.updateProjectionMatrix();
  const seen = new THREE.Vector3();
  const sitters: (Sitter & { d: number })[] = [];
  const founders: [number, number][] = [];
  // Each on its own piece of ledge, alone or two together, with bare rock, lichen and white between: animals to be read one by one.
  const taken: [number, number][] = [];
  for (let tries = 0; sitters.length < COLONISTS && tries < 6000; tries++) {
    const tier = scatter.range(LEVELS.tide + 2, COLONY.top - 6);
    // Four in five sit where the colony's own shot looks, on the ledges that face its lens; the rest anywhere on the weather side.
    const forLens = sitters.length < COLONISTS * 0.8;
    const a0 = forLens ? scatter.range(0, Math.PI * 2) : facing + scatter.normal() * 0.8;
    const [r0, y0] = COLONY.perch(a0, tier, 0.5);
    seen.set(COLONY.x + Math.cos(a0) * r0, y0 + 1.5, COLONY.z + Math.sin(a0) * r0);
    const toward = (colonyEye[0] - seen.x) * Math.cos(a0) + (colonyEye[2] - seen.z) * Math.sin(a0);
    const far = Math.hypot(colonyEye[0] - seen.x, colonyEye[2] - seen.z);
    seen.project(colonyLens);
    const inFrame = Math.abs(seen.x) < 1.1 && Math.abs(seen.y) < 1.1 && seen.z < 1;
    if (forLens && !(toward > 0.2 * far && Math.abs(seen.x) < 0.95 && seen.y > -0.92 && seen.y < 0.85 && seen.z < 1)) continue;
    if (inFrame) {
      // No two knots within a fifth of the frame of each other: whole faces of the cliff stay bare.
      if (taken.some((t) => Math.hypot((t[0] - seen.x) * 1.78, t[1] - seen.y) < 0.58)) continue;
      taken.push([seen.x, seen.y]);
    }
    const knot = scatter.next() < 0.22 ? 2 : 1;
    let along = 0;
    for (let k = 0; k < knot && sitters.length < COLONISTS; k++) {
      const size = scatter.range(0.7, 1.3) * GROW;
      const a = a0 + along / COLONY.radiusAt(tier);
      const [r, perchY] = COLONY.perch(a, tier, scatter.range(0.45, 0.9));
      along += scatter.range(1.6, 2.4) * size;
      const x = COLONY.x + Math.cos(a) * r;
      const z = COLONY.z + Math.sin(a) * r;
      const stands = scatter.next() < 0.22;
      // A sheet reads only from its side: each stands across the colony lens's line of sight, a little turned.
      const across = Math.atan2(z - colonyEye[2], -(x - colonyEye[0])) + scatter.range(-0.85, 0.85);
      sitters.push({ x, y: perchY, z, yaw: across, size, seed: scatter.next(), stands, d: Math.hypot(x - colonyEye[0], perchY - colonyEye[1], z - colonyEye[2]) });
      founders.push([a, tier]);
    }
  }
  // A rookery: round each of those, more sit low on the same ledge, shoulder to shoulder, so that the rock carries clumps and bare faces between.
  const nests = ctx.rng('kite-wings-nests');
  for (let j = 0; j < founders.length && sitters.length < ROOKERY; j++) {
    const [a0, tier] = founders[j] as [number, number];
    const more = 1 + Math.floor(nests.next() * 3.4);
    let left = 0;
    let right = 0;
    for (let k = 0; k < more && sitters.length < ROOKERY; k++) {
      const size = nests.range(0.62, 1.05) * GROW;
      const gap = nests.range(1.45, 2.2) * size;
      const a = a0 + (k % 2 === 0 ? (right += gap) : -(left += gap)) / COLONY.radiusAt(tier);
      const [r, perchY] = COLONY.perch(a, tier + nests.range(-0.5, 0.5), nests.range(0.4, 0.9));
      const x = COLONY.x + Math.cos(a) * r;
      const z = COLONY.z + Math.sin(a) * r;
      const across = Math.atan2(z - colonyEye[2], -(x - colonyEye[0])) + nests.range(-0.85, 0.85);
      sitters.push({ x, y: perchY, z, yaw: across, size, seed: nests.next(), stands: false, low: true, d: Math.hypot(x - colonyEye[0], perchY - colonyEye[1], z - colonyEye[2]) + 1000 });
    }
  }
  sitters.sort((a, b) => a.d - b.d);
  const perchedSheet = figureMaterials(ctx, PERCHED, LEVELS.pool, 0.86);
  const colonyFigures = new Figures(perchedSheet, ROOKERY, { shade: true });

  // The colony's own shot: those nearest its lens are bodies that sit, lie and stand on the ledge's own rows.
  const colonySpan = shotSpan('ribs-03');
  const ledges = ctx.parts.byId('ribs/ledges')?.objects[0];
  const contactRock = ledges instanceof THREE.Mesh ? rockTop(ledges.geometry, COLONY.x, COLONY.z) : null;
  /** The top of the rock under a place of the crag, looked for from `from` down: the mesh's own rows. */
  const ledgeUnder = (x: number, z: number, from: number): number => {
    const angle = Math.atan2(z - COLONY.z, x - COLONY.x);
    const out = Math.hypot(x - COLONY.x, z - COLONY.z);
    for (let j = Math.round((from + 0.9) / CRAG.row); j * CRAG.row > from - 3; j--) if (COLONY.cragAt(angle, j * CRAG.row) >= out) return j * CRAG.row;
    return from - 3;
  };
  const roostOrder = sitters.map((s, i) => ({ i, d: s.d % 1000 })).sort((a, b) => a.d - b.d).slice(0, ROOSTING);
  const seated = (sx: number, sy: number, sz: number, size: number, seed: number, stance: Stance): Roosting | null => {
    const k = (seed * 977) % 1;
    // Staged for the colony's lens: it stands side on to it, one way or the other, turned up to a third of a quarter toward it or away.
    // One that stands breast on to the lens is a pale post.
    const toEye = Math.atan2(colonyEye[0] - sx, colonyEye[2] - sz);
    const way = Math.floor(seed * 1000) % 2 === 1 ? 1 : -1;
    const turned = toEye + way * (Math.PI / 2 + 1.1 * (((seed * 331) % 1) - 0.5));
    const fx = Math.sin(turned);
    const fz = Math.cos(turned);
    const yaw = Math.atan2(fx, fz);
    const seat = SEAT[stance] as (typeof SEAT)[number];
    if (!contactRock) return null;
    const r = Math.hypot(sx - COLONY.x, sz - COLONY.z) || 1;
    const rx = (sx - COLONY.x) / r;
    const rz = (sz - COLONY.z) / r;
    const toes: [number, number] = [yaw - 0.22 + 0.5 * (((seed * 17.31) % 1) - 0.5), yaw + 0.22 + 0.5 * (((seed * 17.31) % 1) - 0.5)];
    // Search only this ledge. A shallower/pigeon stance or a tiny radial correction beats
    // making an unsupported ankle at hip height, which made the old roosts look pinned on.
    for (const [radial, along] of [[0, 0], [-0.19, 0], [0.18, 0], [-0.35, 0], [0.34, 0], [-0.49, 0], [-0.15, 0.38], [-0.15, -0.38], [0.20, 0.4], [0.20, -0.4]] as const) {
      const x = sx + size * (rx * radial - rz * along);
      const z = sz + size * (rz * radial + rx * along);
      const y = contactRock(x, z, sy + 0.44, 1.02);
      if (y === null || Math.abs(y - sy) > 0.52 || !apart(x, y, z, size)) continue;
      const placeFoot = (leg: 0 | 1): RockFoot | null => {
        const left = (leg === 0 ? 1 : -1) * (0.152 + 0.070 * k) * size;
        const ahead = (seat.ahead + (stance === 2 ? (leg === 0 ? 0.21 : -0.18) : 0.16 * (leg === 0 ? k : 1 - k))) * size;
        for (const part of [1, 0.73, 0.44, 0.26, 0.05, -0.17]) {
          const foot = rockFoot(contactRock, x + fx * ahead * part - fz * left, z + fz * ahead * part + fx * left, y, toes[leg], size);
          if (foot) return foot;
        }
        return null;
      };
      const a = placeFoot(0);
      const b = placeFoot(1);
      if (a && b) return { x, y, z, yaw, size, seed, stance, feet: [a, b], toes };
    }
    return null;
  };
  // No two stand in one another: where the sheets were set close as a clump, one body takes the place of both.
  const apart = (x: number, y: number, z: number, size: number): boolean => !roosts.some((o) => Math.hypot(o.x - x, o.z - z) < 1.3 * (o.size + size) + 0.3 && Math.abs(o.y - y) < 1.9);
  const roosts: Roosting[] = [];
  const roosting = new Set<number>();
  for (const { i } of roostOrder) {
    const s = sitters[i] as Sitter;
    const k = (s.seed * 977) % 1;
    const size = s.size * (LARGE.includes(i) ? 0.7 : 0.42 + 0.3 * ((s.seed * 389) % 1));
    if (!apart(s.x, s.y, s.z, size)) {
      roosting.add(i);
      continue;
    }
    // Most stand hunched with the neck arched over; some are down on the ledge with the neck up; a few stand tall with their sails part open.
    const stance: Stance = LARGE.includes(i) ? (i % 2 === 0 ? 2 : 0) : k < 0.32 ? 0 : k < 0.86 ? 1 : 2;
    const found = seated(s.x, s.y, s.z, size, s.seed, stance);
    if (found) {
      roosting.add(i);
      roosts.push(found);
    }
  }
  // The ledges nearest the colony's lens are packed: beside each sitter others stand, and on the ledges over it and under it, and beside
  // those in their turn.
  for (let j = 0; j < roosts.length && roosts.length < ROOSTING + MATES; j++) {
    const by = roosts[j] as Roosting;
    if (Math.hypot(by.x - colonyEye[0], by.y - colonyEye[1], by.z - colonyEye[2]) > 90) continue;
    const angle = Math.atan2(by.z - COLONY.z, by.x - COLONY.x);
    const reach = Math.hypot(by.x - COLONY.x, by.z - COLONY.z);
    for (let n = 0; n < 6 && roosts.length < ROOSTING + MATES; n++) {
      const seed = (by.seed * 7.13 + 0.37 * (n + 1)) % 1;
      const size = by.size * (0.55 + 0.6 * ((seed * 53) % 1)) * (by.size > 1.5 ? 0.8 : 1);
      const stance: Stance = (seed * 977) % 1 < 0.32 ? 0 : (seed * 977) % 1 < 0.86 ? 1 : 2;
      // Along the crag one way or the other, on its own ledge or one a step or two up or down: at the ledge's edge, where the lens under
      // it sees it whole, and only where the ledge is deep enough to stand on and open over it.
      const along = (n % 2 === 0 ? 1 : -1) * (1.3 * (by.size + size) + 0.35 + 1.6 * ((seed * 211) % 1) * by.size);
      const lift = ([0, 0, 1.5, -1.3, 2.9, -2.5][n] as number) + 0.8 * (((seed * 311) % 1) - 0.5);
      const a2 = angle + along / Math.max(reach, 1);
      const row0 = Math.round((by.y + lift) / CRAG.row);
      for (const dj of [0, 1, -1, 2, -2, 3, -3]) {
        const y = (row0 + dj) * CRAG.row;
        const edge = COLONY.cragAt(a2, y);
        const r = edge - 0.3 * size;
        let open = true;
        for (let k = 1; k <= 5 && open; k++) open = COLONY.cragAt(a2, y + k * CRAG.row) < r - 0.15 * size;
        if (!open) continue;
        const x = COLONY.x + Math.cos(a2) * r;
        const z = COLONY.z + Math.sin(a2) * r;
        const found = seated(x, y, z, size, seed, stance);
        if (found) roosts.push(found);
        break;
      }
    }
  }
  // Each that is down sits in a mat of weed, and most that stand have one under them.
  const mats = nestMats(
    ctx,
    roosts
      .filter((r) => r.stance !== 2 || (r.seed * 613) % 1 < 0.6)
      // Only where the ledge is deep enough to hold one: a mat that hangs off a narrow step is a dark rag on the face.
      .filter((r) => {
        const out = Math.atan2(r.z - COLONY.z, r.x - COLONY.x);
        return Math.abs(ledgeUnder(r.x + Math.cos(out) * 0.75 * r.size, r.z + Math.sin(out) * 0.75 * r.size, r.y) - r.y) < 0.16;
      })
      .map((r) => ({ x: r.x + Math.sin(r.yaw) * 0.38 * r.size, y: r.y, z: r.z + Math.cos(r.yaw) * 0.38 * r.size, size: r.size * (r.stance === 1 ? 1.15 : 1), seed: r.seed })),
    ledgeUnder,
  );
  const roostMaterials = bodyMaterials(ctx, LEVELS.pool, 0.3, 'feeder-a', undefined, 0.12);
  roostMaterials.body.defines = { ...roostMaterials.body.defines, PERCH_DETAIL: 1 };
  const roostBodies = new Bodies(roostMaterials, ROOSTING + MATES);
  // Detail is assigned from the surveyed key, not from the moving camera or per-sample time.
  const closeRoosts = roosts.map((site, i) => ({
    detail: 1 - smooth(28, 49, Math.hypot(site.x - colonyEye[0], site.y - colonyEye[1], site.z - colonyEye[2])),
    open: smooth(0.36, 0.72, hash(i, 324)),
    pitch: 0.17 + 0.11 * hash(i, 325),
    side: hash(i, 326) < 0.5 ? 0 : 1,
  }));
  const closePads = roosts.map((site, i) =>
    contactRock && (closeRoosts[i]?.detail ?? 0) > 0.5
      ? site.feet.map((ankle, leg) => rockPads(contactRock, ankle, site.toes[leg] as number, site.size))
      : null,
  );
  const roostContacts = perchContacts(roosts, contactRock);
  const sheetFloor = sitters.map((s) => contactRock?.(s.x, s.z, s.y + 0.40, 0.9) ?? s.y);
  const R: Pose = pose();
  /** Which of the six a sitter is: most sit hunched or crouched, some stand, a few hold a sail out or both open. */
  const cellOf = (s: Sitter, rank: number): number => {
    // The nearest to the colony's lens stand with their sails part open.
    if (LARGE.includes(rank)) return rank % 2 === 0 ? 3 : 2;
    const k = (s.seed * 977) % 1;
    if (s.low) return k < 0.4 ? 5 : k < 0.7 ? 0 : k < 0.86 ? 4 : 1;
    return k < 0.24 ? 5 : k < 0.44 ? 0 : k < 0.57 ? 4 : k < 0.7 ? 1 : k < 0.86 ? 2 : 3;
  };
  const sitterAt = (s: Sitter, rank: number, t: number, onLedge: boolean): void => {
    Object.assign(fig, placed());
    const cell = cellOf(s, rank);
    fig.cell = cell;
    fig.size = s.size * (LARGE.includes(rank) ? 0.8 : 0.6);
    // No two rows alike: half of them stand the other way round on their ledge.
    fig.turn = s.yaw + (Math.floor(s.seed * 1000) % 2 === 1 ? Math.PI : 0);
    // Never still: it shifts its weight along the ledge, rocks, and works its neck, each in its own time.
    const shift = 0.14 * s.size * wave(t, 0.45 + 0.4 * s.seed, s.seed * 23);
    fig.x = s.x + Math.sin(s.yaw) * shift;
    fig.z = s.z + Math.cos(s.yaw) * shift;
    fig.y = s.y - 0.04;
    fig.sway = 0.035 * wave(t, 0.9 + 0.8 * s.seed, s.seed * 50);
    const look = heldAt(t, 1.6 + 2.2 * s.seed, s.seed, 0.3);
    fig.limbs[0] = (s.seed - 0.5) * 0.7 + (look - 0.5) * 0.6 + 0.06 * wave(t, 1.7 + 1.2 * s.seed, s.seed * 31);
    // A sail held out is flicked and beaten at a neighbour now and then.
    const row = smooth(0.55, 0.75, heldAt(t, 2.3, s.seed + 0.6, 0.3));
    fig.limbs[1] = (cell === 3 ? -1 : 1) * (0.1 * wave(t, 1.9, s.seed * 17) + row * 0.3 * wave(t, 9, s.seed * 9));
    fig.limbs[2] = 0.1 * wave(t, 1.7, s.seed * 12) + row * 0.3 * wave(t, 9, s.seed * 9, 0.5);
    if (onLedge) {
      // Far LOD: shear above the pivot while the foot remains at its own rock contact.
      const time = t - colonySpan.from;
      const sign = (s.seed * 51) % 1 < 0.5 ? 1 : -1;
      fig.x = s.x;
      fig.z = s.z;
      fig.y = (sheetFloor[rank] as number) - 0.014;
      fig.sway += sign * (0.14 + 0.08 * s.seed) * perchAction(time, s.seed);
      fig.limbs[0] += sign * 0.33 * perchAction(time, s.seed, 0.12);
      fig.limbs[1] = 0.55 * fig.limbs[1] - sign * 0.36 * perchAction(time, s.seed, 0.17);
      fig.limbs[2] = 0.55 * fig.limbs[2] + sign * 0.21 * perchAction(time, s.seed, 0.31);
    }
    // Weathered each to its own grey, and one in three in the shade of the rock over it.
    fig.tone = 0.74 + 0.36 * ((s.seed * 13.7) % 1);
    fig.shade = (s.seed * 7.3) % 1 < 0.3 ? 0.4 + 0.25 * ((s.seed * 3.1) % 1) : 0;
    // Those of a clump lay no shade of their own on the rock (below zero tells the sheet so): shades laid one over another are a black blot.
    // In the film none lays it: it is drawn on whatever stands nearer than the sheet, and was a dark blot on the rock in front.
    if (s.low || lp === null) fig.shade = -1 - fig.shade;
  };

  // ---- The flock in the air ----
  interface Flier {
    cx: number;
    cz: number;
    radius: number;
    y: number;
    rate: number;
    phase: number;
    squash: number;
    size: number;
    seed: number;
    dark: number;
  }
  const homes = ['R1', 'R1', 'R1', 'R2', 'L2', 'L1', 'L3', 'R3', 'OL', 'OR'];
  const fliers: Flier[] = [];
  const flierPlace = (f: Flier, t: number, out: Spot): void => {
    const a = f.phase + f.rate * t;
    out.x = f.cx + Math.cos(a) * f.radius;
    out.y = f.y + 9 * Math.sin(a * 2.3 + f.phase);
    out.z = f.cz + Math.sin(a) * f.radius * f.squash;
    const way = Math.sign(f.rate);
    out.yaw = Math.atan2(-Math.sin(a) * way, Math.cos(a) * f.squash * way);
    out.roll = -way * 0.32;
  };
  // A built animal is a shape against the sky and never more: none comes within this of a lens.
  const probe: Spot = { x: 0, y: 0, z: 0, yaw: 0, roll: 0 };
  const clearOfLenses = (f: Flier, clear = CLEAR): void => {
    for (let tries = 0; tries < 24; tries++) {
      const hit = eyes.some((e) => {
        flierPlace(f, e.t, probe);
        return Math.hypot(probe.x - e.at[0], probe.y - e.at[1], probe.z - e.at[2]) < clear;
      });
      if (!hit) return;
      f.phase += 0.7;
      if (tries % 6 === 5) f.y += 12;
    }
    f.size = 0;
  };
  for (let i = 0; i < FLIERS_N + SPECKS; i++) {
    const rib = ribByName(homes[scatter.int(homes.length)] as string);
    const low = i < LOW;
    if (i >= FLIERS_N) {
      // The specks: the crowd that wheels tight round the head of every blade, and thickest over the colony.
      const colony = scatter.next() < 0.07;
      const top = RIBS[scatter.int(RIBS.length)] as (typeof RIBS)[number];
      // Round the head of the blade itself: the blade's own middle line, near its top.
      const high = top.height * (1 - 0.3 * scatter.next() ** 2);
      const head = surface(top, partAtHeight(top, high), 0, 0, 0);
      const radius = colony ? scatter.range(110, 260) : 12 + 90 * scatter.next() ** 2;
      fliers.push({
        cx: colony ? COLONY.x + scatter.range(-20, 20) : head.x + scatter.range(-12, 12),
        cz: colony ? COLONY.z + scatter.range(-20, 20) : head.z + scatter.range(-12, 12),
        radius,
        y: colony ? scatter.range(COLONY.top - 10, COLONY.top + 120) : high + scatter.range(-25, 35),
        rate: ((scatter.next() < 0.5 ? 1 : -1) * scatter.range(11, 17)) / radius,
        phase: scatter.range(0, Math.PI * 2),
        squash: scatter.range(0.55, 1),
        size: scatter.range(0.9, 1.2) * GROW,
        seed: scatter.next(),
        dark: colony ? -0.7 : 0.7,
      });
      clearOfLenses(fliers[fliers.length - 1] as Flier, colony ? 110 : CLEAR);
      continue;
    }
    const radius = low ? scatter.range(120, 200) : 50 + 190 * scatter.next() ** 2;
    const up = low ? scatter.range(38, 80) : rib.height * scatter.range(0.3, 1.05);
    const mid = low ? { x: COLONY.x, z: COLONY.z } : surface(rib, partAtHeight(rib, Math.min(up, rib.height)), 0, 0, 0);
    const f: Flier = {
      cx: mid.x + (low ? 0 : scatter.range(-30, 30)),
      cz: mid.z + scatter.range(-40, 40),
      radius,
      y: up,
      rate: ((scatter.next() < 0.5 ? 1 : -1) * scatter.range(11, 17)) / radius,
      phase: scatter.range(0, Math.PI * 2),
      squash: scatter.range(0.55, 1),
      size: scatter.range(0.9, 1.2) * GROW,
      seed: scatter.next(),
      dark: low ? 0.1 : 0.7,
    };
    clearOfLenses(f, low ? 60 : CLEAR);
    fliers.push(f);
  }
  const airSheet = figureMaterials(ctx, FLIERS, LEVELS.pool, 0.6, true);
  const flockFigures = new Figures(airSheet, FLIERS_N + SPECKS, {}, 6, 4);
  const spot: Spot = { x: 0, y: 0, z: 0, yaw: 0, roll: 0 };
  /** One in the air into `fig`: where it is, the way it goes (metres a second), how hard it strokes (0 a glide, 1 full), at its own phase. */
  const airborne = (x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, seed: number, t: number, amp: number, eye: [number, number, number]): void => {
    Object.assign(fig, placed());
    const dx = x - eye[0];
    const dz = z - eye[2];
    const d = Math.hypot(dx, dz) || 1;
    const across = (vx * -dz + vz * dx) / d;
    const toward = (vx * dx + vz * dz) / d;
    const speed = Math.hypot(vx, vz) || 1;
    const sideways = Math.abs(across) > 0.5 * speed;
    fig.cell = sideways ? (seed < 0.55 ? 0 : 1) : toward > 0 ? 2 : 3;
    fig.turn = across < 0 ? -1 : 1;
    const ph = turns(t, 9.5 + 3.5 * seed, seed * 40);
    fig.stroke = sideways ? 1 - 0.44 * amp * (1 - Math.cos(ph)) : 1 - 0.27 * amp * (1 - Math.cos(ph));
    fig.roll = (sideways ? Math.atan2(vy, Math.abs(across)) : 0) + 0.14 * wave(t, 0.5, seed * 11) + (seed - 0.5) * 0.3;
    fig.size = size;
    fig.x = x;
    fig.y = y + 0.22 * amp * Math.sin(ph - 1.3) * size;
    fig.z = z;
    fig.tone = 0.86 + 0.24 * seed;
    fig.blur = [Math.min(90, (Math.abs(across) * SHUTTER * FLIERS.unit) / size), 0];
  };
  /**
   * The card loop's flight: what is in the air at the key at (x, y, z) going (vx, vy, vz) flies one closed turn to the loop, a circle that
   * touches its way at the key and is as long as its speed takes it in the loop's length, to the side given (1 or -1). Into `fig`, as `airborne`.
   */
  const circuit = (x: number, y: number, z: number, vx: number, vy: number, vz: number, side: number, size: number, seed: number, amp: number, eye: [number, number, number]): void => {
    const speed = Math.hypot(vx, vz) || 1;
    const radius = (speed * LOOP_SECONDS) / TAU;
    const hx = vx / speed;
    const hz = vz / speed;
    const nx = -hz * side;
    const nz = hx * side;
    const a = TAU * (lp ?? 0);
    const round = Math.sin(a);
    const out = 1 - Math.cos(a);
    // The climb of the key carries on as a rise and fall, once round.
    const high = (vy * LOOP_SECONDS) / TAU;
    airborne(x + radius * (hx * round + nx * out), y + high * round, z + radius * (hz * round + nz * out), speed * (hx * Math.cos(a) + nx * round), vy * Math.cos(a), speed * (hz * Math.cos(a) + nz * round), size, seed, T0, amp, eye);
  };
  const flierAt = (f: Flier, t: number, eye: [number, number, number]): void => {
    const at = lp === null ? t : T0;
    flierPlace(f, at, spot);
    const { x, y, z } = spot;
    flierPlace(f, at + 0.05, spot);
    // Strokes in bouts, glides between.
    const bout = smooth(0.3, 0.5, heldAt(t, 3.1 + 2 * f.seed, f.seed, 0.3));
    if (lp === null) airborne(x, y, z, (spot.x - x) / 0.05, (spot.y - y) / 0.05, (spot.z - z) / 0.05, f.size * 0.8, f.seed, t, 0.2 + 0.8 * bout, eye);
    else circuit(x, y, z, (spot.x - x) / 0.05, (spot.y - y) / 0.05, (spot.z - z) / 0.05, Math.sign(f.rate), f.size * 0.8, f.seed, 0.2 + 0.8 * bout, eye);
  };

  // ---- The skein that comes in from the sea with the camera ----
  interface Passer {
    x: number;
    y: number;
    z: number;
    vx: number;
    vz: number;
    t: number;
    size: number;
    seed: number;
  }
  const skein: Passer[] = [];
  const opening = shotById('ribs-01');
  const openPath = approachAsScattered;
  for (let i = 0; i < SKEIN; i++) {
    const part = i < 9 ? scatter.range(0.035, 0.2) : scatter.range(0.2, 0.92);
    const frame = opening.first + part * (opening.last - opening.first);
    const eye = resolve(openPath, part, frame);
    const dx = eye.aim[0] - eye.position[0];
    const dz = eye.aim[2] - eye.position[2];
    const l = Math.hypot(dx, dz) || 1;
    const side = (scatter.next() < 0.5 ? -1 : 1) * scatter.range(40, 95);
    const speed = scatter.range(12, 16);
    // They cross the camera's way as they go in, each a little off its line.
    const off = scatter.range(-0.5, 0.5);
    skein.push({
      x: eye.position[0] + (-dz / l) * side,
      y: Math.max(4.5, eye.position[1] + scatter.range(9, 32)),
      z: eye.position[2] + (dx / l) * side,
      vx: ((dx / l) * Math.cos(off) - (dz / l) * Math.sin(off)) * speed,
      vz: ((dz / l) * Math.cos(off) + (dx / l) * Math.sin(off)) * speed,
      t: secondsInPlace(UNIT, frame),
      size: scatter.range(0.8, 1.05),
      seed: scatter.next(),
    });
  }
  // And the ones that cross before the colony camera: one large and near, soft with its own speed, the light in its sails; two behind it; three far.
  {
    const shot = shotById('ribs-03');
    const key = keySeconds('ribs-3');
    const eye = resolve(shots['ribs-03'] as (typeof shots)[string], 0.5, shot.first + Math.round((shot.last - shot.first) / 2));
    const dx = eye.aim[0] - eye.position[0];
    const dz = eye.aim[2] - eye.position[2];
    const l = Math.hypot(dx, dz) || 1;
    const fx = dx / l;
    const fz = dz / l;
    // [metres ahead, metres to the right at its moment, metres over the lens, seconds from the key, metres a second to the right]
    const cross: [number, number, number, number, number][] = [[24, -6.5, 4.6, 0, 15], [38, 9, 9, 0.1, -17], [52, -16, 13, -0.1, 15], [84, 20, 22, 0.2, -14], [112, -52, 36, 0.3, -13], [128, -24, 46, -0.6, 14]];
    for (let i = 0; i < PASSERS; i++) {
      const c = cross[i] as [number, number, number, number, number];
      skein.push({ x: eye.position[0] + fx * c[0] - fz * c[1], y: eye.position[1] + c[2], z: eye.position[2] + fz * c[0] + fx * c[1], vx: -fz * c[4] + fx * 2.5, vz: fx * c[4] + fz * 2.5, t: key + c[3], size: i === 0 ? 1 : 0.9, seed: hash(i, 9) });
    }
  }
  const skeinFigures = new Figures(airSheet, SKEIN + PASSERS + FLEEING + 2, {}, 6, 4);
  const flee = STATIONS.flee;
  const gatePose = resolve(shots['ribs-06'] as (typeof shots)[string], 0.5, shotById('ribs-06').first);
  const gateEye = gatePose.position;
  const gateLong = Math.hypot(gatePose.aim[0] - gateEye[0], gatePose.aim[2] - gateEye[2]) || 1;
  const gateAhead: [number, number] = [(gatePose.aim[0] - gateEye[0]) / gateLong, (gatePose.aim[2] - gateEye[2]) / gateLong];
  const gateRight: [number, number] = [-gateAhead[1], gateAhead[0]];

  // ---- Two that land by the establishing camera, about its key ----
  const standers = new Figures(perchedSheet, 2);
  const est = resolve(shots['ribs-02'] as (typeof shots)[string], 0.5, shotById('ribs-02').first);
  const ex = est.aim[0] - est.position[0];
  const ez = est.aim[2] - est.position[2];
  const el = Math.hypot(ex, ez) || 1;
  const ahead = (d: number, right: number): [number, number] => [est.position[0] + (ex / el) * d + (-ez / el) * right, est.position[2] + (ez / el) * d + (ex / el) * right];
  const landers = [
    { at: ahead(150, 34), yaw: Math.atan2(-ez / el, ex / el) + 0.5, t: T0 + 0.42, size: 1, seed: 0.37 },
    { at: ahead(210, -40), yaw: 2.2, t: T0 - 2.1, size: 0.94, seed: 0.81 },
  ];

  // Thrown water: where a tuft works the pool, what streams from one lifted and flies from one shaken, and where a runner's feet come down.
  const SPLASH = 70;
  // Single drops off a tuft are white beads at the lens: not drawn until water is thrown as sheets and streaks.
  const BEADS: boolean = false;
  const wet = [...new Set([...ringed, ...feeders.map((f, i) => (f.habit === 2 ? i : -1)).filter((i) => i >= 0)])];
  const splash = new Spray(wet.length * SPLASH + FLEEING * KICK_DROPS, { ...rig.uniforms, tFoam: { value: foamTexture(ctx.rng('kite-wings-splash')) } });
  /** Sheets a tuft at work throws at once, and those of one footfall of a runner. */
  const SHEETS = 26;
  const FOOT_SHEETS = 3;
  const thrown = new Thrown(wet.length * (SHEETS + 2 * 2 * FOOT_SHEETS), rig.uniforms);
  const feedingPull = new FeedingPull(LEVELS.pool, rig.uniforms);
  const lands: At = { x: 0, z: 0, yaw: 0 };
  /** Retain the established small settling rings without the former detached sheets. */
  const heroRings = (f: Feeder, seconds: number): void => {
    const pulls = [[-0.12, -0.64, 0.94], [0.78, 0.54, 1]] as const;
    for (const [i, [start, lean, power]] of pulls.entries()) {
      const at = feedKey + start;
      const t = seconds - at;
      if (t <= 0 || t >= 0.69) continue;
      feederAt(f, at);
      if (!tuft.here || tuft.reach > 1.38 * f.size) continue;
      const slip = Math.hypot(tuft.dx, tuft.dz);
      const fw = P.yaw + P.headYaw;
      const along = (slip > 0.65 ? Math.atan2(tuft.dx, tuft.dz) : fw) + lean;
      const dx = Math.sin(fw);
      const dz = Math.cos(fw);
      let x = 0;
      let z = 0;
      let total = 0;
      let depth = -1e3;
      for (const spread of [-0.15, 0, 0.15]) for (const off of [0.24, 0.37, 0.5]) {
        const sx = tuft.x + (dx * off + dz * spread) * f.size;
        const sz = tuft.z + (dz * off - dx * spread) * f.size;
        const d = LEVELS.pool - ground(sx, sz);
        const water = 0.015 + smooth(-0.045, 0.04, d) * (1 - 1.4 * Math.abs(spread)) * (off === 0.37 ? 1 : 0.7);
        total += water;
        x += water * sx;
        z += water * sz;
        depth = Math.max(depth, d);
      }
      x /= total;
      z /= total;
      const strength = power * (0.51 + 0.49 * smooth(-0.055, 0.045, depth));
      for (let n = 0; n < 32; n += 4) {
        const s = 7200 + i * 83 + n;
        const age = t - rand(s, 8) * 0.16;
        const landAt = (0.85 + 2.25 * rand(s, 13)) * strength / 4.9;
        const since = age - landAt;
        if (since <= 0 || since >= 0.23) continue;
        const fly = along + (rand(s, 9) - 0.5) * (0.55 + 4.8 * rand(s, 10));
        const out = 1.1 + 1.66 * rand(s, 12) + 0.22 * slip;
        const bx = x + Math.sin(fly) * (0.075 + landAt * out);
        const bz = z + Math.cos(fly) * (0.075 + landAt * out);
        if (ground(bx, bz) < LEVELS.pool) splash.put(bx, LEVELS.pool + 0.009, bz, 0.035 + 0.31 * since, 0.20 * (1 - since / 0.23), rand(s, 16), 0, -100.22);
      }
    }
  };
  /** The water thrown by one feeder: where its tuft goes in and works, sheets off the strands; under a runner, a sheet off every footfall. */
  const throwsAt = (f: Feeder, i: number, seconds: number): void => {
    if (f.habit === 0) {
      const near = byFeedingLens();
      if (near && f === feederHero) {
        heroRings(f, seconds);
        return;
      }
      const shot = byWideLens() && seconds > establishing.to ? establishing : SPANS.find((span) => seconds >= span.from && seconds <= span.to);
      for (let n = 0; n < (near ? 8 : SHEETS); n++) {
        const key = i * 53 + n + 700;
        // In the loop a whole number are thrown to the loop, and the run of them comes round.
        const count = Math.max(1, Math.round(LOOP_SECONDS / (0.42 + 0.4 * rand(key, 1))));
        const every = lp === null ? 0.42 + 0.4 * rand(key, 1) : LOOP_SECONDS / count;
        const u = lp === null ? seconds / every + rand(key, 2) : lp * count + rand(key, 2);
        const born = lp === null ? Math.floor(u) : Math.floor(u) % count;
        const age = (u - Math.floor(u)) * every;
        const life = Math.min(0.95 * every, 0.42 + 0.3 * rand(key, born + 3));
        if (age >= life) continue;
        // It is thrown from where the tuft was when it left the pool, and by how hard the tuft worked then.
        const keep = lp;
        if (lp !== null) lp = (((lp - age / LOOP_SECONDS) % 1) + 1) % 1;
        else if (shot && seconds - age < shot.from) continue;
        feederAt(f, seconds - age);
        lp = keep;
        if (!tuft.here || tuft.wet < 0.6) continue;
        const hard = (near ? 0.68 : 1) * (0.9 + 0.6 * Math.min(1, tuft.shake)) * Math.sqrt(f.size) * (0.7 + 0.6 * rand(key, born + 4));
        // Off to one side of the neck or the other, and ahead of it more often than back.
        const way = P.yaw + P.headYaw + (rand(key, born + 5) < 0.5 ? 1 : -1) * (0.3 + 2.8 * rand(key, born + 7) * (0.4 + 0.6 * rand(key, born + 8)));
        thrown.put(tuft.x, LEVELS.pool + 0.01, tuft.z, age, way, 0.6 + 1.1 * rand(key, born + 9), (0.9 + 1.3 * rand(key, born + 11)) * hard, (1.7 + 1.7 * rand(key, born + 13)) * hard, life, rand(key, born + 15), near ? 0.85 : 2.2, (0.12 + 0.18 * rand(key, born + 17)) * f.size);
      }
    } else if (f.habit === 2 && lp === null) {
      const step = RUN_STEP * f.size;
      const s = RUN_SPEED * (seconds - f.at) + 0.5 * step;
      for (let leg = 0; leg < 2; leg++) {
        const last = Math.floor((s - leg * step + STANDS * step) / (2 * step));
        for (let back = 0; back < 2; back++) {
          const n = last - back;
          const age = (s - ((2 * n + leg) * step - STANDS * step)) / RUN_SPEED;
          wayAt(f.way, (2 * n + leg) * step, lands);
          const side = (leg === 0 ? 1 : -1) * 0.1 * f.size;
          const x = lands.x - Math.cos(lands.yaw) * side;
          const z = lands.z + Math.sin(lands.yaw) * side;
          const level = ground(x, z) + 0.02;
          for (let k = 0; k < FOOT_SHEETS; k++) {
            const key = i * 71 + leg * 13 + k + 900;
            const hard = Math.sqrt(f.size) * (0.75 + 0.5 * rand(key, n + 4));
            // One out to each side and ahead as the foot goes in, and one up and back off the foot behind it.
            const way = lands.yaw + (k === 0 ? 0.75 + 0.5 * rand(key, n + 5) : k === 1 ? -0.75 - 0.5 * rand(key, n + 5) : Math.PI + 0.6 * (rand(key, n + 5) - 0.5));
            const late = k === 2 ? 0.07 : 0;
            thrown.put(x, level, z, age - late, way, k === 2 ? 1.5 : 2.3 + 0.6 * rand(key, n + 9), (k === 2 ? 2.2 : 3.8 + 1.2 * rand(key, n + 11)) * hard, (k === 2 ? 3.6 : 2.4 + 0.9 * rand(key, n + 13)) * hard, 0.7 + 0.2 * rand(key, n + 3), rand(key, n + 15), 3, 0.14 * f.size);
          }
        }
      }
    }
  };
  const splashAt = (seconds: number): void => {
    splash.begin();
    thrown.begin();
    if (byFeedingLens()) feedingPull.drops(splash, ground);
    for (const i of wet) {
      const f = feeders[i] as Feeder;
      throwsAt(f, i, seconds);
      if (f === feederHero && byFeedingLens()) continue; // The hero's settling water has its own origins, not the repeating spray clock.
      feederAt(f, seconds);
      if (!tuft.here) continue;
      const fx = Math.sin(f.yaw);
      const fz = Math.cos(f.yaw);
      for (let n = 0; n < SPLASH; n++) {
        const key = i * 31 + n;
        // In the loop a whole number of drops are born to the loop, and the run of them comes round.
        const drops = Math.max(1, Math.round(LOOP_SECONDS / (0.45 + 0.5 * rand(key, 1))));
        const every = lp === null ? 0.45 + 0.5 * rand(key, 1) : LOOP_SECONDS / drops;
        const u = lp === null ? seconds / every + rand(key, 2) : lp * drops + rand(key, 2);
        const born = lp === null ? Math.floor(u) : Math.floor(u) % drops;
        const a = u - Math.floor(u);
        const age = a * every;
        const dir = rand(key, born) * Math.PI * 2;
        const big = n % 5 === 0;
        if (f.habit === 0) {
          if (tuft.wet > 0.5) {
            // A crown where the strands go in and work: thrown up and out, falling back.
            const power = 0.5 + 1.6 * tuft.shake;
            const out = (0.1 + 0.95 * rand(key, born + 7) * a * power) * f.size;
            const up = (0.3 + 1.2 * rand(key, born + 3)) * f.size * power;
            // Seven tenths of its time in the air, a drop drawn out along its flight; then the ring it leaves where it lands.
            const b = a / 0.7;
            const wide = (0.006 + 0.01 * rand(key, born + 5)) * f.size * (big ? 1.5 : 1);
            if (b < 1) {
              if (BEADS) splash.put(tuft.x + Math.cos(dir) * out, LEVELS.pool + 0.03 + up * 4 * b * (1 - b) * 0.5, tuft.z + Math.sin(dir) * out, wide, 0.95, rand(key, 9), 0, -(1.6 + 2.2 * Math.abs(1 - 2 * b)));
            } else splash.put(tuft.x + Math.cos(dir) * out, LEVELS.pool + 0.012, tuft.z + Math.sin(dir) * out, (0.03 + 0.2 * (b - 1) / 0.43) * f.size, 0.5 * (1 - (b - 1) / 0.43), rand(key, 9), 0, -100.22);
          } else {
            // Lifted, the tuft streams: strings of drops fall from its strands to the pool.
            if (!BEADS) continue;
            const fall = 4.9 * age * age;
            const from = tuft.y - 0.1 * f.size - fall;
            if (from < LEVELS.pool) continue;
            const off = (rand(key, 4) - 0.5) * 0.5 * f.size;
            splash.put(tuft.x + fx * off + (rand(key, 6) - 0.5) * 0.1, from, tuft.z + fz * off + (rand(key, 8) - 0.5) * 0.1, (0.005 + 0.008 * rand(key, born + 5)) * f.size, 0.85, rand(key, 9), 0, -2.6);
          }
        } else if (f.habit === 1) {
          // Shaken, the strands throw the water off in a fan.
          if (tuft.shake < 0.15 || !BEADS) continue;
          const v = 2.2 + 3 * rand(key, born + 3);
          const el = (rand(key, born + 11) - 0.3) * 1.6;
          const along = Math.cos(el) * v * age;
          const side = (rand(key, born + 13) - 0.5) * 0.8 * v * age;
          const y = tuft.y + Math.sin(el) * v * age - 4.9 * age * age;
          if (y < LEVELS.pool) continue;
          splash.put(tuft.x + fx * along - fz * side, y, tuft.z + fz * along + fx * side, (big ? 0.014 : 0.005 + 0.008 * rand(key, born + 5)) * f.size, 0.9 * tuft.shake * (1 - a), rand(key, 9), 0, -2.2);
        } else {
          // In the film a runner's feet throw sheets (throwsAt); in the loop it stands and beats the pool up about its feet.
          if (lp === null) continue;
          const out = (0.3 + 1.6 * rand(key, born + 40) * a) * f.size;
          const up = (0.4 + 1.3 * rand(key, born + 80)) * f.size;
          const back = dir * 0.4 - 0.2;
          const lag = RUN_SPEED * age * 0.8 * (lp === null ? 1 : 0.15);
          splash.put(fig.x - fx * (lag + Math.cos(back) * out) + fz * Math.sin(back) * out, ground(fig.x, fig.z) + 0.05 + up * 2 * a * (1 - a), fig.z - fz * (lag + Math.cos(back) * out) - fx * Math.sin(back) * out, (big ? 0.07 + 0.06 * rand(key, born + 5) : 0.008 + 0.012 * rand(key, born + 5)) * f.size, (big ? 0.3 : 0.9) * (1 - a), rand(key, 9), big ? dir : 0, big ? 1.4 : -(1.6 + 2 * Math.abs(1 - 2 * a)));
        }
      }
    }
    if (lp === null) {
      for (let i = 0; i < FLEEING; i++) {
        const l = leavers[i] as Leaver;
        const tau = seconds - l.t;
        if (tau < -0.05 || tau > 1.5) continue;
        const fx = Math.sin(l.yaw);
        const fz = Math.cos(l.yaw);
        for (let n = 0; n < KICK_DROPS; n++) {
          const key = i * 97 + n;
          if (n < 22) {
            // The push throws a sheet back and up from under the feet: it stands a moment and falls.
            const a = (tau + 0.05 - 0.12 * rand(key, 3)) / (0.5 + 0.35 * rand(key, 4));
            if (a < 0 || a > 1) continue;
            const dir = (rand(key, 5) - 0.5) * 2.4;
            const out = (0.3 + 2.2 * rand(key, 6)) * a * l.size;
            const up = (0.5 + 1.5 * rand(key, 7)) * l.size;
            const big = n < 8;
            splash.put(l.x - fx * Math.cos(dir) * out + fz * Math.sin(dir) * out, l.bed + 0.05 + up * 4 * a * (1 - a) * 0.5, l.z - fz * Math.cos(dir) * out - fx * Math.sin(dir) * out, (big ? 0.1 + 0.1 * rand(key, 8) : 0.012 + 0.016 * rand(key, 8)) * l.size, (big ? 0.35 : 0.9) * (1 - a), rand(key, 9), big ? dir : 0, big ? 1.5 : -(1.6 + 2 * Math.abs(1 - 2 * a)));
          } else {
            // Water runs off the trailed feet for a second after: drops let go one by one and fall behind it.
            const born = 0.1 + 1.1 * rand(key, 3);
            const age = tau - born;
            if (age < 0) continue;
            const from = l.bed + (1.3 + 0.7 * l.seed) * l.size * (1 - Math.exp(-(born - 0.14) * 2.2)) + 0.4;
            const y = from - 4.9 * age * age;
            if (y < l.bed) continue;
            const d = gone(l, born) - 1.6 * l.size + 0.6 * gone(l, born + age) - 0.6 * gone(l, born);
            splash.put(l.x + fx * d + (rand(key, 6) - 0.5) * 0.3, y, l.z + fz * d + (rand(key, 8) - 0.5) * 0.3, (0.01 + 0.012 * rand(key, 5)) * l.size, 0.85, rand(key, 9), 0, -(1.5 + 3 * age));
          }
        }
      }
    }
    splash.end();
    thrown.end();
  };


  // ---- The stream of the approach: bodies that leave a ledge of the near blade one after another, cross to the gap and wheel there; and the many that turn round the tips ----
  const STREAM = 110;
  const SWIRL = 260;
  const airBodies = flierMaterials(ctx, LEVELS.pool);
  const LEAD = 126;
  /** Of the leaders, those that stand in the first frame itself. */
  const FIRST = 14;
  /** The side the wind of the storm sets them to: 1 or -1. */
  const CRAB = 1;
  const flight = new Flight(airBodies, STREAM + SWIRL + LEAD, false, true);
  const F = flying();
  const streamWay = { x: FLOCK.toward[0] - FLOCK.from[0], y: FLOCK.toward[1] - FLOCK.from[1], z: FLOCK.toward[2] - FLOCK.from[2], long: 1, hx: 0, hz: 0 };
  streamWay.long = Math.hypot(streamWay.x, streamWay.y, streamWay.z);
  streamWay.x /= streamWay.long;
  streamWay.y /= streamWay.long;
  streamWay.z /= streamWay.long;
  {
    const flat = Math.hypot(streamWay.x, streamWay.z) || 1;
    streamWay.hx = streamWay.x / flat;
    streamWay.hz = streamWay.z / flat;
  }
  /** Where the i-th of the stream is at t, into `out`; false before it has left the ledge. */
  const streamPlace = (i: number, t: number, out: Spot): boolean => {
    const left = FLOCK.began + ((FLOCK.until - FLOCK.began) * (i + hash(i, 71))) / STREAM;
    const tau = t - left;
    if (tau < 0) return false;
    // It drops off the ledge slow and is at its speed in a few strokes.
    const d = FLOCK.speed * tau - (FLOCK.speed - 7) * 1.6 * (1 - Math.exp(-tau / 1.6));
    const wide = smooth(0, 150, d);
    const a = (hash(i, 73) + hash(i, 74) - 1) * 34 * wide + 5 * wide * Math.sin(tau * (0.4 + 0.3 * hash(i, 75)) + i);
    const b = (hash(i, 76) + hash(i, 77) - 1) * 22 * wide + 3 * wide * Math.sin(tau * (0.3 + 0.3 * hash(i, 78)) + i * 1.7) - 8 * Math.sin(Math.PI * Math.min(1, tau / 2.6));
    // Across the way, level: to the right of it.
    const px = streamWay.hz;
    const pz = -streamWay.hx;
    const along = Math.min(d, streamWay.long);
    let x = FLOCK.from[0] + streamWay.x * along + px * a;
    let y = FLOCK.from[1] + streamWay.y * along + b;
    let z = FLOCK.from[2] + streamWay.z * along + pz * a;
    if (d > streamWay.long) {
      // At the gap it goes into a wheel that its way touches, to its own side and of its own width, and rides the air there.
      const side = hash(i, 79) < 0.5 ? 1 : -1;
      const radius = 70 + 120 * hash(i, 80);
      const round = (d - streamWay.long) / radius;
      x += radius * (px * side * (1 - Math.cos(round)) + streamWay.hx * Math.sin(round));
      z += radius * (pz * side * (1 - Math.cos(round)) + streamWay.hz * Math.sin(round));
      y += streamWay.y * radius * Math.sin(round) + 14 * Math.sin(round * 0.37 + i);
    }
    out.x = x;
    out.y = y;
    out.z = z;
    return true;
  };
  const swirl: Flier[] = [];
  for (let i = 0; i < SWIRL; i++) {
    const radius = 14 + 130 * scatter.next() ** 2;
    swirl.push({
      cx: FLOCK.swirl[0] + scatter.normal() * 55,
      cz: FLOCK.swirl[2] + scatter.normal() * 55,
      radius,
      y: FLOCK.swirl[1] + scatter.normal() * 45,
      rate: ((scatter.next() < 0.5 ? 1 : -1) * scatter.range(11, 17)) / radius,
      phase: scatter.range(0, Math.PI * 2),
      squash: scatter.range(0.55, 1),
      size: scatter.range(0.85, 1.25),
      seed: scatter.next(),
      dark: 0,
    });
  }
  // Some of the stream turn out to sea, and the lens of the approach passes them: each is abeam of it once, at its own time, well off
  // to a side and mostly over it, on a straight way from the ledge. They are what gives the blades their size.
  // The last is abeam by the seventh second: after it the lens is among the blades, and a flier that large before the first foot is
  // pasted on the frame. Every second one keeps well off.
  const leads = Array.from({ length: LEAD }, (_, k) => {
    // Where it is in the frame at its own time: ahead of the lens along its look, to a side, mostly over the middle.
    // Of those in the first frame, four come near enough that the bent sail and the body read: no two side by side. The lens runs in
    // at four times a flier's speed and crabs to its left, so one that meets it is gone in a third of a second and is cut by the frame
    // as it goes. The four go its way instead, stooping ahead of it and to its left as it crabs: it comes up on them from behind, each
    // holds its place against the sky of the gap and grows, whole from the first frame until it is at its nearest after the first second.
    const slot = (k * 5) % FIRST;
    const near = k < FIRST && slot < 2;
    const at = near ? ([1.08, 1.3, 1.55, 1.8][slot] as number) : k < FIRST ? 0.2 * hash(k, 91) : -0.4 + (7.4 * (k - FIRST + hash(k, 91))) / (LEAD - FIRST);
    const cam = openingCamera(at);
    const ax = cam.aim[0] - cam.position[0];
    const ay = cam.aim[1] - cam.position[1];
    const az = cam.aim[2] - cam.position[2];
    const al = Math.hypot(ax, ay, az) || 1;
    const fl = Math.hypot(ax, az) || 1;
    // One that meets the lens in the first second is far enough at its own time that it is still well ahead when that second is over.
    const meets = 90 + 107 * (1.6 - at);
    const far = near ? ([30, 33, 36, 40][slot] as number) : Math.max(meets, k < FIRST ? 60 + (140 * slot) / FIRST : (k % 2 === 0 ? 60 : 170) + 95 * hash(k, 93));
    const side = near ? ([0.3, 0.2, 0.33, 0.36][slot] as number) * far : (k < FIRST ? ((k + 0.5) / FIRST) * 2 - 1 + 0.08 * (hash(k, 92) - 0.5) : 2 * hash(k, 92) - 1) * 0.42 * far;
    const over = (near ? ([0.13, 0.05, -0.02, 0.14][slot] as number) : -0.05 + 0.27 * hash(k, 94)) * far;
    const x = cam.position[0] + (ax / al) * far - (az / fl) * side;
    const y = Math.max(cam.position[1] + (ay / al) * far + over, 9);
    const z = cam.position[2] + (az / al) * far + (ax / fl) * side;
    // The way of the four: forty degrees to the left of the lens's look, and down.
    const dx = near ? (0.766 * ax + 0.643 * az) / fl : x - FLOCK.from[0];
    const dz = near ? (0.766 * az - 0.643 * ax) / fl : z - FLOCK.from[2];
    const dy = near ? -0.37 : y - FLOCK.from[1];
    const l = Math.hypot(dx, dy, dz) || 1;
    const flat = Math.hypot(dx, dz) || 1;
    return { at, x, y, z, dx: dx / l, dy: dy / l, dz: dz / l, px: dz / flat, pz: -dx / flat, speed: near ? 27 + 2 * hash(k, 95) : FLOCK.speed * (0.85 + 0.3 * hash(k, 95)), seed: hash(k, 96), sway: near ? 0.25 : 1 };
  });
  // Two of them are what the eye is given in the first frame: each stands in the bright gap between the first blade and the outer one, large
  // enough to be read as an animal, and is flown where the lens has it. It keeps its bearing from the lens, banked into its turn so that the spread
  // of its sails is turned to the lens, and grows as the lens closes on it; then it goes on round to the left and up, and leaves by the
  // top of the frame. Metres ahead of the lens at the start and lost each second, the bearing (right, up; tangents), when it turns
  // away and how far (left, up; metres), its bank and its size.
  const HEROES: { [k: number]: { ahead: number; closes: number; right: number; up: number; turns: number; left: number; climbs: number; bank: number; size: number } } = {
    0: { ahead: 40, closes: -4, right: -0.0655, up: 0.0527, turns: 0.95, left: 12, climbs: 10, bank: 0.55, size: 1.15 },
    3: { ahead: 150, closes: 52, right: -0.02, up: 0.14, turns: 1.85, left: 5, climbs: 11, bank: 0.6, size: 1.05 },
  };
  const OPENING_CROSSES: Record<number, { ahead: number; closes: number; right: number; drift: number; up: number; lift: number; turns: number; climbs: number; bank: number; crab: number; beats: number; phase: number }> = {
    0: { ahead: 54, closes: 6, right: -0.073, drift: 0.101, up: 0.051, lift: 0.018, turns: 1.5, climbs: 16, bank: -0.4, crab: -0.43, beats: 1.43, phase: 0.22 },
    3: { ahead: 106, closes: 11, right: 0.064, drift: -0.066, up: 0.155, lift: -0.006, turns: 1.92, climbs: 17, bank: 0.34, crab: 0.3, beats: 1.61, phase: 0.51 },
  };
  // Return to the existing trajectories only after both crosses have left through the sky.
  const crossWeight = (t: number): number => 1 - smooth(3.15, 4.15, t);
  const HERO_TONE = 0.4;
  const heroPlace = (k: number, t: number, out: Spot): void => {
    const h = HEROES[k] as (typeof HEROES)[number];
    const cam = openingCamera(t);
    const ax = cam.aim[0] - cam.position[0];
    const ay = cam.aim[1] - cam.position[1];
    const az = cam.aim[2] - cam.position[2];
    const al = Math.hypot(ax, ay, az) || 1;
    const fl = Math.hypot(ax, az) || 1;
    const fx = ax / al;
    const fy = ay / al;
    const fz = az / al;
    const rx = -az / fl;
    const rz = ax / fl;
    // The lens's own up: across its look and its right.
    const ux = -rz * fy;
    const uy = rz * fx - rx * fz;
    const uz = rx * fy;
    let a = h.ahead - h.closes * t;
    const away = Math.max(0, (t - h.turns) / 0.6) ** 2;
    let r = a * h.right - h.left * away + 0.5 * Math.sin(t * 1.9 + k);
    let u = a * h.up + h.climbs * away + 0.4 * Math.sin(t * 2.6 + k * 2);
    const cross = OPENING_CROSSES[k];
    const weight = crossWeight(t);
    if (cross && weight > 0) {
      const depth = cross.ahead - cross.closes * t;
      const climb = Math.max(0, (t - cross.turns) / 0.85) ** 2;
      a += weight * (depth - a);
      r += weight * (depth * (cross.right + cross.drift * t) - r);
      u += weight * (depth * (cross.up + cross.lift * t) + cross.climbs * climb - u);
    }
    out.x = cam.position[0] + fx * a + rx * r + ux * u;
    out.y = cam.position[1] + fy * a + uy * u;
    out.z = cam.position[2] + fz * a + rz * r + uz * u;
  };
  const leadPlace = (k: number, t: number, out: Spot): void => {
    if (HEROES[k]) {
      heroPlace(k, t, out);
      return;
    }
    const b = leads[k] as (typeof leads)[number];
    const gone = b.speed * (t - b.at);
    const aside = b.sway * (5 * Math.sin(t * (0.35 + 0.3 * b.seed) + k * 2.1) + 2 * Math.sin(t * (0.9 + 0.4 * b.seed) + k));
    out.x = b.x + b.dx * gone + b.px * aside;
    out.y = b.y + b.dy * gone + 2.2 * Math.sin(t * (0.5 + 0.3 * b.seed) + k * 1.3);
    out.z = b.z + b.dz * gone + b.pz * aside;
  };
  // ---- Those that leave the flats before the wall: each stands, dips, pushes off and gathers way, one after another about the bore ----
  // Every one of the staged six starts its push before the bore; the last starts a tenth of a second before it.
  const LEFT = [-1.25, -0.35, -0.8, -0.1, -0.55, -0.22, -1.7, -0.95, -0.3];
  const fleet = new Flight(airBodies, FLEEING, true);
  const leavers: Leaver[] = Array.from({ length: FLEEING }, (_, i) => {
    const staged = i < 6;
    // Where it is at the bore's event if it has left by then: six staged across the middle of the bore's frame, the rest by the flats.
    const far = staged ? ([39, 30, 47, 35, 28, 43][i] as number) : 0;
    // A loose group: no two gaps alike.
    const off = staged ? ([-17, -9.5, -5.5, 3.5, 7, 16][i] as number) + 2 : 0;
    const side = (i - (FLEEING - 1) / 2) / FLEEING;
    const vx = staged ? -gateRight[0] * 14 - gateAhead[0] * 6.5 : -14;
    const vz = staged ? -gateRight[1] * 14 - gateAhead[1] * 6.5 : 12;
    const speed = Math.hypot(vx, vz);
    const l: Leaver = {
      x: staged ? gateEye[0] + gateAhead[0] * far + gateRight[0] * off : flee[0] + side * 42 + 3 * Math.sin(i * 2.4),
      z: staged ? gateEye[2] + gateAhead[1] * far + gateRight[1] * off : flee[1] - 22 - (24 * ((i * 5) % 7)) / 7,
      bed: 0,
      yaw: Math.atan2(vx, vz),
      speed,
      t: BORE + (LEFT[i] as number),
      size: staged ? 0.82 + 0.3 * hash(i, 5) : 0.6 + 0.4 * hash(i, 5),
      seed: hash(i, 7),
      sailSettle: i === 6 ? 0.64 : i === 7 ? 1.12 : 0,
    };
    const back = gone(l, Math.max(0, -(LEFT[i] as number)));
    l.x -= (vx / speed) * back;
    l.z -= (vz / speed) * back;
    l.bed = ground(l.x, l.z);
    return l;
  });
  const launches = leavers.map((l) => launchPrints(l, (x, z) => rig.land.height(x, z)));

  const was: Spot = { x: 0, y: 0, z: 0, yaw: 0, roll: 0 };
  const next: Spot = { x: 0, y: 0, z: 0, yaw: 0, roll: 0 };
  /** A body in the air into `F` from where it was, is and will be a twentieth of a second apart: it heads the way it goes, noses up as it climbs and banks into its turn. */
  const borne = (size: number, seed: number, t: number, hard: number): void => {
    const h = 0.05;
    const vx = (next.x - was.x) / (2 * h);
    const vy = (next.y - was.y) / (2 * h);
    const vz = (next.z - was.z) / (2 * h);
    const speed = Math.hypot(vx, vz) || 1;
    const before = Math.atan2(spot.x - was.x, spot.z - was.z);
    const after = Math.atan2(next.x - spot.x, next.z - spot.z);
    let turned = after - before;
    if (turned > Math.PI) turned -= TAU;
    if (turned < -Math.PI) turned += TAU;
    // Strokes in bouts, glides between, each at its own beat; one just off the ledge strokes hard.
    const bout = Math.max(hard, smooth(0.3, 0.5, held(t, 3.1 + 2 * seed, seed, 0.3)));
    F.x = spot.x;
    F.y = spot.y;
    F.z = spot.z;
    F.yaw = Math.atan2(vx, vz);
    F.pitch = Math.atan2(vy, speed) + 0.05 * bout;
    F.roll = Math.max(-1, Math.min(1, Math.atan(((turned / h) * speed) / 9.8))) + 0.1 * Math.sin(t * (0.5 + 0.4 * seed) + seed * 11);
    F.size = size;
    F.tone = 0.86 + 0.24 * seed;
    F.stroke = t * (7.2 + 3 * seed) + seed * 40;
    F.deep = 0.12 + 0.88 * bout;
    F.drawn = 0;
    F.legs = 0;
    // The nose rides the stroke, and the neck is drawn back in a glide and reaches out in a bout, each to its own measure and in its own time.
    F.pitch += 0.045 * F.deep * Math.sin(F.stroke - 0.7);
    F.neck = (0.3 + 0.5 * ((seed * 7.13) % 1) + 0.18 * Math.sin(t * (0.31 + 0.4 * seed) + seed * 23)) * (1 - 0.45 * bout);
  };

  // ---- In the film the skein, those that cross before the colony's lens and the low ones round the colony are bodies, and a crowd wheels over the colony ----
  const ROOK = 150;
  const escort = new Flight(airBodies, SKEIN + PASSERS + LOW + ROOK);
  const crowd = ctx.rng('kite-wings-crowd');
  const rooks: Flier[] = [];
  for (let i = 0; i < ROOK; i++) {
    const radius = 45 + 190 * crowd.next() ** 2;
    rooks.push({
      cx: COLONY.x + crowd.normal() * 35,
      cz: COLONY.z + crowd.normal() * 35,
      radius,
      y: COLONY.top - 12 + 120 * crowd.next() ** 1.5,
      rate: ((crowd.next() < 0.5 ? 1 : -1) * crowd.range(11, 17)) / radius,
      phase: crowd.range(0, Math.PI * 2),
      squash: crowd.range(0.55, 1),
      size: crowd.range(0.85, 1.25),
      seed: crowd.next(),
      dark: 0,
    });
  }
  /** A body on a straight way into `F`: where it is, the way it goes, how hard it strokes. */
  const straight = (x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, seed: number, t: number, amp: number): void => {
    F.x = x;
    F.y = y;
    F.z = z;
    F.yaw = Math.atan2(vx, vz);
    F.pitch = Math.atan2(vy, Math.hypot(vx, vz) || 1) + 0.05 * amp;
    F.roll = 0.14 * Math.sin(t * (0.5 + 0.4 * seed) + seed * 11) + (seed - 0.5) * 0.3;
    F.size = size;
    F.tone = 0.86 + 0.24 * seed;
    F.stroke = t * (7.2 + 3 * seed) + seed * 40;
    F.deep = 0.12 + 0.88 * amp;
    F.drawn = 0;
    F.legs = 0;
    F.neck = (0.3 + 0.5 * ((seed * 7.13) % 1)) * (1 - 0.45 * amp);
  };

  const group = new THREE.Group();
  group.add(flight.mesh, fleet.mesh, escort.mesh);
  if (fleet.mirror) group.add(fleet.mirror);
  group.add(bodies.mesh, bodies.mirror, runners.mesh);
  if (runners.mirror) group.add(runners.mirror);
  // ---- The card loop's own: a knot that stoops into the sky of the establishing picture and climbs out over the top of the frame ----
  // It is in no frame of the film. Its way is one closed ring to the loop, tilted: high and near at the loop's start, where it is over the
  // top of the frame, so that frame 0 is the key's picture; low and far at the middle of the loop.
  // [the part of the loop it is behind the first, metres outside the ring, metres over it, size]
  const SWOOP: [number, number, number, number][] = [[0, 0, 0, 1], [0.012, 3.2, -1.8, 0.9], [-0.016, -2.6, 1.5, 0.95], [0.03, 1.4, 2.6, 0.86], [-0.034, -4.1, -0.6, 1.02], [0.045, 4.4, -2.8, 0.92], [-0.05, -1.2, 3.1, 0.88]];
  /** The ring: its middle in metres ahead of the establishing lens, to its right and over it; metres a second round it; metres it falls and climbs. */
  const STOOP = { ahead: 120, right: 3, over: 42.5, speed: 22, fall: 15 };
  const swoopFigures = new Figures(airSheet, SWOOP.length, {}, 6, 4);
  const swoopAt = (i: number, eye: [number, number, number]): void => {
    const [lag, wide, over, size] = SWOOP[i] as [number, number, number, number];
    const a = TAU * ((lp ?? 0) - lag);
    const ring = (STOOP.speed * LOOP_SECONDS) / TAU + wide;
    const turn = TAU / LOOP_SECONDS;
    const along = STOOP.ahead - ring * Math.cos(a);
    const side = STOOP.right + ring * Math.sin(a);
    const goAlong = ring * Math.sin(a) * turn;
    const goSide = ring * Math.cos(a) * turn;
    const fx = ex / el;
    const fz = ez / el;
    // It glides down and strokes hard to climb.
    const amp = 0.2 + 0.8 * smooth(-0.3, 0.5, -Math.sin(a));
    airborne(STATIONS.establish[0] + fx * along - fz * side, eye[1] + STOOP.over + over + STOOP.fall * Math.cos(a), STATIONS.establish[1] + fz * along + fx * side, fx * goAlong - fz * goSide, -STOOP.fall * Math.sin(a) * turn, fz * goAlong + fx * goSide, size, hash(i, 3), T0, amp, eye);
    // Seen from under, against the bright of the sky, it is dark.
    fig.tone = 0.5 + 0.1 * hash(i, 9);
  };
  group.add(mats.mesh, roostContacts, roostBodies.mesh, colonyFigures.mesh, standers.mesh, flockFigures.mesh, skeinFigures.mesh, swoopFigures.mesh);
  group.add(...feedingPull.meshes);
  if (colonyFigures.shade) group.add(colonyFigures.shade);
  ctx.scene.add(ctx.parts.built('kite-wings', group, splash.mesh, thrown.mesh), splash.mesh, thrown.mesh);

  return {
    resize: (width, height) => waderWater.resize(width, height),
    beforeSample: (renderer, camera) => waderWater.beforeSample(renderer, camera),
    setTime: (seconds) => {
      lp = loopPhase();
      waderWater.use(byFeedingLens());
      const stableLook = byWideLens() && Math.abs(stagedSeconds() - seconds) > 0.055;
      const eye = eyeAt(lp === null ? (stableLook ? stagedSeconds() : seconds) : T0);
      // In the loop what flies straight through the film is where the key has it, and from there flies its closed turn.
      const at = lp === null ? seconds : T0;
      const feed = byFeedingLens();
      let catchAt: Pose['pull'];
      if (feed) {
        feederAt(feederHero, feedKey);
        const { x, z } = tuft;
        const dx = x - feedEye[0];
        const dz = z - feedEye[2];
        const long = Math.hypot(dx, dz) || 1;
        feederAt(feederHero, feedKey + 1.04);
        catchAt = feedingPull.place(seconds - feedKey, x, z, -dz / long, dx / long, tuft.x, tuft.z);
      } else feedingPull.hide();
      for (let i = 0; i < feeders.length; i++) {
        const f = feeders[i] as Feeder;
        feederAt(f, seconds);
        const closeFit = closeFeet(f, seconds, P);
        if (closeFit > 0) {
          transferFeedingWeight(P, seconds - feedKey, closeFit);
          tideReach(P, closeFit);
        }
        // Always reset this slot, including after a seek or a shot change. Only the feeding hero carries the first pull's film.
        P.wetTip = f === feederHero ? (feed ? attachedFilm(seconds - feedKey) : 0) : undefined;
        P.pull = f === feederHero ? catchAt : undefined;
        runners.hide(i);
        // The two behind the feeding hero are not its build: one deep in the trunk and thick in the leg with its neck carried up off the
        // shoulder and pale sails lifted, one lean and long in the neck with its sails higher and redder.
        if (i === second) {
          P.girth = 1.18;
          P.thigh = 1.4;
          P.neck = 0.86;
          P.rise = 0.34;
          P.sail += 0.2;
          P.warm = -0.28;
          P.tone *= 0.9;
        } else if (i === third) {
          P.girth = 0.86;
          P.neck = 1.14;
          P.rise = 0.16;
          P.sail += 0.3;
          P.warm = 0.35;
          P.tone *= 1.08;
        } else {
          P.girth = 1;
          P.thigh = 1;
          P.neck = 1;
          P.rise = 0;
          P.warm = 0;
        }
        // Far off behind the carcass the lens is not on them, and a leg a pixel wide is lost in its blur: there the legs are drawn thicker.
        const far = lp === null && seconds >= carcass.from && seconds <= carcass.to ? smooth(25, 70, Math.hypot(P.x - eye[0], P.z - eye[2])) : 0;
        P.shank = 1 + 1.6 * far;
        if (far > 0) P.thigh = Math.max(P.thigh, 1 + 0.8 * far);
        if (tuft.here) {
          bodies.put(i, P);
          if (P.pull) feedingPull.draw();
        } else {
          bodies.hide(i);
          if (P.pull) feedingPull.hide();
        }
        rig.setDisc(discs, i, P.x, P.z, 1.1 * f.size, tuft.here ? 0.3 : 0);
      }
      runners.commit();
      bodies.commit();
      splashAt(seconds);

      // The stream and the swirl are the film's: the card loop begins after they have gone to the gap.
      // Hidden by drawing none of them, never by the mesh's own switch: the solo view owns that switch and a part that sets it again shows in every other part's solo.
      flight.draw(lp === null ? STREAM + SWIRL + LEAD : 0);
      const swarm = inOpening() ? 0.56 * (1 - smooth(2.15, 2.90, seconds)) : 0;
      variant(airBodies.body, { RIBS_OPENING_SWARM: swarm > 0 });
      if (lp === null) {
        for (let i = 0; i < STREAM; i++) {
          if (!streamPlace(i, seconds - 0.05, was) || !streamPlace(i, seconds, spot) || !streamPlace(i, seconds + 0.05, next)) {
            flight.hide(i);
            continue;
          }
          const gone = seconds - 0.05 - (FLOCK.began + ((FLOCK.until - FLOCK.began) * (i + hash(i, 71))) / STREAM);
          borne((0.95 + 0.4 * hash(i, 81)) * smooth(0, 0.4, gone), hash(i, 82), seconds, 1 - smooth(2, 5, gone));
          flight.put(i, F, swarm);
        }
        for (let i = 0; i < swirl.length; i++) {
          const f = swirl[i] as Flier;
          flierPlace(f, seconds - 0.05, was);
          flierPlace(f, seconds + 0.05, next);
          flierPlace(f, seconds, spot);
          borne(f.size, f.seed, seconds, 0);
          flight.put(STREAM + i, F, swarm);
        }
        for (let k = 0; k < LEAD; k++) {
          if (seconds > OPENING_END + 2) {
            flight.hide(STREAM + SWIRL + k);
            continue;
          }
          leadPlace(k, seconds - 0.05, was);
          leadPlace(k, seconds + 0.05, next);
          leadPlace(k, seconds, spot);
          const hero = HEROES[k];
          if (hero) {
            borne(hero.size, (leads[k] as (typeof leads)[number]).seed, seconds, 0.35);
            // Against the bright gap it is a dark shape: the sky behind it is lit and it is seen from under, in its own shade.
            F.tone *= HERO_TONE;
            // Banked into its turn from the first frame, and harder as it goes away.
            F.roll = hero.bank + 0.25 * smooth(hero.turns, hero.turns + 0.5, seconds) + 0.06 * Math.sin(seconds * 2.3 + k);
            const cross = OPENING_CROSSES[k];
            const weight = crossWeight(seconds);
            if (cross && weight > 0) {
              const bank = cross.bank * (1 + 0.65 * smooth(cross.turns, cross.turns + 0.5, seconds));
              F.roll += weight * (bank - F.roll);
              F.deep += weight * (0.9 - F.deep);
              F.stroke += weight * (TAU * (cross.beats * seconds + cross.phase) - F.stroke);
            }
            // The lens comes up behind it, and from behind a level flier is two edges: it climbs with its head held off its way, so that
            // the lens has the under side of both sails, with their struts and the light through the skin.
            F.pitch += 0.42;
            F.yaw += 0.5 + (cross ? weight * (cross.crab - 0.5) : 0);
            flight.put(STREAM + SWIRL + k, F);
            continue;
          }
          borne(1 + 0.3 * hash(k, 97), (leads[k] as (typeof leads)[number]).seed, seconds, 0.75);
          // They come on at the lens, and one that flies straight at it is a flat spread outline: each holds its head off its way into the
          // wind of the storm, by its own amount, one sail low, so that a flank and the top of a sail are what the lens has of it.
          F.yaw += CRAB * (0.34 + 0.3 * hash(k, 98));
          F.roll += CRAB * (0.24 + 0.2 * hash(k, 99));
          // Only this nonhero's passing sail crosses hero 3 at the left blade. Keep its path, bank and body ride.
          const sailPhase = k === 44 && inOpening() ? -2.30 * smooth(1.30, 1.93, seconds) * (1 - smooth(2.12, 2.75, seconds)) : 0;
          flight.put(STREAM + SWIRL + k, F, swarm, sailPhase);
        }
        flight.commit();
      }
      const staged = stagedSeconds();
      const roost = ROOSTED && lp === null && staged >= colonySpan.from && staged <= colonySpan.to;
      for (let i = 0; i < sitters.length; i++) {
        if (roost && roosting.has(i)) {
          colonyFigures.hide(i);
          continue;
        }
        sitterAt(sitters[i] as Sitter, i, seconds, roost);
        colonyFigures.put(i, fig);
      }
      roostBodies.draw(roost ? roosts.length : 0);
      roostContacts.geometry.setDrawRange(0, roost ? roostContacts.geometry.index?.count ?? 0 : 0);
      // The nest mats are not drawn until they read as nests.
      mats.draw(false);
      if (roost) {
        for (let i = 0; i < roosts.length; i++) {
          const site = roosts[i] as Roosting;
          roostPose(R, site, seconds, { wave, held: heldAt }, WIND.to);
          perchWeight(R, site.stance, seconds - colonySpan.from);
          const close = closeRoosts[i] as (typeof closeRoosts)[number];
          R.perchClose = close.detail;
          R.feet[0].pads = closePads[i]?.[0];
          R.feet[1].pads = closePads[i]?.[1];
          const open = close.open * close.detail;
          if (open > 0) {
            R.y += R.size * open * (site.stance === 2 ? 0.15 : site.stance === 0 ? 0.25 : 0.07);
            R.pitch += open * close.pitch;
            if (site.stance !== 1) R.open[close.side] = Math.min(1.45, (R.open[close.side] as number) + 0.29 * open);
          }
          roostBodies.put(i, R);
        }
        roostBodies.commit();
      }
      for (let i = sitters.length; i < ROOKERY; i++) colonyFigures.hide(i);
      colonyFigures.commit();
      // In the approach no animal comes near the lens: the skein that flew in beside it is not drawn (none of it is ahead of any later lens),
      // and the flock round the blade tops is specks, each beating its own beat, until the camera has closed on it.
      const approaching = inOpening();
      const lens = approaching && seconds < FAR.to ? approachEye(seconds) : null;
      // The widest a wing may stand at the lens, radians: a few pixels of the full frame as the film opens, and it grows past any flier's
      // real size before FAR.to, from where every flier is its own size again.
      const widest = FAR.wing * Math.exp(FAR.grow * smooth(FAR.from, FAR.to, seconds));
      const lifting = approaching && seconds < LIFT.from + LIFT.spread + LIFT.takes;
      const far = (): void => {
        if (!lens) return;
        const away = Math.hypot(fig.x - lens[0], fig.y - lens[1], fig.z - lens[2]);
        fig.size *= Math.min(1, (widest * away) / (FAR.span * fig.size));
      };
      for (let i = 0; i < fliers.length; i++) {
        const f = fliers[i] as Flier;
        if (f.size === 0) {
          flockFigures.hide(i);
          continue;
        }
        if (lp === null && i < LOW) {
          flierPlace(f, seconds - 0.05, was);
          flierPlace(f, seconds + 0.05, next);
          flierPlace(f, seconds, spot);
          borne(f.size * 0.8, f.seed, seconds, 0);
          escort.put(SKEIN + PASSERS + i, F);
          flockFigures.hide(i);
          continue;
        }
        flierAt(f, seconds, eye);
        if (lifting) {
          // Those whose way lies near the ledge start on it: they leave it one after another and are on their own way seconds later.
          const dx = fig.x - LIFT.at[0];
          const dy = fig.y - LIFT.at[1];
          const dz = fig.z - LIFT.at[2];
          const near = smooth(LIFT.within, 0.7 * LIFT.within, Math.hypot(dx, dy, dz));
          if (near > 0) {
            const gone = smooth(0, 1, (seconds - LIFT.from - LIFT.spread * hash(i, 31)) / LIFT.takes);
            const held = (1 - gone) * near;
            fig.x -= dx * held;
            fig.y -= dy * held;
            fig.z -= dz * held;
            fig.size *= 1 - near * (1 - smooth(0, 0.06, gone));
          }
        }
        far();
        flockFigures.put(i, fig);
      }
      flockFigures.commit();
      for (let i = 0; i < skein.length; i++) {
        const s = skein[i] as Passer;
        if (approaching && i < SKEIN) {
          skeinFigures.hide(i);
          escort.hide(i);
          continue;
        }
        const bout = smooth(0.25, 0.45, heldAt(seconds, 3.4 + 2 * s.seed, s.seed, 0.3));
        const y = s.y + 1.2 * Math.sin(at * 0.6 + s.seed * 20);
        // Once the wall is through nothing glides: they beat away at full stroke.
        const alarm = lp === null ? smooth(BORE + 0.1, BORE + 0.6, seconds) : 0;
        const amp = i < SKEIN ? 0.25 + 0.75 * Math.max(bout, alarm) : lp === null ? 0.7 + 0.3 * alarm : 1;
        if (lp === null) {
          straight(s.x + s.vx * (seconds - s.t), y, s.z + s.vz * (seconds - s.t), s.vx, 0.72 * Math.cos(seconds * 0.6 + s.seed * 20), s.vz, s.size, s.seed, seconds, amp);
          escort.put(i, F);
          skeinFigures.hide(i);
          continue;
        }
        circuit(s.x + s.vx * (at - s.t), y, s.z + s.vz * (at - s.t), s.vx, 0.72 * Math.cos(at * 0.6 + s.seed * 20), s.vz, s.seed < 0.5 ? 1 : -1, s.size, s.seed, amp, eye);
        far();
        skeinFigures.put(i, fig);
      }
      const lead = at - BORE;
      // In the film they are bodies that leave the ground; the card loop keeps its circuits.
      fleet.draw(lp === null ? FLEEING : 0);
      for (let i = 0; i < FLEEING; i++) {
        if (lp === null) {
          if (lead < -2.4) fleet.hide(i);
          else {
            const bird = leavers[i] as Leaver;
            const tau = leaving(bird, seconds, F);
            const feet = launches[i];
            fleet.put(i, F, 0, launchSails(bird, tau), feet ? launchLegs(bird, tau, F.legs, feet) : undefined);
          }
          skeinFigures.hide(SKEIN + PASSERS + i);
          continue;
        }
        const side = (i - (FLEEING - 1) / 2) / FLEEING;
        // Low over the water before the wall, a wing's length over it, pale against the dark of the stacks and the green of the wall.
        if (i < 6) {
          // Staged for the bore's key: six flee toward its lens across the middle of the frame, each about a tenth of it wide, dark against the white water.
          const far = [44, 35, 52, 40, 33, 48][i] as number;
          const off = ([-19, -10, -3, 6, 13, 21][i] as number) + 5;
          const vx = -gateRight[0] * 10 - gateAhead[0] * 12;
          const vz = -gateRight[1] * 10 - gateAhead[1] * 12;
          const x = gateEye[0] + gateAhead[0] * far + gateRight[0] * off + vx * lead;
          const z = gateEye[2] + gateAhead[1] * far + gateRight[1] * off + vz * lead;
          const y = 2.5 + (1.6 * ((i * 3) % 4)) / 4 + 0.5 * lead + 0.4 * Math.sin(at * 1.3 + i);
          if (lp === null) airborne(x, y, z, vx, 0.5, vz, 1.15 + 0.3 * hash(i, 5), hash(i, 7), seconds, 1, eye);
          else circuit(x, y, z, vx, 0.5, vz, i % 2 === 0 ? 1 : -1, 1.15 + 0.3 * hash(i, 5), hash(i, 7), 1, eye);
          fig.tone = 0.42 + 0.16 * hash(i, 9);
          skeinFigures.put(SKEIN + PASSERS + i, fig);
          continue;
        }
        const x = flee[0] + side * 42 - 14 * lead + 3 * Math.sin(i * 2.4);
        const z = flee[1] - 22 - (24 * ((i * 5) % 7)) / 7 + 12 * lead;
        const y = 2.4 + (2.6 * ((i * 3) % 4)) / 4 + 0.5 * lead + 0.4 * Math.sin(at * 1.3 + i);
        if (lp === null) airborne(x, y, z, -14, 0.5, 12, 0.62 + 0.5 * hash(i, 5), hash(i, 7), seconds, 1, eye);
        else circuit(x, y, z, -14, 0.5, 12, i % 2 === 0 ? 1 : -1, 0.62 + 0.5 * hash(i, 5), hash(i, 7), 1, eye);
        skeinFigures.put(SKEIN + PASSERS + i, fig);
      }
      if (lp === null) fleet.commit();
      // While the lens is far out at sea none of them is a pixel wide: not drawn.
      const escorted = lp === null && lens === null;
      // The crowd over the colony is drawn where a lens is near enough to tell one of it from the specks of the flock.
      const off = Math.hypot(eye[0] - COLONY.x, eye[2] - COLONY.z);
      const crowded = off < 540;
      // They come up out of nothing as the lens nears, so that none is seen to start.
      const grown = smooth(540, 430, off);
      escort.draw(escorted ? SKEIN + PASSERS + LOW + (crowded ? ROOK : 0) : 0);
      if (escorted) {
        for (let i = 0; crowded && i < ROOK; i++) {
          const f = rooks[i] as Flier;
          flierPlace(f, seconds - 0.05, was);
          flierPlace(f, seconds + 0.05, next);
          flierPlace(f, seconds, spot);
          borne(f.size * grown, f.seed, seconds, 0);
          escort.put(SKEIN + PASSERS + LOW + i, F);
        }
        escort.commit();
      }
      landers.forEach((l, i) => {
        // In the loop both are down: the one the key has a moment from the ground has landed, and neither is seen to come in twice.
        const tau = lp === null ? seconds - l.t : Math.max(0.8, T0 - l.t);
        const bed = ground(l.at[0], l.at[1]);
        const slot = SKEIN + PASSERS + FLEEING + i;
        if (tau < 0) {
          // Coming down: the legs reach for the ground, the sails cup the air.
          const b = -tau;
          const dist = b < 2 ? b * (1.2 + 2.95 * b) : 14.2 + 13 * (b - 2);
          const high = 0.2 * dist + 0.3 * (1 - Math.exp(-b * 3)) + 1.9 * l.size;
          const speed = b < 2 ? 1.2 + 5.9 * b : 13;
          airborne(l.at[0] - Math.sin(l.yaw) * dist, bed + high, l.at[1] - Math.cos(l.yaw) * dist, Math.sin(l.yaw) * speed, -0.2 * speed, Math.cos(l.yaw) * speed, l.size, l.seed, seconds, 1, eye);
          if (b < 1.5) fig.cell = 3;
          skeinFigures.put(slot, fig);
          standers.hide(i);
        } else {
          // Down: it stands with a sail still out, shuts it, and looks about.
          Object.assign(fig, placed());
          fig.cell = tau < 2.2 ? 2 : 1;
          fig.size = l.size * 0.62;
          fig.turn = l.yaw;
          fig.x = l.at[0];
          fig.z = l.at[1];
          fig.y = bed;
          fig.sway = 0.05 * Math.exp(-tau * 3) * Math.cos(tau * 5.5);
          fig.limbs[0] = (heldAt(seconds, 1.6, l.seed) - 0.5) * 0.6;
          fig.limbs[1] = 0.25 * Math.sin(tau * 9) * Math.exp(-tau * 1.2) + (lp === null ? 0 : 0.07 * Math.sin(2 * TAU * lp + l.seed * 9));
          standers.put(i, fig);
          skeinFigures.hide(slot);
        }
        rig.setDisc(discs, feeders.length + i, l.at[0], l.at[1], 1.2 * l.size, 0.3 * smooth(-0.5, 0.2, tau));
      });
      skeinFigures.commit();
      standers.commit();
      for (let i = 0; i < SWOOP.length; i++) {
        if (lp === null) swoopFigures.hide(i);
        else {
          swoopAt(i, eye);
          swoopFigures.put(i, fig);
        }
      }
      swoopFigures.commit();
    },
    dispose: () => {
      for (const m of [runnerSheet, perchedSheet, airSheet]) {
        m.body.dispose();
        m.mirror.dispose();
        m.shade.dispose();
        m.late.dispose();
      }
      bodySheet.body.dispose();
      airBodies.body.dispose();
      airBodies.mirror.dispose();
      flight.dispose();
      fleet.dispose();
      escort.dispose();
      bodySheet.mirror.dispose();
      waderWater.dispose();
      bodies.dispose();
      for (const figures of [runners, colonyFigures, standers, flockFigures, skeinFigures, swoopFigures]) figures.dispose();
      roostBodies.dispose();
      roostMaterials.body.dispose();
      roostMaterials.mirror.dispose();
      roostContacts.geometry.dispose();
      roostContacts.material.dispose();
      mats.dispose();
      splash.dispose();
      thrown.dispose();
      feedingPull.dispose();
    },
  };
}
