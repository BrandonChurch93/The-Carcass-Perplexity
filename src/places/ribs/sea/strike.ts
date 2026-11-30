// A swell that breaks on the foot of a blade: water thrown up its face in torn sheets, droplets on their own paths, the mist the wind takes,
// the white water that runs back down the stone and the boil it leaves at the foot. Every card is placed from the time alone (a launch,
// a speed, gravity and the drag of the air, in closed form), and drawn out along its own way across the picture.
import * as THREE from 'three';
import { RIG_GLSL, RIG_UNIFORMS_GLSL } from '../shared/glsl';
import { OR_CATCH_GLSL } from '../shared/opening';
import { rand } from './spray';

/** One sea of the set breaking on a foot. */
export interface Strike {
  /** Where the swell meets the stone at the waterline. */
  x: number;
  z: number;
  /** The way out from the stone to the open water, a unit vector on the ground. */
  out: [number, number];
  /** Seconds of the place at which it strikes. */
  seconds: number;
  /** Metres of the foot the sea breaks along. */
  width: number;
  /** Metres the tallest water goes up the blade. */
  height: number;
  /** Metres the face of the blade goes sideways (x, z) for each metre up: the water climbs the stone, not the air beside it. */
  lean: [number, number];
  /** The stone's face on the side the sea strikes: x and z of it, so many metres along the foot and so high. */
  face?: (along: number, y: number) => [number, number];
  /** Tells the cards of one strike from those of another. */
  id: number;
  /**
   * A sea that slams a face close to the lens (the opening's first): the water is torn fine as it goes up, so the air stops it sooner and
   * it is seen to fall; its foot is a dense white body; near the lens its drops are fewer, larger and soft.
   */
  slam?: boolean;
  /** Only the white water at the foot and down the stone is drawn: a sea that has broken before the film opens. */
  wash?: boolean;
}

const VERTEX = /* glsl */ `
${RIG_GLSL}
${OR_CATCH_GLSL}
attribute vec4 aAt;
attribute vec4 aVel;
attribute vec4 aLook;
varying vec2 vUv;
varying vec4 vLook;
varying vec3 vLight;
varying vec3 vBack;
varying float vKind;
varying float vLong;
varying float vBead;
varying float vDense;
varying float vNear;
varying float vCatch;
void main() {
  vec4 centre = viewMatrix * vec4(aAt.xyz, 1.0);
  vec3 way = mat3(viewMatrix) * aVel.xyz;
  // The whole of aVel.w is the kind of card. Its fraction is set for a slam alone: over 0.05 the card is a slam's, and the rest is how
  // dense and white the water is there (the body low on the stone).
  float kind = floor(aVel.w + 0.001);
  float slam = step(0.04, aVel.w - kind);
  float dense = clamp((aVel.w - kind - 0.05) / 0.4, 0.0, 1.0);
  float fast = length(way.xy);
  // A slam's water leaves faster than the shutter can draw it out: it is a body, not a fan of spikes.
  fast = mix(fast, min(fast, 26.0), slam);
  float near = slam * (1.0 - smoothstep(110.0, 420.0, -centre.z));
  // Water in flight is seen drawn out along its way for as long as the shutter stands open, and a sheet of it is long that way to begin with.
  vec2 along = fast > 0.05 ? way.xy / fast : vec2(0.0, 1.0);
  float drawn = kind < 0.5 ? mix(1.5 + 0.05 * fast, 1.2 + 0.02 * fast, slam) : (kind < 1.5 ? 1.0 + 0.03 * fast : 1.0);
  // A bead is drawn out further than the handful it flies in.
  vBead = (1.0 + 0.11 * fast) / drawn;
  if (kind > 1.5) {
    float turn = aLook.w * 6.2832;
    along = kind > 2.5 ? vec2(0.0, 1.0) : vec2(sin(turn), cos(turn));
    drawn = kind > 2.5 ? aLook.w : 1.0;
  }
  vec2 across = vec2(along.y, -along.x);
  float size = aAt.w;
  if (kind > 0.5 && kind < 1.5) {
    // Close to the lens a handful of beads is a few big soft drops, and most handfuls are not seen at all.
    size *= (1.0 + 0.6 * near) * step(0.62 * near, fract(aLook.y * 13.7));
  }
  centre.xy += (across * position.x + along * position.y * drawn) * size;
  vDense = dense;
  vNear = near;
  vUv = position.xy;
  vLook = aLook;
  vKind = kind;
  vLong = drawn;
  vec4 land = landAt(aAt.xz);
  float open = mix(land.g, 1.0, clamp((aAt.y - land.r) / 120.0, 0.0, 1.0));
  float sun = sunAt(aAt.xyz, land);
  // Thrown water in the open air is lit from every side: the sky all round it and the sun where it reaches.
  // The body of the burst is cool, the sky's; the low sun lights the side of it that stands to the sun, and that side alone.
  vec3 sunCool = mix(uSunColour, vec3(dot(uSunColour, vec3(0.3333))), 0.55);
  float toSun = kind < 1.5 ? 0.12 + 0.95 * aLook.w : 0.5;
  vLight = (skyIrradiance(vec3(0.0, 1.0, 0.0)) * (0.5 + 0.7 * open) + sunCool * toSun * sun) / 3.14159;
  // White water in a stone's shade is still white: the sky's blue goes out of it where it is a body, and it takes the light of all the open sea before it.
  vLight = mix(vLight, vec3(dot(vLight, vec3(0.3333))) * vec3(0.97, 1.0, 1.03) * (1.4 + 1.9 * dense), slam * (0.6 + 0.4 * dense));
  // Between the lens and the light it burns: the sun, or the break in the cloud, comes forward through it.
  vec3 ray = normalize(aAt.xyz - cameraPosition);
  float throughSun = pow(max(dot(ray, uSunDir), 0.0), 3.0);
  float throughBreak = pow(max(dot(ray, uSkyBreak), 0.0), 3.0);
  vBack = uSunColour * throughSun * sun * 0.3 + skyRadiance(uSkyBreak) * throughBreak * 0.22 * open;
  vCatch = 0.0;
  if (slam > 0.0 && kind < 1.5) {
    float caught = openingOrCatch(aAt.xyz, uTime);
    float litFace = smoothstep(0.28, 0.78, aLook.w);
    vLight *= 1.0 - 0.14 * caught * (1.0 - litFace);
    vCatch = caught * (0.12 + 0.88 * litFace);
  }
  gl_Position = projectionMatrix * centre;
}`;

const FRAGMENT = /* glsl */ `
precision highp float;
${RIG_UNIFORMS_GLSL}
uniform sampler2D tFoam;
uniform sampler2D tDrops;
varying vec2 vUv;
varying vec4 vLook;
varying vec3 vLight;
varying vec3 vBack;
varying float vKind;
varying float vLong;
varying float vBead;
varying float vDense;
varying float vNear;
varying float vCatch;
void main() {
  float r2 = dot(vUv, vUv);
  vec2 seed = vLook.y * vec2(3.1, 7.3);
  float alpha;
  vec3 col;
  if (vKind < 0.5) {
    // A sheet of thrown water: thick where it left the sea, torn into holes and then into strings as it goes (vLook.z: how far gone).
    vec4 t = texture2D(tFoam, vUv * vec2(0.3, 0.3 * vLong * 0.45) + seed);
    vec4 fine = texture2D(tFoam, vUv * vec2(1.1, 0.42 * vLong) + seed.yx);
    float rim = 1.0 - smoothstep(0.25, 1.0, r2 + 1.1 * (t.r - 0.5) + 0.5 * (fine.g - 0.4));
    float web = 0.55 * t.g + 0.45 * fine.r + 0.35 * fine.a;
    float holes = smoothstep(vLook.z * 0.95 - 0.12, vLook.z * 0.95 + 0.2, web + 0.25 * rim);
    float thick = rim * holes;
    // The body low on the stone is not see through: no holes in it, only its torn rim.
    alpha = mix(thick, clamp(rim * (0.9 + 1.2 * web), 0.0, 1.0), 0.8 * vDense) * vLook.x;
    // Thick water is grey against the light and its thin edges are bright; lit from the front it is white with the folds in shade.
    float fold = 0.55 + 0.45 * smoothstep(0.25, 0.75, fine.r) + 0.3 * (t.g - 0.4);
    float heart = smoothstep(0.35, 0.9, thick * web * 1.6);
    col = vec3(0.95, 0.96, 0.96) * vLight * fold * (0.7 + 0.3 * vUv.y) * (1.0 - 0.32 * heart * (1.0 - 0.7 * vDense)) + vBack * (1.6 - 1.1 * heart);
    if (vCatch > 0.0) {
      // The low sun slips through torn water, not through the sheet's solid heart. Coverage is still the water's own.
      float thin = smoothstep(0.05, 0.32, thick) * (1.0 - smoothstep(0.42, 0.74, thick));
      float strand = smoothstep(0.32, 0.72, 0.56 * fine.r + 0.44 * t.g);
      col += uSunColour * (vCatch * 0.091 * thin * (0.29 + 0.71 * strand));
    }
  } else if (vKind < 1.5) {
    // Droplets: a handful to a card, each its own bead, drawn out along its flight.
    vec2 q = vUv * vec2(0.3, 0.3 / vBead) + seed;
    float beads = texture2D(tDrops, q).r;
    float lobe = 1.0 - smoothstep(0.25, 1.0, r2);
    // Near the lens the beads are out of focus and in flight: big, soft, a few.
    float soft = textureLod(tDrops, q * 0.45 + 0.37, 2.5).r;
    alpha = mix(clamp(beads * 1.5, 0.0, 1.0), clamp(soft * 2.6, 0.0, 1.0) * 0.55, vNear) * lobe * vLook.x;
    col = vec3(0.97, 0.98, 0.98) * (vLight * 1.15 + vBack * 2.2);
    if (vCatch > 0.0) col += uSunColour * (0.026 * vCatch);
  } else if (vKind < 2.5) {
    // What is too fine to fall: mist, grey, with the light coming through it.
    vec4 t = texture2D(tFoam, vUv * 0.19 + seed);
    float body = 1.0 - smoothstep(-0.1, 0.95, r2 + 0.3 * (t.r - 0.5));
    alpha = body * (0.55 + 0.45 * t.a) * vLook.x;
    col = vec3(0.95, 0.96, 0.96) * (vLight * vec3(0.3, 0.33, 0.35) + vBack * 0.6);
  } else {
    // White water on the stone and at its foot: heads and strings, running.
    vec4 t = texture2D(tFoam, vUv * vec2(0.5, 0.5 * vLong * 0.4) + seed);
    vec4 fine = texture2D(tFoam, vUv * vec2(1.7, 0.5 * vLong) + seed.yx);
    float eat = r2 + 1.4 * (t.r - 0.5) + 0.7 * (0.5 - fine.g);
    float body = 1.0 - smoothstep(0.15, 0.75, eat);
    alpha = body * mix(0.5 + 0.5 * fine.a, 1.0, 0.8 * vDense) * vLook.x;
    col = vec3(0.95, 0.96, 0.96) * vLight * (0.6 + 0.45 * fine.g + 0.25 * vUv.y) + vBack * 0.5;
  }
  // No card shows its own edge.
  alpha = clamp(alpha * (1.0 - smoothstep(0.6, 1.0, max(abs(vUv.x), abs(vUv.y)))), 0.0, 1.0) * (1.0 - uSolo);
  gl_FragColor = vec4(col * alpha, alpha);
}`;

/** Beads of water scattered over a square, a few to a hand: round, of many sizes, most of them small. Worked out, not loaded. */
export function dropsTexture(): THREE.DataTexture {
  const N = 256;
  const data = new Uint8Array(N * N);
  const cover = new Float32Array(N * N);
  for (let i = 0; i < 520; i++) {
    const cx = rand(7001, i) * N;
    const cy = rand(7002, i) * N;
    const s = rand(7003, i);
    const radius = 0.7 + 2.6 * s * s * s;
    const bright = 0.45 + 0.55 * rand(7004, i);
    const reach = Math.ceil(radius + 1);
    for (let dy = -reach; dy <= reach; dy++) {
      for (let dx = -reach; dx <= reach; dx++) {
        const x = (((Math.floor(cx) + dx) % N) + N) % N;
        const y = (((Math.floor(cy) + dy) % N) + N) % N;
        const d = Math.hypot(Math.floor(cx) + dx + 0.5 - cx, Math.floor(cy) + dy + 0.5 - cy);
        const v = bright * Math.min(1, Math.max(0, radius + 0.5 - d));
        const at = y * N + x;
        cover[at] = Math.max(cover[at] as number, v);
      }
    }
  }
  for (let i = 0; i < N * N; i++) data[i] = Math.round(255 * (cover[i] as number));
  const t = new THREE.DataTexture(data, N, N, THREE.RedFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

const G = 9.81;

/** Cards of one strike: sheets, droplets, mist, and white water at the foot and down the stone. */
const SHEETS = 300;
const DROPS = 1400;
const MIST = 110;
const FOOT = 190;
export const STRIKE_CARDS = SHEETS + DROPS + MIST + FOOT;
const JETS = 30;

export class Burst {
  readonly mesh: THREE.Mesh;
  private readonly at: THREE.InstancedBufferAttribute;
  private readonly vel: THREE.InstancedBufferAttribute;
  private readonly look: THREE.InstancedBufferAttribute;
  private readonly geometry: THREE.InstancedBufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  private readonly drops: THREE.DataTexture;
  private readonly sun: THREE.Vector3;
  private used = 0;

  constructor(readonly count: number, uniforms: Record<string, THREE.IUniform>) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
    this.vel = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
    for (const a of [this.at, this.vel, this.look]) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aAt', this.at);
    g.setAttribute('aVel', this.vel);
    g.setAttribute('aLook', this.look);
    this.geometry = g;
    this.drops = dropsTexture();
    this.sun = (uniforms.uSunDir as THREE.IUniform<THREE.Vector3>).value;
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { ...uniforms, tDrops: { value: this.drops } },
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }

  private put(x: number, y: number, z: number, size: number, vx: number, vy: number, vz: number, kind: number, alpha: number, seed: number, gone: number, spin: number): void {
    if (this.used >= this.count || alpha <= 0.004) return;
    this.at.setXYZW(this.used, x, y, z, size);
    this.vel.setXYZW(this.used, vx, vy, vz, kind);
    this.look.setXYZW(this.used, alpha, seed, gone, spin);
    this.used++;
  }

  /** Lay out every strike for a time of the place. `wind`: where it blows to, metres a second on the ground. `still`: how much of it is drawn (1 all). */
  setTime(seconds: number, strikes: readonly Strike[], wind: [number, number], still = 1): void {
    this.used = 0;
    for (const s of strikes) {
      const t = seconds - s.seconds;
      if (t < -0.2 || t > 16) continue;
      const tx = -s.out[1];
      const tz = s.out[0];
      // A place on the foot and the fingers that go up from it: tall where the sea meets the stone square, low shoulders along the rest.
      const jet = (n: number): { along: number; power: number; late: number; side: number; out: number } => {
        const id = s.id * 977 + n;
        const along = (rand(id, 1) - 0.5) * 0.95;
        const peak = Math.exp(-(along * along) / 0.06);
        const reach = rand(id, 2);
        return {
          along,
          power: Math.sqrt((0.3 + 0.7 * peak) * (0.55 + 0.45 * reach)),
          late: 0.55 * Math.abs(along) + 0.3 * rand(id, 3),
          side: (rand(id, 4) - 0.5) * 5 + 9 * along,
          out: 0.8 + 2.6 * rand(id, 5),
        };
      };
      const top = Math.sqrt(2 * G * s.height);
      // A slam's water is torn fine: the air's drag on it is several times a sheet's. The speed it leaves at is the one that carries it,
      // against that drag, as high as the sheet's speed would against a sheet's.
      const slam = s.slam === true;
      const reached = (v: number, k: number): number => v / k - (G / (k * k)) * Math.log(1 + (k * v) / G);
      const speedFor = (high: number, k: number): number => {
        let lo = 0;
        let hi = 600;
        for (let n = 0; n < 24; n++) {
          const mid = 0.5 * (lo + hi);
          if (reached(mid, k) < high) lo = mid;
          else hi = mid;
        }
        return 0.5 * (lo + hi);
      };
      const SHEET_DRAG = slam ? 1.0 : 0.16;
      const flag = slam ? 0.05 : 0;
      // How far a place on the foot stands to the sun's side of the burst, 0 to 1.
      const sunward = (along: number, id: number): number => Math.min(1, Math.max(0, 0.5 + 0.9 * along * (tx * this.sun.x + tz * this.sun.z) + 0.5 * (rand(id, 31) - 0.5)));
      // A taller burst is a bigger body of water: its sheets and heads are wider with it.
      const big = Math.sqrt(s.height / 50);
      // A body thrown with drag k in a wind: where it is and how fast, after `a` seconds, from the launch alone.
      const fly = (a: number, k: number, v0: [number, number, number], blown: number): [number, number, number, number, number, number] => {
        const e = Math.exp(-k * a);
        const q = (1 - e) / k;
        const wx = wind[0] * blown;
        const wz = wind[1] * blown;
        const fall = -G / k;
        return [wx * a + (v0[0] - wx) * q, fall * a + (v0[1] - fall) * q, wz * a + (v0[2] - wz) * q, wx + (v0[0] - wx) * e, fall + (v0[1] - fall) * e, wz + (v0[2] - wz) * e];
      };
      const launch = (j: ReturnType<typeof jet>, gain: number, wide: number, id: number, k = 0.16, climb = 1): [number, number, number] => {
        const up = slam ? speedFor(reached(top * j.power * gain, 0.16), k) : top * j.power * gain;
        // What the air stops sooner leaves faster sideways too, or the burst would stand as one thin column.
        const spread = slam ? Math.min(4.5, Math.pow(k / 0.16, 0.75)) : 1;
        const sx = (j.side + wide * (rand(id, 21) - 0.5) * 9) * spread;
        const so = (j.out + wide * (rand(id, 22) - 0.3) * 5) * spread;
        return [s.lean[0] * up * climb + tx * sx + s.out[0] * so, up, s.lean[1] * up * climb + tz * sx + s.out[1] * so];
      };
      const base = (j: ReturnType<typeof jet>, id: number): [number, number] => {
        const a = j.along * s.width + (rand(id, 23) - 0.5) * 3;
        const o = 0.8 + 2.5 * rand(id, 24);
        return [s.x + tx * a + s.out[0] * o, s.z + tz * a + s.out[1] * o];
      };

      // Sheets: each finger is a run of cards that leave one after another, so the column stands from the sea to its head while it is fed.
      // A slam close to the lens: a fifth of the sheets, each larger and denser. Every card there is a second of drawing over a film's opening.
      for (let i = 0; i < SHEETS && !s.wash; i += slam ? 5 : 1) {
        const id = s.id * 100000 + i;
        const j = jet(i % JETS);
        const order = Math.floor(i / JETS) / (SHEETS / JETS);
        const a = t - j.late - 0.55 * order - 0.08 * rand(id, 6);
        if (a < 0) continue;
        // Some of it climbs the stone and some stands in the air before it.
        // One in four of a slam's is a clot: a small thick piece the air holds less, thrown clear of the body, so its edge and top are ragged.
        const clot = slam && (i / 5) % 4 === 3;
        const drag = clot ? 0.4 : SHEET_DRAG;
        const v0 = clot
          ? launch(j, 0.85 + 0.45 * rand(id, 7), 0.5, id, drag, 0.2 + 0.9 * rand(id, 26))
          : launch(j, 1 - 0.3 * order - 0.1 * rand(id, 7), 0.35, id, SHEET_DRAG, slam ? 0.35 + 0.65 * rand(id, 26) : 1);
        const [dx, dy, dz, vx, vy, vz] = fly(a, drag, v0, 0.5);
        const y = 0.6 + dy;
        if (y < -2) continue;
        const [bx, bz] = base(j, id);
        // It tears as it goes: whole as it leaves the sea, holes by its top, strings on the way down.
        // A slam's body comes apart on its way down: from a second and a quarter on it is holes and strings, not one soft mass.
        const apart = slam ? Math.min(1, Math.max(0, (a - 1.25) / 0.9)) : 0;
        const gone = clot ? 0.1 + 0.08 * a : Math.min(slam ? 0.9 : 1, 0.12 + (slam ? 0.24 : 0.3) * a + 0.2 * rand(id, 8) + 0.2 * apart * apart * (3 - 2 * apart));
        const fade = Math.min(1, a / 0.1) * Math.min(1, Math.max(0, (y + 2) / 5)) * (1 - (slam ? 0.25 : 0.6) * Math.max(0, gone - 0.6) / 0.4);
        // The low third of a slam is its body: dense and white, thinning upward into the torn water.
        const low = slam ? Math.min(1, Math.max(0, 1 - y / (0.22 * s.height))) : 0;
        // The body holds whole for its first two seconds, then opens into holes and strings as it comes down.
        const whole = slam ? Math.max(0, 1 - a / 2.2) * (1 - Math.min(1, apart * 1.5)) : 0;
        const size = big * (1.5 + 1.5 * Math.min(a, 2.5)) * (0.6 + 0.8 * rand(id, 9)) * (0.6 + 0.5 * j.power) * (clot ? 0.5 : slam ? 1.7 + 0.5 * low : 1);
        this.put(bx + dx, y, bz + dz, size, vx, vy, vz, flag + (clot ? 0.4 * whole : slam ? (0.2 + 0.2 * low) * whole : 0), 0.92 * fade * still, rand(id, 10), gone * (1 - 0.6 * low * whole), sunward(j.along, id));
      }

      // Droplets: thrown wide of the fingers, faster than the sheets at first and slowed sooner, each card a handful of beads.
      // A slam near the lens is drawn with fewer handfuls, each larger.
      for (let i = 0; i < DROPS && !s.wash; i += slam ? 6 : 1) {
        const id = s.id * 100000 + 20000 + i;
        const j = jet(Math.floor(rand(id, 1) * JETS));
        const a = t - j.late - 0.7 * rand(id, 6) * rand(id, 11);
        if (a < 0) continue;
        const small = rand(id, 12);
        // A slam's drops are of every size: the fine ones stop and hang, the heavy ones go on up and come down hard.
        const k = slam ? 0.45 + 1.5 * small * small : 0.1 + 0.4 * small * small;
        // One in three is of the crown: thrown low and wide of the foot as the sea strikes, and down again inside two seconds.
        const crown = (slam ? i / 6 : i) % 3 === 0;
        const v0 = crown ? launch(j, 0.1 + 0.22 * rand(id, 7), 3.4, id, k, 0.2) : launch(j, 0.55 + 0.75 * rand(id, 7), 1.6, id, k, 0.2 + 0.5 * rand(id, 25));
        const [dx, dy, dz, vx, vy, vz] = fly(a, k, v0, 0.45);
        const y = 0.6 + dy;
        if (y < -0.5) continue;
        const [bx, bz] = base(j, id);
        const fade = Math.min(1, a / 0.08) * Math.min(1, Math.max(0, (y + 0.5) / 1.5)) * Math.max(0, Math.min(1, 2 * (1 - a / ((slam ? 4.6 : 2.8) + 2.4 * rand(id, 13) * big))));
        this.put(bx + dx, y, bz + dz, big * (0.9 + 0.5 * Math.min(a, 3)) * (0.6 + 1.1 * rand(id, 9)) * (slam ? 1.9 - 1.1 * small : 1), vx, vy, vz, 1 + flag, (0.75 + 0.25 * small) * fade * still, rand(id, 10), 0, sunward(j.along, id));
      }

      // Mist: the finest water stops in the air near the top of its finger and goes off down the wind, thinning.
      for (let i = 0; i < MIST && !s.wash; i += slam ? 3 : 1) {
        const id = s.id * 100000 + 40000 + i;
        const j = jet(Math.floor(rand(id, 1) * JETS));
        const a = t - j.late - 1.1 - 1.6 * rand(id, 6);
        const life = 4 + 3.5 * rand(id, 13);
        if (a < 0 || a > life) continue;
        const v0 = launch(j, 0.75 + 0.3 * rand(id, 7), 1.2, id);
        const [dx, dy, dz, vx, vy, vz] = fly(a, 1.1 + 0.8 * rand(id, 12), [v0[0], v0[1] * 1.6, v0[2]], 0.75);
        const sink = 5.5 * a;
        const y = Math.max(0.6 + dy + sink, 1.5);
        const [bx, bz] = base(j, id);
        const fade = Math.min(1, a / 1.5) * Math.pow(1 - a / life, 1.4);
        this.put(bx + dx, y, bz + dz, big * (2.5 + 1.5 * a + 2.5 * rand(id, 9)) * (slam ? 0.75 : 1), vx, vy, vz, 2, 0.085 * fade * still, rand(id, 10), 0, rand(id, 14));
      }

      // The foot: the sea piles white against the stone, boils out from it over the water, and what went up the face runs back down it.
      for (let i = 0; i < FOOT; i++) {
        const id = s.id * 100000 + 60000 + i;
        const along = (rand(id, 1) - 0.5) * 1.15;
        const peak = Math.exp(-(along * along) / 0.07);
        const late = 0.55 * Math.abs(along) + 0.3 * rand(id, 3);
        const stone = s.face;
        if (i % 2 === 0 && stone) {
          // Runs down the stone: born where the sheet wetted it, falling at the pace of water down a wall.
          const a = t - late - 0.8 - 2.4 * rand(id, 6);
          const life = 3.5 + 3 * rand(id, 7);
          if (a < 0 || a > life) continue;
          const from = s.height * (0.15 + 0.6 * rand(id, 8)) * (0.25 + 0.75 * peak);
          const speed = 3 + 5 * rand(id, 11);
          const y = from - speed * a - 0.8 * a * a;
          if (y < 0.5) continue;
          const o = 0.7 + 0.5 * rand(id, 24);
          const on = stone(along * s.width, y);
          const x = on[0] + s.out[0] * o;
          const z = on[1] + s.out[1] * o;
          const fade = Math.min(1, a / 0.4) * Math.pow(1 - a / life, 0.8) * Math.min(1, (y - 0.5) / 2);
          this.put(x, y, z, 0.9 + 1.3 * rand(id, 9), 0, -speed, 0, 3 + flag, 0.7 * fade * still, rand(id, 10), 0, 2.2 + 2.5 * rand(id, 12));
        } else {
          // The near slam's lateral boil is drawn in the sea mesh, with a pressure ridge and its attached runout. These upright
          // cards remain for the distant breaker alone; the near slam's water running down its rock is still drawn above.
          if (slam) continue;
          // The boil: heads of white water low on the sea, pushed out from the stone and sinking into foam.
          const a = t - late - 0.5 * rand(id, 6) + 0.15;
          const life = 3 + 4 * rand(id, 7);
          if (a < 0 || a > life) continue;
          const o = 1 + (4 + 9 * rand(id, 8)) * (1 - Math.exp(-a / 1.6));
          const lump = rand(id, 13) * rand(id, 14);
          const y = 0.3 + 2.2 * lump + (1 + 9 * lump * (0.3 + 0.7 * peak)) * Math.sin(Math.min(1, a / (1.2 + rand(id, 12))) * Math.PI) * Math.exp(-a / 2.5);
          const x = s.x + tx * along * s.width * 1.1 + s.out[0] * o;
          const z = s.z + tz * along * s.width * 1.1 + s.out[1] * o;
          const fade = Math.min(1, a / 0.15) * Math.pow(1 - a / life, 1.2);
          this.put(x, y, z, big * (0.5 + 4.5 * lump) * (0.6 + 0.4 * Math.min(a, 2)), 0, 0, 0, 3, (0.25 + 0.7 * rand(id, 9)) * fade * still, rand(id, 10), 0, 0.7 + 0.6 * rand(id, 15));
        }
      }
    }
    this.geometry.instanceCount = this.used;
    this.at.needsUpdate = true;
    this.vel.needsUpdate = true;
    this.look.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.drops.dispose();
  }
}
