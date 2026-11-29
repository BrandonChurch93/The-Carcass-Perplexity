import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

// Version 1 did not check source stability across decoding and promotion.
// Never upgrade an existing receipt by relabeling it; v2 comes from this producer run.
export const RECIPE_SCHEMA = 'carcass/mix-receipt 2';

function stamp(stat) {
  if (!stat.isFile() || stat.size === 0n) throw new Error('expected a nonempty regular file');
  return [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(':');
}

export function snapshotMixFile(file, keepBytes = false) {
  const before = stamp(fs.statSync(file, { bigint: true }));
  const fd = fs.openSync(file, 'r');
  try {
    if (stamp(fs.fstatSync(fd, { bigint: true })) !== before) throw new Error(`${file} changed before it was read.`);
    const hash = createHash('sha256');
    const bytes = keepBytes ? fs.readFileSync(fd) : null;
    if (bytes) hash.update(bytes);
    else {
      const block = Buffer.allocUnsafe(1024 * 1024);
      let n;
      while ((n = fs.readSync(fd, block)) > 0) hash.update(block.subarray(0, n));
    }
    if (stamp(fs.fstatSync(fd, { bigint: true })) !== before || stamp(fs.statSync(file, { bigint: true })) !== before) {
      throw new Error(`${file} changed while it was being read.`);
    }
    return { file, stamp: before, sha256: hash.digest('hex'), bytes };
  } finally {
    fs.closeSync(fd);
  }
}

export function checkMixFile(before) {
  let after;
  try {
    after = snapshotMixFile(before.file);
  } catch (cause) {
    throw new Error(`mix source ${before.file} changed or could not be read; no new receipt was issued`, { cause });
  }
  if (before.stamp !== after.stamp || before.sha256 !== after.sha256) {
    throw new Error(`mix source ${before.file} changed during mixing; no new receipt was issued`);
  }
}

const identity = (stat) => `${stat.dev}:${stat.ino}`;

function physicalParent(dir) {
  const real = fs.realpathSync.native(dir);
  const stat = fs.statSync(real, { bigint: true });
  if (!stat.isDirectory()) throw new Error(`mix destination ancestor ${dir} is not a directory`);
  return identity(stat);
}

function destinationPath(file) {
  const opts = { bigint: true, throwIfNoEntry: false };
  const leaf = fs.lstatSync(file, opts);
  if (leaf && !leaf.isFile()) throw new Error(`mix destination ${file} must be a regular file, not a directory, symlink or special file`);
  const tail = [path.basename(file)];
  let ancestor = path.dirname(file);
  // Resolve even when all the requested parent directories are still missing.
  // lstat observes a dangling symlink; realpath then refuses it instead of skipping it.
  while (!fs.lstatSync(ancestor, opts)) {
    tail.unshift(path.basename(ancestor));
    ancestor = path.dirname(ancestor);
  }
  return { file, parent: physicalParent(ancestor), tail, leaf: leaf ? identity(leaf) : null };
}

function sourcePath(file) {
  const real = fs.realpathSync.native(file);
  return { file, parent: physicalParent(path.dirname(real)), tail: [path.basename(real)], leaf: identity(fs.statSync(real, { bigint: true })) };
}

const ascii = /^[\x00-\x7f]+$/;
function overlappingPaths(a, b) {
  if (a.leaf && b.leaf) return a.leaf === b.leaf;
  if (a.parent !== b.parent) return false;
  // Any missing file/ancestor is not yet resolvable by the filesystem. Treat ASCII
  // case variants as aliases even on case-sensitive hosts. For future Unicode
  // spellings within one real parent, fail closed where no ASCII component proves
  // separation; JS case folding isn't a filesystem Unicode comparator.
  return a.tail.slice(0, Math.min(a.tail.length, b.tail.length)).every((ap, i) => {
    const bp = b.tail[i];
    return !ascii.test(ap) || !ascii.test(bp) || ap.toLowerCase() === bp.toLowerCase();
  });
}

export function checkMixPaths(sources, outputs) {
  const inputs = sources.map(sourcePath);
  const destinations = outputs.map(destinationPath);
  destinations.forEach((a, i) => {
    for (const b of [...inputs, ...destinations.slice(0, i)]) {
      if (overlappingPaths(a, b)) throw new Error(`mix paths collide or cannot be safely distinguished: ${a.file} and ${b.file}`);
    }
  });
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map((k) => [k, canonical(value[k])]));
  return value;
}

export function mixRecipeSha256(cut, cfg) {
  const { schema, fps, frameCount, music, lines, sounds, mix } = cut;
  const recipe = { schema: RECIPE_SCHEMA, cut: { schema, fps, frameCount, music, lines, sounds, mix }, seed: cfg.seed, audio: cfg.audio };
  return createHash('sha256').update(JSON.stringify(canonical(recipe))).digest('hex');
}

export function mixInputFiles(cut) {
  return [...new Set([cut.music?.file, ...(cut.lines ?? []).map((l) => l.file), ...(cut.sounds ?? []).map((s) => s.file)].filter(Boolean))];
}
