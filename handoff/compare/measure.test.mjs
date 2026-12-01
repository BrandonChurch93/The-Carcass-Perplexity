// Linux synthetic fixtures only. Never run this file on the capture PC.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import net from 'node:net';
import test, { after, before } from 'node:test';
import { inflateSync } from 'node:zlib';
import { HEIGHT, WIDTH, checkReport, claimAttempt, compareFrame, measure, probe, publishReport, reserveLocal, snapshot,
  verifyLocalTopology, verifyTiming } from './measure.mjs';

const order = JSON.parse(fs.readFileSync(new URL('./order-data.json', import.meta.url)));
const hash = b => createHash('sha256').update(b).digest('hex');
const base = 'handoff/reports/windows-rtx5080';
const scratch = 'compare-captures-1-scratch';
const reportOrder = 'a'.repeat(40);
let temp, media;

function cmd(bin, args, cwd) {
  const r = spawnSync(bin, args, { cwd, encoding: 'utf8', timeout: 120000 });
  assert.equal(r.status, 0, r.error ?? r.stderr);
  return r.stdout.trimEnd();
}
function fixtureMovie(name, pix, changed, reordered) {
  const dest = path.join(temp, name + '.mp4');
  const src = 'color=c=black:s=3840x2160:r=60,format=' + pix;
  cmd('ffmpeg', ['-y', '-nostdin', '-v', 'error', '-f', 'lavfi', '-i', src, '-frames:v', pix === 'yuv420p' ? '120' : '12',
    ...(changed ? ['-vf', "drawbox=x=640:y=448:w=64:h=64:color=white:t=fill:enable='between(n,5,7)'"] : []),
    '-c:v', 'libx264', '-threads', '3', '-preset', reordered ? 'veryfast' : 'ultrafast',
    ...(reordered ? ['-bf', '3', '-crf', '14'] : ['-qp', '0']),
    '-pix_fmt', pix, '-color_range', 'tv', '-colorspace', 'bt709',
    '-color_primaries', 'bt709', '-color_trc', 'bt709', dest]);
  const b = fs.readFileSync(dest);
  return { dest, expected: [b.length, hash(b)] };
}
before(() => {
  temp = fs.mkdtempSync(path.join(os.tmpdir(), 'compare-measure-test-'));
  media = {
    black: fixtureMovie('black', 'yuv420p', false, false),
    three: fixtureMovie('three', 'yuv420p', true, false),
    reorder: fixtureMovie('reorder', 'yuv420p', false, true),
    bad: fixtureMovie('bad', 'yuv422p', false, false),
  };
  const frames = cmd('ffprobe', ['-v', 'error', '-show_entries', 'frame=pict_type', '-of', 'csv=p=0', media.reorder.dest]);
  assert.match(frames, /^B$/m, 'fixture must actually contain B-frames');
});
after(() => { if (temp) fs.rmSync(temp, { recursive: true, force: true }); });

function setup(tag, { non420 = false } = {}) {
  const home = path.join(temp, tag);
  const w = path.join(home, 'work');
  const dirs = ['capture-vulkan', 'capture-vulkan-2'].map(n => path.join(w, n, 'chunks'));
  for (const d of dirs) fs.mkdirSync(d, { recursive: true });
  const data = structuredClone(order);
  for (const p of data.pieces) {
    const pair = p.place === 'heart' ? [media.black, media.three] : [media.reorder, media.reorder];
    if (p.place === 'ribs' && non420) pair[1] = media.bad;
    p.expected = pair.map((m, i) => {
      fs.copyFileSync(m.dest, path.join(dirs[i], p.file));
      return m.expected;
    });
  }
  return { w, data, dirs, home, pack: path.join(w, scratch, 'report') };
}
const read = (f, n) => JSON.parse(fs.readFileSync(path.join(f, n), 'utf8'));
const enough = () => 700_000_000n;

function setupReport(home) {
  const remote = path.join(home, 'public.git');
  const r = path.join(home, 'The-Carcass-Report');
  cmd('git', ['init', '--bare', remote]);
  cmd('git', ['init', '-b', 'local-render-report', r]);
  const g = (...args) => cmd('git', args, r);
  g('config', 'user.name', 'Synthetic Test');
  g('config', 'user.email', 'nobody@example.invalid');
  fs.mkdirSync(path.join(r, base, 'capture-vulkan-report-2'), { recursive: true });
  fs.writeFileSync(path.join(r, base, 'capture-vulkan-report-2', 'note.txt'), 'kept\n');
  g('add', '.'); g('commit', '-m', 'Synthetic report base');
  g('remote', 'add', 'origin', remote);
  g('push', 'origin', 'local-render-report');
  return { r, remote, g };
}

test('native UHD pair, three changed presentation frames, B-frame controls, 60 rows and 30 PNGs', async () => {
  const { w, data, home, pack } = setup('full');
  claimAttempt(w);
  assert.equal(await measure(w, { data, free: enough }), 'COMPARED');
  const result = read(pack, 'comparison.json');
  assert.equal(result.rows.length, 60);
  assert.equal(result.crops.length, 30);
  const changed = result.rows.filter(r => r.planes.Y.changedSamples);
  assert.deepEqual(changed.map(r => r.frame), [2512, 2513, 2514]);
  assert.deepEqual(changed[0].planes.Y.bounds, { xMin: 640, yMin: 448, xMax: 703, yMax: 511 });
  assert.equal(changed[0].planes.Y.changedSamples, 4096);
  assert.equal(changed[0].planes.Y.maxAbsoluteDifference, 219);
  assert.deepEqual(changed[0].planes.Y.fixedGrid64, {
    count: 2040, over2: 1, over4: 1, over8: 1, worstGridCell: { x: 640, y: 448, meanAbsoluteDifference: 219 },
  });
  assert.equal(changed[0].planes.U.psnrDb, 'Infinity');
  // FFmpeg drawbox's white conversion has one code of V bias in this fixture.
  assert.equal(changed[0].planes.V.changedSamples, 1024);
  assert.equal(changed[0].planes.V.maxAbsoluteDifference, 1);
  assert.equal(changed[0].planes.V.psnrDb, 10 * Math.log10(255 * 255 * (1920 * 1080) / 1024));
  assert.equal(result.rows.find(r => r.frame === 2511).planes.Y.psnrDb, 'Infinity');
  const tsv = fs.readFileSync(path.join(pack, 'comparison.txt'), 'utf8').trimEnd().split('\n');
  assert.equal(tsv.length, 181);
  assert.match(tsv[0], /fixed_grid64_worst_cell_x\tfixed_grid64_worst_cell_y\tfixed_grid64_worst_cell_MAE/);
  assert.match(result.method.fixedGrid64, /not a sliding-window search/);
  assert.match(fs.readFileSync(path.join(pack, 'index.txt'), 'utf8'), /Worst sliding windows are exhaustive/);
  assert.equal(read(pack, 'custody-after.json').matchedM2, true);
  assert.equal(fs.readdirSync(path.join(w, scratch)).filter(f => f.endsWith('.yuv')).length, 0);
  const stream = read(pack, 'stream-facts.json').pieces[0].streams[0];
  assert.deepEqual(stream.presentation.map(r => r.n), [...Array(12).keys()]);
  assert.equal(stream.timing.frameCount, 120);
  assert.equal(stream.timing.normalStartPts, 0);
  assert.equal(stream.timing.orderedPresentationPts.at(-1), 119 * stream.timing.tickStep);
  for (const crop of result.crops) {
    const bytes = fs.readFileSync(path.join(pack, crop.file));
    assert.equal(bytes.readUInt32BE(16), 640);
    assert.equal(bytes.readUInt32BE(20), 360);
    assert.equal(bytes.subarray(-12).toString('hex'), '0000000049454e44ae426082');
  }
  const file = result.crops.find(r => r.filmFrame === 2512 && r.capture === 2);
  const control = result.crops.find(r => r.place === 'heart' && r.filmFrame === 2511 && r.capture === 2);
  assert.deepEqual([file.x, file.y], [control.x, control.y]);
  const bytes = fs.readFileSync(path.join(pack, file.file));
  const raw = inflateSync(bytes.subarray(41, 41 + bytes.readUInt32BE(33)));
  const i = (448 - file.y) * 1921 + (640 - file.x) * 3 + 1;
  assert.deepEqual([...raw.subarray(i, i + 3)], [253, 255, 255]);
  const { r, remote, g } = setupReport(home);
  const parent = g('rev-parse', 'HEAD');
  const index = fs.readFileSync(path.join(r, '.git', 'index'));
  fs.writeFileSync(path.join(w, 'JOURNAL.md'), '2026-12-01T00:00:00Z local-only line\n');
  assert.equal(await checkReport(w, r, 'publish', remote), 'COMPARE REPORT: CLEAN AT REMOTE TIP; NOTHING STAGED OR COPIED');
  const pushed = await publishReport(w, r, 'publish', reportOrder, remote);
  const delta = g('show', '--format=', '--name-only', pushed).split('\n').filter(Boolean);
  assert.equal(g('rev-parse', 'HEAD'), parent);
  assert.equal(g('rev-parse', pushed + '^'), parent);
  assert.equal(g('status', '--porcelain'), '');
  assert.deepEqual(fs.readFileSync(path.join(r, '.git', 'index')), index);
  assert.equal(fs.existsSync(path.join(r, base, 'compare-captures-1')), false);
  assert.equal(delta.length, 36);
  assert.deepEqual(delta, fs.readdirSync(pack).sort().map(n => base + '/compare-captures-1/' + n));
  for (const p of delta) {
    const blob = g('rev-parse', pushed + ':' + p);
    assert.equal(blob, g('hash-object', '--no-filters', path.join(pack, path.basename(p))));
  }
  assert.equal(g('ls-remote', '--refs', 'origin', 'refs/heads/local-render-report').split('\t')[0], pushed);
  assert.equal(g('show', '-s', '--format=%B', pushed).split('\n').at(-1), 'Co-authored-by: Perplexity <noreply@perplexity.ai>');
  await assert.rejects(publishReport(w, r, 'note', reportOrder, remote), /EEXIST/);
});

test('non-yuv420p piece holds with original probe facts and no raw output', async () => {
  const { w, data, pack } = setup('pixel', { non420: true });
  const stray = path.join(w, 'should-not-exist.log');
  const ffReport = process.env.FFREPORT;
  process.env.FFREPORT = 'file=' + stray + ':level=32';
  try { await assert.rejects(measure(w, { data, free: enough }), /no conversion: pix_fmt=yuv422p size=3840x2160/); }
  finally {
    if (ffReport === undefined) delete process.env.FFREPORT; else process.env.FFREPORT = ffReport;
  }
  assert.equal(fs.existsSync(stray), false);
  const s = read(pack, 'stream-facts.json').pieces[0].streams[1];
  assert.equal(s.pix_fmt, 'yuv422p');
  assert.equal(s.width, WIDTH);
  assert.equal(s.height, HEIGHT);
  assert.equal(read(pack, 'custody-after.json').matchedM2, true);
  assert.match(fs.readFileSync(path.join(w, scratch, 'PARTIAL.txt'), 'utf8'), /^PARTIAL ONLY: M4:/);
  assert.equal(fs.existsSync(path.join(pack, 'index.txt')), false);
  assert.equal(fs.readdirSync(path.join(w, scratch)).filter(f => f.endsWith('.yuv')).length, 0);
});

test('M7 change holds with both records; only the three HOLD evidence files are eligible', async () => {
  const { w, data, dirs, home, pack } = setup('m7');
  claimAttempt(w);
  const p = path.join(dirs[1], data.pieces[0].file);
  const at = (await snapshot(w, data)).captures[1].pieces[0];
  assert.equal(await measure(w, { data, free: enough, beforeRepeat: () => fs.appendFileSync(p, Buffer.from([7])) }),
    'HOLD_M7_INPUT_CHANGED');
  const first = read(pack, 'custody-before.json'), last = read(pack, 'custody-after.json');
  assert.equal(first.captures[1].pieces[0].sha256, at.sha256);
  assert.equal(last.captures[1].pieces[0].bytes, at.bytes + 1);
  assert.notEqual(last.captures[1].pieces[0].sha256, at.sha256);
  assert.equal(last.matchedM2, false);
  assert.equal(fs.existsSync(path.join(pack, 'comparison.json')), false);
  const { r, remote, g } = setupReport(home);
  const published = await publishReport(w, r, 'publish', reportOrder, remote);
  assert.deepEqual(g('show', '--format=', '--name-only', published).split('\n'),
    ['custody-after.json', 'custody-before.json', 'index.txt'].map(n => base + '/compare-captures-1/' + n));
});

test('dirty report clone, including staged unrelated path, cannot send a pack or R1', async () => {
  const { w, home } = setup('dirty');
  const { r, remote, g } = setupReport(home);
  const fake = path.join(w, scratch, 'report');
  fs.mkdirSync(fake, { recursive: true });
  fs.writeFileSync(path.join(fake, 'index.txt'), 'MEASUREMENT STATUS: HOLD_M7_INPUT_CHANGED\n');
  for (const f of ['custody-before.json', 'custody-after.json']) fs.writeFileSync(path.join(fake, f), '{}\n');
  fs.writeFileSync(path.join(r, base, 'unrelated.txt'), 'dirty\n');
  g('add', base + '/unrelated.txt');
  await assert.rejects(checkReport(w, r, 'publish', remote), /report clone is not clean/);
  await assert.rejects(checkReport(w, r, 'note', remote), /report clone is not clean/);
  assert.equal(fs.existsSync(path.join(r, base, 'compare-captures-1')), false);
  assert.equal(g('diff', '--cached', '--name-only'), base + '/unrelated.txt');
});

test('a locally queued commit is refused even with a clean report worktree', async () => {
  const { w, home } = setup('queued');
  const { r, remote, g } = setupReport(home);
  g('commit', '--allow-empty', '-m', 'Synthetic queued commit');
  assert.equal(g('status', '--porcelain'), '');
  await assert.rejects(checkReport(w, r, 'note', remote), /not at the freshly observed remote tip/);
});

test('an ordinary publisher rejection never retries, fetches, pulls, rebases, repairs or queues', async () => {
  const { w, home } = setup('reject');
  claimAttempt(w);
  const { r, remote, g } = setupReport(home);
  const attemptLog = path.join(home, 'attempts');
  const trace = path.join(home, 'trace.json');
  const parent = g('rev-parse', 'HEAD');
  fs.writeFileSync(path.join(remote, 'hooks', 'pre-receive'),
    '#!/bin/sh\nprintf "attempt\\n" >> "' + attemptLog + '"\nexit 1\n', { mode: 0o755 });
  const prev = process.env.GIT_TRACE2_EVENT;
  process.env.GIT_TRACE2_EVENT = trace;
  try { await assert.rejects(publishReport(w, r, 'note', reportOrder, remote), /git failed/); }
  finally {
    if (prev === undefined) delete process.env.GIT_TRACE2_EVENT; else process.env.GIT_TRACE2_EVENT = prev;
  }
  assert.equal(fs.readFileSync(attemptLog, 'utf8'), 'attempt\n');
  const cmds = fs.readFileSync(trace, 'utf8').trim().split('\n').map(line => JSON.parse(line))
    .filter(e => e.event === 'cmd_name').map(e => e.name);
  assert.equal(cmds.filter(c => c === 'push').length, 1);
  for (const forbidden of ['fetch', 'pull', 'rebase', 'reset', 'checkout', 'restore']) assert.ok(!cmds.includes(forbidden), forbidden);
  assert.equal(g('status', '--porcelain'), '');
  assert.equal(g('rev-parse', 'HEAD'), parent);
  assert.equal(g('ls-remote', '--refs', 'origin', 'refs/heads/local-render-report').split('\t')[0], parent);
  await assert.rejects(publishReport(w, r, 'note', reportOrder, remote), /EEXIST/);
  assert.equal(fs.readFileSync(attemptLog, 'utf8'), 'attempt\n');
});

test('a silent connected Git push hits a hard wall deadline and its Linux socket closes without retry', async () => {
  const { w, home } = setup('silent-git');
  claimAttempt(w);
  const { r, remote, g } = setupReport(home);
  const sockets = new Set();
  let connections = 0;
  const server = net.createServer(s => {
    connections++;
    sockets.add(s);
    s.on('close', () => sockets.delete(s));
    s.resume();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const adapter = path.join(home, 'bin');
  const log = path.join(home, 'attempts');
  fs.mkdirSync(adapter);
  fs.writeFileSync(path.join(adapter, 'git'), [
    '#!/bin/bash',
    'args=("$@")',
    'for ((i = 0; i < $#; i++)); do',
    '  if [ "${args[i]}" = push ]; then',
    '    printf "push\\n" >> "' + log + '"',
    '    args[i+2]="http://127.0.0.1:' + server.address().port + '/silent.git"',
    '  fi',
    'done',
    'exec /usr/lib/git-core/git "${args[@]}"',
    '',
  ].join('\n'), { mode: 0o755 });
  const prev = process.env.PATH;
  process.env.PATH = adapter + ':' + prev;
  try {
    await assert.rejects(publishReport(w, r, 'note', reportOrder, remote, null, 'M2', null,
      { look: 5000, push: 1200 }), /transport wall deadline/);
    const until = Date.now() + 2000;
    while (sockets.size && Date.now() < until) await new Promise(resolve => setTimeout(resolve, 15));
    assert.equal(sockets.size, 0);
    assert.equal(connections, 1);
    assert.equal(fs.readFileSync(log, 'utf8'), 'push\n');
    assert.equal(g('ls-remote', '--refs', 'origin', 'refs/heads/local-render-report').split('\t')[0], g('rev-parse', 'HEAD'));
  } finally {
    process.env.PATH = prev;
    for (const s of sockets) s.destroy();
    await new Promise(resolve => server.close(resolve));
  }
});

test('the publisher refuses changed bytes even if a measurement path remains valid and no other work is dirty', async () => {
  const { w, home, pack } = setup('approved-byte');
  claimAttempt(w);
  const { r, remote, g } = setupReport(home);
  fs.mkdirSync(pack, { recursive: true });
  const blobs = new Map([
    ['index.txt', 'MEASUREMENT STATUS: HOLD_M7_INPUT_CHANGED\n'],
    ['custody-before.json', '{}\n'], ['custody-after.json', '{}\n'],
  ]);
  for (const [name, body] of blobs) fs.writeFileSync(path.join(pack, name), body);
  const approval = new Map([...blobs].map(([name, body]) => [name, hash(body)]));
  fs.writeFileSync(path.join(pack, 'custody-after.json'), '{"contaminated":true}\n');
  await assert.rejects(publishReport(w, r, 'publish', reportOrder, remote, null, 'M2', approval),
    /report bytes differ from the approved measurement output/);
  assert.equal(g('ls-remote', '--refs', 'origin', 'refs/heads/local-render-report').split('\t')[0], g('rev-parse', 'HEAD'));
});

test('a fixed R1 can send only a standalone ASCII note, not work journal or caller-controlled text', async () => {
  const { w, home } = setup('note');
  claimAttempt(w);
  const { r, remote, g } = setupReport(home);
  fs.writeFileSync(path.join(w, 'JOURNAL.md'), 'never send this\n');
  const pushed = await publishReport(w, r, 'note', reportOrder, remote);
  const note = base + '/compare-captures-1/hold.txt';
  assert.equal(g('show', '--format=', '--name-only', pushed), note);
  assert.match(g('show', pushed + ':' + note), new RegExp('^[-0-9:.TZ]+ Measurement HOLD ' + reportOrder +
    ': M2 stopped before a qualified result\\. No metrics or images were sent\\.$'));
  g('fetch', 'origin', 'local-render-report');
  g('merge', '--ff-only', 'FETCH_HEAD');
  fs.renameSync(path.join(w, 'compare-captures-1-attempt-' + reportOrder), path.join(home, 'retained-attempt'));
  claimAttempt(w); // Model lost local reservation and a report clone already synchronized to the successful note.
  await assert.rejects(publishReport(w, r, 'note', reportOrder, remote), /report destination already exists/);
  assert.equal(g('ls-remote', '--refs', 'origin', 'refs/heads/local-render-report').split('\t')[0], pushed);
});

test('F W R reservations reject pre-existing owners and never unlink a replacement', () => {
  const { w, home } = setup('lease');
  const { r } = setupReport(home);
  const f = path.join(home, 'The-Carcass-Perplexity');
  fs.mkdirSync(path.join(f, '.git'), { recursive: true });
  const rLock = path.join(r, '.git', 'index.lock');
  fs.writeFileSync(rLock, 'existing owner\n');
  assert.throws(() => reserveLocal(f, w, r, reportOrder), /EEXIST/);
  assert.equal(fs.readFileSync(rLock, 'utf8'), 'existing owner\n');
  assert.equal(fs.existsSync(path.join(w, 'start.lock')), false);
  assert.equal(fs.existsSync(path.join(f, '.git', 'index.lock')), false);
  fs.unlinkSync(rLock);
  const lease = reserveLocal(f, w, r, reportOrder);
  assert.doesNotThrow(lease.verify);
  assert.throws(() => reserveLocal(f, w, r, reportOrder), /EEXIST/);
  fs.renameSync(rLock, rLock + '.original');
  fs.writeFileSync(rLock, 'replacement\n');
  assert.throws(lease.verify, /no longer intact/);
  assert.equal(lease.release(), false);
  assert.equal(fs.readFileSync(rLock, 'utf8'), 'replacement\n');
  assert.equal(fs.existsSync(path.join(w, 'start.lock')), false);
});

test('post-checkout path guard refuses relative, nested, redirected and hardlinked journal roots before writes', () => {
  const { w, home } = setup('topology');
  const { r } = setupReport(home);
  const f = path.join(home, 'The-Carcass-Perplexity');
  const j = path.join(w, 'JOURNAL.md');
  fs.mkdirSync(path.join(f, '.git'), { recursive: true });
  fs.mkdirSync(path.join(w, 'logs'));
  fs.writeFileSync(path.join(w, 'powershell-way.txt'), 'plain\n');
  fs.writeFileSync(j, 'synthetic original journal\n');
  assert.doesNotThrow(() => verifyLocalTopology(f, w, r));
  assert.throws(() => verifyLocalTopology(f, w, 'The-Carcass-Report'), /absolute/);
  const nested = path.join(home, 'different-parent', 'work');
  fs.mkdirSync(nested, { recursive: true });
  assert.throws(() => verifyLocalTopology(f, nested, r), /not siblings/);
  const alias = path.join(home, 'redirect');
  fs.mkdirSync(alias);
  fs.symlinkSync(w, path.join(alias, 'work'));
  assert.throws(() => verifyLocalTopology(f, path.join(alias, 'work'), r), /not a plain directory/);
  fs.linkSync(j, path.join(home, 'original-alternate'));
  assert.throws(() => verifyLocalTopology(f, w, r), /alternate link/);
  assert.equal(fs.readFileSync(j, 'utf8'), 'synthetic original journal\n');
  assert.equal(fs.existsSync(path.join(w, 'start.lock')), false);
});

test('a deleted report ref between the last preflight and the push is not recreated', async () => {
  const { w, home } = setup('race');
  claimAttempt(w);
  const { r, remote, g } = setupReport(home);
  const adapter = path.join(home, 'bin');
  fs.mkdirSync(adapter);
  const parent = g('rev-parse', 'HEAD');
  const attempts = path.join(home, 'attempts');
  const ref = 'refs/heads/local-render-report';
  fs.writeFileSync(path.join(adapter, 'git'), [
    '#!/bin/bash',
    'for arg in "$@"; do',
    '  if [ "$arg" = push ]; then',
    '    printf "push\\n" >> "' + attempts + '"',
    '    /usr/bin/git --git-dir="' + remote + '" update-ref -d ' + ref + ' || exit 97',
    '  fi',
    'done',
    'exec /usr/bin/git "$@"',
    '',
  ].join('\n'), { mode: 0o755 });
  const prev = process.env.PATH;
  process.env.PATH = adapter + ':' + prev;
  try { await assert.rejects(publishReport(w, r, 'note', reportOrder, remote), /git failed/); }
  finally { process.env.PATH = prev; }
  assert.equal(fs.readFileSync(attempts, 'utf8'), 'push\n');
  assert.equal(g('ls-remote', '--refs', 'origin', ref), '');
  assert.equal(g('rev-parse', 'HEAD'), parent);
  assert.equal(g('status', '--porcelain'), '');
});

test('a late unrelated report edit is never added to the isolated commit', async () => {
  const { w, home } = setup('raced-edit');
  claimAttempt(w);
  const { r, remote, g } = setupReport(home);
  const adapter = path.join(home, 'bin');
  fs.mkdirSync(adapter);
  const previous = base + '/capture-vulkan-report-2/note.txt';
  const note = base + '/compare-captures-1/hold.txt';
  fs.writeFileSync(path.join(adapter, 'git'), [
    '#!/bin/bash',
    'for arg in "$@"; do',
    '  if [ "$arg" = push ]; then',
    '    printf "late other task\\n" >> "' + path.join(r, previous) + '"',
    '    env -u GIT_INDEX_FILE /usr/bin/git -C "' + r + '" add -- "' + previous + '" || exit 97',
    '  fi',
    'done',
    'exec /usr/bin/git "$@"',
    '',
  ].join('\n'), { mode: 0o755 });
  const prev = process.env.PATH;
  process.env.PATH = adapter + ':' + prev;
  let published;
  try { published = await publishReport(w, r, 'note', reportOrder, remote); }
  finally { process.env.PATH = prev; }
  assert.equal(g('diff', '--cached', '--name-only'), previous);
  assert.equal(g('show', '--format=', '--name-only', published), note);
  assert.equal(g('show', published + ':' + previous), 'kept');
  assert.equal(g('ls-remote', '--refs', 'origin', 'refs/heads/local-render-report').split('\t')[0], published);
});

test('too little free space holds before scratch creation', async () => {
  const { w, data } = setup('space');
  await assert.rejects(measure(w, { data, free: () => 536_870_911n }), /less than 512 MiB/);
  assert.equal(fs.existsSync(path.join(w, scratch)), false);
});

test('M2 wrong piece hash holds before a decoder or scratch creation', async () => {
  const { w, data } = setup('bad-hash');
  data.pieces[0].expected[0][1] = '0'.repeat(64);
  await assert.rejects(measure(w, { data, free: enough }), /M2: capture 1 ribs differs from the public ledger/);
  assert.equal(fs.existsSync(path.join(w, scratch)), false);
});

test('luma bottom and chroma coordinates are counted in native planes', () => {
  const frames = WIDTH * HEIGHT * 3 / 2, a = Buffer.alloc(frames), b = Buffer.alloc(frames);
  for (let y = HEIGHT - 64; y < HEIGHT; y++) b.fill(9, y * WIDTH, y * WIDTH + 64);
  b[WIDTH * HEIGHT + 1920 + 3] = 100;
  b[WIDTH * HEIGHT * 5 / 4 + 1920] = 11;
  const row = compareFrame(a, b, 0);
  assert.deepEqual(row.Y.fixedGrid64.worstGridCell, { x: 0, y: 2096, meanAbsoluteDifference: 9 });
  assert.equal(row.Y.fixedGrid64.over2, 2);
  assert.equal(row.Y.fixedGrid64.over4, 1);
  assert.equal(row.Y.fixedGrid64.over8, 1);
  assert.deepEqual(row.U.bounds, { xMin: 3, yMin: 1, xMax: 3, yMax: 1 });
  assert.deepEqual(row.V.bounds, { xMin: 0, yMin: 1, xMax: 0, yMax: 1 });
});

test('a fixed-grid worst cell is not a worst sliding window', () => {
  const a = Buffer.alloc(WIDTH * HEIGHT * 3 / 2), b = Buffer.alloc(a.length);
  for (let y = 608; y < 672; y++) b.fill(64, y * WIDTH + 608, y * WIDTH + 672);
  const grid = compareFrame(a, b, 0).Y.fixedGrid64;
  assert.deepEqual(grid.worstGridCell, { x: 576, y: 576, meanAbsoluteDifference: 16 });
  assert.deepEqual(compareFrame(a, b, 0).Y.worstSlidingWindow, { x: 608, y: 608, side: 64, meanAbsoluteDifference: 64 });
  let sliding = 0;
  for (let y = 608; y < 672; y++) for (let x = 608; x < 672; x++) sliding += b[y * WIDTH + x] - a[y * WIDTH + x];
  assert.equal(sliding / 4096, 64);
});

test('all 120 packets are aligned, including tolerated pure-offset edits but not hidden starts or trim', () => {
  const source = media.reorder.dest;
  const good = probe(source), unedited = probe(source, true);
  const t = verifyTiming(good, unedited);
  assert.equal(t.comparedPacketPositions, 120);
  assert.equal(t.normalStartPts, 0);
  assert.ok(t.ignoredEditStartPts > 0, 'normal B-frame mux has a constant-offset edit');
  const moved = path.join(temp, 'delayed.mp4'), trim = path.join(temp, 'trim.mp4'), short = path.join(temp, 'short.mp4');
  cmd('ffmpeg', ['-y', '-v', 'error', '-itsoffset', '1', '-i', source, '-map', '0:v:0', '-c', 'copy', moved]);
  cmd('ffmpeg', ['-y', '-v', 'error', '-ss', '0.0333333333', '-i', source, '-map', '0:v:0', '-c', 'copy', trim]);
  cmd('ffmpeg', ['-y', '-v', 'error', '-i', source, '-frames:v', '24', '-map', '0:v:0', '-c', 'copy', short]);
  assert.throws(() => verifyTiming(probe(moved), probe(moved, true)), /M4:/);
  assert.throws(() => verifyTiming(probe(trim), probe(trim, true)), /M4:/);
  assert.throws(() => verifyTiming(probe(short), probe(short, true)), /M4:/);
  const mismatchedSample = structuredClone(unedited);
  mismatchedSample.packets[5].size = Number(mismatchedSample.packets[5].size) + 1;
  assert.throws(() => verifyTiming(good, mismatchedSample), /edit list changes sample identity/);
});
