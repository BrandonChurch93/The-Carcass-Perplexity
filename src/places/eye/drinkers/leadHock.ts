import { BufferAttribute, type BufferGeometry } from 'three';

const ramp = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const bell = (y: number, at: number, width: number): number => Math.exp(-(((y - at) / width) ** 2));

/** Rest-space fitted offsets. The stock attributes stay intact for the reflected pass. */
export function leadHock(source: BufferGeometry): BufferGeometry {
  const fitted = source.clone();
  const p = source.getAttribute('position');
  const n = source.getAttribute('normal');
  const position = new Float32Array(p.array);
  const shift = new Float32Array(p.count * 3);
  const turn = new Float32Array(shift.length);
  const active: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    if (Math.abs(x) <= 0.10 || z >= -0.66 || y <= 0.48 || y >= 1.20) continue;
    const band = ramp(0.48, 0.60, y) * (1 - ramp(1.02, 1.20, y)) * (1 - ramp(-0.77, -0.66, z));
    const heel = -1.069 + 0.20 * Math.max(0, y - 0.83) + 0.15 * Math.max(0, 0.83 - y);
    // Keep the point of the hock, but ease the excess at the back into the taper under it.
    const back = Math.max(heel - z, 0);
    const contour = 0.34 * back * bell(y, 0.89, 0.115);
    const cannon = bell(y, 0.69, 0.118);
    const radial = z - heel;
    const cord = bell(z, heel - 0.026, 0.023) * bell(y, 0.76, 0.18);
    const k = i * 3;
    shift[k] = band * ((Math.abs(x) - 0.225) * (0.15 * cannon - 0.13 * bell(y, 0.90, 0.13)) + 0.0045 * cord) * Math.sign(x);
    shift[k + 2] = band * (contour + 0.23 * radial * cannon - 0.006 * cord);
    position[k] = x + shift[k]!;
    position[k + 2] = z + shift[k + 2]!;
    active.push(i);
  }
  // Refit the normal only where the shape moves, with a gentle blend at the seam.
  fitted.setAttribute('position', new BufferAttribute(position, 3));
  fitted.computeVertexNormals();
  const newNormal = fitted.getAttribute('normal');
  for (const i of active) {
    const x = n.getX(i), y = n.getY(i), z = n.getZ(i);
    const u = newNormal.getX(i), v = newNormal.getY(i), w = newNormal.getZ(i);
    const sign = x * u + y * v + z * w < 0 ? -1 : 1;
    const k = 3 * i;
    const blend = ramp(0, 0.012, Math.hypot(shift[k]!, shift[k + 2]!));
    turn[k] = blend * (sign * u - x);
    turn[k + 1] = blend * (sign * v - y);
    turn[k + 2] = blend * (sign * w - z);
  }
  // Share the untouched skin, weights, index and baked shade exactly with the three shore animals.
  for (const name of Object.keys(source.attributes)) fitted.setAttribute(name, source.getAttribute(name));
  fitted.setIndex(source.getIndex());
  fitted.setAttribute('aHockShift', new BufferAttribute(shift, 3));
  fitted.setAttribute('aHockTurn', new BufferAttribute(turn, 3));
  return fitted;
}
