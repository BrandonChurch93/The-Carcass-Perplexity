// The shaft's reference levels and the original crust cap at its brim. The fractured mineral spans are in keyed-hoops.ts.
import * as THREE from 'three';
import { DEPTH, RAD, ground, lerp, rimRadius, sat, smooth } from '../land';
import { noise3, tube } from './ribs';

/** Metres across and up the optional face sheet of the cap. */
export const FACE = { wide: 6, tall: 4 };

export interface Arch {
  /** The tier it belongs to, 0 at the top. */
  tier: number;
  /** Height of its middle, metres. */
  y: number;
  /** Bearings of its two ends, degrees, `from` under `to`. */
  from: number;
  to: number;
  /** Metres that the `to` end hangs lower than the `from` end, and metres that the middle sags. */
  drop: number;
  sag: number;
  seed: number;
  /** How it wavers round the shaft: metres, how many times round, where it begins (radians). */
  wave: [number, number, number];
}

/** The mineral levels, top down. Their overall dip and height set the seam that the broken spans follow. */
export const ARCHES: Arch[] = [
  { tier: 0, y: -4.4, from: 150, to: 431, drop: 1.6, sag: 0.6, seed: 1, wave: [1.3, 3, 0.4] },
  { tier: 1, y: -12.6, from: 147, to: 434, drop: -3.0, sag: 1.2, seed: 4, wave: [1.9, 2, 2.1] },
  { tier: 2, y: -20.6, from: 152, to: 430, drop: 3.4, sag: 0.8, seed: 7, wave: [1.6, 3, 4.0] },
  { tier: 3, y: -29.4, from: 149, to: 433, drop: -2.4, sag: 1.4, seed: 10, wave: [2.0, 2, 5.2] },
  { tier: 4, y: -38.6, from: 151, to: 429, drop: 2.8, sag: 1.0, seed: 12, wave: [1.7, 3, 1.3] },
  { tier: 5, y: -49.5, from: 148, to: 432, drop: -2.0, sag: 1.6, seed: 15, wave: [1.5, 2, 3.3] },
];

// The height of the brim round the shaft, kept for every quarter of a degree: the ground is costly to ask and the wall asks it for every point.
const BRIM = new Float32Array(1441);
let brimKnown = false;
/** The height of the shelf at the brim of the shaft, at a bearing in degrees. */
export function brim(deg: number): number {
  if (!brimKnown) {
    for (let i = 0; i <= 1440; i++) {
      const b = (i / 4) * RAD;
      const r = rimRadius(b);
      BRIM[i] = ground(Math.sin(b) * r * 1.002, -Math.cos(b) * r * 1.002);
    }
    brimKnown = true;
  }
  const t = (deg - 360 * Math.floor(deg / 360)) * 4;
  const i = Math.min(1439, Math.floor(t));
  return lerp(BRIM[i] as number, BRIM[i + 1] as number, t - i);
}

/** How far the plain wall of the shaft stands from the axis at a bearing (radians) and a height. */
export function shaftRadius(b: number, y: number): number {
  const top = brim(b / RAD);
  return rimRadius(b) - 0.57 - 12 * sat((top - y) / (top + DEPTH));
}

/** Chipped mineral: broad lumps, ridges where two breaks meet, and flakes: sheets that have come off and left a step a hand high. */
function broken(x: number, y: number, z: number): number {
  const flake = 2.4 * noise3(x * 0.62 + 11, y * 1.3, z * 0.62 + 3) + 1.1 * noise3(x * 1.7, y * 2.9 + 5, z * 1.7);
  const sheet = Math.floor(flake) + smooth((flake - Math.floor(flake) - 0.78) / 0.22);
  return 0.5 * noise3(x * 0.5, y * 0.5, z * 0.5) + 0.26 * (1 - 2 * Math.abs(noise3(x * 1.3 + 7, y * 1.3, z * 1.3))) + 0.2 * sheet + 0.1 * noise3(x * 3.9, y * 3.9 + 3, z * 3.9);
}

/** The cap of the rim: the thick pale crust the shelf ends in, all round the shaft but where the east-south-east side fell. It lies on the
 *  shelf for a stride, hangs over the wall by one to two metres and droops in lobes, as flowstone does. One closed skin. */
export function cap(fine: number): THREE.BufferGeometry {
  // Not along the south and west lip, where three lenses stand on it: there the shelf's own crust is the rim. Tried there: laid a stride
  // back and raised it was a blank dome under the lens, as hanging plates alone a pale ribbon along the bottom of the frame, and at the
  // west lens its top, seen along itself from two strides, was a dark plate with a knife edge.
  const from = 283;
  const to = 436;
  const back = 1.1;
  const columns = Math.round(((to - from) * RAD * 30) / fine);
  return tube(columns, 22, (t, ang) => {
    const deg = lerp(from, to, t);
    const b = deg * RAD;
    const arc = b * 30;
    const end = sat(Math.min(deg - from, to - deg) / 9) ** 0.7;
    const rim = rimRadius(b);
    // How far it hangs over, and how thick it droops: lobes a pace to a few metres wide, never even.
    const lobe = 1 - Math.abs(noise3(arc * 0.33, 3.3, 9.1));
    // It is a crust, and broken: plates a pace to four long, each standing out over the shaft by its own amount, some of them fallen,
    // with a crack between every two. As one even skin it was a lip of putty.
    const along = arc * 0.42 + 1.1 * noise3(arc * 0.21, 4.4, 7.7);
    const plate = Math.floor(along);
    const inPlate = along - plate;
    const dice = (n: number): number => {
      const h = Math.sin(plate * 127.1 + n * 311.7) * 43758.5453;
      return h - Math.floor(h);
    };
    const crack = smooth(Math.min(inPlate, 1 - inPlate) / 0.07);
    const fallen = dice(1) < 0.22 ? 0.12 : 1;
    // No plate stands out further than it is thick and half again: a thin one a stride out was a knife edge from the low lens.
    const over = (0.3 + 0.75 * dice(2) + 0.25 * lobe * lobe) * fallen * (0.3 + 0.7 * crack) * end;
    const droop = (0.55 + 0.5 * dice(3) + 0.5 * lobe ** 3 * dice(4)) * (0.5 + 0.5 * fallen) * (0.45 + 0.55 * crack) * end;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const across = 0.5 + 0.5 * Math.sign(ca) * Math.abs(ca) ** 0.8;
    const r = rim + back * end - across * (back * end + over);
    const x = Math.sin(b) * r;
    const z = -Math.cos(b) * r;
    // On the shelf it follows the rock; past the brim it keeps the brim's height and sags a little to its lip.
    const out = sat((r - rim) / back);
    const hung = sat((rim - r) / Math.max(over, 0.2));
    const top = lerp(brim(deg), ground(x, z), smooth(out)) + (0.1 * smooth(1 - out) - 0.04) * end - 0.22 * hung * hung;
    // Its underside: thickest a little back from the lip, running back up to the wall behind it.
    const body = smooth(across / 0.45) * (1 - 0.35 * smooth((across - 0.8) / 0.2));
    const chip = 0.2 * broken(x * 1.6, top * 1.6, z * 1.6) * end * smooth(across / 0.3);
    const y = sa > 0 ? top + 0.5 * chip * sa : top - (0.06 + droop * body) * Math.abs(sa) ** 0.7 - chip;
    return {
      at: [x + Math.sin(b) * -chip * 0.6 * hung, y, z + Math.cos(b) * chip * 0.6 * hung],
      uv: [arc + 40, ang * 1.6 + 7],
      occ: lerp(0.4, 1, smooth(0.62 + 0.55 * sa + 0.2 * ca)) * lerp(0.75, 1.05, smooth(0.5 + 3 * chip)),
    };
  });
}
