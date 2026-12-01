// The only review-copy upload authorized by MEND. Not a FINISH runner.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { main as review, stopReview } from '../handoff/review-copy/review-copy.mjs';
import { mixedPieces } from '../handoff/review-copy/mixed-pieces.mjs';
import { ROOT } from './lib/paths.mjs';
import { isMain } from './lib/img.mjs';
import { checkDesktopOrder } from './lib/desktop-order.mjs';
import { assertMendGate, assertPlainDirectory, BASE_PIECES, headCommit, isMendHead, MEND_DIR, MEND_LIST,
  parseMendList, readMendReferences, readPlain, selectMendPieces, validateBasePieces } from './lib/desktop-mend.mjs';

const REPO = 'BrandonChurch93/The-Carcass-Private';
const REMOTE = `github.com/${REPO}`;
const TAG = 'review-copy-2';
const NAMES = { master: 'The-Carcass-Review-Copy-2-3840x2160-60fps.mp4', hd: 'The-Carcass-Review-Copy-2-1920x1080-60fps.mp4' };
const INPUTS = ['Carcass-Final-Caption-Strip-Colour.mp4', 'Carcass-Final-Caption-Strip-Alpha.mp4', 'Carcass-Final-R2-AAC-320.m4a'];
const LIMIT = 2_147_483_648;
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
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
  } catch { throw new Error(`Private GitHub step did not finish: ${step}. Keep local files and any existing draft.`); }
}

export function assertPrivateRepo(info) {
  need(info?.nameWithOwner === REPO && info.visibility === 'PRIVATE' && info.url === `https://${REMOTE}`,
    'The private repository did not prove its exact name and visibility.');
}

export function assertRelease(info, deliver, draft) {
  const sizes = new Map([[NAMES.master, deliver.masterBytes], [NAMES.hd, deliver.hdBytes]]);
  need(info?.tagName === TAG && info.isDraft === draft && Array.isArray(info.assets) && info.assets.length === sizes.size &&
    info.assets.every((a) => sizes.has(a.name) && sizes.get(a.name) === a.size) &&
    new Set(info.assets.map((a) => a.name)).size === sizes.size, 'The private release does not have both exact asset names and sizes.');
}

export async function publishReview(deliver, { call = gh, fresh }) {
  need(path.basename(deliver.master) === NAMES.master && path.basename(deliver.hd) === NAMES.hd &&
    [deliver.masterBytes, deliver.hdBytes].every((n) => Number.isSafeInteger(n) && n > 0 && n < LIMIT),
    'One or both review copies do not fit in a GitHub release. Both files stay on the PC; no release was created.');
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
  await call('create new private draft and upload both files', ['release', 'create', TAG, '--draft',
    '--title', 'The Carcass review copy 2', '--notes', 'Two review copies for Brandon. Not the FINISH release.',
    deliver.master, deliver.hd], 2700000);
  const inspect = () => call('inspect private release', ['release', 'view', TAG, '--json', 'tagName,isDraft,assets'], 120000).then(JSON.parse);
  assertRelease(await inspect(), deliver, true);
  await fresh();
  assertPrivateRepo(JSON.parse(await call('reconfirm private repository before publishing',
    ['repo', 'view', REMOTE, '--json', 'nameWithOwner,visibility,url'], 120000)));
  await call('publish verified private draft', ['release', 'edit', TAG, '--draft=false', '--latest=false'], 120000);
  assertRelease(await inspect(), deliver, false);
}

async function run(gateNumber, expectedCommit) {
  need(process.platform === 'win32' && /^[1-9][0-9]*$/.test(gateNumber) && /^[a-f0-9]{40}$/.test(expectedCommit),
    'Use only the native Windows MEND review command with its gate number and order.');
  const base = assertPlainDirectory(path.dirname(ROOT));
  const work = assertPlainDirectory(path.join(base, 'work'));
  const out = path.join(base, TAG);
  const halt = path.join(ROOT, 'out', 'work', 'desktop', 'HALT');
  const checkHalt = () => {
    let exists = true;
    try { fs.lstatSync(halt); } catch (e) { if (e.code !== 'ENOENT') throw e; exists = false; }
    need(!exists, 'HALT is present. No more review or upload work.');
  };
  const fresh = async () => {
    checkHalt();
    need(headCommit(ROOT) === expectedCommit && isMendHead(ROOT), 'The checked-out MEND order changed.');
    await checkDesktopOrder({ root: ROOT, say: console.log });
    checkHalt();
  };
  await fresh();
  const piecesFile = path.join(ROOT, BASE_PIECES);
  const original = JSON.parse(readPlain(piecesFile));
  const list = parseMendList(readPlain(path.join(ROOT, MEND_LIST)), validateBasePieces(original).length);
  const manifestBytes = readPlain(path.join(ROOT, 'handoff', 'desktop', 'manifest.json'));
  const manifest = JSON.parse(manifestBytes);
  const gateBytes = readPlain(path.join(work, `gate-vulkan-${gateNumber}`, 'report.json'));
  const gate = JSON.parse(gateBytes);
  const manifestSha256 = sha(manifestBytes);
  need(gate.manifestSha256 === manifestSha256 && ['PASS', 'LOOK'].includes(gate.verdict) &&
    (gate.verdict !== 'LOOK' || gate.captureAllowed === true), 'Review does not have its authorizing MEND gate.');
  assertMendGate(gate, list, readMendReferences(manifest, selectMendPieces(list, original.chunks), ROOT), expectedCommit);
  const oldDir = path.join(work, 'capture-vulkan-2');
  const mixed = mixedPieces({ base: original, list, oldDir, newDir: path.join(work, MEND_DIR),
    commit: expectedCommit, manifestSha256, gateReportSha256: sha(gateBytes) });
  const stat = fs.statfsSync(base);
  need(Number(stat.bavail) * Number(stat.bsize) >= 8e9, 'The review copy needs at least 8 GB free.');
  assertPrivateRepo(JSON.parse(await gh('confirm private repository', ['repo', 'view', REMOTE, '--json', 'nameWithOwner,visibility,url'], 120000)));
  checkHalt();
  fs.mkdirSync(out); // Exclusive and non-recursive. No reuse or overwrite after an interrupted run.
  const inputs = path.join(out, 'inputs');
  fs.mkdirSync(inputs);
  await gh('read the three prepared inputs', ['release', 'download', 'finish-inputs-1', '--dir', inputs,
    ...INPUTS.flatMap((name) => ['--pattern', name])], 1200000);
  checkHalt();
  need(fs.readdirSync(inputs).sort().join('\n') === [...INPUTS].sort().join('\n'), 'The private download did not contain the three exact inputs.');
  const deliver = await review(['--manifest', piecesFile, '--pieces-dir', oldDir, '--inputs-dir', inputs, '--out-dir', out],
    { ...mixed, names: NAMES, checkHalt });
  await publishReview(deliver, { fresh });
  console.log(`MEND: REVIEW COPY 2 UPLOADED ${TAG}`);
}

if (isMain(import.meta)) {
  run(...process.argv.slice(2)).catch(async (e) => {
    await stopReview(e);
    console.log('MEND: REVIEW COPY 2 STOP');
    process.exitCode = 1;
  });
}
