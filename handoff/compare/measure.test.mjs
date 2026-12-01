// Linux synthetic fixtures only. Never run this file on the capture PC.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import test, { after, before } from 'node:test';
import { inflateSync } from 'node:zlib';
import { HEIGHT, WIDTH, checkReport, compareFrame, measure, snapshot } from './measure.mjs';

const order = JSON.parse(fs.readFileSync(new URL('./order-data.json', import.meta.url)));
const hash = b => createHash('sha256').update(b).digest('hex');
const base = 'handoff/reports/windows-rtx5080';
const scratch = 'compare-captures-1-scratch';
let temp, media;

function cmd(bin, args, cwd) {
  const r = spawnSync(bin, args, { cwd, encoding: 'utf8', timeout: 120000 });
  assert.equal(r.status, 0, r.error ?? r.stderr);
  return r.stdout.trimEnd();
}
function fixtureMovie(name, pix, changed, reordered) {
  const dest = path.join(temp, name + '.mp4');
  const src = 'color=c=black:s=3840x2160:r=60,format=' + pix;
  cmd('ffmpeg', ['-y', '-nostdin', '-v', 'error', '-f', 'lavfi', '-i', src, '-frames:v', '12',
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
  assert.equal(await measure(w, { data, free: enough }), 'COMPARED');
  const result = read(pack, 'comparison.json');
  assert.equal(result.rows.length, 60);
  assert.equal(result.crops.length, 30);
  const changed = result.rows.filter(r => r.planes.Y.changedSamples);
  assert.deepEqual(changed.map(r => r.frame), [2512, 2513, 2514]);
  assert.deepEqual(changed[0].planes.Y.bounds, { xMin: 640, yMin: 448, xMax: 703, yMax: 511 });
  assert.equal(changed[0].planes.Y.changedSamples, 4096);
  assert.equal(changed[0].planes.Y.maxAbsoluteDifference, 219);
  assert.deepEqual(changed[0].planes.Y.blocks64, {
    count: 2040, over2: 1, over4: 1, over8: 1, worst: { x: 640, y: 448, meanAbsoluteDifference: 219 },
  });
  assert.equal(changed[0].planes.U.psnrDb, 'Infinity');
  // FFmpeg drawbox's white conversion has one code of V bias in this fixture.
  assert.equal(changed[0].planes.V.changedSamples, 1024);
  assert.equal(changed[0].planes.V.maxAbsoluteDifference, 1);
  assert.equal(changed[0].planes.V.psnrDb, 10 * Math.log10(255 * 255 * (1920 * 1080) / 1024));
  assert.equal(result.rows.find(r => r.frame === 2511).planes.Y.psnrDb, 'Infinity');
  assert.equal(fs.readFileSync(path.join(pack, 'comparison.txt'), 'utf8').trimEnd().split('\n').length, 181);
  assert.equal(read(pack, 'custody-after.json').matchedM2, true);
  assert.equal(fs.readdirSync(path.join(w, scratch)).filter(f => f.endsWith('.yuv')).length, 0);
  assert.deepEqual(read(pack, 'stream-facts.json').pieces[0].streams[0].presentation.map(r => r.n), [...Array(12).keys()]);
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
  assert.equal(await checkReport(w, r, 'prepare', remote), 'COMPARE REPORT: COPIED NEW FOLDER ONLY');
  assert.equal(await checkReport(w, r, 'outgoing', remote), 'COMPARE REPORT: EXACT OUTGOING PACK PLUS FROZEN JOURNAL COPY');
  assert.equal(fs.readdirSync(path.join(r, base, 'compare-captures-1')).length, 36);
  assert.equal(g('diff', '--name-only', 'HEAD', '--', base + '/capture-vulkan-report-2'), '');
  fs.appendFileSync(path.join(r, base, 'compare-captures-1', 'index.txt'), 'extra\n');
  await assert.rejects(checkReport(w, r, 'outgoing', remote), /copy bytes differ/);
  fs.copyFileSync(path.join(pack, 'index.txt'), path.join(r, base, 'compare-captures-1', 'index.txt'));
  fs.writeFileSync(path.join(w, 'JOURNAL.md'), '2026-12-01T00:00:00Z synthetic approved journal line\n');
  const f = path.join(home, 'The-Carcass-Perplexity');
  fs.mkdirSync(path.join(f, 'tools'), { recursive: true });
  fs.copyFileSync(new URL('../../tools/desktop-pc.sh', import.meta.url), path.join(f, 'tools', 'desktop-pc.sh'));
  await checkReport(w, r, 'outgoing', remote);
  const pushed = cmd('bash', ['-c', '. tools/desktop-pc.sh && carcass_report push "Synthetic measurement report"'], f);
  assert.match(pushed, /REPORT: PUSHED /);
  const delta = g('show', '--format=', '--name-only', 'HEAD').split('\n').filter(Boolean);
  assert.equal(delta.length, 37);
  assert.deepEqual(delta.filter(p => !p.startsWith(base + '/compare-captures-1/')), [base + '/JOURNAL.md']);
  assert.equal(g('ls-remote', '--refs', 'origin', 'refs/heads/local-render-report').split('\t')[0], g('rev-parse', 'HEAD'));
});

test('non-yuv420p piece holds with original probe facts and no raw output', async () => {
  const { w, data, pack } = setup('pixel', { non420: true });
  await assert.rejects(measure(w, { data, free: enough }), /no conversion: pix_fmt=yuv422p size=3840x2160/);
  const s = read(pack, 'stream-facts.json').pieces[0].streams[1];
  assert.equal(s.pix_fmt, 'yuv422p');
  assert.equal(s.width, WIDTH);
  assert.equal(s.height, HEIGHT);
  assert.equal(fs.readdirSync(path.join(w, scratch)).filter(f => f.endsWith('.yuv')).length, 0);
});

test('M7 change holds with both records; only the three HOLD evidence files are eligible', async () => {
  const { w, data, dirs, home, pack } = setup('m7');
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
  const { r, remote } = setupReport(home);
  await checkReport(w, r, 'prepare', remote);
  await checkReport(w, r, 'outgoing', remote);
  assert.deepEqual(fs.readdirSync(path.join(r, base, 'compare-captures-1')).sort(),
    ['custody-after.json', 'custody-before.json', 'index.txt']);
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
  await assert.rejects(checkReport(w, r, 'prepare', remote), /report clone is not clean/);
  await assert.rejects(checkReport(w, r, 'note', remote), /R1 blocked because report clone is not clean/);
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
  assert.deepEqual(row.Y.blocks64.worst, { x: 0, y: 2096, meanAbsoluteDifference: 9 });
  assert.equal(row.Y.blocks64.over2, 2);
  assert.equal(row.Y.blocks64.over4, 1);
  assert.equal(row.Y.blocks64.over8, 1);
  assert.deepEqual(row.U.bounds, { xMin: 3, yMin: 1, xMax: 3, yMax: 1 });
  assert.deepEqual(row.V.bounds, { xMin: 0, yMin: 1, xMax: 0, yMax: 1 });
});
