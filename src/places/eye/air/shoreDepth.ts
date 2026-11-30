// The near face of the far shore has its own depth of air. These bank sections lie in world metres,
// not at an apparent height over the reflected shoreline.
export const SHORE_DEPTH_GLSL = /* glsl */ `
#if EYE_SHORE_DEPTH
uniform float uShoreGap;

float shoreErf(float x) {
  float v = abs(x);
  float p = 1.0 + v * (0.278393 + v * (0.230389 + v * (0.000972 + v * 0.078108)));
  p *= p;
  return sign(x) * (1.0 - 1.0 / (p * p));
}

// Integrate a Gaussian section along a finite ray. Completing the square around its closest point
// leaves a one-dimensional integral, so geometry can shorten it without exposing the steps of a march.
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
  float centreShot = float(EYE_TALL);
  vec3 foot = ro + rd * wall;
  vec2 radial = (foot.xz - shore.xy) / shore.z;
  float incidence = max(dot(rd.xz, radial), 0.05);
  // Within the last few hundred metres the cylinder is approximated by its tangent where this ray meets it.
  vec2 bounds = vec2(max(-wall, -mix(620.0, 820.0, centreShot) / incidence), far - wall);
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
  // The foot of the tall plate stands two layer gaps inside its far face. The grounded bank sits at that inset scree.
  float inset = 1.45 * uShoreGap * centreShot;
  float ground = shoreColumn(origin, direction, vec2(50.0 + 92.0 * large.a + inset, 1.1 + 2.4 * curl.g + 2.5 * centreShot),
    vec2(69.0 + 52.0 * large.g, mix(3.2, 2.7, centreShot) + 1.8 * bank), bounds);
  float raised = shoreColumn(origin, direction,
    vec2(125.0 + 180.0 * curl.a + 0.65 * inset, mix(10.5, 7.0, centreShot) + mix(12.0, 6.0, centreShot) * curl.r),
    vec2(55.0 + 52.0 * large.a, mix(8.1, 3.3, centreShot) + 4.0 * curl.a), bounds);
  float skirt = shoreColumn(origin, direction, vec2(300.0 + 100.0 * large.g + 0.42 * inset, 1.6 + 2.6 * curl.a),
    vec2(mix(88.0, 114.0, centreShot), mix(2.8, 4.2, centreShot) + 2.0 * large.a), bounds);
  float tongue = smoothstep(0.26, 0.73, 0.57 * large.g + 0.43 * curl.a);
  float optical = ground * mix(0.34, 0.96, bank) * mix(0.006, 0.0030, centreShot)
    + raised * wisps * mix(0.0052, 0.0017, centreShot);
  float nearOptical = skirt * mix(0.0012 * large.g, 0.00040 + 0.0018 * tongue, centreShot);
  float coverage = sided * uMist * uThin * (1.0 - smoothstep(43.0, 58.0, lowest));
  if ((optical + nearOptical) * coverage < 0.0001) return vec4(0.0, 0.0, 0.0, 1.0);

  // Light from the wall is read from the bare plate. A reflected ray would add its own mist again.
  vec2 wallUv = plateAt(ro, normalize(foot - ro + vec3(0.0, 18.0 - foot.y, 0.0))).xy;
  vec3 cliff = ungrade(textureLod(tPlate, vec2(wallUv.x, clamp(wallUv.y, 0.004, 0.996)), 7.5).rgb) * uPlateTone.rgb;
  float cliffSun = smoothstep(0.07, 0.34, (cliff.r - cliff.b) / max(cliff.r + cliff.b, 1e-3))
    * smoothstep(0.04, 0.2, cliff.r);
  float sun = mix(0.35 * mistSun(vec3(foot.x, 4.0, foot.z) - vec3(radial.x, 0.0, radial.y) * 140.0), 1.0, cliffSun);
  float forward = max(toSun, 0.0);
  float phase = 0.62 + 0.9 * forward * forward * forward + 0.38 * toSun * toSun;
  vec3 shade = mistSkyLight(low);
  vec3 scatter = shade * mix(1.0, 0.51 + 0.29 * cliffSun, centreShot) + uSunColour * (0.14 * sun * phase);
  vec3 nearScatter = mix(scatter, shade * vec3(0.24, 0.30, 0.42) + uSunColour * (0.05 * sun * phase), centreShot);
  float backTr = exp(-optical * coverage);
  float nearTr = exp(-nearOptical * coverage);
  return vec4((nearTr * (1.0 - backTr) * scatter + (1.0 - nearTr) * nearScatter) * (2.5 / 3.14159), backTr * nearTr);
}
#endif
`;
