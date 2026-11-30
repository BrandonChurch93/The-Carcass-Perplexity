import * as THREE from 'three';
import { MOUTH } from '../layout';
import { SPUR, noise } from './height';

function ease(x: number): number {
  const q = Math.max(0, Math.min(1, x));
  return q * q * (3 - 2 * q);
}

const pocket = (at: number, centre: number, reach: number): number => ease(1 - Math.abs(at - centre) / reach);

function outsideCollar(x: number, y: number): number {
  const side = Math.abs(x - MOUTH.x) / (0.5 * MOUTH.width);
  const up = Math.max(0, y - MOUTH.floor) / (MOUTH.height - 10);
  return ease((Math.pow(side ** 2.5 + up ** 2.5, 0.4) - 1.28) / 0.24);
}

function slump(x: number, y: number, z: number): [number, number, number] {
  if (x < -238 || x > -77 || z < -467 || z > -329 || y < 7 || y > 91) return [0, 0, 0];
  const [ax, az, bx, bz] = SPUR;
  const crest = ((x - ax) * (bz - az) - (z - az) * (bx - ax)) / Math.hypot(bx - ax, bz - az);
  const clear = 1 - ease((y - 68) / 10) * (1 - outsideCollar(x, y));
  const seen = ease((x + 238) / 21) * ease((-77 - x) / 14) * ease((z + 467) / 13) * ease((-329 - z) / 14)
    * ease((y - 7) / 12) * ease((91 - y) / 17) * ease((Math.abs(crest) - 5) / 10) * clear;
  if (seen <= 0) return [0, 0, 0];

  // Rills stream toward the lake; their sides survive as slumped shoulders, their beds narrow into the fan.
  const run = z + 370;
  const l = -188 - 0.32 * run + 5.4 * (noise(run / 16 + 3.2, 2.4) - 0.5);
  const m = -137 - 0.36 * run + 4.5 * (noise(run / 17 + 7.6, 1.5) - 0.5);
  const left = pocket(x, l, 11) * pocket(z, -373, 31);
  const middle = pocket(x, m, 15) * pocket(z, -370, 35);

  // Two portions of the same bed have slumped. A surviving rib separates the narrower head
  // from the fan below, which turns away from the stream before settling into the loose scree.
  const s = z + 411;
  const axis = -107 + 0.27 * s + 6.5 * (noise(s / 26 + 6.3, 1.5) - 0.5);
  const out = axis - 7.2 + 3.3 * (noise(s / 17 + 5.1, 2.7) - 0.5);
  const bed = (across: number): number => ease((across + 1.16) / 0.92) * ease((1.04 - across) / 0.72);
  const head = bed((x - axis) / 14.5) * ease((z + 464) / 23) * ease((-394 - z) / 24);
  const toe = bed((x - out) / 18.5) * ease((z + 425) / 28) * ease((-342 - z) / 28);
  const basin = Math.max(head, 0.86 * toe);
  const lowFan = pocket(x, -125 + 0.13 * (z + 378), 17) * pocket(z, -378, 37);
  const hollow = Math.max(0.77 * left, 0.78 * middle, 0.97 * basin, 0.74 * lowFan);
  const shoulder = Math.max(0.82 * pocket(x, l - 7.5, 6.2) * pocket(z, -376, 25),
    0.77 * pocket(x, m + 8, 8.5) * pocket(z, -373, 25),
    pocket(x, axis - 10.7, 9.5) * pocket(z, -415, 29),
    0.72 * pocket(x, out + 10.5, 8.2) * pocket(z, -380, 22));
  return [seen, seen * (Math.max(6.2 * hollow, 7.5 * basin) - 1.95 * shoulder), seen * hollow];
}

/** The drawn apron folds into old runoff beds. This offset seats the loose fragments without changing the rig map or the cameras. */
export function exteriorBedOffset(x: number, y: number, z: number): number {
  return -slump(x, y, z)[1];
}

function escarpment(x: number, y: number, z: number): [number, number, number] {
  if (x < -189 || x > -117 || y < 76 || y > 190 || z < -551 || z > -446) return [0, 0, 0];
  // The outcrop is separate from the collar laid over the arch. Keep its overlap seated on the original wall.
  const seen = ease((x + 189) / 20) * ease((-117 - x) / 12) * ease((y - 76) / 18)
    * ease((190 - y) / 20) * ease((z + 551) / 19) * ease((-446 - z) / 15) * outsideCollar(x, y);
  if (seen <= 0) return [0, 0, 0];

  // Stagger the faults under broken flow edges; each cleft pinches out under the next intact shoulder.
  const u = x + 149 + 0.15 * (z + 487);
  const v = y - 120;
  const dip = 0.17 * u + 3.0 * (noise(u / 12 + 1.7, 2.2) - 0.5);
  const upper = pocket(y, 139 + dip, 7.2) * pocket(u, -5, 22);
  const lower = pocket(y, 108 + 0.71 * dip, 5.3) * Math.max(pocket(u, -13, 14), 0.74 * pocket(u, 10, 11));
  const cleft = pocket(u, -9 + 0.17 * v, 8.6) * pocket(y, 126, 33);
  const split = pocket(u, 14 - 0.20 * v, 7.1) * pocket(y, 145, 26);
  const hollow = Math.max(upper, 0.88 * lower, 0.95 * cleft, 0.75 * split);
  const edge = pocket(y, 147 + dip, 8.0) * pocket(u, -2, 18);
  return [seen, seen * (8.7 * hollow - 1.25 * edge), seen * hollow];
}

interface FaceCut {
  body: THREE.BufferGeometry;
  relief: THREE.BufferGeometry;
}

/** Keep each original face's material at the border. Only the compact cutback carries the extra attribute. */
export function splitExterior(faces: readonly THREE.Mesh[]): FaceCut[] {
  const src = faces[0]!.geometry;
  const p = src.getAttribute('position');
  const n = src.getAttribute('aSlope');
  const land = src.getAttribute('aLand');
  const dress = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (x < -238 || x > -77 || y < 7 || y > 190 || z < -551 || z > -329) continue;
    const [s, down, a] = slump(x, y, z);
    const [c, back, b] = escarpment(x, y, z);
    dress.set([Math.max(s, c), down, back, Math.max(a, b)], i * 4);
  }

  const remap = new Map<number, number>();
  const positions: number[] = [], slopes: number[] = [], landValues: number[] = [], relief: number[] = [];
  const move = (i: number): number => {
    const seen = remap.get(i);
    if (seen !== undefined) return seen;
    const j = remap.size;
    remap.set(i, j);
    const at = i * 4;
    const down = dress[at + 1] as number, back = dress[at + 2] as number;
    positions.push(p.getX(i) - back * n.getX(i), p.getY(i) - down - back * n.getY(i), p.getZ(i) - back * n.getZ(i));
    slopes.push(n.getX(i), n.getY(i), n.getZ(i));
    landValues.push(land.getX(i), land.getY(i));
    relief.push(dress[at] as number, dress[at + 3] as number);
    return j;
  };
  const cuts = faces.map((source) => {
    const rest: number[] = [], local: number[] = [];
    const all = source.geometry.getIndex() as THREE.BufferAttribute;
    for (let t = 0; t < all.count; t += 3) {
      const i = all.getX(t), j = all.getX(t + 1), k = all.getX(t + 2);
      if (dress[i * 4] || dress[j * 4] || dress[k * 4]) local.push(move(i), move(j), move(k));
      else rest.push(i, j, k);
    }
    return { rest, local };
  });

  const exterior = new THREE.BufferGeometry();
  exterior.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const slope = new THREE.Float32BufferAttribute(slopes, 3);
  exterior.setAttribute('aSlope', slope);
  exterior.setAttribute('aLand', new THREE.Float32BufferAttribute(landValues, 2));
  exterior.setAttribute('aExterior', new THREE.Float32BufferAttribute(relief, 2));
  exterior.setIndex(cuts.flatMap(({ local }) => local));
  exterior.computeVertexNormals();
  const made = exterior.getAttribute('normal');
  const original = new THREE.Vector3(), carved = new THREE.Vector3();
  for (let i = 0; i < slope.count; i++) {
    const weight = relief[i * 2] as number;
    if (weight <= 0) continue;
    original.fromBufferAttribute(slope, i);
    carved.fromBufferAttribute(made, i);
    if (original.dot(carved) < 0) carved.negate();
    original.lerp(carved, 0.84 * weight).normalize();
    slope.setXYZ(i, original.x, original.y, original.z);
  }
  exterior.deleteAttribute('normal');

  return cuts.map(({ rest, local }) => {
    const body = new THREE.BufferGeometry();
    for (const name of Object.keys(src.attributes)) body.setAttribute(name, src.getAttribute(name));
    body.setIndex(rest);
    const patch = new THREE.BufferGeometry();
    for (const name of Object.keys(exterior.attributes)) patch.setAttribute(name, exterior.getAttribute(name));
    patch.setIndex(local);
    return { body, relief: patch };
  });
}
