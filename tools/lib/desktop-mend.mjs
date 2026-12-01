import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

export const MEND_LIST = 'handoff/review-copy/mend.json';
export const BASE_PIECES = 'handoff/review-copy/pieces.json';
export const MEND_DIR = 'capture-vulkan-3';
export const MEND_INVENTORY = 'redrawn-pieces.txt';
export const HASH = /^[a-f0-9]{64}$/;
const HASH16 = /^[a-f0-9]{16}$/;
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const need = (ok, why) => { if (!ok) throw new Error(why); };
const picNames = ['whole', 'a', 'b', 'c'];
export const pieceFile = ({ first, last }, format = 'uhd', tier = 'final', rate = 60) =>
  `chunks/film-${format}-${tier}-${rate}fps-${String(first).padStart(6, '0')}-${String(last).padStart(6, '0')}.mp4`;

export function assertPlainDirectory(dir) {
  const absolute = path.resolve(dir);
  const native = fs.realpathSync.native(absolute);
  const cmp = (p) => process.platform === 'win32' ? p.toLowerCase() : p;
  need(fs.lstatSync(absolute).isDirectory() && cmp(absolute) === cmp(native), `Not a plain directory: ${dir}`);
  return absolute;
}

export function readPlain(file) {
  assertPlainDirectory(path.dirname(file));
  const stat = fs.lstatSync(file);
  need(stat.isFile() && stat.nlink === 1, `Not a plain file: ${file}`);
  return fs.readFileSync(file);
}

export function headCommit(root) {
  return execFileSync('git', ['rev-parse', '--verify', 'HEAD'], { cwd: root, encoding: 'utf8',
    windowsHide: true, timeout: 10000 }).trim();
}

export function isMendHead(root) {
  return /^MEND: /.test(execFileSync('git', ['log', '-1', '--format=%s'], { cwd: root, encoding: 'utf8',
    windowsHide: true, timeout: 10000 }));
}

export function parseMendList(bytes, count) {
  const o = JSON.parse(String(bytes));
  need(o?.schema === 'the-carcass/mend-list/v1' && Object.keys(o).length === 2 && Array.isArray(o.pieces) &&
    o.pieces.length > 0 && o.pieces.every((i, n) => Number.isSafeInteger(i) && i >= 0 && i < count &&
      (n === 0 || i > o.pieces[n - 1])), 'MEND list must contain strictly increasing, unique, in-range piece indexes.');
  return { listSha256: sha(bytes), pieces: o.pieces };
}

export function selectMendPieces(list, plan) {
  return list.pieces.map((index) => {
    const c = plan[index];
    need(c?.index === index && Number.isSafeInteger(c.first) && Number.isSafeInteger(c.last) && c.first >= 0 &&
      c.last >= c.first && c.last - c.first + 1 === c.frames, `MEND piece ${index} is not an exact member of the plan.`);
    return c;
  });
}

export function exactMendSpan(rows, planned) {
  need(Array.isArray(rows) && rows.length === planned.length, 'MEND receipts do not cover the exact piece list.');
  let frames = 0;
  for (const [i, c] of planned.entries()) {
    const row = rows[i];
    need(row && ['index', 'first', 'last', 'frames'].every((k) => row[k] === c[k]),
      `MEND receipt differs from planned piece ${c.index}.`);
    frames += c.frames;
  }
  return frames;
}

export function validateBasePieces(base, plan, { format = 'uhd', tier = 'final', rate = 60, frames = 11861 } = {}) {
  need(base?.schema === 'the-carcass/review-copy-pieces/v1' && base.frames === frames && Array.isArray(base.chunks) &&
    base.chunks.length > 0, 'Wrong baseline pieces manifest.');
  let next = 0;
  for (const [i, c] of base.chunks.entries()) {
    need(c.index === i && c.first === next && Number.isSafeInteger(c.frames) && c.frames > 0 &&
      c.last === c.first + c.frames - 1 && c.file === pieceFile(c, format, tier, rate) &&
      Number.isSafeInteger(c.bytes) && c.bytes > 0 && HASH.test(c.sha256), `Invalid baseline piece ${i}.`);
    next = c.last + 1;
  }
  need(next === frames, 'Baseline timeline does not cover the whole film.');
  if (plan) exactMendSpan(base.chunks, plan);
  return base.chunks;
}

export function sameMend(a, b) {
  return a?.listSha256 === b.listSha256 && Array.isArray(a.pieces) &&
    a.pieces.length === b.pieces.length && a.pieces.every((v, i) => v === b.pieces[i]);
}

export const mendInventoryText = (rows) => `name\tbytes\tsha256\n${rows.map((c) =>
  `${path.posix.basename(c.file)}\t${c.bytes}\t${c.sha256}\n`).join('')}`;

export const comparisonsInPieces = (frames, pieces) => frames
  .filter(({ frame }) => pieces.some((c) => frame >= c.first && frame <= c.last));

export function mendReferenceBindings(manifest, pieces, readReceipt) {
  return comparisonsInPieces(manifest.frames, pieces).map((f) => {
    const r = readReceipt(f.frame);
    const units = Object.entries(manifest.identity.units);
    const current = (built) => built?.engine === manifest.identity.engine &&
      Object.keys(built.units ?? {}).length === units.length &&
      units.every(([id, hash]) => HASH16.test(hash) && built.units?.[id] === hash);
    need(r?.schema === 'the-carcass/desktop-reference/v1' && r.frame === f.frame && r.unit === f.unit &&
      r.shot === f.shot && r.frameCount === manifest.frameCount && current(r.built) && current(r.rendererBuilt) &&
      r.browser === (manifest.referenceBrowser?.version ?? manifest.referenceBrowser) &&
      HASH.test(r.rawSha256) && r.rawSha256 === f.referenceRawSha256 && r.peakCode === f.referencePeakCode,
    `MEND reference f${f.frame} is not bound to the renewed final drawing and manifest.`);
    const images = Object.fromEntries(picNames.map((name) => {
      const item = f.files?.[name], made = r.files?.[name];
      need(HASH.test(item?.sha256) && made?.sha256 === item.sha256 && made.image === item.image,
        `MEND reference f${f.frame} ${name} does not match its renewed binding.`);
      return [name, item.sha256];
    }));
    return { frame: f.frame, referenceRawSha256: r.rawSha256, images };
  });
}

export function readMendReferences(manifest, pieces, root) {
  const dir = path.resolve(root, manifest.referenceDir);
  return mendReferenceBindings(manifest, pieces, (frame) => JSON.parse(readPlain(path.join(dir,
    `f${String(frame).padStart(5, '0')}.json`))));
}

export function assertMendGate(gate, list, references, commit, { rehearsal = false } = {}) {
  need(sameMend(gate.mend, list), 'MEND gate has not proved this exact piece list.');
  need(rehearsal || (gate.backend === 'vulkan' && gate.chrome?.source === 'pinned' && gate.identity?.commit === commit),
    'MEND requires the Vulkan gate of this exact checkout with pinned Chromium.');
  for (const r of references) {
    const row = gate.frames?.find(({ frame }) => frame === r.frame);
    need(row?.mendReference?.referenceRawSha256 === r.referenceRawSha256 &&
      picNames.every((n) => row.mendReference.images?.[n] === r.images[n]),
    `MEND gate did not compare f${r.frame} against the renewed reference bytes.`);
  }
}
