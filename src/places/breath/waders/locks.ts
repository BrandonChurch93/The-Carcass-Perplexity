const LOCKS = 7;
const TAU = 2 * Math.PI;
const hash = (n: number): number => {
  const p = Math.sin(n * 59.83 + 427.1) * 29173.521;
  return p - Math.floor(p);
};

/** Draw-only tailoring of a wet lock. Stagger the crown and give a few of the outer cords more slack. */
export function raisedLock(seed: number, n: number, root: boolean) {
  const key = seed + n * 21.34;
  const a = hash(key + 5.2);
  const b = hash(key + 9.7);
  const loose = a > 0.78;
  return {
    crown: n < 5 ? 0.76 + 0.16 * b : loose ? 0.61 + 0.16 * b : 0.65 + 0.29 * b,
    angle: (hash(key + 14.5) - 0.5) * Math.PI * (loose ? 0.49 : 0.92),
    reach: root ? 0.23 + 0.16 * a + (loose ? 0.16 : 0) : 0.25 + 0.19 * a,
    fall: 0.24 + 0.15 * b,
    loft: root ? (loose ? 0.36 + 0.19 * b : 0.037 + 0.16 * a) : 0.13 + 0.35 * a,
    hook: (hash(key + 2.17) - 0.5) * (loose ? 1.2 : 0.63),
    fine: root ? (loose ? 0.45 + 0.11 * b : 0.54 + 0.18 * hash(key + 11.8)) : 0.55 + 0.27 * b,
  };
}

/** Shape an already solved strand, preserving its last station for the water and drip solve. */
export function drape(path: Float64Array, count: number, root: readonly number[], release: readonly number[], gather: readonly number[], lift: number): void {
  const end = (count - 1) * 3;
  for (let i = 0; i < count - 1; i++) {
    const t = i / (count - 1);
    const s = 1 - t;
    for (let j = 0; j < 3; j++) {
      const value = path[i * 3 + j] as number;
      const droop = s * s * (s * (root[j] as number) + 3 * t * (release[j] as number))
        + t * t * (3 * s * (gather[j] as number) + t * (path[end + j] as number));
      path[i * 3 + j] = value + lift * (droop - value);
    }
  }
}

interface LockGuide {
  angle: number;
  out: number;
  length: number;
  weight: number;
  phase: number;
  thickness: number;
  flare: number;
}

/** The outer roots cluster around seven separate cores. Each lock has an axis and a shared gravity response. */
export function lockGuide(seed: number, n: number, core: number): LockGuide {
  const r = Math.max(0, n - core);
  const inside = n < core;
  const group = inside ? -1 : r % LOCKS;
  const member = inside ? n : Math.floor(r / LOCKS);
  const key = seed * 7.13 + group * 5.71;
  const spread = (member === 0 ? 0 : member === 1 ? -1 : 1) * (0.13 + 0.07 * hash(key + 0.17));
  const angle = inside ? n * 2.4 : (group + 0.37 * hash(key + 10.1)) / LOCKS * TAU + spread;
  return {
    angle,
    out: inside ? 0.14 + 0.047 * n : 0.57 + 0.36 * hash(key + 4.7) + 0.025 * member,
    length: inside ? 0.62 + 0.063 * n : 0.71 + 0.36 * hash(key + 9.3) + 0.060 * (member - 1),
    weight: 0.29 + 0.45 * hash(key + 12.3),
    phase: hash(key + 6.32) * TAU,
    thickness: inside ? 0.034 - 0.0029 * n : 0.022 + 0.013 * hash(key + 3.17) - 0.004 * member,
    flare: inside ? 0.3 + 0.12 * hash(key + 33.1) : 0.54 + 0.33 * hash(key + 33.1),
  };
}
