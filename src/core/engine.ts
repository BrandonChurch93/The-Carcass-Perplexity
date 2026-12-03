import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import portable from '../../config/portable.json';
import { FPS, config, formatById, samplesOf, type Format } from '../config';
import { FocusBlur } from './blur';
import { blurShare, lensPoints, maxCoc } from './focus';
import { DIAGNOSTICS, Post, QUAD_VERTEX, additivePass, halfFloatTarget, type Diagnostic } from './post';
import { frameSamples, type Sample } from './sampler';
import { partOf, type LivePart } from './place';
import type { Stage } from './stage';
import { shutterShare } from './shutter';
import { SHUTTER } from './time';

const RESOLVE_FRAGMENT = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tVolume;
uniform sampler2D tWarp;
uniform highp sampler2D tDepth;
uniform float uWeight;
uniform float uHasVolume;
uniform float uHasWarp;
uniform vec2 uSize;
uniform vec2 uHalf;
uniform float uNear;
uniform float uFar;
uniform vec2 uKnee;
uniform vec3 uLens;
varying vec2 vUv;
float viewDistance(float d) {
  return uNear * uFar / (uFar - d * (uFar - uNear));
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  float z0 = viewDistance(texelFetch(tDepth, p, 0).r);
  vec2 uv = vUv;
  if (uHasWarp > 0.5) {
    // The warp pass says how far the view behind this pixel is bent, in frame heights. A thing nearer than the pixel's own surface is not pulled across it.
    vec2 bent = clamp(vUv + texture2D(tWarp, vUv).rg * vec2(uSize.y / uSize.x, 1.0), vec2(0.0), vec2(1.0));
    float z1 = viewDistance(texelFetch(tDepth, min(ivec2(bent * uSize), ivec2(uSize) - 1), 0).r);
    if (z1 > 0.8 * z0) {
      uv = bent;
      z0 = z1;
    }
  }
  vec3 c = texture2D(tScene, uv).rgb;
  if (uHasVolume > 0.5) {
    // The half-size volume is laid over the scene by depth: each of its texels was marched to the depth of the full-size pixel at twice its index,
    // and counts for this pixel by how near that depth is to this pixel's own. Without this the air of the far wall leaks over a near edge.
    vec2 h = gl_FragCoord.xy * 0.5 - 0.5;
    ivec2 b = ivec2(floor(h));
    vec2 f = h - floor(h);
    vec4 sum = vec4(0.0);
    float total = 0.0;
    for (int k = 0; k < 4; k++) {
      ivec2 o = ivec2(k & 1, k >> 1);
      ivec2 t = clamp(b + o, ivec2(0), ivec2(uHalf) - 1);
      float w = (o.x == 1 ? f.x : 1.0 - f.x) * (o.y == 1 ? f.y : 1.0 - f.y);
      float zt = viewDistance(texelFetch(tDepth, min(t * 2, ivec2(uSize) - 1), 0).r);
      w /= 0.02 + abs(zt - z0) / z0;
      sum += texelFetch(tVolume, t, 0) * w;
      total += w;
    }
    vec4 v = sum / total;
    c = c * v.a + v.rgb;
  }
  if (uKnee.x > 0.0) {
    // The knee of the place's look, on each sample before the average, so a thin bright line is averaged as the eye will see it.
    float m = max(c.r, max(c.g, c.b));
    if (m > uKnee.x) c *= uKnee.x * (1.0 + uKnee.y * log(m / uKnee.x)) / m;
  }
  // With the lens open the alpha carries the signed circle of confusion in pixels, averaged like the colour: the blur reads the depth of the averaged picture there.
  float a = uLens.x > 0.0 ? clamp(uLens.x * (uLens.y - 1.0 / z0), -uLens.z, uLens.z) : 1.0;
  gl_FragColor = vec4(c * uWeight, a * uWeight);
}`;

export function volumeUniforms(): Record<string, THREE.IUniform> {
  return {
    tDepth: { value: null },
    uInvProjection: { value: new THREE.Matrix4() },
    uCameraWorld: { value: new THREE.Matrix4() },
    uSeq: { value: 0 },
    uSampleIndex: { value: 0 },
  };
}

export { QUAD_VERTEX };

/** For the card loop alone: the frame one loop length earlier and its share, 0 to 1, of the picture of the frame that is asked for. */
export interface Earlier {
  frame: number;
  weight: number;
}

const right = new THREE.Vector3();
const up = new THREE.Vector3();

const FLAG_SOLID = new THREE.Color().setRGB(1, 0, 1);
const FLAG_EFFECT = new THREE.Color().setRGB(1, 160 / 255, 0);
const CENTRE: Sample = { px: 0, py: 0, lensX: 0, lensY: 0, shutter: 0 };

const STEADY_FINAL_PIXEL_PATTERN = true;
const STEADY_FINAL_CAMERA_SHUTTER = true;
const CENTRED_FOUR_PIXELS = [[1 / 8, 1 / 8], [-3 / 8, -3 / 8], [3 / 8, -1 / 8], [-1 / 8, 3 / 8]] as const;
const CENTRED_CAMERA_SLOTS = [5 / 8, 3 / 8, 1 / 8, 7 / 8] as const;

type RenderSample = Sample & { limitedCameraShutter?: number };

export function renderSamples(seq: number, tier: string, format: Format['id']): RenderSample[] {
  const samples: RenderSample[] = frameSamples(seq, samplesOf(tier));
  if (tier === 'final' && format !== 'preview' && samples.length === CENTRED_FOUR_PIXELS.length) {
    CENTRED_FOUR_PIXELS.forEach(([px, py], i) => {
      const sample = samples[i]!;
      if (STEADY_FINAL_PIXEL_PATTERN) {
        // Keep each of the four pixel strata paired with the same physical lens point.
        sample.px = px;
        sample.py = py;
      }
      // The short camera exposure keeps the same phase at each pixel site, but
      // the world retains its original shutter sample and draw order.
      if (STEADY_FINAL_CAMERA_SHUTTER) sample.limitedCameraShutter = CENTRED_CAMERA_SLOTS[i]!;
    });
  }
  return samples;
}

type Drawn = THREE.Mesh | THREE.Points | THREE.Line;
const isDrawn = (o: THREE.Object3D): o is Drawn => (o as THREE.Mesh).isMesh === true || (o as THREE.Points).isPoints === true || (o as THREE.Line).isLine === true;

function flagMaterial(source: THREE.Material, colour: THREE.Color): THREE.Material {
  const make = source.userData.flag as ((c: THREE.Color) => THREE.Material) | undefined;
  if (make) return make(colour);
  const m = new THREE.MeshBasicMaterial({ color: colour, side: source.side, toneMapped: false });
  m.depthTest = source.depthTest;
  m.depthWrite = source.depthWrite;
  return m;
}

const DEPTH_ONLY_FRAGMENT = 'void main() { gl_FragColor = vec4(0.0); }';
const MAIN_START = /void\s+main\s*\(\s*(?:void)?\s*\)\s*\{/;
const SEEN_BIAS = '3.2e-7';

// The twin of an opaque shader material that writes depth only: the same vertex shader and the same uniforms, so the depth it leaves is the depth the material itself will draw.
// A material that cuts holes has a twin only if it says how in `userData.depthFragment` (a fragment shader that does nothing but its discard).
// A material that blends, writes its own depth or offsets it has none, and is drawn as before.
function depthTwin(m: THREE.Material): THREE.ShaderMaterial | null {
  const cached = m.userData.depthTwin as THREE.ShaderMaterial | null | undefined;
  if (cached !== undefined) return cached;
  let twin: THREE.ShaderMaterial | null = null;
  const s = m as THREE.ShaderMaterial;
  const own = m.userData.depthFragment as string | undefined;
  const opaque = s.isShaderMaterial === true && !s.transparent && s.depthWrite && s.depthTest && s.colorWrite && s.blending === THREE.NormalBlending && !s.polygonOffset && s.depthFunc === THREE.LessEqualDepth;
  if (opaque && !/gl_FragDepth/.test(s.fragmentShader) && (own !== undefined || !/\bdiscard\b/.test(s.fragmentShader))) {
    twin = new THREE.ShaderMaterial({ vertexShader: s.vertexShader, fragmentShader: own ?? DEPTH_ONLY_FRAGMENT, uniforms: s.uniforms, defines: s.defines, side: s.side, lights: s.lights, fog: s.fog, clipping: s.clipping, glslVersion: s.glslVersion });
    twin.colorWrite = false;
    twin.toneMapped = false;
  }
  m.userData.depthTwin = twin;
  return twin;
}

// The software renderer tests depth after the fragment shader, so a hidden fragment costs as much as a seen one, unless the shader discards in its first line.
// This puts that line into a shader material. It drops the whole 2 x 2 block the rasteriser shades together, and only when all four of its pixels lie behind
// the depth the twins left: a block that is kept is computed exactly as before, so its derivatives and its texture levels are the same and the picture does not change.
const REJECT_HIDDEN = /* glsl */ `
  if (uSeen > 0.5) {
    ivec2 seenPixel = ivec2(gl_FragCoord.xy);
    ivec2 seenBlock = seenPixel & ivec2(-2);
    vec2 seenSlope = vec2(dFdx(gl_FragCoord.z), dFdy(gl_FragCoord.z));
    float seenZ = gl_FragCoord.z - dot(vec2(seenPixel - seenBlock), seenSlope) - ${SEEN_BIAS};
    ivec2 seenLast = textureSize(tSeen, 0) - 1;
    if (seenZ > texelFetch(tSeen, min(seenBlock, seenLast), 0).r
      && seenZ + seenSlope.x > texelFetch(tSeen, min(seenBlock + ivec2(1, 0), seenLast), 0).r
      && seenZ + seenSlope.y > texelFetch(tSeen, min(seenBlock + ivec2(0, 1), seenLast), 0).r
      && seenZ + seenSlope.x + seenSlope.y > texelFetch(tSeen, min(seenBlock + ivec2(1, 1), seenLast), 0).r) discard;
  }`;

function rejectHidden(m: THREE.Material, seen: THREE.IUniform, on: THREE.IUniform): void {
  if (m.userData.rejectsHidden !== undefined) return;
  const s = m as THREE.ShaderMaterial;
  const ok = s.isShaderMaterial === true && s.depthTest && !s.polygonOffset && s.depthFunc === THREE.LessEqualDepth && !/gl_FragDepth/.test(s.fragmentShader) && MAIN_START.test(s.fragmentShader);
  m.userData.rejectsHidden = ok;
  if (!ok) return;
  s.fragmentShader = s.fragmentShader.replace(MAIN_START, (start) => `uniform highp sampler2D tSeen;\nuniform float uSeen;\n${start}${REJECT_HIDDEN}`);
  s.uniforms.tSeen = seen;
  s.uniforms.uSeen = on;
  s.needsUpdate = true;
}

export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly gl: WebGL2RenderingContext;
  readonly extensions: string[] = [];
  format: Format;
  diagnostic: Diagnostic = null;
  /** Seconds the world runs ahead of the frame's camera: frame N is drawn with the camera of N and the world at N's time plus this. */
  hold = 0;
  part: string | null = null;
  private readonly post: Post;
  private readonly blur: FocusBlur;
  private lens: { aperture: number | null; focus: number | null } = { aperture: null, focus: null };
  private open = false;
  private shares = 1;
  private earlier: Earlier | null = null;
  private readonly quad = new FullScreenQuad();
  private readonly resolve = additivePass(RESOLVE_FRAGMENT, {
    tScene: { value: null },
    tVolume: { value: null },
    tWarp: { value: null },
    tDepth: { value: null },
    uWeight: { value: 1 },
    uHasVolume: { value: 0 },
    uHasWarp: { value: 0 },
    uSize: { value: new THREE.Vector2(1, 1) },
    uHalf: { value: new THREE.Vector2(1, 1) },
    uNear: { value: 0.1 },
    uFar: { value: 1000 },
    uKnee: { value: new THREE.Vector2(0, 0) },
    uLens: { value: new THREE.Vector3(0, 0, 1) },
  });
  private sceneTarget: THREE.WebGLRenderTarget | null = null;
  private volumeTarget: THREE.WebGLRenderTarget | null = null;
  private warpTarget: THREE.WebGLRenderTarget | null = null;
  private seenTarget: THREE.WebGLRenderTarget | null = null;
  private readonly seen: THREE.IUniform = { value: null };
  private readonly seenOn: THREE.IUniform = { value: 0 };
  private accumTarget: THREE.WebGLRenderTarget | null = null;
  private shownA: THREE.WebGLRenderTarget | null = null;
  private shownB: THREE.WebGLRenderTarget | null = null;

  constructor(readonly canvas: HTMLCanvasElement, formatId = 'hd') {
    const attributes: WebGLContextAttributes = {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    };
    const gl = canvas.getContext('webgl2', attributes);
    if (!gl) throw new Error('This browser has no WebGL2');
    const allowed = new Set<string>(portable.portable);
    const getExtension = gl.getExtension.bind(gl) as (name: string) => unknown;
    const getSupported = gl.getSupportedExtensions.bind(gl);
    gl.getExtension = ((name: string) => {
      if (!allowed.has(name)) return null;
      const ext = getExtension(name);
      if (ext && !this.extensions.includes(name)) this.extensions.push(name);
      return ext;
    }) as typeof gl.getExtension;
    gl.getSupportedExtensions = () => (getSupported() ?? []).filter((n) => allowed.has(n));
    this.gl = gl;

    this.renderer = new THREE.WebGLRenderer({ canvas, context: gl, ...attributes });
    this.renderer.setPixelRatio(1);
    this.renderer.autoClear = false;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.debug.onShaderError = (g, _program, vs, fs) => {
      const text = [g.getShaderInfoLog(vs), g.getShaderInfoLog(fs)].filter(Boolean).join('\n');
      throw new Error(`A shader did not compile:\n${text}`);
    };
    this.post = new Post(this.renderer);
    this.blur = new FocusBlur(this.renderer);
    this.format = formatById(formatId);
    this.setFormat(formatId);
  }

  setFormat(id: string): void {
    const f = formatById(id);
    this.format = f;
    for (const t of [this.sceneTarget, this.volumeTarget, this.warpTarget, this.seenTarget, this.accumTarget, this.shownA, this.shownB]) {
      t?.depthTexture?.dispose();
      t?.dispose();
    }
    this.shownA = null;
    this.shownB = null;
    this.renderer.setSize(f.width, f.height, false);
    this.sceneTarget = halfFloatTarget(f.width, f.height, true);
    this.volumeTarget = halfFloatTarget(Math.ceil(f.width / 2), Math.ceil(f.height / 2));
    this.warpTarget = halfFloatTarget(Math.ceil(f.width / 2), Math.ceil(f.height / 2));
    this.seenTarget = new THREE.WebGLRenderTarget(f.width, f.height, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, depthBuffer: true, stencilBuffer: false, colorSpace: THREE.NoColorSpace });
    this.seenTarget.depthTexture = new THREE.DepthTexture(f.width, f.height, THREE.UnsignedIntType);
    this.seen.value = this.seenTarget.depthTexture;
    this.accumTarget = halfFloatTarget(f.width, f.height);
    this.post.setSize(f.width, f.height);
    this.blur.setSize(f.width, f.height);
  }

  setDiagnostic(view: string | null, part: string | null = null): void {
    if (view !== null && !(DIAGNOSTICS as readonly string[]).includes(view)) throw new Error(`No such diagnostic view: ${view}`);
    if (view === 'solo' && !part) throw new Error('The solo view needs the name of a part');
    this.diagnostic = view as Diagnostic;
    this.part = view === 'solo' || view === 'standins' ? part : null;
  }

  /** Sets the lens over the place's own for test pictures: the radius of the lens in metres and the focus distance in metres. Null gives a number back to the place. */
  setLens(aperture: number | null, focus: number | null): void {
    if (aperture !== null && !(aperture >= 0)) throw new Error(`The aperture is a lens radius in metres, zero or more: ${aperture}`);
    if (focus !== null && !(focus > 0)) throw new Error(`The focus is a distance in metres, more than zero: ${focus}`);
    this.lens = { aperture, focus };
  }

  private lensOf(stage: Stage): { aperture: number; focus: number } {
    return { aperture: this.lens.aperture ?? stage.lens.aperture, focus: this.lens.focus ?? stage.lens.focus };
  }

  private aim(stage: Stage, s: Sample, point: readonly [number, number]): void {
    const cam = stage.camera;
    const { width, height } = this.format;
    const lens = this.lensOf(stage);
    cam.aspect = width / height;
    cam.updateProjectionMatrix();
    const dx = point[0] * lens.aperture;
    const dy = point[1] * lens.aperture;
    const m = cam.projectionMatrix.elements;
    m[8] = -((m[0] as number) * dx) / lens.focus - (2 * s.px) / width;
    m[9] = -((m[5] as number) * dy) / lens.focus - (2 * s.py) / height;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    if (dx !== 0 || dy !== 0) {
      right.set(1, 0, 0).applyQuaternion(cam.quaternion);
      up.set(0, 1, 0).applyQuaternion(cam.quaternion);
      cam.position.addScaledVector(right, dx).addScaledVector(up, dy);
    }
    cam.updateMatrixWorld(true);
  }

  // Depth first: every opaque shader material is drawn once with nothing but its vertex shader, into a depth texture of its own,
  // and every shader material then drops the fragments that lie behind it. Each pixel is shaded about once, whatever stands behind what.
  private depthFirst(stage: Stage): void {
    const r = this.renderer;
    const swapped: [Drawn, THREE.Material][] = [];
    const hidden: THREE.Object3D[] = [];
    stage.scene.traverseVisible((o) => {
      if (!isDrawn(o)) return;
      const m = Array.isArray(o.material) ? null : o.material;
      const twin = m ? depthTwin(m) : null;
      if (m) rejectHidden(m, this.seen, this.seenOn);
      if (m && twin) swapped.push([o, m]);
      else hidden.push(o);
    });
    // Hidden by layer and not by `visible`, so that the children of a hidden object are still drawn.
    const layers = hidden.map((o) => o.layers.mask);
    for (const o of hidden) o.layers.mask = 0;
    for (const [o, m] of swapped) o.material = m.userData.depthTwin as THREE.Material;
    try {
      r.setRenderTarget(this.seenTarget);
      r.clear(false, true, false);
      r.render(stage.scene, stage.camera);
    } finally {
      hidden.forEach((o, i) => { o.layers.mask = layers[i] as number; });
      for (const [o, m] of swapped) o.material = m;
    }
  }

  private accumulate(stage: Stage, frame: number, seq: number, samples: readonly RenderSample[], worldShift: number, withVolume: boolean, background: THREE.Color | null = null, depthFirst = true, drawStandIns?: () => void): void {
    const r = this.renderer;
    const scene = this.sceneTarget as THREE.WebGLRenderTarget;
    const volume = this.volumeTarget as THREE.WebGLRenderTarget;
    const warpTarget = this.warpTarget as THREE.WebGLRenderTarget;
    const accum = this.accumTarget as THREE.WebGLRenderTarget;
    const count = samples.length;
    const points = lensPoints(count);
    // The card loop's cross-fade: the samples are drawn for this frame and again for the frame one loop length earlier, each world by its share.
    // A share of 0 is not drawn, so a frame outside the fade costs what it did and the loop's last frame is drawn by the calls that draw its first.
    const fade = this.earlier;
    const worlds: [number, number][] = !fade || fade.weight <= 0 ? [[frame, 1]] : fade.weight >= 1 ? [[fade.frame, 1]] : [[frame, 1 - fade.weight], [fade.frame, fade.weight]];
    this.open = false;
    this.shares = count;
    stage.resize(this.format.width, this.format.height);
    r.setRenderTarget(accum);
    r.clear(true, false, false);
    const v = this.resolve.uniforms;
    (v.uSize!.value as THREE.Vector2).set(scene.width, scene.height);
    (v.uHalf!.value as THREE.Vector2).set(volume.width, volume.height);
    for (let n = 0; n < worlds.length * count; n++) {
      const i = n % count;
      const [at, part] = worlds[(n - i) / count] as [number, number];
      // The world keeps the whole shutter. The camera's own shutter closes early on a fast move (film.maxSmearShare), and the world runs on by the rest.
      const share = shutterShare(stage, at, this.format.width / this.format.height);
      const s = samples[i] as RenderSample;
      if (share === 1) stage.setTime((at + s.shutter * SHUTTER) / FPS, worldShift);
      else if (s.limitedCameraShutter !== undefined) {
        const camera = s.limitedCameraShutter * share;
        stage.setTime((at + camera * SHUTTER) / FPS, worldShift + (s.shutter - camera) * SHUTTER / FPS);
      }
      else stage.setTime((at + s.shutter * SHUTTER * share) / FPS, worldShift + (s.shutter * SHUTTER * (1 - share)) / FPS);
      this.aim(stage, s, points[i] as [number, number]);
      const lens = this.lensOf(stage);
      if (lens.aperture > 0) this.open = true;
      stage.beforeSample(r);
      r.setRenderTarget(scene);
      if (background) r.setClearColor(background, 1);
      r.clear(true, true, false);
      if (background) r.setClearColor(0x000000, 0);
      const first = depthFirst && stage.depthFirst === true;
      if (first) {
        this.depthFirst(stage);
        r.setRenderTarget(scene);
      }
      this.seenOn.value = first ? 1 : 0;
      if (drawStandIns) drawStandIns();
      else r.render(stage.scene, stage.camera);
      this.seenOn.value = 0;
      const fume = withVolume ? stage.volume : null;
      const warp = withVolume ? (stage.warp ?? null) : null;
      for (const [material, target] of [[fume, volume], [warp, warpTarget]] as const) {
        if (!material) continue;
        const u = material.uniforms;
        u.tDepth!.value = scene.depthTexture;
        (u.uInvProjection!.value as THREE.Matrix4).copy(stage.camera.projectionMatrixInverse);
        (u.uCameraWorld!.value as THREE.Matrix4).copy(stage.camera.matrixWorld);
        u.uSeq!.value = seq;
        u.uSampleIndex!.value = i;
        r.setRenderTarget(target);
        this.quad.material = material;
        this.quad.render(r);
      }
      v.tScene!.value = scene.texture;
      v.tVolume!.value = volume.texture;
      v.tWarp!.value = warpTarget.texture;
      v.tDepth!.value = scene.depthTexture;
      v.uWeight!.value = part / count;
      v.uHasVolume!.value = fume ? 1 : 0;
      v.uHasWarp!.value = warp ? 1 : 0;
      v.uNear!.value = stage.camera.near;
      v.uFar!.value = stage.camera.far;
      (v.uKnee!.value as THREE.Vector2).set(stage.look.knee?.[0] ?? 0, stage.look.knee?.[1] ?? 0);
      // The focal length in pixels is the frame's half height times the projection's vertical scale.
      (v.uLens!.value as THREE.Vector3).set(lens.aperture * (stage.camera.projectionMatrix.elements[5] as number) * 0.5 * this.format.height, 1 / lens.focus, maxCoc(this.format.height));
      r.setRenderTarget(accum);
      this.quad.material = this.resolve;
      this.quad.render(r);
    }
  }

  private show(stage: Stage, seq: number, diag: Diagnostic, target: THREE.WebGLRenderTarget | null = null, plain = false): void {
    const accum = this.accumTarget as THREE.WebGLRenderTarget;
    const scene = this.sceneTarget as THREE.WebGLRenderTarget;
    // The blur by depth runs once, on the average, and only when a sample of this frame had its lens open: a closed lens draws nothing here.
    const picture = this.open && diag !== 'standins' ? this.blur.render(accum.texture, blurShare(this.shares), stage.look.focusDiscs === true) : accum.texture;
    this.post.render(picture, scene.depthTexture, stage.look, seq, diag, stage.camera.near, stage.camera.far, target, plain, this.open ? accum.texture : null, maxCoc(this.format.height));
  }

  private shown(): [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget] {
    const { width, height } = this.format;
    const make = (): THREE.WebGLRenderTarget =>
      new THREE.WebGLRenderTarget(width, height, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, depthBuffer: false, colorSpace: THREE.NoColorSpace });
    this.shownA ??= make();
    this.shownB ??= make();
    return [this.shownA, this.shownB];
  }

  private flagged(stage: Stage): { parts: Map<string, LivePart>; effect: boolean } {
    const parts = new Map<string, LivePart>();
    let effect = false;
    for (const p of stage.parts?.all() ?? []) {
      if (p.state !== 'stand-in' || (this.part !== null && p.id !== this.part)) continue;
      if (p.kind === 'effect') effect = true;
      else parts.set(p.id, p);
    }
    return { parts, effect };
  }

  private renderStandIns(stage: Stage, frame: number, seq: number): void {
    const r = this.renderer;
    const { parts, effect } = this.flagged(stage);
    this.accumulate(stage, frame, seq, [CENTRE], this.hold, false, effect ? FLAG_EFFECT : null, false, () => {
      // The stage can replace materials in setTime or beforeSample; mask the ones this sample will draw.
      const swapped: [Drawn, THREE.Material | THREE.Material[]][] = [];
      const muted = new Set<THREE.Material>();
      try {
        stage.scene.traverse((o) => {
          if (!isDrawn(o)) return;
          const id = partOf(o);
          const list = Array.isArray(o.material) ? o.material : [o.material];
          if (id !== null && parts.has(id)) {
            swapped.push([o, o.material]);
            const twins = list.map((m) => flagMaterial(m, FLAG_SOLID));
            o.material = Array.isArray(o.material) ? twins : (twins[0] as THREE.Material);
          } else {
            for (const m of list) if (m.colorWrite) muted.add(m);
          }
        });
        for (const m of muted) m.colorWrite = false;
        r.render(stage.scene, stage.camera);
      } finally {
        for (const m of muted) m.colorWrite = true;
        for (const [o, m] of swapped) o.material = m;
      }
    });
    this.show(stage, seq, 'standins');
  }

  private renderSolo(stage: Stage, frame: number, seq: number, samples: readonly RenderSample[]): void {
    const part = stage.parts?.byId(this.part ?? '');
    const hidden: THREE.Object3D[] = [];
    const solid = part?.kind === 'solid';
    stage.scene.traverse((o) => {
      if (!isDrawn(o) || !o.visible) return;
      if (solid ? partOf(o) !== part?.id : !part) {
        o.visible = false;
        hidden.push(o);
      }
    });
    stage.solo?.(part ? part.id : null);
    try {
      this.accumulate(stage, frame, seq, samples, this.hold, part ? part.kind === 'effect' : false);
    } finally {
      stage.solo?.(null);
      for (const o of hidden) o.visible = true;
    }
    this.show(stage, seq, null);
  }

  private renderMotion(stage: Stage, frame: number, seq: number, samples: readonly RenderSample[]): void {
    const [a, b] = this.shown();
    this.accumulate(stage, frame, seq, samples, this.hold, true);
    this.show(stage, seq, null, a, true);
    this.accumulate(stage, frame, seq, samples, this.hold + config.motion.checkGapSeconds, true);
    this.show(stage, seq, null, b, true);
    this.post.difference(a.texture, b.texture);
  }

  render(stage: Stage, frame: number, seq: number, tier: string, earlier: Earlier | null = null): void {
    const samples = renderSamples(seq, tier, this.format.id);
    this.earlier = earlier;
    if (this.diagnostic === 'standins') this.renderStandIns(stage, frame, seq);
    else if (this.diagnostic === 'solo') this.renderSolo(stage, frame, seq, samples);
    else if (this.diagnostic === 'motion') this.renderMotion(stage, frame, seq, samples);
    else {
      this.accumulate(stage, frame, seq, samples, this.hold, true);
      this.show(stage, seq, this.diagnostic);
    }
    this.finish();
  }

  finish(): void {
    this.gl.readPixels(0, 0, 1, 1, this.gl.RGBA, this.gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  pixels(): Uint8Array<ArrayBuffer> {
    const { width, height } = this.format;
    const out = new Uint8Array(new ArrayBuffer(width * height * 4));
    this.renderer.setRenderTarget(null);
    this.gl.readPixels(0, 0, width, height, this.gl.RGBA, this.gl.UNSIGNED_BYTE, out);
    return out;
  }
}
