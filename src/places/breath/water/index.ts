// The water of the Breath: the tide channel that crosses the shelf, the pools on the flats and the sea beyond.
// One level sheet. What is under it is the lead's land: the sheet is laid over it by depth, clear where it is shallow, so the bed shows.
import * as THREE from 'three';
import type { Context, Piece } from '../shared/context';
import { FRAGMENT, VERTEX } from './shaders';
import { bandMap, bedMap } from './maps';
import { flowMap } from './flow';
import { EDGE_FRAGMENT, EDGE_VERTEX, edgeGeometry } from './edge';
import { SEA_LEVEL, WIND, channelX, shotSpan } from '../shared/anchors';
import { stagedSeconds } from '../shared/stage';
import { MIRROR } from '../waders/mirror';
import { CONTACT, RIPPLES } from '../waders/ripples';
import { COLLAR_VERTEX, collarGeometry } from './collar';

export const PARTS: readonly string[] = ['sea'];

/** The bed beyond the shelf, to the horizon. On the shelf the water reads the rig's own land. */
const FAR = { x: 0, z: 0, half: 6000, cells: 512 };
const WORLD = 16000;
const GRID = 200;

export function create(ctx: Context): Piece {
  const height = (x: number, z: number): number => ctx.rig.land.height(x, z);
  const far = bedMap(height, SEA_LEVEL, FAR.x, FAR.z, FAR.half, FAR.cells);
  // Two squares of waves; the shader lays each down several times over at unlike sizes and bearings, each size with its own speed (shaders.ts).
  const waves = bandMap(ctx.rng('water-waves'), 256, 12, 72, 1.5);
  const ripples = bandMap(ctx.rng('water-ripples'), 256, 12, 72, 1.7);

  const flow = flowMap(height, SEA_LEVEL, channelX);

  const frame = new THREE.Vector2(3840, 2160);
  // Staged by shot: the wide view from above (breath-01) sees the channel as green water over pale silt from its first frame to its last.
  const high = { value: 0 };
  const wide = shotSpan('breath-01');
  const contactClose = { value: 0 };
  const feeding = shotSpan('breath-04');
  const uniforms = {
    ...ctx.rig.uniforms,
    tBedFar: { value: far },
    uBedFar: { value: new THREE.Vector4(FAR.x - FAR.half, FAR.z - FAR.half, 1 / (2 * FAR.half), 0) },
    tWave: { value: waves },
    tRipple: { value: ripples },
    uSea: { value: SEA_LEVEL },
    uWind: { value: new THREE.Vector2(WIND[0], WIND[1]).normalize() },
    uHigh: high,
    uContactClose: contactClose,
    tMirror: MIRROR.texture,
    tRings: RIPPLES.texture,
    uFrame: { value: frame },
    tLines: { value: flow.lines },
    tCarried: { value: flow.carried },
    uFlowRect: { value: flow.rect },
  };
  const collarUniforms = { ...uniforms, uContact: CONTACT.points };
  // A different program at the existing camera cut, not a different mesh or another draw. The wide shot does not compile feeding projection.
  const waterMaterial = (collarOn: boolean, wideOptics: boolean): THREE.ShaderMaterial => new THREE.ShaderMaterial({
    vertexShader: collarOn ? COLLAR_VERTEX : VERTEX,
    fragmentShader: FRAGMENT,
    defines: { ...(collarOn ? { COLLAR: '' } : {}), ...(wideOptics ? { WIDE_OPTICS: '' } : {}) },
    uniforms: collarOn ? collarUniforms : uniforms,
    transparent: true,
    depthWrite: !collarOn,
    ...(collarOn ? { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 } : {}),
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  const sheetMaterials = [waterMaterial(false, false), waterMaterial(false, true)] as const;
  // The sheet is a grid, fine at the shaft and coarse far out. As one quad sixteen kilometres wide its depth was worked out across the whole
  // of it, and at some places of a travelling lens it came out a hand deeper than it is: the bed then stood through it for a frame.
  const geometry = new THREE.PlaneGeometry(2, 2, GRID, GRID).rotateX(-Math.PI / 2);
  const at = geometry.getAttribute('position') as THREE.BufferAttribute;
  const spread = (u: number): number => 0.5 * WORLD * (0.02 * u + 0.98 * u * u * u);
  for (let i = 0; i < at.count; i++) at.setXYZ(i, spread(at.getX(i)), 0, spread(at.getZ(i)));
  at.needsUpdate = true;
  const sheet = new THREE.Mesh(geometry, sheetMaterials[0]);
  sheet.position.y = SEA_LEVEL;
  sheet.frustumCulled = false;
  sheet.renderOrder = 10;
  // The water's edge on the rock (edge.ts), drawn after the sheet and over the land.
  const edgeMaterial = new THREE.ShaderMaterial({
    vertexShader: EDGE_VERTEX,
    fragmentShader: EDGE_FRAGMENT,
    uniforms: { ...ctx.rig.uniforms, uSea: uniforms.uSea, tCarried: uniforms.tCarried, uFlowRect: uniforms.uFlowRect, uHigh: high },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  const edgeShape = edgeGeometry(height, SEA_LEVEL);
  const edge = new THREE.Mesh(edgeShape, edgeMaterial);
  edge.frustumCulled = false;
  edge.renderOrder = 11;
  // The lifted water round what stands in it (collar.ts): the sheet's own shading on a disc at every contact the waders name.
  const collarMaterials = [waterMaterial(true, false), waterMaterial(true, true)] as const;
  const collarShape = collarGeometry();
  const collar = new THREE.Mesh(collarShape, collarMaterials[0]);
  collar.frustumCulled = false;
  collar.renderOrder = 12;
  const sea = new THREE.Group();
  sea.add(sheet, edge, collar);
  ctx.scene.add(ctx.parts.built('sea', sea));

  return {
    setTime: () => {
      const at = stagedSeconds();
      const optics = at >= wide[0] && at <= wide[1] ? 1 : 0;
      high.value = optics;
      contactClose.value = at >= feeding[0] && at <= feeding[1] ? 1 : 0;
      sheet.material = sheetMaterials[optics];
      collar.material = collarMaterials[optics];
    },
    resize: (w, h) => {
      frame.set(w, h);
    },
    dispose: () => {
      geometry.dispose();
      for (const material of sheetMaterials) material.dispose();
      edgeShape.dispose();
      edgeMaterial.dispose();
      collarShape.dispose();
      for (const material of collarMaterials) material.dispose();
      far.dispose();
      waves.dispose();
      ripples.dispose();
      flow.lines.dispose();
      flow.carried.dispose();
    },
  };
}
