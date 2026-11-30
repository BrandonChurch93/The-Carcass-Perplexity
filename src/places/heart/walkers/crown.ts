import type { Skin, Tube } from './skin';

const TAU = Math.PI * 2;
const SHELL_ROWS = 3;
export const CROWN_ROOT_SIDES = 12;
export const CROWN_NECK_TRIM = 4;

export function rootAngle(index: number, count: number, jitter: number): number {
  return ((index + 0.6 * jitter) / count) * TAU;
}

export function rootCut(index: number): number {
  return 2 + (index % 3 === 1 ? 1 : 0);
}

export function crownAngles(roots: readonly number[]): number[] {
  const out: number[] = [];
  const span = CROWN_ROOT_SIDES / 2;
  for (let i = 0; i < roots.length; i++) {
    const here = roots[i] as number;
    const before = i === 0 ? (roots[roots.length - 1] as number) - TAU : roots[i - 1] as number;
    const after = i === roots.length - 1 ? (roots[0] as number) + TAU : roots[i + 1] as number;
    for (let j = 0; j <= span; j++) {
      out.push(here + 0.44 * (j * 2 / span - 1) * (j * 2 < span ? here - before : after - here));
    }
  }
  return out;
}

export function rootWeave(angle: number, side: number): number {
  return angle * 0.47 + 0.15 * Math.cos(side / CROWN_ROOT_SIDES * TAU);
}

const vertex = (tube: Tube, row: number, side: number): number => tube.start + row * (tube.sides + 1) + side;
const mul = (u: number): number => u * u;

interface Branch {
  tube: Tube;
  angle: number;
  length: number;
}

/** One skin from the neck rim to the root rims. The outside follows the outer half of each branch, and the inside closes
 * on the inner halves. At each cleft the two surfaces meet on the same edge, making a web rather than an overlapping flap. */
export class Crown {
  private readonly panel: Tube;
  private readonly centre: number;
  private readonly upper: number[];
  private readonly above: number[];
  private readonly lower: number[] = [];
  private readonly below: number[] = [];
  private readonly heart: number[] = [];
  private readonly faces: number[] = [];
  private readonly global: number[] = [];
  private readonly local: number[] = [];
  private readonly aliases: [number, number][] = [];
  private readonly seam: boolean[] = [];
  private readonly sums: Float64Array;

  constructor(
    private readonly skin: Skin,
    neck: Tube,
    angles: readonly number[],
    branches: readonly Branch[],
    neckLen: number,
    neckU: number,
    rootSegments: number,
    scale: number,
    seed: number,
  ) {
    const half = CROWN_ROOT_SIDES / 2;
    const count = neck.sides;
    this.upper = Array.from({ length: count + 1 }, (_, j) => vertex(neck, neck.rings - 1, j));
    this.above = Array.from({ length: count + 1 }, (_, j) => vertex(neck, neck.rings - 2, j));
    this.panel = skin.tube(SHELL_ROWS, count, SHELL_ROWS);
    const pole = skin.tube(1, 0);
    this.centre = pole.start;
    skin.describe(pole, 0, 0, neckLen, Math.PI, 0.34, 0.36, 0.26 * scale, seed, 2, 0.23);
    skin.bake(pole, 0, 0, neckLen + 0.16, Math.PI * 0.47, -1);
    const inside: number[] = [];
    for (let k = 0; k < branches.length; k++) {
      const t = (branches[k] as Branch).tube;
      const row = rootCut(k);
      for (let j = 0; j <= half; j++) {
        this.lower.push(vertex(t, row, j));
        this.below.push(vertex(t, row + 1, j));
      }
      this.heart.push(vertex(t, 1, 0), vertex(t, 1, half));
    }
    for (let k = branches.length - 1; k >= 0; k--) {
      const t = (branches[k] as Branch).tube;
      const row = rootCut(k);
      for (let j = half; j <= CROWN_ROOT_SIDES; j++) inside.push(vertex(t, row, j));
      this.aliases.push([vertex(t, row, 0), vertex(t, row, CROWN_ROOT_SIDES)]);
    }
    this.lower.push(this.lower[0] as number);
    this.below.push(this.below[0] as number);
    for (let i = 0; i < inside.length; i++) this.faces.push(inside[(i + 1) % inside.length] as number, inside[i] as number, this.centre);
    let last = this.upper;
    for (let row = 0; row < SHELL_ROWS; row++) {
      const blend = (row + 1) / (SHELL_ROWS + 1);
      const ring = Array.from({ length: count + 1 }, (_, j) => vertex(this.panel, row, j));
      this.connect(last, ring);
      last = ring;
      this.aliases.push([ring[0] as number, ring[count] as number]);
      for (let j = 0; j <= count; j++) {
        const stepAround = j % count;
        const k = Math.floor(stepAround / (half + 1));
        const b = branches[k] as Branch;
        const u = rootCut(k) / rootSegments;
        const theta = (angles[stepAround] as number) + (j === count ? TAU : 0);
        const localSide = stepAround % (half + 1);
        const run = (neckU * neckLen) * (1 - blend) + (neckLen + u * b.length) * blend;
        const weave = theta * 0.47 * (1 - blend) + (rootWeave(b.angle, localSide) + (j === count ? TAU * 0.47 : 0)) * blend;
        skin.describe(this.panel, row, j, run, theta * 0.48 * scale, 0.49, 0.73 + 0.17 * Math.sin(Math.PI * localSide / half), 0.23 * scale, seed, 1 + blend, 0.95 - 0.67 * blend);
        skin.bake(this.panel, row, j, run, weave, -1);
      }
    }
    this.connect(last, this.lower);
    this.aliases.push([this.upper[0] as number, this.upper[count] as number]);
    skin.triangles(this.faces);
    const unique = new Map<number, number>();
    const seam = new Set([...this.upper, ...this.lower, ...inside]);
    for (const v of this.faces) {
      let at = unique.get(v);
      if (at === undefined) {
        at = this.global.length;
        unique.set(v, at);
        this.global.push(v);
        this.seam.push(seam.has(v));
      }
      this.local.push(at * 3);
    }
    for (let i = 0; i < this.aliases.length; i++) {
      const [a, b] = this.aliases[i] as [number, number];
      this.aliases[i] = [(unique.get(a) as number) * 3, (unique.get(b) as number) * 3];
    }
    this.sums = new Float64Array(this.global.length * 3);
  }

  private connect(a: readonly number[], b: readonly number[]): void {
    for (let j = 0; j < a.length - 1; j++) {
      this.faces.push(a[j] as number, a[j + 1] as number, b[j] as number, a[j + 1] as number, b[j + 1] as number, b[j] as number);
    }
  }

  pose(): void {
    const p = this.skin.position;
    const n = this.skin.normal;
    const s = this.sums;
    const count = this.panel.sides;
    for (let j = 0; j <= count; j++) {
      const a = (this.upper[j] as number) * 3;
      const b = (this.lower[j] as number) * 3;
      const up = (this.above[j] as number) * 3;
      const down = (this.below[j] as number) * 3;
      const mag = (i: number, k: number): number => Math.hypot((p[i] as number) - (p[k] as number), (p[i + 1] as number) - (p[k + 1] as number), (p[i + 2] as number) - (p[k + 2] as number));
      const chord = mag(a, b);
      const fore = 0.7 * chord / (mag(a, up) || 1);
      const aft = 0.65 * chord / (mag(down, b) || 1);
      for (let i = 0; i < SHELL_ROWS; i++) {
        const t = (i + 1) / (SHELL_ROWS + 1);
        const lift = t * mul(1 - t);
        const fall = mul(t) * (t - 1);
        const there = mul(t) * (3 - 2 * t);
        const q = vertex(this.panel, i, j) * 3;
        for (let d = 0; d < 3; d++) {
          const x = p[a + d] as number;
          const y = p[b + d] as number;
          p[q + d] = x * (1 - there) + y * there + fore * lift * (x - (p[up + d] as number)) + aft * fall * ((p[down + d] as number) - y);
        }
      }
    }
    for (let d = 0; d < 3; d++) {
      let v = 0;
      for (const i of this.heart) v += p[i * 3 + d] as number;
      p[this.centre * 3 + d] = v / this.heart.length;
    }
    s.fill(0);
    for (let i = 0; i < this.faces.length; i += 3) {
      const a = (this.faces[i] as number) * 3;
      const b = (this.faces[i + 1] as number) * 3;
      const c = (this.faces[i + 2] as number) * 3;
      const ux = (p[b] as number) - (p[a] as number);
      const uy = (p[b + 1] as number) - (p[a + 1] as number);
      const uz = (p[b + 2] as number) - (p[a + 2] as number);
      const vx = (p[c] as number) - (p[a] as number);
      const vy = (p[c + 1] as number) - (p[a + 1] as number);
      const vz = (p[c + 2] as number) - (p[a + 2] as number);
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      for (let j = 0; j < 3; j++) {
        const q = this.local[i + j] as number;
        s[q] = (s[q] as number) + nx;
        s[q + 1] = (s[q + 1] as number) + ny;
        s[q + 2] = (s[q + 2] as number) + nz;
      }
    }
    for (const [a, b] of this.aliases) {
      for (let d = 0; d < 3; d++) s[a + d] = s[b + d] = (s[a + d] as number) + (s[b + d] as number);
    }
    for (let i = 0; i < this.global.length; i++) {
      const q = (this.global[i] as number) * 3;
      const o = i * 3;
      let x = s[o] as number;
      let y = s[o + 1] as number;
      let z = s[o + 2] as number;
      if (this.seam[i]) {
        const m = 0.72 * Math.hypot(x, y, z);
        x += m * (n[q] as number);
        y += m * (n[q + 1] as number);
        z += m * (n[q + 2] as number);
      }
      const l = Math.hypot(x, y, z) || 1;
      n[q] = x / l;
      n[q + 1] = y / l;
      n[q + 2] = z / l;
    }
  }
}
