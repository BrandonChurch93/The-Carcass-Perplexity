// The body as land, seen from orbit (assets-src/reveal/land/body/make_body.py): a height field of the whole continent worn by
// running water, with the bones as its great ranges, and from it three pictures of the size of the wide map's own: the colour of
// the country (computed from height, slope and drainage, province by province), its relief, and its baked light. Below 940 km of
// half height the old maps are drawn alone; from 1380 km these; between, both, crossed over by height.
// The text here is set into the land sheet's one shader (index.ts) at four places.

/** The pictures of the body: read beside the old ones only by the program that crosses from one to the other. */
export const BODY_UNIFORMS = /* glsl */ `
#if defined(BODY) && !defined(BODYONLY)
uniform sampler2D uBodyMap;
uniform sampler2D uBodyRelief;
uniform sampler2D uBodyLight;
#endif
#ifdef BODYONLY
uniform sampler2D uBodyProvinces;
uniform sampler2D uBodyWatersheds;
uniform vec4 uProvinceRect;
#endif
// How strongly the relief of the body is lit from orbit, how long its ranges' shadows are drawn, and how much finer it is read.
uniform vec4 uBodyRelief2;
// The plate of the hips from orbit: the heights between which its salt ends, and how much thinner the red mark is drawn.
// The view heights, km, between which the old maps give way to the body's pictures: low, while the rise is still fast, and
// done before it slows, so the change is under the motion and nothing dissolves on a frame that stands.
#define JOIN_FROM 700.0
#define JOIN_TO 1150.0
// How bright the surf line stands from orbit.
#define SURF_SEEN 1.0
#define PAN_LOW 0.135
#define PAN_HIGH 0.165
#define PAN_THIN 0.12
// How strong the light of the vents lies on the rock round them, from orbit and by day.
#define VENT_LIGHT 0.8
`;

/** The body's pictures are worked at the size the picture holds: from orbit they are read nearly at their own grain. */
export const BODY_BIAS = /* glsl */ `
#ifdef BODY
  orbitBias *= 1.0 - uBodyRelief2.z * smoothstep(940.0, 1380.0, uViewKm) * (1.0 - 0.3 * uEmber.x);
#endif
`;

/** After the maps are read: how far the body has come together, and its own colour, relief and light. */
export const BODY_READ = /* glsl */ `
#ifdef BODY
  float joined = smoothstep(JOIN_FROM, JOIN_TO, uViewKm);
  vec3 body = ground;
#ifndef BODYONLY
  body = readWide(uBodyMap, clamp(uvWide, 0.0, 1.0), orbitBias).rgb;
  ground = mix(ground, body, joined);
  relief = mix(relief, readWide(uBodyRelief, clamp(uvWide, 0.0, 1.0), orbitBias).rgb, joined);
  bake = mix(bake, readWide(uBodyLight, clamp(uvWide, 0.0, 1.0), 2.0 * orbitBias).rgb, joined);
#endif
#endif
`;

/** The height of the country at large, for the program that crosses over. */
export const BODY_COARSE = /* glsl */ `
#if defined(BODY) && !defined(BODYONLY)
  coarse = mix(coarse, readWide(uBodyRelief, clamp(uvWide, 0.0, 1.0), 4.5).rgb, joined);
#endif
`;

/** The colours the land sheet lays on the old maps on the way up are not compiled into the programs that draw the body alone:
 *  there the country is the body's own picture, and what the places after it read is set here to what it is at that height. */
export const BODY_PILE = /* glsl */ `
#ifndef BODYONLY
`;
export const BODY_PILE_END = /* glsl */ `
#else
  lum = dot(ground, vec3(0.3, 0.55, 0.15));
  float rawBrine = (ground.r - ground.g) / max(lum, 0.02);
  float top = smoothstep(940.0, 1380.0, uViewKm) * land;
  float buried = 0.0;
  float eased = 0.0;
#endif
`;

/** Before the places are laid on the ground: from orbit the country is the body's own picture. */
export const BODY_GROUND = /* glsl */ `
#ifdef BODY
  ground = mix(ground, body, joined);
  float bodyForm = joined * inWide * smoothstep(960.0, 1310.0, uViewKm);
  float highCountry = 0.0;
  vec3 mappedRock = vec3(0.5, 0.5, 0.0);
#ifdef BODYONLY
  // Fade the day geology in after the map crossover; the night uses the original body fields.
  float daylight = 1.0 - smoothstep(0.14, 0.66, uDusk);
  float inland = smoothstep(-1330.0, -925.0, xz.x) * smoothstep(0.8, 10.0, coastKm);
  // These existing deposits already have their own edge treatments. The new bake does not know their masks.
  vec2 saltLip = (xz - uSalt) / vec2(248.0, 184.0);
  float saltGuard = smoothstep(1.0, 1.85, dot(saltLip, saltLip));
  vec2 lowerShelf = (xz - vec2(52.0, 595.0)) / vec2(445.0, 168.0);
  float shelfGuard = smoothstep(0.92, 1.65, dot(lowerShelf, lowerShelf));
  // The north shelf already has stained fans and darker wet ground around its tributaries.
  // Keep that relief and material below the upper ribs and out around the east coast.
  // The world-space feather follows the shelf's change of width, and the high forks keep the new bake.
  float shelfToe = mix(-558.0, -450.0, smoothstep(190.0, 650.0, xz.x));
  float upperShelf = smoothstep(-630.0, -480.0, xz.x) *
    (1.0 - smoothstep(1270.0, 1520.0, xz.x)) *
    (1.0 - smoothstep(shelfToe - 64.0, shelfToe + 74.0, xz.y)) *
    (1.0 - smoothstep(0.185, 0.325, broad));
  // The tributaries west of the shelf and beyond the salt divide run in old shallow fans.
  // Carry the old bank grain around those fans, not onto the mountain forks or across the red outflow.
  float westFan = smoothstep(-925.0, -755.0, xz.x) *
    (1.0 - smoothstep(-450.0, -315.0, xz.x)) *
    smoothstep(-990.0, -865.0, xz.y) * (1.0 - smoothstep(-620.0, -505.0, xz.y)) *
    (1.0 - smoothstep(0.18, 0.29, broad));
  float eastDivide = mix(815.0, 1010.0, smoothstep(-110.0, 75.0, xz.y));
  float eastFans = smoothstep(eastDivide - 45.0, eastDivide + 45.0, xz.x) *
    (1.0 - smoothstep(1670.0, 1820.0, xz.x)) *
    smoothstep(-545.0, -415.0, xz.y) * (1.0 - smoothstep(150.0, 255.0, xz.y)) *
    (1.0 - smoothstep(0.19, 0.31, broad));
  // Below the salt the two low tributaries join at the bend before the cove.
  // Keep their old silt and banks, leaving the raised divide.
  float coveBend = mix(583.0, 516.0, smoothstep(290.0, 431.0, xz.y)) +
    316.0 * smoothstep(432.0, 587.0, xz.y);
  float coveFloor = (1.0 - smoothstep(53.0, 124.0, abs(xz.x - coveBend))) *
    smoothstep(131.0, 181.0, xz.y) * (1.0 - smoothstep(582.0, 625.0, xz.y));
  float feederBend = mix(785.0, 605.0, smoothstep(153.0, 319.0, xz.y));
  float feederFloor = (1.0 - smoothstep(36.0, 86.0, abs(xz.x - feederBend))) *
    smoothstep(151.0, 207.0, xz.y) * (1.0 - smoothstep(316.0, 354.0, xz.y));
  // The small outlet to their south crosses the old shelf before turning between the coastal shoals.
  float southBend = mix(491.0, 574.0, smoothstep(625.0, 766.0, xz.y));
  float southFloor = (1.0 - smoothstep(28.0, 93.0, abs(xz.x - southBend))) *
    smoothstep(598.0, 653.0, xz.y) * (1.0 - smoothstep(778.0, 812.0, xz.y));
  float coveRun = max(max(coveFloor, feederFloor), southFloor) * (1.0 - smoothstep(0.157, 0.25, broad));
  // On the far cape the old banks fade across the shelf before reaching the tidal mouth.
  float capeBend = 247.0 + 42.0 * smoothstep(1500.0, 1715.0, xz.x) +
    69.0 * smoothstep(1715.0, 1865.0, xz.x);
  float capeRun = (1.0 - smoothstep(31.0, 92.0, abs(xz.y - capeBend))) *
    smoothstep(1440.0, 1510.0, xz.x) * (1.0 - smoothstep(1890.0, 1935.0, xz.x)) *
    (1.0 - smoothstep(0.17, 0.275, broad));
  // The spine and the lower forks already have narrow banks in the old bake.
  // Keep those banks in their valley beds, not on the light or shadow of the ribs.
  float spineBed = -145.0 - 0.213 * (xz.x + 175.0);
  float spineLip = (1.0 - smoothstep(16.0, 36.0, abs(xz.y - spineBed))) *
    smoothstep(-220.0, -175.0, xz.x) * (1.0 - smoothstep(130.0, 166.0, xz.x));
  float outerBed = mix(-339.0, -240.0, smoothstep(207.0, 339.0, xz.y));
  float outerLip = (1.0 - smoothstep(13.0, 34.0, abs(xz.x - outerBed))) *
    smoothstep(205.0, 238.0, xz.y) * (1.0 - smoothstep(327.0, 357.0, xz.y));
  float innerBed = -275.0 + 1.05 * (xz.y - 175.0);
  float innerLip = (1.0 - smoothstep(14.0, 34.0, abs(xz.x - innerBed))) *
    smoothstep(180.0, 215.0, xz.y) * (1.0 - smoothstep(316.0, 346.0, xz.y));
  float forkBed = 347.0 + 5.0 * sin((xz.x + 251.0) * 0.054) - 22.0 * smoothstep(-35.0, 32.0, xz.x);
  float forkLip = (1.0 - smoothstep(13.0, 34.0, abs(xz.y - forkBed))) *
    smoothstep(-264.0, -235.0, xz.x) * (1.0 - smoothstep(16.0, 52.0, xz.x));
  // Stop on the blue approach where it turns into the existing pale diagonal.
  float westBed = 322.0 + 22.0 * smoothstep(-495.0, -429.0, xz.x) + 29.0 * smoothstep(-404.0, -350.0, xz.x);
  float westLip = (1.0 - smoothstep(8.0, 23.0, abs(xz.y - westBed))) *
    smoothstep(-507.0, -473.0, xz.x) * (1.0 - smoothstep(-361.0, -344.0, xz.x));
  // The low S-bend under the spine keeps its blue course between the old slim banks.
  float bendBed = -51.0 + 57.0 * smoothstep(-66.0, 4.0, xz.x) - 15.0 * smoothstep(4.0, 40.0, xz.x) +
    32.0 * smoothstep(40.0, 101.0, xz.x) - 6.0 * smoothstep(101.0, 138.0, xz.x) + 19.0 * smoothstep(138.0, 183.0, xz.x);
  float bendLip = (1.0 - smoothstep(11.0, 25.0, abs(xz.y - bendBed))) *
    smoothstep(-65.0, -47.0, xz.x) * (1.0 - smoothstep(149.0, 171.0, xz.x));
  float ribLips = max(max(spineLip, forkLip), max(max(innerLip, outerLip), max(westLip, bendLip))) *
    (1.0 - smoothstep(0.20, 0.30, height)) * (1.0 - smoothstep(0.205, 0.29, broad));
  // The bend's higher exit still lies below its rocky shoulder. Keep the guard on the bank alone.
  float exitBed = 1.0 + 25.0 * smoothstep(55.0, 95.0, xz.x) - 9.0 * smoothstep(96.0, 123.0, xz.x) +
    7.0 * smoothstep(123.0, 143.0, xz.x);
  float exitLip = (1.0 - smoothstep(10.0, 22.0, abs(xz.y - exitBed))) *
    smoothstep(46.0, 59.0, xz.x) * (1.0 - smoothstep(137.0, 147.0, xz.x)) * (1.0 - smoothstep(0.31, 0.40, height));
  ribLips = max(ribLips, exitLip);
  highCountry = smoothstep(1380.0, 1408.0, uViewKm) * inWide * daylight * inland * land * saltGuard * shelfGuard *
    (1.0 - max(max(upperShelf, coveRun), max(max(capeRun, ribLips), max(eastFans, westFan))));
  if (highCountry > 0.0) {
    // Two registered fields, each with its own eight-texel gutter.
    vec2 at = vec2((clamp(uvWide.x, 0.0, 1.0) * 2032.0 + 8.0) / 4096.0, clamp(uvWide.y, 0.0, 1.0));
    float lod = max(0.0, wideLevel + log2(2032.0));
    mappedRock = textureLod(uBodyWatersheds, at, lod).rgb;
    vec3 encoded = textureLod(uBodyWatersheds, at + vec2(0.5, 0.0), lod).rgb;
    vec3 albedo = mix(encoded / 12.92, pow((encoded + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), encoded));
    ground = mix(ground, albedo, highCountry);
  }
  float floorDay = smoothstep(1380.0, 1410.0, uViewKm) * daylight;
  if (floorDay > 0.0) {
    // The low country between the ribs cools into the first slopes, without carrying the sea inland.
    // The southern fans reach farther east; keep the spine bend and already drawn banks out of this tint.
    float eastToe = mix(118.0, 365.0, smoothstep(15.0, 235.0, xz.y));
    float ribs = smoothstep(-963.0, -776.0, xz.x) * (1.0 - smoothstep(eastToe - 215.0, eastToe, xz.x)) *
      smoothstep(-679.0, -511.0, xz.y) * (1.0 - smoothstep(320.0, 469.0, xz.y));
    float clearBend = max(smoothstep(124.0, 205.0, abs(xz.x - 52.0)), smoothstep(89.0, 147.0, abs(xz.y - 12.0)));
    float floorLow = (1.0 - smoothstep(0.15, 0.36, height)) * (1.0 - smoothstep(0.028, 0.13, height - broad)) *
      (1.0 - smoothstep(0.26, 0.48, broad));
    float floorTint = floorDay * ribs * clearBend * floorLow * land * smoothstep(4.0, 24.0, coastKm) *
      saltGuard * shelfGuard * (1.0 - max(ribLips, upperShelf)) * smoothstep(150.0, 233.0, length(xz - uLava));
    vec3 coolStone = dot(ground, vec3(0.30, 0.55, 0.15)) * vec3(0.39, 0.66, 0.81);
    ground = mix(ground, coolStone, 0.74 * floorTint);
  }
#endif
  // (By night the bones are broad pale ranges under the moon, each in its whole body, as the high ground stands: not their crest lines alone.)
  float boneBody = joined * land * smoothstep(0.25, 0.45, height) * smoothstep(0.14, 0.32, dot(coarseGround, vec3(0.3, 0.55, 0.15)));
#ifdef BODYONLY
  // (The limbs are thin ranges: read no coarser than they are broad, they keep the skull's value under the moon.)
  if (uEmber.x > 0.0) boneBody = joined * land * smoothstep(0.2, 0.4, mix(height, (readWide(uReliefWide, clamp(uvWide, 0.0, 1.0), 2.5).b - 0.3) / 0.7, min(1.0, 1.7 * uEmber.x))) * smoothstep(0.14, 0.3, max(dot(coarseGround, vec3(0.3, 0.55, 0.15)), dot(readWide(uMapWide, clamp(uvWide, 0.0, 1.0), 3.0).rgb, vec3(0.3, 0.55, 0.15))));
#endif
  // At night the broad limestone remains legible, but retains the albedo of its gullies, talus and regolith.
  // A flat pale fill over the entire formation erased that geology before the camera's night exposure.
  float substrate = dot(body, vec3(0.3, 0.55, 0.15));
  float limestone = mix(0.31, 0.58, smoothstep(0.06, 0.5, substrate));
  vec3 moonstone = limestone * mix(vec3(0.91, 0.94, 1.0), vec3(1.02, 0.96, 0.86), smoothstep(0.28, 0.66, broad));
  ground = mix(ground, mix(vec3(0.56, 0.535, 0.475), moonstone, bodyForm), 0.72 * min(1.0, 1.7 * uEmber.x) * boneBody);

  // The shore distance also describes the small inland waterways. Across an open coast only one shore is near; across a
  // channel, an opposite pair of probes both land above water. Use this topology, not the narrow water's own elevation:
  // its blue channel is depth, so the ordinary river test misses it and puts a pair of ocean beaches up its banks.
  float bodyDrain = 0.0;
  float holdShore = smoothstep(0.27, 0.355, broadB) * bodyForm * (1.0 - inBed)
    * smoothstep(1.5, 2.0, lakeFar) * (1.0 - smoothstep(0.04, 0.22, strait)) * (1.0 - shut);
  if (holdShore > 0.0 && abs(coastKm) < 10.0) {
    vec2 reach = uRectWide.zw * max(7.0, 3.2 * pixelKm);
    vec2 east = vec2(reach.x, 0.0);
    vec2 south = vec2(0.0, reach.y);
    float a = shoreKm(readWide(uShoreWide, clamp(uvWide - east, 0.0, 1.0), 0.0).r, uBakeKm.x);
    float b = shoreKm(readWide(uShoreWide, clamp(uvWide + east, 0.0, 1.0), 0.0).r, uBakeKm.x);
    float c = shoreKm(readWide(uShoreWide, clamp(uvWide - south, 0.0, 1.0), 0.0).r, uBakeKm.x);
    float d = shoreKm(readWide(uShoreWide, clamp(uvWide + south, 0.0, 1.0), 0.0).r, uBakeKm.x);
    float enclosed = smoothstep(0.24, 2.6, max(min(a, b), min(c, d)));
    float bank = 1.0 - smoothstep(0.08, 2.25 * max(shoreEdge, 0.45), coastKm);
    bodyDrain = holdShore * enclosed * bank;
    float mud = (0.7 + 0.3 * nBay) * (1.0 - smoothstep(0.25, 2.0, coastKm));
    ground *= mix(vec3(1.0), vec3(0.72, 0.78, 0.79), 0.56 * bodyDrain * land * mud);
    river = max(river, bodyDrain * (1.0 - land));
  }
#endif
`;

/** Local deposits on top of the relief, not replacements for the range colours or the emissive drawings. */
export const BODY_PROVINCES = /* glsl */ `
#ifdef BODYONLY
  // The crossing program already uses the hardware's fragment sampler budget.
  // Start at zero as it gives way to the body, then reveal the deposits over the last kilometres of the fast rise.
  float provinceSeen = smoothstep(1380.0, 1410.0, uViewKm);
  if (provinceSeen > 0.0 && land > 0.0) {
    vec2 uvProvince = (xz - uProvinceRect.xy) * uProvinceRect.zw;
    float coverage = inside(uvProvince, 0.025);
    if (coverage > 0.0) {
      vec3 facies = textureLod(uBodyProvinces, uvProvince,
        max(0.0, groundLevel + log2(uProvinceRect.z * float(textureSize(uBodyProvinces, 0).x)))).rgb;
      float blend = provinceSeen * coverage * land * (1.0 - 0.72 * uEmber.x);
      float stone = dot(ground, vec3(0.30, 0.55, 0.15));
      // The oldest, oxidised flows keep a little warmth. Dense cooled basalt follows the younger lobes.
      vec3 oldFlow = stone * vec3(0.76, 0.67, 0.62);
      vec3 basalt = stone * vec3(0.39, 0.45, 0.51);
      ground = mix(ground, mix(oldFlow, basalt, smoothstep(0.02, 0.36, facies.g)),
        blend * smoothstep(0.02, 0.68, facies.r) * 0.76);
      // Carbonate rests on concave benches. The mouth shader below still owns the actual pits and their rims.
      float benches = smoothstep(0.016, 0.48, facies.b);
      vec3 lime = mix(vec3(0.26, 0.20, 0.14), vec3(0.48, 0.43, 0.34), smoothstep(0.05, 0.35, stone));
      ground = mix(ground, lime, 0.5 * blend * benches);
    }
    // Broken remnants of a higher shore use the Eye's mapped sediment and the existing slope. Do not draw a complete ring.
    if (inBed > 0.0 && lakeFar < 1.45 && bedKm > 0.0 && bedKm < 15.0) {
      float ledge = smoothstep(1.4, 3.8, bedKm) * (1.0 - smoothstep(8.0, 15.0, bedKm));
      float strata = smoothstep(0.25, 0.63, 0.67 * bedMap.g + 0.33 * nBay);
      float underWall = 1.0 - smoothstep(0.28, 0.69, length(relief.rg - 0.5));
      float dryBed = provinceSeen * inBed * land * ledge * strata * underWall * (1.0 - 0.85 * uEmber.x);
      ground = mix(ground, ground * vec3(1.21, 1.075, 0.86), 0.58 * dryBed);
    }
  }
#endif
`;

/** Finite differences of the actual terrain height in kilometres, at the scale where the ribs and valleys hold their depth.
 *  The original map normals mostly contain steep local cuts and were flattened over the larger landforms before baking.
 *  Preserve them as rock grain, but do not use them in place of the normal of the landform itself. */
export const BODY_LIGHT = /* glsl */ `
#ifdef BODY
  float bodySlope = uBodyRelief2.x * (1.0 - 0.65 * uEmber.x) * mix(0.55, 1.0, smoothstep(0.12, 0.5, height)) / (1.0 - 0.6 * (1.0 - uEmber.x) * smoothstep(0.3, 0.62, height));
#ifndef BODYONLY
  bodySlope /= mix(1.0, 0.55, lowness * wide);
#endif
  slope *= mix(1.0, bodySlope, joined);
  // (The salt of the pan lies damp and dark by night: no pale disc under the moon.)
  ground *= 1.0 - 0.45 * saltFlat * uEmber.x * joined;
  // (By night the moon lights the ranges in their whole body, broad, as it does the high ground of any land seen from orbit: the
  // body of a bone stands toward it, and the fine relief is a grain on that, not a wire drawing.)
  slope = mix(slope, mix(0.5, 0.2, boneBody) * slope, mix(uEmber.x, min(1.0, 1.7 * uEmber.x), boneBody) * joined) - uBodyRelief2.w * boneBody * uEmber.x * normalize(uMoonDir.xz);
  // Keep the land displaced only in its shading, not in the scene or through the low vapour.
  // Light the actual mass of each range, not both borders of a narrow painted stroke.
  float bodyCavity = 0.0;
  if (bodyForm > 0.0 && land > 0.0 && highCountry < 1.0) {
    float stepKm = max(9.0, 2.8 * pixelKm);
    vec2 stepUv = uRectWide.zw * stepKm;
    vec2 bdX = vec2(stepUv.x, 0.0);
    vec2 bdZ = vec2(0.0, stepUv.y);
#ifdef BODYONLY
#define BODY_ELEVATION uReliefWide
#else
#define BODY_ELEVATION uBodyRelief
#endif
    float a = readWide(BODY_ELEVATION, clamp(uvWide - bdX, 0.0, 1.0), 1.25).b;
    float b = readWide(BODY_ELEVATION, clamp(uvWide + bdX, 0.0, 1.0), 1.25).b;
    float c = readWide(BODY_ELEVATION, clamp(uvWide - bdZ, 0.0, 1.0), 1.25).b;
    float d = readWide(BODY_ELEVATION, clamp(uvWide + bdZ, 0.0, 1.0), 1.25).b;
#undef BODY_ELEVATION
    float banks = 0.25 * (a + b + c + d);
    float cavity = banks - relief.b;
    vec2 hills = (RELIEF_KM / (1.4 * stepKm)) * vec2(b - a, d - c);
    // Do not shade the numeric height jump from the blue elevation into the sea-wet depth channels.
    float upland = smoothstep(0.30, 0.385, min(min(a, b), min(c, d))) * smoothstep(1.0, 7.0, coastKm);
    float coupled = bodyForm * land * upland;
    // Broad relief distinguishes mountain systems from incision in a plain. The same sky cannot be occluded equally by both.
    float rangeMass = smoothstep(0.16, 0.43, broad);
    bodyCavity = smoothstep(0.008, 0.073, cavity) * coupled * mix(0.40, 1.0, rangeMass);
    vec2 rockGrain = relief.rg - 0.5;
    float night = smoothstep(0.0, 1.0, uEmber.x);
    vec2 hillNormal = hills * mix(mix(1.0, 1.83, rangeMass), 0.63, night) + rockGrain * mix(0.26, 0.12, night);
    slope = mix(slope, hillNormal, 0.82 * coupled);
  }
  slope = mix(slope, (mappedRock.rg - 0.5) * (1.0 / 0.32), highCountry);
#endif
`;

/** The reach of the ranges' shadows from orbit. */
export const BODY_CAST = /* glsl */ `
#ifdef BODY
  castKm *= mix(1.0, uBodyRelief2.y, joined);
  castKm = mix(castKm, mappedRock.b * mappedRock.b * 2.0 * RELIEF_DRAWN, highCountry);
#endif
`;

/** How high the wet plain that lies as dark as the sea by night reaches: the body's own country is low over most of its width,
 *  and only its coastal flats are that plain. (The old maps' figure where they are drawn.) */
export const BODY_WET = /* glsl */ `
#ifdef BODY
mix(0.34, 0.045, smoothstep(940.0, 1380.0, uViewKm))
#else
0.34
#endif
`;

/** The pan of the hips from orbit: salt on the level floor of its basin and no higher, so its shore is the foot of the ranges
 *  round it, broken by their headlands, and nothing of it lies as a haze on the country beyond. */
export const BODY_PAN = /* glsl */ `
#ifdef BODY
  // (From orbit the plate of the hips is the floor of its basin and no ellipse: salt lies where the ground is level, out along the
  // valleys that open on it, and the ranges stand into it as headlands. The red is a branching mark on it, thinner than the plate.)
  if (joined > 0.0) {
    float reach = length(fromPan / vec2(212.0, 168.0)) + 0.55 * (vnoise(xz / 95.0 + 3.0) - 0.5) + 0.25 * (vnoise(xz / 31.0 + 9.0) - 0.5);
    float plate = (1.0 - smoothstep(0.8, 1.3, reach)) * (1.0 - smoothstep(PAN_LOW, PAN_HIGH, height)) * land;
    panAt = mix(panAt, plate, joined);
    rawBrine -= PAN_THIN * joined;
  }
#endif
`;

/** From orbit each vent is a point of light that lights the rock round it: the slopes that face it, by the rock's own colour, and
 * under the light of the day on the crests. As the day ends it goes, and by night the fire's own drawing stands as it was. */
export const BODY_VENTS = /* glsl */ `
#ifdef BODY
  if (joined > 0.0 && uDusk < 0.5 && d0 < 160000.0) {
    float lit = exp(-d0 / 4200.0) * 1.3 * swell * clamp(0.18 + 3.0 * dot(slope, fromLava / (sqrt(d0) + 1.0)), 0.0, 2.0);
    for (int i = 0; i < 6; i++) {
      vec3 vent = VENTS[i];
      vec2 q = fromLava - vent.xy;
      float dd = dot(q, q);
      float answer = 0.72 + 0.2 * vnoise(vec2(uTime * (0.17 + 0.06 * float(i)), 31.0 + 7.3 * float(i)));
      lit += exp(-dd / (2600.0 * vent.z)) * 1.6 * vent.z * answer * clamp(0.18 + 3.0 * dot(slope, q / (sqrt(dd) + 1.0)), 0.0, 2.0);
    }
    glow += vec3(1.0, 0.36, 0.08) * VENT_LIGHT * lit * land * joined * (1.0 - smoothstep(0.0, 0.5, uDusk)) * (0.25 + 2.2 * dot(ground, vec3(0.3, 0.6, 0.1)));
  }
#endif
`;

/** From orbit the surf is a white line that can be seen: broader than a pixel, bright, on the reaches the open sea beats on (headlands and straight
 *  coasts, not the heads of bays) and not on the others, never up a river or on shut water. */
export const BODY_SURF = /* glsl */ `
#ifdef BODY
  if (joined > 0.0 && high && coastKm <= 0.0 && -coastKm < 2.4 * lineKm) {
    float beaten = (1.0 - smoothstep(0.25, 0.31, broadB)) * smoothstep(0.42, 0.64, readTile(uCloudTile, xz / 230.0 + vec2(0.63, 0.21) + uTime * vec2(0.0004, 0.0003), 1.0 / 230.0, 0.0).b) * smoothstep(0.3, 0.55, vnoise(xz / 9.0 + uTime * 0.05));
    float breaker = (1.0 - smoothstep(0.6 * lineKm, 2.2 * lineKm, -coastKm)) * (1.0 - land) * (1.0 - river) * (1.0 - drowned) * beaten * coastSeen * (1.0 - shut) * smoothstep(1.3, 1.8, lakeFar);
    surf = max(surf, SURF_SEEN * breaker * joined * (1.0 - bodyDrain));
  }
#endif
`;

/** The view height, km, from which the program that crosses to the body's pictures draws (JOIN_FROM above). */
export const BODY_FROM = 700;
