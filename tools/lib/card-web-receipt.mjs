import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

// Hash the file, not its record or decoded pixels. Keep memory bounded for master cards.
export function cardMediaSha256(file) {
  const before = cardPath(file);
  const fd = fs.openSync(before.file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    if (stamp(fs.fstatSync(fd, { bigint: true })) !== before.stamp) changed(file);
    const hash = createHash('sha256');
    const bytes = Buffer.allocUnsafe(1024 * 1024);
    let count;
    while ((count = fs.readSync(fd, bytes, 0, bytes.length, null)) > 0) hash.update(bytes.subarray(0, count));
    if (stamp(fs.fstatSync(fd, { bigint: true })) !== before.stamp) changed(file);
    sameCardPaths([before]);
    return hash.digest('hex');
  } finally {
    fs.closeSync(fd);
  }
}

export const CARD_WEB_RECEIPT = 'carcass/card-web-ffmpeg/v1';
const validHash = (x) => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);

const stamp = (s) => [s.dev, s.ino, s.mode, s.size, s.mtimeNs, s.ctimeNs].join(':');
const changed = (file) => { throw new Error(`Card path changed during verification: ${file}.`); };

// Anchor missing parents at their nearest physical existing ancestor without creating anything.
// A dangling parent symlink or an existing non-directory is not a missing directory.
function physicalParent(requested) {
  let ancestor = path.resolve(path.dirname(requested));
  const missing = [];
  for (;;) {
    try {
      const real = fs.realpathSync(ancestor);
      const dir = fs.statSync(real, { bigint: true });
      if (!dir.isDirectory()) throw new Error(`Card parent is not a directory: ${real}.`);
      return { parent: path.join(real, ...missing), parentId: [`${dir.dev}:${dir.ino}`, ...missing].join('/') };
    } catch (e) {
      const next = path.dirname(ancestor);
      if (e.code !== 'ENOENT' || next === ancestor || fs.lstatSync(ancestor, { throwIfNoEntry: false })) throw e;
      missing.unshift(path.basename(ancestor));
      ancestor = next;
    }
  }
}

// Resolve directory aliases but never follow a symlink at an artifact leaf. Include paths for
// non-existent destinations so they cannot accidentally coincide with an input or sibling role.
function cardPath(requested, required = true) {
  const { parent, parentId } = physicalParent(requested);
  const file = path.join(parent, path.basename(requested));
  const stat = fs.lstatSync(file, { bigint: true, throwIfNoEntry: false });
  if (!stat && required) throw new Error(`Missing card file: ${requested}.`);
  if (stat && !stat.isFile()) throw new Error(`Card path is not a regular file (symlink or other type): ${requested}.`);
  return { requested, required, file, parentId, inode: stat ? `${stat.dev}:${stat.ino}` : null, stamp: stat ? stamp(stat) : null };
}

export function cardPaths(roles, { separateAncestors = false } = {}) {
  const paths = Object.fromEntries(Object.entries(roles).map(([role, [file, required]]) => [role, cardPath(file, required)]));
  const values = Object.values(paths);
  const names = values.map((x) => `${x.parentId}/${path.basename(x.file)}`);
  const inodes = values.map((x) => x.inode).filter(Boolean);
  if (new Set(names).size !== names.length || new Set(inodes).size !== inodes.length) throw new Error('Card paths alias each other.');
  if (separateAncestors) {
    // Two not-yet-existing roles must not require the same location to be both
    // a regular artifact and a directory. These are physical-parent-relative names.
    const locations = new Set(names);
    for (const name of names) {
      let parent = path.dirname(name);
      while (parent !== '.') {
        if (locations.has(parent)) throw new Error('Card path also required as a directory.');
        parent = path.dirname(parent);
      }
    }
  }
  return paths;
}

export function sameCardPaths(snapshot) {
  for (const old of Object.values(snapshot)) {
    const current = cardPath(old.requested, old.required);
    if (current.file !== old.file || current.parentId !== old.parentId || current.stamp !== old.stamp) changed(old.requested);
  }
}

// The caller supplies the expected artifacts, never paths from untrusted JSON. Checking two
// copies against each other is insufficient: each must match the digest from the producer.
export function verifyCardWebReceipt({ record, master, webCopies }) {
  const receipt = record?.derivation;
  if (receipt?.kind !== CARD_WEB_RECEIPT ||
      !validHash(receipt.master?.sha256) || !validHash(receipt.web?.sha256) ||
      receipt.master.file !== path.basename(master) || receipt.master.file === receipt.web.file ||
      !Array.isArray(webCopies) || !webCopies.length ||
      webCopies.some((file) => receipt.web.file !== path.basename(file))) {
    throw new Error('Missing or invalid card web derivative receipt.');
  }
  const paths = cardPaths({ master: [master], ...Object.fromEntries(webCopies.map((f, i) => [`web${i}`, [f]])) });
  if (cardMediaSha256(paths.master.file) !== receipt.master.sha256) {
    throw new Error(`Card web receipt master SHA-256 mismatch: ${master}.`);
  }
  for (const [i, file] of webCopies.entries()) {
    if (cardMediaSha256(paths[`web${i}`].file) !== receipt.web.sha256) {
      throw new Error(`Card web receipt derivative SHA-256 mismatch: ${file}.`);
    }
  }
  sameCardPaths(paths);
  return receipt;
}
