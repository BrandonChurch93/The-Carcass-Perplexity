// The mats see the near face of the far shore through separate banks of air.
// Their depth is measured in world metres and their mirror is left to the lake.
export const SHORE_DEPTH_GLSL = /* glsl */ `
#if EYE_SHORE_DEPTH
float shoreErf(float x) {
  float v = abs(x);
  float p = 1.0 + v * (0.278393 + v * (0.230389 + v * (0.000972 + v * 0.078108)));
  p *= p;
  return sign(x) * (1.0 - 1.0 / (p * p));
}

// Integrate a Gaussian section along a finite ray so terrain can shorten it without exposing the steps of a march.
float shoreColumn(vec2 origin, vec2 direction, vec2 centre, vec2 widths, vec2 bounds) {
  vec2 offset = (origin - centre) / widths;
  vec2 rate = direction / widths;
  float span = inversesqrt(max(dot(rate, rate), 1e-8));
  float closest = -dot(offset, rate) * span * span;
  vec2 crossed = offset + rate * closest;
  vec2 limits = (bounds - closest) * (0.70710678 / span);
  float fraction = max(shoreErf(limits.y) - shoreErf(limits.x), 0.0);
  return 1.25331414 * span * fraction * exp(-0.5 * dot(crossed, crossed));
}

vec4 shoreMist(vec3 ro, vec3 rd, float far, float wall, vec3 shore, vec3 low, float toSun) {
  if (uMist * uThin <= 0.0) return vec4(0.0, 0.0, 0.0, 1.0);
  vec3 foot = ro + rd * wall;
  vec2 radial = (foot.xz - shore.xy) / shore.z;
  float incidence = max(dot(rd.xz, radial), 0.05);
  // Use the cylinder's tangent near the plate hit. Neither opaque ground nor the water plane lets the ray keep going.
  vec2 bounds = vec2(max(-wall, -620.0 / incidence), far - wall);
  if (foot.y + rd.y * bounds.y < 0.0 && rd.y < 0.0) bounds.y = -foot.y / rd.y;
  float lowest = min(foot.y + rd.y * bounds.x, foot.y + rd.y * bounds.y);
  if (bounds.y <= bounds.x || lowest >= 58.0) return vec4(0.0, 0.0, 0.0, 1.0);

  float along = atan(radial.x, -radial.y) * shore.z;
  float sided = smoothstep(-0.1, 0.5, dot(radial, vec2(sin(uPlateLens.x), -cos(uPlateLens.x))));
  float clock = uTime * 0.0042 + 0.09 * sin(along / 460.0 + uTime * 0.027);
  vec4 large = textureLod(tMistNoise, vec3(along / 940.0, 0.19, clock), 0.0);
  vec4 curl = textureLod(tMistNoise, vec3(along / 440.0 + 0.3 * large.a, 0.47, 0.37 + clock * 1.25), 0.0);
  float bank = smoothstep(0.33, 0.68, 0.62 * large.r + 0.38 * curl.g);
  float wisps = smoothstep(0.40, 0.68, 0.52 * large.a + 0.48 * curl.r);
  vec2 direction = vec2(-incidence, rd.y);
  vec2 origin = vec2(0.0, foot.y);
  float ground = shoreColumn(origin, direction, vec2(50.0 + 92.0 * large.a, 1.1 + 2.4 * curl.g),
    vec2(69.0 + 52.0 * large.g, 3.2 + 1.8 * bank), bounds);
  float raised = shoreColumn(origin, direction, vec2(125.0 + 180.0 * curl.a, 10.5 + 12.0 * curl.r),
    vec2(55.0 + 52.0 * large.a, 8.1 + 4.0 * curl.a), bounds);
  float skirt = shoreColumn(origin, direction, vec2(300.0 + 100.0 * large.g, 1.6 + 2.6 * curl.a),
    vec2(88.0, 2.8 + 2.0 * large.a), bounds);
  float optical = ground * mix(0.34, 0.96, bank) * 0.006 + raised * wisps * 0.0052;
  float nearOptical = skirt * (0.0012 * large.g);
  float coverage = sided * uMist * uThin * (1.0 - smoothstep(43.0, 58.0, lowest));
  if ((optical + nearOptical) * coverage < 0.0001) return vec4(0.0, 0.0, 0.0, 1.0);

  // Read the bare plate for the light on the bank, without adding the lake's reflected mist a second time.
  vec2 wallUv = plateAt(ro, normalize(foot - ro + vec3(0.0, 18.0 - foot.y, 0.0))).xy;
  vec3 cliff = ungrade(textureLod(tPlate, vec2(wallUv.x, clamp(wallUv.y, 0.004, 0.996)), 7.5).rgb) * uPlateTone.rgb;
  float cliffSun = smoothstep(0.07, 0.34, (cliff.r - cliff.b) / max(cliff.r + cliff.b, 1e-3))
    * smoothstep(0.04, 0.2, cliff.r);
  float sun = mix(0.35 * mistSun(vec3(foot.x, 4.0, foot.z) - vec3(radial.x, 0.0, radial.y) * 140.0), 1.0, cliffSun);
  float forward = max(toSun, 0.0);
  float phase = 0.62 + 0.9 * forward * forward * forward + 0.38 * toSun * toSun;
  vec3 scatter = mistSkyLight(low) + uSunColour * (0.14 * sun * phase);
  float backTr = exp(-optical * coverage);
  float nearTr = exp(-nearOptical * coverage);
  return vec4((nearTr * (1.0 - backTr) * scatter + (1.0 - nearTr) * scatter) * (2.5 / 3.14159), backTr * nearTr);
}
#endif
`;
