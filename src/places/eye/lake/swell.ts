// Surface displacement and slopes for the climb, shared by the mesh and its reflection.
export const SWELL_PROFILE_GLSL = /* glsl */ `
#if EYE_WAKE || defined(EYE_WATER_MESH)
uniform float uSwellProfile;

// Value noise and its tangent, measured over a unit cell. Both agree across cell borders.
vec3 swellField(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  vec2 e = f * f * (3.0 - 2.0 * f);
  vec2 de = 6.0 * f * (1.0 - f);
  float a = domeHash(cell);
  float b = domeHash(cell + vec2(1.0, 0.0)) - a;
  float c = domeHash(cell + vec2(0.0, 1.0)) - a;
  float d = domeHash(cell + 1.0) - a - b - c;
  return vec3(a + b * e.x + c * e.y + d * e.x * e.y, de * (vec2(b, c) + d * e.yx));
}

// One crest envelope and its spatial derivative. Each overlaps its neighbour rather than forming an isolated patch.
vec3 swellLobe(vec2 p, vec2 at, vec2 axis, vec2 extent) {
  vec2 across = vec2(-axis.y, axis.x);
  vec2 q = p - at;
  vec2 uv = vec2(dot(q, axis), dot(q, across)) / extent;
  float k = max(1.0 - dot(uv, uv), 0.0);
  vec2 grad = -4.0 * k * (uv.x * axis / extent.x + uv.y * across / extent.y);
  return vec3(k * k, grad);
}

// x holds metres of surface, yz its tilt. Crest patches are carried out with the fall, not painted onto the dome.
vec3 swellProfile(vec2 p, out float crest) {
  float t = uDome.z;
  float r = length(p);
  crest = 0.0;
  if (r >= 84.0) return vec3(0.0);
  float stood = smoothstep(1.5, 4.2, uDome.x);
  vec3 low = swellLobe(p, vec2(0.0), vec2(1.0, 0.0), vec2(60.0));
  if (uDome.x <= 0.95) return uDome.x * low;
  vec3 east = swellLobe(p, vec2(16.0, -11.0) + vec2(2.7, 1.5) * sin(1.08 * t), vec2(0.90, 0.436), vec2(52.0, 34.0));
  vec3 west = swellLobe(p, vec2(-20.0, 7.0) + vec2(1.8, -2.5) * sin(1.27 * t + 2.0), vec2(0.94, -0.341), vec2(47.0, 31.0));
  vec3 tail = swellLobe(p, vec2(18.0, 22.0) + vec2(-1.6, 1.8) * sin(0.96 * t + 3.1), vec2(0.71, 0.704), vec2(44.0, 29.0));
  vec3 raised = 0.17 * low + (0.49 + 0.10 * sin(t * 1.41)) * east + (0.47 + 0.085 * sin(t * 1.57 + 2.6)) * west + (0.27 + 0.065 * sin(t * 1.20 - 0.7)) * tail;
  vec3 bed = uDome.x * mix(low, raised, stood);
  vec3 local = swellField((p - vec2(1.44, 0.67) * (1.0 + sin(0.72 * t))) / 7.6 + vec2(16.0, 57.0));
  vec2 a = vec2(0.23, 0.28);
  vec2 b = vec2(-0.20, 0.35);
  float grain = local.x - 0.5;
  float phaseA = dot(p, a) - t * 2.22 + 3.2 * grain;
  float phaseB = dot(p, b) - t * 1.51 - 2.3 * grain;
  float rollA = 0.78 * exp(1.82 * (cos(phaseA) - 1.0));
  float rollB = 0.56 * exp(1.46 * (cos(phaseB) - 1.0));
  // The two fronts lose height at different rates. The low folds persist in scattered sections after the high crest gives way.
  float drainA = clamp((uDome.x - 2.75 + 0.95 * grain) / 2.55, 0.0, 1.0);
  float drainB = clamp((uDome.x - 1.38 - 0.83 * grain) / 3.02, 0.0, 1.0);
  float ageA = drainA * drainA * (3.0 - 2.0 * drainA);
  float ageB = drainB * drainB * (3.0 - 2.0 * drainB);
  vec2 ageAG = (6.0 * 0.95 / (2.55 * 7.6)) * drainA * (1.0 - drainA) * local.yz;
  vec2 ageBG = (-6.0 * 0.83 / (3.02 * 7.6)) * drainB * (1.0 - drainB) * local.yz;
  float roll = rollA * ageA + rollB * ageB;
  vec2 rollG = rollA * (ageAG - ageA * 1.82 * sin(phaseA) * (a + (3.2 / 7.6) * local.yz))
    + rollB * (ageBG - ageB * 1.46 * sin(phaseB) * (b - (2.3 / 7.6) * local.yz));
  float gate = smoothstep(0.24, 0.66, local.x);
  float z = clamp((local.x - 0.24) / 0.42, 0.0, 1.0);
  vec2 gateG = (6.0 / (0.42 * 7.6)) * z * (1.0 - z) * local.yz;
  vec3 fine = vec3(roll * gate, gate * rollG + roll * gateG);
  crest = raised.x * fine.x;
  return bed + 1.26 * vec3(raised.x * fine.x, raised.yz * fine.x + raised.x * fine.yz);
}
#endif
`;
