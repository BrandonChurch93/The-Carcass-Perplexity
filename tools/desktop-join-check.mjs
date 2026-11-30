// Read-only: validate the copied inventory and print absolutely pathed MP4s in
// the exact order the cloud decoder should open them. This never joins or muxes.
import path from 'node:path';
import { readJson, ROOT } from './lib/paths.mjs';
import { isMain } from './lib/img.mjs';
import { sameBuild } from './lib/film-core.mjs';
import { assertRecord, INVENTORY, need, PRODUCTION, regularFile, safeDir, singleLine, validateSpan,
  verifyChunkRecord } from './lib/desktop-proof.mjs';

export async function checkedChunkFiles(directory, { signal, rehearsal = false, acceptProvisional = false } = {}) {
  const dir = safeDir(path.resolve(directory));
  const inventoryFile = path.join(dir, 'inventory.json');
  regularFile(inventoryFile);
  const inventory = readJson(inventoryFile);
  need(inventory.schema === INVENTORY && inventory.spec, 'Wrong desktop inventory schema.');
  const { spec, chunks } = inventory;
  need(!spec.rehearsal || rehearsal, 'Rehearsal inventory is not a production capture; pass --rehearsal to check it explicitly.');
  need(inventory.identity && sameBuild(inventory.identity, readJson(path.join(ROOT, 'handoff', 'desktop', 'manifest.json')).identity),
    'Inventory picture identity does not match this checkout’s desktop manifest.');
  need(typeof spec.rehearsal === 'boolean' && /^[a-z][\w-]*$/.test(spec.format) && /^[a-z][\w-]*$/.test(spec.tier) &&
    [spec.width, spec.height, spec.rate].every((n) => Number.isSafeInteger(n) && n > 0), 'Invalid capture format.');
  if (!spec.rehearsal) need(['format', 'tier', 'width', 'height', 'rate'].every((k) => spec[k] === PRODUCTION[k]) &&
    spec.first === 0 && spec.framesTotal === PRODUCTION.frameCount, 'The production inventory is not the full locked 4K film.');
  validateSpan(chunks, spec, { complete: true });
  need(acceptProvisional || (!inventory.containsProvisionalChunks && !chunks.some((c) => c.provisional || c.gateVerdict === 'LOOK')),
    'Inventory contains chunks drawn under a provisional LOOK; pass --accept-provisional only after the Builder accepted that LOOK.');
  safeDir(path.join(dir, 'chunks'));
  const files = [];
  for (const c of chunks) {
    assertRecord(c, c, spec);
    files.push(await verifyChunkRecord(dir, c, spec, { count: true, signal }));
  }
  return files;
}

if (isMain(import.meta)) {
  try {
    const [dir, ...other] = process.argv.slice(2);
    need(dir && !dir.startsWith('--') && other.every((arg) => ['--rehearsal', '--accept-provisional'].includes(arg)) &&
      new Set(other).size === other.length, 'Usage: node tools/desktop-join-check.mjs CAPTURE_DIR [--rehearsal] [--accept-provisional]');
    for (const file of await checkedChunkFiles(dir, { rehearsal: other.includes('--rehearsal'),
      acceptProvisional: other.includes('--accept-provisional') })) console.log(file);
  } catch (e) {
    console.error(`JOIN CHECK: FAIL ${singleLine(e)}`);
    process.exitCode = 1;
  }
}
