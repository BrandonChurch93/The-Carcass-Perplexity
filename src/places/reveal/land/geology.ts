export const GEOLOGY_GLSL = /* glsl */ `
// Value and analytic gradient, so bedding can displace the lighting normal without screen derivatives.
vec3 rockField(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 s = f * f * (3.0 - 2.0 * f);
  vec2 ds = 6.0 * f * (1.0 - f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return vec3(mix(mix(a, b, s.x), mix(c, d, s.x), s.y), ds * vec2(mix(b - a, d - c, s.y), mix(c - a, d - b, s.x)));
}

// The field is continuous at cell boundaries: all bowls and their lips fit inside the warped cell.
vec3 collapseField(vec2 xz, float pixelKm) {
  vec2 g = mat2(0.82, -0.57, 0.57, 0.82) * xz / 41.0;
  g += 1.32 * (vec2(vnoise(g * 0.41 + 6.4), vnoise(g * 0.36 + 18.7)) - 0.5);
  vec2 id = floor(g);
  vec2 local = fract(g) - 0.5 - 0.24 * (vec2(hash12(id + 8.7), hash12(id + 15.2)) - 0.5);
  float lean = 6.28 * hash12(id + 9.1);
  vec2 axis = vec2(cos(lean), sin(lean));
  vec2 rock = vec2(dot(local, axis), dot(local, vec2(-axis.y, axis.x)) * mix(1.0, 1.7, hash12(id + 4.4)));
  float size = mix(0.075, 0.277, pow(hash12(id + 26.3), 1.85));
  float d = length(rock) - size + 0.039 * (vnoise(g * 6.6 + 11.2) - 0.5);
  float aa = clamp(pixelKm / 41.0, 0.007, 0.026);
  float occupied = step(0.26, hash12(id + 53.1));
  float floorMask = (1.0 - smoothstep(-aa, aa, d)) * occupied;
  float lipMask = (1.0 - smoothstep(0.011, 0.047, d)) * smoothstep(-0.034, 0.012, d) * occupied;
  return vec3(floorMask, lipMask, 41.0 * d);
}

void weatheredRock(vec2 xz, float pixelKm, float elevation, float broad, vec2 mapSlope, vec2 massSlope, vec2 landformSlope, float weight, float coal,
                   inout vec2 slope, inout vec3 ground) {
  vec3 facies = rockField(xz / 31.0 + 6.2);
  vec3 fault = rockField(xz / 16.0 - 4.7);
  // Bend the bedding phase locally rather than rotating the whole map around
  // its origin. Local changes in strike then stay local, even far from (0, 0).
  const vec2 strike = vec2(-0.3933, 0.9194);
  const vec2 dip = vec2(-strike.y, strike.x);
  float across = dot(xz, strike) + 5.0 * (facies.x - 0.5) + 1.8 * (fault.x - 0.5);
  vec2 acrossGrad = strike + (5.0 / 31.0) * facies.yz + (1.8 / 16.0) * fault.yz;
  float datum = 14.0 * mix(elevation, broad, 0.16) + dot(xz, dip) * 0.012 + 1.5 * fault.x;
  vec3 thickBed = rockField(vec2(across / 10.0, datum * 0.86) + vec2(27.7, -9.3));
  vec3 thinBed = rockField(vec2(across / 2.7, datum * 2.25) + vec2(8.9, 2.3));
  vec3 gravel = rockField(mat2(0.64, 0.77, -0.77, 0.64) * xz / 1.8 + 51.1);

  float roughness = smoothstep(0.025, 0.30, length(mapSlope) + 0.3 * length(massSlope));
  float crown = smoothstep(0.035, 0.15, elevation - broad) * smoothstep(0.27, 0.53, elevation);
  float slab = smoothstep(0.35, 0.66, 0.76 * facies.x + 0.24 * fault.x) * roughness;
  float fan = (1.0 - smoothstep(0.10, 0.45, roughness)) * smoothstep(-0.16, -0.01, broad - elevation) * fault.x;
  float fine = 1.0 - smoothstep(0.38, 0.94, pixelKm);
  float grit = 1.0 - smoothstep(0.28, 0.77, pixelKm);
  float ledge = smoothstep(0.49, 0.71, thickBed.x) * slab;
  float cobble = smoothstep(0.40, 0.73, gravel.x) * grit;
  float hollow = smoothstep(0.36, 0.64, 1.0 - thickBed.x) * slab;

  // Keep crests; slump the thin mapped flutings where bedrock shoulders fall into broken scree.
  float slumped = (0.13 + 0.50 * slab + 0.22 * fan) * (1.0 - 0.73 * crown) * weight;
  slope = mix(slope, 1.85 * landformSlope, slumped);
  vec2 heightGrad = 2.9 * mapSlope + 0.012 * dip + 0.094 * fault.yz;
  slope += weight * (0.24 + 0.76 * roughness) *
    (slab * (0.20 * (0.1 * acrossGrad * thickBed.y + 0.86 * heightGrad * thickBed.z) +
             0.065 * fine * (0.37 * acrossGrad * thinBed.y + 2.25 * heightGrad * thinBed.z)) +
     (0.08 + 0.20 * fan) * grit * gravel.yz);

  float wear = 0.93 + 0.21 * ledge - 0.27 * hollow + 0.20 * grit * (cobble - 0.31) + 0.15 * fine * (thinBed.x - 0.5) * slab;
  vec3 stone = mix(vec3(0.84, 0.92, 1.02), vec3(1.11, 1.04, 0.92), smoothstep(0.3, 0.72, facies.x));
  ground *= mix(vec3(1.0), wear * mix(vec3(1.0), stone, roughness), weight);

  // Talus and basalt occupy the shoulders, not the high hard fins that still catch direct light.
  float talus = (1.0 - crown) * (0.16 + 0.64 * slab + 0.20 * fan);
  ground *= mix(vec3(1.0), vec3(0.51, 0.61, 0.69), coal * talus * weight);
}
`;
