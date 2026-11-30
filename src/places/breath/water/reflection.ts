// Feeding shallows: the upside-down herd is one incident direction in the mirror, never a layer over the bed.
export const REFLECTION_GLSL = /* glsl */ `
vec4 reflectedWader(vec2 screen, vec3 v, vec2 slope, float far, float depth, float rough, float ring, float wetRoot, float bank) {
  float root = smoothstep(0.012, 0.68, wetRoot);
  // Tip a reflected ray about the water's normal. Turn it back below the mean plane to read the virtual herd.
  vec3 normal = normalize(vec3(-0.46 * slope.x, 1.0, -0.46 * slope.y));
  vec3 ray = reflect(-v, normal) * vec3(1.0, -1.0, 1.0);
  float reach = min(1.65, far * 0.19);
  vec4 clip = projectionMatrix * (viewMatrix * vec4(vWorld + ray * reach, 1.0));
  vec2 shift = (0.5 * clip.xy / max(clip.w, 0.01) + 0.5) - screen;
  // The mirror image has no second surface on which to trace a fold: bound the local change of direction.
  // At wet feet and the wet tuft start at their unshifted pixels. A dry foot cannot set this root.
  vec2 limit = vec2(0.0065, 0.011);
  vec2 centre = screen + (1.0 - root) * shift / (1.0 + abs(shift) / limit);
  // Two facets across a compact footprint. The half-size target has no mip chain; both reads explicitly use level zero.
  float busy = smoothstep(0.025, 0.18, 0.38 * length(slope) + rough + 0.23 * ring);
  float objectShare = mix(0.90, 0.48, busy) * mix(0.67, 1.0, smoothstep(0.008, 0.063, depth)) * (1.0 - 0.62 * bank);
  float compact = (1.0 - root) * (0.42 + 0.58 * busy);
  vec2 span = vec2(4.3, 1.8) * compact / uFrame;
  vec4 scene = 0.5 * (textureLod(tMirror, centre - span, 0.0) + textureLod(tMirror, centre + span, 0.0));
  return scene * mix(objectShare, 0.96, root);
}
`;
