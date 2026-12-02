// Shares the finished review copy 2 as two byte parts in its private release. Not a FINISH runner.
// The 4K review copy is larger than one release file may be, so it is cut by bytes into two parts.
// Nothing is encoded: read back in order, the two parts are the very file on the PC. The 1080p copy
// goes up whole beside them, with a text file that says how to join.
// usage (on the PC only, through carcass_review_parts): node tools/desktop-review-parts.mjs <order sha>
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pipeline } from 'node:stream/promises';
import { ROOT } from './lib/paths.mjs';
import { isMain } from './lib/img.mjs';
import { checkDesktopOrder } from './lib/desktop-order.mjs';
import { assertPlainDirectory, headCommit, isMendHead } from './lib/desktop-mend.mjs';

const REPO = 'BrandonChurch93/The-Carcass-Private';
const REMOTE = `github.com/${REPO}`;
const TAG = 'review-copy-2';
const LIMIT = 2_147_483_648;
const UPLOAD_MS = 10_800_000;
const BLOCK = 4 * 1024 * 1024;
// The PC's own figures for the two finished files (its journal of 1 December, 23:35 -0700).
export const MASTER = { name: 'The-Carcass-Review-Copy-2-3840x2160-60fps.mp4', bytes: 2_250_153_636, sha256Starts: '7b7991b2' };
export const HD = { name: 'The-Carcass-Review-Copy-2-1920x1080-60fps.mp4', bytes: 610_261_515, sha256Starts: '756fad75' };
export const CUT = 1_125_076_818;
export const JOIN_NAME = 'The-Carcass-Review-Copy-2-JOIN.txt';
export const partName = (spec, i) => `${spec.name}.${String(i + 1).padStart(3, '0')}`;
const need = (ok, why) => { if (!ok) throw new Error(why); };
const exec = promisify(execFile);
const noninteractive = {
  ...process.env, GH_HOST: 'github.com', GH_PROMPT_DISABLED: '1', GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never',
  GH_NO_UPDATE_NOTIFIER: '1', GH_NO_EXTENSION_UPDATE_NOTIFIER: '1', GH_TELEMETRY: '0', GH_PAGER: 'cat',
};
for (const key of ['GH_DEBUG', 'DEBUG', 'GH_FORCE_TTY']) delete noninteractive[key];

async function gh(step, args, ms) {
  try {
    const scoped = args[0] === 'release' ? [...args, '--repo', REMOTE] : args;
    const task = exec('gh', scoped, { cwd: ROOT, env: noninteractive, timeout: ms,
      windowsHide: true, maxBuffer: 1024 * 1024, encoding: 'utf8' });
    task.child.stdin.on('error', () => {});
    task.child.stdin.end();
    return (await task).stdout;
  } catch (e) {
    // Only the exit code and whether the time limit ended it. Nothing gh printed is passed on.
    const how = `exit ${Number.isInteger(e?.code) ? e.code : 'unknown'}${e?.killed ? ', ended by its time limit' : ''}`;
    throw new Error(`Private GitHub step did not finish: ${step} (${how}). Keep local files and any existing draft.`);
  }
}

// Reads one plain file from end to end: its size and SHA-256. A link or a folder is refused.
export async function measure(file, also = []) {
  const stat = fs.lstatSync(file);
  need(stat.isFile(), `${path.basename(file)} is not a plain file.`);
  const hash = createHash('sha256');
  let bytes = 0;
  for await (const chunk of fs.createReadStream(file, { highWaterMark: BLOCK })) {
    hash.update(chunk);
    for (const other of also) other.update(chunk);
    bytes += chunk.length;
  }
  need(bytes === stat.size, `${path.basename(file)} changed while it was read.`);
  return { bytes, sha256: hash.digest('hex') };
}

// The whole file must be the one the PC reported: its exact size and the start of its SHA-256.
export async function proveWhole(file, spec) {
  const got = await measure(file);
  need(got.bytes === spec.bytes && got.sha256.startsWith(spec.sha256Starts),
    `${spec.name} is not the finished review copy this order names. Nothing was written.`);
  return got.sha256;
}

// Cuts the proven whole into two parts by bytes, then proves that the parts on disk, read back in
// order, are the whole. A whole part left by an earlier run is kept and proven the same way.
export async function splitWhole(master, spec, cut, dir, wholeSha256, limit = LIMIT) {
  need(Number.isSafeInteger(cut) && cut > 0 && cut < limit && spec.bytes - cut > 0 && spec.bytes - cut < limit,
    'The cut does not give two parts that each fit in a GitHub release.');
  const joined = createHash('sha256');
  const parts = [];
  for (const [i, [start, end]] of [[0, cut - 1], [cut, spec.bytes - 1]].entries()) {
    const name = partName(spec, i);
    const file = path.join(dir, name);
    let there = true;
    try { fs.lstatSync(file); } catch (e) { if (e.code !== 'ENOENT') throw e; there = false; }
    if (!there) {
      const partial = `${file}.partial`;
      await pipeline(fs.createReadStream(master, { start, end, highWaterMark: BLOCK }), fs.createWriteStream(partial, { flags: 'w' }));
      fs.renameSync(partial, file);
    }
    const got = await measure(file, [joined]);
    need(got.bytes === end - start + 1, `${name} does not have its exact size. Keep it and stop.`);
    parts.push({ name, file, ...got });
  }
  need(joined.digest('hex') === wholeSha256, 'The two parts read back in order are not the whole file. Keep them and stop.');
  return parts;
}

export function joinText(parts, whole, hd) {
  const [a, b] = parts;
  return [
    'The Carcass review copy 2: the 4K file in two parts',
    '',
    'The 4K review copy is larger than one release file may be, so it is shared as two parts cut by bytes.',
    'Nothing was encoded again. Joined in this order, the two parts are the very file on the PC.',
    'A part does not play alone. Join the two first.',
    '',
    'Parts, in order:',
    ...parts.map((p, i) => `${i + 1}. ${p.name}  ${p.bytes} bytes  sha256 ${p.sha256}`),
    '',
    'Joined file:',
    `${whole.name}  ${whole.bytes} bytes  sha256 ${whole.sha256}`,
    '',
    'To join on Windows, in Command Prompt, in the folder that holds both parts:',
    `copy /b ${a.name}+${b.name} ${whole.name}`,
    '',
    'To join on macOS or Linux, or in Git Bash on Windows:',
    `cat ${a.name} ${b.name} > ${whole.name}`,
    '',
    'The 1080p copy plays on its own and needs no joining:',
    `${hd.name}  ${hd.bytes} bytes  sha256 ${hd.sha256}`,
    '',
  ].join('\n');
}

export function writeJoin(dir, text) {
  const file = path.join(dir, JOIN_NAME);
  const bytes = Buffer.from(text, 'utf8');
  let old = null;
  try { old = fs.readFileSync(file); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (old) need(fs.lstatSync(file).isFile() && old.equals(bytes), `${JOIN_NAME} from an earlier run differs. Keep it and stop.`);
  else fs.writeFileSync(file, bytes, { flag: 'wx' });
  return { name: JOIN_NAME, file, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
}

export function assertPrivateRepo(info) {
  need(info?.nameWithOwner === REPO && info.visibility === 'PRIVATE' && info.url === `https://${REMOTE}`,
    'The private repository did not prove its exact name and visibility.');
}

export function assertPartsRelease(info, assets, draft) {
  const sizes = new Map(assets.map((a) => [a.name, a.bytes]));
  need(info?.tagName === TAG && info.isDraft === draft && Array.isArray(info.assets) && info.assets.length === sizes.size &&
    info.assets.every((a) => sizes.has(a.name) && sizes.get(a.name) === a.size) &&
    new Set(info.assets.map((a) => a.name)).size === sizes.size, 'The private release does not have every exact asset name and size.');
}

export async function publishParts(assets, { call = gh, fresh }) {
  need(Array.isArray(assets) && assets.length === 4 && new Set(assets.map((a) => a.name)).size === 4 &&
    assets.every((a) => path.basename(a.file) === a.name && Number.isSafeInteger(a.bytes) && a.bytes > 0 && a.bytes < LIMIT),
  'A file does not fit in a GitHub release. Every file stays on the PC; no release was created.');
  await fresh();
  assertPrivateRepo(JSON.parse(await call('confirm private repository', ['repo', 'view', REMOTE, '--json', 'nameWithOwner,visibility,url'], 120000)));
  const existing = JSON.parse(await call('check for a pre-existing private tag',
    ['api', '--hostname', 'github.com', `repos/${REPO}/git/matching-refs/tags/${TAG}`], 120000));
  need(Array.isArray(existing) && existing.every((row) => typeof row?.ref === 'string' && row.ref !== `refs/tags/${TAG}`),
    'The private review-copy-2 tag already exists or cannot be ruled out.');
  const releases = JSON.parse(await call('check for a pre-existing release or draft',
    ['api', '--hostname', 'github.com', `repos/${REPO}/releases?per_page=100`, '--paginate', '--slurp'], 120000));
  need(Array.isArray(releases) && releases.length > 0 && releases.every((page) => Array.isArray(page) &&
    page.every((row) => typeof row?.tag_name === 'string' && row.tag_name !== TAG)),
  'A private review-copy-2 release or draft already exists or cannot be ruled out.');
  await call('create new private draft and upload the four files', ['release', 'create', TAG, '--draft',
    '--title', 'The Carcass review copy 2',
    '--notes', 'Review copy 2 for Brandon: the 4K file in two parts cut by bytes, the 1080p copy whole, and a text file that says how to join the parts. Not the FINISH release.',
    ...assets.map((a) => a.file)], UPLOAD_MS);
  const inspect = () => call('inspect private release', ['release', 'view', TAG, '--json', 'tagName,isDraft,assets'], 120000).then(JSON.parse);
  assertPartsRelease(await inspect(), assets, true);
  await fresh();
  assertPrivateRepo(JSON.parse(await call('reconfirm private repository before publishing',
    ['repo', 'view', REMOTE, '--json', 'nameWithOwner,visibility,url'], 120000)));
  await call('publish verified private draft', ['release', 'edit', TAG, '--draft=false', '--latest=false'], 120000);
  assertPartsRelease(await inspect(), assets, false);
}

async function run(expectedCommit) {
  need(process.platform === 'win32' && /^[a-f0-9]{40}$/.test(expectedCommit ?? ''),
    'Use only the native Windows parts command with its order.');
  const base = assertPlainDirectory(path.dirname(ROOT));
  const out = assertPlainDirectory(path.join(base, TAG));
  const halt = path.join(ROOT, 'out', 'work', 'desktop', 'HALT');
  const checkHalt = () => {
    let exists = true;
    try { fs.lstatSync(halt); } catch (e) { if (e.code !== 'ENOENT') throw e; exists = false; }
    need(!exists, 'HALT is present. No more parts or upload work.');
  };
  const fresh = async () => {
    checkHalt();
    need(headCommit(ROOT) === expectedCommit && isMendHead(ROOT), 'The checked-out MEND order changed.');
    await checkDesktopOrder({ root: ROOT, say: console.log });
    checkHalt();
  };
  await fresh();
  const master = path.join(out, MASTER.name);
  const hd = path.join(out, HD.name);
  const whole = { ...MASTER, sha256: await proveWhole(master, MASTER) };
  console.log(`WHOLE: ${whole.name} ${whole.bytes} bytes sha256 ${whole.sha256}`);
  const small = { name: HD.name, file: hd, bytes: HD.bytes, sha256: await proveWhole(hd, HD) };
  checkHalt();
  const dir = path.join(out, 'parts');
  let made = true;
  try { fs.mkdirSync(dir); } catch (e) { if (e.code !== 'EEXIST') throw e; made = false; }
  assertPlainDirectory(dir);
  if (made || [0, 1].some((i) => !fs.existsSync(path.join(dir, partName(MASTER, i))))) {
    const stat = fs.statfsSync(base);
    need(Number(stat.bavail) * Number(stat.bsize) >= 3e9, 'The two parts need at least 3 GB free.');
  }
  const parts = await splitWhole(master, MASTER, CUT, dir, whole.sha256);
  console.log('PARTS: PROVED, read back in order they are the whole file');
  checkHalt();
  const assets = [...parts, small, writeJoin(dir, joinText(parts, whole, small))];
  for (const a of assets) console.log(`ASSET: ${a.name} ${a.bytes} bytes sha256 ${a.sha256}`);
  await publishParts(assets, { fresh });
  console.log(`MEND: REVIEW COPY 2 PARTS UPLOADED ${TAG}`);
}

if (isMain(import.meta)) {
  run(...process.argv.slice(2)).catch((e) => {
    console.log(`STOP: ${String(e?.message ?? e).replace(/[^\x20-\x7e]+/g, ' ').slice(0, 300)}`);
    console.log('MEND: REVIEW COPY 2 PARTS STOP');
    process.exitCode = 1;
  });
}
