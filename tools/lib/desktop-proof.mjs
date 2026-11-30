import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { chunkName, sameBuild } from './film-core.mjs';
import { backendOK } from '../windows-preflight.mjs';
import { captureDecision, readThresholds } from './desktop-gate-metrics.mjs';

export const MANIFEST = 'the-carcass/desktop-manifest/v1';
export const GATE = 'the-carcass/desktop-gate/v1';
export const RUN = 'the-carcass/desktop-capture-run/v1';
export const INVENTORY = 'the-carcass/desktop-inventory/v1';
export const REPORT = 'the-carcass/desktop-capture/v1';
export const PROGRESS = 'the-carcass/desktop-progress/v1';
export const PRODUCTION = { format: 'uhd', tier: 'final', rate: 60, width: 3840, height: 2160, frameCount: 11861 };
export const sha256Pattern = /^[a-f0-9]{64}$/;
export const need = (ok, why) => { if (!ok) throw new Error(why); };
export const singleLine = (e) => String(e?.message ?? e).split(/\r?\n/).map((s) => s.trim()).filter(Boolean).join(' ').slice(0, 1800);
const now = () => new Date().toISOString();

export async function sha256File(file) {
  const hash = createHash('sha256');
  for await (const bytes of fs.createReadStream(file, { highWaterMark: 1 << 20 })) hash.update(bytes);
  return hash.digest('hex');
}

export function regularFile(file) {
  const stat = fs.lstatSync(file);
  need(stat.isFile() && !stat.isSymbolicLink(), `Not a regular file: ${file}`);
  return stat;
}

export function safeDir(dir) {
  const stat = fs.lstatSync(dir);
  need(stat.isDirectory() && !stat.isSymbolicLink(), `Not a regular directory: ${dir}`);
  return dir;
}

// Rename within the same directory so that a process killed during write leaves
// either the previous complete JSON or the next one, not a partly written file.
export async function atomicJson(file, value) {
  const tmp = `${file}.part-${process.pid}-${randomUUID()}`;
  try {
    const handle = await fs.promises.open(tmp, 'wx');
    try {
      await handle.writeFile(`${JSON.stringify(value, null, 2)}\n`);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await replaceFile(tmp, file);
  } finally {
    // Gone already after a good rename. After a failure, a reader or antivirus
    // may still hold it: retry for a bounded time, never mask the first error.
    await removeBestEffort(tmp);
  }
}

async function retrySharing(operation, pause) {
  // Windows readers/AV can briefly hold an incompatible sharing mode.
  for (let n = 0;; n++) {
    try { return await operation(); }
    catch (e) {
      if (n >= 39 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      await pause(Math.min(1000, 50 * (n + 1)));
    }
  }
}

export function replaceFile(from, to, { rename = fs.promises.rename, pause = sleep } = {}) {
  return retrySharing(() => rename(from, to), pause);
}

export function removeWithRetry(file, { remove = fs.promises.rm, pause = sleep, recursive = false } = {}) {
  // Node's rm maxRetries does nothing for non-recursive operations.
  return retrySharing(() => remove(file, { force: true, recursive }), pause);
}

export async function removeBestEffort(file, options) {
  await removeWithRetry(file, options).catch(() => {});
}

export function withDeadline(label, ms, work, { signal, timeoutError } = {}) {
  if (signal?.aborted) return Promise.reject(signal.reason);
  let timer;
  let abort;
  const interrupt = new Promise((_, reject) => {
    timer = setTimeout(() => reject(timeoutError?.() ?? new Error(`${label} timed out after ${ms / 1000} s.`)), ms);
    abort = () => reject(signal.reason);
    signal?.addEventListener('abort', abort, { once: true });
  });
  return Promise.race([interrupt, Promise.resolve().then(work)]).finally(() => {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  });
}

// Always await real child closure before the caller removes a temporary file.
// A `close` result is a value, not a rejected promise that could go unobserved.
export function childProcess(program, argv, { pipeInput = false, stdout = 'pipe' } = {}) {
  const child = spawn(program, argv, { stdio: [pipeInput ? 'pipe' : 'ignore', stdout, 'pipe'], windowsHide: true, shell: false });
  const result = { error: null, stdinError: null, code: null, signal: null, exited: false, stdout: '', stderr: '' };
  child.once('error', (e) => { result.error = e; });
  child.stdin?.on('error', (e) => { result.stdinError = e; });
  child.stderr.on('data', (b) => { result.stderr = (result.stderr + b.toString()).slice(-65536); });
  child.stdout?.on('data', (b) => { result.stdout = (result.stdout + b.toString()).slice(-65536); });
  const closed = new Promise((resolve) => child.once('close', (code, signal) => {
    Object.assign(result, { code, signal, exited: true });
    resolve(result);
  }));
  return { child, result, closed };
}

export function childError(label, result) {
  return new Error(`${label}: ${result.error?.message ?? (result.stderr.trim() || result.stdinError?.message || result.signal || `exit ${result.code}`)}`,
    { cause: result.error ?? result.stdinError ?? undefined });
}

export async function stopChild(p, label) {
  if (p.result.exited) return;
  p.child.stdin?.destroy();
  p.child.kill('SIGKILL');
  await withDeadline(`${label} cleanup`, 30000, () => p.closed);
}

export async function execMedia(program, argv, { ms = 4 * 60 * 1000, signal } = {}) {
  if (signal?.aborted) throw signal.reason;
  const p = childProcess(program, argv);
  try {
    const result = await withDeadline(program, ms, () => p.closed, { signal });
    if (result.error || result.code !== 0) throw childError(program, result);
    return result;
  } finally {
    await stopChild(p, program);
  }
}

export async function mediaVersions(signal) {
  const versions = {};
  for (const app of ['ffmpeg', 'ffprobe']) {
    const { stdout } = await execMedia(app, ['-version'], { ms: 15000, signal });
    versions[app] = stdout.trim().split(/\r?\n/)[0];
    need(versions[app]?.startsWith(`${app} version `), `No ${app} version was reported.`);
  }
  const { stdout } = await execMedia('ffmpeg', ['-hide_banner', '-h', 'encoder=libx264'], { ms: 15000, signal });
  need(/^Encoder libx264\s/m.test(stdout), 'ffmpeg on PATH does not have libx264.');
  return versions;
}

export async function ffprobeChunk(file, spec, signal) {
  const { stdout, stderr } = await execMedia('ffprobe', [
    '-v', 'error', '-count_frames', '-show_entries',
    'stream=codec_type,codec_name,nb_read_frames,width,height,pix_fmt,color_space,color_transfer,color_primaries,color_range,avg_frame_rate',
    '-of', 'json', file,
  ], { signal });
  need(!stderr.trim(), `ffprobe reported a decode error in ${path.basename(file)}: ${singleLine(stderr)}`);
  const { streams } = JSON.parse(stdout);
  const video = streams?.[0];
  need(streams?.length === 1 && video?.codec_type === 'video' && video.codec_name === 'h264', `${path.basename(file)} is not silent H.264 video.`);
  need(video.width === spec.width && video.height === spec.height && video.pix_fmt === 'yuv420p', `${path.basename(file)} has the wrong frame shape or pixel format.`);
  // Some FFmpeg/libx264 builds preserve the matrix and range but omit stock
  // `-color_primaries`/`-color_trc` values when the raw pipeline does not tag
  // input frames. Accept omission, not a different explicit tag. Do not change
  // the stock encoder flags/colour conversion merely to satisfy the probe.
  const bt709OrUnspecified = (x) => x === undefined || x === 'unknown' || x === 'bt709';
  need(video.color_space === 'bt709' && bt709OrUnspecified(video.color_transfer) && bt709OrUnspecified(video.color_primaries) &&
    video.color_range === 'tv', `${path.basename(file)} has the wrong colour tags.`);
  const [num, den] = String(video.avg_frame_rate).split('/').map(Number);
  // A broken file can retain its nominal rate even when it decodes fewer frames.
  // Read the counted frames explicitly, never nb_frames or duration * fps.
  need(num / den === spec.rate, `${path.basename(file)} has the wrong frame rate (${video.avg_frame_rate}).`);
  const count = Number(video.nb_read_frames);
  need(Number.isSafeInteger(count) && count >= 1, `ffprobe returned no counted frames for ${path.basename(file)}.`);
  return count;
}

export function validateGate(gate, manifest, fresh, rehearsal, manifestSha256) {
  need(gate?.schema === GATE, 'Unrecognized desktop gate report schema.');
  need(['PASS', 'LOOK'].includes(gate.verdict), `Gate is not PASS or an eligible LOOK${gate.reasons?.[0] ? `: ${gate.reasons[0]}` : '.'}`);
  need(manifest?.schema === MANIFEST && ['format', 'tier', 'width', 'height', 'frameCount']
    .every((k) => manifest[k] === PRODUCTION[k]), 'The desktop manifest does not authorize the locked 3840 x 2160 final film.');
  need(sha256Pattern.test(manifestSha256 ?? '') && gate.manifestSha256 === manifestSha256,
    'The current manifest SHA-256 does not match the gate. Run the gate again with the current manifest.');
  if (gate.verdict === 'LOOK') {
    const frames = Array.isArray(manifest.frames) ? manifest.frames : [];
    const decision = captureDecision(gate, readThresholds(manifest.thresholds, frames.map((f) => f.frame)), frames);
    need(gate.captureAllowed === true && decision.captureAllowed,
      `gate LOOK is held for the Builder: ${decision.held[0] ?? gate.held?.[0] ?? 'The gate did not authorize provisional capture.'}`);
  }
  need(/^[a-f0-9]{16}$/.test(manifest.identity?.engine ?? '') && manifest.identity?.units &&
    sameBuild(gate.identity, manifest.identity), 'Gate engine or unit hashes do not match the desktop manifest.');
  need(sameBuild(fresh, manifest.identity), 'The fresh checkout engine or unit hashes do not match the desktop manifest. Check the approved checkout and Git line endings (core.autocrlf=false).');
  need((rehearsal ? ['swiftshader'] : ['d3d11', 'vulkan']).includes(gate.backend), `Gate backend ${gate.backend} is not authorized for this mode.`);
  need(gate.rehearsal === rehearsal, 'The rehearsal mode in the gate does not match this capture.');
  need(typeof gate.chrome?.path === 'string' && path.isAbsolute(gate.chrome.path) && sha256Pattern.test(gate.chrome.sha256 ?? '') &&
    /^\d+\.\d+\.\d+\.\d+$/.test(gate.chrome.version ?? '') && ['env', 'pinned', 'installed'].includes(gate.chrome.source),
    'The gate report must bind an absolute Chrome path, SHA-256, version and selection source.');
  need(gate.gpu?.captureWebgl2 === true && Array.isArray(gate.gpu.devices) &&
    (rehearsal ? /\bSwiftShader\b/i.test(gate.gpu.renderer ?? '') : backendOK(gate.gpu, gate.backend)),
    'The gate does not bind live WebGL2 on the expected backend.');
  need(Number.isFinite(gate.speed?.secondsPerFrame) && gate.speed.secondsPerFrame > 0 &&
    Number.isFinite(gate.speed.estimateHours) && gate.speed.estimateHours > 0 &&
    Number.isSafeInteger(gate.speed.framesTimed) && gate.speed.framesTimed > 0 && gate.speed.filmFrames === PRODUCTION.frameCount,
    'The gate is missing valid measured seconds per frame and film estimate.');
  return { gateVerdict: gate.verdict, provisional: gate.verdict === 'LOOK' };
}

export function validateSpan(chunks, { first, last, framesTotal, format, tier, rate }, { complete = false } = {}) {
  need(Number.isSafeInteger(first) && Number.isSafeInteger(last) && first >= 0 && last >= first && framesTotal === last - first + 1,
    'Invalid capture span.');
  need(Array.isArray(chunks), 'No chunk list in the inventory.');
  let at = first;
  for (const [index, c] of chunks.entries()) {
    need(c.index === index && c.first === at && Number.isSafeInteger(c.last) && c.last >= c.first && c.last <= last &&
      c.frames === c.last - c.first + 1, `Chunk ${index} has a gap, overlap, or wrong frame bounds at f${at}.`);
    if (c.file !== undefined) need(c.file === `chunks/${chunkName({ format, tier, rate, first: c.first, last: c.last })}.mp4`,
      `Chunk ${index} has an unexpected file name.`);
    at = c.last + 1;
  }
  if (complete) need(at === last + 1, `Expected ${framesTotal} contiguous frames; inventory covers ${at - first}.`);
  return at - first;
}

export function assertRecord(c, expected, spec) {
  need(c && c.index === expected.index && c.first === expected.first && c.last === expected.last && c.frames === expected.frames &&
    c.file === `chunks/${chunkName({ ...spec, first: c.first, last: c.last })}.mp4` &&
    Number.isSafeInteger(c.bytes) && c.bytes > 0 && sha256Pattern.test(c.sha256 ?? '') && c.ffprobeFrames === c.frames &&
    Number.isFinite(c.seconds) && c.seconds >= 0 && c.sample === `samples/sample-${c.index}-f${c.first}.jpg` &&
    Array.isArray(c.frameSha256) && c.frameSha256.length === c.frames && c.frameSha256.every((hash) => typeof hash === 'string' && sha256Pattern.test(hash)),
  `Chunk ${expected.index} has a missing or invalid proof record.`);
}

export async function verifyChunkRecord(dir, c, spec, { count = true, signal } = {}) {
  if (signal?.aborted) throw signal.reason;
  const file = path.join(dir, c.file);
  const size = regularFile(file).size;
  need(size === c.bytes, `Chunk ${c.index} byte count mismatch (${size} != ${c.bytes}).`);
  need(await sha256File(file) === c.sha256, `Chunk ${c.index} SHA-256 mismatch.`);
  if (count) {
    const n = await ffprobeChunk(file, spec, signal);
    need(n === c.ffprobeFrames, `Chunk ${c.index} ffprobe counted ${n} frames; inventory says ${c.ffprobeFrames}.`);
  }
  return file;
}

export function progressOf({ chunks, total, spec, startedAt, restarts, backend, chrome, identity, plannedBrowserRecycles = 0, activeSeconds,
  recoveries = 0, failedChunks = 0, failedChunkIndexes = [], browserStartFailures = 0 }) {
  const framesDone = chunks.reduce((n, c) => n + c.frames, 0);
  const tail = [...chunks].sort((a, b) => (a.completedAt ?? '').localeCompare(b.completedAt ?? '')).slice(-10);
  const warmCount = (c) => c.frames - (c.coldFrames ?? 0);
  const warmTail = tail.filter((c) => warmCount(c) > 0);
  const frames = warmTail.reduce((n, c) => n + warmCount(c), 0);
  const secondsPerFrame = frames ? warmTail.reduce((n, c) => n + Math.max(0, c.seconds - (c.coldAttemptSeconds ?? 0)), 0) / frames : null;
  const drawSecondsPerFrame = framesDone && chunks.every((c) => Number.isFinite(c.drawSeconds))
    ? chunks.reduce((n, c) => n + c.drawSeconds, 0) / framesDone : null;
  const measuredWarmChunks = chunks.filter((c) => Number.isFinite(c.warmDrawSeconds));
  const warmFrames = measuredWarmChunks.reduce((n, c) => n + warmCount(c), 0);
  const warmDrawSecondsPerFrame = warmFrames ? measuredWarmChunks.reduce((n, c) => n + c.warmDrawSeconds, 0) / warmFrames : null;
  const totalSecondsPerFrame = framesDone ? (activeSeconds ?? chunks.reduce((n, c) => n + c.seconds, 0)) / framesDone : null;
  const etaHours = framesDone === spec.framesTotal ? 0 : secondsPerFrame === null ? null : (spec.framesTotal - framesDone) * secondsPerFrame / 3600;
  const updatedAt = now();
  const estimatedFinish = etaHours === null ? null : new Date(Date.parse(updatedAt) + etaHours * 3600000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  return { schema: PROGRESS, chunksDone: chunks.length, chunksTotal: total, framesDone, framesTotal: spec.framesTotal,
    secondsPerFrame, drawSecondsPerFrame, warmDrawSecondsPerFrame, totalSecondsPerFrame, activeSeconds, etaHours, estimatedFinish,
    startedAt, updatedAt, restarts, recoveries, retries: recoveries + browserStartFailures, failedChunks, failedChunkIndexes,
    browserStartFailures, plannedBrowserRecycles, backend, chrome, identity, nodeRssBytes: process.memoryUsage.rss() };
}
