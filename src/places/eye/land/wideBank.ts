import type { BufferGeometry } from 'three';
import { axisOf, streamAcross } from './height';
import { PATCH } from './meshes';
import { CROP, cropReceiver } from './outcrop';

export type BankHeight = (x: number, z: number) => number;

// Witnessed in the right bank of eye-01. These are world seats, not screen masks.
export const FAN_BANK_SEATS = [
  [76, 41, 3.4], [83.2, 40.3, 1.61], [85, 31, 2.8],
  [94, 34, 3.1], [102.4, 29.3, 1.97], [115, 25, 3.2],
] as const;
export const ATLAS_BANK_SEATS = [[87.54, 37.10], [88.12, 32.71]] as const;

export function bankReceiver(patch: BufferGeometry): BankHeight {
  const crop = cropReceiver();
  const p = patch.getAttribute('position');
  const columns = Math.round((PATCH.along1 - PATCH.along0) / PATCH.cell) + 1;
  return (x, z) => {
    const [a, c] = axisOf(x, z);
    const inCrop = a > CROP.along0 + 1.2 && a < CROP.along1 - 1.2 && c > CROP.across0 + 1.2 && c < CROP.across1 - 1.2;
    if (inCrop) return crop(a, c);
    const u = (a - PATCH.along0) / PATCH.cell;
    const v = (c - PATCH.across0) / PATCH.cell;
    const i = Math.floor(u);
    const j = Math.floor(v);
    const s = u - i;
    const t = v - j;
    const k = j * columns + i;
    const b = p.getY(k + 1);
    const d = p.getY(k + columns);
    const y = s + t <= 1 ? b * s + d * t + p.getY(k) * (1 - s - t)
      : b * (1 - t) + d * (1 - s) + p.getY(k + columns + 1) * (s + t - 1);
    // In the small margin both meshes draw. The top one receives the stone.
    const overlap = a >= CROP.along0 && a <= CROP.along1 - 0.15 && c >= CROP.across0 && c <= CROP.across1 - 0.4;
    return overlap ? Math.max(y, crop(a, c)) : y;
  };
}

/** A footprint-sized plane, not the gradient of a blade or the middle of a crack. */
export function bankFoot(ground: BankHeight, x: number, z: number, radius: number): { y: number; gx: number; gz: number } {
  const r = Math.max(0.2, 0.61 * radius);
  const l = ground(x - r, z);
  const h = ground(x + r, z);
  const n = ground(x, z - r);
  const s = ground(x, z + r);
  const gx = (h - l) / (2 * r);
  const gz = (s - n) / (2 * r);
  const center = ground(x, z);
  const slope = Math.max(0.12, Math.hypot(gx, gz));
  const reach = 0.78 * radius;
  const toe = ground(x - reach * gx / slope, z - reach * gz / slope) + reach * Math.hypot(gx, gz);
  const y = Math.min(center, (l + h + n + s + toe * 2) / 6);
  return { y, gx, gz };
}

export function onDryRightBank(x: number, z: number): boolean {
  const [a, c] = axisOf(x, z);
  return c > 18 && c - streamAcross(a) > 9;
}
