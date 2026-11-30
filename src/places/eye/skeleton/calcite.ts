import { BufferGeometry, Float32BufferAttribute } from 'three';
import type { CrustScale } from './ribGrowth';

/** Thin, uneven plates form real raised shoulders over the dry contacts rather than a projected decal. */
export function calciteGeometry(scales: readonly CrustScale[]): BufferGeometry {
  const corners: number[] = [];
  const marks: number[] = [];
  const write = (a: number[], b: number[], c: number[], tone: number, light: number): void => {
    corners.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) marks.push(-3, tone, light, 0);
  };
  for (const s of scales) for (let i = 0; i < s.foot.length; i++) {
    const j = (i + 1) % s.foot.length;
    const a = s.foot[i]!, b = s.foot[j]!;
    const c = s.shoulder[i]!, d = s.shoulder[j]!;
    write(a, c, b, s.tone, 0.68);
    write(b, c, d, s.tone, 0.73);
    write(c, s.crown, d, s.tone, 0.95);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(corners, 3));
  geometry.setAttribute('aBone', new Float32BufferAttribute(marks, 4));
  geometry.computeVertexNormals();
  return geometry;
}
