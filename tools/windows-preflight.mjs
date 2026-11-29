import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import sharp from 'sharp';
import * as core from './lib/film-core.mjs';
import { state } from './lib/hash.mjs';
import { config, ROOT } from './lib/paths.mjs';
import { closeRenderer, configureRenderer, filmInfo, freeGb, pageInfo, renderRaw, rendererGraphics, rendererState } from './lib/render.mjs';
import { isMain } from './lib/img.mjs';

const WIDTH = 3840;
const HEIGHT = 2160;
const COUNT = 11861;
const SENTINELS = new Map([[84, 'ribs-01'], [4218, 'heart-05'], [5253, 'breath-04'], [6158, 'marsh-03'],
  [7875, 'spine-05'], [9504, 'eye-05'], [10027, 'reveal-01'], [11743, 'reveal-01'], [11744, 'reveal-02']]);
const SCHEMA = 'the-carcass/windows-preflight/v1';
const sha = (b) => createHash('sha256').update(b).digest('hex');
const digest = (s) => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
const gitId = (s) => typeof s === 'string' && /^[a-f0-9]{40}$/.test(s);
const need = (ok, why) => { if (!ok) throw new Error(why); };

export function signalAboveBlack(rgb) {
  let count = 0;
  for (let i = 0; i < rgb.length; i += 3) {
    if (rgb[i] > 8 || rgb[i + 1] > 8 || rgb[i + 2] > 8) count++;
  }
  return count;
}

function git(...argv) {
  const r = spawnSync('git', argv, { cwd: ROOT, encoding: 'utf8' });
  need(r.status === 0 && !r.error, `Git could not confirm checkout state: ${r.error?.message ?? r.stderr?.trim()}`);
  return r.stdout.trim();
}

export function backendOK(gpu, backend) {
  const renderer = gpu?.renderer ?? '';
  const api = backend === 'd3d11' ? /\b(?:D3D11|Direct3D11)\b/i : backend === 'vulkan' ? /\bVulkan\b/i : /$a/;
  const otherApi = backend === 'd3d11' ? /\bVulkan\b/i : /\b(?:D3D11|Direct3D11)\b/i;
  return /^ANGLE\s*\(\s*NVIDIA\b/i.test(renderer) && /\bRTX\s+5080\b/i.test(renderer) &&
    !/SwiftShader|llvmpipe|software rasterizer|Microsoft Basic|\bWARP\b|Laptop GPU|D3D11on12/i.test(renderer) &&
    api.test(renderer) && !otherApi.test(renderer) &&
    /^enabled(?:_on|_force_on)?$/i.test(gpu?.webgl ?? '') && gpu?.captureWebgl2 === true;
}

export function compareRgb(actual, expected, width, height) {
  need(actual.length === expected.length && actual.length === width * height * 3, 'Reference raster length mismatch.');
  const tiles = Array.from({ length: 16 }, () => [0, 0]);
  const channels = [0, 0, 0];
  let sum = 0;
  let signed = 0;
  let peak = 0;
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const t = tiles[Math.floor(y * 4 / height) * 4 + Math.floor(x * 4 / width)];
      for (let c = 0; c < 3; c++, i++) {
        const d = actual[i] - expected[i];
        signed += d;
        channels[c] += d;
        sum += d * d;
        t[0] += d * d;
        t[1]++;
        peak = Math.max(peak, actual[i]);
      }
    }
  }
  const psnr = (s, n) => s === 0 ? 99 : 10 * Math.log10(255 ** 2 * n / s);
  return {
    psnr: psnr(sum, actual.length),
    minTilePsnr: Math.min(...tiles.filter(([, n]) => n).map(([s, n]) => psnr(s, n))),
    meanSignedCode: signed / actual.length,
    meanSignedCodeByChannel: channels.map((v) => v / (width * height)),
    peakCode: peak,
  };
}

function pinnedManifest(file, approvedSha) {
  need(digest(approvedSha), 'Supply a separately approved reference manifest SHA-256.');
  const bytes = fs.readFileSync(file);
  need(sha(bytes) === approvedSha, 'Reference manifest SHA-256 does not match the supplied approval.');
  const m = JSON.parse(bytes);
  need(m?.schema === SCHEMA && gitId(m.checkout) && gitId(m.picture) && m.built?.engine && m.built?.units,
    'Wrong checkout, picture pin or reference manifest schema.');
  need(digest(m.browser?.executableSha256) && typeof m.browser?.version === 'string' &&
    /^\d+\.\d+\.\d+\.\d+$/.test(m.browser.version), 'The manifest must pin the approved Windows Chrome executable and version.');
  need(Number.isFinite(m.minFreeGb) && m.minFreeGb >= config().sandbox.minFreeDiskGb, 'Reference manifest has no approved SSD floor.');
  need(Array.isArray(m.frames) && m.frames.length === SENTINELS.size &&
    new Set(m.frames.map((x) => x.frame)).size === m.frames.length &&
    m.frames.every((x) => SENTINELS.get(x.frame) === x.shot && (x.black === true) === (x.frame === 11744)),
  'Reference manifest must include all nine exact sentinels in their shots, with only f11744 marked black.');
  for (const x of m.frames) {
    need(Number.isSafeInteger(x.frame) && x.frame >= 0 && x.frame < COUNT && typeof x.shot === 'string' &&
      Array.isArray(x.comparisons) && x.comparisons.length >= 1 && x.comparisons.length <= 4 &&
      x.comparisons.some((c) => c.bounds === undefined),
    'Malformed sentinel or missing whole-frame check.');
    need(x.frame !== 11743 || x.comparisons.some((c) => c.bounds), 'Approve a native body crop as a last-lit witness.');
    for (const c of x.comparisons) {
      need(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}\.png$/.test(c.image) && digest(c.sha256) &&
        Number.isFinite(c.minPsnr) && c.minPsnr >= 20 && c.minPsnr <= 99 &&
        Number.isFinite(c.minTilePsnr) && c.minTilePsnr >= 15 && c.minTilePsnr <= c.minPsnr &&
        Number.isFinite(c.maxAbsBias) && c.maxAbsBias >= 0 && c.maxAbsBias <= 6,
      `Invalid approved threshold or PNG binding for f${x.frame}.`);
      if (c.bounds !== undefined) {
        const { left, top, width, height } = c.bounds;
        need([left, top, width, height].every(Number.isSafeInteger) && left >= 0 && top >= 0 && width >= 1 && height >= 1 &&
          left + width <= WIDTH && top + height <= HEIGHT, `Invalid native crop for f${x.frame}.`);
      }
    }
  }
  return m;
}

async function refFor(folder, c) {
  const bytes = fs.readFileSync(path.join(folder, c.image));
  need(sha(bytes) === c.sha256, `Wrong approved reference bytes: ${c.image}.`);
  const { data, info } = await sharp(bytes).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  need(info.channels === 3 && (c.bounds
    ? info.width === c.bounds.width && info.height === c.bounds.height
    : info.width === 960 && info.height === 540), `Wrong approved PNG shape: ${c.image}.`);
  return { data, ...info };
}

function compareBuild(actual, wanted) {
  const ids = Object.keys(wanted.units).sort();
  return actual.engine === wanted.engine && ids.join() === Object.keys(actual.units).sort().join() &&
    ids.every((id) => actual.units[id] === wanted.units[id]);
}

async function underDeadline(p, label, ms = 180000) {
  let timer;
  try {
    return await Promise.race([p, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label} timed out. Stop and retain the test report.`)), ms);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

export async function runPreflight({ backend, manifest, proofSha, output }) {
  need(process.platform === 'win32' && process.arch === 'x64', 'This test is specifically for the Windows x64 desktop.');
  need(backend === 'd3d11' || backend === 'vulkan', 'Specify exactly d3d11 or vulkan.');
  need(path.isAbsolute(manifest) && path.isAbsolute(output), 'Supply absolute manifest and vacant output paths.');
  const m = pinnedManifest(manifest, proofSha);
  need(git('rev-parse', 'HEAD') === m.checkout && git('rev-parse', '--abbrev-ref', 'HEAD') === 'HEAD' &&
    !git('status', '--porcelain', '--untracked-files=normal'),
    'Wrong or dirty detached checkout. Do not switch an active render.');
  git('merge-base', '--is-ancestor', m.picture, m.checkout);
  need(compareBuild(state(), m.built), 'Local picture bytes do not match the approved engine and units.');
  const requestedBrowser = process.env.CARCASS_BROWSER;
  need(requestedBrowser && path.isAbsolute(requestedBrowser) && fs.statSync(requestedBrowser, { throwIfNoEntry: false })?.isFile(),
    'Set CARCASS_BROWSER to the exact Chrome executable used for this test.');
  const executablePath = fs.realpathSync.native(requestedBrowser);
  const executableSha256 = sha(fs.readFileSync(executablePath));
  need(executableSha256 === m.browser.executableSha256, 'The Windows Chrome executable SHA does not match approval.');
  need(fs.statSync(path.dirname(output), { throwIfNoEntry: false })?.isDirectory() && !fs.existsSync(output),
    'Use a vacant output directory with an existing parent; no older report will be overwritten.');
  const diskPaths = [ROOT, path.dirname(output), os.tmpdir()].map((p) => fs.realpathSync.native(p));
  need(diskPaths.every((p) => /^[A-Za-z]:[\\/]/.test(p)), 'Checkout, output and browser profile must use local drive paths.');
  const free = () => diskPaths.map((p) => freeGb(p));
  need(free().every((n) => n >= m.minFreeGb), 'Checkout, output or browser profile free bytes are below the approved test floor.');
  const references = await Promise.all(m.frames.map((s) => Promise.all(s.comparisons.map((c) => refFor(path.dirname(manifest), c)))));
  const lastLitRefs = references[m.frames.findIndex((f) => f.frame === 11743)];
  need(lastLitRefs.every((r) => signalAboveBlack(r.data) >= r.width * r.height / 20),
    'An approved last-lit reference has too little visible picture to witness the fade.');
  const flags = [...core.LOCAL_FLAGS, '--use-gl=angle', `--use-angle=${backend}`];
  fs.mkdirSync(output);
  configureRenderer({ executablePath, headless: false, args: flags, noPrune: true, pictureOnly: true,
    siteDir: path.join(output, 'capture-site'), startTimeoutMs: 45000 });
  const report = { schema: SCHEMA, approvedManifestSha256: proofSha, checkout: m.checkout, picture: m.picture, backend, flags,
    node: process.version, executablePath, executableSha256,
    startedUtc: new Date().toISOString(), frames: [], status: 'STOP', diskRoles: ['checkout', 'outputs', 'browser-temp'] };
  try {
    const f = await underDeadline(filmInfo(), 'Renderer startup', 240000);
    const renderer = await rendererState();
    const gpu = await underDeadline(rendererGraphics(), 'Hardware probe', 20000);
    const live = await underDeadline(pageInfo(), 'Live picture identity', 20000);
    const cfg = config();
    const initial = free();
    Object.assign(report, { renderer, gpu, live, startFreeGb: initial[1], startFreeGbByRole: initial });
    need(compareBuild(renderer.built, m.built) && compareBuild(live, m.built) && f.frameCount === COUNT && live.fps === 60 &&
      cfg.formats.master.id === 'uhd' && cfg.formats.master.width === WIDTH && cfg.formats.master.height === HEIGHT &&
      cfg.tiers.final.samplesPerFrame === 4 && renderer.browser === m.browser.version, 'Wrong live picture identity, Chrome version or timeline.');
    need(backendOK(gpu, backend), 'Actual WebGL 2 renderer is not the required RTX 5080 / requested ANGLE backend.');
    need(gpu.devices.some((d) => d.vendorId === 0x10de && d.deviceId > 0 && d.driverVersion),
      'The compatible NVIDIA hardware driver was not reported.');
    for (const s of m.frames)
      need(f.shots.some((shot) => shot.id === s.shot && shot.first <= s.frame && s.frame <= shot.last),
        `f${s.frame} is outside its approved shot.`);
    for (const [i, s] of m.frames.entries()) {
      need(free().every((n) => n >= m.minFreeGb), 'Checkout, output or browser profile free bytes fell below the approved test floor.');
      const t = performance.now();
      // This fresh site is independent of the regular shared render work tree.
      const r = await underDeadline(renderRaw({ frame: s.frame, tier: 'final', format: 'uhd', hold: true }), `f${s.frame}`);
      need(r.frame === s.frame && r.width === WIDTH && r.height === HEIGHT, 'Wrong guarded readback identity.');
      const elapsedSeconds = (performance.now() - t) / 1000;
      const upright = await sharp(r.data, { raw: { width: WIDTH, height: HEIGHT, channels: 4 } })
        .flip().removeAlpha().raw().toBuffer();
      const got = () => sharp(upright, { raw: { width: WIDTH, height: HEIGHT, channels: 3 } });
      const observations = [];
      for (const [k, c] of s.comparisons.entries()) {
        const ref = references[i][k];
        const raster = c.bounds ? got().extract(c.bounds) : got().resize(960, 540, { kernel: 'lanczos3' });
        const seen = await raster.clone().raw().toBuffer();
        const outputFile = `f${s.frame}-${k}-pc.png`;
        const png = await raster.png().toBuffer();
        fs.writeFileSync(path.join(output, outputFile), png, { flag: 'wx' });
        const values = compareRgb(seen, ref.data, ref.width, ref.height);
        observations.push({ image: c.image, outputFile, outputSha256: sha(png), ...values, pass: values.psnr >= c.minPsnr &&
          values.minTilePsnr >= c.minTilePsnr && values.meanSignedCodeByChannel.every((n) => Math.abs(n) <= c.maxAbsBias) &&
          (!s.black || (values.peakCode <= 3 && upright.every((v) => v <= 3))) &&
          (s.frame !== 11743 || signalAboveBlack(seen) >= signalAboveBlack(ref.data) / 2) });
      }
      report.frames.push({ frame: s.frame, shot: s.shot, guardedRawSha256: sha(r.data), elapsedSeconds, drawSeconds: r.seconds, observations });
    }
    const finalGpu = await underDeadline(rendererGraphics(), 'Final hardware probe', 20000);
    need(backendOK(finalGpu, backend) && JSON.stringify(finalGpu) === JSON.stringify(gpu) &&
      sha(fs.readFileSync(executablePath)) === executableSha256, 'The capture backend, driver or Chrome bytes changed during the test.');
    report.status = report.frames.every((f) => f.observations.every((o) => o.pass)) ? 'CHECKS_PASS_REVIEW_REQUIRED' : 'LOOK';
  } catch (error) {
    report.error = String(error.message);
  } finally {
    report.finishedUtc = new Date().toISOString();
    try {
      await underDeadline(closeRenderer({ strict: true }), 'Renderer cleanup', 60000);
    } catch (error) {
      report.status = 'STOP';
      report.cleanupError = String(error.message);
      report.error ??= report.cleanupError;
    }
    try {
      report.endFreeGbByRole = free();
      report.endFreeGb = report.endFreeGbByRole[1];
      if (!report.endFreeGbByRole.every((n) => n >= m.minFreeGb)) {
        report.status = 'STOP';
        report.error ??= 'Final disk check below the approved test floor.';
      }
    } catch {
      report.endFreeGb = null;
      report.status = 'STOP';
      report.error ??= 'Final disk check unavailable.';
    }
    fs.writeFileSync(path.join(output, 'report.json'), `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx' });
  }
  return report;
}

if (isMain(import.meta)) {
  try {
    const [backend, manifest, proofSha, output, ...rest] = process.argv.slice(2);
    need(backend && manifest && proofSha && output && !rest.length,
      'Usage: node tools/windows-preflight.mjs d3d11|vulkan ABS_MANIFEST SHA256 ABS_NEW_REPORT_DIR');
    const report = await runPreflight({ backend, manifest, proofSha, output });
    console.log(report.error ?? `${report.frames.length} fresh native pictures checked on ${report.backend}.`);
    console.log(`VERDICT: ${report.status}. This program never starts a full render.`);
    if (report.status !== 'CHECKS_PASS_REVIEW_REQUIRED') process.exitCode = report.status === 'LOOK' ? 2 : 1;
  } catch (error) {
    console.error(`VERDICT: STOP. ${error.message}`);
    process.exitCode = 1;
  }
}
