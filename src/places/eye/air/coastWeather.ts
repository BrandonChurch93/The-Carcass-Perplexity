export const COAST_MIST_GLSL = /* glsl */ `
#if EYE_COAST_WEATHER
const float COAST_REACH = 169.0;
const float COAST_TOP = 31.0;
const float COAST_SCALE = 1.55;

vec4 coastMist(vec3 ro, vec3 rd, float t0, float t1, vec3 shore, float jitter, vec3 low, float toSun) {
  if (uMist * uThin <= 0.0) return vec4(0.0, 0.0, 0.0, 1.0);
  float ry = abs(rd.y) < 1e-5 ? 1e-5 : rd.y;
  float sea = -ro.y / ry;
  float roof = (COAST_TOP - ro.y) / ry;
  t0 = max(t0, min(sea, roof));
  t1 = min(t1, max(sea, roof));
  if (t1 <= t0) return vec4(0.0, 0.0, 0.0, 1.0);

  const int count = 6;
  float stride = (t1 - t0) / float(count);
  vec2 tangent = vec2(cos(uPlateLens.x), sin(uPlateLens.x));
  vec3 sky = mix(0.44 * skyIrradiance(vec3(0.0, 1.0, 0.0)), 0.58 * low, 0.33);
  vec3 silver = mix(sky, vec3(dot(sky, vec3(0.3, 0.5, 0.2))), 0.77) * vec3(0.95, 0.99, 1.06);
  vec3 sum = vec3(0.0);
  float through = 1.0;
  for (int i = 0; i < count; i++) {
    vec3 p = ro + rd * (t0 + (float(i) + jitter) * stride);
    vec2 s = p.xz - shore.xy;
    float a = dot(s, tangent);
    float depth = shore.z - length(s);
    float x = a / COAST_SCALE;
    float left = 1.0 - smoothstep(-132.0, 97.0, x);
    float coastline = 0.12 * sin(0.006 * x + 0.63);
    vec4 bank = textureLod(tMistNoise, vec3(0.64 + x / 455.0, 0.29 + depth / 439.0 + coastline, 0.13 + uTime * 0.036), 0.0);
    float pool = smoothstep(0.41, 0.73, 0.6 * bank.g + 0.4 * bank.a);
    float bend = 2.3 * sin(9.5 * bank.a + x * 0.014 + uTime * (0.6 + 0.4 * bank.r));
    vec4 grain = textureLod(tMistNoise, vec3(0.19 + x / 210.0 + 0.027 * p.y * (bank.r - 0.5), 0.46 + (p.y - bend) / 40.0, 0.32 + depth / 288.0 + uTime * 0.036), 0.0);

    float foot = 1.0 - smoothstep(25.0, 130.0, depth);
    float loner = smoothstep(22.0, 73.0, depth) * (1.0 - smoothstep(101.0, COAST_REACH, depth));
    float top = 3.7 + 5.0 * pool + 2.5 * left + 1.25 * bank.a;
    float base = exp(-p.y / top);
    float roll = 4.9 + 7.4 * grain.a + bend + 2.0 * left;
    float curl = exp(-abs(p.y - roll) / (1.95 + 2.65 * bank.g));
    float tear = smoothstep(0.38, 0.68, 0.58 * grain.g + 0.42 * grain.r);
    float density = foot * (0.013 + 0.55 * pool) * base;
    density += (0.58 * foot + 0.65 * loner) * (0.09 + 0.91 * pool) * tear * curl;
    density *= 1.0 - smoothstep(14.0, COAST_TOP, p.y);
    if (density < 0.002) continue;

    float raking = (0.18 + 0.82 * mistSun(p + 16.0 * uSunDir)) * left;
    float rim = smoothstep(-3.0, 4.7, p.y - roll);
    vec3 lit = silver * (0.71 + 0.28 * rim - 0.13 * pool * foot)
      + uSunColour * raking * (0.048 + 0.076 * rim) * (0.81 + 0.55 * toSun * toSun);
    float alpha = 1.0 - exp(-density * stride * 0.0092 * uMist * uThin);
    sum += through * alpha * lit;
    through *= 1.0 - alpha;
  }
  return vec4(sum, through);
}
#endif`;
