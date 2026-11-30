// Says whether this checkout holds the locked picture named in handoff/desktop/manifest.json.
// The picture hashes are made from the bytes of the working tree, so a line ending changed by Git
// on Windows shows here as a changed picture, before a single frame is drawn.
// usage: node tools/desktop-identity.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { state } from './lib/hash.mjs';
import { rel } from './lib/paths.mjs';

export function identityFaults(now, want) {
  const wrong = [];
  if (now?.engine !== want.engine) wrong.push(`engine ${now?.engine ?? 'missing'} != ${want.engine}`);
  for (const [id, hash] of Object.entries(want.units)) {
    if (now?.units?.[id] !== hash) wrong.push(`${id} ${now?.units?.[id] ?? 'missing'} != ${hash}`);
  }
  for (const id of Object.keys(now?.units ?? {})) if (!Object.hasOwn(want.units, id)) wrong.push(`${id} is not in the manifest`);
  return wrong;
}

const isMain = Boolean(process.argv[1]) && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  let line;
  try {
    const manifest = JSON.parse(fs.readFileSync(rel('handoff', 'desktop', 'manifest.json'), 'utf8').replace(/^\uFEFF/, ''));
    const wrong = identityFaults(state(), manifest.identity);
    line = wrong.length ? `IDENTITY: WRONG ${wrong.join('; ')}` : `IDENTITY: OK engine=${manifest.identity.engine}`;
  } catch (error) {
    line = `IDENTITY: WRONG ${String(error?.message ?? error).replace(/[\r\n]+/g, ' ')}`;
  }
  console.log(line);
  process.exitCode = line.startsWith('IDENTITY: OK') ? 0 : 1;
}
