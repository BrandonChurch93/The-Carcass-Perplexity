type Field = (x: number, z: number) => number;
export const EAST_BELT = { minX: -34.3, maxX: -25.0, minZ: 21.0, maxZ: 36.0 };
const { minX, maxX, minZ, maxZ } = EAST_BELT;
const s = (t: number): number => {
  const x = Math.max(0, Math.min(t, 1));
  return x * x * (3 - 2 * x);
};

/** A short shelf of broken bedding on the east bank. The connected sea crossing is old land; no earth is added into
 * the channel and no point changes wet/dry sides. Use a slow shore tangent and a hard bound on dryward reach. */
export function makeEastShoulder(sea: number, center: (z: number) => number, stock: Field, noise: Field) {
  const starts = new Map<number, number>();
  const root = (i: number): number => {
    const prior = starts.get(i);
    if (prior !== undefined) return prior;
    const z = i / 2;
    const xc = center(z);
    let wet = xc, found = Infinity;
    for (let x = xc + 0.2; x < -23.5; x += 0.20) {
      if (stock(x, z) < sea) { wet = x; continue; }
      if (stock(x + 0.25, z) < sea || stock(x + 0.48, z) < sea) continue;
      let a = wet, b = x;
      for (let k = 0; k < 11; k++) {
        const m = (a + b) * 0.5;
        if (stock(m, z) < sea) a = m; else b = m;
      }
      found = (a + b) * 0.5;
      break;
    }
    starts.set(i, found);
    return found;
  };
  const section = (x: number, z: number): [number, number] => {
    if (x <= minX || x >= maxX || z <= minZ || z >= maxZ) return [0, 0];
    const i = Math.floor(2 * z), t = 2 * z - i;
    const a = root(i), b = root(i + 1);
    if (!Number.isFinite(a + b)) return [0, 0];
    const blend = s(t);
    const q = x - (a + (b - a) * blend);
    if (q <= -0.4 || q >= 3.35) return [q, 0];
    const joint = Math.abs(a - b);
    const confidence = 1 - 0.82 * s((joint - 0.53) / 0.85);
    // The solid body's footprint reaches the fine tips well beyond its nominal anchor. End the bevel
    // north of that whole sweep plus the filtering collar in the baked field, not just outside its root.
    const bodyPad = s((z - 23.98) / 0.72);
    const w = confidence * bodyPad * s((x - minX) / 0.85) * s((maxX - x) / 0.7)
      * s((z - minZ) / 3.4) * s((maxZ - z) / 3.4)
      * s((q + 0.4) / 0.40) * (1 - s((q - 1.71) / 1.64));
    return [q, w];
  };
  const coverage = (x: number, z: number): number => section(x, z)[1];
  const needsMesh = (x: number, z: number): boolean => {
    const [q, w] = section(x, z);
    return q > -0.34 && q < 2.8 && w > 0.055;
  };
  const height = (x: number, z: number, laid: number): number => {
    const over = laid - sea;
    if (over <= 0.020) return laid;
    const [q, w] = section(x, z);
    if (!w) return laid;
    // A first low plate is sloped, where the swash polishes it; short raised spalls farther out are separated by shallow,
    // uneven cuts. The old stepped shelf takes over dryward. Nothing is raised or resampled on the water side.
    const broken = noise(x * 2.8 + 3.1, z * 1.3 + 9.0);
    const rib = q - 0.69 - 0.47 * (noise(z * 0.79, 3.5) - 0.5);
    const stone = 0.078 * (0.25 + 0.75 * broken) * s(rib / 0.34);
    const split = 0.052 * (1 - s(Math.abs(rib - 0.58) / 0.15)) * s((broken - 0.26) / 0.46);
    const cap = 0.060 + Math.max(0, q) * 0.26 + stone - split;
    const cut = Math.min(over - 0.02, Math.max(0, over - cap));
    return laid - 0.90 * w * s((over - 0.020) / 0.085) * cut;
  };
  return { coverage, needsMesh, height };
}
