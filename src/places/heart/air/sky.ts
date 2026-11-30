// The dome carries high cirrus; a world-space smoke deck below it has its own extinction, wind shear and light.
import * as THREE from 'three';
import type { HeartContext } from '../shared/context';
import { RIG_GLSL } from '../shared/glsl';

const VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = p.xyww;
}`;

const FRAGMENT = /* glsl */ `
precision highp float;
precision highp sampler3D;
varying vec3 vDir;
uniform sampler2D tSky;
uniform highp sampler3D tNoise;
uniform float uDuskShare;
${RIG_GLSL}

// Thin cloud on a level sheet far above: long streaks that close up toward the horizon as real ones do.
float streaks(vec3 d, float t) {
  vec2 q = cameraPosition.xz / 3400.0 + d.xz / (max(d.y, 0.0) + 0.11);
  q = mat2(0.83, -0.56, 0.56, 0.83) * q;
  q += vec2(t * 0.0021, t * 0.0006);
  vec2 bend = textureLod(tNoise, vec3(q * 0.05, 0.37), 0.0).ga - 0.5;
  q += bend * 1.6;
  float a = textureLod(tNoise, vec3(q.x * 0.045, q.y * 0.15, 0.11), 0.0).g;
  float b = textureLod(tNoise, vec3(q.x * 0.16 + 0.3, q.y * 0.55, 0.53), 0.0).g;
  float c = textureLod(tNoise, vec3(q.x * 0.61, q.y * 2.1 + 0.7, 0.81), 0.0).a;
  return a * 0.55 + b * 0.3 + c * 0.15;
}

const float DECK_BASE = 300.0;
const float DECK_TOP = 850.0;
const float DECK_FAR = 6500.0;
const vec2 DECK_WIND = vec2(0.74, 0.67261);

vec3 deckCoord(vec3 p, float height, float t) {
  vec2 at = p.xz - vec2(840.0, -1230.0) - DECK_WIND * (10.0 + 17.0 * height) * t;
  return vec3(dot(at, DECK_WIND) / 2670.0, (p.y - DECK_BASE) / 980.0, dot(at, vec2(-DECK_WIND.y, DECK_WIND.x)) / 1530.0);
}

vec3 deck(vec3 d, float t, vec3 sky) {
  if (d.y <= 0.015) return sky;
  float first = max((DECK_BASE - cameraPosition.y) / d.y, 0.0);
  float last = min((DECK_TOP - cameraPosition.y) / d.y, DECK_FAR);
  if (last <= first) return sky;
  float dt = (last - first) / 5.0;
  float through = 1.0;
  vec3 scattered = vec3(0.0);
  for (int i = 0; i < 5; ++i) {
    float range = first + (float(i) + 0.5) * dt;
    vec3 p = cameraPosition + d * range;
    float height = clamp((p.y - DECK_BASE) / (DECK_TOP - DECK_BASE), 0.0, 1.0);
    vec3 q = deckCoord(p, height, t);
    vec4 field = textureLod(tNoise, q + vec3(0.17, 0.19, 0.32), 0.0);
    vec3 eddies = vec3(field.g - 0.5, 0.0, field.a - 0.5) * 0.31;
    vec4 curls = textureLod(tNoise, (q + eddies) * vec3(1.89, 1.4, 1.85) + vec3(0.31, 0.1, 0.48), 0.0);
    float mass = smoothstep(0.42, 0.63, 0.60 * field.g + 0.28 * curls.r + 0.12 * field.a);
    // A broken, lower deck and a thinner sheet considerably higher. Their structure rides different wind speeds.
    float lower = smoothstep(0.0, 0.16, height) * (1.0 - smoothstep(0.32, 0.60, height));
    float upper = smoothstep(0.36, 0.70, height) * (1.0 - smoothstep(0.81, 1.0, height));
    float profile = lower + upper * (0.25 + 0.40 * curls.g);
    float sigma = 0.0030 * mass * profile * (1.0 - smoothstep(3100.0, DECK_FAR, range));

    // Density a short way up toward the pale western sky shadows the side away from it.
    float west = textureLod(tNoise, q + vec3(0.13, 0.24, 0.37), 0.0).g;
    float shade = smoothstep(0.32, 0.68, west) * (1.0 - 0.26 * height);
    vec2 fireFrom = (p.xz - vec2(960.0, 0.0)) / 1420.0;
    float glow = (1.0 - smoothstep(0.08, 0.72, height)) / (1.0 + dot(fireFrom, fireFrom));
    vec3 soot = mix(vec3(0.81, 0.85, 0.91), vec3(0.35, 0.42, 0.52), shade);
    vec3 light = sky * soot + vec3(0.125, 0.052, 0.025) * glow * (1.0 - 0.45 * mass);
    if (uDuskShare > 0.0) {
      // An upwind lobe of the lower deck, not a change to the dome or to the sky that lights the rig.
      vec2 off = (p.xz - vec2(260.0, -1310.0) - 12.0 * DECK_WIND * t) / vec2(820.0, 870.0);
      float lobe = 1.0 - smoothstep(0.10, 1.0, dot(off, off));
      float cap = 0.00335 * uDuskShare * lobe * lower * (0.22 + 0.78 * mass);
      float underside = glow * (1.0 - smoothstep(0.19, 0.45, height));
      vec3 capLight = sky * vec3(0.20, 0.26, 0.26) + underside * vec3(0.031, 0.014, 0.006);
      light = mix(light, capLight, cap / max(sigma + cap, 0.000001));
      sigma += cap;
    }
    float alpha = 1.0 - exp(-sigma * dt);
    scattered += through * alpha * light;
    through *= 1.0 - alpha;
  }
  return scattered + through * sky;
}

void main() {
  vec3 d = normalize(vDir);
  // The rig's sky without its warm side: that warmth is the fume, and the fume is drawn in front of this dome by the volume.
  float up = clamp(d.y, -1.0, 1.0);
  vec3 c = mix(uSkyHorizon, uSkyZenith, pow(clamp(up, 0.0, 1.0), 0.45));
  c = mix(c, uSkyGround, smoothstep(0.0, -0.25, up));
  float el = asin(clamp(d.y, -1.0, 1.0));
  float az = atan(d.x, -d.z);

  // The picture, wrapped round the horizon and mirrored so that it has no seam. Only its structure is kept: each point over the picture's own blurred self.
  vec2 uv = vec2((az + 0.00028 * uTime) / 2.2 + 0.31, el / 0.95 + 0.02);
  uv.x = abs(fract(uv.x * 0.5) * 2.0 - 1.0);
  uv.y = clamp(uv.y, 0.004, 0.996);
  vec3 pic = texture2D(tSky, uv).rgb;
  vec3 soft = textureLod(tSky, uv, 6.5).rgb;
  vec3 ratio = pic / max(soft, vec3(0.01));
  float lum = dot(ratio, vec3(0.3, 0.5, 0.2));
  ratio = mix(vec3(lum), ratio, 0.55);
  float high = smoothstep(0.95, 0.6, el) * smoothstep(-0.02, 0.05, el);
  c *= mix(vec3(1.0), ratio, high);

  // Streaks: where they are thin and low they still hold a little of the light that has left the ground; higher they are only darker than the sky.
  float n = streaks(d, uTime);
  float cover = smoothstep(0.46, 0.7, n) * smoothstep(0.0, 0.1, d.y);
  float low = smoothstep(0.55, 0.06, d.y);
  vec3 held = vec3(1.34, 1.22, 1.12);
  vec3 dark = vec3(0.72, 0.74, 0.8);
  c *= mix(vec3(1.0), mix(dark, held, low), cover * 0.42);
  float veil = smoothstep(0.3, 0.6, n);
  c *= 1.0 + 0.1 * (veil - 0.5) * low;

  // The pale band over the rim: the last light, low all round, a little stronger away from the fume.
  float band = exp(-pow((el - 0.12) / 0.14, 2.0));
  float west = 0.5 - 0.5 * dot(normalize(d.xz + 1e-5), normalize(uWarmDir.xz));
  c *= 1.0 + band * (0.14 + 0.18 * west);
  gl_FragColor = vec4(rigOut(deck(d, uTime, c)), 1.0);
}`;

export interface Sky {
  dome: THREE.Mesh;
  dispose(): void;
}

export function createSky(ctx: HeartContext, noise: THREE.Data3DTexture, duskShare: THREE.IUniform<number>): Sky {
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      ...ctx.rig.uniforms,
      tSky: { value: ctx.assets.texture('mat/sky.jpg', { repeat: false }) },
      tNoise: { value: noise },
      uDuskShare: duskShare,
    },
    side: THREE.BackSide,
    // At the far plane and drawn last, so that the engine can reject it wherever anything stands in front.
    depthTest: true,
    depthFunc: THREE.LessEqualDepth,
    depthWrite: false,
    toneMapped: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), material);
  dome.frustumCulled = false;
  dome.renderOrder = 100;
  return {
    dome,
    dispose: () => {
      dome.geometry.dispose();
      material.dispose();
    },
  };
}
