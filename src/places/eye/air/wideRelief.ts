export const WIDE_RELIEF_GLSL = /* glsl */ `
#if EYE_WIDE_WEATHER
uniform float uWideKeyHeight;

float rockRelief(vec2 uv) {
  if (uv.x <= 0.128 || uv.x >= 0.733 || uv.y <= 0.516 || uv.y >= 0.657) return 0.0;
  float base = smoothstep(0.516, 0.534, uv.y);
  // The distance ramp follows the ray survey at the key. The deep north recess sits behind the west wall and east talus.
  float flank = smoothstep(0.128, 0.20, uv.x) * (1.0 - smoothstep(0.652, 0.733, uv.x));
  float toNorth = (uv.x - 0.442) / 0.144;
  float north = exp(-toNorth * toNorth);
  // Let the moving relief end on the cliff's upper beds. A single level cutoff would make the lower rock slide as a strip.
  float gully = (uv.x - 0.340) / 0.071;
  float crown = 0.591 + 0.020 * north - 0.017 * exp(-gully * gully) + 0.010 * smoothstep(0.550, 0.670, uv.x);
  float rim = 1.0 - smoothstep(crown - 0.008, crown + 0.037, uv.y);
  float west = 1.0 - smoothstep(0.44, 0.72, uv.x);
  float metres = (165.0 + 159.0 * west + 135.0 * north) * flank * rim;
  // The scree and its lower ledge do not sit as far back as the face above them.
  float talusWidth = 0.034 + 0.28 * max(0.0, 0.635 - uv.y);
  float talus = (1.0 - smoothstep(0.599, 0.635, uv.y))
    * (1.0 - smoothstep(0.43, 1.0, abs(uv.x - 0.615 + 0.29 * (uv.y - 0.58)) / talusWidth));
  float toLedge = (uv.y - 0.537 - 0.014 * (uv.x - 0.40)) / 0.015;
  float ledge = exp(-toLedge * toLedge)
    * smoothstep(0.23, 0.32, uv.x) * (1.0 - smoothstep(0.42, 0.54, uv.x));
  return -base * max(0.0, metres - 79.0 * talus - 85.0 * ledge);
}

float rockRay(vec3 ro, vec3 rd, float depth) {
  vec2 o = ro.xz - uPlateAt.xz;
  float a = max(dot(rd.xz, rd.xz), 1e-6);
  float b = dot(o, rd.xz);
  float r = uPlateAt.w - depth;
  return (-b + sqrt(max(b * b - a * (dot(o, o) - r * r), 0.0))) / a;
}

vec2 rockUv(vec3 onRock, float depth, vec2 look, vec2 tangent) {
  vec2 xz = onRock.xz - uPlateAt.xz;
  float forward = max(dot(xz, look), 0.001);
  // Project toward the approved lens, with the plate scaled along its rays rather than along the ground.
  float h = onRock.y - uPlateAt.y - depth * (uWideKeyHeight - uPlateAt.y) / uPlateAt.w;
  return vec2(0.5 + 0.5 * dot(xz, tangent) / (forward * uPlateLens.y), uPlateLens.w + 0.5 * h / (forward * uPlateLens.z));
}

vec2 wideRock(vec3 ro, vec3 rd, vec2 uv, out float depth) {
  depth = rockRelief(uv);
  // Relief stops before the rim, the foot and the overhanging cave. At the key lens nothing in the approved plate shifts.
  if (abs(depth) <= 1e-4 || length(ro - vec3(uPlateAt.x, uWideKeyHeight, uPlateAt.z)) < 1e-4) return uv;
  vec2 look = vec2(sin(uPlateLens.x), -cos(uPlateLens.x));
  vec2 tangent = vec2(-look.y, look.x);
  vec2 first = rockUv(ro + rd * rockRay(ro, rd, depth), depth, look, tangent);
  depth = rockRelief(first);
  return rockUv(ro + rd * rockRay(ro, rd, depth), depth, look, tangent);
}

vec3 wideWallAir(vec3 wall, vec2 uv, float depth, vec3 rd) {
  if (depth >= -82.0 || uv.y <= 0.531 || uv.y >= 0.650) return wall;
  float cliff = smoothstep(0.531, 0.557, uv.y) * (1.0 - smoothstep(0.612, 0.632, uv.y));
  float spread = smoothstep(0.18, 0.26, uv.x) * (1.0 - smoothstep(0.635, 0.719, uv.x));
  float shade = 1.0 - smoothstep(0.043, 0.21, (wall.r - wall.b) / max(wall.r + wall.b, 1e-3));
  float rear = 1.0 - exp(-0.00026 * max(0.0, -depth - 82.0));
  vec3 pale = 0.47 * skyRadiance(normalize(vec3(rd.x, 0.10, rd.z))) * vec3(0.83, 0.94, 1.10);
  return mix(wall, pale, rear * (0.54 + 0.46 * shade) * cliff * spread);
}
#endif`;
