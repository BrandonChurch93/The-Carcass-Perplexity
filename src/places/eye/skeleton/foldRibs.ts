import { Quaternion, Vector3, type BufferAttribute } from 'three';

type Point = [number, number, number];
type Floor = (x: number, z: number, pad?: number) => number;

// Attachment x, degree of collapse, slip along the spine, and twist toward the crust.
// The adjacent high arch and the clean contrast of the shoulder are left in place.
const FALLS = [
  [-0.110, 0.95, -0.086, -0.036],
  [0.088, 0.89, 0.094, -0.015],
  [0.288, 0.78, -0.071, 0.014],
] as const;

const SIDES = 7;
const RINGS = 26;
const ease = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * The full ribs are the 26 rings of seven corners from the sculpt recipe, then the two cap centres.
 * Slide their middles ring by ring but rotate each section rigidly into the new tangent. The cortex
 * keeps its thickness and the proximal ring stays at the vertebra rather than sliding off it.
 */
export function foldDryRib(p: BufferAttribute, part: readonly number[], rockAt: Floor, margin: (x: number, z: number) => number, sunk: number): Point[] {
  if (part.length !== SIDES * RINGS + 2) return [];
  const centres = Array.from({ length: RINGS }, (_, ring) => {
    const centre = new Vector3();
    for (let side = 0; side < SIDES; side++) {
      const i = part[ring * SIDES + side]!;
      centre.x += p.getX(i); centre.y += p.getY(i); centre.z += p.getZ(i);
    }
    return centre.multiplyScalar(1 / SIDES);
  });
  const anchor = centres[0]!;
  const shaping = FALLS.find(([x]) => Math.abs(x - anchor.x) < 0.025);
  if (!shaping || margin(anchor.x, anchor.z) < 1.20 || centres[RINGS - 1]!.z < anchor.z + 0.20) return [];
  const [, crush, slip, drag] = shaping;
  const laid = centres.map((centre, ring) => {
    const t = ring / (RINGS - 1);
    const fold = ease(0.065, 0.40, t) * ease(1.02, 0.75, t);
    const safe = ease(1.08, 1.42, margin(centre.x, centre.z));
    const x = centre.x + slip * fold * safe;
    const z = centre.z + drag * fold * safe;
    const floor = Math.max(sunk, rockAt(x, z, 1));
    const bed = floor + 0.008 + 0.011 * Math.sin(t * Math.PI) ** 2;
    const press = crush * ease(0.04, 0.38, t) * safe;
    return new Vector3(x, centre.y - press * Math.max(0, centre.y - bed), z);
  });
  const sourceTangent = new Vector3();
  const resultTangent = new Vector3();
  const rotation = new Quaternion();
  const point = new Vector3();
  const set = (index: number, old: Vector3, replacement: Vector3): void => {
    point.fromBufferAttribute(p, index).sub(old).applyQuaternion(rotation).add(replacement);
    p.setXYZ(index, point.x, point.y, point.z);
  };
  const deposits: Point[] = [];
  for (let ring = 0; ring < RINGS; ring++) {
    const near = Math.max(0, ring - 1), next = Math.min(RINGS - 1, ring + 1);
    sourceTangent.subVectors(centres[next]!, centres[near]!).normalize();
    resultTangent.subVectors(laid[next]!, laid[near]!).normalize();
    rotation.setFromUnitVectors(sourceTangent, resultTangent);
    const old = centres[ring]!, replacement = laid[ring]!;
    for (let side = 0; side < SIDES; side++) set(part[ring * SIDES + side]!, old, replacement);
    if (ring === 0) set(part[SIDES * RINGS]!, old, replacement);
    if (ring === RINGS - 1) set(part[SIDES * RINGS + 1]!, old, replacement);
    if (ring > 8 && (ring + 2) % 3 === 0 && margin(replacement.x, replacement.z) > 1.35
      && replacement.y <= Math.max(sunk, rockAt(replacement.x, replacement.z, 1)) + 0.069) {
      deposits.push([replacement.x, replacement.y, replacement.z]);
    }
  }
  return deposits;
}
