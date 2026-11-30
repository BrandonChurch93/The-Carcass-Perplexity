import { lerp, noise2, smooth } from '../land';
import { benchOut } from './bench';

/** Break the exposed west rim of the shelf, not the shaft geometry below it. The snapped 24 cm grid chords sit very
 * close to the plume lens: some of the straight edges project more than 170 px. Replace only their open span, leaving
 * all old vertices, the attachment of the wall and every interior shared edge in place. */
export function trimWestLip(pos: number[], uv: number[], indices: number[]): number[] {
  const count = pos.length / 3;
  const candidate = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    const x = pos[3 * i]!, z = pos[3 * i + 2]!;
    if (-30.9 < x && x < -29.0 && -1.75 < z && z < 1.95 && Math.abs(benchOut(x, z)) < 0.13) candidate[i] = 1;
  }
  const key = (a: number, b: number): number => Math.min(a, b) * count + Math.max(a, b);
  const incidence = new Map<number, number>();
  const see = (a: number, b: number): void => {
    if (a === b || !candidate[a] || !candidate[b]) return;
    const k = key(a, b);
    incidence.set(k, (incidence.get(k) ?? 0) + 1);
  };
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]!, b = indices[i + 1]!, c = indices[i + 2]!;
    see(a, b); see(b, c); see(c, a);
  }
  const add = (x: number, y: number, z: number, u: number, v: number): number => {
    const i = pos.length / 3;
    pos.push(x, y, z);
    uv.push(u, v);
    return i;
  };
  const pieces = (a: number, b: number): number[] => {
    if (!candidate[a] || !candidate[b] || incidence.get(key(a, b)) !== 1) return [];
    const [ax, ay, az] = [pos[3 * a]!, pos[3 * a + 1]!, pos[3 * a + 2]!];
    const [bx, by, bz] = [pos[3 * b]!, pos[3 * b + 1]!, pos[3 * b + 2]!];
    const length = Math.hypot(bx - ax, bz - az);
    if (length < 0.045) return [];
    return (length < 0.12 ? [0.34, 0.68] : [0.21, 0.43, 0.67, 0.83]).map(t => {
      const x = lerp(ax, bx, t), z = lerp(az, bz, t);
      const edge = smooth((z + 1.75) / 0.55) * smooth((1.95 - z) / 0.55);
      const grains = noise2(9.7 * x + 3.8, 12.1 * z + 7.1);
      const shards = smooth((grains - 0.26) / 0.44);
      const reach = edge * Math.min(0.85, length / 0.14) * (0.006 + 0.031 * shards) / Math.hypot(x, z);
      const y = lerp(ay, by, t) + edge * Math.min(0.85, length / 0.14) * (0.005 + shards * (0.035 + 0.025 * noise2(x * 16.5, z * 21.0)));
      return add(x * (1 - reach), y, z * (1 - reach), lerp(uv[2 * a]!, uv[2 * b]!, t), lerp(uv[2 * a + 1]!, uv[2 * b + 1]!, t));
    });
  };
  const out: number[] = [];
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]!, b = indices[i + 1]!, c = indices[i + 2]!;
    if (candidate[a]! + candidate[b]! + candidate[c]! < 2) { out.push(a, b, c); continue; }
    const ring = [a, ...pieces(a, b), b, ...pieces(b, c), c, ...pieces(c, a)];
    if (ring.length === 3) { out.push(a, b, c); continue; }
    const avg = (p: number[], stride: number, component: number): number =>
      (p[stride * a + component]! + p[stride * b + component]! + p[stride * c + component]!) / 3;
    const mid = add(avg(pos, 3, 0), avg(pos, 3, 1), avg(pos, 3, 2), avg(uv, 2, 0), avg(uv, 2, 1));
    for (let j = 0; j < ring.length; j++) out.push(mid, ring[j]!, ring[(j + 1) % ring.length]!);
  }
  return out;
}
