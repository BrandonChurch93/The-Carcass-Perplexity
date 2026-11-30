// Three courses of exposed mineral shelves at the west bank of the tide channel.
// The new section is keyed to the old sea crossing, not used to edit the channel plan.
type Field = (x: number, z: number) => number;

const MIN_Z = 9;
const MAX_Z = 43;
const SAMPLE = 8;
const MIN_X = -66;
const MAX_X = -35;
const BLEND = 0.96;
export const WEST_BELT = { minX: MIN_X, maxX: MAX_X, minZ: MIN_Z, maxZ: MAX_Z };

const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));
const smooth = (t: number): number => {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};

export function makeWestTreads(sea: number, center: (z: number) => number, stock: Field, noise: Field) {
  const data = new Float64Array((MAX_Z - MIN_Z) * SAMPLE + 5).fill(NaN);
  const trust = new Float32Array(data.length).fill(-1);
  const normal = new Float32Array(data.length).fill(0);
  const blend = new Float32Array(data.length).fill(-1);
  const minRow = MIN_Z * SAMPLE - 2;
  const datum = (row: number): number => {
    const i = row - minRow;
    if (i < 0 || i >= data.length) return Infinity;
    const known = data[i] as number;
    if (!Number.isNaN(known)) return known;
    const z = row / SAMPLE;
    const cx = center(z);
    let wet = Infinity;
    let cross = Infinity;
    // Find the connected shore from the wet side. A floating dry flake is not the bank.
    for (let d = 0.8; d < 27; d += 0.22) {
      const x = cx - d;
      if (stock(x, z) < sea) {
        wet = x;
        continue;
      }
      if (!Number.isFinite(wet) || stock(x - 0.25, z) < sea || stock(x - 0.49, z) < sea) continue;
      let l = x;
      let r = wet;
      for (let k = 0; k < 11; k++) {
        const m = (l + r) * 0.5;
        if (stock(m, z) < sea) r = m; else l = m;
      }
      cross = (l + r) * 0.5;
      break;
    }
    data[i] = cross;
    return cross;
  };
  const confidence = (row: number): number => {
    const i = row - minRow;
    if (i < 0 || i >= trust.length) return 0;
    const known = trust[i] as number;
    if (known >= 0) return known;
    const a = datum(row - 1);
    const b = datum(row);
    const c = datum(row + 1);
    const jump = Math.max(Math.abs(b - a), Math.abs(c - b));
    // Do not join disjoint shelves where the stock zero hops past a flake.
    const w = Number.isFinite(jump) ? 1 - smooth((jump - 0.3) / 0.36) : 0;
    trust[i] = w;
    return w;
  };
  const slopeScale = (row: number): number => {
    const i = row - minRow;
    const known = normal[i] ?? 0;
    if (known) return known;
    // A fresh normal at every 12.5 cm row amplified an oblique shoreline into thin, long slots on the dry plate.
    // Measure a broader tangent and interpolate the correction between its samples, instead of stepping between rows.
    const a = datum(row - 3);
    const b = datum(row + 3);
    const tangent = Number.isFinite(a + b) ? (b - a) * (SAMPLE / 6) : 0;
    const d = Math.hypot(1, clamp(tangent, -1.5, 1.5));
    normal[i] = d;
    return d;
  };
  const softenedConfidence = (row: number): number => {
    const i = row - minRow;
    const known = blend[i] as number;
    if (known >= 0) return known;
    const w = (5 * confidence(row) + 4 * (confidence(row - 1) + confidence(row + 1))
      + 3 * (confidence(row - 2) + confidence(row + 2)) + 2 * (confidence(row - 3) + confidence(row + 3))
      + confidence(row - 4) + confidence(row + 4)) / 25;
    blend[i] = smooth((w - 0.28) / 0.64);
    return blend[i] as number;
  };

  const outset = (x: number, i: number, f: number): number => {
    const a = datum(i);
    const b = datum(i + 1);
    return Number.isFinite(a + b) ? a + (b - a) * f - x : -Infinity;
  };

  // Signed cross-shore metres; zero is the stock shoreline. Turn the section into the
  // local normal so the ramp does not become a wall where the lower channel bends.
  const distance = (x: number, z: number): number => {
    if (z <= MIN_Z || z >= MAX_Z || x <= MIN_X || x >= MAX_X || x > center(z) - 1) return -10;
    const t = z * SAMPLE;
    const i = Math.floor(t);
    const f = t - i;
    const dx = outset(x, i, f);
    if (dx < -6 || dx > 8.6) return -10;
    const a = slopeScale(i);
    return dx / (a + (slopeScale(i + 1) - a) * smooth(f));
  };
  const envelope = (q: number, x: number, z: number): number => {
    if (q <= -1.9 || q >= 6.8) return 0;
    return smooth((z - MIN_Z) / 7) * smooth((MAX_Z - z) / 7.5)
      * smooth((x - MIN_X) / 1.7) * smooth((MAX_X - x) / 1.4)
      * smooth((q + 1.9) / 0.75) * smooth((6.8 - q) / 1.8);
  };
  const trusted = (q: number, x: number, z: number): number => {
    const w = envelope(q, x, z);
    if (w === 0) return 0;
    const t = z * SAMPLE;
    const i = Math.floor(t);
    const f = t - i;
    const dx = outset(x, i, f);
    const a = softenedConfidence(i);
    // A normal is for the cross section, not its footprint. Blend to stock laterally at the back, even at an oblique bank.
    const back = 1 - smooth((dx - 4.4) / 4.2);
    return w * back * (a + (softenedConfidence(i + 1) - a) * smooth(f));
  };
  const coverage = (x: number, z: number): number => trusted(distance(x, z), x, z);
  const needsMesh = (x: number, z: number): boolean => {
    const q = distance(x, z);
    return q > -0.84 && q < 4.8 && trusted(q, x, z) > 0.16;
  };
  // A short oblique fault, selected independently for each package of beds.
  // The joints die into the tread, and on a few courses the lip is chipped off one side.
  const brokenBed = (q: number, z: number): number => {
    if (q <= 0.75 || q >= 5.8) return 0;
    const slot = Math.floor(z / 2.4);
    let cut = 0;
    for (let i = slot - 1; i <= slot + 1; i++) {
      const seed = noise(i * 7.3, 19.1);
      const middle = 1.2 + 3.7 * noise(i * 13.1, 23.4);
      const radius = 0.7 + 1.0 * noise(i * 3.9, 11.2);
      const across = q - middle;
      if (Math.abs(across) > radius) continue;
      const span = 1 - smooth((Math.abs(across) - radius * 0.45) / (radius * 0.55));
      const angle = (noise(i * 8.7, 6.5) - 0.48) * 1.65;
      const step = 0.10 * (smooth((across - 0.15) / 0.1) - 0.5);
      const offset = z - (i * 2.4 + 0.55 + 1.25 * seed + across * angle + step);
      const gap = 1 - smooth(Math.abs(offset) / (0.075 + 0.10 * seed));
      const spall = smooth((offset + 0.02) / 0.15) * (1 - smooth((offset - 0.12) / 0.30));
      cut -= span * (gap * (0.045 + 0.066 * seed) + spall * (0.035 + 0.043 * seed));
    }
    return cut * smooth((q - 0.75) / 0.45);
  };
  const height = (x: number, z: number, laid: number): number => {
    const q = distance(x, z);
    const w = trusted(q, x, z);
    if (!w) return laid;
    // The wet crossing is a low mineral ramp. The next dry row in the edge mesh can
    // walk onto the first bench instead of running into a wall at the datum.
    const face = q < 0 ? (0.14 * q) / (0.36 - q) : (0.19 * q) / (0.36 + q);
    const fault = noise(z * 0.31 + 7.2, 3.1) - 0.5;
    const broken = noise(z * 0.92 + q * 0.22 + 13.7, 5.9) - 0.5;
    const split = 1 - smooth(Math.abs(z - 25.35 - 0.57 * (q - 2.35)) / 1.27);
    const oblique = smooth((z - 18.5 + q * 0.35) / 1.9) * (1 - smooth((z - 23.8 + q * 0.35) / 3.47));
    const s1 = 1.24 + 1.0 * fault + 0.47 * broken;
    const s2 = 2.92 + 1.45 * (noise(z * 0.38 - q * 0.21 + 8.1, 9.4) - 0.5) - 0.43 * fault - 0.66 * oblique + 0.55 * split;
    const s3 = 4.22 + 1.90 * (noise(z * 0.27 + q * 0.37 + 2.3, 6.5) - 0.5) + 0.25 * broken + 0.72 * oblique;
    const wash = noise(z * 0.45 - 3.2, 28.7);
    const broke = noise(z * 0.63 + q * 0.17, 26.4);
    const series =
      (0.075 + 0.13 * wash) * smooth((q - s1) / (0.19 + 0.21 * broke)) +
      (0.15 + 0.14 * noise(z * 0.27, 18.4)) * (0.43 + 0.57 * smooth((broke - 0.25) / 0.32)) * (1 - 0.72 * split) * smooth((q - s2) / (0.19 + 0.25 * wash)) +
      (0.15 + 0.21 * noise(z * 0.19, 21.2)) * smooth((q - s3) / (0.26 + 0.31 * (1 - broke)));
    // Thin slots break the outer brows into pieces, and erosion rounds only their chipped edges.
    const slit = smooth((q - 0.83) / 0.6) * (1 - smooth((q - 4.85) / 1));
    const erosion = (noise(x * 2.2 + 5.5, z * 3.0 - q * 1.7) - 0.5) * 0.023
      + (noise(x * 7.4 + 19.6, z * 8.6) - 0.5) * 0.019;
    const shale = smooth((noise(x * 3.8 - z * 0.9, z * 7.3 + 8.4) - 0.42) / 0.45);
    const fan = (1 - smooth(Math.abs(q - 3.3) / 1.05)) * split;
    const target = sea + face + series + slit * erosion + brokenBed(q, z) + 0.073 * fan * (shale - 0.4);
    // At the back, die into the surrounding rock without lifting the whole landscape.
    const limit = 0.59 - 0.32 * smooth((q - 0.76) / 1.55);
    const shifted = laid + BLEND * w * clamp(target - laid, -limit, limit);
    // Lock the exact stock side of the tide even between the sampled section origins.
    const pinned = sea + (laid - sea) * (1 - BLEND * w);
    return laid < sea ? Math.min(shifted, pinned) : Math.max(shifted, pinned);
  };
  return { coverage, height, needsMesh };
}
