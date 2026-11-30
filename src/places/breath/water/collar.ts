// The water where a wader touches it. The sheet is one level plane and cannot rise: round every leg and every mop that the waders folder
// names in `CONTACT.points` a disc of the surface is laid over the sheet and lifted. It climbs the leg in a meniscus, its rings have real
// height, and under a mop it is stirred. The disc is shaded by the sheet's own function (shaders.ts, `COLLAR`), which takes the slope of
// the height below, so every glint and every mirrored thing follows the lifted surface. At its rim the disc fades into the sheet.
//
// The height is one function of the place and the time, read by the vertex stage for the lift and by the fragment stage for the slope.
import * as THREE from 'three';
import { CONTACT_MAX } from '../waders/ripples';

/** Rows out from the middle and spokes round it. The rows crowd toward the leg, where the meniscus is a finger wide. */
const ROWS = 40;
const SPOKES = 48;

export function collarGeometry(): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  // x: 0 at the inner end to 1 at the rim, y: the angle round the source.
  const at = new Float32Array((ROWS + 1) * SPOKES * 3);
  for (let i = 0; i <= ROWS; i++) {
    for (let j = 0; j < SPOKES; j++) {
      const o = (i * SPOKES + j) * 3;
      at[o] = i / ROWS;
      at[o + 1] = (j / SPOKES) * Math.PI * 2;
      at[o + 2] = 0;
    }
  }
  const index: number[] = [];
  for (let i = 0; i < ROWS; i++) {
    for (let j = 0; j < SPOKES; j++) {
      const a = i * SPOKES + j;
      const b = i * SPOKES + ((j + 1) % SPOKES);
      // Wound to face up.
      index.push(a, b, a + SPOKES, b, b + SPOKES, a + SPOKES);
    }
  }
  const slot = new Float32Array(CONTACT_MAX);
  for (let i = 0; i < CONTACT_MAX; i++) slot[i] = i;
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setAttribute('aSlot', new THREE.InstancedBufferAttribute(slot, 1));
  g.setIndex(index);
  g.instanceCount = CONTACT_MAX;
  return g;
}

/** For both stages. `src` is the radius of the thing at the water line, how much it is in the water, how far the disc reaches and the
 *  source's own phase; `drift` is the way the water goes past it, at most 1 long. The height is never under the still level, so the disc
 *  never dips under the sheet it lies on. */
export const COLLAR_GLSL = /* glsl */ `
// The close lens resolves the capillary curve at the skin and the first, very low waves leaving it.
float feedingCollar(vec2 away, vec4 src, vec2 drift, float t) {
  float d = length(away);
  float r0 = src.x;
  float leg = 1.0 - smoothstep(0.07, 0.12, r0);
  float lee = dot(away / max(d, 1e-4), drift);
  float out0 = max(d - r0, 0.0);
  float event = 4.0 * src.y * (1.0 - src.y);
  float phi = atan(away.y, away.x + 1e-5);
  // A few millimetres of climb, slightly higher against the flow. A changing wet fraction raises a broken bead, not a flat disc.
  float crest = 0.88 + 0.12 * sin(3.0 * phi + src.w) + 0.06 * cos(5.0 * phi - 0.72 * t);
  float climb = leg * (0.0034 + 0.045 * r0) * (1.0 - 0.26 * lee) * (1.0 + 0.8 * event) * crest * exp(-out0 / (0.012 + 0.17 * r0));
  float shoulder = (out0 - (0.019 + 0.015 * event)) / 0.016;
  float bead = leg * event * 0.0065 * exp(-shoulder * shoulder) * (0.47 + 0.53 * smoothstep(-0.25, 0.8, cos(3.0 * phi + src.w)));

  // The two families leave in short groups at different speeds and are carried a little sideways by the stream.
  vec2 shifted = away - drift * (0.20 * d);
  float r = max(length(shifted) - mix(0.25 * r0, r0, leg), 0.0);
  float s0 = t - r / 0.25;
  float s1 = t - r / 0.18;
  float packet0 = smoothstep(0.12, 0.8, 0.5 + 0.5 * sin(2.6 * s0 + src.w));
  float packet1 = smoothstep(0.19, 0.86, 0.5 + 0.5 * cos(3.35 * s1 + 1.6 * src.w));
  float side0 = (0.3 + 0.7 * smoothstep(-0.68, 0.6, sin(2.0 * phi + src.w + 2.0 * r))) * (0.8 + 0.2 * lee);
  float side1 = 0.24 + 0.76 * smoothstep(-0.47, 0.65, sin(3.0 * phi - 2.3 * src.w - 1.9 * r));
  float life = smoothstep(0.008, mix(0.08, 0.044, leg), r) * (1.0 - smoothstep(0.15 * src.z, 0.78 * src.z, d));
  float ring0 = 0.0028 * side0 * packet0 * (1.0 + cos(30.0 * r - 12.6 * t + src.w));
  float ring1 = 0.0018 * side1 * packet1 * (1.0 + cos(49.0 * r - 17.2 * t + 2.3 * src.w));
  // Under a tuft the strands stir a close chop. The separate falling drops already draw into the ripple picture.
  float worked = (1.0 - leg) * (1.0 - smoothstep(0.65 * r0, 1.68 * r0, d));
  float chop = worked * 0.0038 * (1.0 + sin(43.0 * away.x + 8.2 * t + src.w) * sin(39.0 * away.y - 7.2 * t));
  return src.y * (climb + bead + life * (ring0 + ring1) + chop);
}

float collarHeight(vec2 away, vec4 src, vec2 drift, float t, float closeView) {
  if (closeView > 0.5) return feedingCollar(away, src, drift, t);
  float r0 = src.x;
  float reach = src.z;
  float d = length(away);
  vec2 dir = away / max(d, 1e-4);
  // A leg is a thumb thick, a mop a bunch a forearm across: no water climbs a mop, it is worked into a chop.
  float leg = 1.0 - smoothstep(0.07, 0.12, r0);
  float lee = dot(dir, drift);
  // The meniscus: a finger high on the side the stream comes from, half that in the lee, gone a hand out.
  float out0 = max(d - r0, 0.0);
  // While the foot goes in or comes out (the amount is between none and all) the water is thrown up round it: a crown, for those frames only.
  float event = 4.0 * src.y * (1.0 - src.y);
  float climb = leg * (0.02 + 0.2 * r0) * (1.0 - 0.5 * lee) * exp(-out0 / (0.016 + 0.6 * r0)) * (1.0 + 2.5 * event);
  climb += leg * event * 0.03 * exp(-abs(out0 - 0.07) / 0.03) * (0.6 + 0.4 * sin(5.0 * atan(dir.y, dir.x) + src.w));
  // The rings. The older a ring the further the stream and the wind have carried its middle, so the rings are not round the leg but
  // crowd upstream of it and open out in the lee. The long ones outrun the short ones.
  vec2 from = away - drift * (0.22 * d);
  float e = length(from);
  float out1 = max(e - mix(0.3 * r0, r0, leg), 0.0);
  float fade = (1.0 - smoothstep(0.5 * reach, 0.94 * reach, d)) / (1.0 + 0.8 * out1);
  float turn = 31.0 * out1 - 5.5 * out1 * out1 / reach - 11.0 * t + src.w;
  // They leave in packets of two or three with nearly still water between, and no ring is whole.
  float packet = 0.22 + 0.78 * smoothstep(0.2, 0.8, 0.5 + 0.5 * sin(5.0 * out1 - 2.2 * t + 1.7 * src.w));
  float round_ = atan(from.y, from.x);
  float part = 0.55 + 0.45 * sin(2.0 * round_ + 2.3 * src.w + 5.0 * out1) * sin(3.0 * round_ - 1.1 * src.w + 0.5 * t);
  float ring = 0.02 * fade * packet * part * (1.0 + cos(turn));
  // Under a mop and close round it the strands work the water: a short steep chop that goes nowhere.
  float chop = (1.0 - leg) * (1.0 - smoothstep(0.7 * r0, 1.7 * r0, d)) * 0.004 * (2.0 + sin(47.0 * away.x + 9.0 * t + src.w) * sin(41.0 * away.y - 7.5 * t) + sin(29.0 * (away.x + away.y) - 11.0 * t + 2.0 * src.w));
  // The strands of a mop dab at the water, each in its own time: small quick rings from several places under it that cross each other.
  float dabs = 0.0;
  if (leg < 0.5) {
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      vec2 at = 0.9 * r0 * vec2(cos(2.1 * fi + src.w), sin(2.1 * fi + 1.3 * src.w));
      float q = length(away - at - drift * (0.1 * d));
      float beat = 0.5 + 0.5 * sin(t * (1.9 + 0.7 * fi) + 2.0 * fi + src.w);
      dabs += beat * exp(-q / 0.45) * (1.0 + cos(44.0 * q - (13.0 + 2.0 * fi) * t + 2.4 * fi));
    }
    dabs *= 0.012 * (1.0 - smoothstep(0.5 * reach, 0.94 * reach, d));
  }
  return src.y * (climb + ring + chop + dabs);
}`;

export const COLLAR_VERTEX = /* glsl */ `
attribute float aSlot;
uniform vec4 uContact[${CONTACT_MAX}];
uniform float uSea;
uniform float uTime;
uniform float uContactClose;
uniform vec2 uWind;
uniform sampler2D tLines;
uniform vec4 uFlowRect;
varying vec3 vWorld;
varying vec2 vAway;
varying vec4 vSrc;
varying vec2 vDrift;
varying float vFade;
${COLLAR_GLSL}
void main() {
  vec4 c = uContact[int(aSlot + 0.5)];
  float far = distance(cameraPosition, vec3(c.x, uSea, c.y));
  // A disc far off is a few pixels of what the ring picture already draws there.
  float near = 1.0 - smoothstep(38.0, 55.0, far);
  if (c.w <= 0.002 || near <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vWorld = vec3(0.0);
    vAway = vec2(0.0);
    vSrc = vec4(0.0);
    vDrift = vec2(0.0);
    vFade = 0.0;
    return;
  }
  float r0 = c.z;
  float leg = 1.0 - smoothstep(0.07, 0.12, r0);
  float reach = uContactClose > 0.5 ? mix(1.44, 0.97, leg) : mix(2.0, 1.5, leg);
  // The disc begins inside the leg, where the leg hides it; under a mop it is whole.
  float inner = 0.5 * r0 * leg;
  float d = inner + (reach - inner) * pow(position.x, 1.6);
  vec2 away = d * vec2(cos(position.y), sin(position.y));
  vec2 vel = textureLod(tLines, (c.xy - uFlowRect.xy) * uFlowRect.zw, 0.0).gb + 0.1 * uWind;
  vDrift = vel / max(length(vel), 0.22);
  vSrc = vec4(r0, c.w * near, reach, 3.7 * c.x + 2.9 * c.y);
  vAway = away;
  vFade = (1.0 - smoothstep(0.6 * reach, 0.97 * reach, d)) * near;
  vWorld = vec3(c.x + away.x, uSea + collarHeight(away, vSrc, vDrift, uTime, uContactClose), c.y + away.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;
