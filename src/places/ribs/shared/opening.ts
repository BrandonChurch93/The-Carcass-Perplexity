// The staging of the approach (the film's first shot, ribs-01): the weather the camera comes in through. Everything here is a function of the
// seconds of the place, and all of it is exactly nothing from the last frame of the approach on: the strait's shot runs on in the same move,
// in the place's own light. Whoever stages for the approach reads its weights here and branches on zero.
import { shotSpan } from './anchors';
import { loopPhase, stagedSeconds } from './stage';

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

let span: { from: number; to: number } | null = null;

/** True while the camera stands in the approach (never in the card loop). */
export function inOpening(): boolean {
  if (loopPhase() !== null) return false;
  span ??= shotSpan('ribs-01');
  const staged = stagedSeconds();
  return staged >= span.from && staged < span.to;
}

/** The seconds every staging of the approach has gone back to the place's own by: frame 960 of 1041. */
export const OPENING_END = 16;

/**
 * How far the cloud is shut over the blades. The restaged opening has no shut cloud: the blades stand pale in the sun's shaft under a
 * dark sky from the first frame. Kept so that whoever read it reads nothing.
 */
export function cloudShut(_seconds: number): number {
  return 0;
}

/** 1 as the film opens, 0 from OPENING_END on and outside the approach: the weight of whatever eases back over the whole approach. */
export function openingWeight(seconds: number): number {
  return inOpening() ? 1 - smooth(0, OPENING_END, seconds) : 0;
}

/** How dark the near blade stands against the break. The restaged opening has no black blade: nothing, always. */
export function openingDark(_seconds: number): number {
  return 0;
}

/** The light of the break as the film opens: it comes up through the first two seconds, and goes with the dark. 0 outside the approach. */
export function openingLight(seconds: number): number {
  return inOpening() ? (0.6 + 0.4 * smooth(0, 2, seconds)) * (1 - smooth(2.6, 7.6, seconds)) : 0;
}

// ---- The staging of the restaged opening: the facts every folder keys off. World metres and seconds of the place (the film's first frame is 0). ----
// The lens itself is `openingCamera(seconds)` and `approachEye(seconds)` in ../cameras: it opens at (580, 885), 2.6 m over the still
// sea above a trough of a heavy swell and 280 m off the near flank of the outer right blade (OR), looking north-west (yaw -29 degrees,
// 12 degrees up) on a 29.5 degree lens (50 degrees wide), and slews 5 degrees left onto its mark through the first 2.4 s. It runs 40
// degrees west of north at 86 m/s and rides the long swell: lifted to 8.3 m at 1.5 s, down to 2.9 m over the next trough at 3.1 s (it
// follows the water down only a third of the way under 3.8 m: OPEN.floor), up again, carried to 8.8 m over the last swell at 9.4 s, and
// so on, slowing onto the old move (its own from 16 s) and crossing the shore's edge at x = -190 at 13.2 s.
// In the first frame OR is a wall over the right four tenths of the frame, L1 stands pale in the left third from the sea to a quarter
// from the top, and the far cage stands between them. OR is gone through the right edge at 1.6 s and R1, whose point alone stood clear of it, has come out from behind it. The
// tip of L1 is inside the frame until 3.5 s; R1's until 10 s. The lens widens from 3 s to 10 s.

/**
 * The strike: the swell breaks on the shore's edge before the seaward foot of the near blade, twice, as two pulses of different size:
 * a lesser one that is up as the film opens and drains, and then the breaker, the one large event of the approach. `foot` is the
 * middle of the burst (before L1's foot as seen from the lens the whole way in from the east: 40 m west of the line from the lens
 * to the foot in the first seconds, on it at 6.4 s, when the breaker stands full, so its mass hangs on the blade's lee and not
 * across the gap; from then it slides right against the blade as the lens sweeps west), `half` its half length along the shore (x), `times` the seconds the water of
 * each pulse first leaves the sea, `height` the metres the first climbs (L1 is 430 m), `rises` the seconds its head takes to stand
 * at full height (thrown water slowed by the air, not a stone), `hangs` the seconds from leaving the sea to all of it being down, and
 * `lesser` the second pulse's height as a part of the first: more than one, the second is the breaker.
 * The first pulse left the sea two seconds before the film opens: it stands at its full height inside the first second, half as wide
 * as L1's foot, and has drained back by 3 s. The breaker goes up at 2.8 s on the next crest of the set, stands 150 m up the blade
 * between 5 s and 7 s with the lens 300 m off (half the frame's height), and comes down as a veil across the gap as the lens passes
 * 141 m south of `foot` at 9.2 s; it is thin air by 10 s.
 * The sun is behind the lens' left shoulder: the bursts are lit from the front, pale against the blade's shaded foot and the dark sky.
 */
export const STRIKE = {
  blade: 'L1',
  foot: [-25, 0, 335] as [number, number, number],
  half: 80,
  times: [-2.0, 2.8] as [number, number],
  height: 100,
  rises: 2.1,
  hangs: 9,
  lesser: 1.5,
};

const OR_SLAM = {
  blade: 'OR', foot: [466, 0, 626] as [number, number, number], out: [-0.3, 0.954] as [number, number],
  half: 30, time: -0.95, height: 90, lean: [0.5, -0.3] as [number, number],
};

/**
 * What the sea draws of the approach, in order: the slam and then the breaker. Each is one sea of the set: `blade` the stone it meets,
 * `foot` where it meets it at the waterline, `out` the way from the stone to the open water there (a unit vector, x and z), `half` its
 * half length along the foot, `time` the seconds its water first leaves the sea and `height` the metres the tallest of it climbs.
 * The slam is the one event of the film's first two seconds: a sea breaks on the south west face of the outer right blade (OR), the
 * stone nearest the lens (280 m off as the film opens, 200 m at 1 s), and its water stands before the dark wet foot of that wall. It
 * left the sea 0.95 s before the film opens, so the first frame has it rising at the wall's foot, a fifth of the frame high; it stands
 * half the frame high at 1 s, and its fall and its mist cross the right of the view as the lens passes at 1.5 to 2 s. The foot is at
 * 0.60 of the frame's width in the first frame, 0.74 at 0.67 s, 0.91 at 1.33 s, and out of it at 1.7 s. Its height is 90 and not more
 * for the cost of its cards near the lens: at 130 the frame at 1 s cost a quarter more than without it, at 90 a fifth.
 * `lean`, where a row has it, is the way that water climbs the stone: metres along x and z for each metre up. The slam's is 0.5 east
 * and 0.3 north (z falls to the north) for each metre up, the face of OR over [466, 626]: it goes up the dark wall above its own foot
 * and stays in frame, with the line of the burst still broadside to the lens as `out` sets it. A row without it leans as the sea finds.
 * The breaker is STRIKE's second pulse, to the number. STRIKE's first pulse, the lesser one on L1's foot, is not a row here: it left the
 * sea two seconds before the film opens, and the sea draws what is left of it, the white water lying at that foot and running off the
 * stone, from STRIKE's own numbers. So the eye is given one event at a time. STRIKE's numbers stay, for that and for the air's hole in
 * the fog.
 */
export const STRIKES: readonly { blade: string; foot: [number, number, number]; out: [number, number]; half: number; time: number; height: number; lean?: [number, number] }[] = [
  OR_SLAM,
  { blade: STRIKE.blade, foot: STRIKE.foot, out: [0, 1], half: STRIKE.half, time: STRIKE.times[1], height: STRIKE.height * STRIKE.lesser },
];

/** The low break on the torn seaward side of the OR slam. The lit strip follows the foot and lean of the existing strike. */
const gl = (n: number): string => Number.isInteger(n) ? `${n}.0` : `${n}`;
export const OR_CATCH_GLSL = /* glsl */ `
float openingOrCatch(vec3 p, float seconds) {
  float age = seconds - (${gl(OR_SLAM.time)});
  float turns = smoothstep(0.23, 1.32, age) * (1.0 - smoothstep(1.54, 2.78, age));
  if (turns <= 0.0) return 0.0;
  vec2 outToSea = vec2(${gl(OR_SLAM.out[0])}, ${gl(OR_SLAM.out[1])});
  vec2 fromClimb = p.xz - vec2(${gl(OR_SLAM.foot[0])}, ${gl(OR_SLAM.foot[2])}) - p.y * vec2(${gl(OR_SLAM.lean[0])}, ${gl(OR_SLAM.lean[1])});
  float along = dot(fromClimb, vec2(-outToSea.y, outToSea.x));
  float seaward = dot(fromClimb, outToSea);
  vec2 strip = vec2((along + 10.0 + 0.12 * p.y) / 31.0, (seaward - 7.0) / 26.0);
  float pool = 1.0 - smoothstep(0.18, 1.0, dot(strip, strip));
  float aboveFoot = smoothstep(1.2, 11.0, p.y) * (1.0 - smoothstep(42.0, 86.0, p.y));
  return turns * pool * aboveFoot;
}`;

/** Seconds since strike `n` (0 or 1) left the sea, negative before it. */
export function strikeAge(seconds: number, n: 0 | 1): number {
  return seconds - STRIKE.times[n];
}

/**
 * The flock: kite-wings peel off the seaward face of L1 and stream across the frame toward the gap and R1, from before the first frame
 * (the stream is already 300 m long at frame 0) until `until`. `from` is the ledge they leave (on L1's south-east face, 150 m up),
 * `toward` the point they make for (high in the gap between the tips, over the strait), `speed` their metres a second, `swirl` the middle
 * of the many small ones that turn round the tips. All of it stays north of z = 300 and over 60 m up: the lens passes under it.
 */
export const FLOCK = {
  from: [-235, 150, 70] as [number, number, number],
  toward: [140, 230, -330] as [number, number, number],
  speed: 22,
  began: -14,
  until: 12,
  swirl: [-128, 440, -200] as [number, number, number],
};

/**
 * The shaft: the one break of low sun. It lies on the seaward face of L1 and the water before its foot from before the first frame,
 * `radius` metres wide on the ground, holds there until `stays`, and has walked to the film's own break by OPENING_END.
 * The sun stands behind the lens (SUN.toward is south and 38 degrees up), so a face turned to the sea is lit flat on and warm.
 */
export const SHAFT_TARGET = { x: -300, z: 230, radius: 260, stays: 7 };

/** A shader of the approach alone: the film's text with pieces of it swapped. The film's own text is not touched, and is what every later frame is drawn with. */
export function openingText(film: string, swaps: readonly (readonly [string, string])[]): string {
  let text = film;
  for (const [from, to] of swaps) {
    if (!text.includes(from)) throw new Error(`The approach's shader has no piece "${from}"`);
    text = text.split(from).join(to);
  }
  return text;
}
