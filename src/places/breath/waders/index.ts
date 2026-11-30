// The waders: the herd in the tide channel, the far flock on the shallows, and the one that stands over the drop at the rim.
// Each animal is a skin of tubes posed on the processor from the time alone (animal.ts); who each one is and what it does is in herd.ts.
import * as THREE from 'three';
import { NEAR_WADERS, RIM_WADER, SEA_LEVEL, footing, keySeconds, shotSpan } from '../shared/anchors';
import { stagedSeconds } from '../shared/stage';
import type { Context, Piece } from '../shared/context';
import { Wader, raisedTuft, shuffle, type Env } from './animal';
import { makeHerd } from './herd';
import { DEPTH_FRAGMENT, FRAGMENT, VERTEX } from './material';
import { makeDrips } from './drips';
import { isChannelLift, surveyRelease } from './drain';
import { MIRROR } from './mirror';
import { RIPPLES, makeRipples } from './ripples';
import { Skin } from './skin';

export const PARTS: readonly string[] = ['waders'];

/** Discs of contact shade for an animal that stands on rock: four feet. Its long shadow is one more. */
const DISCS = 5;
/** Drops in the air under one lifted tuft, at most. */
const DROPS = 120;
/** Metres of water a wader stands in at most. */
const WADE = 0.14;
const hash = (n: number): number => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};

export function create(ctx: Context): Piece {
  const { rig } = ctx;
  // Staged: where the channel is deep the waders keep to its shallows, so a foot stands a hand under the water and a lifted one comes clear of it.
  const env: Env = { ground: (x, z) => Math.max(footing(x, z), SEA_LEVEL - WADE), sea: SEA_LEVEL };
  const skin = new Skin();
  const members = makeHerd(ctx.rng('waders'));
  const herd = members.map((m, i) => {
    skin.who = i;
    return new Wader(skin, m.build, m.plan, env);
  });
  const geometry = skin.build();

  const pixel = { value: 0.001 };
  // Staged: in the view of the plumes the sun breaks through the vapour on the one far off. Where it stands, and whether.
  const veiled = { value: new THREE.Vector4(0, 0, 0, NEAR_WADERS.length) };
  // Live upper hide in the two close views: channel trio, then the rim animal. The water's mirror keeps its original material response.
  const hideFinish = { value: new THREE.Vector2() };
  const tuftsUp = { value: 0 };
  const pictures = {
    tHide: { value: ctx.assets.texture('waders/hide.jpg') },
    tHideNh: { value: ctx.assets.texture('waders/hide-nh.png', { kind: 'data' }) },
    tWader: { value: ctx.assets.texture('mat/wader.jpg', { repeat: false }) },
    tWaderA: { value: ctx.assets.texture('mat/wader-a.png', { kind: 'data', repeat: false }) },
    tRelief: { value: ctx.assets.texture('waders/relief.jpg', { kind: 'data', repeat: false }) },
  };
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { ...rig.uniforms, ...pictures, uPixel: pixel, uSea: { value: SEA_LEVEL }, uDead: { value: 0 }, uMirror: { value: 0 }, uVeiled: veiled, uHideFinish: hideFinish, uRaisedTuft: tuftsUp },
  });
  material.userData.depthFragment = DEPTH_FRAGMENT;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  const drips = makeDrips(DROPS * 10, { ...rig.uniforms, uPixel: pixel });
  const group = new THREE.Group();
  group.add(mesh, drips.mesh);
  ctx.scene.add(ctx.parts.built('waders', group));

  const ripples = makeRipples(144, SEA_LEVEL, rig.uniforms.uSolo as THREE.IUniform);
  const rings = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  rings.texture.generateMipmaps = false;
  RIPPLES.texture.value = rings.texture;
  const wading = members.map((m, i) => (m.near ? i : -1)).filter((i) => i >= 0);

  // The same herd for the water's mirror: drawn upside down under the water's level into a picture of its own, which the water reads.
  const mirrored = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { ...rig.uniforms, ...pictures, uPixel: pixel, uSea: { value: SEA_LEVEL }, uDead: { value: 0 }, uMirror: { value: 1 }, uVeiled: veiled, uHideFinish: { value: new THREE.Vector2() }, uRaisedTuft: { value: 0 } },
    side: THREE.DoubleSide,
  });
  const image = new THREE.Mesh(geometry, mirrored);
  image.frustumCulled = false;
  const mirrorScene = new THREE.Scene();
  mirrorScene.add(image);
  const target = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
  target.texture.generateMipmaps = false;
  MIRROR.texture.value = target.texture;
  const clear = new THREE.Color();

  // Only those near the cameras shade the ground: the far flock is smaller than a cell of the contact map.
  const shading = members.map((m, i) => (m.build.far ? -1 : i)).filter((i) => i >= 0);
  const discs = rig.contactDiscs(shading.length * DISCS);
  let height = 0;
  const size = new THREE.Vector2();

  // Staged: the one at the rim stands there in the wide view and in the two views of the rim. In the view down the shaft (breath-02), where
  // it would stand large in the lens, it is out on the flats with the others; in the view of the plumes (breath-03) it is the one that
  // stands in the lit mist behind the first of them, neck up.
  const rim = herd[NEAR_WADERS.length] as Wader;
  const AWAY = { x: -58, z: -98 };
  // Staged: in the view of the plumes it stands on the rock behind the weed, where its neck and mop rise clear of the fronds beside the sun.
  // Staged: in the view of the plumes it is a whole animal at mid distance in the glare, large and white, seen in the gap between the fronds,
  // side on with its neck up, as the picture has it: a sixth of the frame high.
  const MIST = { x: -37.7, z: -23.6, heading: 95 };
  // Staged: in the view of the rim it stands clear of the growth, before it, where the picture of the rim has it.
  const RIM_NEAR = { x: -28.0, z: 17.4, heading: 38 };
  const rimUp = rim.plan.up;
  // Staged: in the wide view it comes up to the rim in two strides, a foot at a time, stands at the moment of the picture, and then turns
  // toward the drop on the spot. In the other views it stands.
  const WIDE_KEY = keySeconds('breath-0');
  const rimSteps = [...shuffle(rim.b, WIDE_KEY - 3.56, 0.7 * rim.b.k, 0, 0, 0.42, 0.01), ...shuffle(rim.b, WIDE_KEY - 1.84, 0.7 * rim.b.k, 0, 0, 0.42, 0.01), ...shuffle(rim.b, WIDE_KEY + 0.8, 0.12 * rim.b.k, 0, 0.45, 0.55, 0.1, 1)];
  // Staged: in the view of the rim it comes to its place a foot at a time before the moment of the picture, stands there, and shifts back
  // onto its hind feet before the neck comes up.
  const RIM_KEY = keySeconds('breath-2');
  const rk = rim.b.k;
  const rimNearSteps = [
    { at: RIM_KEY - 1.62, take: 0.56, leg: 0, fore: 0.3 * rk, side: 0.02 * rk },
    { at: RIM_KEY - 0.92, take: 0.5, leg: 3, fore: 0.24 * rk, side: -0.05 * rk },
    { at: RIM_KEY + 0.24, take: 0.5, leg: 2, fore: -0.14 * rk, side: 0.04 * rk },
    { at: RIM_KEY + 0.98, take: 0.46, leg: 1, fore: 0.1 * rk, side: -0.06 * rk },
  ];
  const rimCarry = rim.plan.carry;
  const MIST_UP: [number, number][] = [[-5, 60]];
  const RAD = Math.PI / 180;
  const shaft = shotSpan('breath-02');
  const mist = shotSpan('breath-03');
  const channel = shotSpan('breath-04');
  const rimView = shotSpan('breath-05');
  // Staged: in the wide view only the three in the channel are near. The others of the herd are half as far again out on the flats, small, as the
  // picture has them; in the view in the channel they are where they were.
  const wide = shotSpan('breath-01');
  const WIDE_FROM = { x: -41.5, z: 42.3 };
  const outer = herd.map((animal, i) => (i >= 3 && i !== NEAR_WADERS.length && wading.includes(i) ? { animal, x: animal.plan.x, z: animal.plan.z } : null)).filter((o) => o !== null);

  // Staged: the far herd stands in its row for the wide view and the view down the shaft. The three close views that follow look low across the
  // flats, where the pictures have a few small ones far off and no more: there one in six of the row is where it was and the others are far
  // out on the shallows to the west, out of every lens.
  const row = members.map((m, i) => (m.row && hash(i * 1.7 + 71) > 0.16 ? { animal: herd[i] as Wader, x: m.plan.x } : null)).filter((o) => o !== null);
  const ROW_OUT = 2400;

  // Staged: in the wide view the three in the channel do not stand in a row all one way: two of them have turned and stand apart.
  const TURNED: [number, number, number][] = [[0, 0, 0], [-1.5, -5.5, -80], [3.5, 2, 140]];
  const trio = TURNED.map((_, i) => {
    const animal = herd[i] as Wader;
    return { animal, x: animal.plan.x, z: animal.plan.z, heading: animal.plan.heading };
  });

  return {
    setTime: (seconds) => {
      const at = stagedSeconds();
      const away = at >= shaft[0] && at <= shaft[1];
      const misted = at >= mist[0] && at <= mist[1];
      const inChannel = at >= channel[0] && at <= channel[1];
      const nearRim = at >= rimView[0] && at <= rimView[1];
      rim.plan.x = away ? AWAY.x : misted ? MIST.x : nearRim ? RIM_NEAR.x : RIM_WADER.x;
      rim.plan.z = away ? AWAY.z : misted ? MIST.z : nearRim ? RIM_NEAR.z : RIM_WADER.z;
      rim.plan.heading = (misted ? MIST.heading : nearRim ? RIM_NEAR.heading : RIM_WADER.heading) * RAD;
      rim.plan.up = misted ? MIST_UP : rimUp;
      rim.plan.carry = misted ? 0.55 : nearRim ? 2.3 : rimCarry;
      const inWide = at >= wide[0] && at <= wide[1];
      rim.plan.steps = inWide ? rimSteps : nearRim ? rimNearSteps : [];
      rim.plan.stepsRef = nearRim ? RIM_KEY : WIDE_KEY;
      rim.plan.rimFeedAt = nearRim ? RIM_KEY : undefined;
      veiled.value.set(MIST.x, MIST.z, misted ? 1 : 0, NEAR_WADERS.length);
      hideFinish.value.set(inChannel ? 0.74 : 0, nearRim ? 1 : 0);
      // On the rim the skin at the root of the one hind leg folds over on itself: drawn from both sides there, the fold is skin and not a hole.
      material.side = nearRim ? THREE.DoubleSide : THREE.FrontSide;
      const out = inWide ? 1.5 : 1;
      for (const o of outer) {
        o.animal.plan.x = WIDE_FROM.x + (o.x - WIDE_FROM.x) * out;
        o.animal.plan.z = WIDE_FROM.z + (o.z - WIDE_FROM.z) * out;
      }
      const few = at > shaft[1];
      for (const o of row) o.animal.plan.x = o.x - (few ? ROW_OUT : 0);
      trio.forEach((o, i) => {
        const turn = out > 1 ? (TURNED[i] as [number, number, number]) : [0, 0, 0];
        o.animal.plan.x = o.x + (turn[0] as number);
        o.animal.plan.z = o.z + (turn[1] as number);
        o.animal.plan.heading = o.heading + (turn[2] as number) * RAD;
      });
      ripples.begin();
      drips.begin();
      tuftsUp.value = 0;
      herd.forEach((animal, i) => {
        const stood = animal.pose(seconds, inChannel);
        if (inChannel && animal.plan.feeding === 'survey') tuftsUp.value = raisedTuft(stood.down, stood.tuft.y, SEA_LEVEL, animal.b.k);
        if (wading.includes(i)) {
          const seed = animal.b.seed;
          stood.feet.forEach((foot, j) => {
            if (foot.wet < 0.02) return;
            // A leg that stands sends a faint ring as the animal shifts; one that has just come down or is drawn through the water sends strong ones.
            // Where the shank crosses the water's level the water is told of it: none while the foot is carried clear.
            const inWater = Math.min(1, Math.max(0, (SEA_LEVEL + 0.02 - foot.y) / 0.05));
            ripples.add(foot.x, foot.z, 1.5, 0.3 + 0.5 * foot.carried, foot.since, seed + j * 1.9, 26, 0.36, 0.034 * animal.b.k, inWater);
            // A foot that has just come down throws a crown of drops; each is where the time since it landed puts it.
            if (foot.since < 0.6) {
              for (let d = 0; d < 10; d++) {
                const turn = hash(seed + j * 3.1 + d * 1.7) * Math.PI * 2;
                const outward = 0.1 + 0.4 * hash(seed + j * 5.3 + d * 2.9);
                const upward = 0.5 + 1.0 * hash(seed + j * 7.7 + d * 0.61);
                const y = SEA_LEVEL + upward * foot.since - 4.9 * foot.since * foot.since;
                if (y > SEA_LEVEL) drips.add(foot.x + Math.cos(turn) * (0.03 + outward * foot.since), y, foot.z + Math.sin(turn) * (0.03 + outward * foot.since), 0.0083 * Math.abs(upward - 9.8 * foot.since), 0.0012 + 0.002 * hash(seed + d * 4.9 + j));
              }
            }
            // A foot carried through the air streams what it lifted.
            if (foot.lift > 0.04) {
              for (let d = 0; d < 6; d++) {
                const fall = (((seconds * (1.1 + 0.5 * hash(seed + d * 3.7)) + hash(seed + j * 2.3 + d * 4.1)) % 1) + 1) % 1 * 0.3;
                const y = foot.y - 4.9 * fall * fall;
                if (y > SEA_LEVEL) drips.add(foot.x + 0.03 * (hash(seed + d * 9.1) - 0.5), y, foot.z + 0.03 * (hash(seed + d * 6.7) - 0.5), 9.8 * fall * 0.0083, 0.0012 + 0.0026 * hash(seed + d * 1.9 + j * 0.7) * hash(seed + d * 5.7));
              }
            }
          });
          const sea = SEA_LEVEL;
          if (stood.tuft.y < sea + 0.35 && footing(stood.tuft.x, stood.tuft.z) < sea) {
            // The tuft is worked through the water: the water round it is never still.
            ripples.add(stood.tuft.x, stood.tuft.z, 2.0, 0.75, 0.4, seed * 2.3, 21, 0.42, 0.2 * animal.b.k, Math.min(1, Math.max(0, (sea + 0.35 - stood.tuft.y) / 0.2)));
            // And it throws water: small drops in short arcs, a few at any moment, each where the time since it was thrown puts it.
            for (let d = 0; d < 26; d++) {
              const period = 0.3 + 0.45 * hash(seed + d * 4.7);
              const turn = seconds / period + hash(seed + d * 2.1);
              const n = Math.floor(turn);
              if (hash(seed + d * 1.9 + n * 6.3) > 0.55) continue;
              const since = (turn - n) * period;
              const way = hash(seed + d * 8.3 + n * 3.7) * Math.PI * 2;
              const outward = 0.15 + 0.7 * hash(seed + d * 5.9 + n * 1.3);
              const upward = 0.7 + 1.5 * hash(seed + d * 3.1 + n * 7.9);
              const from = 0.04 + 0.1 * hash(seed + d * 6.1 + n * 2.9);
              const y = sea + upward * since - 4.9 * since * since;
              if (y > sea) drips.add(stood.tuft.x + Math.cos(way) * (from + outward * since), y, stood.tuft.z + Math.sin(way) * (from + outward * since), 0.0083 * Math.abs(upward - 9.8 * since), 0.0012 + 0.0024 * hash(seed + d * 7.3 + n));
            }
          } else if (stood.sinceLift < 9 && footing(stood.tuft.x, stood.tuft.z) < sea) {
            // Lifted: it streams, then drips, for some seconds. Every drop is where the time since the lift puts it.
            const pour = Math.exp(-stood.sinceLift / 3.2);
            const finite = inChannel && animal.plan.feeding === 'survey' && isChannelLift(seconds, stood.sinceLift);
            const tips = stood.tips;
            const count = Math.min(DROPS, tips.length / 3);
            for (let d = 0; d < count; d++) {
              // Ten of the tips run in streams, a bead after a bead down one line; the rest drip singly.
              const stream = d % 10;
              const run = d < 80;
              const tipAt = run ? stream : d;
              const period = run ? 0.5 + 0.16 * hash(seed + stream * 7.7) : 0.22 + 0.26 * hash(seed + d * 7.7);
              const turn = (stood.sinceLift + (run ? (Math.floor(d / 10) / 8 + 0.1 * hash(seed + d * 1.3)) * period : 3 * hash(seed + d * 1.3))) / period;
              const tip = Math.floor(hash(seed + tipAt * 3.3) * (tips.length / 3)) * 3;
              const n = Math.floor(turn);
              if (hash(seed + d * 5.1 + n * 9.7) > 0.25 + 0.75 * pour) continue;
              const fall = (turn - n) * period;
              // No drop falls quite straight: it leaves a strand that swings, and goes a little the way the strand was going. Most are small, a few heavy.
              const fling = 0.3 * (run ? 0.4 : 1);
              const x = (tips[tip] as number) + fling * (hash(seed + d * 2.7 + n * 1.1) - 0.5) * fall;
              const z = (tips[tip + 2] as number) + fling * (hash(seed + d * 6.9 + n * 2.3) - 0.5) * fall;
              const y = (tips[tip + 1] as number) - 4.9 * fall * fall;
              const heavy = hash(seed + d * 9.3 + n * 4.7);
              // What runs off a strand hangs from its tip as a short thread before it breaks into beads.
              if (y > sea) {
                if (!finite || surveyRelease(stood.sinceLift, fall, d, n, seed)) {
                  drips.add(x, y, z, Math.max(9.8 * fall * 0.0083, run ? 0.03 * (1 - fall / 0.14) : 0), 0.0018 + 0.0024 * heavy + 0.0044 * heavy * heavy * heavy * heavy);
                }
              } else if (d % 4 === 0) ripples.add(x, z, 0.55, 0.5 * pour + 0.12, (sea - y) / 3, seed + d, 48, 0.24);
            }
            ripples.add(stood.tuft.x, stood.tuft.z, 0.9, 0.2 + 0.45 * pour, 5, seed, 40, 0.26);
          }
        }
        const slot = shading.indexOf(i);
        if (slot < 0) return;
        const k = animal.b.k;
        stood.feet.forEach((foot, j) => {
          // A foot under water shades the bed very little: the water scatters the light.
          const dry = foot.wet > 0.02 ? 0.25 : 1;
          const off = Math.min(1, foot.lift / (0.5 * k));
          rig.setDisc(discs, slot * DISCS + j, foot.x, foot.z, 0.16 * k * (1 + 1.5 * off), 0.85 * dry * (1 - 0.7 * off));
        });
        const wet = (stood.feet[0]!.wet + stood.feet[2]!.wet) / 2 > 0.02 ? 0.24 : 1;
        rig.setShadow(discs, slot * DISCS + 4, stood.body.x, stood.body.z, 0.55 * k, 2.6 * k, 0.8 * wet);
      });
      skin.touch();
      ripples.end(seconds);
      drips.end();
    },
    beforeSample: (renderer, camera) => {
      renderer.getDrawingBufferSize(size);
      pixel.value = 2 / ((camera.projectionMatrix.elements[5] as number) * (height || size.y || 2160));
      const before = renderer.getRenderTarget();
      renderer.getClearColor(clear);
      const alpha = renderer.getClearAlpha();
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, true, false);
      renderer.render(mirrorScene, camera);
      renderer.setRenderTarget(rings);
      renderer.clear(true, false, false);
      renderer.render(ripples.scene, camera);
      renderer.setClearColor(clear, alpha);
      renderer.setRenderTarget(before);
    },
    resize: (w, h) => {
      height = h;
      target.setSize(Math.max(8, Math.round(w / 2)), Math.max(8, Math.round(h / 2)));
      rings.setSize(Math.max(8, Math.round(w / 2)), Math.max(8, Math.round(h / 2)));
    },
    dispose: () => {
      geometry.dispose();
      material.dispose();
      mirrored.dispose();
      target.dispose();
      rings.dispose();
      ripples.dispose();
      drips.dispose();
    },
  };
}
