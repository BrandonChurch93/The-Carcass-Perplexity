import path from 'node:path';
import { parseArgs } from 'node:util';
import { config, readJson } from './lib/paths.mjs';
import { isMain } from './lib/img.mjs';
import { LOOP_DIR, makeCardWeb } from './lib/film-run.mjs';

export const USAGE = 'usage: node tools/card-web.mjs [--master FILE] [--crop W:H:X:Y] [--size WxH] [--bitrate MBPS] [--output FILE]';

export function cardWebOptions(argv, cfg) {
  const { values: a, tokens } = parseArgs({
    args: argv,
    options: {
      master: { type: 'string' }, crop: { type: 'string' }, size: { type: 'string' },
      bitrate: { type: 'string' }, output: { type: 'string' }, help: { type: 'boolean' },
    },
    tokens: true,
  });
  if (new Set(tokens.map((token) => token.name)).size !== tokens.length) throw new Error('Give each card web option at most once.');
  if (a.help) return null;
  const components = (value, pattern, separator, label) => {
    if (value === undefined) return null;
    if (!pattern.test(value)) throw new Error(`Invalid ${label}.`);
    return value.split(separator).map(Number);
  };
  const crop = components(a.crop, /^\d+:\d+:\d+:\d+$/, ':', '--crop (W:H:X:Y)');
  const size = components(a.size, /^\d+x\d+$/, 'x', '--size (WxH)');
  const bitrateMbps = a.bitrate === undefined ? null : Number(a.bitrate);
  if (a.bitrate !== undefined && !/^\d+(?:\.\d+)?$/.test(a.bitrate)) throw new Error('Invalid --bitrate (Mbps).');
  const webOptions = crop || size || bitrateMbps !== null ? {
    crop: crop && { width: crop[0], height: crop[1], x: crop[2], y: crop[3] },
    size: size && { width: size[0], height: size[1] },
    bitrateMbps,
  } : null;
  if (webOptions && !a.output) throw new Error('A custom card web derivative requires --output.');
  if (a.master === '' || (a.output !== undefined && path.extname(a.output) !== '.mp4')) {
    throw new Error('Give a nonempty master path and an .mp4 output path.');
  }
  const src = path.resolve(a.master ?? path.join(LOOP_DIR, cfg.export.files.cardLoop));
  const file = path.resolve(a.output ?? path.join(path.dirname(src), cfg.export.files.cardLoopWeb));
  return { src, file, webOptions };
}

if (isMain(import.meta)) {
  try {
    const cfg = config();
    const options = cardWebOptions(process.argv.slice(2), cfg);
    if (!options) console.log(USAGE);
    else {
      const record = readJson(`${options.src}.json`);
      if (record.kind !== 'loop' || record.name !== path.basename(options.src) || record.sound !== null) {
        throw new Error('Expected the silent loop master and its original record beside it.');
      }
      const { file, probe } = makeCardWeb({
        ...options, cfg, record, format: record.format, rate: record.rate, frames: record.frames,
        cardRoles: { masterRecord: [`${options.src}.json`] },
      });
      console.log(`card-web: wrote ${file}, ${probe.width} x ${probe.height}, ${probe.frames} frames at ${probe.fps} fps`);
    }
  } catch (error) {
    console.error(`card-web: ${error.message}`);
    process.exitCode = 1;
  }
}
