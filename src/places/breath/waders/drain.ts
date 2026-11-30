// A finite release for the survey wader's long lift in the close channel view.
// Its actual last wet tip crosses sea level over wet footing at f5173.08, 0.2181 s
// after the stock lift clock starts. It does not dip again before the cut. The
// brief clearance before that last re-dip is not a second fill of the fringe.
const WET_EXIT = 0.2181;
const CHANNEL_LIFT = 15.35 + 0.3;

export const isChannelLift = (seconds: number, sinceLift: number): boolean =>
  Math.abs(seconds - sinceLift - CHANNEL_LIFT) < 0.000001;

/** Select whole stock beads by birth, never by current fall, position or frame. */
export function surveyRelease(sinceLift: number, fall: number, strand: number, cycle: number, seed: number): boolean {
  const born = sinceLift - fall - WET_EXIT;
  if (born >= 0.46) {
    // The last water hangs in three separate tips. These are their one-off
    // stock births, not a continuing probability that can refill alongside the lift.
    return (strand === 83 && cycle === 7) || (strand === 82 && cycle === 9) || (strand === 89 && cycle === 4);
  }
  const s = Math.sin((seed + strand * 11.57 + cycle * 27.13) * 127.1) * 43758.5453;
  const rank = s - Math.floor(s);
  const portion = born < 0.02 ? 0.95 : born < 0.21 ? 0.68 - 1.5 * born : 0.12;
  return rank < portion;
}
