export const WIDE_CIRRUS_GLSL = /* glsl */ `
#if EYE_WIDE_WEATHER
const vec2 CIRRUS_RIGHT = vec2(0.95106, 0.30902);
const vec2 CIRRUS_DEPTH = vec2(0.30902, -0.95106);

vec4 bareShore(vec4 at) {
  float metres = 2.0 * uPlateLens.z * uPlateAt.w * cos(at.z);
  float height = (at.y - uPlateLens.w) * metres;
  float edge = smoothstep(-2.0, 1.4, height) * (1.0 - smoothstep(2.0, 29.0, height));
  // Recover the foot of the rock from just above the baked haze. The old mirror stays on its original projection.
  at.y += edge * (5.8 + 3.5 * exp(-pow((at.z + 0.19) / 0.35, 2.0))) / metres;
  return at;
}

vec2 highFibre(vec3 ro, vec3 rd, vec3 centre, vec2 size, float drift, float seed) {
  vec2 at = ro.xz + rd.xz * ((centre.y - ro.y) / rd.y) - centre.xz;
  vec2 q = vec2(dot(at, CIRRUS_RIGHT) - drift * (uTime - 1.783), dot(at, CIRRUS_DEPTH)) / size;
  if (abs(q.x) > 1.0 || abs(q.y) > 2.2) return vec2(0.0);
  vec4 form = textureLod(tMistNoise, vec3(0.22 + 0.37 * q.x, seed + 0.15 * q.x, 0.18 + uTime * 0.042), 0.0);
  float crosswind = q.y - 0.19 * q.x + 0.36 * q.x * q.x - 0.83 * (form.g - 0.5);
  float width = 0.34 + 0.55 * form.a;
  vec4 fibres = textureLod(tMistNoise, vec3(0.59 + 0.71 * q.x, 0.31 + crosswind * 0.31, seed + uTime * 0.064), 0.0);
  float trace = exp(-2.8 * crosswind * crosswind / (width * width)) * (1.0 - smoothstep(0.12, 1.0, abs(q.x)));
  trace *= smoothstep(0.29, 0.69, 0.61 * fibres.g + 0.39 * form.r + 0.14 * crosswind);
  return vec2(trace, trace * smoothstep(-0.35, 0.38, crosswind + 0.22 * (fibres.b - 0.5)));
}

vec3 wideCirrus(vec3 ro, vec3 rd, vec3 sky) {
  if (rd.y < 0.102 || rd.y > 0.16 || rd.x < 0.31 || rd.x > 0.62) return sky;
  vec2 front = highFibre(ro, rd, vec3(1861.0, 653.0, -3213.0), vec2(385.0, 122.0), 11.0, 0.28);
  vec2 rear = highFibre(ro, rd, vec3(2414.0, 850.0, -4993.0), vec2(345.0, 137.0), 6.5, 0.81);
  vec2 cloud = front + 0.35 * rear;
  // The high ice catches the sun below it; the back of each strand is still close to the colour of the evening sky.
  return sky * (1.0 - 0.065 * cloud.x) + vec3(0.64, 0.56, 0.50) * (0.62 * cloud.x + 0.74 * cloud.y);
}
#endif`;

export const WIDE_MIST_GLSL = /* glsl */ `
#if EYE_WIDE_WEATHER
vec4 wideMist(vec3 ro, vec3 rd, float far, vec3 shore, vec3 quad, float jitter, vec3 low, float toSun) {
  if (uMist <= 0.0) return vec4(0.0, 0.0, 0.0, 1.0);
  float inner = shore.z - 345.0;
  float nearT = quad.z < inner * inner
    ? (-quad.y + sqrt(max(quad.y * quad.y - quad.x * (quad.z - inner * inner), 0.0))) / quad.x
    : 0.0;
  float ry = abs(rd.y) < 1e-5 ? 1e-5 : rd.y;
  float atWater = -ro.y / ry;
  float atCeiling = (43.0 - ro.y) / ry;
  float t0 = max(max(min(atWater, atCeiling), nearT), 0.0);
  float t1 = min(max(atWater, atCeiling), far);
  if (t1 <= t0) return vec4(0.0, 0.0, 0.0, 1.0);

  const int slices = 7;
  float stride = (t1 - t0) / float(slices);
  vec2 across = vec2(cos(uPlateLens.x), sin(uPlateLens.x));
  vec3 cool = mistSkyLight(low) * vec3(0.88, 0.96, 1.10);
  vec3 sum = vec3(0.0);
  float through = 1.0;
  for (int i = 0; i < slices; i++) {
    vec3 p = ro + rd * (t0 + (float(i) + jitter) * stride);
    vec2 q = p.xz - shore.xy;
    float lay = shore.z - length(q);
    float along = dot(q, across);
    vec4 bank = textureLod(tMistNoise, vec3(0.29 + along / 930.0, 0.23 + lay / 680.0, 0.34 + uTime * 0.027), 0.0);
    float pools = smoothstep(0.38, 0.71, 0.66 * bank.a + 0.34 * bank.r);
    float lift = 3.8 * sin(11.0 * bank.g + along * 0.008 + uTime * (0.72 + 0.42 * bank.r));
    vec4 eddy = textureLod(tMistNoise, vec3(along / 280.0 + p.y * (bank.g - 0.46) * 0.019, (p.y - lift) / 53.0, lay / 465.0 + 0.16 + uTime * 0.024), 0.0);

    // A bank gathers against the cut rock. Detached curls form separately out over the lake and roll as they rise, rather than dragging the bank across the shore.
    float cliff = 1.0 - smoothstep(45.0, 182.0, lay);
    float lake = smoothstep(66.0, 153.0, lay) * (1.0 - smoothstep(193.0, 344.0, lay));
    float top = 5.4 + 9.2 * bank.r + 8.5 * pools + 0.4 * lift;
    float bed = cliff * (0.007 + 0.16 * pools) * (1.0 - smoothstep(0.4, top, p.y));
    float torn = smoothstep(0.40, 0.68, 0.57 * eddy.g + 0.43 * eddy.r);
    float lower = exp(-p.y / (2.5 + 5.6 * bank.r));
    float left = 1.0 - smoothstep(-470.0, 210.0, along);
    float curlY = 4.8 + (18.0 + 7.0 * left) * eddy.a + lift;
    float curl = exp(-abs(p.y - curlY) / (2.25 + 3.0 * bank.g));
    float feeder = exp(-pow((along + 350.0 + 0.48 * lay) / 215.0, 2.0));
    float spur = exp(-pow((along - 182.0 - 0.29 * lay) / 156.0, 2.0));
    float wisp = lake * pools * torn * (0.94 * curl + 0.20 * lower) * (0.20 + 0.81 * feeder + 0.57 * spur);
    float plume = cliff * pools * torn * (0.48 * lower + 1.20 * curl * (1.0 - smoothstep(24.0, 40.0, p.y)));
    float density = bed + (wisp + plume) * (0.60 + 0.68 * left);
    if (density < 0.002) continue;

    float sun = mistSun(p + 19.0 * uSunDir) * (0.33 + 0.67 * left);
    float rim = 0.56 + 0.44 * smoothstep(-3.0, 6.0, p.y - curlY);
    float a = 1.0 - exp(-density * stride * 0.0095);
    vec3 lit = cool * (0.56 + 0.37 * rim) * (1.0 - 0.19 * pools * cliff)
      + uSunColour * (0.067 * sun * rim * (0.78 + 0.55 * toSun * toSun));
    sum += through * a * lit;
    through *= 1.0 - a;
  }
  return vec4(sum, through);
}
#endif`;
