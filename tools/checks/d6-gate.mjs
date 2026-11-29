import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { isDeepStrictEqual } from 'node:util';
import { ROOT } from '../lib/paths.mjs';
import { state } from '../lib/hash.mjs';
import { cardPaths, sameCardPaths } from '../lib/card-web-receipt.mjs';
import { report } from './inputs.mjs';

const SCHEMA = 'carcass/picture-freeze/v1';
const MAX_PROOF = 64 * 1024;
const sha256 = /^[a-f0-9]{64}$/;
const gitSha = /^[a-f0-9]{40}$/;
const pictureSha = /^[a-f0-9]{16}$/;
const need = (ok, line) => { if (!ok) throw new Error(line); };
const plain = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const hasKeys = (x, keys) => plain(x) && isDeepStrictEqual(Object.keys(x).sort(), [...keys].sort());
const matches = (pattern, x) => typeof x === 'string' && pattern.test(x);

function assertFreezeCommit(root, oid) {
  const env = { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_OPTIONAL_LOCKS: '0' };
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES']) delete env[key];
  const git = (...args) => execFileSync('git', ['--no-replace-objects', '-C', root, ...args],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 10_000, env }).trim();
  try {
    need(fs.realpathSync(git('rev-parse', '--show-toplevel')) === root, 'wrong repository root');
    need(git('rev-parse', '--verify', `${oid}^{commit}`) === oid, 'not the exact freeze commit');
    git('merge-base', '--is-ancestor', oid, 'HEAD');
  } catch {
    throw new Error('The approved D6 freeze commit is not a known exact commit in the current repository history.');
  }
}

function readProof(snapshot) {
  const fd = fs.openSync(snapshot.proof.file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const stat = fs.fstatSync(fd, { bigint: true });
    const stamp = [stat.dev, stat.ino, stat.mode, stat.size, stat.mtimeNs, stat.ctimeNs].join(':');
    need(stat.isFile() && stat.size > 0n && stat.size <= BigInt(MAX_PROOF), 'The D6 freeze proof is empty, oversized, or not a regular file.');
    need(stamp === snapshot.proof.stamp, 'The D6 freeze proof changed while opening it.');
    const buf = Buffer.alloc(Number(stat.size) + 1);
    let count = 0, n;
    while (count < buf.length && (n = fs.readSync(fd, buf, count, buf.length - count, null)) > 0) count += n;
    need(count === Number(stat.size), 'The D6 freeze proof changed while reading it.');
    sameCardPaths(snapshot);
    return buf.subarray(0, count);
  } finally {
    fs.closeSync(fd);
  }
}

// Plan before any checks and recheck before publishing, even if D6 itself is red.
// The report writer must never follow a proof hardlink or replace a shared pathname.
export function planD6Report(root, file, freezeProof) {
  const output = path.resolve(file);
  const supplied = Array.isArray(freezeProof?.file) ? freezeProof.file : [freezeProof?.file];
  const requested = [...new Set(supplied.filter((p) => typeof p === 'string' && p.length)
    .map((p) => path.resolve(fs.realpathSync(root), p)))];
  const roles = {
    output: [output, false],
    ...Object.fromEntries(requested.map((p, i) => [`proof${i}`, [p, false]])),
  };
  const check = () => cardPaths(roles, { separateAncestors: true });
  const initial = check();
  const existingProofs = Object.entries(initial).filter(([role, value]) => role !== 'output' && value.inode).map(([, value]) => value);
  const target = () => {
    const selected = check().output.file;
    sameCardPaths(existingProofs);
    need(selected === initial.output.file, 'The D6 gate report directory changed.');
    return selected;
  };
  return (data) => {
    const dest = target();
    const parent = path.dirname(dest);
    fs.mkdirSync(parent, { recursive: true });
    target();
    const scratch = fs.mkdtempSync(path.join(parent, '.d6-gate-report-'));
    try {
      const staged = path.join(scratch, 'report.json');
      fs.writeFileSync(staged, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
      fs.renameSync(staged, target());
    } finally {
      // After rename the report is already published; a cleanup error must not
      // incorrectly mark that publication as suppressed.
      try { fs.rmSync(scratch, { recursive: true, force: true }); } catch {}
    }
  };
}

export async function runD6Gate(ctx) {
  try {
    const { file, digest } = ctx.freezeProof ?? {};
    need(typeof file === 'string' && file.trim().length && matches(sha256, digest),
      'D6 requires --freeze-proof PATH and --freeze-proof-sha256 HEX from the approved freeze handoff.');
    const root = fs.realpathSync(ctx.root);
    need(root === fs.realpathSync(ROOT), 'D6 must observe the same repository as its approved freeze.');
    const requested = path.resolve(root, file);
    const configPath = path.join(root, 'config', 'showcase.json');
    let snapshot;
    try { snapshot = cardPaths({ proof: [requested], config: [configPath] }); }
    catch (e) { throw new Error(`Cannot open the D6 freeze proof: ${e.message}`); }
    need(snapshot.proof.file === requested, 'The D6 freeze proof uses a redirected directory.');
    need(snapshot.config.file === configPath, 'The D6 canonical config/showcase.json uses a redirected directory.');
    const unchanged = () => {
      const bytes = readProof(snapshot);
      need(createHash('sha256').update(bytes).digest('hex') === digest,
        'The D6 freeze proof SHA-256 does not match the approved handoff.');
      return bytes;
    };
    const raw = unchanged();
    let frozen;
    try { frozen = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)); }
    catch { throw new Error('The D6 freeze proof is not valid UTF-8 JSON.'); }
    const canonical = JSON.parse(fs.readFileSync(snapshot.config.file, 'utf8'));
    sameCardPaths(snapshot);
    need(isDeepStrictEqual(ctx.config, canonical), 'D6 must use canonical config/showcase.json, not an injected gate config.');
    const units = canonical.units.map(({ id }) => id);
    need(hasKeys(frozen, ['schema', 'commit', 'built']) && frozen.schema === SCHEMA && matches(gitSha, frozen.commit) &&
      hasKeys(frozen.built, ['engine', 'units']) && matches(pictureSha, frozen.built.engine) &&
      hasKeys(frozen.built.units, units) && units.every((id) => matches(pictureSha, frozen.built.units[id])),
      'The D6 freeze proof does not have the exact v1 commit and complete picture fingerprint.');
    assertFreezeCommit(root, frozen.commit);
    const observe = () => {
      unchanged();
      const current = state();
      unchanged();
      need(isDeepStrictEqual(current, frozen.built), 'The current D6 picture fingerprint differs from the approved freeze.');
      return current;
    };
    observe(); // Missing, wrong or stale proof fails before asking the media verifier to read its inputs.
    const { runD6 } = await import('./d6.mjs');
    const result = await runD6({ ...ctx, config: canonical }, { now: observe });
    if (!result.ok) return result;
    assertFreezeCommit(root, frozen.commit);
    unchanged();
    return { ...result, lines: [...result.lines, `Approved D6 freeze: ${frozen.commit}; proof SHA-256 ${digest}.`] };
  } catch (e) {
    return report({ faults: [String(e.message).split('\n')[0]] });
  }
}
