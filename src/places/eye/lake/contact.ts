export const CONTACT_GLSL = /* glsl */ `
#if EYE_LAPS && (EYE_SHINGLE || EYE_OPEN)
#if EYE_SHINGLE
vec3 contactAt(vec4 source, vec2 outwards, float radius, float footprint, float uneven) {
  if (source.z >= 0.0) {
    if (radius >= 0.58) return vec3(0.0);
    float lip = smoothstep(0.7, 1.16, source.w);
    float rise = radius - 0.156 - 0.026 * dot(outwards, vec2(0.2, 1.0)) - 0.015 * uneven;
    float band = 0.039 + 0.50 * footprint;
    float rim = 0.053 * lip * exp(-0.80 * rise * rise / (band * band)) * 0.039 / band;
    return vec3(0.0, 0.0, rim * (1.0 - smoothstep(0.42, 0.58, radius)));
  }
  float age = -1.0 - source.z;
  float character = sin(dot(source.xy + vec2(18.45, -114.4), vec2(0.61, 0.35)));
  float pace = (0.70 + 0.08 * character) * (1.0 + 0.09 * dot(outwards, vec2(0.4 - 0.3 * character, 0.7)));
  // Keep the crest and its envelope together so a bright ridge never resets inside a passing ring.
  float front = radius - pace * age;
  float q = front / (0.15 + 0.18 * age);
  if (abs(q) >= 2.7) return vec3(0.0);
  float envelope = exp(-0.64 * q * q - 0.72 * age) * (1.0 - smoothstep(1.9, 2.7, abs(q)));
  float strength = 0.074 * source.w * envelope * smoothstep(0.025, 0.16, radius) * (1.0 - smoothstep(3.2, 3.99, radius));
  float k = 7.7 + 1.8 * character;
  float resolved = 1.0 - smoothstep(0.9, 3.5, k * footprint);
  float slope = strength * sin(k * front + 1.15) * resolved;
  float width = 0.046 + 0.012 * age;
  float band = sqrt(width * width + 0.25 * footprint * footprint);
  float ridge = exp(-0.75 * front * front / (band * band)) * width / band;
  return vec3(slope, 0.5 * strength * strength * (1.0 - resolved * resolved), 1.8 * strength * ridge);
}
#else
// A negative offset carries the age since a definite strike. Its source is a fixed contact site, not the animal's current pose.
// Positive offsets are the old touch oscillators; beside the shore they only ruffle the water immediately around a leg or mouth.
vec3 contactAt(vec4 source, vec2 outwards, float radius, float footprint, float uneven) {
  bool released = source.z < 0.0;
  float seed = fract(released ? dot(source.xy, vec2(0.137, 0.373)) : source.z * 2.213);
  float bent = 0.19 * uneven * smoothstep(0.12, 1.4, radius);
  float k = mix(5.5, 10.4, seed);
  float strength;
  float phase;
  float meniscus = 0.0;
  float crestLight = 1.0;
  if (released) {
    float age = -1.0 - source.z;
    if (age <= 0.0 || age >= 2.8) return vec3(0.0);
    float omega = sqrt(9.81 * k);
    float group = 0.5 * omega / k;
    float skew = 1.0 + 0.13 * dot(outwards, vec2(0.76 - seed, 0.72));
    float q = (radius - group * age * skew + bent) / (0.14 + 0.18 * age);
    if (abs(q) > 2.7) return vec3(0.0);
    float packet = exp(-0.64 * q * q - 0.73 * age) * (1.0 - smoothstep(1.9, 2.7, abs(q)));
    float timeGate = smoothstep(0.012, 0.16, age) * (1.0 - smoothstep(1.52, 2.8, age));
    strength = 0.076 * source.w * packet * timeGate;
    phase = k * (radius + bent) - omega * age + seed * 4.2;
    // The leading ripple survives over bright wall returns without adding more surface slope.
    crestLight += 1.72 * smoothstep(-0.35, 0.72, q) / (1.0 + 0.85 * source.w);
  } else {
    if (radius >= 2.4) return vec3(0.0);
    float falloff = exp(-1.68 * radius) * (1.0 - smoothstep(1.25, 2.4, radius));
    float touches = 0.64 + 0.36 * sin(uTime * (2.0 + seed) + 6.3 * seed);
    k = 9.4 + 2.4 * seed;
    float mouth = smoothstep(0.7, 1.16, source.w);
    strength = mix(0.029, 0.066, mouth) * source.w * falloff * touches;
    phase = k * (radius + bent) - sqrt(9.81 * k) * (uTime + source.z);
    // The feeding contact curls water around the cap itself. Do not paint this on a released ring.
    float rise = radius - 0.156 - 0.033 * dot(outwards, vec2(seed - 0.5, 1.0)) - 0.015 * uneven;
    float band = 0.039 + 0.50 * footprint;
    meniscus = 0.053 * mouth * exp(-0.80 * rise * rise / (band * band)) * 0.039 / band;
  }
  strength *= smoothstep(0.025, 0.16, radius);
  float cell = k * footprint;
  float resolved = 1.0 - smoothstep(1.0, 3.5, cell);
  float crest = pow(max(cos(phase - 1.15), 0.0), 7.0) * resolved;
  return vec3(strength * sin(phase) * resolved, 0.5 * strength * strength * (1.0 - resolved * resolved), crestLight * strength * crest + meniscus);
}
#endif
#endif
`;
