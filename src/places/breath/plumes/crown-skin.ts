export const CROWN_SKIN = /* glsl */ `
void crownSkin(vec3 q, inout vec3 n, inout vec3 albedo, inout float occ, out float glaze) {
  vec3 dx = dFdx(q);
  vec3 dy = dFdy(q);
  float resolution = max(length(dx), length(dy));
  float weight = 1.0 - smoothstep(0.16, 0.38, length(q));
  // In the forks a material line crosses the join instead of changing UV at the next stalk.
  float along = q.y + 0.41 * length(q.xz);
  float across = q.x + 0.63 * q.z;
  float knots = vnoise(vec2(across * 26.0, along * 24.0));
  vec2 flow = vec2(across + (0.015 + 0.025 * q.y) * (knots - 0.5), along);
  float fibre = vnoise(flow * vec2(156.0, 13.0));
  float lanes = vnoise(flow * vec2(68.0, 7.0) + vec2(14.0, 29.0));
  float usable = 1.0 - smoothstep(0.0032, 0.016, resolution);
  float ridges = mix(0.5, 0.65 * fibre + 0.35 * lanes, usable);
  float height = (0.00225 * ridges + 0.0014 * knots) * weight;
  vec3 sx = cross(dy, n);
  vec3 sy = cross(n, dx);
  float det = dot(dx, sx);
  vec3 bump = sx * dFdx(height) + sy * dFdy(height);
  n = normalize(n - bump * (sign(det) / max(1e-9, abs(det))));
  float back = smoothstep(0.24, 0.81, ridges);
  vec3 tissue = mix(vec3(0.067, 0.021, 0.026), vec3(0.265, 0.11, 0.089), back * (0.44 + 0.56 * knots));
  albedo = mix(albedo, tissue, 0.88 * weight);
  occ = mix(occ, (0.58 + 0.4 * back) * (0.55 + 0.45 * smoothstep(0.015, 0.27, length(q))), 0.57 * weight);
  glaze = weight * smoothstep(0.37, 0.76, 0.64 * lanes + 0.36 * ridges);
}`;
