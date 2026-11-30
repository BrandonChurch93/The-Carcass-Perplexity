import * as THREE from 'three';

const EMISSIONS = [
  { x: -13, z: 22, born: -29.6, wavelength: 59, heightSlope: 0.015, phase: 0.6 },
  { x: 8, z: 43, born: -21.7, wavelength: 66, heightSlope: 0.021, phase: 0.1 },
  { x: -2, z: 39, born: -11.0, wavelength: 49, heightSlope: 0.014, phase: 1.7 },
  { x: 3, z: 41, born: 0.45, wavelength: 23, heightSlope: 0.013, phase: 0.7 },
] as const;

export function createSeep() {
  const pulses = EMISSIONS.map((e) => {
    const k = 2 * Math.PI / e.wavelength;
    const omega = Math.sqrt(9.81 * k);
    return { ...e, omega, k, groupSpeed: 0.5 * omega / k, shell: new THREE.Vector4(), field: new THREE.Vector4() };
  });
  return {
    uniforms: {
      uSeepShell: { value: pulses.map((p) => p.shell) },
      uSeepField: { value: pulses.map((p) => p.field) },
    },
    setTime: (t: number) => {
      for (const p of pulses) {
        const age = Math.max(0, t - p.born);
        const onset = Math.min(1, age / 1.1);
        const radius = p.groupSpeed * age;
        const width = 0.27 * p.wavelength + 0.44 * age;
        const strength = p.heightSlope * onset * onset * Math.exp(-age / 67);
        p.shell.set(p.x, p.z, radius, (p.k * radius - p.omega * age + p.phase) % (2 * Math.PI));
        p.field.set(p.k, 1 / width, strength, p.phase);
      }
    },
  };
}

export const SEEP_GLSL = /* glsl */ `
#if EYE_OPEN
uniform vec4 uSeepShell[${EMISSIONS.length}];
uniform vec4 uSeepField[${EMISSIONS.length}];

vec3 seepAt(vec2 xz, vec2 fx, vec2 fy, vec2 towardEye) {
  float fromCentre = length(xz);
  if (fromCentre > 245.0) return vec3(0.0);
  vec3 wave = vec3(0.0);
  for (int i = 0; i < ${EMISSIONS.length}; i++) {
    vec4 shell = uSeepShell[i];
    vec4 field = uSeepField[i];
    vec2 d = xz - shell.xy;
    float r = length(d);
    float q = r - shell.z;
    if (abs(q) > 2.5 / field.y + 7.1 || field.z <= 0.0) continue;
    vec2 dir = d / max(r, 0.01);
    // Different sectors pass over different ground. The packet and the crests within it travel at their own speeds.
    vec2 axis = vec2(cos(field.w), sin(field.w));
    float bearing = dot(dir, axis);
    float across = dir.x * axis.y - dir.y * axis.x;
    q += 4.3 * (2.0 * bearing * bearing - 1.0) + 2.8 * across;
    float spread = q * field.y;
    float envelope = exp(-0.5 * spread * spread) * (1.0 - smoothstep(1.9, 2.5, abs(spread)));
    float phase = field.x * q + shell.w;
    float lean = sin(phase) + spread * field.y / field.x * cos(phase);
    float footprint = field.x * max(abs(dot(dir, fx)), abs(dot(dir, fy)));
    float resolved = 1.0 - smoothstep(1.3, 3.8, footprint);
    float broken = 0.48 + 0.52 * smoothstep(-0.82, 0.32, bearing + 0.28 * across);
    float amp = field.z * envelope * broken * smoothstep(0.0, 15.0, r) * inversesqrt(1.0 + r / 55.0);
    wave.xy += dir * (amp * lean * resolved);
    // A narrow face catches the overhead light. Integrate that lobe over the pixel rather than making a subpixel white stroke.
    float pixel = 1.0 + 2.0 * footprint * footprint;
    float glint = pow(max(cos(phase - 1.08), 0.0), max(1.6, 15.0 / pixel)) * inversesqrt(pixel);
    float toward = 0.45 + 0.55 * smoothstep(-0.75, 0.8, dot(towardEye, dir));
    wave.z += amp * glint * toward;
  }
  return wave * (1.0 - smoothstep(205.0, 244.0, fromCentre));
}
#endif
`;
