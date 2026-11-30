// Condensation torn off the third tip by the flash. The air pass already owns the sampled terrain depth and the 3D noise.
import * as THREE from 'three';
import type { Context } from '../shared/context';

interface Contact {
  at: { value: THREE.Vector4 };
  age: { value: number };
}
const states = new WeakMap<Context, Contact>();

export function closeContact(ctx: Context): Contact {
  const held = states.get(ctx);
  if (held) return held;
  const next = { at: { value: new THREE.Vector4() }, age: { value: 0 } };
  states.set(ctx, next);
  return next;
}

export const CONTACT_GLSL = /* glsl */ `
#if PLATE == 1
uniform vec4 uCloseContact;
uniform float uCloseContactAge;

vec3 impactBasis(vec3 v, vec2 downwind, vec2 crosswind) {
  return vec3(dot(v.xz, downwind), v.y, dot(v.xz, crosswind));
}

// Rays walk only the short chord that can hold condensate; the near rim stops the walk at its own depth.
vec4 contactFume(vec3 ro, vec3 rd, float far) {
  float age = clamp(uCloseContactAge, 0.0, 0.26);
  vec2 downwind = normalize(uWind.xz);
  vec2 crosswind = vec2(-downwind.y, downwind.x);
  vec3 advect = vec3(7.4 + 43.0 * age, 3.6 + 19.0 * age, 0.0);
  vec3 size = vec3(12.0 + 23.0 * age, 7.2 + 11.0 * age, 7.8 + 10.0 * age);
  vec3 o = (impactBasis(ro - uCloseContact.xyz, downwind, crosswind) - advect) / size;
  vec3 d = impactBasis(rd, downwind, crosswind) / size;
  float invD = 1.0 / max(dot(d, d), 1e-6);
  float center = -dot(o, d) * invD;
  vec3 q0 = o + d * center;
  float room = 1.0 - dot(q0, q0);
  if (room <= 0.0) return vec4(0.0);
  float halfChord = sqrt(room * invD);
  float near_ = max(center - halfChord, 0.0);
  float end_ = min(center + halfChord, far);
  if (end_ <= near_) return vec4(0.0);
  float step_ = (end_ - near_) / 12.0;
  float trans = 1.0;
  vec3 light = vec3(0.0);
  vec3 origin = -advect / size;
  vec3 flow = vec3(0.61 - 0.35 * age, 0.17 - 0.41 * age, 0.79);
  vec3 f = vec3(0.76, 0.60, 0.67);
  for (int i = 0; i < 12; i++) {
    vec3 q = q0 + d * (near_ - center + (float(i) + 0.5) * step_);
    float r2 = dot(q, q);
    vec3 uv = q * f + flow;
    vec4 base = noise(uv);
    vec3 curl = vec3(base.g, base.a, base.b) - 0.5;
    vec4 fold = noise(2.05 * uv + curl * 0.22 + vec3(0.25, -0.09 - age * 0.55, 0.46));
    float matter = base.r + 0.27 * (fold.b - 0.49) + 0.23 * (1.0 - r2) - 0.5;
    float ragged = smoothstep(-0.04, 0.27, matter) * (1.0 - smoothstep(0.49, 1.0, r2));
    if (ragged < 1e-4) continue;
    float alpha = 1.0 - exp(-0.60 * step_ * ragged * smoothstep(0.0, 0.044, uCloseContactAge));
    vec3 toward = (origin - q) * size;
    float reach = dot(toward, toward);
    vec3 sampleLight = uv + (toward * inversesqrt(max(reach, 0.1))) * (2.4 * f / size);
    float shadow = smoothstep(0.33, 0.75, noise(sampleLight).r);
    float beam = (0.29 + 0.71 / (1.0 + reach * 0.028)) * exp(-1.23 * shadow);
    vec3 tone = vec3(0.028, 0.032, 0.047) + vec3(1.25, 1.08, 1.58) * (uCloseContact.w * beam);
    light += trans * alpha * tone;
    trans *= 1.0 - alpha;
  }
  return vec4(light, 1.0 - trans);
}
#endif
`;
