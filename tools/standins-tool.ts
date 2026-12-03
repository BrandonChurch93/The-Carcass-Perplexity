import * as THREE from 'three';
import { install } from '../src/capture/interface';
import { Engine } from '../src/core/engine';
import { partOf } from '../src/core/place';
import type { Stage } from '../src/core/stage';

type Drawn = THREE.Mesh | THREE.Points | THREE.Line;
const isDrawn = (o: THREE.Object3D): o is Drawn =>
  (o as THREE.Mesh).isMesh === true || (o as THREE.Points).isPoints === true || (o as THREE.Line).isLine === true;
const magenta = new THREE.Color().setRGB(1, 0, 1);

function flag(source: THREE.Material): THREE.Material {
  const make = source.userData.flag as ((colour: THREE.Color) => THREE.Material) | undefined;
  if (make) return make(magenta);
  const twin = new THREE.MeshBasicMaterial({ color: magenta, side: source.side, toneMapped: false });
  twin.depthTest = source.depthTest;
  twin.depthWrite = source.depthWrite;
  return twin;
}

function drawMasked(engine: Engine, stage: Stage, draw: () => void): void {
  const solids = new Set(stage.parts?.all().filter((p) =>
    p.kind === 'solid' && p.state === 'stand-in' && (engine.part === null || p.id === engine.part)).map((p) => p.id));
  const swapped: [Drawn, THREE.Material | THREE.Material[]][] = [];
  const muted = new Set<THREE.Material>();
  try {
    stage.scene.traverse((o) => {
      if (!isDrawn(o)) return;
      const id = partOf(o);
      const list = Array.isArray(o.material) ? o.material : [o.material];
      if (id !== null && solids.has(id)) {
        swapped.push([o, o.material]);
        const twins = list.map(flag);
        o.material = Array.isArray(o.material) ? twins : twins[0]!;
      } else {
        for (const m of list) if (m.colorWrite) muted.add(m);
      }
    });
    for (const m of muted) m.colorWrite = false;
    draw();
  } finally {
    for (const m of muted) m.colorWrite = true;
    for (const [o, material] of swapped) o.material = material;
  }
}

const canvas = document.createElement('canvas');
document.body.appendChild(canvas);
const { engine } = install(canvas);
if (!(engine instanceof Engine)) throw new Error('The tools capture entry did not receive the shared Engine.');

// Wrap only this tool capture’s engine; other pages run the unmodified method.
const render = engine.render;
engine.render = function (this: Engine, stage, frame, seq, tier, earlier) {
  if (this.diagnostic !== 'standins') return render.call(this, stage, frame, seq, tier, earlier);

  const scene = stage.scene;
  const empty = new THREE.Scene();
  let timed = false;
  let prepared = 0;
  let drawn = 0;
  // Give the stock pre-sample traversal no objects to touch. After setTime
  // the engine gets the real scene; beforeSample itself sees unmasked materials.
  const delayed = new Proxy(stage, {
    get(target, key) {
      if (key === 'scene') return timed ? scene : empty;
      if (key === 'setTime') return (...args: Parameters<Stage['setTime']>) => {
        target.setTime(...args);
        timed = true;
      };
      if (key === 'beforeSample') return (...args: Parameters<Stage['beforeSample']>) => {
        target.beforeSample(...args);
        prepared++;
      };
      const value: unknown = Reflect.get(target, key, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  const renderer = this.renderer;
  const draw = renderer.render;
  renderer.render = (object, camera) => {
    if (object !== scene || camera !== stage.camera || prepared === drawn) return draw.call(renderer, object, camera);
    drawn++;
    drawMasked(this, stage, () => draw.call(renderer, object, camera));
  };
  try {
    render.call(this, delayed, frame, seq, tier, earlier);
    if (!drawn || drawn !== prepared) throw new Error('The tools stand-ins adapter did not mask every prepared sample.');
  } finally {
    renderer.render = draw;
  }
};
