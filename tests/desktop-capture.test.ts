// @ts-nocheck
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { test, vi } from 'vitest';
import { captureArgs, captureEncoding, claimFolder, readProgress, runCapture } from '../tools/desktop-capture.mjs';
import { checkedChunkFiles } from '../tools/desktop-join-check.mjs';
import { checkInstalledChrome, resolveChrome } from '../tools/lib/desktop-chrome.mjs';
import { BrowserStartError, RendererLost, verifiedChrome, verifyDesktopGraphics } from '../tools/lib/desktop-render.mjs';
import { planCutSamples } from '../tools/lib/desktop-samples.mjs';
import { assertRecord, atomicJson, execMedia, ffprobeChunk, GATE, INVENTORY, MANIFEST, PRODUCTION, progressOf,
  replaceFile, sha256File, validateGate, validateSpan, withDeadline } from '../tools/lib/desktop-proof.mjs';
import { chunkArgs, chunkPlan } from '../tools/lib/film-core.mjs';
import { state } from '../tools/lib/hash.mjs';
import { config, readJson, ROOT } from '../tools/lib/paths.mjs';
import { assertRawFrame } from '../tools/lib/raw-frame.mjs';
import { comparisonFromPhotos, readThresholds, thresholdsAt } from '../tools/lib/desktop-gate-metrics.mjs';

const manifestSha256 = 'd'.repeat(64);
const hardware = { renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 5080 (0x00002C02) Direct3D11 vs_5_0 ps_5_0, D3D11)', webgl: 'enabled', captureWebgl2: true, devices: [] };
const software = { ...hardware, renderer: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))' };
const speed = { secondsPerFrame: 2, framesTimed: 3, estimateHours: 2 * PRODUCTION.frameCount / 3600, filmFrames: PRODUCTION.frameCount };
const fixture = () => {
  const id = { engine: 'a'.repeat(16), units: { one: 'b'.repeat(16), two: 'c'.repeat(16) } };
  const manifest = { schema: MANIFEST, ...PRODUCTION, identity: id };
  const gate = { schema: GATE, verdict: 'PASS', backend: 'd3d11', rehearsal: false, manifestSha256, gpu: hardware, speed,
    identity: { ...id, units: { two: id.units.two, one: id.units.one } },
    chrome: { path: process.execPath, sha256: 'a'.repeat(64), version: '147.0.7727.15', source: 'env' } };
  return { id, manifest, gate };
};
const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'carcass desktop test '));
const rm = (p) => fs.rmSync(p, { recursive: true, force: true });
const verifyGate = (gate, manifest, id, rehearsal) => validateGate(gate, manifest, id, rehearsal, manifestSha256);
async function sealTestGate(gatePath, manifestPath, id, chrome) {
  const gate = { schema: GATE, verdict: 'PASS', backend: 'swiftshader', rehearsal: true, identity: id, gpu: software, speed,
    manifestSha256: await sha256File(manifestPath), chrome: { path: chrome, sha256: await sha256File(chrome), version: '147.0.7727.15', source: 'env' } };
  await atomicJson(gatePath, gate);
  return gate;
}

test('capture CLI requires a gate and only raw rehearsal may narrow the timeline', () => {
  assert.throws(() => captureArgs([]), /Usage/);
  assert.throws(() => captureArgs(['--gate', 'report.json', '--first', '4']), /Only --rehearsal/);
  assert.throws(() => captureArgs(['--gate', 'report.json', '--manifest', 'elsewhere.json']), /Only --rehearsal/);
  assert.throws(() => captureArgs(['--gate', 'report.json', '--rehearsal', '--first', '88']), /both --first and --last/);
  assert.equal(captureArgs(['--gate', 'gate report.json', '--dir', 'dir with spaces']).dir, 'dir with spaces');
  assert.equal(captureArgs(['--gate', 'gate report.json', '--order-check'])['order-check'], true);
  assert.equal(captureArgs(['--gate', 'gate report.json', '--allow-installed-chrome'])['allow-installed-chrome'], true);
  assert.equal(captureArgs(['--dir', 'dir with spaces', '--progress']).progress, true);
  assert.deepEqual(captureArgs(['--gate', 'gate report.json', '--rehearsal', '--first', '4', '--last', '5']),
    { gate: 'gate report.json', rehearsal: true, first: '4', last: '5' });
});

test('installed Chrome needs the explicit production key, and changed bytes have the refusal prefix', async () => {
  assert.throws(() => checkInstalledChrome({ source: 'installed' }, false, false), /self-updating.*--allow-installed-chrome/);
  assert.doesNotThrow(() => checkInstalledChrome({ source: 'installed' }, false, true));
  assert.doesNotThrow(() => checkInstalledChrome({ source: 'pinned' }, false, false));
  assert.doesNotThrow(() => checkInstalledChrome({ source: 'env' }, false, false));
  assert.throws(() => checkInstalledChrome({ source: 'env', path: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' }, false, false,
    { env: { PROGRAMFILES: 'C:\\Program Files' }, platform: 'win32' }), /self-updating/);
  await assert.rejects(verifiedChrome({ path: process.execPath, source: 'env', sha256: '0'.repeat(64) },
    () => resolveChrome({ env: { CARCASS_BROWSER: process.execPath } })), /^BrowserChangedError: browser changed:|^Error: browser changed:/);
});

test('gate binds all unit hashes, independently of key order, and rejects wrong identities', () => {
  const { id, manifest, gate } = fixture();
  assert.doesNotThrow(() => verifyGate(gate, manifest, id, false));
  assert.throws(() => verifyGate({ ...gate, identity: { ...id, units: { one: id.units.one } } }, manifest, id, false), /Gate engine or unit/);
  assert.throws(() => verifyGate(gate, manifest, { ...id, units: { ...id.units, extra: 'x' } }, false), /fresh checkout/);
  assert.throws(() => verifyGate(gate, { ...manifest, width: 960 }, id, false), /locked 3840/);
  assert.throws(() => validateGate(gate, manifest, id, false, 'a'.repeat(64)), /current manifest SHA-256/);
  assert.throws(() => verifyGate({ ...gate, speed: { ...speed, secondsPerFrame: 0 } }, manifest, id, false), /valid measured seconds per frame/);
});

test('only PASS and the mode-specific backend can authorize capture', () => {
  const { id, manifest, gate } = fixture();
  assert.throws(() => verifyGate({ ...gate, verdict: 'FAIL', reasons: ['red flag'] }, manifest, id, false), /not PASS or an eligible LOOK: red flag/);
  assert.throws(() => verifyGate({ ...gate, verdict: 'LOOK' }, manifest, id, false), /gate LOOK is held for the Builder/);
  assert.throws(() => verifyGate({ ...gate, backend: 'swiftshader' }, manifest, id, false), /not authorized/);
  assert.throws(() => verifyGate(gate, manifest, id, true), /not authorized/);
  assert.throws(() => verifyGate({ ...gate, rehearsal: true }, manifest, id, false), /rehearsal mode/);
  assert.throws(() => verifyGate({ ...gate, gpu: software }, manifest, id, false), /WebGL2 on the expected backend/);
  assert.doesNotThrow(() => verifyGate({ ...gate, backend: 'swiftshader', rehearsal: true, gpu: software }, manifest, id, true));
});

function provisionalGate(base, manifest, lit = {}) {
  const thresholds = readThresholds(manifest.thresholds, manifest.frames.map((f) => f.frame));
  const frames = manifest.frames.map((f) => {
    const common = { referenceSignalPixels: f.expect === 'lit' ? 1000 : 0, signalRatio: 1, blockReferenceSpread: 5, blockCorrelation: 0.99,
      farBlockShare: 0, blockRgbMae: 2, maxMeanChannelDrift: 1, chromaDriftRatio: 0.01, maxWindowBlockRgbMae: 2,
      referenceDetail: 1, referenceContrast: 1, detailRatio: 1, contrastRatio: 1 };
    const photos = ['whole', 'a', 'b', 'c'].map((name) => ({ ...common, name, ...(f.expect === 'lit' && name === 'whole' ? lit : {}) }));
    return { ...f, ...comparisonFromPhotos({ ...f, photos, rgbSignalPixels: f.expect === 'lit' ? 1000 : 0, thresholds: thresholdsAt(thresholds, f.frame) }) };
  });
  const hardReasons = frames.flatMap((f) => f.hardReasons);
  const comparisonReasons = frames.flatMap((f) => f.reasons.filter((r) => !f.hardReasons.includes(r)));
  return { ...base, verdict: 'LOOK', captureAllowed: true, held: [], hardReasons, comparisonReasons, reasons: [...hardReasons, ...comparisonReasons], frames, thresholds };
}

test('provisional LOOK is recalculated with global and per-frame manifest limits, not a report flag', () => {
  const { id, gate, manifest } = fixture();
  manifest.frames = [{ frame: 84, expect: 'lit' }, { frame: 11744, expect: 'black' }];
  manifest.thresholds = { maxBlockRgbMae: 2.5, softLookMinBlockCorrelation: 0.96, softLookKeys: ['maxBlockRgbMae', 'minBlockCorrelation'],
    byFrame: { 84: { maxBlockRgbMae: 1, minCorrelationSpread: 3 } } };
  const look = provisionalGate(gate, manifest);
  assert.deepEqual(verifyGate(look, manifest, id, false), { gateVerdict: 'LOOK', provisional: true });
  assert.match(look.comparisonReasons[0], /maxBlockRgbMae/);
  assert.throws(() => verifyGate({ ...look, captureAllowed: false, held: ['Builder hold'] }, manifest, id, false), /Builder hold/);
  assert.throws(() => verifyGate({ ...look, frames: look.frames.slice(0, 1) }, manifest, id, false), /all of the manifest comparison frames/);
  assert.throws(() => verifyGate(provisionalGate(gate, manifest, { maxMeanChannelDrift: 9 }), manifest, id, false), /maxMeanChannelDrift/);
  assert.throws(() => verifyGate(provisionalGate(gate, manifest, { chromaDriftRatio: 0.99 }), manifest, id, false), /maxChromaDriftRatio/);
  assert.throws(() => verifyGate(provisionalGate(gate, manifest, { signalRatio: 0.4 }), manifest, id, false), /minLitSignalRatio/);
  const shiftedBlack = structuredClone(look);
  shiftedBlack.frames[1].photos[0].maxMeanChannelDrift = 9;
  assert.throws(() => verifyGate(shiftedBlack, manifest, id, false), /black floor mean channel drift/);
  assert.throws(() => verifyGate(provisionalGate(gate, manifest, { blockCorrelation: 0.955 }), manifest, id, false), /below the provisional minimum 0.96/);
  assert.doesNotThrow(() => verifyGate(provisionalGate(gate, manifest, { blockCorrelation: null, blockReferenceSpread: 2.9 }), manifest, id, false));
  assert.throws(() => verifyGate({ ...look, hardReasons: ['stale frame'] }, manifest, id, false), /stale frame/);
  assert.throws(() => verifyGate({ ...look, comparisonReasons: ['forged (maxBlockRgbMae)'] }, manifest, id, false), /do not match/);
  const perFrame = structuredClone(manifest);
  perFrame.thresholds.byFrame[84].softLookMinBlockCorrelation = 0.999;
  assert.throws(() => verifyGate(provisionalGate(gate, perFrame), perFrame, id, false), /provisional minimum 0.999/);
  perFrame.thresholds.byFrame[84].softLookKeys = ['minBlockCorrelation'];
  assert.throws(() => verifyGate(provisionalGate(gate, perFrame, { blockCorrelation: 1 }), perFrame, id, false), /maxBlockRgbMae/);
  assert.throws(() => readThresholds({ softLookKeys: ['maxMeanChannelDrift'] }), /permitted/);
  assert.throws(() => readThresholds({ softLookMinBlockCorrelation: 0.90 }), /between 0.95 and 1/);
});

test('wrong GPU, fallback renderer or driver changes go through recoverable renderer loss', () => {
  const gate = { backend: 'd3d11', gpu: hardware };
  assert.doesNotThrow(() => verifyDesktopGraphics(hardware, gate, false));
  for (const [gpu, reason] of [[software, /Wrong live GPU backend/], [{ ...hardware, vendor: 'changed' }, /renderer or WebGL capability/],
    [{ ...hardware, devices: [{ driverVersion: 'new driver' }] }, /device or driver/], [{ ...hardware, captureWebgl2: false }, /WebGL 2 context/]]) {
    assert.throws(() => verifyDesktopGraphics(gpu, gate, false), (e) => e instanceof RendererLost && reason.test(e.message));
  }
});

test('Chrome byte binding refuses wrong SHA and unusable or different override paths', async () => {
  const dir = tempDir();
  try {
    const sha256 = await sha256File(process.execPath);
    const want = { path: process.execPath, sha256, source: 'env' };
    const fromEnv = (file) => () => resolveChrome({ env: { CARCASS_BROWSER: file } });
    assert.equal(await verifiedChrome(want, fromEnv(process.execPath)), process.execPath);
    await assert.rejects(verifiedChrome({ ...want, sha256: '0'.repeat(64) }, fromEnv(process.execPath)), /SHA-256/);
    await assert.rejects(verifiedChrome(want, fromEnv('')), /supplied but is empty/);
    await assert.rejects(verifiedChrome(want, fromEnv(dir)), /Cannot use Chrome/);
    const other = path.join(dir, 'different browser.exe');
    fs.writeFileSync(other, 'not chrome');
    await assert.rejects(verifiedChrome(want, fromEnv(other)), /differs/);
    await assert.rejects(verifiedChrome(want, () => resolveChrome({ env: {}, pinnedPath: () => process.execPath })), /differs.*PASS gate/);
  } finally { rm(dir); }
});

test('4K encoder argument vector differs from stock only in CRF; rehearsal also uses CRF 10', () => {
  const cfg = config();
  const out = path.join('path with spaces', 'chunk.mp4');
  const args = captureEncoding(cfg, 'uhd', 60).args(out);
  const stock = chunkArgs({ cfg, format: 'uhd', rate: 60, out });
  assert.equal(cfg.export.master.crf, 15);
  assert.equal(args[args.indexOf('-crf') + 1], '10');
  stock[stock.indexOf('-crf') + 1] = '10';
  assert.deepEqual(args, stock);
  const preview = captureEncoding(cfg, 'preview', 60).args(out);
  assert.equal(preview[preview.indexOf('-crf') + 1], '10');
  assert.equal(preview[preview.indexOf('-s') + 1], '960x540');
});

test('stock planning honors the real last-lit to black shot boundary', () => {
  const spec = { first: 11739, last: 11747, framesTotal: 9, format: 'preview', tier: 'draft', rate: 60 };
  const shots = [{ first: 9541, last: 11743 }, { first: 11744, last: 11860 }];
  const plan = chunkPlan({ ...spec, cfg: config(), shots });
  assert.deepEqual(plan.map(({ first, last, frames }) => [first, last, frames]), [[11739, 11743, 5], [11744, 11747, 4]]);
  assert.equal(validateSpan(plan, spec, { complete: true }), 9);
  assert.throws(() => validateSpan([plan[0], { ...plan[1], first: 11743 }], spec, { complete: true }), /gap, overlap/);
  assert.throws(() => validateSpan([plan[0]], spec, { complete: true }), /inventory covers 5/);
});

test('full cut-proof selection includes all 33 shot heads/tails, sentinels and the exact 600-frame grid', () => {
  const { shots, frameCount } = readJson(path.join(ROOT, 'cut', 'CUTLIST.json'));
  const manifest = readJson(path.join(ROOT, 'handoff', 'desktop', 'manifest.json'));
  const chunks = chunkPlan({ what: 'film', first: 0, last: frameCount - 1, shots, cfg: config(), format: 'uhd', tier: 'final', rate: 60 });
  const samples = [...planCutSamples({ shots, manifest, first: 0, last: frameCount - 1, chunks }).values()].flat();
  assert.equal(chunks.length, 112);
  assert.equal(shots.length, 33);
  assert.equal(samples.length, 97);
  const have = new Map(samples.map((c) => [c.frame, c]));
  for (const shot of shots) for (const frame of [shot.first, shot.last]) assert.equal(have.get(frame).shotId, shot.id);
  for (const { frame } of manifest.frames) assert.ok(have.has(frame));
  for (let frame = 0; frame < frameCount; frame += 600) assert.ok(have.has(frame));
  assert.equal(have.get(0).file, 'sample-f00000.jpg');
  assert.equal(have.get(11860).file, 'sample-f11860.jpg');
});

test('progress uses the last ten completed chunks and carries failure/recovery totals', () => {
  const chunks = Array.from({ length: 12 }, (_, i) => ({ seconds: i < 2 ? 999 : 20, drawSeconds: 7, frames: 10 }));
  const p = progressOf({ chunks, total: 13, spec: { framesTotal: 130 }, restarts: 9, recoveries: 43, failedChunks: 1 });
  assert.equal(p.secondsPerFrame, 2);
  assert.equal(p.framesDone, 120);
  assert.equal(p.drawSecondsPerFrame, 0.7);
  assert.equal(p.totalSecondsPerFrame, 2198 / 120);
  assert.match(p.estimatedFinish, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
  assert.equal(p.etaHours, 20 / 3600);
  assert.deepEqual([p.restarts, p.recoveries, p.failedChunks], [9, 43, 1]);
  const cold = progressOf({ ...p, chunks: [{ frames: 3, seconds: 910, drawSeconds: 903, coldFrames: 1, coldAttemptSeconds: 900, warmDrawSeconds: 3 }],
    total: 2, spec: { framesTotal: 4 } });
  assert.deepEqual([cold.secondsPerFrame, cold.drawSecondsPerFrame, cold.warmDrawSecondsPerFrame, cold.totalSecondsPerFrame, cold.etaHours],
    [5, 301, 1.5, 910 / 3, 5 / 3600]);
});

test('JSON checkpoints replace exactly and a live lock cannot be stolen', async () => {
  const dir = tempDir();
  let release;
  try {
    release = await claimFolder(dir);
    await assert.rejects(claimFolder(dir), /already in use/);
    const checkpoint = path.join(dir, 'progress.json');
    await atomicJson(checkpoint, { n: 1 });
    await atomicJson(checkpoint, { n: 2 });
    assert.deepEqual(JSON.parse(fs.readFileSync(checkpoint, 'utf8')), { n: 2 });
    assert.deepEqual(fs.readdirSync(dir).sort(), [...(process.platform === 'win32' ? [] : ['.capture.sock']), 'capture.lock', 'progress.json']);
    await release();
    assert.equal(fs.existsSync(path.join(dir, 'capture.lock')), false);
  } finally { await release?.(); rm(dir); }
});

test('checkpoint rename tolerates Windows sharing violations but not disk exhaustion', async () => {
  let calls = 0;
  const waits = [];
  const options = { rename: async (from, to) => {
    assert.deepEqual([from, to], ['temporary', 'published']);
    if (++calls <= 20) throw Object.assign(new Error('reader does not share delete'), { code: 'EPERM' });
  }, pause: async (ms) => waits.push(ms) };
  await replaceFile('temporary', 'published', options);
  assert.equal(calls, 21);
  assert.deepEqual(waits.slice(0, 3), [50, 100, 150]);
  assert.equal(waits.at(-1), 1000);
  const blocked = Object.assign(new Error('disk is full'), { code: 'ENOSPC' });
  await assert.rejects(replaceFile('temporary', 'published', { rename: async () => { throw blocked; }, pause: () => assert.fail('must not retry ENOSPC') }),
    (error) => error === blocked);
});

test('an abruptly killed OS-held writer frees the lock despite a stale receipt with a live-looking PID', async () => {
  const root = tempDir(), dir = path.join(root, 'a'.repeat(92));
  fs.mkdirSync(dir);
  const moduleUrl = pathToFileURL(path.join(ROOT, 'tools', 'lib', 'desktop-lock.mjs')).href;
  const child = spawn(process.execPath, ['--input-type=module', '-e',
    `import { claimDesktopFolder } from ${JSON.stringify(moduleUrl)}; await claimDesktopFolder(process.argv[1], 'capture'); console.log('READY');`, dir],
  { shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const closed = once(child, 'close');
  try {
    await withDeadline('child lock startup', 5000, () => Promise.race([
      once(child.stdout, 'data').then(([b]) => assert.equal(String(b).trim(), 'READY')),
      closed.then(([code]) => assert.fail(`child exited ${code} before locking`)),
    ]));
    await assert.rejects(claimFolder(dir), /already in use/);
    child.kill('SIGKILL');
    await closed;
    fs.writeFileSync(path.join(dir, 'capture.lock'), JSON.stringify({ pid: process.pid, token: 'stale PID' }));
    const contenders = await Promise.allSettled([claimFolder(dir), claimFolder(dir)]);
    assert.equal(contenders.filter((c) => c.status === 'fulfilled').length, 1);
    const owner = contenders.find((c) => c.status === 'fulfilled');
    await owner.value();
    assert.equal(fs.existsSync(path.join(dir, '.capture.sock')), false);
    assert.equal(fs.existsSync(path.join(dir, 'capture.lock')), false);
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await closed;
    rm(root);
  }
}, 15000);

test('deadline aborts hanging work and rejects the original interruption reason', async () => {
  const controller = new AbortController();
  const never = () => new Promise(() => {});
  await assert.rejects(withDeadline('tiny deadline', 10, never), /tiny deadline timed out/);
  const p = withDeadline('aborted', 2000, never, { signal: controller.signal });
  controller.abort(new Error('the browser died'));
  await assert.rejects(p, /the browser died/);
});

test('cloud check counts actual file frames and rejects post-capture truncation', async () => {
  const dir = tempDir();
  try {
    const spec = { rehearsal: true, format: 'preview', tier: 'draft', rate: 60, width: 32, height: 18, first: 4, last: 5, framesTotal: 2 };
    const rel = 'chunks/film-preview-draft-60fps-000004-000005.mp4';
    fs.mkdirSync(path.join(dir, 'chunks'));
    const file = path.join(dir, rel);
    await execMedia('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=red:s=32x18:r=60', '-frames:v', '2',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', file]);
    assert.equal(await ffprobeChunk(file, spec), 2);
    const c = { index: 0, first: 4, last: 5, frames: 2, file: rel, bytes: fs.statSync(file).size, sha256: await sha256File(file),
      ffprobeFrames: 2, seconds: 0.5, sample: 'samples/sample-0-f4.jpg', frameSha256: ['a'.repeat(64), 'b'.repeat(64)] };
    assert.throws(() => assertRecord({ ...c, frameSha256: [c.frameSha256[0]] }, c, spec), /invalid proof/);
    assert.throws(() => assertRecord({ ...c, file: '../elsewhere.mp4' }, c, spec), /invalid proof/);
    const identity = state();
    const inventory = { schema: INVENTORY, spec, identity, chunks: [c] };
    await atomicJson(path.join(dir, 'inventory.json'), { ...inventory, identity: { ...identity, engine: '0'.repeat(16) } });
    await assert.rejects(checkedChunkFiles(dir, { rehearsal: true }), /identity does not match/);
    await atomicJson(path.join(dir, 'inventory.json'), inventory);
    await assert.rejects(checkedChunkFiles(dir), /not a production capture/);
    assert.deepEqual(await checkedChunkFiles(dir, { rehearsal: true }), [file]);
    fs.truncateSync(file, c.bytes - 1);
    await assert.rejects(checkedChunkFiles(dir, { rehearsal: true }), /byte count mismatch/);
  } finally { rm(dir); }
});

test('a deterministic frame fault uses both recovery tiers, parks exact failure, and resumes only the failed chunk', async () => {
  const dir = tempDir();
  try {
    const id = state();
    const pathToChrome = process.env.CARCASS_BROWSER ?? process.execPath;
    const gateFile = path.join(dir, 'gate.json');
    const manifestPath = path.join(dir, 'manifest.json');
    const output = path.join(dir, 'mock renderer result');
    await atomicJson(manifestPath, { schema: MANIFEST, ...PRODUCTION, identity: id });
    await sealTestGate(gateFile, manifestPath, id, pathToChrome);
    const args = captureArgs(['--gate', gateFile, '--dir', output, '--rehearsal', '--first', '11743', '--last', '11744']);
    const raw = Buffer.alloc(960 * 540 * 4, 255);
    const film = readJson(path.join(ROOT, 'cut', 'CUTLIST.json'));
    const drawFrames = [];
    const logs = [];
    let fail = true;
    let pages = 0;
    let browsers = 0;
    const options = { manifestPath, haltPath: path.join(dir, 'HALT'), prepareSite() {}, say: (line) => logs.push(line),
      resolveExecutable: () => resolveChrome({ env: { CARCASS_BROWSER: pathToChrome } }), openRenderer: async () => {
      browsers++;
      return { film, renderer: { machine: 'test' }, browserAlive: true, signal: new AbortController().signal, close: async () => {},
        freshPage: async () => { pages++; }, draw: async (frame) => {
          drawFrames.push(frame);
          if (frame === 11743 && fail) throw new Error('deliberate persistent frame guard\nsecond line remains');
          return frame === 11743 ? raw : Buffer.alloc(raw.length, 0);
        } };
    } };
    await assert.rejects(runCapture(args, options), /failed chunks=0/);
    assert.deepEqual(drawFrames, [11743, 11743, 11743, 11744]);
    assert.equal(pages, 1);
    assert.equal(browsers, 3);
    assert.match(logs.find((line) => line.includes('attempt=2/3')), /fresh=page/);
    assert.match(logs.find((line) => line.includes('attempt=3/3')), /fresh=browser/);
    const failures = readJson(path.join(output, 'failed.json')).chunks;
    assert.equal(failures[0].frame, 11743);
    assert.equal(failures[0].attempts.length, 3);
    assert.equal(failures[0].error, 'deliberate persistent frame guard\nsecond line remains');
    assert.equal(readJson(path.join(output, 'progress.json')).failedChunks, 1);
    const before = readJson(path.join(output, 'inventory.json')).chunks;
    assert.deepEqual(before.map((c) => c.index), [1]);
    await assert.rejects(checkedChunkFiles(output, { rehearsal: true }), /gap, overlap/);
    fail = false;
    drawFrames.length = 0;
    const complete = await runCapture(args, options);
    assert.deepEqual(drawFrames, [11743]);
    assert.equal(complete.chunks[1].sha256, before[0].sha256);
    assert.deepEqual(readJson(path.join(output, 'failed.json')).chunks, []);
    assert.equal(readJson(path.join(output, 'progress.json')).failedChunks, 0);
    assert.equal(complete.recoveries, 2);

    const old = path.join(output, `${complete.chunks[1].file}.json`);
    const { desktopEncodingKey, ...stockOnly } = readJson(old);
    await atomicJson(old, stockOnly);
    drawFrames.length = 0;
    await runCapture(args, options);
    assert.deepEqual(drawFrames, [11744]);
    assert.equal(readJson(old).desktopEncodingKey, desktopEncodingKey);
  } finally { rm(dir); }
}, 30000);

test('HALT finishes the active chunk, then resume keeps it; rejected raw alpha retries the pending chunk', async () => {
  const dir = tempDir();
  try {
    const id = state();
    const chrome = process.env.CARCASS_BROWSER ?? process.execPath;
    const gatePath = path.join(dir, 'gate.json'), manifestPath = path.join(dir, 'manifest.json');
    const haltPath = path.join(dir, 'HALT'), output = path.join(dir, 'halt fixture');
    await atomicJson(manifestPath, { schema: MANIFEST, ...PRODUCTION, identity: id });
    const firstGate = await sealTestGate(gatePath, manifestPath, id, chrome);
    firstGate.identity = { ...id, commit: 'a'.repeat(40) };
    await atomicJson(gatePath, firstGate);
    const firstGateSha = await sha256File(gatePath);
    const args = captureArgs(['--gate', gatePath, '--dir', output, '--rehearsal', '--first', '11742', '--last', '11744']);
    const drawn = [], logs = [];
    const film = readJson(path.join(ROOT, 'cut', 'CUTLIST.json'));
    const spec = { width: 960, height: 540, format: 'preview', tier: 'draft' };
    const raw = Buffer.alloc(960 * 540 * 4, 255), later = Buffer.from(raw), tail = Buffer.from(raw), bad = Buffer.from(raw);
    later[0] = 50;
    tail[0] = 60;
    bad[3] = 0;
    let rejectAlpha = true, freshPages = 0;
    const options = { manifestPath, haltPath, prepareSite() {}, say: (line) => logs.push(line),
      resolveExecutable: () => resolveChrome({ env: { CARCASS_BROWSER: chrome } }), openRenderer: async ({ onCold }) => ({
      film, renderer: { machine: 'test' }, browserAlive: true, signal: new AbortController().signal, close: async () => {},
      freshPage: async () => { freshPages++; }, draw: async (frame) => {
        drawn.push(frame);
        if (frame === 11742) fs.writeFileSync(haltPath, 'stop after this chunk\n');
        if (frame === 11744 && rejectAlpha) {
          rejectAlpha = false;
          onCold({ frame, shot: 'black', seconds: 0.00001, ok: false });
          assertRawFrame(bad, { ...spec, frame, loop: null, confidence: true }, spec, { ...spec, frame });
        }
        if (frame !== 11743) onCold({ frame, shot: frame === 11742 ? 'reveal-01' : 'black', seconds: 0.00001, ok: true });
        return frame === 11742 ? raw : frame === 11743 ? later : tail;
      },
    }) };
    await assert.rejects(runCapture(args, options), /^Error: halted$/);
    assert.deepEqual(drawn, [11742, 11743]);
    const before = readJson(path.join(output, 'inventory.json')).chunks;
    assert.deepEqual(before.map((c) => [c.first, c.last]), [[11742, 11743]]);
    assert.equal(readJson(path.join(output, 'progress.json')).framesDone, 2);
    const progressPath = path.join(output, 'progress.json');
    const beforeRead = fs.readFileSync(progressPath);
    assert.match(readProgress({ dir: output }), /^PROGRESS: chunks=1\/2 frames=2\/3 secondsPerFrame=\d+\.\d\d finish=\S+ retries=0 failed=none$/);
    assert.deepEqual(fs.readFileSync(progressPath), beforeRead);
    assert.equal(fs.readFileSync(path.join(output, 'chunks.log'), 'utf8').trim().split('\n').length, 1);
    assert.equal(fs.existsSync(path.join(output, 'capture-report.json')), false);
    fs.rmSync(haltPath);
    drawn.length = 0;
    await assert.rejects(runCapture({ ...args, 'order-check': true }, { ...options, checkOrder: async () => {
      throw new Error('order check: 1234567 HALT ahead of this checkout');
    } }), /order check: 1234567 HALT ahead/);
    assert.deepEqual(fs.readFileSync(progressPath), beforeRead);
    await atomicJson(manifestPath, { schema: MANIFEST, ...PRODUCTION, identity: id,
      frames: [{ frame: 11742, expect: 'lit' }], thresholds: { maxBlockRgbMae: 2 } });
    await assert.rejects(runCapture(args, options), /current manifest SHA-256 does not match/);
    assert.deepEqual(drawn, []);
    const movedChrome = path.join(dir, 'same Chrome different path');
    fs.copyFileSync(chrome, movedChrome);
    const newGate = await sealTestGate(gatePath, manifestPath, { ...id, commit: 'b'.repeat(40) }, movedChrome);
    const newGateSha = await sha256File(gatePath);
    assert.equal(firstGate.chrome.sha256, newGate.chrome.sha256);
    const movedOptions = { ...options, resolveExecutable: () => resolveChrome({ env: { CARCASS_BROWSER: movedChrome } }) };
    const final = await runCapture(args, movedOptions);
    assert.deepEqual(drawn, [11744, 11744]);
    assert.equal(freshPages, 1);
    assert.match(logs.find((line) => line.includes('attempt=2/3')), /fresh=page.*alpha 0 at pixel 0.*expected 255/);
    assert.equal(final.chunks[0].sha256, before[0].sha256);
    assert.equal(final.chunks[1].ffprobeFrames, 1);
    assert.equal(final.recoveries, 1);
    assert.equal(final.chunks[0].gateManifestSha256, firstGate.manifestSha256);
    assert.equal(final.chunks[1].gateManifestSha256, newGate.manifestSha256);
    assert.equal(final.gate.manifestSha256, newGate.manifestSha256);
    assert.deepEqual(final.chunks.map((c) => [c.gateReportSha256, c.gateCommit]),
      [[firstGateSha, firstGate.identity.commit], [newGateSha, newGate.identity.commit]]);
    assert.deepEqual(final.chunks[0].cutSamples.map((proof) => proof.frame), [11742, 11743]);
    assert.match(logs.find((line) => line.includes('refreshed cut JPEGs')), /from verified chunk 0 without redrawing/);
    const receipt = readJson(path.join(output, 'capture-run.json'));
    assert.deepEqual([receipt.initialGate.reportSha256, receipt.currentGate.reportSha256, receipt.currentChrome.path],
      [firstGateSha, newGateSha, movedChrome]);
    assert.deepEqual(final.coldFrames.map(({ frame, ok }) => [frame, ok]), [[11742, true], [11744, false], [11744, true]]);
    assert.deepEqual(readJson(path.join(output, 'capture-run.json')).coldFrames, final.coldFrames);
    assert.equal(fs.readFileSync(path.join(output, 'chunks.log'), 'utf8').trim().split('\n').length, 2);
  } finally { rm(dir); }
}, 30000);

test('provisional capture hashes accepted raw bytes and redraws stale frames within and across a resumed chunk', async () => {
  const dir = tempDir();
  let removeSpy;
  try {
    const id = state(), chrome = process.execPath;
    const gatePath = path.join(dir, 'gate.json'), manifestPath = path.join(dir, 'manifest.json');
    const haltPath = path.join(dir, 'HALT'), output = path.join(dir, 'provisional replay');
    const manifest = { schema: MANIFEST, ...PRODUCTION, identity: id, frames: [{ frame: 84, expect: 'lit' }, { frame: 11744, expect: 'black' }],
      thresholds: { byFrame: { 84: { maxBlockRgbMae: 1 } } } };
    await atomicJson(manifestPath, manifest);
    const pass = await sealTestGate(gatePath, manifestPath, id, chrome);
    await atomicJson(gatePath, provisionalGate(pass, manifest));
    const args = captureArgs(['--gate', gatePath, '--dir', output, '--rehearsal', '--first', '11742', '--last', '11746']);
    const film = readJson(path.join(ROOT, 'cut', 'CUTLIST.json'));
    const raw = (v) => { const b = Buffer.alloc(960 * 540 * 4, v); for (let i = 3; i < b.length; i += 4) b[i] = 255; return b; };
    const a = raw(180), b = raw(100), black = raw(0);
    const hash = (v) => createHash('sha256').update(v).digest('hex');
    const draws = [], seen = new Map(), logs = [];
    const deniedRemovals = [];
    const nativeRemove = fs.promises.rm;
    removeSpy = vi.spyOn(fs.promises, 'rm').mockImplementation(async (file, opts) => {
      if ([path.join(output, 'chunks'), path.join(output, 'samples')].includes(path.dirname(file)) &&
        /^\.?(?:film-|sample-)/.test(path.basename(file))) {
        deniedRemovals.push(path.basename(file));
        throw Object.assign(new Error('cannot remove chunk path'), { code: 'EIO' });
      }
      return nativeRemove(file, opts);
    });
    let pages = 0;
    const options = { manifestPath, haltPath, prepareSite() {}, say: (v) => logs.push(v),
      removeRuntime: () => { throw Object.assign(new Error('EBUSY simulated Chrome crashpad'), { code: 'EBUSY' }); },
      resolveExecutable: () => resolveChrome({ env: { CARCASS_BROWSER: chrome } }), openRenderer: async () => ({ film,
        renderer: { machine: 'test' }, browserAlive: true, signal: new AbortController().signal, close: async () => {},
        freshPage: async () => { pages++; }, draw: async (frame) => {
          const first = !seen.has(frame); seen.set(frame, true); draws.push(frame);
          if (frame === 11742) return a;
          if (frame === 11743 && first) return a;
          if (frame === 11743) { fs.writeFileSync(haltPath, 'after this chunk'); return b; }
          if (frame === 11744 && first) return b;
          return black;
        } }) };
    await assert.rejects(runCapture(args, options), /^Error: halted$/);
    const first = readJson(path.join(output, 'capture-run.json'));
    assert.deepEqual([first.gateVerdict, first.provisional], ['LOOK', true]);
    assert.deepEqual(first.staleRedraws.map(({ frame }) => frame), [11743]);
    const haltedProgress = fs.readFileSync(path.join(output, 'progress.json'));
    await assert.rejects(runCapture(args, options), /^Error: halted: out\/work\/desktop\/HALT is present$/);
    assert.deepEqual(fs.readFileSync(path.join(output, 'progress.json')), haltedProgress);
    fs.rmSync(haltPath);
    const report = await runCapture(args, options);
    assert.equal(report.gateVerdict, 'LOOK');
    assert.ok(report.provisional && report.containsProvisionalChunks);
    assert.equal(readJson(path.join(output, 'progress.json')).provisional, true);
    assert.deepEqual(draws, [11742, 11743, 11743, 11744, 11744, 11745, 11745, 11746, 11746]);
    assert.equal(pages, 4);
    assert.deepEqual(report.chunks.map((c) => c.frameSha256), [[hash(a), hash(b)], [hash(black), hash(black), hash(black)]]);
    assert.deepEqual(report.staleRedraws.map(({ frame, originalSha256, redrawSha256 }) => [frame, originalSha256, redrawSha256]),
      [[11743, hash(a), hash(b)], [11744, hash(b), hash(black)], [11745, hash(black), hash(black)], [11746, hash(black), hash(black)]]);
    assert.ok(logs.some((line) => line.includes('could not remove temporary Chrome runtime') && line.includes('EBUSY')));
    assert.ok(deniedRemovals.some((file) => /^\.film-.*\.part-/.test(file)));
    assert.ok(deniedRemovals.some((file) => /^film-.*\.json$/.test(file)));
    const refusal = /^Error: Inventory contains chunks drawn under a provisional LOOK; pass --accept-provisional only after the Builder accepted that LOOK\.$/;
    await assert.rejects(checkedChunkFiles(output, { rehearsal: true }), refusal);
    const invPath = path.join(output, 'inventory.json');
    const inventory = readJson(invPath);
    await atomicJson(invPath, { ...inventory, containsProvisionalChunks: false });
    await assert.rejects(checkedChunkFiles(output, { rehearsal: true }), refusal);
    assert.equal((await checkedChunkFiles(output, { rehearsal: true, acceptProvisional: true })).length, 2);
    const proof = readJson(path.join(output, 'samples', 'index.json'));
    assert.deepEqual([proof.width, proof.height, proof.jpegQuality, proof.samplesDone, proof.samplesTotal], [1920, 1080, 90, 2, 2]);
    assert.deepEqual(proof.samples.map(({ frame, shotId, rawSha256, chunk, file }) => [frame, shotId, rawSha256, chunk, file]),
      [[11743, 'reveal-01', hash(b), 0, 'sample-f11743.jpg'], [11744, 'reveal-02', hash(black), 1, 'sample-f11744.jpg']]);
    const [lit, dark] = await Promise.all(proof.samples.map(async ({ file }) => sharp(path.join(output, 'samples', file)).raw().toBuffer({ resolveWithObject: true })));
    assert.deepEqual([lit.info.width, lit.info.height, dark.info.width, dark.info.height], [1920, 1080, 1920, 1080]);
    assert.ok(lit.data[0] >= 95 && lit.data[0] <= 105 && dark.data[0] < 3);
    const p = readJson(path.join(output, 'progress.json'));
    assert.ok(p.nodeRssBytes > 0 && p.freeDiskGb > 0);
    fs.writeFileSync(haltPath, 'HALT stays present after completion');
    const beforeRead = draws.length;
    const verified = await runCapture(args, { ...options, openRenderer: () => assert.fail('already complete; must not draw') });
    assert.equal(verified.verdict, 'COMPLETE');
    assert.equal(draws.length, beforeRead);
    fs.rmSync(path.join(output, 'samples', 'sample-f11743.jpg'));
    await assert.rejects(runCapture(args, options), /^Error: halted: out\/work\/desktop\/HALT is present$/);
  } finally { removeSpy?.mockRestore(); rm(dir); }
}, 45000);

test('a missing correct renderer never encodes and ends with renderer: after five failed browser starts', async () => {
  const dir = tempDir();
  try {
    const id = state(), chrome = process.execPath;
    const gate = path.join(dir, 'gate.json'), manifestPath = path.join(dir, 'manifest.json'), out = path.join(dir, 'render');
    await atomicJson(manifestPath, { schema: MANIFEST, ...PRODUCTION, identity: id });
    await sealTestGate(gate, manifestPath, id, chrome);
    const args = captureArgs(['--gate', gate, '--rehearsal', '--first', '11743', '--last', '11744', '--dir', out]);
    let starts = 0;
    const retryWaits = [];
    await assert.rejects(runCapture(args, { manifestPath, haltPath: path.join(dir, 'HALT'), prepareSite: () => {}, say: () => {},
      resolveExecutable: () => resolveChrome({ env: { CARCASS_BROWSER: chrome } }), retryPause: async (ms) => retryWaits.push(ms),
      openRenderer: async () => { starts++; throw new BrowserStartError('live Chrome has only the fallback renderer'); },
    }), /^Error: renderer: Chrome could not start 5 times in a row: live Chrome has only the fallback renderer$/);
    assert.equal(starts, 5);
    assert.deepEqual(retryWaits, [1000, 2000, 3000, 4000]);
    assert.deepEqual(fs.readdirSync(path.join(out, 'chunks')), []);
  } finally { rm(dir); }
}, 30000);
