export type WideRole = 'walker' | 'resting' | 'scout' | 'sentinel';
export type ShoreRole = 'watch' | 'calf' | 'middle' | 'near';

export interface Beat {
  /** Load, arrive, hold, release. Relative to the shot's gesture clock. */
  time: readonly [number, number, number, number];
  /** Pelvis displacement in body lengths, then rib-cage pitch and roll in radians. */
  mass: readonly [number, number, number, number, number];
  /** Neck flexion and turn, the two strongest at the muzzle. */
  attention: readonly [number, number];
  ribs: number;
}

export const WIDE_REPLANT = { leg: 3, at: 2.27, by: [-0.10, 0.33] as [number, number] };
export const REPLANT_SECONDS = 0.6;

export const WIDE_BEATS: Record<WideRole, readonly Beat[]> = {
  walker: [],
  resting: [
    { time: [1.88, 2.34, 2.67, 3.95], mass: [0.032, 0.036, -0.058, -0.038, 0.018], attention: [-0.15, -0.46], ribs: 0.025 },
  ],
  scout: [
    { time: [1.89, 2.24, 2.53, 2.94], mass: [0.055, -0.048, -0.13, -0.022, -0.025], attention: [-0.028, 0.29], ribs: 0.025 },
    { time: [2.59, 3.15, 3.65, 4.35], mass: [-0.047, -0.070, 0.12, 0.082, 0.055], attention: [0.21, -0.14], ribs: -0.018 },
  ],
  sentinel: [
    { time: [2.18, 2.65, 3.45, 4.22], mass: [0.072, 0.055, -0.16, -0.065, -0.047], attention: [-0.10, -0.4], ribs: 0.048 },
  ],
};

export const SHORE_BEATS: Record<ShoreRole, readonly Beat[]> = {
  watch: [
    { time: [-2.07, -1.48, -1.11, -0.31], mass: [0.082, -0.054, 0.081, 0.041, -0.082], attention: [0.11, -0.37], ribs: 0.041 },
    { time: [0.67, 1.44, 1.67, 2.90], mass: [-0.08, -0.044, -0.06, -0.061, 0.052], attention: [-0.085, 0.48], ribs: -0.022 },
  ],
  calf: [
    { time: [0.20, 0.77, 1.16, 1.75], mass: [-0.084, -0.082, -0.10, -0.044, 0.074], attention: [-0.14, -0.51], ribs: 0.05 },
    { time: [1.24, 1.77, 2.20, 3.00], mass: [0.081, 0.035, 0.082, 0.041, -0.028], attention: [0.10, 0.19], ribs: -0.017 },
  ],
  middle: [
    { time: [-2.48, -1.97, -1.73, -1.09], mass: [-0.055, -0.11, 0.14, 0.074, 0.068], attention: [-0.062, 0.37], ribs: -0.037 },
    { time: [-1.1, -0.58, -0.49, -0.15], mass: [0.063, 0.026, -0.11, -0.06, -0.06], attention: [-0.074, -0.26], ribs: 0.039 },
  ],
  near: [
    { time: [0.14, 0.54, 0.79, 1.26], mass: [-0.125, -0.073, 0.17, 0.064, 0.083], attention: [-0.063, -0.14], ribs: 0.045 },
    { time: [1.25, 1.84, 2.12, 2.81], mass: [0.081, 0.054, -0.10, -0.085, -0.045], attention: [-0.089, 0.19], ribs: -0.034 },
  ],
};

export function bell([on, arrive, hold, off]: Beat['time'], t: number): number {
  if (t <= on || t >= off) return 0;
  const v = t < arrive ? (t - on) / (arrive - on) : t > hold ? (off - t) / (off - hold) : 1;
  return v * v * (3 - 2 * v);
}
