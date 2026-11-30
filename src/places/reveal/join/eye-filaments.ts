export const EYE_FILAMENTS_GLSL = /* glsl */ `
// Analytic vertical integral of the density envelope between a bank's base and crown.
float filamentMass(float t) {
  float sq = t * t;
  return t * (1.0 + sq * (0.2 * sq - 0.666666667));
}

vec4 eyeBank(vec2 from, vec2 lean, float camA, float floorA, float reach, float down,
             vec4 bounds, vec2 axis, vec4 shape, vec2 phase, vec2 wind, bool broken) {
  float foot = bounds.z - bounds.w;
  float crown = bounds.z + bounds.w;
  if (camA <= foot || floorA >= crown) return vec4(0.0);
  vec2 centre = bounds.xy + wind * (uLid.y + 0.65);
  mat2 axes = mat2(axis.x, -axis.y, axis.y, axis.x);
  vec2 lateral = axes * (from - centre);
  vec2 slope = axes * lean;
  vec2 sun = axes * normalize(uLidSun.xz);
  // A cheap conservative bound before the atlas lookups. Lean and shear are in the bank's own coordinates.
  vec2 d = lateral - slope * (camA - bounds.z);
  vec2 room = shape.xy * (broken ? vec2(1.32, 1.92) : vec2(1.26, 1.52)) + abs(slope) * bounds.w;
  if (any(greaterThan(abs(d), room))) return vec4(0.0);
  const int STATIONS = 4;
  float tau = 0.0;
  float through = 1.0;
  vec3 light = vec3(0.0);
  // The stations don't move with the lens. Only the visible part of each station contributes.
  for (int j = 0; j < STATIONS; j++) {
    float hi = 1.0 - float(j) * (2.0 / float(STATIONS));
    float lo = hi - 2.0 / float(STATIONS);
    float cutHi = min(hi, (camA - bounds.z) / bounds.w);
    float cutLo = max(lo, (floorA - bounds.z) / bounds.w);
    if (cutHi <= cutLo) continue;
    float height = clamp(0.5 * (hi + lo), cutLo, cutHi);
    float travel = max(camA - (bounds.z + bounds.w * height), 0.0);
    vec2 point = lateral - slope * travel;
    point.y += shape.y * (0.23 * sin(point.x * 15.0 + 7.0 * phase.x) + 0.22 * height);
    if (broken) {
      // The two lobes lean at unlike heights. Broad breaks in the support are air, not paint on the face.
      float along = point.x / shape.x;
      point.y += shape.y * (0.34 * sin(5.7 * along + 0.6) + 0.26 * height * sin(3.3 * along + 1.2));
    }
    vec2 uv = point * shape.z * vec2(0.89, 1.0) + phase + height * vec2(0.060, -0.043);
    float lod = log2(max(reach * travel * shape.z * LID_TILE, 1.0))
              + 1.6 * (1.0 - smoothstep(0.04, 0.125, travel));
    float field = textureLod(uLidMap, uv, lod + (broken ? 1.95 : 0.55)).r;
    float folds = textureLod(uLidMap, vec2(0.76 * uv.x - 0.65 * uv.y, 0.65 * uv.x + 0.76 * uv.y) * 2.35 + 0.27, lod + (broken ? 3.65 : 1.65)).g;
    // The atlas both erodes the side and leaves holes through the bank. It is not applied as a tint.
    point.y += shape.y * (0.64 * (field - 0.43) + 0.20 * (folds - 0.41));
    vec2 over = point / shape.xy;
    float body = 1.0 - dot(over, over) - 0.22 * height * height;
    float cloud = 0.69 * field + 0.31 * folds;
    float fray = smoothstep(0.22, 0.70, cloud + 0.1 * body);
    float density = smoothstep(-0.26, 0.78, body + 0.66 * (field - 0.46))
                   * mix(0.17, 1.0, fray);
    if (broken) {
      vec2 breach = (over - vec2(0.42 + 0.05 * height, 0.57)) / vec2(0.25, 0.78);
      vec2 notch = (over - vec2(0.82 - 0.06 * height, 0.28)) / vec2(0.17, 0.48);
      float gaps = smoothstep(0.27, 1.36, dot(breach, breach)) * smoothstep(0.22, 1.21, dot(notch, notch));
      float core = smoothstep(0.23, 0.7, 0.36 + body * 0.31 + 0.38 * (field - 0.43));
      density = gaps * (0.26 * density + 0.74 * core * smoothstep(-0.36, 0.49, body));
    }
    if (density <= 0.001) continue;
    float depth = bounds.w * shape.w * density * (filamentMass(cutHi) - filamentMass(cutLo)) / down;
    float litFold = textureLod(uLidMap, uv + sun * (broken ? 0.146 : 0.098), lod + (broken ? 2.15 : 1.10)).r;
    float lit = smoothstep(0.11, 0.90, 0.42 + 0.16 * height + 2.1 * (field - litFold));
    vec3 colour = mix(uLidShade * 0.64, uLidSunlit * 0.65, 0.07 + 0.40 * lit * exp(-0.58 * tau))
                * (0.83 + 0.19 * folds);
    if (broken) {
      float crown = smoothstep(-0.4, 0.9, height + 1.4 * (field - litFold));
      colour = mix(uLidShade * 0.52, uLidSunlit * 0.70, 0.09 + 0.52 * crown * exp(-0.63 * tau));
    }
    float alpha = 1.0 - exp(-depth);
    light += through * alpha * colour;
    through *= 1.0 - alpha;
    tau += depth;
  }
  return vec4(light / max(1.0 - through, 0.0001), tau);
}

vec4 eyeFilamentAt(int deck, vec2 from, vec2 lean, float camA, float floorA, float reach, float down) {
  if (deck == 1) return eyeBank(from, lean, camA, floorA, reach, down,
    vec4(0.040, 0.143, 0.825, 0.040), vec2(0.82, -0.5724),
    vec4(0.185, 0.079, 10.4, 72.0), vec2(0.19, 0.30), vec2(-0.017, -0.009), false);
  if (deck == 2) return eyeBank(from, lean, camA, floorA, reach, down,
    vec4(0.128, -0.171, 0.775, 0.036), vec2(0.59, 0.8074),
    vec4(0.223, 0.085, 9.5, 72.0), vec2(0.41, 0.12), vec2(0.004, -0.007), true);
  return eyeBank(from, lean, camA, floorA, reach, down,
    vec4(-0.255, 0.058, 0.737, 0.035), vec2(0.966, 0.2585),
    vec4(0.178, 0.103, 10.3, 86.0), vec2(0.58, 0.73), vec2(-0.012, -0.012), false);
}
`;
