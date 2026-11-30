// A photographed sheet laid without a repeat: shared by the crust (index.ts, skin.ts), the melt (lava.ts) and the fall.
// The ground is cut into three-cornered patches a third of the sheet across. Each corner reads the sheet turned and shifted
// its own way, and whoever reads it weighs the three readings so that one lies on the other with a ragged edge.
// GLSL; put NOISE_GLSL before it.
export const SHEET_GLSL = /* glsl */ `
vec3 gSheetW;
vec2 gSheetBase;
float gSheetSide;
// span: metres the long side of the sheet covers (it is twice as long as it is high).
void sheetGrid(vec2 q, float span) {
  vec2 sk = mat2(1.0, 0.0, -0.57735027, 1.15470054) * (q * (3.4641016 / span));
  gSheetBase = floor(sk);
  vec3 t = vec3(sk - gSheetBase, 0.0);
  t.z = 1.0 - t.x - t.y;
  gSheetSide = step(0.0, -t.z);
  float s2 = 2.0 * gSheetSide - 1.0;
  gSheetW = vec3(-t.z * s2, gSheetSide - t.y * s2, gSheetSide - t.x * s2);
}
// Corner i of the patch sheetGrid found: its weight, and how its reading is turned and shifted. spread: 1 turns a reading
// any way, less keeps it so near its own lay.
float sheetCorner(int i, float seed, float spread, out mat2 turn, out vec2 shift) {
  float s = gSheetSide;
  vec2 h = hash22(gSheetBase + (i == 0 ? vec2(s, s) : i == 1 ? vec2(s, 1.0 - s) : vec2(1.0 - s, s)) + seed);
  float a = 6.2832 * spread * (h.x - 0.5);
  float ca = cos(a);
  float sa = sin(a);
  turn = mat2(ca, sa, -sa, ca);
  shift = fract(h.yx * 13.7 + 0.31);
  float w = i == 0 ? gSheetW.x : i == 1 ? gSheetW.y : gSheetW.z;
  return w * w * w;
}`;

// GLSL; put SHEET_GLSL before it.
export const MELT_GLSL = /* glsl */ `
uniform sampler2D tMeltNh;
// The photographed melt (melt-nh: r, g the slope of the skin, b the heat, 0 dark skin to 1 white melt) at a point p of what
// the stream carries, with the footprint of a pixel there. Returns the slope of the skin (of a height that runs 0 to 1, per
// metre, in p's own axes) and the heat.
vec3 meltAt(vec2 p, float span, vec2 gx, vec2 gy, float seed) {
  sheetGrid(p, span);
  // Seen low a pixel is many times as long as it is wide: past three the long way is cut, or every edge of the skin would
  // be read as a band of one width.
  float lx = max(length(gx), 1e-6);
  float ly = max(length(gy), 1e-6);
  gx *= min(1.0, 3.0 * ly / lx);
  gy *= min(1.0, 3.0 * lx / ly);
  vec2 scale = vec2(1.0, 2.0) / span;
  vec3 got = vec3(0.0);
  float sum = 0.0;
  for (int i = 0; i < 3; i++) {
    mat2 turn;
    vec2 shift;
    float w = sheetCorner(i, seed, 0.16, turn, shift);
    vec4 nh = textureGrad(tMeltNh, (turn * p) * scale + shift, (turn * gx) * scale, (turn * gy) * scale);
    // Where two readings meet, the skin of one lies on the melt of the other.
    float k = w * exp(5.0 * (1.0 - nh.b));
    got += k * vec3(vec2(nh.r - 0.5, 0.5 - nh.g) * turn, nh.b);
    sum += k;
  }
  got /= sum;
  return vec3(got.xy * (682.7 / span), got.z);
}`;

// The crust as it was poured: slabs two to seven metres across, each one whole reading of the slab sheet (coil-nh: r, g the
// slope of its height, b the height; coil-nt: the same slope, b the tone), turned, shifted and sized its own way, so the
// sheet's own slabs (half a metre to a metre) and rope festoons lie in it unbroken. Each slab has a level and a reach of its own, and where
// two meet the higher lies on the lower with a step and a black gap. Some slabs are bare satin (the sheet read blurred: its
// ropes are gone, its swells stay), some are roped. GLSL; put NOISE_GLSL and SHEET_GLSL before it.
export const POUR_GLSL = /* glsl */ `
#define POUR_CELL 4.6
// Metres from the deepest furrow of a reading to its highest crest, for each metre of its span.
#define POUR_TALL 0.05
#define POUR_LEVEL 0.16
#define POUR_HOLD 0.6
// What pourCells leaves of the slab that holds a point: how its reading is turned and shifted, the span of its reading, its
// level in metres, its kind (0 satin, 1 roped), a number of its own, the metres its hold on the point stands over the next
// slab's (0 at the border), and whether it lies over that one (1) or under it (0).
mat2 gPourTurn;
vec2 gPourShift;
float gPourSpan;
float gPourLevel;
float gPourKind;
float gPourTag;
float gPourEdge;
float gPourOver;
void pourCells(vec2 q) {
  vec2 a = q / 15.0;
  vec2 b = q / 4.3;
  vec2 c = q / 0.8;
  // The border between two slabs is a lobed line: the ground is bent at three sizes before it is cut.
  vec2 w = q + 6.0 * (vec2(vnoise(a + 3.0), vnoise(a + 41.0)) - 0.5) + 1.7 * (vec2(vnoise(b + 13.0), vnoise(b + 67.0)) - 0.5) + 0.36 * (vec2(vnoise(c + 5.0), vnoise(c + 29.0)) - 0.5);
  sheetGrid(vec2(0.82 * w.x + 0.3 * w.y, 1.12 * w.y - 0.2 * w.x), POUR_CELL * 3.4641016);
  float s = gSheetSide;
  float best = -1e3;
  float next = -1e3;
  float nextLevel = 0.0;
  for (int i = 0; i < 3; i++) {
    vec2 corner = gSheetBase + (i == 0 ? vec2(s, s) : i == 1 ? vec2(s, 1.0 - s) : vec2(1.0 - s, s));
    vec2 h1 = hash22(corner + 17.0);
    vec2 h2 = hash22(corner + 59.0);
    float w3 = i == 0 ? gSheetW.x : i == 1 ? gSheetW.y : gSheetW.z;
    // A slab reaches as far as it was fed: one takes three times the ground of the next. None reaches the far side of its patch.
    float reach = w3 * mix(0.55, 1.45, fract(h1.x * 5.3 + h2.x)) - 1.2 * (1.0 - smoothstep(0.0, 0.14, w3));
    float level = POUR_LEVEL * (h2.y - 0.5);
    float score = level + POUR_HOLD * reach;
    if (score > best) {
      next = best;
      nextLevel = gPourLevel;
      best = score;
      float ang = 6.2832 * h1.x;
      float ca = cos(ang);
      float sa = sin(ang);
      gPourTurn = mat2(ca, sa, -sa, ca);
      gPourShift = fract(h1.yx * 13.7 + 0.31);
      gPourSpan = mix(2.6, 4.4, h2.x);
      gPourLevel = level;
      gPourKind = step(0.44, fract(h2.y * 7.3 + h1.x));
      gPourTag = h1.y;
    } else if (score > next) {
      next = score;
      nextLevel = level;
    }
  }
  gPourEdge = best - next;
  gPourOver = step(nextLevel, gPourLevel);
}
uniform sampler2D tPourNh;
// The height of the poured crust in metres about its mean, read with samples so many metres apart. Leaves gPourSheet, the
// part of it that is the sheet's own relief (the skin has that slope whole).
float gPourSheet;
float pourHigh(vec2 q, float apart, float settled) {
  pourCells(q);
  // On the weathered shelf the old cast still locates the wide swells, not the little cords across them.
  float lod = max(log2(apart * (2048.0 / gPourSpan)) + 0.5, mix(3.3 * (1.0 - gPourKind), 6.2, settled));
  gPourSheet = POUR_TALL * gPourSpan * (textureLod(tPourNh, (gPourTurn * q) * (vec2(1.0, 2.0) / gPourSpan) + gPourShift, lod).b - 0.5);
  // The gap between two slabs is a groove a hand deep, as far as the samples can hold it.
  float held = 1.0 - smoothstep(0.03, 0.07, apart);
  float groove = 0.07 * (1.0 - smoothstep(0.0, 0.012, gPourEdge)) * held;
  if (settled <= 0.0) return gPourLevel + gPourSheet - groove;
  // Where the old scarps touch, their canvases end at a shared low shoulder. This rounds the old abrupt step,
  // whose alternating dark triangles are otherwise exposed when the fine cords are taken off.
  float seat = mix(1.0, smoothstep(0.0, 0.082, gPourEdge), settled);
  gPourSheet *= seat;
  groove = mix(groove, 0.044 * (1.0 - smoothstep(0.0, 0.065, gPourEdge)) * held, settled);
  return gPourLevel * seat + gPourSheet - groove;
}

// The old lava came to rest in short, overlapping toes. Each ran a different distance, lost one end to another flow
// and wore away at its exposed crest. One irregular scarp per patch, not a phase that runs across the whole sheet.
float settledToeSet(vec2 q, float span, float seed, float trend) {
  vec2 p = q / span;
  vec2 base = floor(p - 0.5);
  float best = 0.0;
  for (int j = 0; j < 2; j++) {
    for (int i = 0; i < 2; i++) {
      vec2 key = base + vec2(float(i), float(j));
      vec2 h = hash22(key + seed);
      vec2 shape = hash22(key + seed + 57.8);
      vec2 d = p - (key + 0.5 + 0.29 * (h - 0.5));
      float d2 = dot(d, d);
      if (d2 < 0.52) {
        float tilt = trend + 2.75 * (shape.x - 0.5);
        vec2 axis = vec2(cos(tilt), sin(tilt));
        float side = dot(d, vec2(-axis.y, axis.x));
        float run = dot(d, axis);
        float nick = vnoise(vec2(side * 7.9 + 19.0 * h.y, 3.1 * run + seed));
        float reach = mix(0.24, 0.56, h.x);
        float tip = abs(side + 0.14 * (shape.y - 0.3) + 0.08 * (nick - 0.5));
        float end = 1.0 - smoothstep(0.28 * reach, reach, tip);
        float across = run + mix(0.45, 1.35, h.y) * side * side + 0.13 * (nick - 0.5) - 0.1;
        float crest = smoothstep(-0.32, -0.025, across) * (1.0 - smoothstep(0.018, mix(0.087, 0.18, shape.y), across));
        float rim = crest * end * (1.0 - smoothstep(0.33, 0.52, d2));
        best = max(best, rim * mix(0.25, 1.0, h.y) * mix(0.42, 1.0, nick));
      }
    }
  }
  return best;
}
float settledFolds(vec2 q, float apart) {
  if (apart >= 0.22) return 0.0;
  float lay = 4.3 * vnoise(q / 12.8 + 31.0);
  float big = 0.14 * settledToeSet(q, 2.8, 17.9, lay) * (1.0 - smoothstep(0.096, 0.22, apart));
  float little = 0.0;
  if (apart < 0.1) {
    little = 0.045 * settledToeSet(q + vec2(0.44, 0.6), 1.04, 31.7, lay + 0.8) * (1.0 - smoothstep(0.042, 0.1, apart));
  }
  return big + little;
}
uniform sampler2D tPour;
// The paint of the poured crust, read with the footprint of a pixel (gx, gy): the slope of the sheet's height (which runs 0
// to 1) in metres a metre, and its tone, 0.5 at its mean.
vec3 pourAt(vec2 q, vec2 gx, vec2 gy) {
  pourCells(q);
  vec2 scale = vec2(1.0, 2.0) / gPourSpan;
  // A satin slab is read no finer than a cord is wide.
  float grow = max(1.0, (1.0 - gPourKind) * (10.0 / 2048.0) * gPourSpan / max(max(length(gx), length(gy)), 1e-6));
  vec3 nt = textureGrad(tPour, (gPourTurn * q) * scale + gPourShift, (gPourTurn * gx) * scale * grow, (gPourTurn * gy) * scale * grow).rgb;
  // The picture is loaded upside down, so its second slope is counted the other way.
  return vec3((vec2(nt.r - 0.5, 0.5 - nt.g) * gPourTurn) * (819.2 / gPourSpan), nt.b);
}`;

// The rough broken basalt of the floor the group feeds on (rough-nt: r, g the slope of its height, b its tone, 0.5 at the
// mean of the stone), laid without a repeat at three sizes: plates and joints at ROUGH_C metres to the sheet, lumps a pad
// wide at ROUGH_F, crumbs and pits at ROUGH_G for the nearest ground. Each corner of a patch reads the sheet turned any way and shifted, and the paler crumb of one lies on the other.
// Read with an explicit level, so it may stand in a branch and in a vertex shader. GLSL; put SHEET_GLSL before it.
export const ROUGH_GLSL = /* glsl */ `
uniform sampler2D tRough;
#define ROUGH_C 19.0
#define ROUGH_F 5.5
#define ROUGH_G 1.7
// Metres from the lowest joint to the highest crumb at each size.
#define ROUGH_TALL_C 0.2
#define ROUGH_TALL_F 0.055
#define ROUGH_TALL_G 0.017
// fp: metres a texel of the reading should span. Returns the slope (of a height that runs 0 to 1, per metre) and the tone.
vec3 roughAt(vec2 p, float span, float fp, float seed) {
  sheetGrid(p, span);
  float lod = max(log2(max(fp, 1e-6) * (1024.0 / span)), 0.0);
  vec3 got = vec3(0.0);
  float sum = 0.0;
  for (int i = 0; i < 3; i++) {
    mat2 turn;
    vec2 shift;
    float w = sheetCorner(i, seed, 1.0, turn, shift);
    // A corner that weighs next to nothing is not read: its weight falls to nothing before it is left out, so nothing jumps.
    w = max(w - 0.002, 0.0);
    if (w > 0.0) {
      vec3 nt = textureLod(tRough, (turn * p) / span + shift, lod).rgb;
      float k = w * exp(5.0 * nt.b);
      got += k * vec3(vec2(nt.r - 0.5, 0.5 - nt.g) * turn, nt.b);
      sum += k;
    }
  }
  got /= sum;
  return vec3(got.xy * (320.0 / span), got.z);
}`;
