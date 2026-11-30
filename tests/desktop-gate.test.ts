// @ts-nocheck
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, test, vi } from 'vitest';
import { assertGraphics, assertIdentity, gateExitCode, MANIFEST_SCHEMA, parseGateArgs, runGate, validateManifest, verdictLine, withDeadline } from '../tools/desktop-gate.mjs';
import { HEIGHT, WIDTH, picturesOf, pngOf } from '../tools/desktop-reference.mjs';
import { DEFAULT_THRESHOLDS, determinismMetrics, frameComparison, pictureMetrics, readThresholds, thresholdsAt } from '../tools/lib/desktop-gate-metrics.mjs';
import { frameName, PICTURE_NAMES, sha256 } from '../tools/lib/desktop-gate-evidence.mjs';
import { resolveChrome } from '../tools/lib/desktop-chrome.mjs';

const digest = (i) => i.toString(16).repeat(16);
const identity = { engine: digest(9), units: Object.fromEntries(['heart', 'ribs', 'breath', 'marsh', 'spine', 'eye', 'reveal', 'film'].map((n, i) => [n, digest(i + 1)])) };
const hardware = { renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 5080 (0x00002C02) Direct3D11 vs_5_0 ps_5_0, D3D11)', webgl: 'enabled', captureWebgl2: true };
const bindings = (n) => Object.fromEntries(PICTURE_NAMES.map((name) => [name, { image: `${frameName(n)}-${name}.png`, sha256: '0'.repeat(64) }]));

function manifest() {
  return {
    schema: MANIFEST_SCHEMA, identity: structuredClone(identity), format: 'uhd', tier: 'final', width: WIDTH, height: HEIGHT, frameCount: 11861,
    referenceDir: 'fixtures/reference with spaces',
    frames: [{ frame: 84, expect: 'lit', files: bindings(84) }, { frame: 11744, expect: 'black', files: bindings(11744) }],
    determinismFrames: [84], speedRuns: [{ first: 84, count: 2 }], thresholds: {},
  };
}

test('hardware CLI does not accept software or reference/frame overrides', () => {
  assert.deepEqual(parseGateArgs(['--backend', 'd3d11', '--out', 'a b']), { backend: 'd3d11', out: 'a b' });
  assert.equal(parseGateArgs(['--rehearsal', '--order-check']).orderCheck, true);
  assert.equal(parseGateArgs(['--backend', 'd3d11', '--allow-installed-chrome']).allowInstalledChrome, true);
  assert.deepEqual(parseGateArgs(['--rehearsal', '--frames', '84,11744', '--manifest', 'a b']),
    { backend: 'swiftshader', rehearsal: true, frames: [84, 11744], manifest: 'a b' });
  assert.throws(() => parseGateArgs(['--backend', 'vulkan', '--manifest', 'other']), /only available in rehearsal/);
  assert.throws(() => parseGateArgs(['--backend', 'swiftshader']), /Specify --backend/);
  assert.throws(() => parseGateArgs(['--rehearsal', '--backend', 'd3d11']), /SwiftShader/);
  assert.throws(() => parseGateArgs(['--rehearsal', '--frames', '84,84']), /twice/);
});

test('manifest binds timeline shape, exact frame path names, black frame and repeat frames', () => {
  const m = manifest(), root = path.resolve('example root');
  assert.equal(validateManifest(m, root).referenceDir, path.join(root, m.referenceDir));
  assert.throws(() => validateManifest({ ...m, width: 1920 }, root), /got uhd\/final, 1920 x 2160/);
  assert.throws(() => validateManifest({ ...m, frames: m.frames.slice(0, 1) }, root), /f11744.*black/);
  assert.throws(() => validateManifest({ ...m, determinismFrames: [42] }, root), /unique members/);
  assert.throws(() => validateManifest({ ...m, speedRuns: [{ first: 11860, count: 2 }] }, root), /in-bounds/);
  assert.throws(() => validateManifest({ ...m, referenceDir: '../escape' }, root), /outside the checkout/);
  m.frames[0].files.a.image = '../f00084-a.png';
  assert.throws(() => validateManifest(m, root), /must bind f00084-a.png/);
});

test('identity is order insensitive but every unit and the engine must match', () => {
  const want = structuredClone(identity);
  const got = { ...want, units: Object.fromEntries(Object.entries(want.units).reverse()) };
  assert.doesNotThrow(() => assertIdentity(got, want, 'Live site'));
  assert.throws(() => assertIdentity({ ...got, units: { ...got.units, marsh: digest(0) } }, want, 'Live site'), /Live site unit marsh 0+ != 4+/);
  delete got.units.eye;
  assert.throws(() => assertIdentity(got, want, 'Checkout'), /unit names/);
});

test('strict desktop graphics check refuses software, wrong API and dead contexts', () => {
  const software = { ...hardware, renderer: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))' };
  assert.doesNotThrow(() => assertGraphics(hardware, 'd3d11', false));
  assert.doesNotThrow(() => assertGraphics(software, 'swiftshader', true));
  assert.throws(() => assertGraphics(hardware, 'vulkan', false), /via ANGLE vulkan/);
  assert.throws(() => assertGraphics({ ...hardware, captureWebgl2: false }, 'd3d11', false), /WebGL2 not live/);
  assert.throws(() => assertGraphics(software, 'vulkan', false), /SwiftShader/);
});

test('frame-specific thresholds are checked and unknown keys are never silently ignored', () => {
  const cfg = readThresholds({ minNativeDetailRatio: 0.51, byFrame: { 84: { minNativeDetailRatio: 0.49 } } }, [84]);
  assert.equal(thresholdsAt(cfg, 84).minNativeDetailRatio, 0.49);
  assert.equal(thresholdsAt(cfg, 42).minNativeDetailRatio, 0.51);
  assert.throws(() => readThresholds({ minNativeDetailsRatio: 0.51 }, [84]), /Unknown threshold/);
  assert.throws(() => readThresholds({ byFrame: { 84: { minNativeDetailRatio: 1.2 } } }, [84]), /0 to 1/);
  assert.throws(() => readThresholds({ byFrame: { 42: {} } }, [84]), /Invalid .* frame 42/);
});

test('deadline emits heartbeats while waiting and clears both timers after timeout', async () => {
  vi.useFakeTimers();
  try {
    let heartbeat = 0;
    const p = withDeadline(() => new Promise(() => {}), 100, 'cold frame', { heartbeatMs: 30, onHeartbeat: () => heartbeat++ });
    const rejection = assert.rejects(p, /cold frame timed out after 0\.1 seconds/);
    await vi.advanceTimersByTimeAsync(200);
    await rejection;
    assert.equal(heartbeat, 3);
    assert.equal(vi.getTimerCount(), 0);
  } finally { vi.useRealTimers(); }
});

const W = 96, H = 54;
const rgb = (fn) => Buffer.from(Array.from({ length: W * H * 3 }, (_, i) => fn(Math.floor(i / 3) % W, Math.floor(i / 3 / W), i % 3)));
const pattern = rgb((x, y, c) => 25 + (c === 0 ? 40 : c === 2 ? 5 : 20) + (x >= 30 ? 30 : 0) + (y >= 20 ? 25 : 0) + ((x + y) % 2 ? 13 : 0));
const images = (raster) => PICTURE_NAMES.map((name) => ({ raster, width: W, height: H, name }));
const compare = (a, b, expect = 'lit') => frameComparison({ frame: 84, expect, actual: images(a), reference: images(b), upright: a });

test('sub-block grain differences are not strict pixel-equality failures', () => {
  const a = Buffer.from(pattern.map((n, i) => n + (i % 2 ? 1 : -1)));
  const q = compare(a, pattern);
  assert.equal(q.pass, true);
  assert.ok(q.photos[0].psnr < 99);
  assert.ok(q.photos[0].blockCorrelation > 0.999);
});

test('black versus lit checks native RGB and de-noises only the specified black floor', () => {
  const zero = Buffer.alloc(pattern.length);
  assert.match(compare(zero, pattern).reasons[0], /native pixels above code 8 0 </);
  assert.equal(compare(zero, zero, 'black').pass, true);
  const one = Buffer.from(zero);
  one[55] = 9;
  assert.match(compare(one, zero, 'black').reasons[0], /native pixels above code 8 1 > 0/);
  assert.equal(compare(one, zero, 'black').hardReasons.length, 1);
});

test('a missing rectangle and a channel swap trip coarse structure and colour', () => {
  const patch = rgb((x, y, c) => (x >= 31 && x < 64 && y >= 15 && y < 38) ? 10 : pattern[(y * W + x) * 3 + c]);
  const swap = rgb((x, y, c) => pattern[(y * W + x) * 3 + 2 - c]);
  assert.ok(compare(patch, pattern).reasons.some((r) => r.includes('maxWindowBlockRgbMae')));
  assert.ok(compare(swap, pattern).reasons.some((r) => r.includes('maxChromaDriftRatio')));
});

test('real low-resolution scaling is caught by native detail, not fine PSNR', async () => {
  const a = await sharp(pattern, { raw: { width: W, height: H, channels: 3 } })
    .resize(W / 2, H / 2, { kernel: 'lanczos3' }).raw().toBuffer();
  const up = await sharp(a, { raw: { width: W / 2, height: H / 2, channels: 3 } })
    .resize(W, H, { kernel: 'lanczos3' }).raw().toBuffer();
  const q = compare(up, pattern);
  assert.ok(q.reasons.some((r) => r.includes('minNativeDetailRatio')));
  assert.ok(q.reasons.every((r) => !r.includes('PSNR')));
  assert.equal(pictureMetrics(images(up)[0], images(pattern)[0]).detailRatio, q.photos[0].detailRatio);
});

test('determinism counts changed pixels and quantifies both small and hard deviations', () => {
  const b = Buffer.alloc(4 * 100, 10), a = Buffer.from(b);
  a[0] += 2; a[1] += 3;
  const small = determinismMetrics(a, b);
  assert.equal(small.pixelsDiffering, 1);
  assert.equal(small.meanAbsCode, 5 / 400);
  assert.equal(small.maxAbsCode, 3);
  assert.deepEqual(small.reasons, []);
  a[0] += 30;
  assert.ok(determinismMetrics(a, b).reasons.some((s) => s.includes('maxDeterminismOver8Share')));
  assert.equal(DEFAULT_THRESHOLDS.maxDeterminismOver8Share, 0.005);
});

function rgba(value) {
  const raw = Buffer.alloc(WIDTH * HEIGHT * 4, value);
  for (let i = 3; i < raw.length; i += 4) raw[i] = 255;
  return raw;
}

let root, m, mPath, browser, lit, black;
beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'desktop gate path with spaces '));
  m = manifest();
  mPath = path.join(root, 'manifest test.json');
  browser = path.join(root, 'Test Chrome Program.exe');
  await fs.writeFile(browser, 'fixed fake Chrome bytes');
  const ref = path.join(root, m.referenceDir);
  await fs.mkdir(ref, { recursive: true });
  lit = rgba(75); black = rgba(0);
  for (const f of m.frames) {
    for (const p of (await picturesOf(f.expect === 'lit' ? lit : black)).pictures) {
      const png = await pngOf(p);
      await fs.writeFile(path.join(ref, f.files[p.name].image), png);
      f.files[p.name].sha256 = sha256(png);
    }
  }
  await fs.writeFile(mPath, JSON.stringify(m));
}, 60_000);

afterAll(async () => { if (root) await fs.rm(root, { recursive: true, force: true }); });

const fakeRenderer = (render, gpu = { ...hardware, renderer: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))' }) => {
  const calls = [];
  const tools = { state: () => identity,
    configureRenderer: (opts) => { calls.push(['configure', opts]); },
    rendererState: () => ({ browser: '147.0.7727.15', built: identity }),
    rendererGraphics: () => gpu,
    filmInfo: () => ({ frameCount: 11861, shots: [{ id: 'ribs-01', first: 0, last: 99 }] }),
    pageInfo: () => ({ ...identity, fps: 60 }),
    closeRenderer: () => { calls.push(['close']); },
    renderRaw: (p) => { calls.push(['draw', p]); return render(p); },
  };
  return { calls, tools };
};

const fakeOptions = (out) => ({ backend: 'swiftshader', rehearsal: true, manifest: mPath, out: path.join(root, out) });
const fakeWith = (tools) => ({ root, tools, say: () => {}, env: { CARCASS_BROWSER: browser }, checkOrder: async () => {} });

test('end-to-end fixture retries a transient page, writes gradeable evidence and times consecutive frames', async () => {
  let tries = 0;
  const adjusted = Buffer.from(lit);
  adjusted[0] += 1;
  const { calls, tools } = fakeRenderer(({ frame }) => {
    if (frame === 84 && ++tries === 1) throw new Error('page.evaluate: TypeError: Failed to fetch');
    return { frame, width: WIDTH, height: HEIGHT, seconds: 0.01, data: frame === 11744 ? black : frame === 85 ? black : tries === 3 ? adjusted : lit };
  });
  const { report, out, pack } = await runGate(fakeOptions('success out'), fakeWith(tools));
  assert.equal(report.verdict, 'PASS', report.reasons.join('\n'));
  assert.equal(report.chrome.path, browser);
  assert.equal(report.chrome.version, '147.0.7727.15');
  assert.equal(report.chrome.source, 'env');
  assert.equal(report.manifestSha256, sha256(await fs.readFile(mPath)));
  assert.equal(report.retries.count, 1);
  assert.equal(report.retries.events[0].error, 'page.evaluate: TypeError: Failed to fetch');
  assert.deepEqual(report.coldFrames.filter((x) => x.frame === 84 && x.purpose === 'comparison').map((x) => [x.attempt, x.ok]), [[1, false], [2, true]]);
  assert.deepEqual(calls.map(([name]) => name), ['configure', 'draw', 'close', 'configure', 'draw', 'draw', 'draw', 'draw', 'draw', 'close']);
  assert.equal(calls[0][1].pictureOnly, true);
  assert.equal(calls[3][1].reusePinnedSiteOnly, true);
  assert.equal(calls[3][1].siteDir, calls[0][1].siteDir);
  assert.ok(calls.filter(([name]) => name === 'draw').every(([, opts]) => opts.hold && opts.format === 'uhd' && opts.tier === 'final'));
  assert.equal(report.determinism[0].repeats, false);
  assert.match(report.warnings[0], /1 pixels changed/);
  assert.equal(report.speed.framesTimed, 1);
  assert.equal(report.speed.slowestFrame.frame, 85);
  assert.match(verdictLine(report), /^GATE: PASS backend=swiftshader secondsPerFrame=\d+\.\d+ estimateHours=\d+\.\d+$/);
  assert.ok((await fs.stat(path.join(out, 'sheet-f00084.jpg'))).size <= 1_000_000);
  const pic = await sharp(path.join(out, 'f00084-a-desktop.jpg')).metadata();
  assert.deepEqual([pic.format, pic.width, pic.height], ['jpeg', 960, 540]);
  assert.match(await fs.readFile(path.join(out, 'REPORT.md'), 'utf8'), /Slowest timed frame: f00085/);
  assert.equal(JSON.parse(await fs.readFile(path.join(out, 'report.json'), 'utf8')).verdict, 'PASS');
  assert.equal(pack.fileCount, 12);
  assert.equal(pack.path, path.join(out, 'pack'));
  const png = path.join(pack.path, 'desktop', 'f00084-a.png');
  const info = await sharp(png).metadata();
  assert.deepEqual([info.format, info.width, info.height, info.channels], ['png', 960, 540, 3]);
  assert.equal(sha256(await fs.readFile(png)), m.frames[0].files.a.sha256);
  assert.equal(await fs.readFile(path.join(out, 'report.json'), 'utf8'), await fs.readFile(path.join(pack.path, 'report.json'), 'utf8'));
}, 60_000);

test('LOOK records visual-only misses, all comparisons and timings, and its exit contract', async () => {
  const candidate = rgba(93);
  const { calls, tools } = fakeRenderer(({ frame }) => ({ frame, width: WIDTH, height: HEIGHT, data: frame === 84 ? candidate : frame === 11745 ? lit : black }));
  const fixture = { ...m, referenceBrowser: '159.0.8154.6', speedRuns: [{ first: 84, count: 2 }, { first: 11744, count: 2 }] };
  const manifest = path.join(root, 'look manifest.json');
  await fs.writeFile(manifest, JSON.stringify(fixture));
  const { report, pack } = await runGate({ ...fakeOptions('look output'), manifest }, fakeWith(tools));
  assert.equal(report.verdict, 'LOOK');
  assert.deepEqual(report.frames.map((f) => [f.frame, f.pass, f.hardReasons.length]), [[84, false, 0], [11744, true, 0]]);
  assert.deepEqual(calls.filter(([name]) => name === 'draw').map(([, p]) => p.frame), [84, 11744, 84, 84, 85, 11744, 11745]);
  assert.equal(report.determinism[0].repeats, true);
  assert.equal(report.speed.framesTimed, 2);
  assert.match(report.warnings[0], /147\.0\.7727\.15.*differs from.*159\.0\.8154\.6/);
  assert.match(verdictLine(report), /^GATE: LOOK backend=swiftshader secondsPerFrame=[\d.]+ estimateHours=[\d.]+ capture=held frames=84$/);
  assert.ok(report.held.some((reason) => reason.includes('maxMeanChannelDrift')));
  assert.deepEqual(['PASS', 'LOOK', 'FAIL'].map(gateExitCode), [0, 2, 1]);
  assert.equal(pack.fileCount, 12);
  assert.equal(JSON.parse(await fs.readFile(path.join(pack.path, 'report.json'), 'utf8')).verdict, 'LOOK');
}, 60_000);

test('Chrome resolver prefers an explicit executable, then pinned Chromium, then installed', async () => {
  const pinned = path.join(root, 'Pinned Chrome.exe'), installed = path.join(root, 'Installed Chrome.exe');
  await Promise.all([fs.writeFile(pinned, ''), fs.writeFile(installed, '')]);
  const sources = { pinnedPath: () => pinned, installedPath: () => installed };
  assert.deepEqual(await resolveChrome({ ...sources, env: { CARCASS_BROWSER: browser } }), { path: browser, source: 'env' });
  assert.deepEqual(await resolveChrome({ ...sources, env: {} }), { path: pinned, source: 'pinned' });
  assert.deepEqual(await resolveChrome({ ...sources, env: {}, pinnedPath: () => `${pinned}.missing` }), { path: installed, source: 'installed' });
  await assert.rejects(resolveChrome({ ...sources, env: { CARCASS_BROWSER: `${browser}.missing` } }), /Cannot use Chrome at/);
});

test('a permanent film guard gets three fresh attempts and stops before later frames with the full text', async () => {
  const error = 'page.evaluate: The camera guard refused\nline 2: time outside the shot.';
  const { calls, tools } = fakeRenderer(() => { throw new Error(error); });
  const { report } = await runGate(fakeOptions('permanent failure out'), fakeWith(tools));
  assert.equal(report.verdict, 'FAIL');
  assert.equal(report.retries.count, 2);
  assert.deepEqual(report.retries.events.map((e) => [e.failedAttempt, e.error]), [[1, error], [2, error], [3, error]]);
  assert.equal(report.reasons[0], `f00084 comparison failed after 3 attempts: ${error}`);
  assert.equal(verdictLine(report).split('\n').length, 1);
  assert.deepEqual(calls.filter(([name]) => name === 'draw').map(([, p]) => p.frame), [84, 84, 84]);
});

test('invalid alpha from an otherwise sized readback gets a fresh page, bad byte count does not', async () => {
  let first = true;
  const { calls, tools } = fakeRenderer(() => {
    if (first) { first = false; throw new Error('Raw RGBA rejected for film frame 84: alpha 0 at pixel 0, expected 255.'); }
    throw new Error('Raw RGBA rejected for film frame 84: received 1 bytes, expected 33177600.');
  });
  const { report } = await runGate(fakeOptions('alpha retry out'), fakeWith(tools));
  assert.equal(report.retries.count, 1);
  assert.match(report.retries.events[0].error, /alpha 0 at pixel 0/);
  assert.match(report.reasons[0], /received 1 bytes/);
  assert.equal(calls.filter(([name]) => name === 'configure').length, 2);
});

test('a guarded shape mismatch is immediate and does not open a different page', async () => {
  const { calls, tools } = fakeRenderer(({ frame }) => ({ frame, width: WIDTH / 2, height: HEIGHT / 2, data: Buffer.alloc(12) }));
  const { report } = await runGate(fakeOptions('half size fail out'), fakeWith(tools));
  assert.equal(report.retries.count, 0);
  assert.match(report.reasons[0], /1920 x 1080, 12 bytes; expected frame 84, 3840 x 2160/);
  assert.equal(calls.filter(([name]) => name === 'configure').length, 1);
});

test('native desktop startup binds the exact stable executable and uses visible explicit ANGLE', async () => {
  const handoff = path.join(root, 'handoff', 'desktop');
  await fs.mkdir(handoff, { recursive: true });
  await fs.writeFile(path.join(handoff, 'manifest.json'), JSON.stringify(m));
  const { calls, tools } = fakeRenderer(() => ({ frame: 1, width: WIDTH, height: HEIGHT, data: Buffer.alloc(4) }), hardware);
  const { report } = await runGate({ backend: 'd3d11', out: path.join(root, 'desktop output') }, { ...fakeWith(tools), platform: 'win32' });
  assert.equal(report.chrome.path, browser);
  assert.equal(report.chrome.sha256, sha256(await fs.readFile(browser)));
  assert.ok(calls.length, report.reasons.join('\n'));
  const launch = calls[0][1];
  assert.equal(launch.headless, false);
  assert.equal(launch.pictureOnly, true);
  assert.ok(launch.args.includes('--use-gl=angle') && launch.args.includes('--use-angle=d3d11'));
  assert.ok(launch.args.includes('--disable-gpu-watchdog'));
  assert.match(report.reasons[0], /readback was frame 1/);
});

test('changed reference bytes never reach the renderer', async () => {
  const broken = structuredClone(m);
  broken.frames[0].files.a.sha256 = 'e'.repeat(64);
  const brokenPath = path.join(root, 'bad reference manifest.json');
  await fs.writeFile(brokenPath, JSON.stringify(broken));
  const { calls, tools } = fakeRenderer(() => assert.fail('must not draw'));
  const { report } = await runGate({ ...fakeOptions('reference failed out'), manifest: brokenPath }, fakeWith(tools));
  assert.match(report.reasons[0], /f00084 a reference SHA-256 [a-f0-9]+ != e+/);
  assert.ok(!calls.some(([name]) => name === 'draw'));
});

test('a manifest changed during measurement cannot publish PASS', async () => {
  const manifest = path.join(root, 'manifest changing during run.json');
  const initial = await fs.readFile(mPath);
  await fs.writeFile(manifest, initial);
  const { tools } = fakeRenderer(async ({ frame }) => {
    await fs.writeFile(manifest, Buffer.concat([initial, Buffer.from('\n')]));
    return { frame, width: WIDTH, height: HEIGHT, data: frame === 84 ? lit : black };
  });
  const { report, out } = await runGate({ ...fakeOptions('manifest changed output'), manifest }, fakeWith(tools));
  assert.equal(report.verdict, 'FAIL');
  assert.equal(report.manifestSha256, sha256(initial));
  assert.match(report.reasons[0], /manifest changed during measurement/);
  assert.equal(JSON.parse(await fs.readFile(path.join(out, 'report.json'), 'utf8')).verdict, 'FAIL');
}, 60_000);

test('an explicit order check refuses before opening Chrome and persists FAIL', async () => {
  const { calls, tools } = fakeRenderer(() => assert.fail('must not draw'));
  const { report, out } = await runGate({ ...fakeOptions('order blocked'), orderCheck: true }, { ...fakeWith(tools),
    checkOrder: async () => { throw new Error('order check: 1234567 HALT ahead of this checkout'); },
  });
  assert.equal(verdictLine(report), 'GATE: FAIL order check: 1234567 HALT ahead of this checkout');
  assert.deepEqual(calls, []);
  assert.equal(JSON.parse(await fs.readFile(path.join(out, 'report.json'), 'utf8')).verdict, 'FAIL');
});

test('a shot change inside a speed run is cold and neither it nor the first frame enters the mean', async () => {
  const manifest = path.join(root, 'shot change timing.json');
  await fs.writeFile(manifest, JSON.stringify({ ...m, determinismFrames: [], speedRuns: [{ first: 84, count: 3 }] }));
  const changed = Buffer.from(lit); changed[0]++;
  const { tools } = fakeRenderer(({ frame }) => ({ frame, width: WIDTH, height: HEIGHT, data: frame === 11744 || frame === 85 ? black : frame === 86 ? changed : lit }));
  tools.filmInfo = () => ({ frameCount: 11861, shots: [{ id: 'a', first: 0, last: 84 }, { id: 'b', first: 85, last: 11743 }, { id: 'black', first: 11744, last: 11860 }] });
  const { report } = await runGate({ ...fakeOptions('cut timed output'), manifest }, fakeWith(tools));
  assert.equal(report.verdict, 'PASS', report.reasons.join('\n'));
  assert.deepEqual(report.speed.runs[0].coldFrames, [84, 85]);
  assert.equal(report.speed.framesTimed, 1);
  assert.equal(report.speed.slowestFrame.frame, 86);
  assert.equal(report.speed.secondsPerFrame, report.speed.runs[0].times[2]);
}, 60_000);

test('a duplicated lit speed frame is a hard failure even when other frames vary; the known black tail may repeat', async () => {
  const manifest = path.join(root, 'lit duplicates.json');
  await fs.writeFile(manifest, JSON.stringify({ ...m, determinismFrames: [], speedRuns: [{ first: 84, count: 4 }, { first: 11744, count: 2 }] }));
  const changed1 = Buffer.from(lit), changed2 = Buffer.from(lit);
  changed1[0]++; changed2[0] += 2;
  const { tools } = fakeRenderer(({ frame }) => ({ frame, width: WIDTH, height: HEIGHT,
    data: frame >= 11744 ? black : frame === 85 ? changed1 : frame === 87 ? changed2 : lit }));
  const { report } = await runGate({ ...fakeOptions('stale lit gate'), manifest }, fakeWith(tools));
  assert.equal(report.verdict, 'FAIL');
  assert.deepEqual(report.hardReasons.map((s) => s.replace(/[a-f0-9]{64}/g, 'HASH')), [
    "f00086 speed run repeated f00084's raw SHA-256 HASH (stale drawing buffer or frozen picture).",
  ]);
  assert.equal(new Set(report.speed.runs[1].frameSha256).size, 1);
  assert.equal(report.captureAllowed, false);
}, 60_000);

test('identity failure erases a stale PASS before any Chrome or picture work', async () => {
  const { calls, tools } = fakeRenderer(() => assert.fail('must not draw'));
  tools.state = () => ({ ...identity, engine: digest(0) });
  const opts = fakeOptions('identity fail out');
  await fs.mkdir(opts.out, { recursive: true });
  await fs.writeFile(path.join(opts.out, 'report.json'), '{"verdict":"PASS"}');
  const { report } = await runGate(opts, fakeWith(tools));
  assert.match(report.reasons[0], /Checkout engine 0+ != 9+/);
  assert.deepEqual(calls, []);
  assert.equal(JSON.parse(await fs.readFile(path.join(opts.out, 'report.json'), 'utf8')).verdict, 'FAIL');
});
