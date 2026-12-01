// The ridge-runners: the herd sheltering in the canal, the ones still crossing the saddle, and the one the lightning found.
// An animal is one skin taken from the shape of its pose (skin.ts), a coat of locks in clumps rooted on it, claws, and a beard of tendrils
// where a face would be. Everything it does is worked out from the seconds of the place: the bones on the processor, the coat and the
// tendrils in the vertex shader.
import * as THREE from 'three';
import type { Vec3 } from '../../../core/cameras';
import type { Context, Piece, SteamSource } from '../shared/context';
import { CANAL_KEY, CANAL_KEY_AT, INSIDE_FROM, MOUTH, RAD, WIND, canalFar, carcassAxis, carcassBody, carcassView, step, trail, tube } from '../shared/anchors';
import { stagedSeconds } from '../shared/stage';
import { FLOOR, MOUTH_S, canalL, first, flare, frameAt, locate, world } from '../ridge';
import { floorRise } from '../land/meshes';
import { flashAt } from '../strikes/bolt';
import { BURN_NARROW, CARCASS_STRAND_FRAGMENT, CARCASS_STRAND_VERTEX, STRAND_FRAGMENT, STRAND_VERTEX, MARK_FRAGMENT, MARK_VERTEX, SKIN_FRAGMENT, SKIN_VERTEX, TENDRIL_FRAGMENT, TENDRIL_VERTEX } from './material';
import { PELT_FRAGMENT, PELT_VERTEX, tuftGeometry } from './groom';
import { BONES, carcassJoints, claws, coat, skin, strandGeometry, tendrilGeometry, type Joints, type LegPose, type Pose, type Skin, type V3 } from './skin';

export const PARTS: readonly string[] = ['ridge-runners'];

type Act = 'stand' | 'sit' | 'lie' | 'walk' | 'dead';

interface Role {
  act: Act;
  pose: Pose;
  size: number;
  /** The size of the cells its skin is taken on, metres, and the clumps of its coat. */
  cell: number;
  clumps: number;
  long: number;
  /** Its coat's colour, scene linear. */
  tone: [number, number, number];
  phase: number;
  inside: boolean;
  closePelt?: boolean;
  burn: [number, number, number, number];
  tendrils: number;
}

interface Animal {
  role: Role;
  group: THREE.Group;
  joints: Joints;
  bones: THREE.Matrix4[];
  ground: THREE.Vector4;
  coat: THREE.Vector4;
  writhe: THREE.Vector4;
  pawBlend: { value: number };
  coatDrag: THREE.Vector3;
}

const leg = (u: number, us: number, l: number, ls: number, p: number, ps = 0.05): LegPose => ({ upper: [u, us], lower: [l, ls], paw: [p, ps] });

// Standing square, head hung low out of the wind.
const STAND: Pose = { roll: 0, pitch: 0, slack: 1, curl: 0, neck: [-0.5, 0], head: [-0.55, 0], legs: [leg(-0.12, 0.03, 0.1, 0, 1.35), leg(-0.1, 0.03, 0.12, 0, 1.35), leg(0.32, 0.04, -0.36, 0, 1.35), leg(0.28, 0.04, -0.33, 0, 1.35)] };
// Standing at the mouth, looking out: the head up a little, one forefoot ahead.
const WATCH: Pose = { roll: 0, pitch: 0.03, slack: 1, curl: 0.1, neck: [-0.2, 0.15], head: [-0.75, 0.1], legs: [leg(0.1, 0.03, 0.12, 0, 1.3), leg(-0.2, 0.03, 0.1, 0, 1.35), leg(0.22, 0.04, -0.3, 0, 1.35), leg(0.4, 0.04, -0.4, 0, 1.35)] };
// Sitting up on its haunches against the wall, forelegs straight under the chest, the beard hanging before it.
const SIT: Pose = { roll: 0.06, pitch: 0.62, slack: 1, curl: 0.15, neck: [-0.6, 0.1], head: [-0.75, 0.05], legs: [leg(-0.5, 0.06, -0.62, 0, 0.8), leg(-0.55, 0.06, -0.58, 0, 0.8), leg(0.75, 0.5, -1.9, 0.3, 0.9), leg(0.75, 0.5, -1.9, 0.3, 0.9)] };
// Lying on its chest, curled, legs folded under, forepaws out before it, the head down on them.
const LIE: Pose = { roll: 0.12, pitch: 0, slack: 0.95, curl: 0.7, neck: [-0.35, 0.5], head: [-0.4, 0.4], legs: [leg(1.1, 0.3, 1.45, 0.1, 1.5), leg(1.2, 0.35, 1.5, 0.1, 1.5), leg(1.2, 0.5, -1.3, 0.3, 1.4), leg(1.25, 0.55, -1.2, 0.3, 1.4)] };
// Sitting with the head up and turned to the mouth.
const SITUP: Pose = { roll: 0.06, pitch: 0.62, slack: 1, curl: 0.15, neck: [-0.1, 0.5], head: [-0.3, 0.4], legs: [leg(-0.5, 0.06, -0.62, 0, 0.8), leg(-0.55, 0.06, -0.58, 0, 0.8), leg(0.75, 0.5, -1.9, 0.3, 0.9), leg(0.75, 0.5, -1.9, 0.3, 0.9)] };
// Lying the other way round, the head lifted off the paws.
const LIE2: Pose = { roll: -0.18, pitch: 0.05, slack: 0.95, curl: -0.5, neck: [0.25, -0.5], head: [-0.3, -0.4], legs: [leg(1.2, 0.35, 1.5, 0.1, 1.5), leg(0.9, 0.3, 1.4, 0.1, 1.5), leg(1.25, 0.55, -1.2, 0.3, 1.4), leg(1.2, 0.5, -1.3, 0.3, 1.4)] };
// The dead one: flat on its right side and sunk in, long dead: the trunk fallen, the legs slid out along the ground, fore toward the head and hind
// behind, the upper ones dropped across the under ones, the neck stretched along it and the head turned down into the snow.
const DEAD: Pose = {
  roll: 1.47,
  pitch: 0,
  slack: 0.74,
  curl: -0.16,
  neck: [-0.1, -0.3],
  head: [-0.15, -0.45],
  legs: [leg(0.95, -0.55, 0.85, -0.6, 1.3, -0.3), leg(0.15, 0.02, 0.7, 0, 1.0, 0), leg(-1.05, -0.5, -0.95, -0.55, 0.3, -0.3), leg(-0.25, 0.02, -1.0, 0, 0.4, 0)],
};
/** The way the dead one's head points, degrees: to the left of the key's frame and a little away from the lens, so that the flank
 * crosses the frame and leaves it at the right, nearer the lens there. */
const DEAD_HEADING = carcassView - 76;
/** Its size beside the living: the picture has it fill the right half of the frame. */
const DEAD_SIZE = 1.25;
/** How much narrower the dead one's split is along the body than round it, less one. */
const SPLIT_NARROW = 4;

/** Where the dead one lies: right of the middle of the key's frame and a little back from the lens, its head toward the wet rock. */
const BODY_AT = step(step(carcassBody, carcassAxis, 0.95), carcassView, -0.45);
const m2 = new THREE.Matrix4();
const m3 = new THREE.Matrix4();
const q1 = new THREE.Quaternion();
const e1 = new THREE.Euler();
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const ONE = new THREE.Vector3(1, 1, 1);

/** A turn about a point of the animal, with a shift after it. */
function about(out: THREE.Matrix4, pivot: V3, rx: number, ry: number, rz: number, shift?: V3, scale: THREE.Vector3 = ONE): THREE.Matrix4 {
  q1.setFromEuler(e1.set(rx, ry, rz, 'YXZ'));
  out.compose(v1.set(pivot[0] + (shift ? shift[0] : 0), pivot[1] + (shift ? shift[1] : 0), pivot[2] + (shift ? shift[2] : 0)), q1, scale);
  m2.makeTranslation(-pivot[0], -pivot[1], -pivot[2]);
  return out.multiply(m2);
}

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function create(ctx: Context): Piece {
  const rng = ctx.rng('runners');
  const hairsCarcass = strandGeometry(10, 8, 3, 5);
  const hairsClose = tuftGeometry(3, 8, 4, 5);
  const hairsShelter = tuftGeometry(3, 6, 3, 4);
  const hairsFar = strandGeometry(6, 6);
  const tendril = tendrilGeometry();
  // The dead one's are seen close: round, and bent in many places.
  const tendrilFine = tendrilGeometry(8, 36);
  const shagColour = ctx.assets.texture('mat/shag.jpg', { kind: 'colour', anisotropy: 4 });
  const shagData = ctx.assets.texture('mat/shag-nh.png', { kind: 'data', anisotropy: 4 });
  const burnPicture = ctx.assets.texture('mat/burn.jpg', { kind: 'colour', repeat: false, anisotropy: 4 });
  const door = new THREE.Vector4(canalFar[0], canalFar[1], canalFar[2], 1);
  const open = new THREE.Vector4(0, 0, 0, 0);
  const near = new THREE.Vector3(MOUTH[0], MOUTH[1], MOUTH[2]);
  const part = new THREE.Group();
  const skins = new Map<string, { body: Skin; claws: THREE.BufferGeometry }>();
  const skinOf = (pose: Pose, cell: number): { body: Skin; claws: THREE.BufferGeometry } => {
    const key = `${JSON.stringify(pose)}|${cell}`;
    let s = skins.get(key);
    if (!s) {
      // The dead one is not a pose of the living: its joints are set as it lies in its picture.
      const body = skin(pose, cell, pose === DEAD ? carcassJoints() : undefined);
      s = { body, claws: claws(body.joints) };
      skins.set(key, s);
    }
    return s;
  };

  const make = (role: Role): Animal => {
    const carcass = role.act === 'dead';
    const groom = carcass ? { CARCASS_GROOM: 1 } : undefined;
    const resting = role.inside && (role.act === 'lie' || role.act === 'sit');
    const nearFeet = role.closePelt && role.act === 'lie';
    const pelt = resting ? { CAVE_TUFT_PELT: 1, ...(nearFeet ? { CAVE_NEAR_FEET: 1 } : {}) } : groom;
    const canalWalker = role.inside && role.act === 'stand';
    const bones = Array.from({ length: BONES + (canalWalker ? 4 : 0) }, () => new THREE.Matrix4());
    const ground = new THREE.Vector4(0, 0, 0, 0);
    const coatSet = new THREE.Vector4(1, 0.1, 0.0, 0);
    const writhe = new THREE.Vector4(1, 0, 0, 0);
    const pawBlend = { value: 0 };
    const coatDrag = new THREE.Vector3();
    const { body, claws: horn } = skinOf(role.pose, role.cell);
    const j = body.joints;
    // The way across the burn. On the dead one the split leans: its top toward the head, its foot toward the tail.
    const lean = role.act === 'dead' ? 0.6 : 0;
    const acrossRaw = [0, 1, 2].map((i) => (j.fwd[i] as number) - lean * (j.up[i] as number));
    const acrossLen = Math.hypot(acrossRaw[0] as number, acrossRaw[1] as number, acrossRaw[2] as number);
    const across: [number, number, number] = [(acrossRaw[0] as number) / acrossLen, (acrossRaw[1] as number) / acrossLen, (acrossRaw[2] as number) / acrossLen];
    const shared = {
      ...ctx.rig.uniforms,
      uBones: { value: bones },
      uAnkles: { value: j.ankles.map((p) => new THREE.Vector3(...p)) },
      uPawBlend: pawBlend,
      uCoatDrag: { value: coatDrag },
      uBurn: { value: new THREE.Vector4(...role.burn) },
      uGround: { value: ground },
      uDoor: { value: role.inside ? door : open },
      uDoorArea: { value: 420 },
      uDoorGain: { value: 20 },
      uDoorNear: { value: near },
      uCoat: { value: coatSet },
      tShag: { value: shagColour },
      tShagData: { value: shagData },
      uLockKind: { value: role.inside ? 1 : 0 },
      uWhole: { value: role.act === 'dead' ? 1 : 0 },
      tBurn: { value: burnPicture },
      // The dead one's burn is a long split: far narrower along the body than a singe is. (The shader squares this length.)
      uBurnU: { value: new THREE.Vector3(across[0], across[1], across[2]).multiplyScalar(role.act === 'dead' ? Math.sqrt(SPLIT_NARROW / BURN_NARROW) : 1) },
      // The dead one's wound is laid on the flank the lens looks at, from above it and from the lens's side.
      uBurnV: { value: role.act === 'dead' ? new THREE.Vector3(0, 0.8, 0.6) : new THREE.Vector3(j.up[0], j.up[1], j.up[2]) },
      uTone: { value: new THREE.Vector4(role.tone[0], role.tone[1], role.tone[2], rng.next()) },
      uFace: { value: new THREE.Vector4(j.face[0], j.face[1], j.face[2], 0) },
      uLead: { value: new THREE.Vector4(j.lead[0], j.lead[1], j.lead[2], 0) },
      uWrithe: { value: writhe },
      uGustAt: { value: new THREE.Vector3(...BODY_AT) },
      uStrand: { value: role.act === 'dead' ? new THREE.Vector4(0.1, 1.0, 0.16, 0.4) : new THREE.Vector4(resting ? 0.121 : 0.14, 1.15, 0.3, 0.35) },
      uHair: { value: role.act === 'dead' ? new THREE.Vector4(0.72, 3.0, 1, 0) : new THREE.Vector4(1, 1.2, 0.5, 0) },
    };
    const group = new THREE.Group();
    const walkerDefines = canalWalker ? { CANAL_WALKER: 1 } : undefined;
    const hide = new THREE.ShaderMaterial({ vertexShader: SKIN_VERTEX, fragmentShader: SKIN_FRAGMENT, uniforms: shared, defines: walkerDefines ?? pelt });
    const skinMesh = new THREE.Mesh(body.geometry, hide);
    // The coat is drawn first: it hides nearly all of the skin, which then costs nothing.
    skinMesh.renderOrder = 2;
    group.add(skinMesh);
    const hornMesh = new THREE.Mesh(horn, hide);
    hornMesh.renderOrder = 2;
    group.add(hornMesh);

    // The wind in the animal's own frame is set when it is placed; the coat is combed back along the body and a little down the gale.
    // The dead one lies on its right side: the coat of that side is under it, in the snow, and is not grown, nor is the coat low on its
    // back, which is turned from the lens for as long as it is in the frame.
    const under = role.act === 'dead' ? (_p: [number, number, number], n: [number, number, number]): boolean => n[0] * (j.right[0] as number) + n[1] * (j.right[1] as number) + n[2] * (j.right[2] as number) > 0.45 || (n[2] > 0.5 && n[1] < 0.45) : undefined;
    const c = coat(body, rng, { clumps: role.clumps, locks: carcass ? 6 : 4, broad: carcass ? 0.55 : role.inside ? 0.62 : 1, long: role.long, lengths: carcass ? [0.21, 0.19, 0.08, 0.15, 0.115, 0.085, 0, 0.035] : undefined, burn: role.burn, hang: role.inside ? (role.act === 'stand' ? 0.55 : 0.65) : 0, droop: role.inside ? (role.act === 'stand' ? 0.55 : 1) : 0, wind: carcass ? [-0.25, 0, 0.3] : [-0.35, 0, 0], skip: under, burnAxis: across, burnNarrow: carcass ? SPLIT_NARROW : BURN_NARROW, lips: carcass, surfaceFrame: carcass || resting });
    const locks = new THREE.InstancedBufferGeometry();
    const lockShape = carcass ? hairsCarcass : role.closePelt ? hairsClose : resting ? hairsShelter : hairsFar;
    locks.index = lockShape.index;
    locks.setAttribute('position', lockShape.getAttribute('position'));
    // Every coat is hair: the dead one's seen from three metres, the herd's from as near as the lens passes it.
    locks.setAttribute('aStrand', lockShape.getAttribute('aStrand'));
    locks.setAttribute('aRoot', new THREE.InstancedBufferAttribute(c.root, 3));
    locks.setAttribute('aCtrl', new THREE.InstancedBufferAttribute(c.ctrl, 3));
    locks.setAttribute('aTip', new THREE.InstancedBufferAttribute(c.tip, 3));
    locks.setAttribute('aCard', new THREE.InstancedBufferAttribute(c.card, 4));
    locks.setAttribute('aLockBones', new THREE.InstancedBufferAttribute(c.bones, 4));
    if (c.frame) locks.setAttribute('aFiberFrame', new THREE.InstancedBufferAttribute(c.frame, 4));
    locks.instanceCount = c.count;
    locks.boundingSphere = body.geometry.boundingSphere;
    const lockDefines = nearFeet ? { CAVE_NEAR_FEET: 1 } : walkerDefines;
    const lockMesh = new THREE.Mesh(locks, new THREE.ShaderMaterial({ vertexShader: carcass ? CARCASS_STRAND_VERTEX : resting ? PELT_VERTEX : STRAND_VERTEX, fragmentShader: carcass ? CARCASS_STRAND_FRAGMENT : resting ? PELT_FRAGMENT : STRAND_FRAGMENT, uniforms: shared, ...(lockDefines ? { defines: lockDefines } : {}), side: resting ? THREE.FrontSide : THREE.DoubleSide, transparent: true, depthWrite: true }));
    // Laid over the hide and the ground behind it, so that its edges can be soft; before the air's veils, which lie over it.
    lockMesh.renderOrder = -1;
    group.add(lockMesh);

    const count = role.tendrils;
    const thin = role.act === 'dead' ? 0.8 : 1;
    const hang = new Float32Array(count * 4);
    const limb = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const a = rng.range(0, Math.PI * 2);
      const r = 0.07 * Math.sqrt(rng.next());
      hang.set([r * Math.cos(a), r * Math.sin(a), Math.sin(a) * rng.range(0.3, 0.9), rng.range(-1, 1)], i * 4);
      // A few long thick ones, many thin ones.
      const big = rng.next() < 0.3;
      limb.set([(role.inside ? 0.45 : 1) * (big ? rng.range(0.5, 0.72) : rng.range(0.26, 0.5)), thin * (big ? rng.range(0.022, 0.03) : rng.range(0.011, 0.019)), rng.range(0.2, 1), rng.next()], i * 4);
    }
    const beard = new THREE.InstancedBufferGeometry();
    const limbShape = role.act === 'dead' ? tendrilFine : tendril;
    beard.index = limbShape.index;
    beard.setAttribute('position', limbShape.getAttribute('position'));
    beard.setAttribute('aHang', new THREE.InstancedBufferAttribute(hang, 4));
    beard.setAttribute('aLimb', new THREE.InstancedBufferAttribute(limb, 4));
    beard.instanceCount = count;
    beard.boundingSphere = body.geometry.boundingSphere;
    group.add(new THREE.Mesh(beard, new THREE.ShaderMaterial({ vertexShader: TENDRIL_VERTEX, fragmentShader: TENDRIL_FRAGMENT, uniforms: shared, side: THREE.DoubleSide, defines: groom })));
    part.add(group);
    return { role, group, joints: j, bones, ground, coat: coatSet, writhe, pawBlend, coatDrag };
  };

  const NONE: [number, number, number, number] = [0, 0, 0, 0];
  const cream = (): [number, number, number] => {
    const k = rng.range(0.85, 1.1);
    const warm = rng.range(0, 1);
    return [0.86 * k, (0.8 - 0.02 * warm) * k, (0.7 - 0.05 * warm) * k];
  };

  // In the canal the coats are the colour of the wall they lie against: dimmer, a little warmer.
  const dim = (c: [number, number, number], k: number, warm = 0): [number, number, number] => [c[0] * (0.72 + 0.09 * warm) * k, c[1] * 0.75 * k, c[2] * (0.82 - 0.09 * warm) * k];
  // The herd in the canal, along its left wall, out of the wind: where, which way it faces, and what it does.
  const along = Math.atan2(-frameAt(MOUTH_S + CANAL_KEY).tz, frameAt(MOUTH_S + CANAL_KEY).tx);
  const HUDDLE: { d: number; l: number; yaw: number; act: Act; pose: Pose; size: number }[] = [
    // The standing one, against the far mouth; then the huddle along the wall, the nearest at the lens's left hand.
    { d: CANAL_KEY + 4.3, l: -0.85, yaw: along - 1.1, act: 'stand', pose: WATCH, size: 1.45 },
    { d: CANAL_KEY + 1.7, l: -1.6, yaw: along + 2.4, act: 'lie', pose: LIE, size: 1.25 },
    { d: CANAL_KEY + 2.6, l: -2.7, yaw: along + 1.9, act: 'sit', pose: SITUP, size: 1.3 },
    { d: CANAL_KEY + 3.3, l: -1.9, yaw: along + 2.8, act: 'lie', pose: LIE2, size: 1.2 },
    { d: CANAL_KEY + 4.0, l: -2.9, yaw: along + 1.6, act: 'sit', pose: SIT, size: 1.2 },
    { d: CANAL_KEY + 4.9, l: -2.3, yaw: along + 0.6, act: 'lie', pose: LIE, size: 1.1 },
  ];


  const huddle = HUDDLE.map((h, i) => make({ act: h.act, pose: h.pose, size: h.size, cell: 0.018, clumps: 700, long: h.act === 'stand' ? 0.95 : 1, tone: dim(cream(), h.act === 'stand' ? 1.75 : 1.1, h.act === 'stand' ? 0.6 : 1.4), phase: i * 1.9 + 0.4, inside: true, closePelt: i === 1 || i === 2, burn: NONE, tendrils: 34 }));
  // The walkers on the ridge trail are off: far in the wide lens one of them stood for a person, and the approved wide has the trail alone.
  const WALKERS = false;
  const CROSSING = WALKERS ? 4 : 0;
  const crossing = Array.from({ length: CROSSING }, (_, i) => make({ act: 'walk', pose: STAND, size: rng.range(0.9, 1.15), cell: 0.04, clumps: 260, long: 1, tone: cream(), phase: i * 0.37 + rng.next(), inside: false, burn: NONE, tendrils: 12 }));
  // The scorched one: on its side, the bolt's way burned into its upper flank behind the shoulder.
  const deadSkin = skinOf(DEAD, 0.022).body;
  const dj = deadSkin.joints;
  const wd = (d: 0 | 1 | 2): number => (dj.chest[d] as number) - 0.22 * (dj.fwd[d] as number) - 0.1 * (dj.up[d] as number) - 0.2 * (dj.right[d] as number);
  const wound: [number, number, number, number] = [wd(0), wd(1), wd(2), 0.5];
  const dead = make({ act: 'dead', pose: DEAD, size: DEAD_SIZE, cell: 0.022, clumps: 1450, long: 0.85, tone: [1.17, 1.0, 0.8], phase: 0, inside: false, burn: wound, tendrils: 40 });
  const deadToe = new THREE.Vector3(...(dj.toes[0] as V3));
  const deadAnkle = new THREE.Vector3(...(dj.ankles[0] as V3));
  const deadPad = new THREE.Vector3();
  const deadPawAxis = new THREE.Vector3();

  // What the one that walks does to the floor: the dark under each foot that is down, the prints where it stood, and the snow a foot
  // kicks up as it leaves. Flat on the floor, or turned to the lens for the snow.
  const PRINTS = 5;
  const PER_FOOT = 4 + PRINTS;
  const MARKS = 4 * PER_FOOT + 2;
  const markAt = new Float32Array(MARKS * 4);
  const markLook = new Float32Array(MARKS * 4);
  const markAtAttribute = new THREE.InstancedBufferAttribute(markAt, 4);
  const markLookAttribute = new THREE.InstancedBufferAttribute(markLook, 4);
  markAtAttribute.setUsage(THREE.DynamicDrawUsage);
  markLookAttribute.setUsage(THREE.DynamicDrawUsage);
  const card = new THREE.PlaneGeometry(2, 2);
  const marks = new THREE.InstancedBufferGeometry();
  marks.index = card.index;
  marks.setAttribute('position', card.getAttribute('position'));
  marks.setAttribute('aAt', markAtAttribute);
  marks.setAttribute('aLook', markLookAttribute);
  marks.instanceCount = MARKS;
  const markMesh = new THREE.Mesh(marks, new THREE.ShaderMaterial({ vertexShader: MARK_VERTEX, fragmentShader: MARK_FRAGMENT, uniforms: ctx.rig.uniforms, side: THREE.DoubleSide, transparent: true, premultipliedAlpha: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  markMesh.frustumCulled = false;
  markMesh.renderOrder = 3;
  part.add(markMesh);

  ctx.scene.add(ctx.parts.built('ridge-runners', part));

  const FOOT_DISC = HUDDLE.length + CROSSING + 1;
  const DEAD_DISC = FOOT_DISC + 4;
  const REST_DISC = DEAD_DISC + 4;
  const discs = ctx.rig.contactDiscs(REST_DISC + 3);
  const place = (a: Animal, at: Vec3, yaw: number): void => {
    q1.setFromEuler(e1.set(0, yaw, 0, 'YXZ'));
    a.group.position.set(at[0], at[1], at[2]);
    a.group.quaternion.copy(q1);
    a.group.scale.setScalar(a.role.size);
    a.group.updateMatrixWorld(true);
  };
  const still = (a: Animal): void => {
    for (const b of a.bones) b.identity();
  };

  /** What a living animal does where it rests: it breathes, its neck and head swing slowly, and a standing one shifts its weight from side
   * to side over planted feet. `look` turns the head (radians), `shiver` shakes the coat. */
  const idle = (a: Animal, t: number, look: number, shiver: number, start = 0, calm = 1): void => {
    const ph = a.role.phase;
    const j = a.joints;
    still(a);
    // No two breathe at one rate: each has its own, and a deeper breath every so often.
    const rate = 1.9 + 1.1 * ((ph * 0.618) % 1);
    const breath = (Math.sin(t * rate + ph) + 0.25 * Math.sin(t * rate * 2 + ph * 2)) * (1 + 0.5 * Math.max(0, Math.sin(t * rate * 0.21 + ph * 1.3)) ** 3);
    const standing = a.role.act === 'stand';
    // A standing one carries its weight from one side to the other and back, slowly, and never evenly.
    const sway = calm * (standing ? 0.13 * Math.sin(t * 1.25 + ph * 3 + 0.8 * Math.sin(t * 0.5 + ph)) + 0.035 * Math.sin(t * 2.3 + ph) : 0.035 * Math.sin(t * 1.1 + ph * 3));
    const fore = standing ? calm * 0.08 * Math.sin(t * 0.9 + ph * 2) - 0.06 * start : 0;
    // At a flash it drops: a flinch of the whole body, and it comes up again slowly.
    // One that lies eases a shoulder now and then: a slow shift, each in its own time, and back.
    const ease = standing ? 0 : calm * Math.max(0, Math.sin(t * 0.55 + ph * 2.3)) ** 4;
    // The trunk of a standing one sinks a little onto the side that carries.
    const settle = 0.018 * Math.sin(t * 1.3 + ph * 2) - (standing ? 0.05 : 0.025) * start - (standing ? 0.22 * Math.abs(sway) : 0.02 * ease);
    (a.bones[0] as THREE.Matrix4).makeTranslation(fore, settle - 0.016 * breath, sway);
    about(a.bones[1] as THREE.Matrix4, j.chest, sway * (standing ? 0.8 : 0.5) + 0.09 * ease, 0.05 * ease, 0.016 * breath, [fore + 0.03 * ease, settle, sway], v2.set(1 + 0.025 * breath, 1 + 0.09 * breath, 1 + 0.115 * breath));
    // Each lifts its head in its own time, holds it, and lets it down again; a standing one drops it to the ice between looks.
    const lift = Math.max(0, Math.sin(t * 1.0 + ph * 1.7)) ** 3;
    const ny = (standing ? 0.3 : 0.2) * Math.sin(t * 1.1 + ph * 2 + 0.7 * Math.sin(t * 0.45 + ph * 4)) + 0.07 * Math.sin(t * 1.9 + ph) + look;
    const nz = 0.09 * Math.sin(t * 1.17 + ph) - 0.03 + (standing ? -0.34 * calm * Math.max(0, Math.sin(t * 0.75 + ph)) ** 2 + 0.3 * start : 0.3 * lift + 0.4 * start);
    about(a.bones[2] as THREE.Matrix4, j.chest, 0.06 * Math.sin(t * 0.6 + ph), ny, nz, [fore, settle, sway]);
    about(m3, j.head, 0.1 * Math.sin(t * 1.3 + ph * 3), 0.12 * Math.sin(t * 1.1 + ph * 5) + 0.6 * look, 0.1 * Math.sin(t * 0.77 + ph * 4));
    (a.bones[3] as THREE.Matrix4).copy(a.bones[2] as THREE.Matrix4).multiply(m3);
    // The gale reaches the one at the mouth in gusts: its coat is blown and falls back.
    // Those that lie are out of it: their coats hang as they hang, the same from one frame to the next.
    a.coat.set(1, a.role.inside ? (standing ? 0.5 + 0.35 * Math.sin(t * 1.3 + 1.1 * Math.sin(t * 0.53)) : 0) : 0.5, shiver, a.role.inside ? (standing ? 0.42 : 0.3) : 0.1);
    a.writhe.set(a.role.act === 'lie' ? 0.6 : 1, 0, 0, 0);
  };

  /** A walk in which each foot stands still on the ground while the trunk goes over it. `dist` is metres gone, `speed` metres a second. */
  const STRIDE = 0.5;
  const DUTY = 0.62;
  const OFFSETS = [0.5, 0, 0.75, 0.25];
  const walk = (a: Animal, dist: number, speed: number): void => {
    const j = a.joints;
    still(a);
    const cycle = dist / (2 * STRIDE * a.role.size) + a.role.phase;
    const go = Math.min(1, speed / 0.5);
    const bob = 0.02 * Math.cos(cycle * 4 * Math.PI) * go;
    // The trunk goes over to the side whose feet are down, and rolls with it; the shoulders and the hips work against each other.
    const swayZ = 0.04 * Math.sin(cycle * 2 * Math.PI + 0.6) * go;
    const twist = 0.07 * Math.sin(cycle * 2 * Math.PI) * go;
    about(a.bones[0] as THREE.Matrix4, j.hip, swayZ * 1.2, -twist, 0.025 * Math.sin(cycle * 4 * Math.PI + 1) * go, [0, bob, swayZ]);
    about(a.bones[1] as THREE.Matrix4, j.chest, swayZ * 1.2, twist, -0.02 * Math.sin(cycle * 4 * Math.PI + 1) * go, [0, bob, swayZ]);
    for (let i = 0; i < 4; i++) {
      const top = j.tops[i] as V3;
      const knee = j.knees[i] as V3;
      const p = (((cycle + (OFFSETS[i] as number)) % 1) + 1) % 1;
      let x: number;
      let lift = 0;
      if (p < DUTY) x = STRIDE * (0.5 - p / DUTY);
      else {
        const k = (p - DUTY) / (1 - DUTY);
        x = STRIDE * (-0.5 + k * k * (3 - 2 * k));
        lift = Math.sin(Math.PI * k);
      }
      // The whole leg swings about its top to carry the foot x ahead of where it rests, and stretches so that a foot on the ground stays
      // on it; in the air the lower leg folds and the foot comes up.
      const swing = Math.atan2(x * go, top[1]);
      const upper = a.bones[4 + i] as THREE.Matrix4;
      about(upper, top, 0, 0, swing, [0, bob, swayZ], v2.set(1, (1 / Math.cos(swing)) * (1 - 0.1 * lift * go), 1));
      about(m3, knee, 0, 0, -0.75 * lift * go * (i < 2 ? -1 : 1));
      (a.bones[8 + i] as THREE.Matrix4).copy(upper).multiply(m3);
    }
    about(a.bones[2] as THREE.Matrix4, j.chest, 0, 0.05 * Math.sin(cycle * 2 * Math.PI), 0.05 * Math.sin(cycle * 4 * Math.PI + 0.8) * go, [0, bob, swayZ]);
    about(m3, j.head, 0, 0, 0.06 * Math.sin(cycle * 4 * Math.PI + 1.6) * go);
    (a.bones[3] as THREE.Matrix4).copy(a.bones[2] as THREE.Matrix4).multiply(m3);
    a.coat.set(1, 0.6, 0, 0.1);
    a.writhe.set(1, 0, 0, 0);
  };

  // Breath: three of the herd breathe out vapour. The air folder draws it; an animal only says where and how much.
  const BREATHERS = [0, 2, 3];
  const breaths: SteamSource[] = BREATHERS.map(() => ({ at: [0, 0, 0], radius: 0.2, strength: 0, rise: 2.4, kind: 'steam', lean: [0, 0] }));
  for (const b of breaths) ctx.sources.steam.push(b);
  const muzzle = new THREE.Vector3();
  const facing = new THREE.Vector3();

  still(dead);
  dead.coat.set(1, 0.75, 0.0, 0.12);
  dead.writhe.set(0, 1, 0, 0);
  const UP = new THREE.Vector3(0, 1, 0);
  const lie3 = new THREE.Vector3();
  const tilt = new THREE.Quaternion();

  // The one at the mouth. Its feet are worked out from where each last came down: a footfall is a place on the floor, fixed from the
  // moment the foot lands until it leaves, and the trunk goes over it on legs that bend. All of it is a function of the metres gone.
  const walker = HUDDLE[0] as (typeof HUDDLE)[number];
  const SIZE = walker.size;
  const PACE = 1.9;
  const EASE = PACE / 1.58 - 0.8;
  const EASED = 0.79 * (EASE + 0.8) ** 2;
  const walked = (u: number): number => (u < -0.8 ? 0 : u < EASE ? 0.79 * (u + 0.8) ** 2 : EASED + PACE * (u - EASE));
  const whenGone = (g: number): number => (g <= 0 ? -0.8 : g < EASED ? Math.sqrt(g / 0.79) - 0.8 : EASE + (g - EASED) / PACE);
  const yawOf = (u: number): number => walker.yaw + (along - walker.yaw) * smooth(-0.8, 1.4, u);
  const canalTrack = (g: number): Vec3 => tube(walker.d + g, walker.l, 0);
  // The sampled ridge normal jumps here; fit a short world-space bridge with the same tangents at both ends.
  const FIT_FROM = 1.65;
  const FIT_TO = 3.95;
  const FIT_SPAN = FIT_TO - FIT_FROM;
  const fitA = canalTrack(FIT_FROM);
  const fitB = canalTrack(FIT_TO);
  const tangentAt = (g: number): Vec3 => {
    const a = canalTrack(g - 0.025);
    const b = canalTrack(g + 0.025);
    return [(b[0] - a[0]) / 0.05, 0, (b[2] - a[2]) / 0.05];
  };
  const fitIn = tangentAt(FIT_FROM);
  const fitOut = tangentAt(FIT_TO);
  const walkAt = (g: number): Vec3 => {
    if (g <= FIT_FROM || g >= FIT_TO) return canalTrack(g);
    const t = (g - FIT_FROM) / FIT_SPAN;
    const ease = t * t * (3 - 2 * t);
    const entry = FIT_SPAN * t * (1 - t) ** 2;
    const exit = FIT_SPAN * t * t * (t - 1);
    const axis = (i: 0 | 2): number => fitA[i] + (fitB[i] - fitA[i]) * ease + fitIn[i] * entry + fitOut[i] * exit;
    return [axis(0), FLOOR, axis(2)];
  };
  /** The floor of the canal as the land folder builds it (the rig's land is the ridge over the canal, not its floor). */
  const floorAt = (x: number, z: number): number => {
    const at = locate(x, z);
    const d = at.s - MOUTH_S;
    return FLOOR + 0.03 + floorRise(at.l - canalL(d), d, 0.79 * flare(d) + 0.6);
  };
  /** Metres to a stride once it is under way; it sets out in strides half as long. */
  const STRIDE_M = 0.84 * SIZE;
  const SET_OUT = 0.6;
  /** Strides gone at g metres, and the metres at c strides. Before it sets out it is taken to have come in at its short stride, which is
   * how it stands: stopped in a step, no two feet level. */
  const strides = (g: number): number => (g < 0 ? (2 * g) / STRIDE_M : g / STRIDE_M + (SET_OUT / STRIDE_M) * (1 - Math.exp(-g / SET_OUT)));
  const metres = (c: number): number => {
    if (c <= 0) return (c * STRIDE_M) / 2;
    let lo = 0;
    let hi = c * STRIDE_M;
    for (let i = 0; i < 26; i++) {
      const mid = 0.5 * (lo + hi);
      if (strides(mid) < c) lo = mid;
      else hi = mid;
    }
    return 0.5 * (lo + hi);
  };
  /** Where in its stride each foot is as the animal stands: left fore, right fore, left hind, right hind. A hind foot goes first. */
  const PHASE = [0.51, 0.01, 0.76, 0.26];
  const measuredStride = (i: number, turn: number): boolean => i === 2 && turn === 5;
  /** The share of a stride a foot is down, by the stride it landed at: more as it sets out, when all four are down between steps. */
  const dutyOf = (landed: number, i: number, turn: number): number =>
    0.64 + 0.14 * (1 - smooth(0.2, 1.6, landed)) + (measuredStride(i, turn) ? 0.034 : 0);
  const wj = (huddle[0] as Animal).joints;
  /** Under each paw, in the animal's frame: where it bears on the ground. And where each foot is set down, under the top of its leg. */
  const soles: V3[] = wj.ankles.map((ankle, i) => {
    const toe = wj.toes[i] as V3;
    return [ankle[0] + 0.35 * (toe[0] - ankle[0]), ankle[1] - 0.055 + 0.35 * (toe[1] - 0.035 - ankle[1] + 0.055), ankle[2] + 0.35 * (toe[2] - ankle[2])];
  });
  const toePads: V3[] = wj.toes.map((toe) => [toe[0], toe[1] - 0.027, toe[2]]);
  const under: [number, number][] = wj.tops.map((top, i) => [top[0] + 0.03, (soles[i] as V3)[2]]);
  const hash = (i: number, n: number): number => {
    const v = Math.sin(i * 127.1 + n * 311.7 + 1.3) * 43758.5453;
    return v - Math.floor(v);
  };
  /** Where foot i stands on the floor in its n-th stance, world metres: under its leg as the trunk is half way over it. */
  const footfall = (i: number, n: number, out: THREE.Vector3): number => {
    const landed = n - (PHASE[i] as number);
    const g = 0.5 * (metres(landed) + metres(landed + dutyOf(landed, i, n)));
    const yaw = yawOf(whenGone(g));
    const at = walkAt(g);
    const rest = under[i] as [number, number];
    // Under way no two steps are one length or quite in line.
    const loose = landed > 0 ? 1 : 0;
    const fx = (rest[0] + loose * 0.06 * (hash(i, n) - 0.5) + (measuredStride(i, n) ? 0.019 : 0)) * SIZE;
    const fz = (rest[1] + loose * 0.03 * (hash(n, i + 7) - 0.5)) * SIZE;
    const x = at[0] + Math.cos(yaw) * fx + Math.sin(yaw) * fz;
    const z = at[2] - Math.sin(yaw) * fx + Math.cos(yaw) * fz;
    out.set(x, floorAt(x, z), z);
    return yaw;
  };

  const top3 = new THREE.Vector3();
  const knee3 = new THREE.Vector3();
  const way = new THREE.Vector3();
  const bend = new THREE.Vector3();
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  const qa = new THREE.Quaternion();
  const qb = new THREE.Quaternion();
  const grown = new THREE.Vector3();
  /** Bend at the hip and knee to the contact reference, or to the ankle when the paw has its own transform. */
  const reach = (a: Animal, i: number, p: THREE.Vector3, atAnkle = false): void => {
    const top = a.joints.tops[i] as V3;
    const knee = a.joints.knees[i] as V3;
    const sole = (atAnkle ? a.joints.ankles[i] : soles[i]) as V3;
    const l1 = Math.hypot(knee[0] - top[0], knee[1] - top[1], knee[2] - top[2]);
    const l2 = Math.hypot(sole[0] - knee[0], sole[1] - knee[1], sole[2] - knee[2]);
    top3.set(top[0], top[1], top[2]).applyMatrix4(a.bones[i < 2 ? 1 : 0] as THREE.Matrix4);
    way.copy(p).sub(top3);
    const full = 0.998 * (l1 + l2);
    // A leg at its full length gives a little, as sinew does, before the foot would leave the ground.
    const give = Math.min(1.07, Math.max(1, way.length() / full));
    const far = Math.min(way.length(), full * give);
    way.normalize();
    const along1 = (l1 * l1 * give * give - l2 * l2 * give * give + far * far) / (2 * far);
    const off = Math.sqrt(Math.max(0, l1 * l1 * give * give - along1 * along1));
    // The elbow stands back of the leg's line, the knee of a hind leg ahead of it.
    bend.set(i < 2 ? -1 : 1, 0, 0);
    bend.addScaledVector(way, -bend.dot(way)).normalize();
    knee3.copy(top3).addScaledVector(way, along1).addScaledVector(bend, off);
    grown.set(give, give, give);
    from.set(knee[0] - top[0], knee[1] - top[1], knee[2] - top[2]).normalize();
    to.copy(knee3).sub(top3).normalize();
    qa.setFromUnitVectors(from, to);
    const upper = a.bones[4 + i] as THREE.Matrix4;
    upper.compose(top3, qa, grown).multiply(m2.makeTranslation(-top[0], -top[1], -top[2]));
    from.set(sole[0] - knee[0], sole[1] - knee[1], sole[2] - knee[2]).normalize().applyQuaternion(qa);
    to.copy(top3).addScaledVector(way, far).sub(knee3).normalize();
    qb.setFromUnitVectors(from, to).multiply(qa);
    (a.bones[8 + i] as THREE.Matrix4).compose(knee3, qb, grown).multiply(m2.makeTranslation(-knee[0], -knee[1], -knee[2]));
  };

  const m4 = new THREE.Matrix4();
  const m5 = new THREE.Matrix4();
  const transferAt = (c: number): number => smooth(2.30, 2.80, c);
  const seatingAt = (c: number): number => smooth(0.12, 0.62, c);
  // Spread the weight shift over the whole stride, with a gentler turn over the planted side.
  const loadedSway = (wave: number, mix: number): number => wave + 0.25 * mix * wave * (1 - wave * wave);
  /** The trunk under way, at c strides: it sinks onto bent legs, goes over to the forefoot that carries, the shoulder over that foot stands
   * up and the hip over the carrying hind foot, and the head nods to each forefoot as it lands. */
  const carry = (a: Animal, c: number, go: number): void => {
    const j = a.joints;
    const w = c * 2 * Math.PI;
    const phase = w - 0.38;
    const mix = transferAt(c);
    const fore = loadedSway(Math.sin(phase), mix) * go;
    const hind = loadedSway(Math.cos(phase), mix) * go;
    const sink = (-0.06 - 0.014 * Math.cos(2 * w + 0.6)) * go;
    const surge = 0.014 * Math.sin(2 * w + 1.2) * go;
    // Let the pelvis settle before each hind toe lands, not when the leg reaches its limit.
    const settle = 0.016 + 0.068 * Math.cos(w + 2 * Math.PI * ((PHASE[3] as number) + 0.02)) ** 2;
    about(m4, j.hip, -(0.05 + 0.016 * mix) * hind, 0.04 * fore, 0.02 * Math.sin(2 * w + 1) * go, [surge, sink - mix * (0.018 * hind * hind + settle), (0.022 + 0.048 * mix) * hind]);
    (a.bones[0] as THREE.Matrix4).premultiply(m4);
    // One right-hind support catches the pelvis; the left hind lifts during the loaded hold.
    // This precedes the existing reach solve, so both hind soles still follow their stock targets.
    const rightHindLoad = smooth(2.75, 2.93, c) * (1 - smooth(2.97, 3.21, c)) * (1 - mix);
    if (rightHindLoad > 0) (a.bones[0] as THREE.Matrix4).premultiply(m4.makeTranslation(0, -0.045 * rightHindLoad, 0.064 * rightHindLoad));
    about(m4, j.chest, -0.075 * fore, -0.05 * Math.sin(w - 1.2) * go, -0.02 * Math.sin(2 * w + 1) * go, [surge, sink - 0.012 * ((1 - mix) * Math.abs(fore) + mix * fore * fore), (0.032 + 0.014 * mix) * fore]);
    (a.bones[1] as THREE.Matrix4).premultiply(m4);
    about(m5, j.chest, 0, 0.05 * fore, 0.06 * Math.sin(2 * w + 0.8) * go);
    m4.multiply(m5);
    (a.bones[2] as THREE.Matrix4).premultiply(m4);
    (a.bones[3] as THREE.Matrix4).premultiply(m4);
    a.coat.set(1, 0.55, 0, 0.14);
    if (mix === 0) return;
    const late = c - 0.13;
    const lag = phase - 0.13 * 2 * Math.PI;
    a.coatDrag.set(
      0.014 * mix * (Math.sin(late * 4 * Math.PI + 1.2) - Math.sin(2 * w + 1.2)),
      0.009 * mix * (Math.cos(2 * w + 0.6) - Math.cos(late * 4 * Math.PI + 0.6)),
      0.022 * mix * (0.65 * (loadedSway(Math.cos(lag), mix) - hind) + 0.35 * (loadedSway(Math.sin(lag), mix) - fore)),
    );
  };

  const here = new THREE.Vector3();
  const there = new THREE.Vector3();
  const local = new THREE.Vector3();
  const pawWorldToe = new THREE.Vector3();
  const toeOffset = new THREE.Vector3();
  const toeLocal = new THREE.Vector3();
  const lowerBefore = new THREE.Matrix4();
  const upperBefore = new THREE.Matrix4();
  const axisY = new THREE.Vector3(0, 1, 0);
  const axisZ = new THREE.Vector3(0, 0, 1);
  const footPoses = Array.from({ length: 4 }, () => ({ sole: new THREE.Vector3(), ankle: new THREE.Vector3() }));
  const lengths = wj.tops.map((top, i) => {
    const knee = wj.knees[i] as V3;
    const ankle = wj.ankles[i] as V3;
    return Math.hypot(knee[0] - top[0], knee[1] - top[1], knee[2] - top[2]) +
      Math.hypot(ankle[0] - knee[0], ankle[1] - knee[1], ankle[2] - knee[2]);
  });
  const blendFrom = (at: THREE.Matrix4, before: THREE.Matrix4, mix: number): void => {
    for (let k = 0; k < 16; k++) {
      const was = before.elements[k] as number;
      at.elements[k] = was + mix * ((at.elements[k] as number) - was);
    }
  };
  /** Hold the paw's toe witness in world ice. Rotation of the paw late in stance raises the heel without dragging this pivot. */
  const posePaw = (a: Animal, i: number, yaw: number, heldYaw: number, roll: number): void => {
    const restPad = soles[i] as V3;
    const restToe = toePads[i] as V3;
    const restAnkle = wj.ankles[i] as V3;
    toeOffset.set(restToe[0] - restPad[0], restToe[1] - restPad[1], restToe[2] - restPad[2]);
    const flatten = -Math.atan2(toeOffset.y, toeOffset.x);
    toeOffset.applyAxisAngle(axisZ, flatten);
    pawWorldToe.copy(toeOffset).multiplyScalar(SIZE).applyAxisAngle(axisY, heldYaw).add(here);
    const rise = floorAt(pawWorldToe.x, pawWorldToe.z) - floorAt(here.x, here.z);
    const bed = Math.max(-0.022, Math.min(0.022, rise));
    const slope = Math.atan2(bed, SIZE * toeOffset.x);
    toeLocal.copy(toeOffset).applyAxisAngle(axisY, heldYaw - yaw).add(local);
    toeLocal.y += bed / SIZE;
    const paw = a.bones[BONES + i] as THREE.Matrix4;
    about(paw, restToe, 0, heldYaw - yaw, flatten + slope - roll, [toeLocal.x - restToe[0], toeLocal.y - restToe[1], toeLocal.z - restToe[2]]);
    const pose = footPoses[i]!;
    pose.sole.copy(local);
    pose.ankle.set(...restAnkle).applyMatrix4(paw);
  };
  /** Keep the forelegs within reach of the ice and carry the neck down with the chest. */
  const fitForeSupport = (a: Animal, mix: number): void => {
    const bone = a.bones[1] as THREE.Matrix4;
    let drop = 0;
    for (let i = 0; i < 2; i++) {
      const pose = footPoses[i]!;
      top3.set(...(wj.tops[i] as V3)).applyMatrix4(bone).sub(pose.ankle);
      const far = 1.035 * (lengths[i] as number);
      const room = Math.sqrt(Math.max(0, far * far - top3.x * top3.x - top3.z * top3.z));
      drop = Math.max(drop, top3.y - room);
    }
    drop = Math.min(0.12, drop) * mix;
    if (drop <= 0) return;
    bone.premultiply(m4.makeTranslation(0, -drop, 0));
    m4.makeTranslation(0, -0.7 * drop, 0);
    (a.bones[2] as THREE.Matrix4).premultiply(m4);
    (a.bones[3] as THREE.Matrix4).premultiply(m4);
  };
  const mark = (n: number, x: number, y: number, z: number, radius: number, alpha: number, kind: number, yaw: number, seed: number): void => {
    markAt.set([x, y, z, radius], n * 4);
    markLook.set([alpha, kind, yaw, seed], n * 4);
  };
  /** Sets its four feet for g metres gone, with the trunk at (x, y, z) heading `yaw`: each on its footfall or on its way to the next, and
   * under each what it does to the floor. */
  const tread = (a: Animal, g: number, x: number, y: number, z: number, yaw: number): void => {
    const c = strides(g);
    const mix = transferAt(c);
    const seating = seatingAt(c);
    a.pawBlend.value = mix;
    const u = whenGone(g);
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    for (let i = 0; i < 4; i++) {
      const p = c + (PHASE[i] as number);
      const n = Math.floor(p);
      const landed = n - (PHASE[i] as number);
      const leaves = landed + dutyOf(landed, i, n);
      let footYaw = footfall(i, n, here);
      let lift = 0;
      let roll = 0.38 * smooth(0.73, 1, (c - landed) / (leaves - landed));
      const base = i * PER_FOOT;
      const paw = 0.085 * SIZE;
      if (c > leaves) {
        // Up, over and down: it is snatched off the floor, and set down more slowly than it left.
        const k = (c - leaves) / (landed + 1 - leaves);
        // What it kicked up as it left: a little snow, thrown back and soon gone.
        const age = u - whenGone(metres(leaves));
        mark(base, here.x - 0.3 * age * cos, here.y + 0.05 + 0.3 * age, here.z + 0.3 * age * sin, 0.09 + 0.55 * age, 0.5 * smooth(0, 0.03, age) * Math.exp(-age / 0.2), 1, 0, hash(i, n + 3));
        const nextYaw = footfall(i, n + 1, there);
        const span = here.distanceTo(there);
        const clear = Math.sin(Math.PI * Math.pow(k, 0.8)) * (1 - mix) + Math.sin(Math.PI * k) ** 1.15 * mix;
        lift = clear * Math.min(1, span / (0.3 * SIZE)) * (i < 2 ? 0.08 : 0.065) * SIZE;
        if (measuredStride(i, n)) lift *= 0.90;
        const advance = k * k * (3 - 2 * k);
        here.lerp(there, advance);
        footYaw += (nextYaw - footYaw) * advance;
        roll = 0.38 * (1 - smooth(0, 0.38, k)) - 0.11 * Math.sin(Math.PI * k) ** 2;
      } else mark(base, 0, 0, 0, 0, 0, 1, 0, 0);
      // Under the foot the floor is dark; a foot in the air has let go of it.
      const held = Math.max(0, 1 - lift / (0.05 * SIZE));
      const seat = Math.max(mix, 0.83 * seating);
      mark(base + 1, here.x, here.y + 0.012, here.z, paw * (2.0 - 0.5 * held - 0.34 * seat), (0.97 - 0.27 * seat) * held * held, 0, yaw, hash(i, 1));
      // The ice gives the leg back, drawn out towards the lens: a foot off the floor stands clear of what the ice shows of it.
      mark(base + 2, here.x, here.y + 0.008, here.z, 0.075 * SIZE, 0.72 - 0.24 * seating, 2, lift, 1.3 - 0.32 * seating);
      ctx.rig.setDisc(discs, FOOT_DISC + i, here.x, here.z, (0.3 - 0.14 * seat) * SIZE, held);
      // Loaded instead of sliding with the shadow: the print appears at the planted contact and has a broken dry rim.
      const phase = (c - landed) / (leaves - landed);
      const pressure = seating * (1 - 0.46 * mix) * smooth(0.02, 0.22, phase) * (1 - smooth(0.84, 1, phase));
      mark(base + 3, here.x, here.y + 0.014, here.z, paw * 1.44, pressure * 0.87, 4, footYaw, hash(i, n));
      // And where it stood before, its prints.
      const last = c > leaves ? n : n - 1;
      for (let k = 0; k < PRINTS; k++) {
        const m = last - k;
        if (m < 0) {
          mark(base + 4 + k, 0, 0, 0, 0, 0, 3, 0, 0);
          continue;
        }
        footfall(i, m, there);
        mark(base + 4 + k, there.x, there.y + 0.01, there.z, paw * 1.25, 1, 3, yawOf(whenGone(metres(m - (PHASE[i] as number)))), hash(i, m));
      }
      const dx = here.x - x;
      const dz = here.z - z;
      local.set((cos * dx - sin * dz) / SIZE, (here.y + lift - y) / SIZE - 0.004, (sin * dx + cos * dz) / SIZE);
      if (mix > 0) posePaw(a, i, yaw, footYaw, roll);
      else reach(a, i, local);
    }
    if (mix > 0) {
      fitForeSupport(a, mix);
      for (let i = 0; i < 4; i++) {
        const pose = footPoses[i]!;
        const upper = a.bones[4 + i] as THREE.Matrix4;
        const lower = a.bones[8 + i] as THREE.Matrix4;
        if (mix < 1) {
          reach(a, i, pose.sole);
          upperBefore.copy(upper);
          lowerBefore.copy(lower);
          blendFrom(a.bones[BONES + i] as THREE.Matrix4, lowerBefore, mix);
        }
        reach(a, i, pose.ankle, true);
        if (mix < 1) {
          blendFrom(upper, upperBefore, mix);
          blendFrom(lower, lowerBefore, mix);
        }
      }
    }
    // And the trunk over them, broad and faint.
    mark(4 * PER_FOOT, x, floorAt(x, z) + 0.006, z, 0.3 * SIZE, 0.42, 2, 0.34 * SIZE, 2.6);
    const seat = Math.max(mix, 0.78 * seating);
    mark(4 * PER_FOOT + 1, x, floorAt(x, z) + 0.004, z, (0.72 - 0.13 * seat) * SIZE, 0.74 - 0.20 * seat, 0, yaw, 0.37);
    markAtAttribute.needsUpdate = true;
    markLookAttribute.needsUpdate = true;
  };

  return {
    setTime: (seconds) => {
      const staged = stagedSeconds();
      const inCanal = staged > INSIDE_FROM - 1e-4;
      const flash = flashAt(seconds);
      // A flash at the mouth: every animal flinches, the coat lifts, and the necks turn to the light a moment after.
      const start = flash && flash.age > 0 ? Math.exp(-flash.age / 0.5) * smooth(0.03, 0.16, flash.age) : 0;

      huddle.forEach((a, i) => {
        a.group.visible = inCanal;
        if (!inCanal) return;
        const h = HUDDLE[i] as (typeof HUDDLE)[number];
        // The one at the mouth walks on after the key: its feet keep their places as it goes.
        const u = seconds - CANAL_KEY_AT;
        const gone = i === 0 ? walked(u) : 0;
        const at = i === 0 ? walkAt(gone) : tube(h.d, h.l, 0);
        const floor = i === 0 ? floorAt(at[0], at[2]) : FLOOR;
        const yaw = i === 0 ? yawOf(u) : h.yaw;
        a.ground.x = floor;
        place(a, [at[0], floor, at[2]], yaw);
        if (i === 0) {
          // It turns its head to the lens as the lens comes up, and back to the mouth before it goes.
          const turn = 0.55 * smooth(-4.5, -3.2, u) * (1 - smooth(-1.6, -0.5, u));
          const go = smooth(0, 0.4, gone);
          // Finish the walker's flinch before the strike reader stops reporting its age at 1.2 s.
          const reaction = start * (1 - go * smooth(1, 1.2, flash?.age ?? 0));
          a.coatDrag.set(0, 0, 0);
          idle(a, seconds, turn - 0.45 * reaction, 0.03 * reaction, reaction, 1 - go);
          if (go > 0) carry(a, strides(gone), go);
          tread(a, gone, at[0], floor, at[2], yaw);
        } else idle(a, seconds, (0.45 + 0.07 * i) * start * (i % 2 ? 1 : -1), 0.03 * start, start);
        const contact = i === 0 ? Math.max(a.pawBlend.value, 0.74 * seatingAt(strides(gone))) : 0;
        ctx.rig.setDisc(discs, i, at[0], at[2], (h.act === 'stand' ? 1.1 - 0.23 * contact : i === 1 ? 1.36 : 1.6) * a.role.size, i === 0 ? 0.95 - 0.23 * contact : i === 1 ? 0.56 : 1);
        if (i === 1) {
          // Only ambient contact here. The floor owns the pressed frost and the pad keeps its measured pose.
          // These are the posed belly, far back pad, and nearer fore pad, not the animal's group origin.
          ctx.rig.setDisc(discs, REST_DISC, 77.186, 46.812, 0.28, 0.99, 3.05, 2.396);
          ctx.rig.setDisc(discs, REST_DISC + 1, 77.323, 47.589, 0.21, 0.98, 1.18, 2.640);
          ctx.rig.setDisc(discs, REST_DISC + 2, 76.411, 46.144, 0.18, 0.88, 1.48, 1.819);
        }
        const n = BREATHERS.indexOf(i);
        const b = breaths[n];
        if (!b) return;
        const j = a.joints;
        const head = a.bones[3] as THREE.Matrix4;
        muzzle.set(j.face[0] + 0.06 * j.lead[0], j.face[1] + 0.06 * j.lead[1], j.face[2] + 0.06 * j.lead[2]).applyMatrix4(head).applyMatrix4(a.group.matrixWorld);
        facing.set(j.lead[0], j.lead[1], j.lead[2]).transformDirection(head).transformDirection(a.group.matrixWorld);
        b.at = [muzzle.x, muzzle.y, muzzle.z];
        // It goes out the way the face looks and rises: the gale does not reach in here to carry it.
        const k = 0.2 / 0.55;
        b.lean = [facing.x * 0.8 * k - WIND[0], facing.z * 0.8 * k - WIND[2]];
        const out = Math.max(0, Math.sin(seconds * 2.5 + a.role.phase + 1.9));
        b.strength = 0.75 * out * out;
      });
      if (!inCanal) for (const b of breaths) b.strength = 0;

      crossing.forEach((a, i) => {
        a.group.visible = WALKERS && !inCanal;
        if (!a.group.visible) return;
        const end = MOUTH_S + 14 - i * 3;
        const free = first.s - 330 + 2.6 * seconds - i * 7;
        const s = Math.min(free, end);
        const l = trail(s);
        const w = world(s, l, 0);
        const y = ctx.rig.land.height(w[0], w[2]);
        const p = world(s, l, y);
        const ahead = world(s + 1, trail(s + 1), 0);
        a.ground.x = y;
        place(a, p, Math.atan2(-(ahead[2] - p[2]), ahead[0] - p[0]));
        if (free < end) walk(a, s - (first.s - 330), 2.6);
        else idle(a, seconds, 0, 0);
        ctx.rig.setDisc(discs, HUDDLE.length + i, p[0], p[2], 1.0 * a.role.size, 0.7);
      });

      // The dead one lies on the land as it is there: the slope under it turns it, so nothing of it hangs in the air or is under the snow.
      const cx = BODY_AT[0];
      const cz = BODY_AT[2];
      const E = 0.8;
      const land = ctx.rig.land;
      const sx = (land.height(cx + E, cz) - land.height(cx - E, cz)) / (2 * E);
      const sz = (land.height(cx, cz + E) - land.height(cx, cz - E)) / (2 * E);
      const gy = 0.5 * land.height(cx, cz) + 0.125 * (land.height(cx + E, cz) + land.height(cx - E, cz) + land.height(cx, cz + E) + land.height(cx, cz - E));
      dead.ground.set(gy - sx * cx - sz * cz, sx, sz, 0);
      lie3.set(-sx, 1, -sz).normalize();
      tilt.setFromUnitVectors(UP, lie3);
      q1.setFromEuler(e1.set(0, -DEAD_HEADING * RAD, 0, 'YXZ')).premultiply(tilt);
      dead.group.position.set(cx, gy, cz);
      dead.group.quaternion.copy(q1);
      dead.group.scale.setScalar(dead.role.size);
      dead.group.updateMatrixWorld(true);
      // Its shade on the ground lies along it, from the rump to the head.
      const mid = step(BODY_AT, DEAD_HEADING, 0.5 * dead.role.size);
      ctx.rig.setDisc(discs, HUDDLE.length + CROSSING, mid[0], mid[2], 0.6 * dead.role.size, 0.75, 2.0, -DEAD_HEADING * RAD);
      // And where its weight is on the snow the shade is close and dark: under the trunk, under the head and its tendrils, under the limbs
      // that lie toward the lens.
      ctx.rig.setDisc(discs, DEAD_DISC, mid[0], mid[2], 0.24 * dead.role.size, 0.8, 2.7, -DEAD_HEADING * RAD);
      const brow = step(BODY_AT, DEAD_HEADING, 1.3 * dead.role.size);
      ctx.rig.setDisc(discs, DEAD_DISC + 1, brow[0], brow[2], 0.3 * dead.role.size, 0.85, 1.5, -DEAD_HEADING * RAD);
      // Toward the lens the coat lies out over the snow: the shade there is under it, and no black band stands between belly and snow.
      const limbs = step(mid, carcassView, -0.3 * dead.role.size);
      ctx.rig.setDisc(discs, DEAD_DISC + 2, limbs[0], limbs[2], 0.18 * dead.role.size, 0.5, 2.6, -DEAD_HEADING * RAD);
      deadPad.copy(deadAnkle).lerp(deadToe, 0.53).applyMatrix4(dead.group.matrixWorld);
      deadPawAxis.copy(deadToe).sub(deadAnkle).transformDirection(dead.group.matrixWorld);
      ctx.rig.setDisc(discs, DEAD_DISC + 3, deadPad.x, deadPad.z, 0.093 * dead.role.size, 0.62, 1.55, Math.atan2(-deadPawAxis.z, deadPawAxis.x));
    },
  };
}
