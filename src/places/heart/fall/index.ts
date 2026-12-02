// The vessel mouth in the wall, the fall that pours from it to the lake, and the surge.
// path.ts is the course of the river, shape.ts the rock and the bed, look.ts the shaders.
import * as THREE from 'three';
import { MOUTH, smooth } from '../layout';
import type { HeartContext, HeartPiece } from '../shared/context';
import { keyPart, secondsInPlace, shotById, shotLength } from '../../../film/cut';
import { UNIT } from '../shared/anchors';
import { blackbody } from '../shared/rig';
import { stagedSeconds } from '../shared/stage';
import { BED_DEPTH, BED_FRAGMENT, BED_VERTEX, FUME_FRAGMENT, FUME_VERTEX, GLOW_FRAGMENT, GLOW_VERTEX, GOB_FRAGMENT, GOB_VERTEX, ROCK_DEPTH, ROCK_FRAGMENT, ROCK_VERTEX, VESSEL_ROCK_FRAGMENT } from './look';
import { FAN_FROM, TUBE, WINDOW, createCourse } from './path';
import { apronSlope, bed, shell } from './shape';

export const PARTS: readonly string[] = ['vessel-mouth', 'lava-fall', 'surge'];

/** Seconds before the surge breaks over the lip in which the glow in the tube and the head at the lip come up. */
const LEAD = 0.24;
/** Metres from the lip of the front of the surge, `since` seconds after it breaks over the lip. It is lava, not water: a thick front that leaves at 6.5 m/s and gathers speed slowly down the slope. */
const surgeFront = (since: number): number => (since < 0 ? 0 : 6.5 * since + 1.4 * since * since);
/** The second after its start at which the front is `len` metres down the course. */
const surgeReaches = (len: number): number => (len <= 0 ? 0 : (-6.5 + Math.sqrt(42.25 + 5.6 * len)) / 2.8);
/** How much of the stream is under a pack of crust, 0 to 1, where the lava that left the lip `ride` seconds ago is. The same wave as packWave of look.ts, which gathers the packs it draws. */
const packWave = (ride: number): number => 0.5 + 0.5 * Math.sin(ride * 0.62 + 1.4 * Math.sin(ride * 0.21 + 0.7));

// Launch strength for standing spatter, using the head of currentPulse in look.ts at the instant of ejection.
const currentHead = (released: number): number => {
  const fract = (v: number): number => v - Math.floor(v);
  const clock = released + 1.35;
  const band = Math.floor(clock / 5.4);
  const local = clock - 5.4 * band - 2.35 - 0.85 * fract(band * 0.381966 + 0.113);
  const rise = 0.78 + 0.38 * fract(band * 0.732051 + 0.357);
  const fall = 1.38 + 0.34 * fract(band * 0.236068 + 0.227);
  return smooth(-rise, 0, local) * (1 - smooth(0, fall, local)) * (0.63 + 0.37 * fract(band * 0.754878 + 0.563));
};

export function create(ctx: HeartContext): HeartPiece {
  const land = (x: number, z: number): number => ctx.rig.land.height(x, z);
  // The stream runs on the apron and nowhere under the land's own ground: where a bench of the land stands higher, the stream is on it.
  const course = createCourse(
    (x, z) => (z > TUBE.lipZ + 8 ? Math.max(apronSlope(x, z), land(x, z) + 0.8) : apronSlope(x, z)),
    // The stream may cut into the apron, never into the land under it.
    (x, z) => (z > TUBE.lipZ + 8 ? land(x, z) + 0.7 : -1e3),
  );
  const river = bed(course, land);
  const surgeAt = ctx.events.surge;

  const shared = {
    ...ctx.rig.uniforms,
    uWindow: { value: new THREE.Vector4(WINDOW.normal[0], WINDOW.normal[1], WINDOW.normal[2], WINDOW.offset) },
    uArch: { value: new THREE.Vector4(MOUTH.x, TUBE.floor, TUBE.half(0), TUBE.crown(0)) },
    uFlare: { value: 1 },
    uSurge: { value: new THREE.Vector4(-1000, 0, 0, 0) },
    uCurrent: { value: new THREE.Vector2(0, course.at(FAN_FROM + 9).tau) },
    // x: 1 in the shot of the feeding group, where the stream is seen small behind the walkers. y: how much of the light of the
    // fall's body its fume has, less while a pack of crust passes under it.
    uPass: { value: new THREE.Vector4(0, 1, 0, 0) },
    // Contrast, heat bias and phase reference. The sheet matches V1's phase at the feeding key.
    uSheetMotion: { value: new THREE.Vector3() },
    uFalls: { value: Array.from({ length: 12 }, (_, i) => course.falls[i] ?? 1e4) },
    tCliff: { value: ctx.assets.texture('mat/cliff.jpg') },
    tCliffNh: { value: ctx.assets.texture('mat/cliff-nh.png', { kind: 'data' }) },
    tTalus: { value: ctx.assets.texture('mat/talus.jpg') },
    tCrust: { value: ctx.assets.texture('mat/crust-skin.jpg') },
    tCrustNh: { value: ctx.assets.texture('mat/crust-skin-nh.png', { kind: 'data' }) },
    tBoulderNh: { value: ctx.assets.texture('mat/boulder-nh.png', { kind: 'data' }) },
    tMeltNh: { value: ctx.assets.texture('mat/melt-nh.jpg', { kind: 'data', anisotropy: 2 }) },
  };

  const rockMaterial = new THREE.ShaderMaterial({ vertexShader: ROCK_VERTEX, fragmentShader: ROCK_FRAGMENT, uniforms: shared });
  rockMaterial.userData.depthFragment = ROCK_DEPTH;
  // The inside is close enough for the river to pick out the ribs only in the mouth shot.
  const vesselRock = new THREE.ShaderMaterial({ vertexShader: ROCK_VERTEX, fragmentShader: VESSEL_ROCK_FRAGMENT, uniforms: shared });
  vesselRock.userData.depthFragment = ROCK_DEPTH;
  const tubeShell = shell();
  const vesselShell = shell(true);
  const tube = new THREE.Mesh(tubeShell, rockMaterial);
  ctx.scene.add(ctx.parts.built('vessel-mouth', tube));

  const bedMaterial = new THREE.ShaderMaterial({ vertexShader: BED_VERTEX, fragmentShader: BED_FRAGMENT, uniforms: shared });
  bedMaterial.userData.depthFragment = BED_DEPTH;
  const stream = new THREE.Mesh(river.geometry, bedMaterial);
  ctx.scene.add(ctx.parts.built('lava-fall', stream));

  const glowMaterial = new THREE.ShaderMaterial({ vertexShader: GLOW_VERTEX, fragmentShader: GLOW_FRAGMENT, uniforms: shared, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending });
  const glow = new THREE.Mesh(river.geometry, glowMaterial);
  glow.frustumCulled = false;
  ctx.rig.glowScene.add(glow);

  // The round lights: the mouth, the body of the fall, its foot, and the surge.
  const spot = (len: number, lift: number): THREE.Vector3 => {
    const p = course.at(len);
    return new THREE.Vector3(p.x, river.height(p.x, p.z) + lift, p.z);
  };
  const hot = (kelvin: number, share: number): THREE.Vector3 => new THREE.Vector3(...blackbody(kelvin)).multiplyScalar(share);
  const mouthLight = { position: new THREE.Vector3(MOUTH.x - 30, TUBE.floor + 4, TUBE.lipZ - 8), radius: 15, radiance: hot(1400, 0.1) };
  const bodyLight = { position: spot(52, 6), radius: 18, radiance: hot(1400, 0.1) };
  const footLight = { position: spot(course.length - 30, 5), radius: 22, radiance: hot(1380, 0.08) };
  const surgeLight = { position: spot(0, 4), radius: 9, radiance: new THREE.Vector3() };
  ctx.rig.emitters.push(mouthLight, bodyLight, footLight, surgeLight);
  const base = [mouthLight, bodyLight, footLight].map((l) => l.radiance.clone());
  const bodyAt = surgeReaches(45);
  const footLightAt = surgeReaches(FAN_FROM + 24);

  // The air over the fall: heat along it and at the mouth, fume where it meets the lake and from the mouth.
  const HEAT_AT = [8, 40, 72, 104, 138];
  const heats = HEAT_AT.map((len) => {
    const p = spot(len, 0);
    return { at: [p.x, p.y, p.z] as [number, number, number], radius: 14, height: 40, strength: 0.8 };
  });
  ctx.sources.heat.push(...heats);
  ctx.sources.heat.push({ at: [MOUTH.x - 10, TUBE.floor, TUBE.lipZ - 6], radius: 40, height: 50, strength: 1 });
  // The fume leaves the east end of the fan, where its arm meets the lake, and leans east: it stands behind the two walkers and not
  // before the face of the fan.
  const footAt = spot(course.length - 8, 0);
  // All of it is smoke, low and lit from below by the melt under it. Three stand in a row down the wind along the fan's east arm
  // and make one low bank that leans east.
  const lean: [number, number] = [0.65, 0.12];
  const footFume = { at: [footAt.x + 40, 2, footAt.z - 26] as [number, number, number], radius: 12, strength: 0.16, rise: 26, kind: 'smoke' as const, lean };
  const fanSmoke = { at: [footAt.x + 62, 2, footAt.z - 27] as [number, number, number], radius: 10, strength: 0.14, rise: 22, kind: 'smoke' as const, lean };
  const toeSteam = { at: [footAt.x + 84, 1.5, footAt.z - 27] as [number, number, number], radius: 9, strength: 0.11, rise: 18, kind: 'smoke' as const, lean };
  // No smoke source stands in the opening: lit by the surge it drew as a pale round blob in the dark.
  // The fall is seen through its own fume: three more stand west of the stream, up the wind of it, and what they give leans
  // east across its face.
  const westFume = [30, 70, 110].map((len, i) => {
    const p = spot(len, 2);
    return { at: [p.x - 12, p.y, p.z] as [number, number, number], radius: 8, strength: 0.1 + 0.015 * i, rise: 34, kind: 'smoke' as const, lean };
  });
  ctx.sources.steam.push(footFume, fanSmoke, toeSteam, ...westFume);
  // None of them gives evenly: each swells and thins by a quarter on a beat of its own, 7 to 13 seconds long.
  const fumes = [footFume, fanSmoke, toeSteam, ...westFume].map((source, i) => ({ source, strength: source.strength, beat: [7, 11, 13, 9, 12, 8][i] as number, phase: 1.7 * i }));
  const tauAt = (len: number): number => course.at(len).tau;
  const heatTau = HEAT_AT.map(tauAt);
  const mouthTau = tauAt(2);
  const bodyTau = tauAt(52);
  const footTau = tauAt(course.length - 30);
  const feedShot = shotById('heart-02');
  const feedFrom = secondsInPlace(UNIT, feedShot.first) - 0.3 / 60;
  const feedTo = secondsInPlace(UNIT, feedShot.last) + 0.7 / 60;
  const wideShot = shotById('heart-01');
  const wideFrom = secondsInPlace(UNIT, wideShot.first) - 0.3 / 60;
  const wideTo = secondsInPlace(UNIT, wideShot.last) + 0.7 / 60;
  const fourthShot = shotById('heart-04');
  const fourthFrom = secondsInPlace(UNIT, fourthShot.first) - 0.3 / 60;
  const fourthTo = secondsInPlace(UNIT, fourthShot.last) + 0.7 / 60;
  const feedKey = secondsInPlace(UNIT, feedShot.first + keyPart(feedShot) * shotLength(feedShot));
  const fallShot = shotById('heart-05');
  const fallFrom = secondsInPlace(UNIT, fallShot.first) - 0.3 / 60;
  const fallTo = secondsInPlace(UNIT, fallShot.last) + 0.7 / 60;

  // The surge's gobs: thrown from the lip when it starts and from each cascade as the front passes.
  const GOBS = 300;
  // Besides the surge's, a few gobs are always in the air at the foot of each cascade. Their cycle is a quarter of the eight second loop.
  // From the lake a clot is seen only if it clears the stream and is a pace across: they are thrown a man's height and more.
  const SPATTER = 150;
  const CYCLE = 2;
  const rng = ctx.rng('fall/surge');
  // The surge's gobs keep the numbers they were drawn with: the standing spatter draws its own.
  const own = ctx.rng('fall/spatter');
  const gobGeometry = new THREE.IcosahedronGeometry(1, 1);
  const seed = new THREE.InstancedBufferAttribute(new Float32Array((GOBS + SPATTER) * 4), 4);
  for (let i = 0; i < GOBS + SPATTER; i++) seed.setY(i, i < GOBS + 60 ? rng.next() : own.next());
  gobGeometry.setAttribute('aSeed', seed);
  const gobMaterial = new THREE.ShaderMaterial({ vertexShader: GOB_VERTEX, fragmentShader: GOB_FRAGMENT, uniforms: shared });
  const gobs = new THREE.InstancedMesh(gobGeometry, gobMaterial, GOBS + SPATTER);
  gobs.frustumCulled = false;
  ctx.scene.add(ctx.parts.built('surge', gobs));
  const CASCADES = [0, ...course.falls];
  const throws = Array.from({ length: GOBS }, (_, i) => {
    // The first 90 leave the lip, the last 60 the foot where the swollen fan meets the lake, the rest the drops.
    const foot = i >= GOBS - 60;
    const from = i < 90 ? 0 : foot ? course.length - rng.range(2, 22) : (CASCADES[1 + (i % (CASCADES.length - 1))] as number);
    const p = course.at(from + rng.range(-3, 3));
    const side = rng.range(-1, 1) * (foot ? 0.8 : 1);
    const out = rng.range(4, 13);
    return {
      from,
      foot,
      // They leave in fits: most with the front, some in a later clutch.
      delay: 0.02 + 1.6 * Math.pow(rng.next(), 2.5) + (rng.next() < 0.3 ? rng.range(0.4, 1.5) : 0),
      at: new THREE.Vector3(p.x - p.dz * side * p.half, river.height(p.x, p.z) + 1, p.z + p.dx * side * p.half),
      velocity: new THREE.Vector3(p.dx * out + rng.range(-3, 3), rng.range(1, 5) + 6 * Math.pow(rng.next(), 2), p.dz * out + rng.range(-3, 3)),
      size: 0.2 + 0.4 * Math.pow(rng.next(), 2.5),
    };
  });
  const spatter = Array.from({ length: SPATTER }, (_, i) => {
    const from = (course.falls[i % course.falls.length] as number) + own.range(1, 4.5);
    const p = course.at(from);
    const side = own.range(-0.6, 0.6);
    const out = own.range(0.5, 3.5);
    return {
      phase: own.range(0, CYCLE),
      transit: p.tau + 0.62 * side * side - 0.19 * side + 0.08,
      response: smooth(9, 18, from),
      at: new THREE.Vector3(p.x - p.dz * side * p.half, river.height(p.x, p.z) + 0.3, p.z + p.dx * side * p.half),
      // Most rise a metre, one in a few three.
      velocity: new THREE.Vector3(p.dx * out + own.range(-3.2, 3.2), own.range(2.5, 6) + 3 * Math.pow(own.next(), 3), p.dz * out + own.range(-3.2, 3.2)),
      size: 0.3 + 0.34 * Math.pow(own.next(), 2.5),
    };
  });
  // The fume of the fall itself: puffs from the foot of every drop and from the head of the fan. The air's smoke sources stand only at
  // the fan (one in the opening drew as a pale blob), so what rises along the cascade is drawn here.
  const PUFFS_A_DROP = 18;
  const leaves = [...course.falls.map((at) => at + 3), FAN_FROM + 6];
  // Besides them, veils: broad thin sheets of fume that leave the ground west of the stream and are carried east across the
  // face of the fall, so that the fall is seen through them.
  const VEILS = 44;
  const DROPS = leaves.length * PUFFS_A_DROP;
  const PUFFS = DROPS + VEILS;
  const fumeGeometry = new THREE.InstancedBufferGeometry();
  fumeGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
  fumeGeometry.setIndex([0, 1, 2, 0, 2, 3]);
  const puffFrom = new Float32Array(PUFFS * 4);
  const puffLife = new Float32Array(PUFFS * 4);
  const puffSeed = new Float32Array(PUFFS * 4);
  // x: metres a second the wind carries it east besides what its rise gives it. y: how many times the size of a puff.
  const puffWind = new Float32Array(PUFFS * 2);
  for (let i = 0; i < DROPS; i++) {
    const from = (leaves[Math.floor(i / PUFFS_A_DROP)] as number) + own.range(-2, 3);
    const p = course.at(from);
    const side = own.range(-0.7, 0.7);
    const x = p.x - p.dz * side * p.half;
    const z = p.z + p.dx * side * p.half;
    puffFrom.set([x, river.height(x, z) + 0.5, z, from], i * 4);
    // Evenly through the cycle, so a drop is never without fume and never gives it off in a burst.
    const life = own.range(5, 8.5);
    puffLife.set([(((i % PUFFS_A_DROP) + own.next()) / PUFFS_A_DROP) * life, life, own.range(1.6, 3.2), own.next()], i * 4);
    puffSeed.set([own.next(), own.next(), own.next(), own.range(0.12, 0.26)], i * 4);
    puffWind.set([0.5, 1.25], i * 2);
  }
  const veilRng = ctx.rng('fall/veils');
  for (let k = 0; k < VEILS; k++) {
    const i = DROPS + k;
    const from = veilRng.range(34, FAN_FROM + 10);
    const p = course.at(from);
    const x = p.x - veilRng.range(16, 44);
    const z = p.z + veilRng.range(-6, 6);
    puffFrom.set([x, river.height(p.x, p.z) + veilRng.range(1, 9), z, from], i * 4);
    const life = veilRng.range(9, 14);
    puffLife.set([((k + veilRng.next()) / VEILS) * life * 3.7, life, veilRng.range(0.5, 1.2), veilRng.next()], i * 4);
    puffSeed.set([veilRng.next(), veilRng.next(), veilRng.next(), veilRng.range(0.1, 0.17)], i * 4);
    puffWind.set([veilRng.range(2.6, 4.2), veilRng.range(2.0, 3.0)], i * 2);
  }
  fumeGeometry.setAttribute('aFrom', new THREE.InstancedBufferAttribute(puffFrom, 4));
  fumeGeometry.setAttribute('aLife', new THREE.InstancedBufferAttribute(puffLife, 4));
  fumeGeometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(puffSeed, 4));
  fumeGeometry.setAttribute('aWind', new THREE.InstancedBufferAttribute(puffWind, 2));
  fumeGeometry.instanceCount = PUFFS;
  const fumeMaterial = new THREE.ShaderMaterial({ vertexShader: FUME_VERTEX, fragmentShader: FUME_FRAGMENT, uniforms: shared, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  const fume = new THREE.Mesh(fumeGeometry, fumeMaterial);
  fume.frustumCulled = false;
  ctx.scene.add(fume);

  const dummy = new THREE.Object3D();
  const way = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);

  return {
    setTime: (seconds) => {
      const since = seconds - surgeAt;
      const front = surgeFront(since);
      const staged = stagedSeconds();
      const current = staged >= fallFrom && staged < fallTo;
      shared.uCurrent.value.x = Number(current);
      tube.material = current ? vesselRock : rockMaterial;
      tube.geometry = current ? vesselShell : tubeShell;
      // Nothing switches. The glow in the tube and the head at the lip come up over the lead, the head tips over the lip at the strike,
      // and from there each light rises as the front reaches what it lights.
      const up = smooth(-LEAD, 0.3, since);
      const after = Math.max(since, 0);
      // The packs of crust that ride down the stream pass under each light in turn: while one passes, the light is less.
      const under = (tau: number): number => smooth(0.4, 0.9, packWave(tau - seconds));
      const mouthUnder = under(mouthTau);
      const bodyUnder = under(bodyTau);
      const footUnder = under(footTau);
      shared.uFlare.value = (1 + up * (0.6 + 1.4 * Math.exp(-after / 0.9))) * (1 - 0.16 * mouthUnder * (1 - up));
      const feeding = seconds >= feedFrom && seconds < feedTo ? 1 : 0;
      shared.uPass.value.set(feeding, 1 - 0.4 * bodyUnder * (1 - up), 0, 0);
      const sheetFeeding = staged >= feedFrom && staged < feedTo;
      const sheetWide = staged >= wideFrom && staged < wideTo;
      const sheetFourth = staged >= fourthFrom && staged < fourthTo;
      const sheetContrast = sheetFeeding ? 0.10 : (sheetWide || sheetFourth) ? 0.16 : 0;
      const sheetBias = sheetFeeding ? -0.15 : sheetFourth ? 0.145 : sheetWide ? -0.035 : 0;
      shared.uSheetMotion.value.set(sheetContrast, sheetBias, feedKey);
      for (let i = 0; i < heats.length; i++) (heats[i] as (typeof heats)[number]).strength = 0.8 * (1.25 - 0.5 * under(heatTau[i] as number));
      for (const f of fumes) f.source.strength = f.strength * (1 + 0.25 * Math.sin((6.2832 * seconds) / f.beat + f.phase));
      shared.uSurge.value.set(front, smooth(-LEAD, 0.1, since), smooth(-LEAD, 0, since) * Math.exp(-after / 0.5), course.length);
      // The round light in the mouth also lights the fume before it, so it rises far less than the river's own light on the rim does.
      mouthLight.radiance.copy(base[0] as THREE.Vector3).multiplyScalar((1 + up * (0.2 + 0.5 * Math.exp(-after / 0.9))) * (1 - 0.15 * mouthUnder));
      bodyLight.radiance.copy(base[1] as THREE.Vector3).multiplyScalar((1 + 0.8 * smooth(bodyAt - 0.3, bodyAt + 0.5, since)) * (1.1 - 0.3 * bodyUnder) * (1 + 0.8 * feeding));
      footLight.radiance.copy(base[2] as THREE.Vector3).multiplyScalar((1 + 0.9 * smooth(footLightAt - 0.3, footLightAt + 0.6, since)) * (1.1 - 0.3 * footUnder) * (1 + 0.8 * feeding));
      const p = course.at(Math.min(course.length - 10, Math.max(0, front + 6)));
      surgeLight.position.set(p.x, river.height(p.x, p.z) + 5, p.z);
      surgeLight.radius = 10 + 3 * Math.exp(-after / 0.8);
      surgeLight.radiance.set(...blackbody(1470)).multiplyScalar(0.8 * smooth(-0.05, 0.4, since) * (0.9 + 0.3 * Math.exp(-after / 0.8)) * smooth(FAN_FROM + 34, FAN_FROM - 12, front));

      for (let i = 0; i < GOBS; i++) {
        const t = throws[i] as (typeof throws)[number];
        // Each gob leaves when the front reaches the place it is thrown from.
        const age = since - surgeReaches(t.from) - t.delay;
        const y = t.at.y + t.velocity.y * age - 4.9 * age * age;
        const x = t.at.x + t.velocity.x * age;
        const z = t.at.z + t.velocity.z * age;
        const live = age > 0 && y > Math.max(0, river.height(x, z)) - 0.5;
        const size = live ? t.size : 0;
        // A gob is drawn out along its flight, the more the faster it goes.
        way.set(t.velocity.x, t.velocity.y - 9.8 * age, t.velocity.z);
        const speed = way.length();
        dummy.position.set(x, live ? y : -500, z);
        dummy.quaternion.setFromUnitVectors(UP, way.divideScalar(Math.max(speed, 0.001)));
        dummy.scale.set(size, size * (1.5 + 0.09 * speed), size);
        dummy.updateMatrix();
        gobs.setMatrixAt(i, dummy.matrix);
        // A clot leaves yellow, reddens and goes black in the air, the small ones first.
        seed.setX(i, Math.max(650, 1500 - (330 + 55 / t.size) * Math.max(0, age)));
      }
      for (let i = 0; i < SPATTER; i++) {
        const t = spatter[i] as (typeof spatter)[number];
        const age = (((seconds + t.phase) % CYCLE) + CYCLE) % CYCLE;
        const y = t.at.y + t.velocity.y * age - 4.9 * age * age;
        const live = y > t.at.y - 2.5;
        way.set(t.velocity.x, t.velocity.y - 9.8 * age, t.velocity.z);
        const speed = way.length();
        dummy.position.set(t.at.x + t.velocity.x * age, live ? y : -500, t.at.z + t.velocity.z * age);
        dummy.quaternion.setFromUnitVectors(UP, way.divideScalar(Math.max(speed, 0.001)));
        // A clot cannot grow in flight as a later head passes the fall it came from.
        const impulse = current && live ? t.response * (0.52 * currentHead(seconds - age - t.transit) - 0.12) : 0;
        const edge = current ? smooth(0, 0.07, age) * (1 - smooth(1.8, CYCLE, age)) : 1;
        const size = live ? t.size * (1 + impulse) * edge : 0;
        dummy.scale.set(size, size * (1.2 + 0.045 * speed), size);
        dummy.updateMatrix();
        gobs.setMatrixAt(GOBS + i, dummy.matrix);
        // It leaves yellow and is dull red when it lands, the small ones first.
        seed.setX(GOBS + i, Math.max(700, 1500 - (130 / Math.pow(t.size, 0.9)) * age));
      }
      gobs.instanceMatrix.needsUpdate = true;
      seed.needsUpdate = true;
    },
    dispose: () => {
      for (const m of [tube, stream]) m.geometry.dispose();
      gobGeometry.dispose();
      fumeGeometry.dispose();
      fumeMaterial.dispose();
      vesselRock.dispose();
      rockMaterial.dispose();
      bedMaterial.dispose();
      glowMaterial.dispose();
      gobMaterial.dispose();
    },
  };
}
