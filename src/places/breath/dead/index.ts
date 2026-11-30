// The dead wader at the rim, some days dead, on its side where it fell: the trunk fallen in between its ribs with the hide slack over
// them, the legs folded and crossed toward the lens, the neck along the rock in a slack curve, the cords of the mop matted in a fan.
// It is its own model (dead/body.ts), a body with bulk that every lens sees from its own side: built from one picture pushed onto the
// rays of one lens it was a drawing on the rock from everywhere else. Its hide is one sheet of dried slack skin (dead/hide.jpg) with a
// height, laid along every part.
import * as THREE from 'three';
import { DEAD_WADER } from '../shared/anchors';
import type { Context, Piece } from '../shared/context';
import { NOISE_GLSL, RIG_GLSL } from '../shared/glsl';
import { buildBody, type V3 } from './body';
import { makeFlies } from './flies';
import { makeGround } from './ground';

export const PARTS: readonly string[] = ['dead-wader'];

/** The lens of the key at the rim (breath-2, shot breath-05): the animal lies across its line of sight, legs toward it. */
const LENS: V3 = [-28.5, 2.6, 28.3];
/** Where the animal's own middle is from the anchor: metres across that line of sight and metres away along it. */
const OFF: [number, number] = [0.15, 0.5];
/** The hide's sheet: metres across and up, its mean colour (linear), metres from its lowest crease to its highest fold. */
const SHEET = { wide: 1.3, tall: 0.867, mean: [0.351, 0.284, 0.232] as const, relief: 0.026 };

const VERTEX = /* glsl */ `
attribute vec4 aData;
attribute vec4 aPaper;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vUv;
varying vec4 vData;
varying vec4 vPaper;
void main() {
  vWorld = position;
  vNormal = normal;
  vUv = uv;
  vData = aData;
  vPaper = aPaper;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vUv;
varying vec4 vData;
varying vec4 vPaper;
uniform sampler2D tHide;
uniform sampler2D tHideH;
uniform vec3 uHideMean;
uniform vec3 uHide;
uniform vec2 uMopRoot;
${NOISE_GLSL}
${RIG_GLSL}
void main() {
  vec3 v = normalize(cameraPosition - vWorld);
  vec3 n = normalize(vNormal);
  float kind = vData.x;
  float cord = step(0.65, kind) * step(kind, 1.5);
  float hoof = step(1.5, kind);
  float hide = 1.0 - max(cord, hoof);
  float raw = hide * smoothstep(0.32, 0.5, kind);
  float lift = vData.z;

  // Lay the long creases round the chest and flank in the coordinates that made those folds. At the back seam the
  // mirrored sheet meets itself after one full turn. The limb sheet follows its own narrower sweep.
  float trunk = 1.0 - smoothstep(0.02, 0.25, kind);
  float azimuth = vPaper.y * 6.2831853;
  float turn = sin(azimuth);
  float crossTurn = cos(azimuth);
  float run = vPaper.x;
  vec2 broken = vec2(vnoise(vec2(5.4 * run + 1.8 * turn, 3.2 * crossTurn)), vnoise(vec2(6.1 * run + 1.5 * crossTurn, 2.7 * turn + 7.0))) - 0.5;
  vec2 foldUV = vec2(run / uHide.x + 0.10 * turn + 0.05 * sin(5.1 * run - azimuth), 2.0 * vPaper.y + 0.085 * sin(3.5 * run + azimuth)) + 0.12 * broken;
  vec2 limbUV = (vUv + 0.025 * vec2(turn, crossTurn) * sin(run * 6.7 + azimuth)) / uHide.xy;
  vec2 uv = mix(limbUV, foldUV, trunk);
  vec2 dx = dFdx(uv);
  vec2 dy = dFdy(uv);
  vec3 px = dFdx(vWorld);
  vec3 py = dFdy(vWorld);
  float foot = max(length(dx), length(dy));
  float e = max(0.0025, foot);
  // One footprint for every read of the sheet, and the level it gives.
  float level = log2(max(foot * 1536.0, 1.0)) - 0.5;
  vec3 tex = textureLod(tHide, uv, level).rgb / uHideMean;
  float h0 = textureLod(tHideH, uv, level).r;
  float hu = textureLod(tHideH, uv + vec2(e, 0.0), level).r;
  float hv = textureLod(tHideH, uv + vec2(0.0, e), level).r;
  // The same sheet again, small: the grain of the hide, pores and fine wrinkles, under the folds.
  vec2 fuv = uv.yx * vec2(5.0, 3.4) + 0.37;
  float fe = max(0.004, 4.3 * foot);
  float g0 = textureLod(tHideH, fuv, level + 2.1).r;
  float gu = textureLod(tHideH, fuv + vec2(fe, 0.0), level + 2.1).r;
  float gv = textureLod(tHideH, fuv + vec2(0.0, fe), level + 2.1).r;
  vec3 r1 = cross(py, n);
  vec3 r2 = cross(n, px);
  vec3 tu = r1 * dx.x + r2 * dy.x;
  vec3 tv = r1 * dx.y + r2 * dy.y;
  float inv = inversesqrt(max(max(dot(tu, tu), dot(tv, tv)), 1e-12));
  // Fine crinkles survive where it sagged; the high points over the shoulder, hip and ribs are stretched thin.
  float taut = smoothstep(0.0005, 0.060, vPaper.z + 0.012 * max(0.0, turn)) * trunk;
  float slack = mix(0.64, mix(0.68, 0.28, taut), trunk) * (0.82 + 0.18 * vnoise(vec2(5.7 * run, 2.1 * turn + crossTurn)));
  vec3 lean = (0.78 * uHide.z * slack * hide * smoothstep(0.06, 0.012, foot) / e) * ((hu - h0) / uHide.x * tu + (hv - h0) / uHide.y * tv) * inv;
  // The grain runs the other way of the sheet: its lean is turned with it.
  vec3 grain = (0.22 * uHide.z * hide * smoothstep(0.014, 0.003, foot) / fe) * (5.0 * (gu - g0) / uHide.y * tv + 3.4 * (gv - g0) / uHide.x * tu) * inv;
  n = normalize(n - lean - grain);
  // A fold steeper than the skin can turn is turned back toward the eye: never lit from behind itself.
  n = normalize(n + v * max(0.0, 0.08 - dot(n, v)));

  // Parchment: the colour has gone out of it. Bone-pale where the hide is tight over a rib or a joint, yellow-grey in the slack, a
  // bruise of old red here and there where it has split.
  float grey = dot(tex, vec3(0.3333));
  float broad = vnoise(vec2(4.1 * run + 0.37 * turn, 2.9 * crossTurn - 0.8 * turn));
  float shoulder = 0.23 + 0.32 * broad + 0.28 * taut + 0.28 * (vData.y - 0.8);
  vec3 albedo = mix(vec3(0.51, 0.455, 0.410), vec3(0.78, 0.74, 0.68), clamp(shoulder, 0.0, 1.0));
  albedo *= mix(vec3(1.0), tex / max(grey, 0.05), 0.30) * clamp(mix(1.0, grey, 0.46 * slack), 0.62, 1.28);
  // Dark in its creases and in the pits of its grain, where the dirt has stayed.
  float crease = smoothstep(0.19, 0.67, h0);
  float paperDust = smoothstep(0.32, 0.75, g0 + 0.13 * (h0 - 0.5));
  albedo *= mix(1.0, (0.88 + 0.14 * crease) * (0.87 + 0.18 * paperDust), hide);
  // Never one tone for a hand's width: the dried hide is mottled.
  albedo *= mix(1.0, 0.8 + 0.42 * fbm(vUv * 23.0 + 4.0), hide);
  // Dirt: yellow-brown where it has lain and leaked, in blotches a hand to an arm across, and grey dust on what faces up.
  float dirt = smoothstep(0.32, 0.72, fbm(vWorld.xz * 3.7 + vWorld.y * 5.0 + 11.0) + 0.1 * (0.5 - h0));
  albedo = mix(albedo, albedo * vec3(0.6, 0.47, 0.34), 0.5 * dirt * hide);
  float dust = (0.4 + 0.6 * smoothstep(0.3, 0.7, fbm(vWorld.xz * 6.3 + 2.0))) * smoothstep(0.15, 0.85, n.y);
  albedo = mix(albedo, vec3(0.56, 0.51, 0.44), 0.5 * dust * hide);
  // Raw places: the knobs of the joints and the end of the neck, where the cords leave it, are the red of old meat under dust.
  albedo = mix(albedo, vec3(0.46, 0.25, 0.21) * (0.6 + 0.5 * grey), 0.7 * raw);
  albedo *= mix(1.0, 0.8, hide * smoothstep(0.25, 0.3, kind) * smoothstep(0.4, 0.7, broad));
  // The shanks are skin dried onto the bone: bone-pale under dust, with what is left of the dark scaled skin the living ones have.
  float shank = hide * smoothstep(0.303, 0.311, kind) * (1.0 - raw);
  albedo = mix(albedo, mix(vec3(0.27, 0.22, 0.185), vec3(0.64, 0.6, 0.53), smoothstep(0.25, 0.75, vnoise(vUv * vec2(31.0, 90.0)))) * (0.7 + 0.5 * grey), 0.6 * shank);
  // Bristles and specks of dried matter, each a pin's head, thick where the hide is slack.
  float speck = smoothstep(0.68, 0.8, vnoise(vUv * 150.0)) * smoothstep(0.2, 0.55, vnoise(vUv * 9.0 + 3.0));
  albedo = mix(albedo, vec3(0.16, 0.11, 0.08), 0.72 * speck * hide * smoothstep(0.02, 0.006, foot * uHide.x));
  float bruise = smoothstep(0.62, 0.8, fbm(vWorld.xz * 5.1 + 7.0) + 0.25 * (0.5 - h0));
  albedo = mix(albedo, vec3(0.3, 0.13, 0.11) * (0.6 + 0.6 * grey), 0.62 * bruise * hide);
  // What lies on the rock is dark with what ran out of it and with damp, and grit sticks to it.
  float low = smoothstep(0.126, 0.022, lift + 0.05 * (broad - 0.5));
  float fines = smoothstep(0.31, 0.70, 0.46 * g0 + 0.30 * (1.0 - h0) + 0.24 * vnoise(vWorld.xz * 34.0));
  vec3 sediment = albedo * mix(vec3(0.33, 0.261, 0.209), vec3(0.68, 0.60, 0.51), clamp(0.6 * fines + 0.4 * shank, 0.0, 1.0));
  albedo = mix(albedo, sediment, 0.88 * low * hide);
  // Tears: the hide has split over the belly and the flank in a few ragged places, dark and dry inside, the lip of each curled pale.
  float rent = fbm(vUv * vec2(6.0, 2.6) + 9.0) + 0.35 * (fbm(vUv * vec2(31.0, 17.0) + 2.0) - 0.5) + 0.12 * (0.5 - h0);
  float torn = hide * (1.0 - smoothstep(0.2, 0.28, kind));
  albedo = mix(albedo, vec3(0.8, 0.76, 0.69), 0.55 * torn * smoothstep(0.6, 0.66, rent) * smoothstep(0.72, 0.67, rent));
  float gash = torn * smoothstep(0.67, 0.7, rent);
  albedo = mix(albedo, vec3(0.085, 0.045, 0.04) * (0.6 + 0.8 * grey), 0.9 * gash);
  float salt = smoothstep(0.55, 0.8, fbm(vWorld.xz * 11.0 + 3.0) + 0.25 * n.y - 0.1);
  albedo = mix(albedo, vec3(0.8, 0.78, 0.74), 0.16 * salt * hide);
  // Matted strands hold moisture together at the root, not at every point along the fan. Individual fibre crests
  // pick up a pale broken line only toward the splayed ends; keep dark troughs running down each one.
  float fromRoot = length(vWorld.xz - uMopRoot);
  float along = smoothstep(0.08, 0.73, vPaper.w) * smoothstep(0.15, 0.91, fromRoot);
  float cordBand = vnoise(vec2(34.0 * run, 4.2 * turn + 2.3 * crossTurn));
  float comb = 0.5 + 0.5 * cos(3.0 * azimuth + 0.27 * sin(22.2 * run));
  vec3 cordColour = mix(vec3(0.295, 0.160, 0.126), vec3(0.688, 0.575, 0.450), along * (0.57 + 0.43 * comb));
  cordColour *= 0.72 + 0.44 * cordBand;
  albedo = mix(albedo, cordColour, cord);
  // The hoofs: horn, dark and worn pale at the edge.
  albedo = mix(albedo, mix(vec3(0.2, 0.15, 0.1), vec3(0.45, 0.36, 0.26), smoothstep(0.3, 0.9, fbm(vUv * 40.0))), hoof);
  float occ = mix(vData.y, 0.78 + 0.18 * along, cord) * mix(0.6, 1.12, vData.w) * mix(1.0, 0.4, gash) * mix(1.0, 0.81 + 0.22 * crease, hide * slack) * (0.53 + 0.47 * smoothstep(0.0, 0.07, lift));
  float rough = mix(mix(0.94, 0.72, low * hide), 0.5, hoof);
  rough = mix(rough, 0.58 + 0.24 * along, cord);

  // The shade it throws on the rock under it is not on it: the light is asked for above the reach of that shade.
  vec3 colour = rigShade(vWorld + vec3(0.0, 5.0, 0.0), n, v, albedo, rough, occ);
  // The fog over the shaft beside it is bright and it is pale: it is lit from that side as the living ones are.
  vec3 side = normalize(vec3(uSunDir.x, 0.0, uSunDir.z));
  vec3 fogColour = skyIrradiance(normalize(side + vec3(0.0, 0.4, 0.0))) * vec3(1.22, 1.0, 0.8) / 3.14159;
  colour += albedo * fogColour * (1.25 * max(0.42 + 0.4 * dot(n, side) + 0.18 * n.y, 0.0) * occ);
  // Thin dry skin against the low sun: what of it turns up toward the sun is edged with it.
  float against = clamp(dot(v, -uSunDir), 0.0, 1.0);
  float edge = smoothstep(0.2, 0.9, dot(n, normalize(uSunDir + vec3(0.0, 0.5, 0.0))));
  colour += albedo * vec3(1.0, 0.75, 0.55) * uSunColour * (0.25 * edge * (0.4 + 0.6 * against) * sunAt(vWorld + vec3(0.0, 0.2, 0.0)));
  gl_FragColor = vec4(rigOut(colour), 1.0);
}`;

export function create(ctx: Context): Piece {
  const { rig } = ctx;
  const k = DEAD_WADER.size;
  // The line of sight of that lens along the rock.
  const gx0 = DEAD_WADER.x - LENS[0];
  const gz0 = DEAD_WADER.z - LENS[2];
  const reach = Math.hypot(gx0, gz0);
  const gx = gx0 / reach;
  const gz = gz0 / reach;
  /** From the animal's own metres (along it, up, toward the lens) to the world, on the rock. */
  const place = (p: V3): V3 => {
    const across = p[0] + OFF[0];
    const away = OFF[1] - p[2];
    const x = DEAD_WADER.x - gz * across + gx * away;
    const z = DEAD_WADER.z + gx * across + gz * away;
    return [x, rig.land.height(x, z) + p[1], z];
  };
  /** The same for what lies about it: metres across the line of sight, up, and away along it. */
  const world = (p: V3): V3 => place([p[0], p[1], -p[2]]);

  const bodyRng = ctx.rng('dead-wader-body');
  const body = buildBody(place, () => bodyRng.next(), k);
  const mopRoot = place([-2.1 * k, 0, -0.02 * k]);
  const sheet = (name: string, kind: 'colour' | 'data'): THREE.Texture => {
    const t = ctx.assets.texture(name, { kind, repeat: true, anisotropy: 4 });
    t.wrapS = THREE.MirroredRepeatWrapping;
    t.wrapT = THREE.MirroredRepeatWrapping;
    return t;
  };
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      ...rig.uniforms,
      tHide: { value: sheet('dead/hide.jpg', 'colour') },
      tHideH: { value: sheet('dead/hide-h.png', 'data') },
      uHideMean: { value: new THREE.Vector3(...SHEET.mean) },
      uHide: { value: new THREE.Vector3(SHEET.wide, SHEET.tall, SHEET.relief) },
      uMopRoot: { value: new THREE.Vector2(mopRoot[0], mopRoot[2]) },
    },
  });
  const mesh = new THREE.Mesh(body.geometry, material);
  mesh.frustumCulled = false;
  // The grit that has gathered against it, on the side of the lens.
  const flat = (p: V3): V3 => [p[0], p[1], -p[2]];
  const ground = makeGround(ctx, world, body.lines.map((line) => line.map(flat)), k);
  const group = new THREE.Group();
  group.add(mesh, ground.group);
  // Flies: over the ribs, the flank, the hip, the root of the neck and the mop.
  const flyRng = ctx.rng('dead-wader-flies');
  const flies = makeFlies(46, body.flies.map(place), () => flyRng.next(), rig.uniforms);
  group.add(flies.mesh);
  ctx.scene.add(ctx.parts.built('dead-wader', group));

  // It has lain here: the rock under it is in its shade and damp.
  const discs = rig.contactDiscs(body.spots.length);
  body.spots.forEach(([p, radius, strength], i) => {
    const w = place(p);
    rig.setDisc(discs, i, w[0], w[2], radius, strength);
  });

  return {
    setTime: (seconds) => {
      flies.setTime(seconds);
    },
    dispose: () => {
      flies.dispose();
      body.geometry.dispose();
      material.dispose();
      ground.dispose();
    },
  };
}
