// @ts-nocheck
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import files from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { test, vi } from 'vitest';
import { COLD_FRAME_MS, WARM_FRAME_MS, coldFrameTracker, coldHeartbeat } from '../tools/lib/desktop-cold.mjs';
import { atomicText, writePack } from '../tools/lib/desktop-gate-evidence.mjs';
import { checkDesktopOrder } from '../tools/lib/desktop-order.mjs';
import { atomicJson, removeBestEffort } from '../tools/lib/desktop-proof.mjs';
import { ROOT } from '../tools/lib/paths.mjs';

const gitConfig = ['-c', 'gc.auto=0', '-c', 'maintenance.auto=false'];
const orderRef = 'refs/carcass/order-check';
const orderFetch = ['fetch', '--quiet', '--no-write-fetch-head', '--refmap=', 'origin', `+refs/heads/main:${orderRef}`];
const fileError = (code) => Object.assign(new Error(`simulated ${code}`), { code });

test('cold policy follows shots and gaps, resets per page, records attempts and stops its heartbeat', () => {
  assert.deepEqual([COLD_FRAME_MS, WARM_FRAME_MS], [900000, 240000]);
  const records = [];
  const tracker = coldFrameTracker([{ id: 'a', first: 0, last: 3 }, { id: 'b', first: 4, last: 9 }], (v) => records.push(v));
  const take = (f, ok = true) => { const x = tracker.begin(f); tracker.finish(x, 31.5, ok); return x.cold; };
  assert.deepEqual([take(0), take(1), take(3), take(4), take(5), take(8, false), take(8)], [true, false, true, true, false, true, true]);
  tracker.reset();
  assert.equal(take(9), true);
  assert.deepEqual(records.map(({ frame, shot, ok }) => [frame, shot, ok]), [[0, 'a', true], [3, 'a', true], [4, 'b', true], [8, 'b', false], [8, 'b', true], [9, 'b', true]]);
  vi.useFakeTimers();
  try {
    const lines = [], started = performance.now();
    const stop = coldHeartbeat({ cold: true, frame: 84, shot: 'ribs-01' }, started, 'CAPTURE: HEARTBEAT', (v) => lines.push(v));
    vi.advanceTimersByTime(29999);
    assert.equal(lines.length, 0);
    vi.advanceTimersByTime(1);
    assert.match(lines[0], /^CAPTURE: HEARTBEAT frame=84 shot=ribs-01 secondsWaited=\d+$/);
    stop();
    vi.advanceTimersByTime(60000);
    assert.equal(lines.length, 1);
  } finally { vi.useRealTimers(); }
});

test('order check fails closed after three failed fetches and does not read cached orders', async () => {
  const commands = [], waits = [];
  await assert.rejects(checkDesktopOrder({
    git: async (argv) => { commands.push(argv); throw new Error('offline'); },
    pause: async (ms) => waits.push(ms),
  }), /order check: fetching origin\/main failed 3 times: offline/);
  assert.deepEqual(commands, Array.from({ length: 3 }, () => [...gitConfig, ...orderFetch]));
  assert.deepEqual(waits, [20000, 20000]);
});

test('order check in a depth-1 single-branch clone reads ordered main commits despite a competing FETCH_HEAD', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'carcass local order '));
  const upstream = path.join(root, 'upstream'), client = path.join(root, 'checkout');
  const git = (...argv) => execFileSync('git', argv, { cwd: root, encoding: 'utf8', windowsHide: true, shell: false }).trim();
  const commit = (subject) => git('-C', upstream, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '--allow-empty', '-qm', subject);
  try {
    git('init', '-q', '-b', 'main', upstream);
    commit('READY: already checked out');
    git('-C', upstream, 'branch', 'unrelated');
    git('clone', '-q', '--depth', '1', pathToFileURL(upstream).href, client);
    assert.equal(git('-C', client, 'rev-parse', '--is-shallow-repository'), 'true');
    assert.equal(git('-C', client, 'config', '--get', 'remote.origin.fetch'), '+refs/heads/main:refs/remotes/origin/main');
    const tracking = () => git('-C', client, 'rev-parse', 'refs/remotes/origin/main');
    const trackingAtClone = tracking();
    commit('Status update is not an order');
    await checkDesktopOrder({ root: client });
    // --refmap= : the check moves only its own ref, never the watcher's origin/main.
    assert.equal(git('-C', client, 'rev-parse', orderRef), git('-C', upstream, 'rev-parse', 'HEAD'));
    assert.equal(tracking(), trackingAtClone);
    commit('CURE: adjusted thresholds');
    commit('HALT: stop now');
    const seenPath = path.join(client, 'out', 'work', 'desktop', 'orders-seen.json');
    fs.mkdirSync(path.dirname(seenPath), { recursive: true });
    fs.writeFileSync(seenPath, JSON.stringify([git('-C', upstream, 'rev-parse', 'HEAD'), git('-C', upstream, 'rev-parse', 'HEAD~1')]));
    const invocations = [];
    await assert.rejects(checkDesktopOrder({ root: client, git: async (argv, opts) => {
      assert.equal(opts.root, client);
      invocations.push(argv);
      const stdout = git('-C', client, ...argv);
      if (argv.includes('fetch')) {
        git('-C', client, ...gitConfig, 'fetch', '--quiet', 'origin', 'unrelated');
        assert.equal(git('-C', client, 'rev-parse', 'FETCH_HEAD'), git('-C', client, 'rev-parse', 'HEAD'));
      }
      return { stdout };
    } }), /order check: [a-f0-9]{7} CURE: adjusted thresholds; [a-f0-9]{7} HALT: stop now ahead/);
    assert.deepEqual(invocations, [[...gitConfig, ...orderFetch],
      [...gitConfig, 'log', '--first-parent', '--reverse', '--format=%H%x09%s', `HEAD..${orderRef}`]]);
    assert.equal(JSON.parse(fs.readFileSync(seenPath)).length, 2);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('best-effort non-recursive cleanup uses the same bounded retry without throwing', async () => {
  const waits = [];
  let attempts = 0;
  await removeBestEffort('staged file', { remove: async (file, options) => {
    assert.equal(file, 'staged file');
    assert.deepEqual(options, { force: true, recursive: false });
    throw fileError(['EPERM', 'EBUSY', 'EACCES'][attempts++ % 3]);
  }, pause: async (ms) => waits.push(ms) });
  assert.equal(attempts, 40);
  assert.equal(waits.length, 39);
  assert.equal(waits.reduce((sum, ms) => sum + ms, 0), 29500);
  await removeBestEffort('staged file', { remove: async () => { throw fileError('ENOSPC'); },
    pause: () => assert.fail('non-sharing cleanup failure must not retry') });
});

test('atomic JSON and text finally cleanup retries sharing faults and never replaces the publication outcome', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'carcass atomic cleanup '));
  const primary = fileError('EXDEV');
  const nativeRm = files.rm;
  const tries = new Map();
  // Each private file is held twice (antivirus, a reader) and then released.
  const cleanup = vi.spyOn(files, 'rm').mockImplementation(async (file, options) => {
    const n = (tries.get(file) ?? 0) + 1;
    tries.set(file, n);
    if (n <= 2) throw fileError(n === 1 ? 'EBUSY' : 'EACCES');
    return nativeRm(file, options);
  });
  try {
    const json = path.join(dir, 'receipt.json'), text = path.join(dir, 'report.txt');
    await atomicJson(json, { published: true });
    await atomicText(text, 'published');
    const rename = vi.spyOn(files, 'rename').mockRejectedValue(primary);
    try {
      await assert.rejects(atomicJson(json, { published: false }), (e) => e === primary);
      await assert.rejects(atomicText(text, 'must not publish'), (e) => e === primary);
      // Four private files, each removed on its third try: the retry is real.
      assert.equal(tries.size, 4);
      assert.deepEqual([...tries.values()], [3, 3, 3, 3]);
      assert.equal(cleanup.mock.calls.length, 12);
      assert.deepEqual(fs.readdirSync(dir).sort(), ['receipt.json', 'report.txt']);
      assert.deepEqual(JSON.parse(fs.readFileSync(json, 'utf8')), { published: true });
      assert.equal(fs.readFileSync(text, 'utf8'), 'published');
      // A cleanup error that is no sharing fault is not retried and is swallowed:
      // the publication error still stands and the private file is left behind.
      cleanup.mockRejectedValue(fileError('EIO'));
      const before = cleanup.mock.calls.length;
      await assert.rejects(atomicJson(json, { published: false }), (e) => e === primary);
      await assert.rejects(atomicText(text, 'must not publish'), (e) => e === primary);
      assert.equal(cleanup.mock.calls.length, before + 2);
      assert.equal(fs.readdirSync(dir).length, 4);
      assert.deepEqual(JSON.parse(fs.readFileSync(json, 'utf8')), { published: true });
      assert.equal(fs.readFileSync(text, 'utf8'), 'published');
    } finally { rename.mockRestore(); }
  } finally { cleanup.mockRestore(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('evidence-pack replacement retries sharing faults on backup, publication and rollback', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'carcass evidence pack '));
  const pack = path.join(dir, 'pack');
  const report = (revision) => ({ schema: 'the-carcass/desktop-gate/v1', frames: [], revision });
  const read = () => JSON.parse(fs.readFileSync(path.join(pack, 'report.json'), 'utf8')).revision;
  const nativeRename = files.rename;
  try {
    fs.writeFileSync(path.join(dir, 'REPORT.md'), 'Fixture evidence');
    await writePack(dir, report(1));
    const calls = [];
    let fail = false;
    const primary = fileError('ENOSPC');
    const rename = vi.spyOn(files, 'rename').mockImplementation(async (from, to) => {
      const step = from === pack ? 'backup' : from.startsWith(`${pack}-previous-`) ? 'restore' : 'publish';
      const repeat = calls.includes(step);
      calls.push(step);
      if (fail && step === 'publish') throw primary;
      if (!repeat) throw fileError({ backup: 'EPERM', publish: 'EACCES', restore: 'EBUSY' }[step]);
      return nativeRename(from, to);
    });
    try {
      fail = true;
      await assert.rejects(writePack(dir, report(2)), (e) => e === primary);
      assert.deepEqual(calls, ['backup', 'backup', 'publish', 'restore', 'restore']);
      assert.equal(read(), 1);
      calls.length = 0;
      fail = false;
      await writePack(dir, report(3));
      assert.deepEqual(calls, ['backup', 'backup', 'publish', 'publish']);
      assert.equal(read(), 3);
      assert.deepEqual(fs.readdirSync(dir).sort(), ['REPORT.md', 'pack']);
    } finally { rename.mockRestore(); }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('tool CLIs identify the writer before validation while progress stays one line', () => {
  const cli = (script, ...args) => spawnSync(process.execPath, [script, ...args], { cwd: ROOT, encoding: 'utf8', windowsHide: true, shell: false });
  const gate = cli('tools/desktop-gate.mjs', '--invalid');
  const capture = cli('tools/desktop-capture.mjs');
  assert.equal(gate.status, 1);
  assert.equal(capture.status, 1);
  assert.match(gate.stdout, new RegExp(`^desktop-gate: nodePid=${gate.pid}\\r?\\nGATE: FAIL `));
  assert.match(capture.stdout, new RegExp(`^capture: nodePid=${capture.pid}\\r?\\nCAPTURE: INCOMPLETE `));
  const progress = cli('tools/desktop-capture.mjs', '--progress');
  assert.equal(progress.status, 1);
  assert.match(progress.stdout.trim(), /^PROGRESS: UNAVAILABLE [^\r\n]*$/);
  for (const flag of ['--rehearsal', '--accept-provisional']) {
    const repeated = cli('tools/desktop-join-check.mjs', ROOT, flag, flag);
    assert.equal(repeated.status, 1);
    assert.equal(repeated.stdout, '');
    assert.match(repeated.stderr, /CAPTURE_DIR \[--rehearsal\] \[--accept-provisional\]/);
  }
});
