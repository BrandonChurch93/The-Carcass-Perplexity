// The dead of the thin crust: wallowers that broke through, sank to the belly and were kept by the salt. And one that is still alive in it.
import * as THREE from 'three';
import { DEAD, STUCK, TAU, rel, relYaw } from '../shared/anchors';
import type { Context, Piece } from '../shared/context';
import { NOISE_GLSL, RIG_GLSL } from '../shared/glsl';
import { newDrive } from '../wallowers/animal';
import { Beast } from '../wallowers/body';
import { heavePhase, mudWallow } from './mud';

export const PARTS: readonly string[] = ['dead'];

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// What the salt has finished with is a mound of it: a low dome of knobs, pink at its foot. One stands alone (the oldest of the dead). The
// others are what is left of a body on such a mound, built as heights over its bed: the girdles of shoulder and hip still stand, the middle
// has fallen in, the hide has sunk between the ribs and along the spine, and the salt has grown over all of it but the hollows.
const DOME_GLSL = /* glsl */ `
uniform sampler2D tSaltNh;
uniform sampler2D tKnobN;
uniform sampler2D tBodyNh;
uniform sampler2D tBodyM;
uniform vec4 uDome;
uniform vec4 uLumps;
uniform vec2 uTurn;
// Half its length, half its width, its height, and 1 where there is a body at all.
uniform vec4 uBody;
// Collapse, packed old mineral crust, coverage of the hide with salt, and which flank is up.
uniform vec4 uVar;
// The sculpted body (dead/carcass-nh, dead/carcass-m: assets-src/marsh/dead/make-carcass.py), laid along the mound and half sunk in it.
// q: metres along the body (the head at +x) and across it. t: where that is on the sheet, and z, how much of it is on the sheet at all.
vec3 carcassAt(vec2 q) {
  vec2 x = q / (uBody.x / 1.14);
  vec2 t = vec2((x.x - 0.13) / 2.56 + 0.5, 0.5 + uVar.w * x.y / 1.6);
  vec2 inside = smoothstep(vec2(0.5), vec2(0.47), abs(t - 0.5));
  return vec3(t, inside.x * inside.y * uBody.w);
}
// How far the mud has taken it: one flank lies deeper and the muzzle has sunk.
float carcassSunk(vec2 q) {
  vec2 x = q / (uBody.x / 1.14);
  return (0.023 + 0.04 * uVar.x) * max(0.28, 1.0 + 1.15 * x.y * uVar.w + 0.22 * x.x);
}
// (The ribcage rolls into one flank. Lay the low back into the sheet rather than
// cutting the junction into a vertical lip. The muzzle is down in the crust.)
float carcass(vec2 q, float bl, out float cover) {
  vec3 t = carcassAt(q);
  float s = uBody.x / 1.14;
#ifdef MENDED_FLANK
  // The slumped flank settles its smallest ridges into the mud. Keep the shoulders and the back at their own level of detail.
  float onRib = max(smoothstep(0.43, 0.66, t.y), smoothstep(0.06, 0.21, abs(t.y - 0.48)));
  bl = max(bl, mix(3.5, 5.0, onRib));
#endif
  float f = textureLod(tBodyNh, t.xy, bl).b;
  vec2 d = (t.xy - vec2(0.33, 0.44)) / vec2(0.26, 0.155);
  float back = 0.69 * pow(max(0.0, 1.0 - dot(d, d)), 1.13) * mix(1.0, 0.85, uVar.x);
  float blend = max(0.0, 0.13 - abs(back - f));
  float hide = max(f, back) + blend * blend / 0.52;
  float flank = smoothstep(0.47, 0.73, t.y);
  float muzzle = smoothstep(0.62, 0.86, t.x);
  float squash = mix(0.86, 0.67, uVar.x) * (1.0 - 0.26 * flank - 0.30 * muzzle);
  cover = smoothstep(-0.02, 0.12, back - f) * t.z;
  return max(0.0, hide * squash - carcassSunk(q)) * s * t.z;
}
// m: x and y as the body gives them, z how much of the spot is salt, w where the hide between the ribs is torn through.
float domeAt(vec2 xz, float level, float bl, out vec4 m) {
  vec2 d = xz - uDome.xy;
  vec2 along = vec2(d.x * uTurn.x + d.y * uTurn.y, -d.x * uTurn.y + d.y * uTurn.x);
  vec2 q = along * vec2(1.0, uLumps.y);
  float r = length(q) / uDome.z;
  float body = pow(max(0.0, 1.0 - r * r), 1.4);
  // A second, lower hump leans on the first: no mound of it is round.
  vec2 q2 = q - uLumps.zw * uDome.z;
  float r2 = length(q2) / (0.6 * uDome.z);
  body += 0.55 * pow(max(0.0, 1.0 - r2 * r2), 1.4) * (1.0 - 0.6 * body);
  float knobs = textureLod(tSaltNh, xz * 0.3 + uLumps.x, level + 3.0).b;
  float fine = textureLod(tSaltNh, xz * 0.9 + uLumps.x * 1.7, level + 2.0).b;
  // (The salt's own knobs, a hand across: mat/knob, the sheet the seep pool's bank is made of.)
  float kn = textureLod(tKnobN, xz / 1.1 + uLumps.x, level + 3.6).b;
  float skirt = smoothstep(1.45, 0.7, r);
  float h = uDome.w * body * (0.8 + 0.4 * knobs) + skirt * ((knobs - 0.42) * 0.1 + (fine - 0.4) * 0.03 + (kn - 0.4) * 0.07);
  if (uVar.y > 0.5) {
    // The old deposit has a dense foot and short ledges where its crust has spalled.
    float shoulder = smoothstep(0.14, 0.48, body);
    float ledge = smoothstep(0.31, 0.73, 0.66 * knobs + 0.34 * kn);
    float cut = smoothstep(0.10, 0.41, fine - 0.63 * knobs);
    h = uDome.w * body * (0.90 + 0.22 * knobs) + shoulder * (0.045 * ledge - 0.035 * cut)
      + skirt * ((knobs - 0.39) * 0.063 + (kn - 0.40) * 0.035)
      + 0.032 * skirt * (1.0 - shoulder) * smoothstep(0.23, 0.63, knobs);
  }
  m = vec4(0.0, 0.0, 1.0, 0.0);
  if (uBody.w > 0.5) {
    float cover;
    float c = carcass(along, bl, cover);
    vec3 t = carcassAt(along);
    // (Bone and torn hide show on the fallen flank alone: the other side lies whole under its salt, and no two dark places sit as a pair.)
    float open = (1.0 - cover) * smoothstep(0.42, 0.56, t.y);
    vec3 bm = textureLod(tBodyM, t.xy, bl).rgb * vec3(open, open, 1.0);
    float on = smoothstep(0.005, 0.043, c);
    float sunk = smoothstep(0.55, 0.2, bm.b) * (1.0 - cover);
    float torn = bm.g * on * 0.72;
    // (Salt lies thickest on what faces the sky, the back and the tops of the masses: least on bare bone and in what hangs torn.)
    // The fraying edge has patchy crust across the grain, not straight white veins.
    float crust = textureLod(tSaltNh, vec2(along.x * 5.1 + along.y * 1.1, along.y * 4.3) + uLumps.x, max(level - 1.0, 0.0)).b;
#ifdef MENDED_FLANK
    // Open sky from the overhead bake does not measure cavities seen from a low lens.
    // Keep only a trace of that signal here; irregular mud and mineral clots divide the stained pockets.
    float pocket = smoothstep(0.46, 0.68, 0.57 * kn + 0.43 * crust);
    sunk = 0.08 * sunk + 0.33 * pocket * open * smoothstep(0.055, 0.18, c);
#endif
    float muzzle = smoothstep(0.61, 0.82, t.x) * (0.26 + 0.74 * smoothstep(0.36, 0.61, crust));
    float growth = 0.50 * knobs + 0.50 * kn + uVar.z - 0.38 - 0.51 * bm.r - 0.47 * sunk
      + 0.71 * (c / uBody.z - 0.52) + 0.61 * (crust - 0.5) * (1.0 - cover) + 0.52 * cover - 0.16 * muzzle;
    float grown = mix(1.0, mix(0.08, 0.88, smoothstep(0.38, 0.71, growth)) * (1.0 - torn), on);
    float bed = min(max(h, 0.0), c);
    h += c - 0.68 * bed + on * grown * (kn - 0.2) * 0.021;
    m = vec4(bm.r * on, sunk * on, grown, torn);
  }
  // (The grid's own border lies deep under the ground: no straight edge of it shows where the ground is low.)
  return h - 0.3 * smoothstep(1.3, 1.5, r);
}`;

const DOME_VERTEX = /* glsl */ `
varying vec3 vWorld;
${DOME_GLSL}
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vec4 m;
  world.y += domeAt(world.xz, 1.0, 3.0, m);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const DOME_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vWorld;
uniform sampler2D tSalt;
uniform sampler2D tKnob;
uniform float uGround;
${NOISE_GLSL}
${RIG_GLSL}
${DOME_GLSL}
const vec3 RIME_MEAN = vec3(0.389, 0.306, 0.282);
const vec3 THIRD = vec3(0.3333);
float saltMip(vec2 gx, vec2 gy) {
  float a = dot(gx, gx);
  float b = dot(gy, gy);
  return max(0.0, 0.5 * log2(max(min(max(a, b), min(a, b) * 6.25), 1e-12)) + 10.0);
}
vec4 saltLay(vec2 uv, vec2 gx, vec2 gy) {
  float lod = saltMip(gx, gy);
  vec3 nh = textureLod(tKnobN, uv, lod).rgb;
  return vec4(nh.rg - 0.5, nh.b, dot(textureLod(tKnob, uv, lod).rgb, THIRD) / 0.235);
}
void main() {
  vec2 xz = vWorld.xz;
  float e = 0.015;
  vec4 m;
  vec4 m2;
  // (The sculpt's sheet: its level from the pixel's short side, the long side counted at most three times it.)
  vec3 dx = dFdx(vWorld);
  vec3 dy = dFdy(vWorld);
  vec2 fx = dx.xz;
  vec2 fy = dy.xz;
  float fa = dot(fx, fx);
  float fb = dot(fy, fy);
  float bl = max(0.0, 0.5 * log2(max(min(max(fa, fb), min(fa, fb) * 9.0), 1e-12)) - log2(2.56 * uBody.x / 1.14 / 1024.0));
  float coarse = max(bl, 3.0);
  domeAt(xz, 1.5, bl, m);
  float hx = domeAt(xz + vec2(e, 0.0), 1.5, coarse, m2) - domeAt(xz - vec2(e, 0.0), 1.5, coarse, m2);
  float hz = domeAt(xz + vec2(0.0, e), 1.5, coarse, m2) - domeAt(xz - vec2(0.0, e), 1.5, coarse, m2);
  // (What the sheet's own normal has that the heights round the spot do not: ribs, folds, the edges of the tears.)
  vec2 dq = xz - uDome.xy;
  vec3 bt = carcassAt(vec2(dq.x * uTurn.x + dq.y * uTurn.y, -dq.x * uTurn.y + dq.y * uTurn.x));
  vec2 bn = (textureLod(tBodyNh, bt.xy, bl).rg - textureLod(tBodyNh, bt.xy, coarse).rg) * 2.0 * bt.z * (1.0 - 0.5 * m.z);
  bn.y *= uVar.w;
  vec2 bw = vec2(bn.x * uTurn.x - bn.y * uTurn.y, bn.x * uTurn.y + bn.y * uTurn.x) * 1.6;
  float above = vWorld.y - uGround;
  vec3 geom = normalize(vec3(-hx / (2.0 * e), 1.0, -hz / (2.0 * e)));
  // Crust collects on the upper folds rather than coating the flanks evenly.
  // Leave the low salt bed and the separate old deposit alone.
  float crustFace = bt.z * smoothstep(0.042, 0.16, above);
  float salt = m.z * (1.0 - 0.38 * crustFace * (1.0 - smoothstep(0.14, 0.67, geom.y)));
  vec3 wt = geom * geom;
  wt *= wt;
  wt *= smoothstep(vec3(0.012), vec3(0.065), wt);
  wt /= max(dot(wt, vec3(1.0)), 1e-5);
  // Project the mineral grain on the faces that can actually hold it.
  vec3 p = vec3(vWorld.x, above, vWorld.z) * 1.18;
  dx *= 1.18;
  dy *= 1.18;
  vec2 uy = p.xz + uLumps.x;
  vec2 ux = p.zy + uLumps.x + vec2(0.19, 0.63);
  vec2 uz = p.xy + uLumps.x + vec2(0.67, 0.17);
  vec4 ky = vec4(0.0);
  vec4 kx = vec4(0.0);
  vec4 kz = vec4(0.0);
  if (wt.y > 0.0) ky = saltLay(uy, dx.xz, dy.xz);
  if (wt.x > 0.0) kx = saltLay(ux, dx.zy, dy.zy);
  if (wt.z > 0.0) kz = saltLay(uz, dx.xy, dy.xy);
  vec2 saltMap = wt.x * kx.ba + wt.y * ky.ba + wt.z * kz.ba;
  vec3 lean = wt.x * vec3(0.0, kx.y, kx.x) + wt.y * vec3(ky.x, 0.0, ky.y) + wt.z * vec3(kz.x, kz.y, 0.0);
  float grit = 0.5;
  float detail = (1.0 - smoothstep(6.0, 16.0, length(cameraPosition - vWorld))) * smoothstep(0.46, 0.84, max(wt.y, max(wt.x, wt.z)));
  if (detail > 0.0) {
    bool top = wt.y >= max(wt.x, wt.z);
    bool side = wt.x > wt.z;
    vec2 uv = top ? uy : (side ? ux : uz);
    vec2 gx = top ? dx.xz : (side ? dx.zy : dx.xy);
    vec2 gy = top ? dy.xz : (side ? dy.zy : dy.xy);
    vec3 crystal = textureLod(tKnobN, uv * 6.8 + 0.31, saltMip(gx * 6.8, gy * 6.8)).rgb;
    vec2 c = crystal.rg - 0.5;
    lean += (top ? vec3(c.x, 0.0, c.y) : (side ? vec3(0.0, c.y, c.x) : vec3(c.x, c.y, 0.0))) * detail * 1.05;
    grit = mix(grit, crystal.b, detail);
  }
  lean = (lean - geom * dot(geom, lean)) * salt * 1.18;
  // The hide where it shows: dried hard, creased along the body, the rime's grain in it.
  vec2 uh = vec2(xz.x * uTurn.x + xz.y * uTurn.y, -xz.x * uTurn.y + xz.y * uTurn.x) * vec2(0.7, 2.6) + uLumps.x;
  vec3 hideN = texture2D(tSaltNh, uh).rgb;
  float crease = dot(texture2D(tSalt, uh).rgb / RIME_MEAN, THIRD);
  vec2 hl = (hideN.rg - 0.5) * 1.1 * (1.0 - salt);
  vec3 hideBend = vec3(bw.x - (hl.x * uTurn.x - hl.y * uTurn.y), 0.0, bw.y - (hl.x * uTurn.y + hl.y * uTurn.x));
#ifdef MENDED_FLANK
  // Carry some grain across the tilted skin instead of pulling its top-down print down a cliff.
  float fallenSide = bt.z * smoothstep(0.025, 0.14, above) * (1.0 - smoothstep(0.32, 0.76, geom.y));
  hideBend *= 1.0 - 0.62 * fallenSide;
  lean *= 1.0 + fallenSide * (1.0 - salt) * 0.45;
#endif
  vec3 n = normalize(geom + lean + hideBend * geom.y);
  vec3 v = normalize(cameraPosition - vWorld);
  // Salt: grey white on the knobs, the red of the brine dried in its hollows.
  // (It is old salt, grown thick: dirty grey white all through, its hollows a shade darker and faintly pink, never the wet red of the bank.)
  float kl = clamp(saltMap.y, 0.57, 1.42);
  vec3 saltC = vec3(0.30, 0.268, 0.24) * (0.64 + 0.36 * kl) * (0.91 + 0.18 * grit);
  saltC *= mix(vec3(1.0), vec3(0.78, 0.64, 0.56), 0.58 * (1.0 - smoothstep(0.24, 0.52, saltMap.x)));
  if (uVar.y > 0.5) {
    float shelf = (1.0 - smoothstep(0.075, 0.26, above + 0.14 * (saltMap.x - 0.5))) * smoothstep(0.24, 0.60, saltMap.y);
    saltC = mix(saltC, vec3(0.147, 0.079, 0.052) * (0.53 + 0.73 * kl), shelf * 0.63);
  }
  vec3 hide = vec3(0.085, 0.06, 0.049) * (0.45 + 0.65 * crease) * (1.0 - 0.6 * m.y);
  // (Sunk between the ribs it is dark, damp and stained by what was under it.)
  hide = mix(hide, vec3(0.045, 0.016, 0.012) * (0.6 + 0.4 * crease), 0.7 * smoothstep(0.3, 0.8, m.y));
  // (Bone, where a rib or a knuckle of the spine has come through.)
  hide = mix(hide, vec3(0.2, 0.12, 0.07) * (0.7 + 0.3 * crease), 0.9 * smoothstep(0.3, 0.7, m.x));
  // (Where the hide is torn through, what is under it: dark, wet and red.)
  hide = mix(hide, vec3(0.05, 0.02, 0.015) * (0.6 + 0.6 * crease), m.w);
#ifdef MENDED_FLANK
  // Clots in sheltered breaks have picked up the red silt. Use the face's own section grain, not the old cavity edge.
  float clay = smoothstep(0.60, 0.27, saltMap.x) * smoothstep(0.16, 0.47, 1.0 - salt);
  vec3 damp = mix(vec3(0.074, 0.035, 0.024), vec3(0.176, 0.079, 0.044), smoothstep(0.65, 1.21, kl));
  hide = mix(hide, damp, fallenSide * (0.27 + 0.63 * clay) * (1.0 - 0.66 * m.x));
  saltC = mix(saltC, saltC * vec3(0.83, 0.65, 0.56), clay * fallenSide * 0.57);
#endif
  vec3 albedo = mix(hide, saltC, salt);
  // The brine wicks up into the foot of it, and what ran out of the body it grew on still stains it.
  float stain = (1.0 - smoothstep(0.0, 0.22, above + 0.14 * (vnoise(xz * 3.0 + uLumps.x) - 0.5))) * (0.45 + 0.55 * vnoise(xz * 1.3 + uLumps.x * 2.0));
  albedo = mix(albedo, albedo * vec3(0.7, 0.4, 0.36), 0.75 * stain);
  float occ = mix((1.0 - 0.5 * m.y) * (1.0 - 0.6 * m.w), 0.72 + 0.28 * smoothstep(0.16, 0.63, saltMap.x), salt) * (0.7 + 0.3 * smoothstep(0.0, 0.15, above));
  vec3 c = rigShade(vWorld, n, v, albedo, mix(mix(0.78, 0.4, m.w), mix(0.96, 0.6, 0.5 * stain), salt), occ);
  gl_FragColor = vec4(rigOut(c), 1.0);
}`;

// The feelers of a dead one: horn, the last of it the salt takes. They stand out of the crust where the head went down.
const HORN_VERTEX = /* glsl */ `
attribute float aAlong;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vAlong;
void main() {
  vWorld = position;
  vNormal = normal;
  vAlong = aAlong;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const HORN_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vAlong;
${NOISE_GLSL}
${RIG_GLSL}
void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(cameraPosition - vWorld);
  float fleck = vnoise(vec2(vAlong * 37.0, vWorld.x * 23.0 + vWorld.z * 31.0));
  // Old horn retains a little salt at the socket; clay darkens the broken ends.
  vec3 albedo = mix(vec3(0.194, 0.143, 0.099), vec3(0.073, 0.043, 0.029), clamp(0.66 * smoothstep(0.33, 0.95, vAlong) + 0.43 * fleck, 0.0, 1.0));
  albedo = mix(albedo, vec3(0.24, 0.212, 0.18), 0.43 * smoothstep(0.32, 0.02, vAlong) * smoothstep(0.39, 0.66, fleck + 0.15));
  // (The discard comes last: a read that takes its level from the screen after a discard is not the same twice in the software renderer.)
  gl_FragColor = vec4(rigOut(rigShade(vWorld, n, v, albedo, 0.83, 0.56 + 0.33 * smoothstep(0.0, 0.3, vAlong))), 1.0);
  if (uMirror > 0.5 && vWorld.y < -0.015) discard;
}`;

type Horn = { from: THREE.Vector3; over: THREE.Vector3; to: THREE.Vector3; thick: number; end: number };
// Six-sided rings follow the remnant's curve. A blunt terminal ring closes off a fracture.
function horns(list: Horn[]): THREE.BufferGeometry {
  const RINGS = 16;
  const SIDES = 6;
  const position: number[] = [];
  const normal: number[] = [];
  const along: number[] = [];
  const index: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  list.forEach((h) => {
    const base = position.length / 3;
    for (let i = 0; i <= RINGS; i++) {
      const t = i / RINGS;
      const at = h.from.clone().multiplyScalar((1 - t) * (1 - t)).addScaledVector(h.over, 2 * t * (1 - t)).addScaledVector(h.to, t * t);
      const tangent = h.over.clone().sub(h.from).multiplyScalar(1 - t).addScaledVector(h.to.clone().sub(h.over), t).normalize();
      const side = tangent.clone().cross(up).normalize();
      const over = side.clone().cross(tangent);
      const radius = h.thick * (1 - (1 - h.end) * Math.pow(t, 1.4));
      for (let j = 0; j < SIDES; j++) {
        const a = (j / SIDES) * TAU;
        const out = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(over, Math.sin(a));
        position.push(at.x + out.x * radius, at.y + out.y * radius, at.z + out.z * radius);
        normal.push(out.x, out.y, out.z);
        along.push(t);
      }
    }
    for (let i = 0; i < RINGS; i++)
      for (let j = 0; j < SIDES; j++) {
        const a = base + i * SIDES + j;
        const b = base + i * SIDES + ((j + 1) % SIDES);
        // This ring runs clockwise when viewed along the tangent. Face out.
        index.push(a, a + SIDES, b, b, a + SIDES, b + SIDES);
      }
    const end = base + RINGS * SIDES;
    const cap = position.length / 3;
    const tipNormal = h.to.clone().sub(h.over).normalize();
    for (let j = 0; j < SIDES; j++) {
      const n = (end + j) * 3;
      position.push(position[n]!, position[n + 1]!, position[n + 2]!);
      normal.push(tipNormal.x, tipNormal.y, tipNormal.z);
      along.push(1);
    }
    for (let j = 1; j < SIDES - 1; j++) index.push(cap, cap + j + 1, cap + j);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('aAlong', new THREE.Float32BufferAttribute(along, 1));
  g.setIndex(index);
  return g;
}

function grid(across: number, down: number): THREE.BufferGeometry {
  const position = new Float32Array((across + 1) * (down + 1) * 3);
  const index = new Uint32Array(across * down * 6);
  let p = 0;
  for (let j = 0; j <= down; j++) for (let i = 0; i <= across; i++) position.set([i / across - 0.5, 0, j / down - 0.5], p++ * 3);
  let q = 0;
  for (let j = 0; j < down; j++)
    for (let i = 0; i < across; i++) {
      const a = j * (across + 1) + i;
      const b = a + across + 1;
      index.set([a, b, a + 1, a + 1, b, b + 1], q);
      q += 6;
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

// What each of the dead is, in the order of the anchors: 'heap' is one fallen in on itself under its salt, built; 'mound' is the oldest, only
// salt; 'fallen' lies on its side as it went down.
type State = 'heap' | 'mound' | 'fallen';
const STATES: State[] = ['heap', 'heap', 'heap', 'mound', 'fallen', 'heap'];
const FALLEN = DEAD[4] as (typeof DEAD)[number];

export function create(ctx: Context): Piece {
  const rng = ctx.rng('dead');
  // TEMPORARY, until the anchors give it: where the lens of the stuck one stands. The dead it looks across are taken finer.
  const lens = rel(24.6, 19.6);
  const fineGrid = grid(110, 110);
  const coarseGrid = grid(48, 48);
  const longGrid = grid(176, 96);
  const farGrid = grid(88, 48);
  const tSalt = ctx.assets.texture('mat/rime.jpg', { kind: 'colour', anisotropy: 4 });
  const tSaltNh = ctx.assets.texture('mat/rime-nh.png', { kind: 'data', anisotropy: 4 });
  const tKnob = ctx.assets.texture('mat/knob.jpg', { kind: 'colour', repeat: true, anisotropy: 4 });
  const tKnobN = ctx.assets.texture('mat/knob-nh.jpg', { kind: 'data', repeat: true, anisotropy: 1 });
  const tBodyNh = ctx.assets.texture('dead/carcass-nh.jpg', { kind: 'data', repeat: false, anisotropy: 4 });
  const tBodyM = ctx.assets.texture('dead/carcass-m.jpg', { kind: 'data', repeat: false, anisotropy: 4 });
  const cards: { mesh: THREE.Mesh; material: THREE.ShaderMaterial; x: number; z: number; yaw: number; size: number }[] = [];
  const feelers: Horn[] = [];
  let heaps = 0;
  DEAD.forEach((d, index) => {
    const state = STATES[index] ?? 'heap';
    const p = rel(d.d, d.l);
    const ground = Math.min(0.1, ctx.rig.land.height(p[0], p[1]));
    const size = 3.7 * d.size * rng.range(0.92, 1.08);
    const alone = state === 'mound';
    const heap = state === 'heap';
    const near = Math.hypot(p[0] - lens[0], p[1] - lens[1]) < 9;
    // STAGED for the lens of the thin crust: the heads of those it looks across lie toward it and off to a side, as the approved picture has them.
    const yaw = heap && near ? Math.atan2(lens[1] - p[1], lens[0] - p[0]) + (heaps % 2 === 0 ? 0.95 : -1.1) : d.yaw;
    const radius = (alone ? 1.75 : heap ? 1.25 : 1.5) * d.size * rng.range(0.9, 1.1);
    const high = (alone ? 0.62 : heap ? 0.16 : 0.1) * d.size * rng.range(0.85, 1.1);
    const lean = rng.range(0, TAU);
    // The body: about three metres of it. No two have fallen in alike: one is all but whole under its salt, the next is ribs and hide.
    const long = 1.45 * d.size * rng.range(0.9, 1.1);
    const wide = 0.72 * d.size * rng.range(0.9, 1.1);
    const tall = 0.46 * d.size * rng.range(0.85, 1.1);
    const fallenIn = heap ? [0.95, 0.55, 0.8, 0.7][heaps % 4] ?? 0.8 : 0;
    const grown = heap ? [0.5, 0.72, 0.6, 0.66][heaps % 4] ?? 0.6 : 1;
    const seed = rng.range(1, 60);
    const crossScale = heap ? 1.5 : rng.range(1.0, 1.7);
    const oldSalt = (alone ? 0.8 : 0) + 0.16 * d.size * rng.range(0.9, 1.15);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        ...ctx.rig.uniforms,
        tSalt: { value: tSalt },
        tSaltNh: { value: tSaltNh },
        tKnob: { value: tKnob },
        tKnobN: { value: tKnobN },
        tBodyNh: { value: tBodyNh },
        tBodyM: { value: tBodyM },
        uDome: { value: new THREE.Vector4(p[0], p[1], radius, high) },
        uLumps: { value: new THREE.Vector4(seed, crossScale, 0.5 * Math.cos(lean), 0.5 * Math.sin(lean)) },
        uTurn: { value: new THREE.Vector2(Math.cos(yaw), Math.sin(yaw)) },
        uBody: { value: new THREE.Vector4(long, wide, tall, heap ? 1 : 0) },
        uVar: { value: new THREE.Vector4(fallenIn, oldSalt, grown, heaps % 2 === 0 ? 1 : -1) },
        uGround: { value: ground },
      },
      vertexShader: DOME_VERTEX,
      fragmentShader: DOME_FRAGMENT,
      defines: index === 0 ? { MENDED_FLANK: 1 } : {},
    });
    const mesh = new THREE.Mesh(heap ? (near ? longGrid : farGrid) : near ? fineGrid : coarseGrid, material);
    // The grid lies a finger under the crust: only the mound and the knobs round it stand out of the ground.
    mesh.position.set(p[0], ground - 0.035, p[1]);
    if (heap) {
      // (A body's grid lies along it and is as long and wide as its mound.)
      mesh.rotation.y = -yaw;
      mesh.scale.set(radius * 3.1, 1, (radius * 3.1) / 1.5);
    } else mesh.scale.set(radius * 3.1, 1, radius * 3.1);
    mesh.frustumCulled = false;
    mesh.updateMatrixWorld();
    cards.push({ mesh, material, x: p[0], z: p[1], yaw, size });
    if (!heap) return;
    heaps++;
    // The remaining feelers are snapped in different places, low at the lip;
    // some endings are under the crust. Keep the draws even for buried horns.
    const cs = Math.cos(yaw);
    const sn = Math.sin(yaw);
    const place = (a: number, b: number, y: number): THREE.Vector3 => new THREE.Vector3(p[0] + cs * a - sn * b, ground + y, p[1] + sn * a + cs * b);
    const count = 6 + Math.floor(rng.range(0, 3));
    for (let f = 0; f < count; f++) {
      const side = (f + 0.5) / count - 0.5;
      const snapped = (f + heaps) % 3 !== 1;
      const reach = long * rng.range(0.12, 0.38) * (snapped ? 0.58 : 1);
      const out = (side + ((f + heaps) % 3 - 1) * 0.055) * 2 * wide * rng.range(0.49, 1.17);
      const arc = rng.range(0.34, 0.74);
      const crown = rng.range(0.23, 0.61);
      const tip = rng.range(-0.042, 0.023);
      const thick = 0.020 * d.size * rng.range(0.8, 1.25);
      if ((f + 2 * heaps) % 7 === 2) continue;
      const toe = place(long * 0.82 + reach, out * (snapped ? 0.78 : 1), tip);
      const floor = ctx.rig.land.height(toe.x, toe.z);
      toe.y = Math.min(toe.y + (snapped ? 0.042 * crown : 0), floor + tip - (snapped ? 0.007 : 0.021));
      feelers.push({
        from: place(long * (0.75 + 0.10 * arc), side * wide * 0.38, high * 0.34 + tall * 0.10),
        over: place(long * 0.81 + reach * arc, out * (0.50 + 0.38 * crown) + 0.11 * wide * (arc - 0.54), high * crown + tall * 0.08),
        to: toe,
        thick,
        end: snapped ? 0.36 + 0.20 * crown : 0.08,
      });
    }
  });
  const hornGeometry = horns(feelers);
  const hornMaterial = new THREE.ShaderMaterial({ uniforms: { ...ctx.rig.uniforms }, vertexShader: HORN_VERTEX, fragmentShader: HORN_FRAGMENT });
  const hornMesh = new THREE.Mesh(hornGeometry, hornMaterial);
  hornMesh.frustumCulled = false;
  // The live one: sunk to the shoulders, head up, working to get out and getting nowhere.
  const at = rel(STUCK[0], STUCK[1]);
  const yaw = relYaw(-0.97, -0.03);
  // The crust has given way under it: the land's hollow is 0.2 m deep here, and the rig's land height does not include it.
  const ground = Math.min(0.1, ctx.rig.land.height(at[0], at[1])) - 0.2;
  const stuck = new Beast(ctx, { k: 1, young: 0, seed: 23.7, bulk: 1, salt: 0.5 }, { cell: 0.03, wet: ground + 0.26, mudded: 1, relief: 0.022, tendrils: 15, hang: 0.5, thick: 1.6, long: 0.8, droop: 0.9, line: ground + 0.13 });
  const live = newDrive();
  const mud = mudWallow(ctx, at[0], at[1], [Math.cos(yaw), -Math.sin(yaw)], 0.8, [0.1, 0.072, 0.054], 'dead-mud', 0.6, 0.2);
  // One of the dead is not yet a heap: it lies on its side as it fell, half under, caked and salted, the upper legs stiff in the air.
  const fa = rel(FALLEN.d, FALLEN.l);
  const fl = Math.hypot(lens[0] - fa[0], lens[1] - fa[1]);
  // STAGED for the lens of the thin crust: it lies a stride and a half to the left of its anchor as that lens sees it, whole in the frame.
  const fp: [number, number] = [fa[0] - ((lens[1] - fa[1]) / fl) * 1.7, fa[1] + ((lens[0] - fa[0]) / fl) * 1.7];
  const fGround = Math.min(0.1, ctx.rig.land.height(fp[0], fp[1]));
  const fallen = new Beast(ctx, { k: 0.85, young: 0, seed: 41.3, bulk: 0.86, salt: 0.3 }, { cell: 0.03, wet: fGround - 5, crust: 1, relief: 0 });
  const lie = newDrive();
  {
    const k = 0.85;
    const across: [number, number] = [-(lens[1] - fp[1]), lens[0] - fp[0]];
    const al = Math.hypot(across[0], across[1]);
    lie.dir = [across[0] / al, across[1] / al];
    // Its legs lie toward the lens of the thin crust.
    if (lie.dir[1] * (lens[0] - fp[0]) - lie.dir[0] * (lens[1] - fp[1]) < 0) lie.dir = [-lie.dir[0], -lie.dir[1]];
    lie.ox = fp[0];
    lie.oz = fp[1];
    lie.oy = fGround - 0.42 * k;
    lie.roll = 1.32;
    lie.shift = -1.12 * k;
    lie.pitch = 0.06;
    lie.bend = 0.12;
    lie.headPitch = 0.3;
    lie.headYaw = -0.25;
    lie.breath = -1;
    lie.splay = 0.12;
    lie.floor = -1e9;
    lie.curl.fill(0.9);
    lie.feet.forEach((foot, l) => {
      const upper = l < 2;
      const fore = l % 2 === 1;
      foot[0] = (fore ? 1.05 : -1.5) * k;
      foot[1] = (upper ? (fore ? 0.48 : 0.3) : -0.6) * k;
      foot[2] = (upper ? -1.25 : -0.9) * k * 0.86;
    });
    fallen.pose(lie, 0);
  }
  // Round each dead one the crust is stained dark: what ran out of it, and the mud it sank into.
  const stains = cards.map((c, i) => mudWallow(ctx, c.x, c.z, [Math.cos(c.yaw), -Math.sin(c.yaw)], 0.14 * c.size, [0.05, 0.022, 0.017], 'dead-stain-' + i, 1, 0, false));
  const meshes = [...cards.map((c) => c.mesh), hornMesh, stuck.mesh, stuck.feelers, fallen.mesh, fallen.feelers, mud.mesh, ...stains.map((w) => w.mesh)];
  ctx.parts.built('dead', ...(meshes as [(typeof meshes)[number], ...typeof meshes]));
  for (const mesh of meshes) ctx.scene.add(mesh);

  const discs = ctx.rig.contactDiscs(cards.length + 1);
  cards.forEach((c, i) => ctx.rig.setDisc(discs, i, c.x, c.z, 0.42 * c.size, 0.3, 1.8, c.yaw));

  return {
    setTime: (seconds) => {
      // A heave every few seconds: it gathers, strains up and forward, holds, and sinks back to where it was.
      const u = heavePhase(seconds);
      const heave = smooth(0.08, 0.34, u) * (1 - smooth(0.42, 0.9, u));
      const tremble = heave * 0.012 * Math.sin(seconds * 23);
      live.ox = at[0];
      live.oz = at[1];
      live.oy = ground - 1.74 + 0.12 * heave + tremble;
      live.dir = [Math.cos(yaw), -Math.sin(yaw)];
      live.surge = 0.1 * heave;
      live.pitch = -0.66 - 0.06 * heave;
      live.roll = 0.05 * Math.sin(seconds * 0.9) + 0.05 * heave * Math.sin(seconds * 2.7);
      live.shift = 0.04 * Math.sin(seconds * 0.9 - 0.6);
      live.bend = 0.04 * Math.sin(seconds * 0.6);
      live.headPitch = -0.5 - 0.14 * heave + 0.05 * Math.sin(seconds * 1.7);
      live.headYaw = 0.3 * Math.sin(seconds * 0.43) + 0.1 * Math.sin(seconds * 1.1);
      live.breath = Math.sin(seconds * 2.4);
      live.splay = 0.12 + 0.2 * heave;
      live.floor = ground + 0.07;
      live.curl[0] = 0.85 + 0.35 * heave;
      // The feet are held by the mud: they stay where they are while the trunk strains above them.
      live.feet.forEach((foot, l) => {
        const side = l < 2 ? -1 : 1;
        const fore = l % 2 === 1 ? 1 : -1;
        foot[0] = (fore > 0 ? 0.78 : -1.22) + 0.05;
        foot[1] = 0;
        foot[2] = side * 0.68;
      });
      const stood = stuck.pose(live, seconds);
      ctx.rig.setDisc(discs, cards.length, stood.x, stood.z, 1.7, 0.3, 1.7, stood.yaw);
      mud.set(heave, seconds, u);
    },
    dispose: () => {
      fineGrid.dispose();
      coarseGrid.dispose();
      for (const c of cards) c.material.dispose();
      longGrid.dispose();
      farGrid.dispose();
      hornGeometry.dispose();
      hornMaterial.dispose();
      stuck.dispose();
      fallen.dispose();
      mud.dispose();
      for (const w of stains) w.dispose();
    },
  };
}
