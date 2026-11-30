export type FeedingRole = 'rake' | 'survey' | 'browse';

interface FeedingAct {
  fore: number;
  side: number;
  rise: number;
  pitch: number;
  roll: number;
  reach: number;
  turn: number;
  ribs: number;
}

const ease = (a: number, b: number, t: number): number => {
  const u = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return u * u * u * (10 + u * (-15 + 6 * u));
};
const load = (t: number, start: number, bear: number, letGo: number, end: number): number =>
  ease(start, bear, t) * (1 - ease(letGo, end, t));

/** These are upper-body gestures over the existing step. Only the load above the knee is carried by the gesture. */
export function feedingAct(role: FeedingRole, t: number): FeedingAct {
  if (role === 'rake') {
    const weight = load(t, -0.48, 0.15, 0.24, 0.78);
    return { fore: 0.075 * weight, side: -0.058 * weight, rise: -0.018 * weight, pitch: -0.045 * weight, roll: -0.024 * weight, reach: 0, turn: -0.095 * load(t, -0.24, 0.18, 0.35, 0.75), ribs: 0.019 * load(t, -1.02, -0.53, -0.28, 0.22) };
  }
  if (role === 'survey') {
    const weight = load(t, -0.22, 0.25, 0.31, 0.92);
    const check = load(t, -0.05, 0.42, 0.58, 1.07);
    return { fore: -0.038 * weight, side: -0.073 * weight, rise: -0.03 * weight, pitch: 0.029 * weight, roll: -0.031 * weight, reach: 0.051 * check, turn: -0.145 * check, ribs: 0.018 * load(t, -0.30, 0.24, 0.48, 1.04) };
  }
  const weight = load(t, -0.15, 0.39, 0.61, 1.36);
  const rake = load(t, -0.10, 0.44, 0.57, 1.18);
  return { fore: 0.108 * weight, side: 0.08 * weight, rise: -0.035 * weight, pitch: -0.068 * weight, roll: 0.034 * weight, reach: -0.12 * rake, turn: 0.25 * rake, ribs: 0.022 * load(t, 0.30, 0.88, 1.15, 1.76) };
}
    36
