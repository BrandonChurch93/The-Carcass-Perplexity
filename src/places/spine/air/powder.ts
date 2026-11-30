import { EXIT, tipOf } from '../ridge';
import { spire, tube } from '../shared/anchors';

const portal = tube(EXIT, 0, 0);
const beyond = tube(EXIT + 20, 0, 0);
const second = tipOf(spire(2));
const v3 = (p: readonly number[]): string => `vec3(${p.map(v => v.toFixed(4)).join(', ')})`;
const front = [beyond[0] - portal[0], 0, beyond[2] - portal[2]];

export const POWDER_GLSL = /* glsl */ `
#if CANAL_POWDER == 1
const vec3 CANAL_EXIT = ${v3(portal)};
const vec3 CANAL_FORWARD = normalize(${v3(front)});

// Chords through compact world-space bursts. A wall can stop a ray partway through a burst rather than switch it off at its center.
vec4 powderBank(vec3 ro, vec3 rd, float entry, float end, mat3 axes, vec3 centre, vec3 radii, vec3 rhythm, vec3 cold) {
  vec3 local = (axes * (ro - centre)) / radii;
  vec3 dir = (axes * rd) / radii;
  float aa = dot(dir, dir);
  float nearest = -dot(local, dir) / aa;
  vec3 nearestP = local + dir * nearest;
  float room = 1.0 - dot(nearestP, nearestP);
  if (room <= 0.0) return vec4(0.0, 0.0, 0.0, 1.0);
  float width = sqrt(room / aa);
  float first = max(entry, nearest - width);
  float last = min(end, nearest + width);
  float span = last - first;
  if (span <= 0.0) return vec4(0.0, 0.0, 0.0, 1.0);

  vec3 colour = vec3(0.0);
  float kept = 1.0;
  for (int i = 0; i < 3; i++) {
    float frac = i == 0 ? 0.112702 : i == 1 ? 0.5 : 0.887298;
    float weight = i == 1 ? 0.444444 : 0.277778;
    float d = first + frac * span;
    vec3 p = local + dir * d;
    float shell = max(1.0 - dot(p, p), 0.0);
    // Broad rolls select the gust. Finer torn edges travel faster, fray downwind and never change the position of the bank itself.
    vec3 q = p * vec3(1.25, 0.38, 0.62) + rhythm.z;
    q.x -= uTime * (0.72 * uWind.w / radii.x) * 1.25;
    vec4 billow = noise(q);
    q.y += 0.15 * (billow.a - 0.5);
    vec3 thread = q * vec3(1.72, 4.6, 3.0) + vec3(-uTime * 0.17, 0.39, 0.13);
    vec4 torn = noise(thread);
    float edge = smoothstep(0.44, 0.72, 0.72 * torn.g + 0.28 * torn.a);
    // The brightest snow is folded into a thin lip. Let it turn and break as the larger roll goes by.
    float lip = p.y + 0.32 * (billow.a - 0.5) + 0.14 * sin(2.4 * p.x + 1.9 * p.z + 6.0 * rhythm.z);
    float fold = (1.0 - smoothstep(0.05, 0.30, abs(lip))) * smoothstep(0.39, 0.67, torn.g);
    float density = smoothstep(0.34, 0.64, billow.g) * (0.46 * edge + 1.13 * fold) * shell * shell;
    if (density <= 0.0001) continue;
    float rim = smoothstep(-0.11, 0.17, torn.g - noise(thread + vec3(0.032, 0.09, -0.045)).g);
    float opacity = 1.0 - exp(-rhythm.x * span * weight * density * uShow.w);
    colour += kept * opacity * cold * mix(0.70, rhythm.y, max(rim, 0.81 * fold));
    kept *= 1.0 - opacity;
  }
  return vec4(colour, kept);
}

vec4 canalPowder(vec3 ro, vec3 rd, float end) {
  vec3 mouth = CANAL_EXIT;
  vec3 alongExit = CANAL_FORWARD;
  float facing = dot(rd, alongExit);
  if (facing <= 0.1) return vec4(0.0, 0.0, 0.0, 1.0);
  float entry = max(0.0, (dot(mouth - ro, alongExit) + 7.0) / facing);
  if (end <= entry) return vec4(0.0, 0.0, 0.0, 1.0);
  vec3 down = normalize(vec3(uWind.x, -0.24, uWind.z));
  vec3 flank = normalize(vec3(down.z, 0.0, -down.x));
  mat3 axes = transpose(mat3(down, cross(down, flank), flank));
  vec3 cold = 0.90 * skyOn(1.0, rd);
  // Snow from the outer lip, off the shoulder and below the next fin. The dark gaps keep the rock and the last-light slit legible.
  vec4 low = powderBank(ro, rd, entry, end, axes, mouth + vec3(105.0, 1.25, 23.0), vec3(48.0, 3.5, 30.0), vec3(0.033, 2.45, 0.13), cold);
  vec4 middle = powderBank(ro, rd, entry, end, axes, mouth + vec3(94.0, 10.5, 29.0), vec3(49.0, 4.6, 25.0), vec3(0.027, 2.18, 0.51), cold);
  vec4 fin = powderBank(ro, rd, entry, end, axes, ${v3(second)} + vec3(-82.0, -33.0, -39.0), vec3(108.0, 16.0, 73.0), vec3(0.008, 1.71, 0.72), cold);
  return vec4(low.rgb + low.a * (middle.rgb + middle.a * fin.rgb), low.a * middle.a * fin.a);
}

// Two rooted shelves of fine snow, separated by open air and cut by whatever lies before them.
vec4 canalFilaments(vec3 ro, vec3 rd, float end) {
  vec3 mouth = CANAL_EXIT;
  vec3 alongExit = CANAL_FORWARD;
  float facing = dot(rd, alongExit);
  if (facing <= 0.1) return vec4(0.0, 0.0, 0.0, 1.0);
  vec3 side = vec3(alongExit.z, 0.0, -alongExit.x);
  vec2 flow = normalize(vec2(dot(uWind.xz, side.xz), -0.28));
  vec2 crossFlow = vec2(-flow.y, flow.x);
  vec3 snow = 1.54 * skyOn(1.0, rd);
  vec3 light = vec3(0.0);
  float kept = 1.0;
  float reach = dot(mouth - ro, alongExit);
  float pixel = 3.6 * uInvProjection[1][1] / float(textureSize(tDepth, 0).y);
  for (int j = 0; j < 2; j++) {
    float scale = j == 0 ? 1.0 : 1.83;
    vec3 center = j == 0 ? vec3(86.0, 12.7, 21.0) : vec3(154.0, 17.1, 60.0);
    float d = (reach + dot(center, alongExit)) / facing;
    if (d < 0.0 || d >= end) continue;
    vec3 off = ro + rd * d - (mouth + center);
    vec2 p = vec2(dot(off, side), off.y);
    vec2 bound = p / vec2(32.0 * scale, 14.0 * scale);
    float room = 1.0 - dot(bound, bound);
    if (room <= 0.0) continue;
    float crossWind = dot(p, crossFlow) / (0.46 * scale);
    float row = floor(crossWind);
    ivec2 lane = ivec2(int(row), 252 + j);
    float speed = uWind.w * (0.59 + 0.28 * rnd(lane, 7u));
    float swept = (dot(p, flow) - speed * uTime) / (1.04 * scale) + 99.0 * rnd(lane, 11u);
    float cell = floor(swept);
    ivec2 grain = ivec2(int(cell), lane.x * 3 + lane.y * 199);
    float gate = rnd(grain, 13u);
    if (gate >= 0.45) continue;
    float lengthOf = 0.29 + 0.54 * rnd(grain, 27u);
    float start = (1.0 - lengthOf) * rnd(grain, 31u);
    float sh = (swept - cell - start) / lengthOf;
    if (sh <= 0.0 || sh >= 1.0) continue;
    float centerLine = 0.36 + 0.28 * rnd(grain, 59u) + 0.075 * (sh - 0.5) * (sh - 0.5);
    float delta = (crossWind - row - centerLine) * 0.46 * scale;
    float narrow = (0.027 + 0.042 * rnd(grain, 83u)) * scale;
    float drawn = max(narrow, pixel * d);
    if (abs(delta) >= 2.4 * drawn) continue;
    float gust = noise(vec3(0.047 * (p.x + 11.0 * uTime), p.y * 0.07, 0.31 + 0.27 * float(j))).g;
    if (gate >= 0.45 * smoothstep(0.32, 0.67, gust)) continue;
    float head = 6.75 * sh * sh * (1.0 - sh);
    float flake = exp(-delta * delta / (drawn * drawn)) * (narrow / drawn) * head;
    float lightness = vec2(0.44, 0.32)[j] * (0.45 + 0.55 * rnd(grain, 107u));
    float alpha = flake * lightness * smoothstep(0.0, 0.53, room) * smoothstep(0.0, 3.1 * scale, end - d) * uShow.w;
    light += kept * alpha * snow;
    kept *= 1.0 - alpha;
  }
  return vec4(light, kept);
}
#endif
`;
