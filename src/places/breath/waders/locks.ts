const LOCKS = 7;
const TAU = 2 * Math.PI;
const hash = (n: number): number => {
  const p = Math.sin(n * 59.83 + 427.1) * 29173.521;
  return p - Math.floor(p);
};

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
