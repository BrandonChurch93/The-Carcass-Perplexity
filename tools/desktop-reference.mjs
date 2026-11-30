// Draws the reference pictures for the desktop gate (tools/desktop-gate.mjs) on the cloud machine.
// Each frame is drawn at 3840 x 2160, final tier, and kept as one whole-frame picture at 960 x 540 and
// three crops at full size. The gate draws the same frames on the graphics card and compares them.
// usage: node tools/desktop-reference.mjs OUT_DIR FRAME [FRAME ...]
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { state } from './lib/hash.mjs';
import { closeRenderer, filmInfo, renderRaw, rendererState } from './lib/render.mjs';
import { isMain } from './lib/img.mjs';

export const WIDTH = 3840;
export const HEIGHT = 2160;
export const WHOLE = { width: 960, height: 540 };
// Three crops at full size, each 960 x 540: lower left, centre and upper right of the frame.
export const CROPS = [
  { name: 'a', left: 480, top: 1350, width: 960, height: 540 },
  { name: 'b', left: 1440, top: 810, width: 960, height: 540 },
  { name: 'c', left: 2400, top: 270, width: 960, height: 540 },
];
const sha = (b) => createHash('sha256').update(b).digest('hex');

// The pictures of one drawn frame, made the same way on the cloud machine and on the desktop.
// `raw` is what renderRaw returns: RGBA, bottom row first.
export async function picturesOf(raw) {
  const upright = await sharp(raw, { raw: { width: WIDTH, height: HEIGHT, channels: 4 } }).flip().removeAlpha().raw().toBuffer();
  const from = () => sharp(upright, { raw: { width: WIDTH, height: HEIGHT, channels: 3 } });
  const out = [{ name: 'whole', bounds: null, raster: await from().resize(WHOLE.width, WHOLE.height, { kernel: 'lanczos3' }).raw().toBuffer(), ...WHOLE }];
  for (const c of CROPS) {
    const { name, ...bounds } = c;
    out.push({ name, bounds, raster: await from().extract(bounds).raw().toBuffer(), width: c.width, height: c.height });
  }
  return { upright, pictures: out };
}

export const pngOf = (p) => sharp(p.raster, { raw: { width: p.width, height: p.height, channels: 3 } }).png({ compressionLevel: 9 }).toBuffer();

if (isMain(import.meta)) {
  const [out, ...list] = process.argv.slice(2);
  const frames = list.map(Number);
  if (!out || !frames.length || frames.some((f) => !Number.isInteger(f) || f < 0)) {
    console.error('usage: node tools/desktop-reference.mjs OUT_DIR FRAME [FRAME ...]');
    process.exit(1);
  }
  fs.mkdirSync(out, { recursive: true });
  try {
    const film = await filmInfo();
    const renderer = await rendererState();
    for (const frame of frames) {
      const shot = film.shots.find((s) => frame >= s.first && frame <= s.last);
      const began = performance.now();
      const r = await renderRaw({ frame, tier: 'final', format: 'uhd' });
      if (r.width !== WIDTH || r.height !== HEIGHT || r.frame !== frame) throw new Error(`frame ${frame} came back as ${r.width} x ${r.height}, frame ${r.frame}`);
      const { upright, pictures } = await picturesOf(r.data);
      let peak = 0;
      for (let i = 0; i < upright.length; i++) if (upright[i] > peak) peak = upright[i];
      const files = {};
      for (const p of pictures) {
        const png = await pngOf(p);
        const name = `f${String(frame).padStart(5, '0')}-${p.name}.png`;
        fs.writeFileSync(path.join(out, name), png);
        files[p.name] = { image: name, sha256: sha(png), bounds: p.bounds };
      }
      const record = {
        schema: 'the-carcass/desktop-reference/v1', frame, shot: shot?.id ?? null, unit: shot?.unit ?? null,
        rawSha256: sha(r.data), peakCode: peak, files, drawSeconds: Math.round(r.seconds * 10) / 10,
        seconds: Math.round((performance.now() - began) / 100) / 10, built: state(), rendererBuilt: renderer.built, browser: renderer.browser,
        frameCount: film.frameCount,
      };
      fs.writeFileSync(path.join(out, `f${String(frame).padStart(5, '0')}.json`), `${JSON.stringify(record, null, 2)}\n`);
      console.log(`desktop-reference: frame ${frame} (${record.shot}) drawn in ${record.seconds} s, peak ${peak}`);
    }
  } finally {
    await closeRenderer();
  }
}
