import { LIP_BAY } from '../land/height';
import { DEG } from '../layout';

// The shelf and the shaft are one solid. The refracted eye stops at the first contact, not at the projected edge of the shelf.
export const SHAFT_GLSL = /* glsl */ `
#if EYE_EDGE
uniform sampler2D tShaftRock;
uniform sampler2D tShaftRockNh;
// Coordinates in metres along the lip, measured across it toward the shelf, and down from the water.
// The submerged part of the projecting shelf extends farther into the lake than its crust. Its end wall turns nearly square to the shelf.
const float SHAFT_BAY = ${((180 - LIP_BAY) * DEG * 480).toFixed(5)};
float shaftJoin(float a, float b, float e) {
  float h = max(e - abs(a - b), 0.0) / e;
  return max(a, b) + 0.25 * e * h * h;
}

float shaftBody(vec2 aw, float d) {
  float side = aw.x - SHAFT_BAY;
  float shoulder = 1.0 - smoothstep(-2.6, 3.8, side);
  float joint = vnoise(vec2(side * 0.84 + 12.8, d * 0.16 + 5.1));
  float seam = vnoise(vec2(aw.y * 0.58 + 7.1, d * 0.31 - 2.9));
  float apron = aw.y + mix(0.44, 0.77, shoulder) * d / (1.0 + 0.027 * max(d, 0.0)) - 0.12 + 0.39 * (joint - 0.5);
  // The nose, end wall and crown constrain the same body. The crown plunges as the tongue projects farther from the dry shelf.
  float stratum = sin(d * 1.45 + side * 0.11 + 1.35 * (seam - 0.5));
  float fault = 0.57 * (seam - 0.5) + 0.37 * (joint - 0.5) + 0.13 * (smoothstep(-0.74, 0.45, stratum) - 0.5);
  float cleft = -1.16 + 0.237 * d - side + fault;
  float nose = aw.y + 5.73 + 0.52 * d + 0.53 * (joint - 0.5);
  float crown = d - 0.62 + min(0.0, aw.y) * 0.52 + 0.31 * (seam - 0.5);
  float tongue = -shaftJoin(shaftJoin(-cleft, -nose, 0.42), -crown, 0.25);
  return shaftJoin(apron, tongue, 0.31);
}

vec2 shaftSolid(vec2 aw, float d) {
  return vec2(shaftBody(aw, d), d - 0.12);
}

float shaftInside(vec2 aw, float d) {
  vec2 s = shaftSolid(aw, d);
  return min(s.x, s.y);
}

float shaftHit(vec2 aw, vec2 run) {
  // Take short brackets on the lip and lengthen them into the water. Beyond this range no distinct rock is returned.
  float lo = 0.0;
  float hi = 0.11;
  float below = shaftInside(aw, lo);
  for (int i = 0; i < 15; ++i) {
    float above = shaftInside(aw + hi * run, hi);
    if (above >= 0.0) {
      for (int j = 0; j < 6; ++j) {
        float mid = 0.5 * (lo + hi);
        float m = shaftInside(aw + mid * run, mid);
        if (m >= 0.0) { hi = mid; above = m; }
        else { lo = mid; below = m; }
      }
      return mix(lo, hi, clamp(-below / max(above - below, 1e-5), 0.0, 1.0));
    }
    lo = hi;
    below = above;
    hi += 0.11 + 0.33 * hi;
  }
  return 42.0;
}

vec3 shaftWallAt(vec2 face, vec2 horiz, vec2 vert, vec2 dims, out vec3 detail) {
  vec2 faceScale = vec2(1.0 / 11.8, -1.0 / 10.4);
  vec2 texScale = faceScale * dims;
  vec2 uv = vec2(0.28, 0.89) + face * faceScale;
  float lod = levelOf(vec2(horiz.x, vert.x) * texScale, vec2(horiz.y, vert.y) * texScale) + 0.72;
  detail = textureLod(tShaftRockNh, uv, lod).rgb - 0.5;
  return textureLod(tShaftRock, uv, lod).rgb;
}

vec3 shaftLight(vec2 aw, vec2 run, vec2 aGrad, vec2 across, float d, float fall, vec3 skyDown, float open) {
  vec3 scatter = uDeep * skyDown * open;
  if (d >= 25.0) return scatter;
  vec2 hit = aw + d * run;
  vec2 s = shaftSolid(hit, d);
  float onFace = smoothstep(-0.075, 0.075, s.y - s.x);
  float da = (shaftBody(hit + vec2(0.095, 0.0), d) - shaftBody(hit - vec2(0.095, 0.0), d)) / 0.19;
  float dw = (shaftBody(hit + vec2(0.0, 0.095), d) - shaftBody(hit - vec2(0.0, 0.095), d)) / 0.19;
  float dd = (shaftBody(hit, d + 0.095) - shaftBody(hit, d - 0.095)) / 0.19;
  // Differentiate the struck face using the pre-branch pixel footprint. A near-tangent look is deliberately softened.
  vec2 faceG = dw * across + da * aGrad;
  float motion = dd + dot(run, vec2(da, dw));
  vec2 depthFoot = -vec2(dot(faceG, gFx), dot(faceG, gFy)) / max(motion, 0.12);
  vec2 alongFoot = vec2(dot(aGrad, gFx), dot(aGrad, gFy)) + run.x * onFace * depthFoot;
  vec2 acrossFoot = vec2(dot(across, gFx), dot(across, gFy)) + run.y * onFace * depthFoot;
  vec2 wallSize = vec2(textureSize(tShaftRock, 0));
  float endWeight = smoothstep(0.14, 0.85, abs(da) / max(abs(dw) + abs(da), 1e-4));
  vec3 wall = vec3(0.0);
  vec3 detail = vec3(0.0);
  vec3 local;
  if (endWeight < 0.999) {
    wall += (1.0 - endWeight) * shaftWallAt(vec2(hit.x - SHAFT_BAY, d), alongFoot, depthFoot, wallSize, local);
    detail += (1.0 - endWeight) * local;
  }
  if (endWeight > 0.001) {
    wall += endWeight * shaftWallAt(vec2(hit.y + 3.68, d), acrossFoot, depthFoot, wallSize, local);
    detail += endWeight * local;
  }
  // The dry cliff gives the rock its bedding. The return through the water, not the source picture, gives it its cool depths.
  wall *= vec3(1.02, 0.97, 0.85) * (0.91 + 0.36 * detail.z);
  vec3 faceN = normalize(vec3(-faceG.x, dd, -faceG.y));
  vec3 faceUp = normalize(mix(vec3(0.0, 1.0, 0.0), faceN, onFace));
  // Little faces in the bedding see different parts of the sky. Keep their inclination under that of the struck wall itself.
  vec3 strike = normalize(vec3(faceN.z + 1e-4, 0.0, -faceN.x));
  faceUp = normalize(faceUp + onFace * (0.41 * detail.x * strike + 0.62 * detail.y * cross(faceN, strike)));
  vec2 capSize = vec2(textureSize(tSinter, 0)) / 3.5;
  vec3 cap = textureLod(tSinter, hit / 3.5 + 0.3, levelOf(vec2(alongFoot.x, acrossFoot.x) * capSize, vec2(alongFoot.y, acrossFoot.y) * capSize)).rgb;
  vec3 rock = mix(cap * vec3(0.91, 0.94, 0.95), wall, onFace * (1.0 - 0.7 * smoothstep(0.74, 0.98, faceN.y)));
  vec3 light = refract(-uSunDir, vec3(0.0, 1.0, 0.0), 0.752);
  vec2 towardSun = -vec2(dot(light.xz, aGrad), dot(light.xz, across)) / max(-light.y, 0.6);
  float shadeNear = shaftInside(hit + 0.38 * towardSun, d - 0.38);
  float shadeFar = shaftInside(hit + 1.18 * towardSun, d - 1.18);
  float sunlit = 1.0 - 0.50 * smoothstep(-0.21, 0.1, max(shadeNear, shadeFar));
  float skyView = 0.64 + 0.36 * max(faceUp.y, 0.0);
  vec3 skyThrough = mix(skyDown, dot(skyDown, vec3(0.3, 0.5, 0.2)) * vec3(1.23, 1.0, 0.83), 0.61);
  vec3 viewerPath = exp(-uAbsorb * (d / fall));
  // The end wall sees the pale shelf across its own shadow. Much of that light is lost before it reaches the bottom of the cut.
  vec3 bounced = (0.34 * endWeight * (1.0 - max(faceUp.y, 0.0))) * uSunColour * exp(-uAbsorb * (0.7 * d + 1.9));
  vec3 ambient = (1.50 * skyView * open) * rock * (skyThrough * exp(-uAbsorb * d) + bounced);
  vec3 direct = (0.83 * sunlit * max(dot(-light, faceUp), 0.0)) * rock * uSunColour * exp(-uAbsorb * d / max(-light.y, 0.6));
  vec3 seen = (ambient + direct) * viewerPath / 3.14159 + scatter * (1.0 - viewerPath * exp(-uAbsorb * d));
  float towardVoid = smoothstep(9.5, 25.0, d);
  // A tangential view of a fractured stratum has partial cover, not the sharp edge of a cutout.
  towardVoid = max(towardVoid, onFace * (1.0 - smoothstep(0.005, 0.16, motion)) * smoothstep(0.9, 4.0, d));
  return mix(seen, scatter, towardVoid);
}
#endif
`;
