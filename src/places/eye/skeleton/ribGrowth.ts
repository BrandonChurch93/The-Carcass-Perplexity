type Point = [number, number, number];
type Surface = (x: number, z: number, pad?: number) => number;
export type Root = { points: Point[]; radius: number };
export type CrustScale = { foot: Point[]; shoulder: Point[]; crown: Point; tone: number };

const ridges = 7;
const hash = (a: number, b: number, c: number): number => {
  const v = Math.sin(179.3 * a + 17.7 * b + 87.8 * c) * 43758.5453;
  return v - Math.floor(v);
};

export function ribGrowth(deposits: readonly Point[], floorAt: Surface, boneAt: Surface, inside: (x: number, z: number) => number, sunk: number): {
  scales: CrustScale[]; roots: Root[];
} {
  const scales: CrustScale[] = [];
  const roots: Root[] = [];
  const stone = (x: number, z: number): number => Math.max(sunk, floorAt(x, z, 1));
  const seat = (x: number, z: number, pad = 0): number => {
    const rock = stone(x, z);
    const bone = boneAt(x, z, pad);
    return bone > rock && bone < rock + 0.088 ? bone : rock;
  };
  deposits.forEach(([ax, ay, az], i) => {
    const drift = 0.8 + 3.0 * hash(i, 13, 1);
    // Bone and floor each carry their own crust. A plate must not span from one down to the other.
    for (let j = 0; j < 4; j++) {
      const angle = drift + 5.4 * hash(i, j, 3);
      const off = j ? 0.014 + 0.037 * hash(i, j, 7) : 0.008;
      const x = ax + off * Math.cos(angle), z = az + off * Math.sin(angle);
      const floor = stone(x, z);
      const onBone = j === 0;
      const reach = onBone ? boneAt(x, z, 1) : floor;
      if (inside(x, z) < 1.37 || Math.abs(reach - ay) > 0.060 || (onBone && reach - floor < 0.004)) continue;
      const radius = onBone ? 0.007 + 0.007 * hash(i, j, 1) : 0.013 + 0.018 * hash(i, j, 1) ** 1.7;
      const rise = radius * (0.18 + 0.18 * hash(i, j, 5));
      const foot: Point[] = [];
      const shoulder: Point[] = [];
      let gap = 0;
      for (let k = 0; k < ridges; k++) {
        const t = angle + (k + 0.39 * (hash(i, j, k + 23) - 0.5)) * 2 * Math.PI / ridges;
        const broken = 0.61 + 0.49 * hash(i, j, k + 35);
        const dx = Math.cos(t) * radius * broken * (onBone ? 1.12 : 1.40);
        const dz = Math.sin(t) * radius * broken;
        const at = (f: number, y: number): Point => {
          const u = x + f * dx, v = z + f * dz;
          const support = onBone ? boneAt(u, v, 1) : stone(u, v);
          if (Math.abs(support - reach) > 0.014) gap++;
          const base = Math.max(reach - 0.007, Math.min(reach + 0.006, support));
          return [u, base + y, v];
        };
        foot.push(at(1, -0.004));
        shoulder.push(at(0.58 + 0.21 * hash(i, j, k + 47), rise * (0.22 + 0.53 * hash(i, j, k + 58))));
      }
      if (gap < 3) scales.push({ foot, shoulder, crown: [x, reach + rise * 0.83, z], tone: 0.14 + 0.50 * hash(i, j, 77) });
    }
    if (i % 2 !== 0) return;
    // Root tips climb the low surfaces rather than making a bridge from point to point in the air.
    for (let j = 0; j < 3; j++) {
      const angle = drift + 0.8 * (j - 1);
      const reach = 0.081 + 0.035 * hash(i, j, 59);
      const points: Point[] = [];
      let acrossBone = false;
      for (let k = 0; k <= 13; k++) {
        const t = k / 13;
        const f = reach * (1 - t * 1.45);
        const bow = Math.max(0, Math.sin(Math.PI * t));
        const u = ax + f * Math.cos(angle) + Math.sin(angle) * bow * 0.010;
        const v = az + f * Math.sin(angle) + Math.cos(angle) * bow * 0.014;
        if (inside(u, v) < 1.32) break;
        const bottom = stone(u, v);
        const top = seat(u, v);
        const grip = Math.min(0.043, top - bottom);
        const target = bottom + grip * Math.min(1, t * 4) + 0.004 * bow - (k ? 0 : 0.004);
        const prior = points.at(-1)?.[1] ?? target;
        const y = Math.max(prior - 0.012, Math.min(prior + 0.012, target));
        acrossBone ||= grip > 0.010 && top - y < 0.012;
        points.push([u, y, v]);
      }
      if (acrossBone && points.length > 9) roots.push({ points, radius: 0.0030 + 0.0026 * hash(i, j, 8) });
    }
  });
  return { scales, roots };
}
