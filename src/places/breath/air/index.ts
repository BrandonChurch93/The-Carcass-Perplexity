// The sky, the dawn haze, the fog banks and the fog that pours from the cave, the heavy vapour of the shafts, and the breath the main shaft lets out.
// sky.ts is the dome; volume.ts is the one half-size pass that draws everything that is not solid; noise.ts is the block of noise they are cut from.
import * as THREE from 'three';
import { volumeUniforms } from '../../../core/engine';
import { QUAD_VERTEX } from '../../../core/post';
import { smooth } from '../land';
import { EXHALE, SMALLER, WIND } from '../shared/anchors';
import type { Context, Piece } from '../shared/context';
import { bakeNoise } from './noise';
import { createSky } from './sky';
import { MAX_BODIES, VOLUME_FRAGMENT } from './volume';

export const PARTS: readonly string[] = ['sky', 'air', 'fog', 'vapour', 'exhale'];

/** A far body of vapour or fog: a leaning ellipsoid of lumps. Lengths in metres. */
interface Body {
  part: 'fog' | 'vapour' | 'exhale';
  /** Its centre. */
  at: readonly [number, number, number];
  /** Half its size along its own x, up, and along its own z. */
  size: readonly [number, number, number];
  /** Its turn about y, radians. */
  turn?: number;
  /** Metres sideways (x, z) for each metre of height. */
  lean?: readonly [number, number];
  /** Thickness for a metre of path at its heart. */
  dense: number;
  /** Metres of one repeat of its lumps, and how much of it the lumps leave open (0 a solid mass, 0.6 separate billows). */
  repeat: number;
  open?: number;
  /** Metres a second its lumps climb, and how much of the sun it takes. */
  climb?: number;
  sun?: number;
  shelf?: boolean;
  wake?: boolean;
  cavity?: boolean;
}

/** Bounds in world metres for a turned and leaning ellipsoid. */
function bodyBounds(b: Body): THREE.Box3 {
  const [rx, ry, rz] = b.size;
  const cy = Math.cos(b.turn ?? 0);
  const sy = Math.sin(b.turn ?? 0);
  const ex = Math.hypot(cy * rx, sy * rz, (b.lean?.[0] ?? 0) * ry);
  const ez = Math.hypot(sy * rx, cy * rz, (b.lean?.[1] ?? 0) * ry);
  const [x, y, z] = b.at;
  return new THREE.Box3(new THREE.Vector3(x - ex, y - ry, z - ez), new THREE.Vector3(x + ex, y + ry, z + ez));
}

/** How the breath goes, from `u` seconds after the shaft starts to breathe out: the level in the shaft (metres), how far it stands over the lip,
 *  how much lies on the apron of rock beside the lip, how far it has spread along the channel. Each 0 to 1 but the first. */
/** How emptied the shaft is by its breath, 0 to 1: nothing before it, whole three seconds after it, gone in ten more. */
export function spentAt(seconds: number): number {
  const u = seconds - EXHALE;
  const after = (x: number): number => 0.5 * (x + Math.sqrt(x * x + 0.25));
  return smooth((u - 3) / 2.2) * Math.exp(-after(u - 6.5) / 3);
}

export function breathAt(seconds: number): [number, number, number, number] {
  const u = seconds - EXHALE;
  const swell = 0.5 * Math.sin(seconds * 0.9) + 0.3 * Math.sin(seconds * 0.37 + 1);
  // It fills from below for a second, wells up over the mouth for two more, then slides off over the west lip and thins: by three and a
  // half seconds (the end of the shot that looks down the shaft) the rock shows again. Every part is smooth in time: no corner.
  const after = (x: number): number => 0.5 * (x + Math.sqrt(x * x + 0.25));
  // It does not come from nothing: for five seconds before it the pool swells toward the brim and what stands over the wells thickens, so
  // the breath is the top of a rise and not a thing switched on. The swell is gone into the breath by the time the breath is whole.
  const build = smooth((u + 5.5) / 5.5) * Math.exp(-after(u - 3) / 1.5);
  const fill = smooth((u - 0.1) / 1.2);
  const burst = smooth((u - 0.3) / 2.0) * (0.08 + 0.92 * Math.exp(-after(u - 2.3) / 0.9));
  const over = 1 - (1 - 0.22 * build) * (1 - burst);
  // After the breath the shaft stands full of mist nearly to the brim, and it sinks back over the next quarter of a minute.
  const risen = fill * (0.3 + 0.7 * Math.exp(-after(u - 2.6) / 4));
  // The breath spends it: once it has gone over the lip the pool falls a stride or two under where it lay, enough for the far rim to
  // stand clear over it and not so far that the tiers down in the shaft are bared, and it fills again in ten seconds.
  const spent = spentAt(seconds);
  const level = -10 + swell + 3.5 * (1 - (1 - 0.6 * build) * (1 - risen)) + 1.5 * smooth((u - 2.5) / 2.5) * Math.exp(-after(u - 6) / 7) - 2.2 * spent;
  const poured = smooth((u - 1.6) / 1.8) * (0.25 + 0.75 * Math.exp(-after(u - 3.6) / 2.6));
  const apron = 1 - (1 - 0.3 * build) * (1 - poured);
  const spread = smooth((u - 2.2) / 7);
  return [level, over, apron, spread];
}

// The two wells feed three shallow packets that reach the west lip in succession.
// x and z of the mouth, birth relative to the exhale, life, wind speed and gain.
const VENT_PACKETS = [
  [-20, -10, -0.53, 4.65, 4.9, 1.05],
  [-21, 4, 0.13, 4.10, 4.2, 0.85],
  [-10, 15, 0.66, 4.80, 4.8, 0.91],
] as const;

export function create(ctx: Context): Piece {
  const noise = bakeNoise(ctx.rng('air/noise'));
  const sky = createSky(ctx, noise);
  ctx.scene.add(ctx.parts.built('sky', sky.dome));
  for (const name of ['air', 'fog', 'vapour', 'exhale']) ctx.parts.effect(name, 'built');

  const bodies: Body[] = [];
  // The vapour that stands over the smaller shafts: a column that leans with the wind and widens.
  for (const [x, z, r, tall] of SMALLER) {
    // A column that climbs, leans with the wind as it climbs and opens into a plume that trails off down the wind.
    // Far off it is a heap of steam over its pool, as broad as it is tall, and not a column to the top of the sky.
    const far = Math.hypot(x, z) > 450;
    // A small vent near by is a low puff blown flat down the wind, white at its foot, as the approved pictures have it.
    const rise = r * (2.6 + 3.2 * tall) * (far ? 0.52 : 0.62);
    const lean: [number, number] = far ? [-0.2, 0.07] : [-1.0, 0.36];
    bodies.push({ part: 'vapour', at: [x + lean[0] * rise * 0.5, rise * 0.5, z + lean[1] * rise * 0.5], size: [r * (far ? 1.0 + 0.7 * tall : 1.3 + 0.6 * tall), rise * 0.58, r * (far ? 1.0 + 0.7 * tall : 1.3 + 0.6 * tall)], lean, dense: (far ? 0.68 : 0.4) / r, repeat: r * (far ? 2.6 : 1.9), open: far ? 0.62 : 0.8, climb: far ? 6 + r * 0.04 : 4.5 + r * 0.2, sun: far ? 1.2 : 0.65 });
    bodies.push({ part: 'vapour', at: [x + lean[0] * rise * 1.2, rise * 1.0, z + lean[1] * rise * 1.2], size: [r * (2.4 + 1.6 * tall), rise * 0.3, r * (1.6 + 1.0 * tall)], lean: [-1.4, 0.5], dense: (far ? 0.008 : 0.022) / r, repeat: r * 4.0, open: 0.68, climb: 2.4, sun: 0.5 });
  }
  // The banks that lie out on the flats.
  for (const [x, z, rx, ry, rz] of [
    [-2300, -1500, 1100, 70, 520],
    [-1500, -2900, 900, 90, 600],
    [-3200, 300, 800, 60, 900],
  ] as const) {
    bodies.push({ part: 'fog', at: [x, 20, z], size: [rx, ry, rz], dense: 0.0009, repeat: 300, open: 0.8, climb: 0.4, sun: 0.9 });
  }
  // The banks that lie at the foot of the far cliff, in front of it: heaped and torn, so that the cliff's foot is lost in fog and not in a level band.
  for (const [x, z, rx, ry, rz, turn] of [
    [700, -2300, 620, 55, 260, 0.3],
    [1500, -1900, 560, 70, 240, 0.9],
    [2100, -1150, 520, 60, 230, 1.2],
    [150, -2700, 500, 45, 220, 0.1],
  ] as const) {
    bodies.push({ part: 'fog', at: [x, 26, z], size: [rx, ry, rz], turn, dense: 0.0016, repeat: 460, open: 0.62, climb: 0.5, sun: 0.9 });
  }
  // The tidal shelf feeds three shallow banks at different depths. The vapour shears through these footprints.
  const downwind = Math.atan2(WIND[1], WIND[0]);
  bodies.push(
    { part: 'fog', shelf: true, at: [-54, 0.42, -39], size: [13, 1.58, 4.8], turn: downwind - 0.34, lean: WIND, dense: 0.103, repeat: 24, open: 0.37, climb: 0.15, sun: 1.17 },
    { part: 'fog', shelf: true, at: [-27, 1.05, -69], size: [18, 2.25, 8.5], turn: downwind + 0.13, lean: WIND, dense: 0.083, repeat: 29, open: 0.46, climb: 0.19, sun: 0.95 },
    { part: 'fog', shelf: true, at: [40, 1.85, -156], size: [41, 3.8, 16], turn: downwind + 0.21, lean: WIND, dense: 0.019, repeat: 61, open: 0.63, climb: 0.24, sun: 0.53 },
  );
  // Leave open water and bare rock between the banks. The wakes sit at different distances, not in one line below the cliff.
  const wakes: Body[] = [
    { part: 'fog', wake: true, at: [72, 1.95, -120], size: [23, 4.2, 9.6], turn: downwind + 0.27, lean: WIND, dense: 0.075, repeat: 24, open: 0.49, climb: 0.18, sun: 0.65 },
    { part: 'fog', wake: true, at: [193, 3.0, -233], size: [41, 6.45, 24], turn: downwind - 0.24, lean: WIND, dense: 0.047, repeat: 43, open: 0.57, climb: 0.27, sun: 0.46 },
    { part: 'fog', wake: true, at: [142, 3.85, -443], size: [56, 7.9, 30], turn: downwind + 0.37, lean: WIND, dense: 0.031, repeat: 56, open: 0.67, climb: 0.28, sun: 0.34 },
    { part: 'vapour', cavity: true, at: [4.9, -12.7, -14], size: [4.7, 1.65, 2.25], turn: downwind + 0.18, lean: [-0.68, 0.25], dense: 0.178, repeat: 9.5, open: 0.43, climb: 0.26, sun: 0 },
  ];
  const bounded = wakes.map((body, i) => ({ body, index: bodies.length + i, bounds: bodyBounds(body) }));
  const frustum = new THREE.Frustum();
  const viewProjection = new THREE.Matrix4();

  const vec4s = (): THREE.Vector4[] => Array.from({ length: MAX_BODIES }, () => new THREE.Vector4());
  const bodyA = vec4s();
  const bodyB = vec4s();
  const bodyC = vec4s();
  const bodyD = vec4s();
  const seeds = ctx.rng('air/bodies');
  const bodySeed = Array.from({ length: MAX_BODIES }, () => seeds.next() * 5);
  const show = new THREE.Vector4(1, 1, 1, 1);
  const breath = new THREE.Vector4(-9, 0, 0, 0);
  const count = { value: 0 };
  const spent = { value: 0 };
  const packetMix = { value: 0 };
  const packets = VENT_PACKETS.map(() => new THREE.Vector4());

  const volume = new THREE.ShaderMaterial({
    vertexShader: QUAD_VERTEX,
    fragmentShader: VOLUME_FRAGMENT,
    uniforms: {
      ...ctx.rig.uniforms,
      ...volumeUniforms(),
      tNoise: { value: noise },
      uShow: { value: show },
      uBreath: { value: breath },
      uSpent: spent,
      uPacketMix: packetMix,
      uPackets: { value: packets },
      uHaze: { value: new THREE.Vector4(1.6e-3, 6, 4.8e-4, 25) },
      uBodyCount: count,
      uBodyA: { value: bodyA },
      uBodyB: { value: bodyB },
      uBodyC: { value: bodyC },
      uBodyD: { value: bodyD },
    },
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
    toneMapped: false,
  });

  const order: { body: Body; index: number; far: number }[] = [];
  let breathing: Body[] = [];

  return {
    volume,
    setTime: (seconds) => {
      breath.set(...breathAt(seconds));
      spent.value = spentAt(seconds);
      const age = seconds - ctx.events.exhale;
      packetMix.value = smooth((age + 0.62) / 0.94) * (1 - smooth((age - 4.7) / 2.35));
      VENT_PACKETS.forEach(([x, z, birth, life, speed, gain], i) => {
        const run = Math.max(0, age - birth);
        const strength = gain * smooth(run / 0.72) * (1 - smooth((run - life + 1.35) / 1.35));
        const across = -WIND[1] * x + WIND[0] * z;
        const along = WIND[0] * x + WIND[1] * z + speed * run;
        packets[i]?.set(along, across, strength, 1 / (1 + 0.28 * smooth(run / 4)));
      });
      // The breath is the marched vapour's own dome now (volume.ts): no separate bodies are laid for it.
      breathing = [];
    },
    beforeSample: (_renderer, camera) => {
      // The bodies are read every sample, since a folder may push its own sources, and laid nearest first.
      order.length = 0;
      bodies.forEach((body, index) => order.push({ body, index, far: Math.hypot(body.at[0] - camera.position.x, body.at[1] - camera.position.y, body.at[2] - camera.position.z) }));
      frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      // During the breath the small shadowed fold is taken up into the main wake. It returns as the pool settles.
      const calm = (1 - smooth(breath.y / 0.15)) * (1 - smooth(spent.value / 0.20));
      for (const { body, index, bounds } of bounded) {
        if ((!body.cavity || calm > 1e-4) && frustum.intersectsBox(bounds)) {
          order.push({ body, index, far: Math.hypot(body.at[0] - camera.position.x, body.at[1] - camera.position.y, body.at[2] - camera.position.z) });
        }
      }
      breathing.forEach((body, i) => order.push({ body, index: 40 + i, far: Math.hypot(body.at[0] - camera.position.x, body.at[1] - camera.position.y, body.at[2] - camera.position.z) }));
      ctx.sources.steam.forEach((s, i) => {
        if (s.strength <= 0 || s.rise <= 0) return;
        const heavy = s.kind === 'heavy';
        const radius = Math.max(0.05, s.radius);
        const lean = s.lean ?? [0, 0];
        const half = s.rise * 0.5;
        const body: Body = {
          part: 'vapour',
          at: [s.at[0] + lean[0] * half, s.at[1] + half * (heavy ? 0.4 : 1), s.at[2] + lean[1] * half],
          size: [radius * (heavy ? 2.2 : 1.3), half * 1.1, radius * (heavy ? 2.2 : 1.3)],
          lean,
          dense: (s.strength * 1.3) / radius,
          repeat: Math.max(2.2, radius * (heavy ? 3 : 5)),
          open: heavy ? 0.3 : 0.45,
          climb: heavy ? 0.2 : Math.min(3, 1.2 + s.rise * 0.16),
          sun: 1,
        };
        order.push({ body, index: 60 + i, far: Math.hypot(body.at[0] - camera.position.x, body.at[1] - camera.position.y, body.at[2] - camera.position.z) });
      });
      order.sort((a, b) => a.far - b.far || a.index - b.index);
      order.length = Math.min(MAX_BODIES, order.length);
      order.forEach(({ body: b, index }, i) => {
        (bodyA[i] as THREE.Vector4).set(b.at[0], b.at[1], b.at[2], b.turn ?? 0);
        (bodyB[i] as THREE.Vector4).set(b.size[0], b.size[1], b.size[2], b.dense * (b.cavity ? calm : 1));
        (bodyC[i] as THREE.Vector4).set(b.lean?.[0] ?? 0, b.lean?.[1] ?? 0, b.repeat, b.open ?? 0.35);
        (bodyD[i] as THREE.Vector4).set(b.cavity ? 0.25 : b.wake ? 1.375 : b.shelf ? 1.25 : b.part === 'fog' ? 1 : b.part === 'exhale' ? 2 : 0, bodySeed[index % MAX_BODIES] as number, b.sun ?? 1, b.climb ?? 0);
      });
      count.value = order.length;
    },
    solo: (part) => {
      const only = (name: string): number => (part === null || part === `breath/${name}` || !PARTS.some((p) => part === `breath/${p}`) ? 1 : 0);
      show.set(only('air'), only('fog'), only('vapour'), only('exhale'));
    },
    dispose: () => {
      sky.dispose();
      volume.dispose();
      noise.dispose();
    },
  };
}
