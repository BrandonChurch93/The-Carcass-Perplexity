import { BufferAttribute, type BufferGeometry } from 'three';
import { shoreNeck } from './neckMesh';

const lobe = (x: number, y: number, z: number): number => Math.exp(-(x * x + y * y + z * z));
const ramp = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Redistribute the side-on shoulder and hip volumes for the two bodies shown from above and behind. */
export function rearMesh(source: BufferGeometry): BufferGeometry {
  const geometry = shoreNeck(source);
  const rest = geometry.getAttribute('position');
  const previousNormals = geometry.getAttribute('normal');
  const weights = geometry.getAttribute('aWeights');
  const bones = geometry.getAttribute('aBones');
  const shade = geometry.getAttribute('aShade');
  const positions = new Float32Array(rest.array);
  const normals = new Float32Array(previousNormals.array);
  const adapt = new Float32Array(rest.count);
  const shoulder = new Float32Array(rest.count);
  for (let i = 0; i < rest.count; i++) {
    const x = rest.getX(i);
    const y = rest.getY(i);
    const z = rest.getZ(i);
    const side = Math.abs(x);
    const blade = lobe((side - 0.242) / 0.23, (y - 2.300) / 0.23, (z - 0.66 + 0.20 * (y - 2.30)) / 0.40);
    const withers = lobe(x / 0.25, (y - 2.31) / 0.33, (z - 0.80 - 0.46 * (y - 2.31)) / 0.51);
    const hip = lobe((side - 0.235) / 0.17, (y - 2.230) / 0.15, (z + 0.61) / 0.27);
    const croup = lobe(x / 0.33, (y - 2.14) / 0.28, (z + 0.87) / 0.46);
    const loft = ramp(1.76, 1.94, y);

    // Keep the already approved head profile, but remove a little volume from the turn into the muzzle.
    let headed = 0;
    for (let k = 0; k < 4; k++) if (bones.getComponent(i, k) === 7) headed += weights.getComponent(i, k);
    const dy = y - 3.6;
    const dz = z - 1.52;
    const u = -0.1075 * dy + 0.9942 * dz;
    const h = u / 0.744;
    const radial = headed * (0.19 * Math.exp(-(((h - 0.08) / 0.28) ** 2)) - 0.15 * Math.exp(-(((h - 0.54) / 0.22) ** 2)) + 0.19 * ramp(0.55, 1.0, h));
    const axial = headed * 0.141 * ramp(0.24, 1.0, h);
    const joint = Math.max(blade, withers, hip, croup) * loft;
    positions[3 * i] = x + radial * x - Math.sign(x) * loft * (0.024 * blade + 0.024 * hip - 0.020 * croup * ramp(0.11, 0.27, side));
    positions[3 * i + 1] = y + radial * (dy + 0.1075 * u) - 0.1075 * axial + loft * (0.012 * withers - 0.091 * blade - 0.044 * hip + 0.022 * croup);
    positions[3 * i + 2] = z + radial * (dz - 0.9942 * u) + 0.9942 * axial + loft * (0.018 * withers - 0.019 * croup);
    adapt[i] = Math.max(ramp(0.06, 0.48, joint), 0.8 * ramp(0.03, 0.85, headed));
    shoulder[i] = 0.40 * blade * loft * ramp(0.10, 0.22, side);
    if (joint > 0.07) {
      const soft = ramp(0.07, 0.50, joint);
      shade.setXY(i, shade.getX(i) + 0.49 * soft * (1 - shade.getX(i)), shade.getY(i) + 0.70 * soft * (1 - shade.getY(i)));
    }
  }

  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  const fitted = geometry.getAttribute('normal');
  for (let i = 0; i < rest.count; i++) {
    const x = normals[3 * i] as number;
    const y = normals[3 * i + 1] as number;
    const z = normals[3 * i + 2] as number;
    const xx = fitted.getX(i);
    const yy = fitted.getY(i);
    const zz = fitted.getZ(i);
    const sign = x * xx + y * yy + z * zz < 0 ? -1 : 1;
    const on = adapt[i] as number;
    const nx = x + on * (sign * xx - x);
    const ny = y + on * (sign * yy - y);
    const nz = z + on * (sign * zz - z);
    // The hide bridges the edge of the blade. Retain the fitted slope along the neck, but soften the crosswise break.
    const veil = shoulder[i] as number;
    fitted.setXYZ(i, nx + veil * (0.53 * Math.sign(rest.getX(i)) - nx), ny + veil * (0.845 - ny), nz * (1 - 0.45 * veil));
  }
  return geometry;
}
