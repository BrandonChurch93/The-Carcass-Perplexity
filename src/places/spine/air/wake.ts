import { secondsInPlace } from '../../../film/cut';
import { UNIT } from '../shared/anchors';

const wakeTime = (frame: number): string => secondsInPlace(UNIT, frame).toFixed(5);

export const STONE_WAKE_GLSL = /* glsl */ `
#if RIDGE_GUSTS == 1
// Centre of the isolated half-metre stone in the seeded snowfield, in metres.
const vec3 WAKE_STONE = vec3(-547.985, 19.662, 334.611);

float stoneGust() {
  return smoothstep(${wakeTime(7592)}, ${wakeTime(7603)}, uTime) * (1.0 - smoothstep(${wakeTime(7636)}, ${wakeTime(7656)}, uTime));
}

vec2 stoneFlow(vec2 at, vec2 down) {
  vec2 off = at - WAKE_STONE.xz;
  return vec2(dot(down, off), dot(vec2(-down.y, down.x), off));
}

float stoneLee(vec2 b) {
  float lengthwise = smoothstep(0.24, 0.44, b.x) * (1.0 - smoothstep(1.23, 2.04, b.x));
  return lengthwise * (1.0 - smoothstep(0.11, 0.42, abs(b.y)));
}

float stoneFaceGap(vec3 hit) {
  vec3 box = abs(hit - WAKE_STONE) / vec3(0.33, 0.27, 0.29);
  return smoothstep(1.0, 1.34, max(box.x, max(box.y, box.z)));
}

float stoneShoulder(float x) {
  float diverge = smoothstep(-0.56, 0.34, x);
  return mix(0.22 + 0.18 * diverge, 0.035, smoothstep(0.64, 2.20, x));
}

vec4 stoneWake(vec3 ro, vec3 rd, float end, float gust) {
  vec4 empty = vec4(0.0, 0.0, 0.0, 1.0);
  if (end <= 5.0 || gust <= 0.0) return empty;
  vec2 down = normalize(uWind.xz);
  vec3 center = WAKE_STONE + vec3(0.72 * down.x, 0.0, 0.72 * down.y);
  vec3 to = center - ro;
  float nearWake = dot(rd, to);
  vec3 away = to - nearWake * rd;
  if (dot(away, away) > 2.95 || nearWake + 1.72 < 5.0 || nearWake - 1.72 >= end) return empty;
  // Hold the opaque face. Air at the foot can bend round it without fogging the stone itself.
  float behindFace = stoneFaceGap(ro + rd * end);
  if (behindFace <= 0.0) return empty;
  vec2 view = vec2(dot(rd.xz, down), dot(rd.xz, vec2(-down.y, down.x)));
  if (abs(view.y) < 0.22) return empty;
  vec2 focus = stoneFlow((ro + rd * nearWake).xz, down);
  float age = max(0.0, uTime - ${wakeTime(7600)});
  float optical = 0.0;
  for (int arm = 0; arm < 2; arm++) {
    float side = arm == 0 ? -1.0 : 1.0;
    float speed = uWind.w * (arm == 0 ? 0.138 : 0.190);
    float crossAt = (side * stoneShoulder(focus.x) - focus.y) / view.y;
    crossAt = (side * stoneShoulder(focus.x + view.x * crossAt) - focus.y) / view.y;
    float extent = 0.27 / abs(view.y);
    float first = max(nearWake + crossAt - extent, 5.0);
    float last = min(nearWake + crossAt + extent, end);
    float span = last - first;
    if (span <= 0.0) continue;
    for (int i = 0; i < 2; i++) {
      float node = i == 0 ? 0.211325 : 0.788675;
      vec3 at = ro + rd * (first + node * span);
      vec2 b = stoneFlow(at.xz, down);
      float reach = smoothstep(-0.49, -0.11, b.x) * (1.0 - smoothstep(1.62, 2.34, b.x));
      reach *= 0.31 + 0.69 * smoothstep(0.14, 0.72, b.x);
      if (reach <= 0.0) continue;
      // The arms round the shoulders at different heights, then converge. The innermost lee stays open.
      float widen = smoothstep(-0.54, 0.36, b.x);
      float mergeAt = smoothstep(0.60, 2.20, b.x);
      float separate = 1.0 - smoothstep(0.032, 0.22, abs(b.y - side * stoneShoulder(b.x)));
      if (separate <= 0.0) continue;
      float h = at.y - landAt(at.xz).r;
      float lift = 0.046 + (arm == 0 ? 0.067 : 0.105) * widen * (1.0 - mergeAt);
      float onGround = smoothstep(-0.024, 0.026, h) * (1.0 - smoothstep(lift, lift + 0.112, h));
      if (onGround <= 0.0) continue;
      float clearance = smoothstep(1.7 * uClear.z, 2.1 * uClear.z, length(at.xz - uClear.xy));
      float atFront = b.x - speed * age;
      float packet = 0.29 + 0.71 * exp(-2.25 * atFront * atFront);
      vec4 carried = noise(vec3(0.36 * atFront + 0.31 * float(arm), 0.53 * b.y + 0.26, 0.61 + 0.18 * age));
      float torn = smoothstep(0.30, 0.65, 0.68 * carried.g + 0.32 * carried.a);
      optical += reach * separate * onGround * torn * packet * clearance * (1.0 - 0.48 * mergeAt) * 0.5 * span;
    }
  }
  float alpha = 1.0 - exp(-optical * 3.61 * behindFace * gust * uShow.w);
  return vec4(alpha * 1.01 * skyOn(1.0, rd), 1.0 - alpha);
}
#endif
`;
