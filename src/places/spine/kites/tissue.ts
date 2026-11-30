// Close kite tissue in material coordinates. Only coverage and light change, never the moving surface.
export const TISSUE_GLSL = /* glsl */ `
struct KiteTissue {
  float panel;
  float grit;
  float fibre;
  float vein;
  float rib;
  float rim;
  float edge;
  float hole;
  float lip;
  float bead;
  float beadRim;
  float thick;
};

float threadLine(float phase, float halfWidth, float foot) {
  return 1.0 - smoothstep(halfWidth, halfWidth + foot, abs(fract(phase + 0.5) - 0.5));
}

KiteTissue tissueAt(float s, float v, vec2 q, float span, float seed, float fine, float closeDetail, float lowerSide) {
  KiteTissue t;
  float side = smoothstep(-0.19, 0.19, v);
  float tail = smoothstep(0.49, 0.98, s);
  vec2 off = seed * vec2(1.74, 0.59);
  float wet = vnoise(q * vec2(1.14, 2.8) + off);
  float grain = vnoise(q * vec2(3.07, 4.9) + vec2(4.3, 2.4) + off * 0.41);
  float mineral = vnoise(q * vec2(8.3, 11.4) + off.yx);
  float weave = vnoise(vec2(q.x * 35.0 + 43.0 * q.y, q.y * 102.0 - 17.0 * q.x) + off);
  t.panel = smoothstep(0.27, 0.78, 0.63 * wet + 0.37 * grain);
  t.grit = smoothstep(0.45, 0.78, 0.36 * mineral + 0.51 * weave + 0.13 * grain);
  t.fibre = mix(0.5, weave, fine);

  // Branches diverge from a wandering seam. Each junction changes pitch and one thinner fork fades toward the edge.
  float seam = 0.17 * sin(q.x * 0.79 + seed) + 0.14 * (grain - 0.5);
  float fromSeam = abs(v - seam);
  float limb = mix(0.74, 1.31, side) * fromSeam;
  float branch = 1.57 * q.x + limb * (0.76 + 0.48 * grain) + 0.43 * limb * limb + 0.52 * (wet - 0.5) + fract(seed * 4.17);
  float branchSeed = fract(sin(floor(branch + 0.5) * 17.1 + seed * 7.13 + 5.4 * sign(v)) * 17347.927);
  float fork = branch + smoothstep(0.15, 0.87, fromSeam) * (0.12 + 0.31 * branchSeed);
  float branchAA = clamp(0.86 * fwidth(branch), 0.007, 0.13);
  float forkAA = clamp(0.76 * fwidth(fork), 0.009, 0.12);
  float mainVein = threadLine(branch, 0.008 + 0.015 * branchSeed, branchAA) * smoothstep(0.03, 0.21, fromSeam);
  float forkVein = threadLine(fork, 0.008 + 0.009 * branchSeed, forkAA) * smoothstep(0.24, 0.84, branchSeed);
  t.vein = fine * max(mainVein, 0.65 * forkVein) * (1.0 - smoothstep(0.73, 1.1, fromSeam)) * (0.55 + 0.45 * grain);
  t.rib = fine * exp(-fromSeam * fromSeam / 0.006) * (0.25 + 0.75 * wet);

  // Broad changes in width with sharper chips superimposed. The latter share the same noise as the dirt in the cut.
  float left = vnoise(vec2(q.x * 2.7 + seed * 3.1, 3.0));
  float right = vnoise(vec2(q.x * 2.7 + seed * 7.2, 13.0));
  float chip = vnoise(vec2(q.x * 8.1 + seed * 0.51 + side * 7.4, 7.0));
  float edgeAt = 1.0 - (0.62 + 0.60 * tail) * (0.10 + 0.24 * mix(left, right, side) + 0.16 * smoothstep(0.55, 0.79, chip))
    - 0.053 * closeDetail * smoothstep(0.44, 0.82, 0.62 * mineral + 0.38 * weave);
  float border = abs(v) / edgeAt;
  float edgeAA = clamp(1.12 * fwidth(border), 0.012, 1.0);
  t.edge = 1.0 - smoothstep(1.0 - edgeAA, 1.0, border);
  t.rim = smoothstep(0.83, 1.02, border) * (0.55 + 0.45 * mineral);

  // A long gash and a smaller split under oblique tension. No two skins carry the same tear.
  float gash = (0.19 + 0.24 * fract(seed * 1.73)) * span;
  float cutX = q.x - gash;
  float cutY = v - 0.33 * (fract(seed * 7.92) - 0.5) - cutX * (0.12 - 0.25 * fract(seed * 3.6));
  cutY += 0.23 * (wet - 0.5);
  float reach = 0.86 + 0.65 * fract(seed * 2.12);
  float width = 0.32 + 0.31 * fract(seed * 6.03);
  float fringe = sin(q.x * 89.0 + 11.0 * grain + 34.0 * v) * (0.38 + 0.62 * weave);
  float shape = pow(abs(cutX / reach), 0.81) + 0.84 * abs(cutY / width) + 0.61 * (grain - 0.5) + 0.45 * (mineral - 0.5)
    + 0.22 * fine * (weave - 0.5) + 0.09 * fine * fringe;
  float forkX = cutX - 0.62 * reach;
  float forkY = cutY - 0.11 + forkX * 0.35;
  float split = abs(forkX / (0.70 * reach)) + abs(forkY / (0.51 * width)) + 0.51 * (grain - 0.5);
  float broken = min(shape, mix(3.0, split, smoothstep(0.46, 0.76, fract(seed * 4.91))));
  float tearAA = clamp(1.08 * fwidth(broken), 0.016, 0.45);
  float torn = step(0.26, fract(seed * 0.61)) * closeDetail;
  t.hole = torn * (1.0 - smoothstep(0.99 - 0.38 * tearAA, 0.99 + 0.62 * tearAA, broken));
  t.lip = torn * (1.0 - smoothstep(1.01, 1.21, broken)) * (1.0 - t.hole) * (0.48 + 0.52 * weave);

  // Small water beads remain attached to the chipped edge and take a thin ring of light.
  float dripAt = q.x * 1.84 + seed * 17.9 + floor(side + 0.5) * 47.0;
  float dropSeed = fract(sin(floor(dripAt) * 27.3 + seed * 9.1) * 27913.712);
  float dropY = min(0.013 + 0.053 * dropSeed, (1.0 - edgeAt) * 0.31);
  vec2 dropUv = vec2((fract(dripAt) - 0.43 - 0.13 * dropSeed) / (0.016 + 0.031 * dropSeed),
      (abs(v) - edgeAt - 0.60 * dropY) / max(dropY, 0.005));
  float dropDist = length(dropUv * vec2(1.0 + 0.32 * dropUv.y, 1.0));
  float dropAA = clamp(0.74 * fwidth(dropDist), 0.018, 0.32);
  float hanging = smoothstep(-0.25, 0.42, lowerSide * (2.0 * side - 1.0));
  t.bead = fine * smoothstep(0.70, 0.91, dropSeed) * (0.07 + 0.93 * hanging)
    * (1.0 - smoothstep(1.0 - dropAA, 1.0 + dropAA, dropDist)) * smoothstep(0.92, 1.02, border);
  t.beadRim = smoothstep(0.52, 0.95, dropDist) * (0.47 + 0.53 * smoothstep(-0.38, 0.56, dropUv.y - 0.32 * dropUv.x));
  t.thick = 0.15 + 0.56 * t.panel + 0.17 * closeDetail * (mineral - 0.5) + 0.49 * t.vein
    + 0.39 * t.rib + 0.23 * t.rim + 0.43 * t.lip + 0.22 * fine * t.grit * t.grit;
  return t;
}
`;
