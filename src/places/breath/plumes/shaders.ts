// The gill-plumes in the light of the rig: wet threads in pointed locks on limbs of pale flesh, near black in the heart of the bush, ruby
// where the low sun comes through. Close hanging fronds have a closed section; the distant strips turn to the lens.
// The sway is in the vertex shader and is a function of the time alone: gusts cross the shelf and pass through a bush from its windward
// side to its lee, the limbs lean and spring back, each lock swings after its limb, and the breath of the shaft lifts it all.
import { NOISE_GLSL, RIG_GLSL } from '../shared/glsl';
import { CROWN_SKIN } from './crown-skin';

/** Where a point of a bush is at a time. The sway is one field over the whole bush: a place is moved by where it is (`p`, at rest), by
 *  how far along the forking it is (`u`: 0 at the holdfast, 1 at the end of a stalk, more on the branchlets) and by its stalk's phase, so
 *  that whatever is rooted on a limb stays on it. Shared by the strips, the tubes and the drops. */
export const SWAY_GLSL = /* glsl */ `
uniform float uSeconds;
uniform float uSurge;
uniform vec2 uWind;
uniform float uStagger;
#ifdef LIP_GUST
uniform float uLipGust;
float pressure(float t) {
  return smoothstep(-0.27, 0.015, t) * (1.0 - smoothstep(0.055, 0.49, t));
}
vec2 gustFront(vec3 p, float u, float phase, float t) {
  // The pressure arrives across the shelf from the east. It reaches the leeward plant last; every stalk and fork yields on its own delay.
  vec2 at = p.xz - vec2(-33.4, -2.0);
  float crosswind = dot(at, vec2(-uWind.y, uWind.x));
  float clock = t - 0.18 * dot(at, uWind) - 0.045 * crosswind - 0.19 * fract(phase * 2.71) - 0.18 * u;
  float first = clock - 12.26;
  float second = clock - 13.09 + 0.14 * fract(phase * 3.13);
  float peak = pressure(first) + 0.78 * pressure(second);
  float return_ = pressure(first - 0.49) + 0.67 * pressure(second - 0.46);
  return vec2(peak, return_) * (1.0 - smoothstep(13.81, 14.17, t));
}
#endif
// The wind at a place, 0 in a lull to 1 in a gust: three trains of gusts of unlike length that travel to the lee at their own pace,
// the longest 19 m from crest to crest at 4 m/s, the shortest shorter than a bush, so a gust is seen to go through it.
float gustAt(vec2 xz, vec2 lee, float t) {
  float down = dot(xz, lee);
  float cross_ = xz.x * lee.y - xz.y * lee.x;
  float a = sin(down * 0.33 + cross_ * 0.07 - t * 1.31);
  float b = sin(down * 0.87 - cross_ * 0.31 - t * 2.63 + 1.7);
  float c = sin(down * 2.3 + cross_ * 0.9 - t * 5.3 + 0.6);
  return clamp(0.46 + 0.3 * a + 0.2 * b * (0.6 + 0.4 * a) + 0.05 * c, 0.0, 1.0);
}
vec3 swayAt(vec3 p, vec4 bush, float tall, float u, float phase, float t, float surge) {
  float r = max(length(p - bush.xyz) / tall - 0.1, 0.0);
  float a = r * r;
  float uu = u * u;
  // In the lulls the shaft draws the air inward; the rest comb and the small stirring keep that lean.
  vec2 lee = -normalize(bush.xz);
  // A gust does not take the bush as one: each stalk stands in its own air, answers a little after it comes, and the bend runs out along
  // the limb from the holdfast. A stiff stalk bows only at the gust's height and is up again early; a slack one stays down longer.
  // That is worked for the plume the lens stands by (uStagger 1); the growth seen from far off moves as it did.
  float g = gustAt(p.xz + lee * (uStagger * (1.6 * fract(phase * 5.3) - 0.8)), lee, t - uStagger * (0.3 * fract(phase * 2.9) + 0.2 * u));
  g = pow(g, mix(1.0, 0.85 + 0.4 * fract(phase * 4.3), uStagger));
  float give = mix(1.0, 0.85 + 0.35 * fract(phase * 7.1), uStagger);
  // The stalk leans with the gust and springs back on its own beat, the spring running out to its end; no two stalks keep time.
  float beat = 1.5 + 0.5 * fract(phase * 3.7);
  float own = sin(t * beat - u * 2.6 + phase) + 0.4 * sin(t * beat * 2.3 - u * 5.0 + phase * 1.9);
  float whole = sin(t * 0.83 + bush.w - r * 1.7);
  // The plume by the lens stands a little further over to the lee than its limbs were grown: it has been blown that way all its life.
  float bend = (0.28 * give * (g - 0.4) + 0.05 * whole + 0.08 * uStagger) * a + 0.036 * own * (0.35 + g) * uu;
  vec2 push = lee * (bend * tall);
  // Leaning over, an arched limb goes down; let go, it comes up again.
  float lift = (-0.45 * bend + 0.012 * own * (0.35 + g) * uu) * tall;
  // The breath of the shaft comes up past the lip: everything is thrown up and outward and shakes as it passes. Between its breaths
  // the warm air still rises past the lip.
  vec2 away = normalize(p.xz);
  float shake = 0.6 + 0.4 * sin(t * 6.3 - r * 7.0 + bush.w * 3.1);
  float rise = surge * shake + 0.1 * sin(t * 2.3 - r * 3.0 + bush.w * 1.9);
  push += away * (0.17 * rise * tall * (a + 0.4 * uu));
  lift += 0.1 * rise * tall * (a + 0.5 * uu);
  // The fine ends shiver: short waves run down the wind through the bush, and only what is thin and far out answers them.
  float down = dot(p.xz, lee);
  float fine = max(u - 0.55, 0.0);
  fine *= fine;
  float w1 = sin(down * 4.3 + p.y * 2.1 - t * 3.4 + phase);
  float w2 = sin(down * 9.1 - p.y * 5.3 - t * 5.9 + phase * 2.3);
  push += lee * (0.014 * tall * (w1 + 0.4 * w2) * (0.25 + g) * fine);
  lift += 0.006 * tall * (w2 - 0.6 * w1) * (0.25 + g) * fine;
#ifdef LIP_GUST
  if (uLipGust > 0.5 && t < 14.17) {
    vec2 front = gustFront(p, u, phase, t);
    float spring = 0.84 + 0.32 * fract(phase * 3.79);
    float exposed = smoothstep(0.05, 0.82, dot(p.xz - bush.xz, -uWind) / tall);
    float flex = (0.58 * a + 0.25 * uu) * spring;
    // A stalk combed toward the shaft lifts its arch as the outward gust pulls against that curve, then springs down again.
    push += uWind * (tall * flex * (0.16 * front.x - 0.05 * front.y) * (0.39 + 0.61 * exposed));
    lift += tall * flex * (0.17 * front.x - 0.077 * front.y);
  }
#endif
  return p + vec3(push.x, lift, push.y);
}
// A strip: rooted at a, it leaves along b and is turned by c (a + b s + c s s). One that carries nothing (sway.z is not negative) swings
// at its end to the lee in a gust, a moment after its limb has moved, and trembles on its own.
vec3 stripAt(vec3 a, vec3 b, vec3 c, vec4 sway, vec4 bush, float tall, float s, float t, float surge, out vec3 tangent) {
  vec3 rest = a + b * s + c * (s * s);
  tangent = b + 2.0 * s * c;
  vec3 p = swayAt(rest, bush, tall, mix(sway.x, sway.y, s), sway.w, t, surge);
  if (sway.z >= 0.0) {
    float len = length(b);
    vec2 lee = -normalize(bush.xz);
    float g = gustAt(a.xz, lee, t - 0.22);
    float swing = 0.4 * (g - 0.4) + (0.05 * sin(t * 2.9 + sway.z) + 0.015 * sin(t * 5.3 + sway.z * 2.7)) * (0.3 + g);
    vec3 bent = vec3(lee.x * swing, 0.16 * max(g - 0.4, 0.0) + 0.4 * surge, lee.y * swing) * len;
#ifdef LIP_GUST
    if (uLipGust > 0.5 && t < 14.17) {
      float slack = fract(sway.z * 4.13);
      vec2 front = gustFront(rest, mix(sway.x, sway.y, s), sway.w, t - (0.09 + 0.16 * slack)) * (1.0 - smoothstep(13.92, 14.17, t));
      float flutter = sin(t * (9.4 + 4.1 * slack) + sway.z + s * 1.7) * front.x;
      float cast_ = 0.22 * front.x - 0.11 * front.y + (0.08 + 0.07 * slack) * flutter;
      bent += vec3(uWind.x * cast_, 0.2 * front.x - 0.10 * front.y + 0.13 * flutter, uWind.y * cast_) * len;
    }
#endif
    p += bent * (s * s);
    tangent += 2.0 * s * bent;
  }
  return p;
}`;

export const THREAD_VERTEX = /* glsl */ `
attribute vec4 aA;
attribute vec4 aB;
attribute vec4 aC;
attribute vec4 aSway;
attribute vec4 aTint;
attribute vec4 aFace;
uniform float uPixel;
uniform vec2 uLens;
uniform vec4 uBush;
uniform float uTall;
varying vec3 vWorld;
varying vec3 vAlong;
varying vec3 vSide;
varying vec4 vTint;
varying vec4 vAt;
varying vec3 vLight;
varying vec4 vFace;
varying float vBead;
${RIG_GLSL}
${SWAY_GLSL}
void main() {
  float s = position.x;
  vec3 tangent;
  vec3 p = stripAt(aA.xyz, aB.xyz, aC.xyz, aSway, uBush, uTall, s, uSeconds, uSurge, tangent);
  tangent = normalize(tangent);
  vec3 toEye = cameraPosition - p;
  float far = length(toEye);
#ifdef FROND_VOLUME
  vec3 face = aFace.xyz;
  vec3 broad = cross(tangent, face);
  if (dot(broad, broad) < 1e-5) broad = cross(tangent, abs(tangent.y) > 0.8 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0));
  broad = normalize(broad);
  vec3 flat_ = cross(broad, tangent);
  float phase = aC.w * 6.28319;
  float twist = 0.38 * sin(phase + s * 5.0) + 0.58 * s * (2.0 * aC.w - 1.0);
  broad = broad * cos(twist) + flat_ * sin(twist);
  flat_ = cross(broad, tangent);
  float roll = 1.0 + 0.12 * sin(phase + s * 15.0) * sin(s * 3.14159) + 0.07 * position.y * sin(phase * 2.1 + s * 6.5);
  float taper = (0.37 + 0.63 * smoothstep(0.0, 0.27, s)) * (1.0 - 0.97 * pow(s, 1.65));
  float least = 0.68 * uPixel * far;
  float width = max(aA.w * taper * roll, least);
  float depth = max(aA.w * aFace.w * taper, least * 0.8);
  p += broad * (position.y * width) + flat_ * (position.z * depth);
  vFace = vec4(normalize(broad * (position.y * depth) + flat_ * (position.z * width)), aFace.w);
  vAlong = tangent;
  vSide = broad;
  vBead = clamp(length(aB.xyz) / max(aA.w, 0.001), 7.0, 36.0);
#else
  vec3 side = normalize(cross(tangent, toEye));
  // It thins to a point. Far off it is thinner than a pixel and would break into dots: there it is drawn a pixel wide.
  float least = 0.55 * uPixel * far;
  // Out of the lens's focus a thread a pixel wide is printed by the blur as a ring of points. There it is drawn as wide as a part of
  // the blur it lies in (uLens: the radius of the lens in metres, one over the distance of sharp focus), which the blur then takes whole.
  least = max(least, 0.6 * uLens.x * abs(far * uLens.y - 1.0));
  // A blade is flat flesh with a thickness (aFace.w of its width): what the lens sees of it is the ellipse of its section, as wide as
  // that is from where the lens stands, and its face is the part of that ellipse turned to the lens. A thread (1) is round.
  float k = aFace.w;
  vec3 broad = cross(tangent, aFace.xyz);
  float bl = length(broad);
  broad = bl > 1e-3 ? broad / bl : side;
  vec3 flat_ = cross(broad, tangent);
  float cw = dot(side, broad);
  float cn = dot(side, flat_);
  float shown = sqrt(cw * cw + k * k * cn * cn);
  float lance = (0.45 + 0.55 * smoothstep(0.0, 0.22, s)) * (1.0 - 0.94 * s * s);
  float thin = k < 0.99 ? lance : 1.0 - 0.8 * s * sqrt(s);
  float stripWidth = aA.w;
  float strandLength = max(length(aB.xyz), 1e-4);
#ifdef RIM_VEIL
  // Knit the bottom together but let the ends fall into separated strands of differing weights.
  float rib = fract(aC.w * 12.53);
  float free = smoothstep(0.46, 1.06, mix(aSway.x, aSway.y, s));
  stripWidth *= mix(1.0, 0.41 + 0.57 * rib, free * (0.44 + 0.56 * s));
  p.y -= strandLength * (0.08 + 0.31 * rib) * s * s * (1.0 - s);
#endif
#ifdef LIP_GUST
  if (uLipGust > 0.5 && k < 0.99) {
    // Different locks leave a branch at different widths. Narrower ones show the fine branching behind them instead of a row of teeth.
    float family = fract(aC.w * 13.73);
    float bend = fract(aC.w * 7.91 + 0.3);
    float heavy = smoothstep(0.32, 0.89, family);
    float left = 1.0 - s;
    float crown = 0.32 + 0.68 * smoothstep(0.0, 0.18 + 0.22 * bend, s);
    float tail = mix(left * left, sqrt(left), 0.12 + 0.78 * bend);
    thin = mix(crown * (0.034 + 0.966 * tail), lance, 0.32 * heavy);
    stripWidth *= 0.46 + 0.65 * heavy;
    // The blade bows alongside its neighbours without moving either its attachment or the point where a drop gathers.
    float bow = strandLength * s * left * (0.61 + 1.38 * s);
    p += bow * (broad * (0.22 * bend - 0.11) + flat_ * (0.12 * family - 0.06));
  }
#endif
  float wide = max(stripWidth * thin * shown, least);
  p += side * (position.y * wide);
  vec3 d = toEye / far;
  vFace = vec4(normalize(broad * (dot(d, broad) * k * k) + flat_ * dot(d, flat_) + d * 1e-3), k);
  vBead = wide / strandLength;
  vAlong = tangent;
  vSide = side;
#endif
  vWorld = p;
  vTint = aTint;
  // How far along, which edge, the spray's tone, its own number.
  vAt = vec4(s, position.y, aB.w, aC.w);
  // The land's shadow and the open sky are the same along a strip: read once here, not at every pixel. z: how much wider than itself it is drawn.
  vLight = vec3(sunAt(vec3(aA.x, aA.y + 0.3, aA.z)), skyOpen(vec3(aA.x, aA.y + 6.0, aA.z)), least / max(aA.w, 1e-5));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

export const THREAD_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vWorld;
varying vec3 vAlong;
varying vec3 vSide;
varying vec4 vTint;
varying vec4 vAt;
varying vec3 vLight;
varying vec4 vFace;
varying float vBead;
uniform float uGlow;
uniform float uShade;
#ifdef LIP_GUST
uniform float uLipGust;
#endif
${NOISE_GLSL}
${RIG_GLSL}
void main() {
  vec3 v = normalize(cameraPosition - vWorld);
#ifdef FROND_VOLUME
  float s = vAt.x;
  float footprint = fwidth(s);
  float own = vAt.w;
  float tone = clamp(vAt.z, 0.0, 1.0);
  vec3 n = normalize(vFace.xyz);
  vec3 side = normalize(vSide);
  float across = vAt.y;
  vec2 stria = vec2(across * 3.0 + sin(s * 5.4 + own * 9.0) * 0.52 + 31.0 * own, s * vBead * 0.62 + 47.0 * own);
  float coarse = vnoise(stria);
  float fibre = vnoise(vec2(stria.x * 3.4 + 11.0 * coarse, stria.y * 1.8));
  float crisp = 1.0 - smoothstep(0.01, 0.08, footprint);
  float rib = exp(-22.0 * across * across);
  float film = smoothstep(0.32, 0.73, 0.67 * coarse + 0.33 * fibre + 0.16 * rib);
  n = normalize(n + side * (0.24 * (coarse - 0.5) + 0.13 * crisp * (fibre - 0.5)));
  float skyLeft = vTint.y;
  float sunLeft = vTint.x;
  float light = vLight.x;
  float open = vLight.y;
  float widthFade = 1.0 / max(1.0, vLight.z);
  float wan = smoothstep(0.56, 1.0, s) * (0.48 + 0.52 * coarse);
  float nl = dot(n, uSunDir);
  float nv = clamp(dot(n, v), 0.02, 1.0);
  vec3 wine = mix(vec3(0.09, 0.023, 0.029), vec3(0.24, 0.069, 0.062), tone * (0.52 + 0.48 * own));
  vec3 albedo = wine * (0.65 + 0.48 * coarse + 0.19 * fibre * crisp + 0.12 * rib) * (0.78 + 0.22 * smoothstep(0.0, 0.3, s));
  albedo = mix(albedo, vec3(0.28, 0.079, 0.075), 0.28 * wan);
  vec3 air = skyIrradiance(n) * (open * (0.38 + 0.62 * skyLeft) / 3.14159);
  vec3 colour = albedo * (air + uSunColour * light * (0.025 + 0.975 * sunLeft) * max(nl, 0.0));
  float against = max(dot(v, -uSunDir), 0.0);
  // Less flesh lies across the light through a fine edge or an end, and less sun reaches the bottom of a dense lock.
  float section = vFace.w * (0.65 + 0.35 * rib) * (1.0 - 0.8 * wan);
  float transmitted = exp(-3.1 * section * (0.75 + 0.5 * nv));
  float back = (0.14 + 0.86 * against * against) * (0.25 + 0.75 * max(-nl, 0.0));
  vec3 russet = mix(vec3(0.4, 0.065, 0.048), vec3(0.67, 0.19, 0.093), wan);
  colour += russet * uSunColour * (light * back * transmitted * (0.12 + 0.88 * sunLeft) * uGlow * (0.42 + 0.58 * widthFade));
  float rough = mix(0.56, 0.33, film);
  float fresnel = 0.025 + 0.975 * pow(1.0 - nv, 4.0);
  vec3 refl = reflect(-v, n);
  vec3 hood = min(skyRadiance(normalize(refl + vec3(0.0, rough * 0.35, 0.0))), vec3(0.9));
  colour += hood * (fresnel * (0.14 + 0.18 * film) * open * (0.29 + 0.71 * skyLeft) * (0.28 + 0.72 * widthFade));
  colour += uSunColour * vec3(0.95, 0.82, 0.68) * (sunLobe(n, v, rough) * max(nl, 0.0) * light * sunLeft * widthFade * film * (0.12 + 0.15 * fresnel));
#else
  vec3 t = normalize(vAlong);
  float across = vAt.y;
  // A thread is round: its normal turns from one edge to the other. A blade holds its face across its middle, is keeled along its
  // midrib and rolls over only at its rims.
  float blade = 1.0 - vFace.w;
  float ar = abs(across);
  float roll = mix(across, across * ar * ar, blade);
  vec3 sideN = normalize(vSide);
  vec3 facing = blade > 0.01 ? normalize(vFace.xyz) : v;
  vec3 n = normalize(sideN * (roll + 0.45 * blade * sign(across) * (1.0 - ar)) + facing * sqrt(max(1.0 - roll * roll, 0.0)));
  float s = vAt.x;
  float dead = step(1.5, vAt.z);
  float tone = fract(vAt.z);
  float own = vAt.w;
  float sunLeft = vTint.x;
  float skyLeft = vTint.y;
  float lit = vLight.x;
  float open = vLight.y;
  // Wet flesh: wine at the limb, crimson along it, and at the very end bleached to a pale pink that the light goes through. A lock
  // here and there is browner or more purple than its neighbours.
  vec3 wine = mix(vec3(0.085, 0.014, 0.027), vec3(0.24, 0.03, 0.055), tone * tone);
  wine = mix(wine, wine.r * vec3(1.0, 0.3, 0.16), smoothstep(0.78, 0.95, own) * 0.7);
  wine = mix(wine, wine.r * vec3(0.85, 0.1, 0.3), smoothstep(0.2, 0.05, own) * 0.6);
  float end = smoothstep(0.6, 1.0, s) * (0.3 + 0.7 * smoothstep(0.7, 1.2, tone + 0.5 * own));
  vec3 albedo = mix(wine * (0.6 + 0.4 * smoothstep(0.0, 0.35, s)), vec3(0.45, 0.16, 0.16), 0.5 * end);
  albedo = mix(albedo, vec3(0.2, 0.12, 0.07) * (0.6 + 0.8 * tone), dead);
#ifdef RIM_VEIL
  float worn = smoothstep(0.27, 1.0, s) * (0.25 + 0.75 * fract(own * 7.52));
  albedo = mix(albedo, vec3(0.25, 0.099, 0.087), 0.53 * worn);
#endif
  // A blade is flesh with blood in it, not a dark wire.
  albedo = mix(albedo, albedo * 1.7 + vec3(0.035, 0.0, 0.006), blade * (1.0 - dead));
  // Far off a thread is drawn wider than it is and the gaps between threads are gone: what is seen there is the light among them,
  // and the dark between them is in it.
  float mass = clamp((vLight.z - 1.0) / 6.0, 0.0, 1.0);
  albedo = mix(albedo, wine * 0.62, mass);
  // The light that reaches it: the sky from above, less of it the deeper in the bush, and the sun where it finds a way in. A thin wet
  // thread takes the light on all sides of it.
  float wrap = 0.2 + 0.8 * max(dot(n, uSunDir), 0.0);
  vec3 colour = albedo * (skyIrradiance(n) * (open * mix(0.32 + 0.68 * skyLeft, 0.55 + 0.45 * skyLeft, blade)) + uSunColour * (3.14159 * wrap * lit * (0.05 + 0.95 * sunLeft))) / 3.14159;
  // Against the low sun the light comes through: every thread between the lens and the sun that the sun still reaches is ruby, hot
  // at its edges and at its pale end. Deep in the bush nothing comes through and it stays near black.
  float against = clamp(dot(v, -uSunDir), 0.0, 1.0);
  float edge = across * across;
  // A blade is thin flesh over its whole width: lit from behind, all of it glows, and it glows deeper into the bush than a thread does.
  float through = (0.06 + 0.94 * against * against) * mix(sunLeft * sqrt(sunLeft), 0.16 + 0.84 * sunLeft, blade) * mix(0.35 + 0.65 * edge, 0.75 + 0.25 * edge, blade) * (1.0 - 0.85 * dead);
  // Toward its end a lock is thin and the sun is through all of it: there it glows orange red.
  float thin = smoothstep(0.3, 1.0, s);
  vec3 blood = mix(mix(vec3(0.42, 0.008, 0.035), mix(vec3(0.8, 0.15, 0.045), vec3(0.8, 0.085, 0.06), blade), thin), vec3(0.9, 0.3, 0.26), 0.25 * end);
  colour += blood * uSunColour * (0.4 * (0.5 + 0.5 * smoothstep(1.5, 3.0, vTint.z)) * mix(0.3 + 2.2 * thin * thin, 1.3 + 1.2 * thin * thin, blade) * through * lit * (0.5 + 0.8 * tone)) * (1.0 - 0.75 * mass) * uGlow;
  // Wet: the sun runs along a thread as a line of light where it lies right to it, and breaks into beads.
  vec3 h = normalize(uSunDir + v);
  float th = dot(t, h);
  float line = pow(max(1.0 - th * th, 0.0), 12.0);
  float beads = 0.9 + 0.1 * smoothstep(0.35, 0.8, vnoise(vec2(s * 9.0 + own * 91.0, own * 37.0)));
  // A thread thinner than a pixel is drawn a pixel wide: its line of light is dimmed by as much, or it sparks from frame to frame.
  colour += uSunColour * vec3(1.0, 0.78, 0.5) * (0.025 * line * beads * lit * sunLeft * (1.0 - 0.6 * dead)) * (1.0 - 0.7 * mass) / max(vLight.z, 1.0);
  // And the film of water on it gives back the bright air round it, most at its edges: its dark is wine and never black.
  vec3 r = reflect(-v, n);
  r.y = abs(r.y);
  float nv = abs(dot(n, v));
  float f = mix(0.03 + 0.97 * pow(1.0 - sqrt(max(1.0 - edge, 0.0)), 4.0), 0.05 + 0.95 * pow(1.0 - nv, 4.0), blade);
#ifdef LIP_GUST
  float footprint = fwidth(s);
  if (uLipGust > 0.5) {
    float film = 0.0;
    if (blade > 0.06) {
      // A skin of water follows only the fleshy frond, widening at the camber and drying in patches. Fine hairs have no face to glaze.
      float lane = 0.39 * sin(own * 57.0 + s * (2.2 + 3.4 * own)) + 0.17 * sin(s * 11.0 - own * 21.0);
      float scale = mix(2.6, 12.0, fract(31.17 * own));
      float patches = vnoise(vec2(s * scale + 54.0 * own, 37.0 * own + across * 0.59));
      float ribbon = 1.0 - smoothstep(0.07, 0.25 + 0.24 * patches, abs(across - lane));
      float resolve = (1.0 - mass) * (1.0 - smoothstep(0.05, 0.18, footprint)) / max(vLight.z, 1.0);
      film = ribbon * smoothstep(0.52, 0.80, patches + 0.07 * thin) * resolve * smoothstep(0.06, 0.4, blade);
      colour *= 1.0 - 0.18 * film;
      colour += uSunColour * vec3(1.0, 0.75, 0.54) * ((0.065 * blade + 0.27 * film) * sunLobe(n, v, mix(0.52, 0.23, film)) * max(dot(n, uSunDir), 0.0) * lit * sunLeft);
      colour += uSunColour * vec3(0.32, 0.039, 0.016) * ((0.07 + 0.11 * film) * through * thin * lit * blade * resolve);
    }
    vec3 sky = min(skyRadiance(r), vec3(1.05));
    colour += sky * (f * (mix(0.09, 0.22, blade) + 0.28 * film) * open * (0.07 + 0.93 * skyLeft * skyLeft) * (1.0 - 0.7 * dead) * (1.0 - 0.68 * mass));
  } else {
#endif
  colour += min(skyRadiance(r), vec3(1.2)) * (f * mix(0.12, 0.5, blade) * open * (0.1 + 0.9 * skyLeft * skyLeft) * (1.0 - 0.7 * dead) * (1.0 - 0.75 * mass));
  // The flat of a wet blade mirrors the sun where it lies right to it.
  colour += uSunColour * vec3(1.0, 0.82, 0.62) * (blade * 0.22 * sunLobe(n, v, 0.32) * max(dot(n, uSunDir), 0.0) * lit * sunLeft);
  // Beads of water sit on it, strung along its length: each a small lens that holds the bright air and a point of the sun.
  float cell = floor(s * 6.0);
  float pick = hash12(vec2(cell + own * 53.0, own * 91.0 + 3.0));
  vec2 q = vec2((s - (cell + 0.3 + 0.4 * fract(pick * 7.0)) / 6.0) / max(0.55 * vBead, 1e-4), (across - (fract(pick * 13.0) - 0.5)) / 0.55);
  float bead = smoothstep(1.0, 0.55, dot(q, q)) * step(0.8, pick) * step(0.05, blade) * (1.0 - mass);
  vec2 hot = q - vec2(0.25, -0.3);
  colour = mix(colour, colour * 0.7 + (uSkyHorizon + uGlowColour * (0.9 * against)) * (0.2 - 0.14 * q.y), bead);
  colour += uSunColour * vec3(1.0, 0.85, 0.6) * (bead * (0.15 + 1.3 * against * against * against) * lit * (0.25 + 0.75 * sunLeft) * smoothstep(0.35, 0.0, dot(hot, hot)));
#ifdef LIP_GUST
  }
#endif
#endif
  gl_FragColor = vec4(rigOut(colour * uShade), 1.0);
}`;

export const STEM_VERTEX = /* glsl */ `
attribute vec4 aVane;
attribute vec4 aSway;
attribute vec4 aTint;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec4 vVane;
varying vec4 vTint;
#ifdef CROWN_TISSUE
varying vec3 vRest;
#endif
uniform vec4 uBush;
uniform float uTall;
${SWAY_GLSL}
void main() {
  // A toe of the holdfast (0 along) is in the rock and does not move.
  vec3 p = aSway.x > 0.0 ? swayAt(position, uBush, uTall, aSway.x, aSway.w, uSeconds, uSurge) : position;
  vWorld = p;
  vNormal = normal;
  vVane = aVane;
  vTint = aTint;
#ifdef CROWN_TISSUE
  vRest = (position - uBush.xyz) / uTall;
#endif
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

export const STEM_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec4 vVane;
varying vec4 vTint;
uniform float uShade;
${NOISE_GLSL}
${RIG_GLSL}
#ifdef CROWN_TISSUE
varying vec3 vRest;
${CROWN_SKIN}
#endif
void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(cameraPosition - vWorld);
  // Wet stem: wine-dark and stringy where it carries barbs, swelling pale and fleshy toward the holdfast, with dark in its folds.
  float strings = vnoise(vec2(vVane.y * 9.0 + vVane.z, vVane.x * 3.0)) * 0.6 + 0.4 * vnoise(vec2(vVane.y * 23.0, vVane.x * 11.0 + vVane.z));
  float knots = smoothstep(0.55, 0.8, vnoise(vec2(vVane.x * 14.0 + vVane.z, vVane.y * 3.0)));
  float flesh = vVane.w;
  vec3 dark = mix(vec3(0.06, 0.012, 0.016), vec3(0.2, 0.035, 0.04), strings);
  // The flesh is sinew: cords run along it, mauve on their backs and wine in the creases between them, with a vein here and there.
  float cords = 0.5 + 0.5 * sin(vVane.y * 19.0 + vVane.z + 2.5 * vnoise(vec2(vVane.x * 5.0 + vVane.z, vVane.y * 2.0)));
  float vein = smoothstep(0.12, 0.0, abs(vnoise(vec2(vVane.x * 4.0 + vVane.z * 3.0, vVane.y * 5.0)) - 0.5));
  vec3 fleshy = mix(vec3(0.16, 0.04, 0.045), vec3(0.56, 0.27, 0.25), strings * (0.35 + 0.65 * cords));
  fleshy = mix(fleshy, vec3(0.2, 0.035, 0.07), 0.5 * vein);
  vec3 albedo = mix(dark, fleshy, flesh * (0.55 + 0.45 * strings)) * (1.0 - 0.45 * knots);
  n = normalize(n + (0.25 * (strings - 0.5) + 0.3 * flesh * (cords - 0.5)) * cross(n, vec3(0.0, 1.0, 0.0)));
  float occ = mix(0.45, 1.0, vTint.y) * mix(0.55, 1.0, smoothstep(0.02, 0.3, vTint.z)) * (0.6 + 0.4 * strings) * (1.0 - 0.35 * flesh * (1.0 - cords));
#ifdef CROWN_TISSUE
  float glaze;
  crownSkin(vRest, n, albedo, occ, glaze);
#endif
  float lit = sunAt(vWorld + vec3(0.0, 0.3, 0.0)) * vTint.x;
  float open = skyOpen(vec3(vWorld.x, vWorld.y + 6.0, vWorld.z));
  float nl = max(dot(n, uSunDir), 0.0);
  vec3 colour = albedo * (skyIrradiance(n) * (open * occ) + uSunColour * (3.14159 * nl * lit * occ)) / 3.14159;
  // Under the bush the lit rock throws its warm light back up into the flesh.
  colour += albedo * uSunColour * (0.07 * sunAt(vec3(vWorld.x, vWorld.y + 4.0, vWorld.z)) * (0.6 - 0.4 * n.y) * (0.3 + 0.7 * flesh));
  // Wet: a line of the sky and of the sun along it.
  float nv = clamp(dot(n, v), 0.0, 1.0);
  float f = 0.04 + 0.96 * pow(1.0 - nv, 5.0);
  vec3 r = reflect(-v, n);
  r.y = abs(r.y);
#ifdef CROWN_TISSUE
  colour += f * min(skyRadiance(r), vec3(1.5)) * open * occ * (0.45 + 0.23 * glaze) + uSunColour * ((f + 0.05) * sunLobe(n, v, mix(0.22, 0.12, glaze)) * nl * lit * occ);
#else
  colour += f * min(skyRadiance(r), vec3(1.5)) * open * occ * 0.45 + uSunColour * ((f + 0.05) * sunLobe(n, v, 0.22) * nl * lit * occ);
#endif
  // Wet flesh is not opaque: against the low sun the light comes through its edges, pink.
  float against = clamp(dot(v, -uSunDir), 0.0, 1.0);
  colour += mix(vec3(0.7, 0.08, 0.07), vec3(0.8, 0.14, 0.1), flesh) * uSunColour * (against * against * (0.045 * pow(1.0 - nv, 1.5) * lit + 0.16 * flesh * sunAt(vWorld + vec3(0.0, 0.3, 0.0)) * (0.35 + 0.65 * vTint.x)) * smoothstep(0.1, 0.4, vTint.z));
  gl_FragColor = vec4(rigOut(colour * uShade), 1.0);
}`;

/** The drops: one that hangs at the point of a lock and swells, and one that has left it and falls. Each is where the time alone puts it. */
export const DROP_VERTEX = /* glsl */ `
attribute vec4 aA;
attribute vec4 aB;
attribute vec4 aC;
attribute vec4 aSway;
attribute vec4 aTint;
attribute vec4 aDrop;
attribute vec4 aBush;
attribute vec3 aCorner;
uniform float uPixel;
varying vec2 vAt;
varying vec3 vWorld;
varying float vWide;
varying float vKind;
varying float vShow;
varying float vFalls;
${SWAY_GLSL}
void main() {
  // aDrop: seconds between two drops, where in that beat it is at time 0, its size in metres, 0 hangs and 1 falls. aCorner.z: the ground under it.
  float since = mod(uSeconds + aDrop.y, aDrop.x);
  float falls = aDrop.w;
  // The one that falls left the lock's point where that point was when it let go, and keeps the pace the lock had.
  float then = uSeconds - since * falls;
  vec3 tangent;
  vec3 c = stripAt(aA.xyz, aB.xyz, aC.xyz, aSway, aBush, aTint.w, 1.0, then, uSurge, tangent);
  float size = aDrop.z * mix(0.45 + 0.55 * smoothstep(0.0, aDrop.x, since), 0.9, falls);
  vShow = mix(1.0, step(since, 0.85) * step(aCorner.z, c.y - 4.9 * since * since), falls);
  vec3 toEye = cameraPosition - c;
  float far = length(toEye);
  vec3 across = normalize(cross(vec3(0.0, 1.0, 0.0), toEye));
  // A drop is a few millimetres: it is drawn no narrower than a pixel and dimmed by as much as it was widened.
  float wide = max(size, 0.75 * uPixel * far);
  // A hanging drop is a bead at the end of a neck of water drawn out from the point of the lock, and the neck grows as the bead
  // does. One that falls is a drop, a little longer than it is wide and no streak.
  float tall = mix(wide * (1.6 + 1.4 * smoothstep(0.3 * aDrop.x, aDrop.x, since)), wide * (1.0 + 0.9 * smoothstep(0.0, 0.25, since)), falls);
  c.y -= mix(tall, tall + 4.9 * since * since, falls);
  vec3 p = c + across * aCorner.x * wide + vec3(0.0, aCorner.y * tall, 0.0);
  vFalls = falls;
  // x over y of the quad: the bead stays round however long the neck.
  vWide = wide / tall;
  vAt = aCorner.xy;
  vWorld = p;
  vKind = size / wide;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

export const DROP_FRAGMENT = /* glsl */ `
precision highp float;
varying vec2 vAt;
varying vec3 vWorld;
varying float vKind;
varying float vShow;
varying float vFalls;
varying float vWide;
${RIG_GLSL}
void main() {
  if (vShow < 0.5) discard;
  // The bead is round and at the foot; above it the water is drawn to a neck that thins up to the thread it hangs from. One that
  // falls is the bead alone, drawn out.
  float low = (vAt.y + 1.0) / vWide - 1.0;
  float bead_ = vAt.x * vAt.x + low * low;
  float neckWide = 0.1 + 0.75 * exp(-1.6 * max(low, 0.0));
  float neck = low > 0.0 ? (vAt.x * vAt.x) / (neckWide * neckWide) : 2.0;
  float whole = vAt.x * vAt.x + vAt.y * vAt.y;
  float d = mix(min(bead_, neck), whole, vFalls);
  if (d > 1.0) discard;
  vec2 at = mix(vec2(vAt.x, clamp(low, -1.0, 1.0)), vAt, vFalls);
  vec3 v = normalize(cameraPosition - vWorld);
  float bead = smoothstep(1.0, 0.72, d);
  // Water against the light: a drop is a lens. It shows the bright air upside down, dark at its top and at its rim, and it gathers
  // the low sun in a point.
  float against = max(dot(-v, uSunDir), 0.0);
  float lit = sunAt(vWorld);
  vec3 through = skyRadiance(normalize(vec3(-v.x, 0.25 + 0.5 * vAt.y, -v.z))) * mix(0.3, 1.1, smoothstep(0.5, -0.7, at.y)) * (1.0 - 0.5 * smoothstep(0.5, 1.0, d));
  vec2 hot = at - vec2(0.28, -0.35);
  // The sun's point in it is gold and small, and only a bead that is drawn at its own size has one: a drop smaller than a pixel is a
  // dim grey point, not a white one.
  float own = min(1.0, vKind);
  vec3 colour = min(through, vec3(1.3)) * 0.75 + uSunColour * vec3(1.0, 0.8, 0.55) * ((0.9 + 2.4 * pow(against, 4.0)) * lit * own * (1.0 - 0.7 * vFalls) * smoothstep(0.2, 0.0, dot(hot, hot)));
  float alpha = bead * own * own * mix(0.85, 0.4, vFalls) * (1.0 - uSolo);
  gl_FragColor = vec4(colour * alpha, alpha);
}`;
