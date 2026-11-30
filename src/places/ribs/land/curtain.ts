// The curtain of the near cliff: limp wet fronds of weed, each a ribbon with its own breadth and curl, hung in layers off the weed's
// face so that one lies over another and the gaps between them are dark. The sheet of the skirt behind them is only the mass they hang on.
import * as THREE from 'three';
import { partAtHeight, radii, skirtPad, surface, type Rib } from '../layout';
import { COLONY } from '../shared/anchors';
import { CRAG } from '../shared/crag';
import { NOISE_GLSL, RIG_GLSL } from '../shared/glsl';
import { noise2, smooth } from './noise';
import { weedLump, weedTier, weedTop } from './shapes';

export interface CurtainOptions {
  count: number;
  /** The angles round the blade between which the fronds hang. */
  from: number;
  to: number;
  /** Where they hang thickest, and where they keep clear of the one who hangs in the weed: (angle, height). */
  focus: [number, number];
  /** Numbers in [0, 1), the same every time. */
  next: () => number;
}

const SEGMENTS = 8;

/** A few mats of wrack take hold in actual crag lips. The rock behind stays exposed between hanks. */
export function colonyFringe(radius: (y: number, angle: number) => number, next: () => number): THREE.BufferGeometry {
  const p: number[] = [], uv: number[] = [], tone: number[] = [], off: number[] = [], index: number[] = [];
  const cameraSide = Math.atan2(COLONY.side[1], COLONY.side[0]);
  const cells = 89;
  for (let stripe = 0; stripe < cells; stripe++) {
    const at = cameraSide - 0.53 + 1.13 * (stripe + 0.11 + 0.78 * next()) / cells;
    let last = 40;
    for (let row = Math.ceil(43.5 / CRAG.row); row * CRAG.row < 67; row++) {
      const y = row * CRAG.row;
      const proud = radius(y, at);
      const ledge = proud - radius(y + CRAG.row, at);
      const rest = Math.max(radius(y - 0.3, at), radius(y - 0.8, at));
      if (ledge < 0.44 || y - last < 1.58 || proud + 0.12 < rest) continue;
      const cover = noise2(at * 26.2 + 19.4, y * 0.42);
      // Above the wet line only the deepest strata hold the odd old tangle.
      if (cover < 0.35 || next() > (y < 52 ? 0.60 : 0.35)) continue;
      last = y;
      const length = (0.36 + 0.88 * next() ** 1.6) * (y < 52 ? 1.0 : 0.68);
      const count = 3 + Math.floor(next() * 5);
      for (let n = 0; n < count; n++) {
        const phi = at + (next() - 0.5) * (0.29 + 0.34 * cover) / proud;
        const r0 = radius(y, phi);
        if (r0 < proud - 0.19 || r0 - radius(y + CRAG.row, phi) < 0.32) continue;
        const first = p.length / 3;
        const run = length * (0.43 + 0.78 * next());
        const broad = 0.025 + (y < 52 ? 0.19 : 0.10) * next() ** 1.51;
        const reach = 0.09 + 0.19 * next();
        const drift = (next() - 0.5) * (0.24 + run * 0.56);
        const wave = next() * Math.PI * 2;
        const dark = 0.24 + 0.5 * next();
        const ochre = 0.05 + 0.32 * next() ** 2;
        const light = 0.52 + 0.42 * next();
        for (let k = 0; k <= 6; k++) {
          const f = k / 6;
          const yy = y + 0.014 - run * f;
          const turn = phi + (drift * f + 0.068 * f * Math.sin(wave + 4.6 * f)) / r0;
          const ca = Math.cos(turn), sa = Math.sin(turn);
          const rr = Math.max(r0 - 0.05, radius(yy, turn) - 0.016) + reach * Math.sin(f * 1.9);
          const roll = 0.52 * Math.sin(wave + 3.1 * f);
          const w = broad * (0.2 + 0.8 * smooth(0, 0.27, f)) * (1 - 0.92 * smooth(0.57, 1, f)) * (1 + 0.19 * Math.sin(wave + 9.4 * f));
          for (let s = 0; s < 3; s++) {
            const e = (s - 1) * w * 0.5;
            const out = rr + e * Math.sin(roll) + (s === 1 ? 0.17 * w : 0);
            p.push(COLONY.x + ca * out - sa * e, yy + 0.31 * e * Math.sin(wave + 7.1 * f), COLONY.z + sa * out + ca * e);
            uv.push(s / 2, f);
            tone.push(dark, ochre, light, run);
            off.push(e);
          }
          if (k < 6) for (let s = 0; s < 2; s++) {
            const a = first + k * 3 + s;
            index.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
          }
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aTone', new THREE.Float32BufferAttribute(tone, 4));
  g.setAttribute('aOff', new THREE.Float32BufferAttribute(off, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

export function curtainShape(rib: Rib, options: CurtainOptions): THREE.BufferGeometry {
  const tTide = partAtHeight(rib, 30);
  const [at, bt] = radii(rib, tTide);
  const foot = new THREE.Vector3();
  const reach = (at + bt) / 2 + 10;
  // The part of the blade at a height, read off a table: the fronds ask for it eighty thousand times, and the blade answers by halving.
  const HIGH = 48;
  const STEPS = 2048;
  const parts = new Float64Array(STEPS + 2);
  for (let i = 0; i < STEPS + 2; i++) parts[i] = partAtHeight(rib, (i * HIGH) / STEPS);
  const partAt = (y: number): number => {
    const f = (Math.min(HIGH, Math.max(0, y)) / HIGH) * STEPS;
    const i = Math.floor(f);
    return (parts[i] as number) + ((parts[i + 1] as number) - (parts[i] as number)) * (f - i);
  };
  // The weed's own face, as the skirt has it: how far it stands off the blade at an angle and a height where the blade is `a` across.
  const padAt = (phi: number, y: number, a: number): number => {
    foot.copy(surface(rib, tTide, phi, at, bt));
    const calm = smooth(3, 9, Math.hypot((phi - options.focus[0]) * (a + 10), y - options.focus[1]));
    const plinth = 2.5 * smooth(5, 0, y) * (0.4 + 1.2 * noise2(foot.x / 11 + 5, foot.z / 11)) * calm;
    return skirtPad(Math.max(0, y)) + (0.6 * weedLump(foot.x, y, foot.z) + 0.3 * weedTier(foot.x, y, foot.z)[0]) * calm + plinth;
  };
  const rows = SEGMENTS + 1;
  const positions = new Float32Array(options.count * rows * 3 * 3);
  const uvs = new Float32Array(options.count * rows * 3 * 2);
  const tones = new Float32Array(options.count * rows * 3 * 4);
  const offs = new Float32Array(options.count * rows * 3);
  const index: number[] = [];
  const c = new THREE.Vector3();
  const c2 = new THREE.Vector3();
  const side = new THREE.Vector3();
  const outward = new THREE.Vector3();
  let made = 0;
  // The weed hangs in hanks: half a dozen fronds from one hold, fanned a little, of one length and one colour, more or less.
  let hank = { phi: 0, top: 0, length: 0, layer: 0, tone: 0, amber: 0 };
  for (let i = 0; i < options.count; i++) {
    if (i % 6 === 0) {
      const near = options.next() < 0.4;
      const phi = near ? options.focus[0] + 0.22 * (options.next() + options.next() - 1) : options.from + (options.to - options.from) * options.next();
      foot.copy(surface(rib, tTide, phi, at, bt));
      // Its hold lies well under the weed's upper line: a frond that began at the line stood over it as a spike.
      const top = weedTop(foot.x, foot.z) - 2.2;
      hank = { phi, top: 2 + (top - 2) * options.next() ** 0.62, length: 1.5 + 4.5 * options.next() ** 1.5, layer: options.next(), tone: options.next(), amber: options.next() < 0.42 ? 0.5 + 0.5 * options.next() : 0 };
    }
    // A hank is a clump: its fronds lie over one another, and the wall is dark between it and the next.
    const phi0 = hank.phi + (0.5 * (options.next() - 0.5)) / reach;
    const yTop = hank.top - 0.9 * options.next();
    // Where a lens comes near, a frond is a hand or two broad; far off they are broader, so that the wall keeps its hem.
    const arc = (phi0 - options.focus[0]) * reach;
    const far = Math.abs(arc) > 34;
    // Near, of every breadth: a few threads, most a blade two or three hands broad, one in four as broad as an arm is long.
    const lot = options.next();
    const breadth = far ? 0.12 + 0.3 * lot : lot < 0.22 ? 0.06 + 0.4 * lot : lot < 0.74 ? 0.2 + 0.5 * (lot - 0.22) : 0.46 + 1.0 * (lot - 0.74);
    // A broad blade is a short one.
    const length = hank.length * (0.55 + 0.45 * options.next()) * (1 - 0.35 * smooth(0.4, 0.72, breadth));
    const layer = Math.min(1, hank.layer * 0.8 + 0.25 * options.next());
    const twist = 0.7 * (options.next() - 0.5);
    // Most hang by the fall line; one in six lies across its neighbours.
    const drift = (options.next() < 0.17 ? 2.8 : 0.6) * (options.next() - 0.5);
    const swing = 0.06 + 0.22 * options.next();
    const wave = options.next() * 6.283;
    const tone = Math.min(1, Math.max(0, hank.tone + 0.3 * (options.next() - 0.5)));
    const amber = Math.max(hank.amber * options.next(), 0.07 * options.next());
    const yEnd = Math.max(0.5, yTop - length);
    // The wall is no one brown: whole masses of the weed, some strides across, lie in the shade of what hangs over them.
    const mass = 0.32 + 0.68 * smooth(0.32, 0.68, 0.65 * noise2(arc / 17 + 3.1, yTop / 6.5 + 7.7) + 0.35 * noise2(arc / 5 + 1.3, yTop / 2.6));
    // Behind the one who hangs there they lie flat on the wall, in its shade.
    const behind = Math.abs(arc) < 2.6 && yTop > options.focus[1] - 7 && yEnd < options.focus[1] + 2.5;
    const v0 = made * rows * 3;
    let w = 0;
    for (let k = 0; k < rows; k++) {
      const f = k / SEGMENTS;
      const y = yTop + (yEnd - yTop) * f;
      const phi = phi0 + (drift * f + swing * Math.sin(wave + 4.4 * f) + 0.05 * Math.sin(wave * 2.3 + 11 * f)) / reach;
      const out = behind ? 0.05 + 0.2 * layer : 0.15 + 0.6 * layer + 0.12 * Math.sin(Math.PI * f) * (0.3 + layer);
      // A far frond is drawn through every second of its places: the ones between are not asked where they lie.
      if (!far || k % 2 === 0) {
        const t = partAt(y);
        const [a, b] = radii(rib, t);
        const pad = padAt(phi, y, a) + out;
        c.copy(surface(rib, t, phi, a + pad, b + pad));
        const pad2 = padAt(phi + 0.01, y, a) + out;
        side.copy(surface(rib, t, phi + 0.01, a + pad2, b + pad2)).sub(c).normalize();
        outward.copy(surface(rib, t, phi, a + pad + 1, b + pad + 1)).sub(c).normalize();
        const turn = twist + 0.35 * Math.sin(wave * 1.7 + 4.3 * f);
        side.multiplyScalar(Math.cos(turn)).addScaledVector(outward, Math.sin(turn)).normalize();
        // Narrow where it holds, broad a third of the way down, drawn to a point.
        w = 0.5 * breadth * (0.4 + 0.6 * smooth(0, 0.22, f)) * (1 - 0.6 * smooth(0.7, 1, f)) * (1 + 0.25 * Math.sin(wave + 7 * f));
      }
      for (let s = 0; s < 3; s++) {
        const q = (v0 + k * 3 + s) * 3;
        const e = s - 1;
        // The middle stands a little proud of the edges, and the edges ruffle.
        const proud = s === 1 ? 0.22 * w : 0.1 * w * Math.sin(wave + 9 * f + 2 * s);
        positions[q] = c.x + side.x * w * e + outward.x * proud;
        positions[q + 1] = c.y + side.y * w * e + outward.y * proud;
        positions[q + 2] = c.z + side.z * w * e + outward.z * proud;
        const u = (v0 + k * 3 + s) * 2;
        uvs[u] = s / 2;
        uvs[u + 1] = f;
        const o = (v0 + k * 3 + s) * 4;
        tones[o] = tone;
        tones[o + 1] = amber;
        tones[o + 2] = behind ? 0.3 + 0.3 * layer : (0.35 + 0.65 * layer) * mass;
        tones[o + 3] = yTop - yEnd;
        offs[v0 + k * 3 + s] = w * e;
      }
    }
    // Away from the one who hangs there no lens comes near: a frond is one strip of half as many lengths.
    const own: number[] = [];
    if (far) {
      for (let k = 0; k < SEGMENTS; k += 2) {
        const a = v0 + k * 3;
        own.push(a, a + 6, a + 2, a + 2, a + 6, a + 8);
      }
    } else {
      for (let k = 0; k < SEGMENTS; k++) {
        for (let s = 0; s < 2; s++) {
          const a = v0 + k * 3 + s;
          own.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
        }
      }
    }
    for (const i of own) index.push(i);
    made += 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions.subarray(0, made * rows * 9), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs.subarray(0, made * rows * 6), 2));
  g.setAttribute('aTone', new THREE.BufferAttribute(tones.subarray(0, made * rows * 12), 4));
  // How far a place on the frond lies off its midrib, metres: its skin is laid by this, at its true size.
  g.setAttribute('aOff', new THREE.BufferAttribute(offs.subarray(0, made * rows * 3), 1));
  g.setIndex(index);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

export const CURTAIN_VERTEX = /* glsl */ `
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vUv;
varying vec4 vTone;
varying float vOff;
attribute vec4 aTone;
attribute float aOff;
uniform float uTime;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vNormal = normalize(mat3(modelMatrix) * normal);
  // Limp and wet, it only stirs: each frond in its own time, its end more than its hold, the long ones most.
  float own = aTone.x * 53.0 + aTone.w * 7.0;
  float gust = sin(uTime * 1.1 + w.x * 0.05 + w.z * 0.08);
  float sway = sin(uTime * 1.7 + own + 1.3 * gust) + 0.4 * sin(uTime * 3.1 + own * 1.7 + uv.y * 3.0);
  vec3 along = normalize(cross(vNormal, vec3(0.0, 1.0, 0.0)) + vec3(1e-5, 0.0, 0.0));
  w.xyz += (along * sway + vNormal * (0.3 * sin(uTime * 2.3 + own * 0.7))) * (uv.y * uv.y * (0.015 + 0.012 * aTone.w));
  vWorld = w.xyz;
  vUv = uv;
  vTone = aTone;
  vOff = aOff;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

// Wet weed: olive brown, beads of wet on what turns to the sky, amber where a thin frond stands between the lens and the day.
export const CURTAIN_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vUv;
varying vec4 vTone;
varying float vOff;
${RIG_GLSL}
${NOISE_GLSL}
// The noise of vnoise with its slope: the height of the skin and which way it leans, from the same four lots.
vec3 puckers(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0)) - a;
  float c = hash12(i + vec2(0.0, 1.0)) - a;
  float d = hash12(i + vec2(1.0, 1.0)) - a - b - c;
  return vec3(a + b * u.x + c * u.y + d * u.x * u.y, 6.0 * f * (1.0 - f) * vec2(b + d * u.y, c + d * u.x));
}
// Drops of water, one to a cell at most (share: how many cells of ten hold one), each round and anywhere in its cell that it fits:
// drops that keep to the middles of their cells stand in rows. Most are small and a few are fat: drops of one size are a grain.
float drops(vec2 p, float share) {
  vec2 i = floor(p);
  vec2 h = hash22(i);
  float big = 0.09 + 0.27 * h.y * h.y * h.y;
  return (h.x < share ? 1.0 : 0.0) * smoothstep(big, 0.4 * big, length(p - i - big - (1.0 - 2.0 * big) * fract(h * vec2(41.0, 67.0))));
}
#define PUCK_ACROSS 30.0
#define PUCK_ALONG 20.0
#define PUCK_DEEP 0.85
#define PUCK_TONE 0.65
#define PUCK_SHADE 0.55
#define DROP_SKY 0.28
void main() {
  vec3 n0 = normalize(vNormal);
  if (!gl_FrontFacing) n0 = -n0;
  vec3 toLens = cameraPosition - vWorld;
  vec3 v = normalize(toLens);
  float edge = abs(vUv.x * 2.0 - 1.0);
  // The frond's own wrinkles, across it and along. Every fragment of the curtain that is seen is paid for: from 70 m they are not seen, nor asked.
  float wr = 0.5;
  float wr2 = 0.5;
  // Wet through, but no hose and no mirror: the film on it stands in beads, so the sky on it is a scatter of points and not a sheen.
  float bead = 0.0;
  vec3 pk = vec3(0.5, 0.0, 0.0);
  float puck = 0.0;
  float rib = 0.0;
  float frill = 0.0;
  float close = 1.0 - smoothstep(2500.0, 4900.0, dot(toLens, toLens));
  if (close > 0.0) {
    vec2 at = vec2(vUv.x * 2.3 + vTone.x * 37.0, vUv.y * 11.0 + vTone.x * 91.0);
    wr = mix(0.5, vnoise(at), close);
    wr2 = mix(0.5, vnoise(at * vec2(2.7, 0.6) + 7.0), close);
    // The skin of a blade is no smooth strap: it is puckered in blisters two fingers across, laid at their true size by the metres
    // across the blade and along it, deep at its margins and shallow down its middle, as sugar kelp is.
    pk = puckers(vec2(vOff * PUCK_ACROSS + vTone.x * 17.0, vUv.y * vTone.w * PUCK_ALONG + vTone.x * 131.0));
    // Down the middle of a blade two hands broad or more runs its rib, a cord two fingers thick, smooth and dark.
    rib = close * smoothstep(0.022, 0.008, abs(vOff)) * smoothstep(0.35, 0.2, edge);
    // Its margin is a frill a finger or two deep, thin and paler: how far in from the margin, metres.
    frill = close * smoothstep(0.03, 0.008, abs(vOff) * (1.0 - edge) / max(edge, 0.05));
    puck = close * (0.4 + 0.6 * smoothstep(0.15, 0.7, edge)) * (1.0 - rib);
    // The wet stands on a broad blade in drops, here on it and not there: points in no row. A thread of weed holds none: drops down a thread are a string of beads.
    float broad = smoothstep(0.05, 0.1, abs(vOff) / max(edge, 0.03));
    float wetHere = smoothstep(0.47, 0.62, wr2) * broad;
    if (wetHere > 0.0) bead = close * wetHere * (1.0 - rib) * drops(vec2(vOff * 24.0 + vTone.x * 23.0, vUv.y * vTone.w * 17.0 + vTone.x * 71.0) + 1.7 * vec2(wr, wr2), 0.3);
  }
  // A frond is no flat strap: it is ruffled at its edges and troughed along its midrib, so the wet light on it is a line and not a face.
  vec3 du = dFdx(vWorld) * dFdy(vUv.y) - dFdy(vWorld) * dFdx(vUv.y);
  vec3 across = normalize(du - n0 * dot(du, n0) + vec3(1e-7, 0.0, 0.0)) * sign(dFdx(vUv.x) * dFdy(vUv.y) - dFdy(vUv.x) * dFdx(vUv.y) + 1e-12);
  float ruffle = sin(vUv.y * 60.0 + vTone.x * 40.0 + 3.0 * wr) * smoothstep(0.3, 0.9, edge);
  vec3 n = normalize(n0 + across * ((vUv.x * 2.0 - 1.0) * 0.28) + 0.5 * vec3(wr - 0.5, 0.35 * (wr2 - 0.5) + 0.6 * ruffle, wr2 - 0.5) - (across * pk.y + cross(n0, across) * pk.z) * (PUCK_DEEP * puck) + across * (rib * 20.0 * vOff));
  // Olive brown where it is thick, amber toward its thin end and its edges, where the day comes through it.
  vec3 olive = mix(vec3(0.03, 0.021, 0.006), vec3(0.075, 0.052, 0.014), vTone.x);
  vec3 amber = vec3(0.21, 0.12, 0.02);
#ifdef COLONY_WRACK
  // Sea-wrack caught above the main weed line dries dark, greyer along the stem and olive at the thin edge.
  olive = mix(vec3(0.029, 0.025, 0.015), vec3(0.069, 0.061, 0.038), vTone.x);
  amber = vec3(0.108, 0.087, 0.044);
#endif
  float thin = smoothstep(0.1, 0.9, vUv.y) * (0.4 + 0.6 * smoothstep(0.2, 0.9, edge + 0.5 * (wr - 0.5)));
  float gold = (0.22 + 0.78 * vTone.y) * thin;
  // From far off the curtain is one dark mass: each frond stands in the shade of the rest, and no day comes through it.
  // A blister's crown is thin and the day comes through it; its foot is thick and dark.
  vec3 albedo = mix(olive, amber, gold) * (0.7 + 0.6 * wr2) * mix(0.24, 1.0, close) * (1.0 + PUCK_TONE * puck * (pk.x - 0.62)) * (1.0 - 0.45 * rib);
  albedo = mix(albedo, amber * (0.45 + 0.8 * pk.x), 0.55 * frill);
  // What lies under other fronds is in their shade; the gap by the midrib is dark.
  float occ = vTone.z * mix(0.25 + 0.75 * vTone.z, 1.0, close) * (0.55 + 0.45 * smoothstep(0.0, 0.5, edge + wr - 0.5)) * (1.0 - PUCK_SHADE * puck * smoothstep(0.55, 0.2, pk.x));
  float rough = 0.74 + 0.2 * wr - 0.2 * bead;
  // A frond seen along itself is no mirror of the sky: its skin is ruffled finer than the lens sees, so it is lit as if it stood half toward the lens.
  n = normalize(n + v * max(0.0, 0.55 - dot(n, v)));
  vec3 c = rigShade(vWorld, n, v, albedo, rough, occ);
  vec3 above = skyIrradiance(vec3(0.0, 1.0, 0.0));
  // No bead, no glint asked of it (the term was times nought).
  // A drop is a lens: whichever way the blade under it faces, it holds a point of the sky, and is no brighter on a pale blade than on a dark one.
  if (bead > 0.0) c = mix(c, max(c, above * (DROP_SKY * (0.25 + 0.75 * occ))), bead);
  // The day through a frond that hangs free of the wall.
  c += amber * above * (0.07 * close * thin * smoothstep(0.45, 0.95, vTone.z) * occ);
  // The low sun through a thin wet frond.
  float thru = (max(dot(-n0, uSunDir), 0.0) + 0.12 * max(dot(n0, uSunDir), 0.0)) * (0.08 + 0.92 * vTone.y) * occ;
  // The sun's reach is read at named levels: a picture read by the pixel's own level inside a branch is not defined at its edge.
  if (thru > 0.06) c += amber * uSunColour * (0.3 * thru * sunBaked(vWorld, textureLod(tLand, (vWorld.xz - uLandRect.xy) * uLandRect.zw, 0.0)) * cloudShadeMarched(vWorld));
  gl_FragColor = vec4(rigOut(c), 1.0);
}`;
