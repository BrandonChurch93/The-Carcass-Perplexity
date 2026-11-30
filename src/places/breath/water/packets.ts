// A resolved packet carries its crests at phase speed and its envelope at group speed.
// Slope, curvature and height come from the same crest, not separate moving textures.
export const PACKETS_GLSL = /* glsl */ `
vec4 windPacket(vec2 p, vec2 axis, vec2 drift, vec2 dx, vec2 dy,
                float wavelength, float strength, float start, float shoal) {
  vec2 across = vec2(-axis.y, axis.x);
  float cycles = max(abs(dot(dx, axis)), abs(dot(dy, axis))) / wavelength;
  float shown = 1.0 - smoothstep(0.22, 0.51, cycles);
  if (shown <= 0.0) return vec4(0.0);
  float k = 6.2831853 / wavelength;
  float omega = sqrt(9.81 * k);
  vec2 advected = p - drift * uTime;
  float bearing = dot(advected, axis);
  float travel = bearing - 0.5 * omega / k * uTime;
  float transverse = dot(advected, across);
  float envelope = vnoise(vec2(travel * 0.23, transverse * 0.55) + vec2(start, 0.83 * start));
  float crossing = vnoise(vec2(bearing * 0.13, transverse * 0.41) + vec2(0.73 * start, 1.27 * start));
  float lift = shown * strength * mix(0.09, 1.0, smoothstep(0.19, 0.78, envelope));
  float phase = k * bearing - omega * uTime + start + shoal + 3.8 * (crossing - 0.5) + 1.2 * (envelope - 0.5);
  float rise = sin(phase);
  float peaked = 0.09 * cos(2.0 * phase);
  float tilt = cos(phase) + 0.18 * sin(2.0 * phase);
  return vec4(axis * (lift * tilt), k * lift * (rise - 4.0 * peaked), (rise - peaked) * lift / k);
}`;
