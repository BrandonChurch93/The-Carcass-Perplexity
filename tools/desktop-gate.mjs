import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { ROOT } from './lib/paths.mjs';
import { state } from './lib/hash.mjs';
import { closeRenderer, configureRenderer, filmInfo, FLAGS, pageInfo, renderRaw, rendererGraphics, rendererState } from './lib/render.mjs';
import { isMain } from './lib/img.mjs';
import { backendOK } from './windows-preflight.mjs';
import { HEIGHT, WIDTH, picturesOf } from './desktop-reference.mjs';
import { checkInstalledChrome, desktopHardwareFlags, resolveChrome } from './lib/desktop-chrome.mjs';
import { COLD_FRAME_MS, WARM_FRAME_MS, coldFrameTracker, coldHeartbeat } from './lib/desktop-cold.mjs';
import { checkDesktopOrder } from './lib/desktop-order.mjs';
import { claimDesktopFolder } from './lib/desktop-lock.mjs';
import { captureDecision, determinismMetrics, frameComparison, need, readThresholds, thresholdsAt } from './lib/desktop-gate-metrics.mjs';
import { atomicText, frameName, PICTURE_NAMES, readReferencePictures, reportMarkdown, sha256, writePack, writeSheet } from './lib/desktop-gate-evidence.mjs';
import { BASE_PIECES, isMendHead, MEND_LIST, parseMendList, readMendReferences, readPlain, selectMendPieces, validateBasePieces } from './lib/desktop-mend.mjs';

export const MANIFEST_SCHEMA = 'the-carcass/desktop-manifest/v1';
export const REPORT_SCHEMA = 'the-carcass/desktop-gate/v1';
const FRAME_COUNT = 11861;
const BLACK_FRAME = 11744;
const HEARTBEAT_MS = 30_000;
const REQUIRED_UNITS = ['heart', 'ribs', 'breath', 'marsh', 'spine', 'eye', 'reveal', 'film'];
const USAGE = 'usage: node tools/desktop-gate.mjs --backend d3d11|vulkan [--out DIR] [--order-check] [--allow-installed-chrome]; rehearsal: --rehearsal [--manifest FILE] [--frames 4218,10027] [--out DIR] [--order-check]';
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const shaFormat = (v, length) => typeof v === 'string' && new RegExp(`^[0-9a-f]{${length}}$`).test(v);
const isFrame = (n) => Number.isSafeInteger(n) && n >= 0 && n < FRAME_COUNT;
const outRoot = (root) => path.join(root, 'out', 'work', 'desktop');
const defaultManifest = (root) => path.join(root, 'handoff', 'desktop', 'manifest.json');
const msg = (error) => String(error?.message ?? error).replace(/[\r\n]+/g, ' ').trim();

export function parseGateArgs(argv) {
  const values = {};
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    need(['--backend', '--out', '--rehearsal', '--frames', '--manifest', '--order-check', '--allow-installed-chrome', '--mend'].includes(flag), `Unknown option ${flag}. ${USAGE}`);
    const key = { '--order-check': 'orderCheck', '--allow-installed-chrome': 'allowInstalledChrome' }[flag] ?? flag.slice(2);
    need(!Object.hasOwn(values, key), `Repeated option ${flag}. ${USAGE}`);
    if (['--rehearsal', '--order-check', '--allow-installed-chrome', '--mend'].includes(flag)) { values[key] = true; continue; }
    const next = argv[++i];
    need(next && !next.startsWith('--'), `${flag} requires a value. ${USAGE}`);
    values[key] = next;
  }
  if (values.rehearsal) {
    values.backend ??= 'swiftshader';
    need(values.backend === 'swiftshader', 'Rehearsal only permits the SwiftShader backend.');
    if (values.frames) {
      const list = values.frames.split(',');
      need(list.every((x) => /^\d+$/.test(x) && isFrame(Number(x))), '--frames takes a comma-separated list of valid frame numbers.');
      values.frames = list.map(Number);
      need(new Set(values.frames).size === values.frames.length, '--frames cannot name the same frame twice.');
    }
  } else {
    need(values.backend === 'd3d11' || values.backend === 'vulkan', `Specify --backend d3d11 or vulkan. ${USAGE}`);
    need(!values.frames && !values.manifest, '--frames and --manifest are only available in rehearsal.');
  }
  need(!values.mend || (!values.rehearsal && values.backend === 'vulkan' && !values.allowInstalledChrome),
    'MEND requires the Vulkan hardware gate and pinned Chromium.');
  return values;
}

export function assertIdentity(got, want, where) {
  need(got?.engine === want.engine, `${where} engine ${got?.engine ?? 'missing'} != ${want.engine}`);
  const ids = Object.keys(want.units).sort();
  const found = Object.keys(got?.units ?? {}).sort();
  need(found.length === ids.length && found.every((id, i) => id === ids[i]),
    `${where} unit names ${found.join(', ') || 'missing'} != ${ids.join(', ')}`);
  for (const id of ids) need(got.units[id] === want.units[id], `${where} unit ${id} ${got.units[id]} != ${want.units[id]}`);
}

export function validateManifest(m, root = ROOT, { rehearsal = false } = {}) {
  need(m?.schema === MANIFEST_SCHEMA, `Expected manifest schema ${MANIFEST_SCHEMA}.`);
  need(shaFormat(m.identity?.engine, 16) && isObject(m.identity?.units) &&
    REQUIRED_UNITS.every((u) => shaFormat(m.identity.units[u], 16)) && Object.keys(m.identity.units).length === REQUIRED_UNITS.length,
  'Manifest picture identity must contain the engine and every unit as a 16-digit lowercase hash.');
  need(m.format === 'uhd' && m.tier === 'final' && m.width === WIDTH && m.height === HEIGHT && m.frameCount === FRAME_COUNT,
    `Manifest must declare uhd/final, ${WIDTH} x ${HEIGHT}, ${FRAME_COUNT} frames; got ${m.format}/${m.tier}, ${m.width} x ${m.height}, ${m.frameCount} frames.`);
  const ref = m.referenceDir;
  need(typeof ref === 'string' && ref.length > 0 && !path.isAbsolute(ref) && !/^[\/\\]|^[a-z]:/i.test(ref),
    'Manifest referenceDir must be relative to the checkout.');
  const dir = path.resolve(root, ref);
  const inside = path.relative(root, dir);
  need(inside && inside !== '..' && !inside.startsWith(`..${path.sep}`) && !path.isAbsolute(inside),
    `Manifest referenceDir is outside the checkout: ${ref}.`);
  need(Array.isArray(m.frames) && m.frames.length > 0, 'Manifest comparison frames are missing.');
  const ids = new Set();
  for (const f of m.frames) {
    need(isFrame(f?.frame) && (f.expect === 'black' || f.expect === 'lit') && !ids.has(f.frame),
      `Invalid or duplicate manifest comparison frame ${f?.frame ?? 'missing'}.`);
    ids.add(f.frame);
    need(isObject(f.files), `${frameName(f.frame)} has no reference file bindings.`);
    for (const name of PICTURE_NAMES) {
      const image = `${frameName(f.frame)}-${name}.png`;
      need(f.files[name]?.image === image && shaFormat(f.files[name]?.sha256, 64),
        `${frameName(f.frame)} must bind ${image} to a lowercase SHA-256.`);
    }
  }
  if (!rehearsal || ids.has(BLACK_FRAME)) {
    need(m.frames.some((f) => f.frame === BLACK_FRAME && f.expect === 'black'),
      `${frameName(BLACK_FRAME)} must be listed as expected black.`);
  }
  need(m.frames.some((f) => f.expect === 'lit'), 'Manifest must contain at least one lit comparison frame.');
  need(Array.isArray(m.determinismFrames) && (rehearsal || m.determinismFrames.length > 0) &&
    new Set(m.determinismFrames).size === m.determinismFrames.length && m.determinismFrames.every((n) => ids.has(n)),
  'Manifest determinismFrames must be unique members of the comparison frames.');
  need(Array.isArray(m.speedRuns) && m.speedRuns.length > 0 && m.speedRuns.every((r) => isFrame(r?.first) &&
    Number.isSafeInteger(r.count) && r.count >= 2 && isFrame(r.first + r.count - 1)),
  'Manifest speedRuns must have at least two consecutive in-bounds frames each.');
  return { ...m, referenceDir: dir, thresholds: readThresholds(m.thresholds, [...ids]) };
}

async function fileSHA(file) {
  const hash = createHash('sha256');
  for await (const piece of createReadStream(file)) hash.update(piece);
  return hash.digest('hex');
}

function gitCommit(root) {
  try {
    const r = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', timeout: 5000, windowsHide: true, shell: false });
    const text = r.stdout?.trim();
    return r.status === 0 && shaFormat(text, 40) ? text : null;
  } catch { return null; }
}

export function assertGraphics(gpu, backend, rehearsal) {
  const ok = rehearsal
    ? backend === 'swiftshader' && /\bSwiftShader\b/i.test(gpu?.renderer ?? '') && gpu?.captureWebgl2 === true
    : backendOK(gpu, backend);
  need(ok, `Expected ${rehearsal ? 'SwiftShader' : `RTX 5080 via ANGLE ${backend}`} with live WebGL2; got ${gpu?.renderer || 'no renderer'} (WebGL ${gpu?.webgl || 'unknown'}, capture WebGL2 ${gpu?.captureWebgl2 === true ? 'live' : 'not live'})`);
}

function gpuIdentity(gpu) {
  const devices = (gpu.devices ?? []).map(({ vendorId, deviceId, deviceString, driverVersion }) =>
    JSON.stringify([vendorId, deviceId, deviceString, driverVersion])).sort();
  return JSON.stringify([gpu.renderer, gpu.vendor, devices]);
}

export async function withDeadline(work, ms, label, { onHeartbeat, heartbeatMs = HEARTBEAT_MS } = {}) {
  let timeout, pulse;
  try {
    if (onHeartbeat) pulse = setInterval(onHeartbeat, heartbeatMs);
    return await Promise.race([
      Promise.resolve().then(work),
      new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error(`${label} timed out after ${ms / 1000} seconds.`)), ms); }),
    ]);
  } finally {
    clearTimeout(timeout);
    clearInterval(pulse);
  }
}

const actual = { state, renderRaw, closeRenderer, configureRenderer, filmInfo, rendererGraphics, rendererState, pageInfo };

async function dump(out, report, { commit = true } = {}) {
  // Write JSON last: if writing Markdown fails, a stale PASS is never left behind.
  await atomicText(path.join(out, 'REPORT.md'), `${reportMarkdown(report)}\n`);
  if (commit) await atomicText(path.join(out, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
}

export async function runGate(options, { root = ROOT, env = process.env, platform = process.platform,
  tools = actual, say = console.log, checkOrder = checkDesktopOrder } = {}) {
  const { backend } = options;
  const rehearsal = options.rehearsal === true;
  const out = options.out ? path.resolve(options.out) : path.join(outRoot(root), `gate-${backend}`);
  const report = {
    schema: REPORT_SCHEMA, verdict: 'FAIL', captureAllowed: false, held: ['Gate has started but did not finish.'],
    reasons: [], hardReasons: [], comparisonReasons: [], warnings: [], backend, rehearsal,
    chrome: { path: null, sha256: null, version: null, source: null }, gpu: null, identity: null, manifestSha256: null,
    frames: [], determinism: [], coldFrames: [], speed: null, slowestDraw: null, startedAt: new Date().toISOString(), endedAt: null,
  };
  const hardReasons = [], comparisonReasons = [];
  report.retries = { count: 0, events: [] };
  let site, pack, comparisons, release, configured = false, writable = false, cleanupTimedOut = false;
  try {
    await fs.mkdir(out, { recursive: true });
    release = await claimDesktopFolder(out, 'gate');
    // A killed or otherwise interrupted rerun must not leave an older PASS usable.
    await atomicText(path.join(out, 'report.json'), `${JSON.stringify({ ...report, reasons: ['Gate has started but did not finish.'] }, null, 2)}\n`);
    writable = true;
    need(rehearsal ? backend === 'swiftshader' : platform === 'win32' && (backend === 'd3d11' || backend === 'vulkan'),
      'Hardware gate requires native Windows with --backend d3d11 or vulkan; use --rehearsal on Linux.');
    need(rehearsal || (!options.manifest && !options.frames), 'Manifest and frame overrides are only available in rehearsal.');
    if (!rehearsal || options.orderCheck) await checkOrder({ root, say });
    const manifest = options.manifest ? path.resolve(options.manifest) : defaultManifest(root);
    const manifestBytes = await fs.readFile(manifest);
    report.manifestSha256 = sha256(manifestBytes);
    const m = validateManifest(JSON.parse(manifestBytes.toString('utf8').replace(/^\uFEFF/, '')), root, { rehearsal });
    report.thresholds = m.thresholds;
    comparisons = m.frames;
    const before = tools.state();
    report.identity = { ...before, commit: gitCommit(root) };
    assertIdentity(before, m.identity, 'Checkout');
    const namedMend = !rehearsal && report.identity.commit && isMendHead(root);
    need(!namedMend || options.mend, 'A named MEND order may only run the MEND gate.');
    const renewed = new Map();
    if (options.mend) {
      need(namedMend && backend === 'vulkan' && !options.allowInstalledChrome,
        'MEND requires the named order and the Vulkan gate with pinned Chromium.');
      const base = validateBasePieces(JSON.parse(readPlain(path.join(root, BASE_PIECES))));
      report.mend = parseMendList(readPlain(path.join(root, MEND_LIST)), base.length);
      for (const r of readMendReferences(m, selectMendPieces(report.mend, base), root)) renewed.set(r.frame, r);
    }
    const frames = options.frames ? m.frames.filter((f) => options.frames.includes(f.frame)) : m.frames;
    need(!options.frames || frames.length === options.frames.length, '--frames contains a frame not in the manifest.');
    const determinism = m.determinismFrames.filter((f) => frames.some((s) => s.frame === f));
    const selected = await resolveChrome({ env });
    checkInstalledChrome(selected, rehearsal, options.allowInstalledChrome, { env, platform });
    need(!options.mend || selected.source === 'pinned', 'MEND must use pinned Chromium, not a browser override.');
    const executablePath = selected.path;
    report.chrome.path = executablePath;
    report.chrome.source = selected.source;
    report.chrome.sha256 = await fileSHA(executablePath);
    if (!rehearsal && selected.source === 'installed') report.warnings.push('Installed Chrome may auto-update during capture. The capture will stop on any executable or version change; use a stable explicitly selected or pinned copy when available.');
    report.referenceBrowser = typeof m.referenceBrowser === 'string' ? m.referenceBrowser : m.referenceBrowser?.version ?? null;
    const flags = rehearsal ? FLAGS : desktopHardwareFlags(backend);
    report.flags = flags;
    await fs.mkdir(outRoot(root), { recursive: true });
    site = await fs.mkdtemp(path.join(outRoot(root), '.gate-site-'));
    const launch = { executablePath, headless: rehearsal, args: flags, noPrune: true,
      siteDir: path.join(site, 'picture-site'), startTimeoutMs: 60_000 };
    tools.configureRenderer({ ...launch, pictureOnly: true });
    configured = true;
    say(`desktop-gate: starting ${rehearsal ? 'headless rehearsal' : 'visible Chrome'} with ${backend} at ${executablePath}`);
    const runtime = await withDeadline(() => tools.rendererState(), 8 * 60_000, 'Chrome and picture-only site startup');
    need(typeof runtime.browser === 'string' && runtime.browser.length > 0, 'Running Chrome did not report its version.');
    report.chrome.version = runtime.browser;
    if (report.referenceBrowser && runtime.browser !== report.referenceBrowser) {
      report.warnings.push(`Running Chrome ${runtime.browser} (${selected.source}) differs from reference Chrome ${report.referenceBrowser}.`);
    }
    assertIdentity(runtime.built, m.identity, 'Built capture site');
    report.gpu = await withDeadline(() => tools.rendererGraphics(), 30_000, 'Graphics probe');
    assertGraphics(report.gpu, backend, rehearsal);
    const film = await withDeadline(() => tools.filmInfo(), 30_000, 'Film metadata');
    const coldTracker = coldFrameTracker(film.shots, (record) => report.coldFrames.push(record));
    const live = await withDeadline(() => tools.pageInfo(), 30_000, 'Live picture identity');
    assertIdentity(live, m.identity, 'Live capture page');
    need(film.frameCount === FRAME_COUNT && live.fps === 60,
      `Live film should be ${FRAME_COUNT} frames at 60 fps; got ${film.frameCount} frames at ${live.fps} fps.`);
    say(`desktop-gate: Chrome ${runtime.browser}; ${report.gpu.renderer}`);

    const checkGraphics = (gpu) => {
      assertGraphics(gpu, backend, rehearsal);
      need(gpuIdentity(gpu) === gpuIdentity(report.gpu),
        `Graphics changed during the gate: ${JSON.stringify(report.gpu)} -> ${JSON.stringify(gpu)}.`);
    };
    const reopen = async () => {
      await withDeadline(() => tools.closeRenderer({ strict: true }), 30_000, 'Chrome shutdown for retry');
      const retryChrome = await resolveChrome({ env });
      need(retryChrome.path === selected.path && retryChrome.source === selected.source && await fileSHA(retryChrome.path) === report.chrome.sha256,
        'Selected Chrome path, source or executable SHA-256 changed before the gate retry.');
      // The renderer exposes no raw fresh-page option. Reopen Chrome on the
      // already-built isolated, silent site: reusePinnedSiteOnly rejects a
      // missing, dirty or sound-bearing site, and does not rebuild it.
      tools.configureRenderer({ ...launch, reusePinnedSiteOnly: true });
      const now = await withDeadline(() => tools.rendererState(), 5 * 60_000, 'Chrome restart for retry');
      need(now.browser === runtime.browser, `Chrome changed during retry: ${now.browser} != ${runtime.browser}.`);
      assertIdentity(now.built, m.identity, 'Reopened capture site');
      checkGraphics(await withDeadline(() => tools.rendererGraphics(), 30_000, 'Graphics probe after retry restart'));
      coldTracker.reset();
    };

    let lastFrame = null;
    const draw = async (frame, purpose) => {
      const label = `${frameName(frame)} ${purpose}`;
      let r, elapsedSeconds, wasCold;
      for (let attempt = 1; attempt <= 3; attempt++) {
        const phase = coldTracker.begin(frame);
        const started = performance.now();
        if (attempt === 1 || phase.cold) say(`desktop-gate: ${label}${phase.cold ? ' (cold shaders; up to 15 minutes)' : ''}`);
        const stopPulse = coldHeartbeat(phase, started, 'GATE: HEARTBEAT', say);
        try {
          r = await withDeadline(() => tools.renderRaw({ frame, format: m.format, tier: m.tier, hold: true }),
            phase.cold ? COLD_FRAME_MS : WARM_FRAME_MS, label);
          elapsedSeconds = (performance.now() - started) / 1000;
          wasCold = phase.cold;
          coldTracker.finish(phase, elapsedSeconds, true, { purpose, attempt });
          break;
        } catch (error) {
          stopPulse();
          coldTracker.finish(phase, (performance.now() - started) / 1000, false, { purpose, attempt });
          const message = String(error?.message ?? error);
          // Wrong dimensions/length are a direct hard stop. Invalid alpha may
          // mean a transient lost framebuffer, which we measured in software;
          // never accept those bytes, but try two new capture pages first.
          if (message.startsWith('Raw RGBA rejected') && !/alpha \d+ at pixel \d+/i.test(message)) {
            throw new Error(`${label}: ${message}`);
          }
          const event = { frame, purpose, failedAttempt: attempt, error: message, elapsedSeconds: (performance.now() - started) / 1000 };
          report.retries.events.push(event);
          if (attempt === 3) throw new Error(`${label} failed after 3 attempts: ${message}`);
          report.retries.count++;
          say(`desktop-gate: ${label} attempt ${attempt} failed: ${msg(error)}; restarting a fresh page for attempt ${attempt + 1}`);
          try { await reopen(); }
          catch (restartError) { throw new Error(`${label} retry restart failed: ${msg(restartError)}; original draw error: ${message}`); }
        } finally { stopPulse(); }
      }
      need(r.frame === frame && r.width === m.width && r.height === m.height && r.data?.length === WIDTH * HEIGHT * 4,
        `${label} readback was frame ${r.frame}, ${r.width} x ${r.height}, ${r.data?.length} bytes; expected frame ${frame}, ${m.width} x ${m.height}, ${WIDTH * HEIGHT * 4} bytes.`);
      if (!report.slowestDraw || elapsedSeconds > report.slowestDraw.seconds) report.slowestDraw = { frame, purpose, seconds: elapsedSeconds, cold: wasCold };
      lastFrame = frame;
      return { ...r, elapsedSeconds, cold: wasCold };
    };
    const repeats = new Map(), fingerprints = new Map();
    for (const f of frames) {
      const reference = await readReferencePictures(m.referenceDir, f);
      const r = await draw(f.frame, 'comparison');
      const rawSha256 = sha256(r.data);
      if (determinism.includes(f.frame)) repeats.set(f.frame, { data: r.data, rawSha256 });
      const { pictures: desktop, upright } = await picturesOf(r.data);
      const fThresholds = thresholdsAt(m.thresholds, f.frame);
      const comparison = frameComparison({ frame: f.frame, expect: f.expect, actual: desktop, reference, upright, thresholds: fThresholds });
      const referenceShape = PICTURE_NAMES.map((name) => f.files[name].sha256).join(':');
      const earlier = fingerprints.get(rawSha256);
      if (f.expect === 'lit' && earlier && earlier.referenceShape !== referenceShape) {
        const why = `${frameName(f.frame)} repeated ${frameName(earlier.frame)}'s entire raw SHA-256 ${rawSha256} despite different reference pictures (frozen or wrong frame).`;
        comparison.reasons.unshift(why);
        comparison.hardReasons.unshift(why);
        comparison.pass = false;
      }
      if (f.expect === 'lit' && !earlier) fingerprints.set(rawSha256, { frame: f.frame, referenceShape });
      const shot = film.shots?.find((s) => f.frame >= s.first && f.frame <= s.last);
      const record = { frame: f.frame, expect: f.expect, shot: shot?.id ?? null, unit: shot?.unit ?? null,
        width: r.width, height: r.height, rawSha256, elapsedSeconds: r.elapsedSeconds, drawSeconds: r.seconds, ...comparison };
      if (renewed.has(f.frame)) record.mendReference = renewed.get(f.frame);
      report.frames.push(record);
      hardReasons.push(...comparison.hardReasons);
      comparisonReasons.push(...comparison.reasons.filter((reason) => !comparison.hardReasons.includes(reason)));
      record.evidence = await writeSheet(out, f.frame, desktop, reference);
    }

    for (const frame of determinism) {
      if (lastFrame === frame) {
        const other = frames.find((f) => f.frame !== frame)?.frame ?? (frame + 1 < FRAME_COUNT ? frame + 1 : frame - 1);
        await draw(other, 'determinism interleave');
      }
      const original = repeats.get(frame);
      const r = await draw(frame, 'determinism repeat');
      const rawSha256 = sha256(r.data);
      const same = original.rawSha256 === rawSha256;
      const values = same ? { pixelsDiffering: 0, shareDiffering: 0, pixelsOver8: 0, shareOver8: 0, meanAbsCode: 0, maxAbsCode: 0, reasons: [] }
        : determinismMetrics(r.data, original.data, thresholdsAt(m.thresholds, frame));
      report.determinism.push({ frame, firstSha256: original.rawSha256, repeatSha256: rawSha256, repeats: same, ...values });
      hardReasons.push(...values.reasons.map((reason) => `${frameName(frame)} ${reason}`));
      if (!same && !values.reasons.length) report.warnings.push(`${frameName(frame)} raw determinism hash changed: ${values.pixelsDiffering} pixels changed, maximum ${values.maxAbsCode} codes; within limits.`);
      repeats.delete(frame);
    }

    let sum = 0, framesTimed = 0, slowestFrame = null;
    const runs = [];
    for (const { first, count } of m.speedRuns) {
      let runSeconds = 0, runTimed = 0, slowest = null;
      const times = [], coldFrames = [], frameSha256 = [];
      const seenLit = new Map();
      for (let i = 0; i < count; i++) {
        const frame = first + i;
        const r = await draw(frame, `speed ${i + 1}/${count}${i === 0 ? ' (untimed warmup)' : ''}`);
        times.push(r.elapsedSeconds);
        const hash = sha256(r.data);
        const priorHash = frameSha256.at(-1);
        frameSha256.push(hash);
        if (frame < BLACK_FRAME) {
          const earlier = seenLit.get(hash);
          if (earlier !== undefined) hardReasons.push(`${frameName(frame)} speed run repeated ${frameName(earlier)}'s raw SHA-256 ${hash} (stale drawing buffer or frozen picture).`);
          else seenLit.set(hash, frame);
        } else if (frame === BLACK_FRAME && hash === priorHash) {
          hardReasons.push(`${frameName(frame)} first black frame repeated the preceding lit frame's raw SHA-256 ${hash} (stale drawing buffer or wrong cut).`);
        }
        if (r.cold) coldFrames.push(frame);
        if (i > 0 && !r.cold) {
          runSeconds += r.elapsedSeconds;
          runTimed++;
          if (!slowest || r.elapsedSeconds > slowest.seconds) slowest = { frame, seconds: r.elapsedSeconds };
          if (!slowestFrame || r.elapsedSeconds > slowestFrame.seconds) slowestFrame = { frame, seconds: r.elapsedSeconds };
        }
      }
      runs.push({ first, count, firstFrameSeconds: times[0], framesTimed: runTimed,
        secondsPerFrame: runTimed ? runSeconds / runTimed : null, slowestFrame: slowest, varying: new Set(frameSha256).size > 1, times, coldFrames, frameSha256 });
      sum += runSeconds;
      framesTimed += runTimed;
    }
    need(framesTimed > 0, 'No warm consecutive frames were measured in the speed runs.');
    const secondsPerFrame = sum / framesTimed;
    report.speed = { secondsPerFrame, framesTimed, estimateHours: secondsPerFrame * FRAME_COUNT / 3600, filmFrames: FRAME_COUNT, slowestFrame, runs };
    const lastGPU = await withDeadline(() => tools.rendererGraphics(), 30_000, 'Final graphics probe');
    checkGraphics(lastGPU);
    const afterChrome = await fileSHA(executablePath);
    need(afterChrome === report.chrome.sha256, `Chrome changed during the gate: SHA-256 ${afterChrome} != ${report.chrome.sha256}`);
    need(await fileSHA(manifest) === report.manifestSha256, 'The gate manifest changed during measurement. Run the gate again.');
    assertIdentity(tools.state(), m.identity, 'Final checkout');
    report.verdict = hardReasons.length ? 'FAIL' : comparisonReasons.length ? 'LOOK' : 'PASS';
  } catch (error) {
    hardReasons.push(String(error?.message ?? error).trim() || 'Unknown gate failure.');
  } finally {
    if (configured) {
      try { await withDeadline(() => tools.closeRenderer({ strict: true }), 30_000, 'Chrome shutdown'); }
      catch (error) {
        cleanupTimedOut = msg(error).includes('timed out');
        hardReasons.push(msg(error));
        report.verdict = 'FAIL';
      }
    }
    if (site && !cleanupTimedOut) {
      try { await fs.rm(site, { recursive: true, force: true, maxRetries: 4, retryDelay: 250 }); }
      catch (error) { report.warnings.push(`Could not remove this run's temporary picture-only site ${site}: ${msg(error)}`); }
    }
    report.endedAt = new Date().toISOString();
    report.hardReasons = hardReasons;
    report.comparisonReasons = comparisonReasons;
    report.reasons = [...hardReasons, ...comparisonReasons];
    Object.assign(report, captureDecision(report, report.thresholds, comparisons));
    if (report.slowestDraw) say(`desktop-gate: slowest successful draw/readback ${frameName(report.slowestDraw.frame)} ${report.slowestDraw.purpose}: ${report.slowestDraw.seconds.toFixed(3)} s${report.slowestDraw.cold ? ' (cold)' : ''}`);
    if (writable) {
      try {
        await dump(out, report, { commit: false });
        pack = await writePack(out, report);
        await atomicText(path.join(out, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
        say(`desktop-gate: report pack ${pack.path} (${pack.totalBytes} bytes, ${pack.fileCount} files)`);
      }
      catch (error) {
        report.verdict = 'FAIL';
        hardReasons.push(`Could not write gate evidence in ${out}: ${msg(error)}`);
        report.reasons = [...hardReasons, ...comparisonReasons];
        Object.assign(report, captureDecision(report));
        try { await dump(out, report); } catch { /* the in-progress FAIL remains if possible */ }
      }
    }
    await release?.();
  }
  return { report, out, pack, cleanupTimedOut };
}

export function verdictLine(report) {
  if (report.verdict === 'FAIL') return `GATE: FAIL ${msg(report.reasons[0] ?? 'Unknown gate failure.')}`;
  const result = `GATE: ${report.verdict} backend=${report.backend} secondsPerFrame=${report.speed.secondsPerFrame.toFixed(6)} estimateHours=${report.speed.estimateHours.toFixed(4)}`;
  return report.verdict === 'LOOK' ? `${result} capture=${report.captureAllowed ? 'allowed' : 'held'} frames=${report.frames.filter((f) => !f.pass).map((f) => f.frame).join(',')}` : result;
}

export const gateExitCode = (verdict) => verdict === 'PASS' ? 0 : verdict === 'LOOK' ? 2 : 1;

if (isMain(import.meta)) {
  console.log(`desktop-gate: nodePid=${process.pid}`);
  let result;
  try { result = await runGate(parseGateArgs(process.argv.slice(2))); }
  catch (error) { result = { report: { verdict: 'FAIL', reasons: [msg(error)] } }; }
  const { report } = result;
  process.exitCode = gateExitCode(report.verdict);
  await new Promise((resolve) => process.stdout.write(`${verdictLine(report)}\n`, resolve));
  if (result.cleanupTimedOut) process.exit(1);
}
