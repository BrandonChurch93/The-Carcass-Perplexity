// A sheet and its wet ribbon meet at the same displaced depth, not two independently drawn rims.
export const WATERLINE_GLSL = /* glsl */ `
float waterlineDepth(vec2 xz, float depth) {
  float ragged = depth < 0.2 ? vnoise(xz * 1.7) * 0.05 + vnoise(xz * 9.0) * 0.015 + 0.008 * sin(uTime * 1.7 + 9.0 * vnoise(xz * 0.9)) : 0.0;
  return depth - 0.6 * ragged;
}
float waterlineCover(float lineDepth) {
  return smoothstep(0.0, 0.012, lineDepth);
}
`;
