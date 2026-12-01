import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';
import { ROOT, config, readJson } from './lib/paths.mjs';
import { isMain } from './lib/img.mjs';
import { state } from './lib/hash.mjs';
import { chunkArgs, chunkPlan, formatOf, rateOf, resolveSpan, sameBuild, spanFrames, tierOf } from './lib/film-core.mjs';
import { chunkStates } from './lib/film-run.mjs';
import { BrowserStartError, openDesktopRenderer, RendererLost, silentSite, verifiedChrome } from './lib/desktop-render.mjs';
import { checkDesktopOrder } from './lib/desktop-order.mjs';
import { claimDesktopFolder } from './lib/desktop-lock.mjs';
import { checkInstalledChrome } from './lib/desktop-chrome.mjs';
import { cutSampleIndex, planCutSamples, verifyCutSamples, writeCutSamples } from './lib/desktop-samples.mjs';
import { atomicText } from './lib/desktop-gate-evidence.mjs';
import { assertMendGate, assertPlainDirectory, BASE_PIECES, exactMendSpan, headCommit, isMendHead, MEND_DIR, MEND_INVENTORY,
  MEND_LIST, mendInventoryText, parseMendList, readMendReferences, readPlain, selectMendPieces, validateBasePieces } from './lib/desktop-mend.mjs';
import { assertRecord, atomicJson, childError, childProcess, execMedia, ffprobeChunk, INVENTORY, mediaVersions, need,
  PRODUCTION, PROGRESS, progressOf, regularFile, removeBestEffort, removeWithRetry, replaceFile, REPORT, RUN, safeDir,
  sha256File, singleLine, stopChild, validateGate, validateSpan, verifyChunkRecord, withDeadline } from './lib/desktop-proof.mjs';

const MANIFEST_PATH = path.join(ROOT, 'handoff', 'desktop', 'manifest.json');
const HALT_PATH = path.join(ROOT, 'out', 'work', 'desktop', 'HALT');
const CHUNK_TRIES = 3;
const START_TRIES = 5;
const FAILURES = 'the-carcass/desktop-failures/v1';
const MEDIA_MS = 4 * 60000;
const CRF = 10;
const START_HALTED = 'halted: out/work/desktop/HALT is present';
const now = () => new Date().toISOString();
const elapsed = (start) => (performance.now() - start) / 1000;
const freeGb = (folder) => { const s = fs.statfsSync(folder); return Number(s.bavail) * Number(s.bsize) / 1e9; };
const digest = (o) => createHash('sha256').update(JSON.stringify(o)).digest('hex');
const sharingError = (e) => ['EPERM', 'EACCES', 'EBUSY'].includes(e.code);

class ChunkCountError extends Error {}

function traceFailure(e, attempt) {
  const causes = [];
  for (let c = e?.cause; c && causes.length < 8; c = c.cause) {
    causes.push({ name: c.name, message: String(c.message ?? c), stack: c.stack ?? null });
  }
  return { attempt, frame: e.frame ?? null, name: e.name, message: String(e.message ?? e), stack: e.stack ?? null, causes };
}

function fatalChunkFault(error) {
  for (let e = error, depth = 0; e && depth < 8; e = e.cause, depth++) {
    if (e.syscall === 'rename' && sharingError(e)) continue;
    if (['ENOSPC', 'EDQUOT', 'EACCES', 'EPERM', 'EROFS', 'ENOTDIR', 'ENAMETOOLONG'].includes(e.code) ||
      /no space left|not enough (?:disk )?space|disk (?:is )?full|disk quota exceeded|read-only file system|spawn (?:ffmpeg|ffprobe) ENOENT/i.test(e.message ?? '')) return true;
  }
  return false;
}

export function captureArgs(argv) {
  const { values: v } = parseArgs({ args: argv, strict: true, allowPositionals: false, options: {
    gate: { type: 'string' }, dir: { type: 'string' }, rehearsal: { type: 'boolean' }, format: { type: 'string' }, tier: { type: 'string' },
    first: { type: 'string' }, last: { type: 'string' }, manifest: { type: 'string' }, progress: { type: 'boolean' }, 'order-check': { type: 'boolean' },
    'allow-installed-chrome': { type: 'boolean' },
    mend: { type: 'boolean' }, 'mend-list': { type: 'string' },
  } });
  need((v.gate || (v.progress && v.dir)) && v.dir !== '' && v.manifest !== '', 'Usage: node tools/desktop-capture.mjs --gate REPORT [--dir DIR] [--order-check] [--allow-installed-chrome] [--rehearsal --manifest FILE --format FORMAT --tier TIER --first N --last N]; read-only: --progress [--gate REPORT] [--dir DIR]');
  need(v.rehearsal || [v.format, v.tier, v.first, v.last, v.manifest].every((x) => x === undefined),
    'Only --rehearsal accepts a manifest, format, tier, or a limited frame span.');
  if (v.rehearsal && !v.progress) need(/^\d+$/.test(v.first ?? '') && /^\d+$/.test(v.last ?? ''), 'Rehearsal requires both --first and --last as whole frame numbers.');
  need(v['mend-list'] === undefined || (v.mend && v.rehearsal && v['mend-list']), 'Only a MEND rehearsal takes --mend-list.');
  need(!v.mend || (v.dir && !v.progress && !v['allow-installed-chrome'] &&
    (!v.rehearsal || v['mend-list'])), 'MEND requires --dir and the pinned browser; MEND rehearsal requires --mend-list.');
  return { ...v, rehearsal: v.rehearsal === true };
}

function captureDir(dir, engine, backend) {
  return path.resolve(dir ?? path.join(ROOT, 'out', 'work', 'desktop', `capture-${engine}-${backend}`));
}

export function readProgress(args) {
  let dir = args.dir;
  if (!dir) {
    const gate = readJson(path.resolve(args.gate));
    need(/^[a-f0-9]{16}$/.test(gate.identity?.engine ?? '') && ['d3d11', 'vulkan', 'swiftshader'].includes(gate.backend),
      'Gate does not name the capture folder; specify --dir.');
    dir = captureDir(undefined, gate.identity.engine, gate.backend);
  }
  const p = readJson(path.resolve(dir, 'progress.json'));
  need(p.schema === PROGRESS, 'Unrecognized capture progress schema.');
  const spf = Number.isFinite(p.totalSecondsPerFrame) ? p.totalSecondsPerFrame.toFixed(2) : 'n/a';
  const failed = p.failedChunkIndexes?.length ? p.failedChunkIndexes.join(',') : p.failedChunks ? String(p.failedChunks) : 'none';
  return `PROGRESS: chunks=${p.chunksDone}/${p.chunksTotal} frames=${p.framesDone}/${p.framesTotal} secondsPerFrame=${spf} finish=${p.estimatedFinish ?? 'unknown'} retries=${p.retries ?? p.recoveries ?? 0} failed=${failed}`;
}

export function captureEncoding(cfg, format, rate) {
  const f = formatOf(cfg, format);
  // Stock selects quality by the *key* of the chosen format, not its ID.
  // Map this selected format to the master encoding for rehearsal too, without
  // altering dimensions, source config, libx264 arguments, colour tags or GOP.
  const encodeCfg = { ...cfg, formats: { master: { id: f.id, width: f.width, height: f.height } },
    export: { ...cfg.export, master: { ...cfg.export.master, crf: CRF } } };
  const args = (out) => chunkArgs({ cfg: encodeCfg, format: f.id, rate, out });
  return { args, signature: args('<chunk.mp4>') };
}

function outputMount(dir) {
  let ancestor = dir;
  while (!fs.existsSync(ancestor)) {
    const up = path.dirname(ancestor);
    need(up !== ancestor, `Could not find a drive for ${dir}.`);
    ancestor = up;
  }
  return ancestor;
}

export const claimFolder = (dir) => claimDesktopFolder(dir, 'capture');

function ownDirectory(dir, name) {
  const sub = path.join(dir, name);
  fs.mkdirSync(sub, { recursive: true });
  return safeDir(sub);
}

async function sweepAttempts(dir) {
  // Only names this tool made; a process killed externally can leave its
  // unique staging files. An old encoder may still hold one on Windows, so
  // a sharing violation is harmless and never blocks resume.
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory() && /^\.cut-proof-\d+-[a-zA-Z0-9]+$/.test(entry.name)) {
      await removeBestEffort(path.join(dir, entry.name), { recursive: true });
      continue;
    }
    if (!entry.isFile() || !/^\.(?:film-.+|sample-\d+-f\d+\.jpg)\.part-\d+-[a-f0-9]{8}\.(?:mp4|jpg)$/.test(entry.name)) continue;
    await removeBestEffort(path.join(dir, entry.name));
  }
}

function sendFrame(p, raw, label, signal) {
  // A pending `drain` can never arrive if the child exits or returns EPIPE.
  // Use the write callback and an explicit child-close listener instead.
  let onClose;
  return withDeadline(label, MEDIA_MS, () => new Promise((resolve, reject) => {
    if (p.result.exited || p.result.error || p.result.stdinError) { reject(childError(label, p.result)); return; }
    onClose = () => reject(childError(label, p.result));
    p.child.once('close', onClose);
    p.child.stdin.write(raw, (e) => e ? reject(childError(label, { ...p.result, stdinError: e })) : resolve());
  }), { signal }).finally(() => { if (onClose) p.child.removeListener('close', onClose); });
}

async function encodeChunk({ task, output, session, encoding, step, signal, previousSha256, onStale }) {
  const p = childProcess('ffmpeg', encoding.args(output), { pipeInput: true, stdout: 'ignore' });
  let drawSeconds = 0;
  const frameSha256 = [];
  const draw = async (frame) => {
    const started = performance.now();
    const raw = await session.draw(frame);
    drawSeconds += elapsed(started);
    return { raw, sha: createHash('sha256').update(raw).digest('hex') };
  };
  try {
    for (const frame of spanFrames({ ...task.chunk, step })) {
      try {
        session.signal.throwIfAborted();
        if (p.result.exited || p.result.error || p.result.stdinError) throw childError(`ffmpeg stopped before frame ${frame}`, p.result);
        let result = await draw(frame);
        if (result.sha === previousSha256) {
          // A preserved drawing buffer can return the previous frame with
          // valid size and alpha. Verify a matching readback on a clean page
          // before either byte buffer is eligible to enter the timeline.
          const event = onStale(frame, previousSha256);
          await session.freshPage();
          result = await draw(frame);
          event.redrawSha256 = result.sha;
        }
        await sendFrame(p, result.raw, `ffmpeg while writing frame ${frame}`, session.signal);
        frameSha256.push(result.sha);
        previousSha256 = result.sha;
      } catch (error) {
        // Do not mutate a lifetime AbortSignal's reason (it can be shared by
        // all operations abandoned when the same browser dies).
        throw Object.assign(new Error(error.message, { cause: error }), { frame });
      }
    }
    p.child.stdin.end();
    // All input reached ffmpeg at this point; a browser lost after this can
    // be restarted for the next chunk without discarding a complete one.
    const r = await withDeadline(`ffmpeg flush for chunk ${task.chunk.index}`, MEDIA_MS, () => p.closed, { signal });
    if (r.error || r.code !== 0) throw childError(`ffmpeg on chunk ${task.chunk.index}`, r);
    return { drawSeconds, frameSha256 };
  } finally {
    await stopChild(p, `ffmpeg on chunk ${task.chunk.index}`);
  }
}

async function saveSample(file, jpg, signal) {
  await execMedia('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', file, '-map', '0:v:0', '-frames:v', '1', '-an',
    '-vf', 'scale=960:540:flags=lanczos', '-q:v', '2', '-f', 'image2', '-update', '1', jpg], { signal });
  need(regularFile(jpg).size > 0, `Empty decoded sample ${jpg}.`);
}

async function captureChunk({ task, dir, samples, session, spec, encoding, step, key, signal, previousSha256, onStale, target }) {
  const { chunk } = task;
  const sample = `sample-${chunk.index}-f${chunk.first}.jpg`;
  // ffmpeg may briefly outlive an externally killed Node process. No later
  // attempt opens the same temporary files even before that writer has exited.
  const nonce = `${process.pid}-${randomUUID().slice(0, 8)}`;
  const encoded = path.join(path.dirname(task.file), `.${chunk.name}.part-${nonce}.mp4`);
  const thumbnail = path.join(samples, `.${sample}.part-${nonce}.jpg`);
  const begin = performance.now();
  try {
    const { drawSeconds, frameSha256 } = await encodeChunk({ task, output: encoded, session, encoding, step, signal, previousSha256, onStale });
    const overhead = performance.now();
    signal.throwIfAborted();
    let count;
    try { count = await ffprobeChunk(encoded, spec, signal); }
    catch (e) {
      if (signal.aborted) throw signal.reason;
      throw new ChunkCountError(`Chunk ${chunk.index} failed ffprobe: ${singleLine(e)}`, { cause: e });
    }
    if (count !== chunk.frames) throw new ChunkCountError(`Chunk ${chunk.index}: ffprobe counted ${count} frames, expected ${chunk.frames}.`);
    const bytes = regularFile(encoded).size;
    const sha256 = await sha256File(encoded);
    const chunkFile = path.relative(dir, task.file).split(path.sep).join('/');
    await saveSample(encoded, thumbnail, signal);
    const cutSamples = await writeCutSamples({ encoded, samplesDir: samples, target, first: chunk.first, frameSha256, chunkFile, signal });
    await replaceFile(encoded, task.file);
    await replaceFile(thumbnail, path.join(samples, sample));
    await atomicJson(`${task.file}.json`, { ...task.want, secondsPerFrame: elapsed(begin) / chunk.frames, desktopEncodingKey: key });
    return { index: chunk.index, first: chunk.first, last: chunk.last, frames: chunk.frames,
      file: chunkFile, bytes, sha256, ffprobeFrames: count, frameSha256, cutSamples,
      seconds: elapsed(begin), drawSeconds, overheadSeconds: elapsed(overhead), sample: `samples/${sample}`, completedAt: now() };
  } finally {
    // Antivirus may briefly hold a private staging file even after ffmpeg
    // closes. Leave it for the next sweep rather than lose the frame error.
    await removeBestEffort(encoded);
    await removeBestEffort(thumbnail);
  }
}

function displayProgress(p, c, disposition, wrapperSec, say) {
  const fixed = (x) => x === null ? 'n/a' : x.toFixed(3);
  const line = `CAPTURE: CHUNK index=${c.index} first=${c.first} last=${c.last} ${disposition} ` +
    `chunksDone=${p.chunksDone} chunksTotal=${p.chunksTotal} framesDone=${p.framesDone} framesTotal=${p.framesTotal} ` +
    `secondsPerFrame=${fixed(p.secondsPerFrame)} etaHours=${fixed(p.etaHours)} restarts=${p.restarts} recoveries=${p.recoveries} ` +
    `failedChunks=${p.failedChunks} wrapperSeconds=${fixed(wrapperSec)} ` +
    `backend=${p.backend} chrome=${p.chrome.version}`;
  say(line);
  return line;
}

function shotSignature(shots) { return shots.map(({ first, last, id, unit }) => [first, last, id, unit]); }

async function restoreRecords({ dir, cached, tasks, spec, key, signal, say, samplePlan, refreshSamples }) {
  const found = new Map();
  if (cached) {
    need(cached.schema === INVENTORY && cached.captureKey === key && Array.isArray(cached.chunks),
      'Inventory is not from this capture run. Use a fresh --dir; no old chunks were accepted.');
    const candidates = new Map();
    const indexes = new Set(tasks.map(({ chunk }) => chunk.index));
    for (const entry of cached.chunks) {
      need(entry && indexes.has(entry.index) && !candidates.has(entry.index), 'Inventory has an unknown or duplicate chunk index.');
      candidates.set(entry.index, entry);
    }
    for (const task of tasks) {
      const entry = candidates.get(task.chunk.index);
      if (!entry) continue;
      try {
        need(task.have && readJson(`${task.file}.json`).desktopEncodingKey === key,
          'Missing matching stock chunk record and CRF 10 signature.');
        assertRecord(entry, task.chunk, spec);
        // The exact SHA was already counted by ffprobe at publication. A byte
        // identical file need not spend minutes decoding again to be resumed.
        const encoded = await verifyChunkRecord(dir, entry, spec, { count: false, signal });
        need(regularFile(path.join(dir, entry.sample)).size > 0, 'The decoded sample is empty.');
        const target = samplePlan.get(entry.index);
        try { await verifyCutSamples(dir, entry, target); }
        catch (e) {
          if (signal.aborted || !refreshSamples) throw e;
          // A re-gate may change sentinel frames. Once the encoded chunk and
          // raw-hash ledger are verified, tool-only proof changes do not force
          // the PC to redraw it. Derive the current JPEG set from that MP4.
          entry.cutSamples = await writeCutSamples({ encoded, samplesDir: path.join(dir, 'samples'), target,
            first: entry.first, frameSha256: entry.frameSha256, chunkFile: entry.file, signal });
          await verifyCutSamples(dir, entry, target);
          say(`capture: refreshed cut JPEGs from verified chunk ${entry.index} without redrawing it`);
        }
        found.set(entry.index, entry);
      } catch (e) {
        if (signal.aborted) throw signal.reason;
        say(`capture: chunk ${task.chunk.index} will be redrawn: ${singleLine(e)}`);
      }
    }
  }
  return found;
}

export async function runCapture(args, { signal = new AbortController().signal, say = console.log, openRenderer = openDesktopRenderer,
  manifestPath = args.manifest ? path.resolve(args.manifest) : MANIFEST_PATH, haltPath = HALT_PATH, prepareSite = silentSite,
  resolveExecutable, checkOrder = checkDesktopOrder, retryPause = sleep,
  removeRuntime = (temp) => fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }) } = {}) {
  const began = performance.now();
  const haltAtStart = fs.existsSync(haltPath);
  let verifiedCompleteAtStart = false;
  const checkHalt = () => need(verifiedCompleteAtStart || !fs.existsSync(haltPath), haltAtStart ? START_HALTED : 'halted');
  const gateBytes = fs.readFileSync(path.resolve(args.gate));
  const gate = JSON.parse(gateBytes.toString('utf8').replace(/^\uFEFF/, ''));
  const manifestBytes = fs.readFileSync(manifestPath);
  const manifestSha256 = createHash('sha256').update(manifestBytes).digest('hex');
  const manifest = JSON.parse(manifestBytes.toString('utf8').replace(/^\uFEFF/, ''));
  const fresh = state();
  const gateApproval = validateGate(gate, manifest, fresh, args.rehearsal, manifestSha256);
  need(args.rehearsal || process.platform === 'win32', 'Production capture requires native Windows 11; Linux can only run --rehearsal.');
  checkInstalledChrome(gate.chrome, args.rehearsal, args['allow-installed-chrome']);
  const dir = captureDir(args.dir, fresh.engine, gate.backend);
  if (!args.rehearsal) {
    const mendDir = path.resolve(ROOT, '..', 'work', MEND_DIR);
    const namedMend = isMendHead(ROOT);
    if (args.mend) {
      need(dir === mendDir && !args['mend-list'] && namedMend, 'MEND requires the named order and the fixed third capture folder.');
      assertPlainDirectory(path.dirname(dir));
      try { fs.lstatSync(dir); assertPlainDirectory(dir); } catch (e) { if (e.code !== 'ENOENT') throw e; }
      need(!haltAtStart, START_HALTED);
    } else need(!namedMend && path.basename(dir).toLowerCase() !== MEND_DIR && !gate.mend,
      'The MEND order, third folder and MEND gate may only be used with --mend.');
  }
  // With HALT present, only a folder whose inventory claims completion is
  // eligible for readback verification. An absent or partial run stays untouched.
  if (haltAtStart) {
    let maybeComplete = false;
    try {
      const cached = readJson(path.join(dir, 'inventory.json'));
      maybeComplete = cached.schema === INVENTORY && cached.chunks?.length > 0 &&
        cached.chunks.reduce((n, c) => n + c.frames, 0) === cached.spec?.framesTotal;
    } catch { /* no recoverable complete inventory */ }
    need(maybeComplete, START_HALTED);
  }
  if (!args.rehearsal || args['order-check']) await checkOrder({ signal, say });
  if (!haltAtStart) checkHalt();
  const chrome = { ...gate.chrome, path: await verifiedChrome(gate.chrome, resolveExecutable) };
  const gateBaseline = { ...gateApproval, manifestSha256, reportSha256: createHash('sha256').update(gateBytes).digest('hex'),
    commit: gate.identity.commit ?? null, startedAt: gate.startedAt ?? null, endedAt: gate.endedAt ?? null,
    secondsPerFrame: gate.speed.secondsPerFrame, framesTimed: gate.speed.framesTimed, estimateHours: gate.speed.estimateHours };
  say(`capture: gate ${gateApproval.gateVerdict}${gateApproval.provisional ? ' (provisional)' : ''} backend=${gate.backend} chrome=${chrome.version} source=${chrome.source} secondsPerFrame=${gateBaseline.secondsPerFrame.toFixed(6)} manifestSha256=${manifestSha256}`);
  const startFreeGb = freeGb(outputMount(dir));
  const diskFloor = args.rehearsal ? 1 : 60;
  say(`capture: ${startFreeGb.toFixed(2)} GB free on ${outputMount(dir)} (need ${diskFloor} GB${args.rehearsal ? ' in rehearsal' : ''})`);
  need(startFreeGb >= diskFloor, `Only ${startFreeGb.toFixed(2)} GB is free on the output drive; capture needs ${diskFloor} GB.`);
  const versions = await mediaVersions(signal);
  say(`capture: ${versions.ffmpeg}; ${versions.ffprobe}`);

  const cfg = config();
  const f = formatOf(cfg, args.format ?? (args.rehearsal ? 'preview' : manifest.format));
  const tier = tierOf(cfg, args.tier ?? (args.rehearsal ? 'draft' : manifest.tier));
  const cut = readJson(path.join(ROOT, 'cut', 'CUTLIST.json'));
  const { rate, step } = rateOf(cfg);
  need(rate === PRODUCTION.rate && step === 1 && cfg.sandbox.chunkSeconds === 2 && cut.frameCount === PRODUCTION.frameCount,
    'The checkout no longer has the locked 60 fps timeline with 2 second chunks.');
  if (!args.rehearsal) need(f.width === manifest.width && f.height === manifest.height && cfg.tiers.final.samplesPerFrame === 4,
    'The checkout does not offer the approved 4K final format.');
  const span = resolveSpan({ frameCount: cut.frameCount, first: args.first ?? null, last: args.last ?? null, film: cut });
  const spec = { rehearsal: args.rehearsal, format: f.id, tier, width: f.width, height: f.height, rate,
    first: span.first, last: span.last, framesTotal: span.last - span.first + 1, filmFrames: cut.frameCount };
  let plan = chunkPlan({ what: 'film', first: spec.first, last: spec.last, shots: cut.shots, cfg, format: f.id, tier, rate });
  validateSpan(plan, spec, { complete: true });
  let mend;
  if (args.mend) {
    mend = parseMendList(readPlain(args.rehearsal ? path.resolve(args['mend-list']) : path.join(ROOT, MEND_LIST)), plan.length);
    if (!args.rehearsal) validateBasePieces(JSON.parse(readPlain(path.join(ROOT, BASE_PIECES))), plan);
    plan = selectMendPieces(mend, plan);
    if (!args.rehearsal) assertMendGate(gate, mend, readMendReferences(manifest, plan, ROOT), headCommit(ROOT));
    Object.assign(spec, { first: plan[0].first, last: plan.at(-1).last, framesTotal: plan.reduce((n, c) => n + c.frames, 0) });
  }
  const samplePlan = planCutSamples({ shots: cut.shots, manifest, first: spec.first, last: spec.last, chunks: plan, sparse: Boolean(mend) });
  const encoding = captureEncoding(cfg, f.id, rate);
  // A threshold-only cure requires a new gate PASS, not redrawing identical
  // chunks. Gate evidence is recorded independently of the picture/encoder key.
  const options = { identity: fresh, backend: gate.backend, chrome, gpu: gate.gpu, spec, encoding: encoding.signature, versions, ...(mend ? { mend } : {}),
    plan: plan.map(({ index, first, last, shot, unit }) => ({ index, first, last, shot, unit })) };
  // Path and Git commit are provenance, not picture inputs. A new gate must
  // bind its current executable path/source, but identical Chrome builds can
  // keep existing proofs even if a portable executable was moved with a clone.
  const gpuKey = { ...gate.gpu, devices: gate.gpu.devices.map(({ vendorId, deviceId, deviceString, driverVersion }) =>
    JSON.stringify([vendorId, deviceId, deviceString, driverVersion])).sort() };
  const key = digest({ ...options, chrome: { sha256: chrome.sha256, version: chrome.version }, gpu: gpuKey, versions: { ffmpeg: versions.ffmpeg } });
  const identity = { ...fresh, commit: gate.identity.commit ?? null };
  const runFile = path.join(dir, 'capture-run.json');
  const progressFile = path.join(dir, 'progress.json');
  const chunkLog = path.join(dir, 'chunks.log');
  const inventoryFile = path.join(dir, 'inventory.json');
  const failureFile = path.join(dir, 'failed.json');
  const reportFile = path.join(dir, 'capture-report.json');
  fs.mkdirSync(dir, { recursive: true });
  safeDir(dir);
  const release = await claimFolder(dir);
  let session, temp, failure;
  const savedTemp = Object.fromEntries(['TMPDIR', 'TEMP', 'TMP'].map((k) => [k, process.env[k]]));
  try {
    if (!fs.existsSync(runFile)) {
      need(fs.readdirSync(dir).every((n) => ['capture.lock', '.capture.sock'].includes(n) || /^(?:capture-run\.json\.part|capture\.lock\.part|capture-lock-owner)-\d+-[a-f0-9-]+$/.test(n)),
        'Capture folder is not empty and has no capture-run.json. Use a fresh --dir; nothing was overwritten.');
      await atomicJson(runFile, { schema: RUN, captureKey: key, startedAt: now(), startFreeGb, ...options, ...gateApproval, identity,
        initialGate: gateBaseline, currentGate: gateBaseline, currentChrome: chrome, coldFrames: [], staleRedraws: [], staleRedrawCount: 0 });
    }
    regularFile(runFile);
    const receipt = readJson(runFile);
    need(receipt.schema === RUN && receipt.captureKey === key && Number.isFinite(Date.parse(receipt.startedAt)),
      'Capture folder belongs to another Chrome, picture, encoder, or frame span. Use a fresh --dir; nothing was overwritten.');
    const startedAt = receipt.startedAt;
    receipt.coldFrames ??= [];
    receipt.staleRedraws ??= [];
    let receiptDirty = JSON.stringify(receipt.currentGate) !== JSON.stringify(gateBaseline);
    Object.assign(receipt, gateApproval, { currentGate: gateBaseline, currentChrome: chrome });
    const onCold = (record) => { receipt.coldFrames.push(record); receiptDirty = true; };
    const checkpointRun = async () => {
      if (!receiptDirty) return;
      receipt.staleRedrawCount = receipt.staleRedraws.length;
      await atomicJson(runFile, receipt);
      receiptDirty = false;
    };
    const oldProgress = fs.existsSync(progressFile) ? readJson(progressFile) : null;
    const previousInt = (k) => Number.isSafeInteger(oldProgress?.[k]) && oldProgress[k] >= 0 ? oldProgress[k] : 0;
    let restarts = previousInt('restarts');
    let recoveries = previousInt('recoveries');
    let browserStartFailures = previousInt('browserStartFailures');
    let plannedBrowserRecycles = previousInt('plannedBrowserRecycles');
    const chunks = ownDirectory(dir, 'chunks');
    const samples = ownDirectory(dir, 'samples');
    await sweepAttempts(chunks);
    await sweepAttempts(samples);
    temp = fs.mkdtempSync(path.join(dir, 'runtime-'));
    for (const k of Object.keys(savedTemp)) process.env[k] = temp;
    const site = path.join(dir, 'picture-site');
    const common = { what: 'film', format: f.id, tier, rate, cfg, edit: false };
    const tasks = chunkStates({ plan, dir: chunks, renderer: { built: fresh, browser: chrome.version }, ...common });
    if (mend) {
      const expected = new Set(tasks.flatMap(({ file }) => [path.basename(file), `${path.basename(file)}.json`]));
      need(fs.readdirSync(chunks).every((name) => name.startsWith('.') || !/\.mp4(?:\.json)?$/i.test(name) || expected.has(name)),
        'The MEND target already contains a picture piece outside its list. Nothing was drawn.');
    }
    const selectedIndexes = new Set(plan.map((c) => c.index));
    const found = await restoreRecords({ dir, cached: fs.existsSync(inventoryFile) ? readJson(inventoryFile) : null,
      tasks, spec, key, signal, say, samplePlan, refreshSamples: !haltAtStart });
    verifiedCompleteAtStart = haltAtStart && found.size === tasks.length;
    checkHalt();
    if (!verifiedCompleteAtStart) await removeWithRetry(reportFile);
    const failures = new Map();
    if (fs.existsSync(failureFile)) {
      const f = readJson(failureFile);
      need(f.schema === FAILURES && f.captureKey === key && Array.isArray(f.chunks), 'failed.json is not from this capture run.');
      for (const c of f.chunks) if (selectedIndexes.has(c.index) && !found.has(c.index)) failures.set(c.index, c);
    }
    const sorted = () => [...found.values()].sort((a, b) => a.index - b.index);
    const hasProvisionalChunks = () => sorted().some((c) => c.provisional);
    const checkpointInventory = () => atomicJson(inventoryFile, { schema: INVENTORY, captureKey: key, spec, identity,
      backend: gate.backend, chrome, gate: gateBaseline, ...gateApproval, containsProvisionalChunks: hasProvisionalChunks(),
      encoding: encoding.signature, ...(mend ? { mend } : {}), chunks: sorted() });
    const checkpointSampleIndex = () => atomicJson(path.join(samples, 'index.json'), cutSampleIndex(sorted(), samplePlan));
    const checkpointFailures = () => atomicJson(failureFile, { schema: FAILURES, captureKey: key, updatedAt: now(),
      chunks: [...failures.values()].sort((a, b) => a.index - b.index) });
    const checkpointProgress = async () => {
      const latest = progressOf({ chunks: sorted(), total: plan.length, spec, startedAt, restarts, backend: gate.backend, chrome,
        identity, plannedBrowserRecycles, recoveries, failedChunks: failures.size,
        failedChunkIndexes: [...failures.keys()].sort((a, b) => a - b), browserStartFailures,
        activeSeconds: (oldProgress?.activeSeconds ?? 0) + elapsed(began) });
      Object.assign(latest, gateApproval, { gate: gateBaseline, containsProvisionalChunks: hasProvisionalChunks(), staleRedraws: receipt.staleRedraws.length,
        freeDiskGb: freeGb(dir) });
      await checkpointRun();
      await atomicJson(progressFile, latest);
      return latest;
    };
    await checkpointInventory();
    await checkpointSampleIndex();
    await checkpointFailures();
    await checkpointProgress();
    say(`capture: frames ${spec.first}-${spec.last}, ${spec.framesTotal} frames, ${f.width} x ${f.height}, ${rate} fps, ${tier}, ${plan.length} chunks, CRF ${CRF}`);
    if (found.size) say(`capture: keeping ${found.size} verified chunks; ${tasks.length - found.size} to draw`);
    checkHalt();
    if (found.size < tasks.length) prepareSite(site, fresh);
    let rendererUnit;
    const checkIdentity = () => {
      need(sameBuild(state(), fresh), 'The locked checkout picture identity changed while capture was running.');
      need(fs.readFileSync(manifestPath).equals(manifestBytes), 'The desktop manifest changed while capture was running. Run the gate again.');
      if (mend && !args.rehearsal) need(headCommit(ROOT) === gateBaseline.commit &&
        createHash('sha256').update(readPlain(path.join(ROOT, MEND_LIST))).digest('hex') === mend.listSha256,
      'The MEND order or piece list changed while capture was running.');
    };
    const closeSession = async () => {
      if (!session) return;
      await session.close();
      session = undefined;
    };
    const startSession = async (unit) => {
      checkIdentity();
      for (let n = 1; n <= START_TRIES; n++) {
        signal.throwIfAborted();
        try {
          session = await openRenderer({ gate, identity: fresh, site, spec, signal, say, onCold });
        } catch (e) {
          if (signal.aborted) throw signal.reason;
          if (!(e instanceof BrowserStartError) || fatalChunkFault(e)) throw e;
          browserStartFailures++;
          await checkpointProgress();
          say(`CAPTURE: BROWSER START ${n}/${START_TRIES} failed: ${singleLine(e)}`);
          if (n === START_TRIES) throw new Error(`renderer: Chrome could not start ${START_TRIES} times in a row: ${singleLine(e)}`, { cause: e });
          await retryPause(Math.min(5000, n * 1000));
          continue;
        }
        need(JSON.stringify(shotSignature(session.film.shots)) === JSON.stringify(shotSignature(cut.shots)),
          'The film page shot boundaries no longer match the locked cut list.');
        rendererUnit = unit;
        return;
      }
    };
    for (const task of tasks) {
      signal.throwIfAborted();
      const { index, unit, first } = task.chunk;
      if (found.has(index)) continue; // retained proofs are reflected in the resume checkpoint
      checkHalt();
      const chunkBegan = performance.now();
      const chunkColdStart = receipt.coldFrames.length;
      const previousSha256 = found.get(index - 1)?.frameSha256?.at(-1);
      if (session) checkIdentity(); // otherwise startSession checks before opening Chrome
      let countFaults = 0;
      const attempts = [];
      let prepare = 'keep';
      for (let attempt = 1; attempt <= CHUNK_TRIES; attempt++) {
        const remainingDisk = freeGb(dir);
        need(remainingDisk >= (args.rehearsal ? 0.25 : 2), `Only ${remainingDisk.toFixed(2)} GB remains on the output drive before chunk ${index}; free space and resume.`);
        signal.throwIfAborted();
        if (session && rendererUnit !== unit) {
          await closeSession();
          plannedBrowserRecycles++;
        }
        if (session && !session.browserAlive) prepare = 'browser';
        if (prepare === 'page' && session) {
          try { await session.freshPage(); }
          catch (e) {
            if (!(e instanceof RendererLost) || fatalChunkFault(e)) throw e;
            prepare = 'browser';
            say(`capture: fresh page could not open for chunk ${index}; replacing Chrome: ${singleLine(e)}`);
          }
        }
        if (prepare === 'browser') {
          await closeSession();
          restarts++;
          await checkpointProgress();
        }
        if (!session) await startSession(unit);
        task.want.machine = session.renderer.machine;
        await removeBestEffort(`${task.file}.json`);
        await removeBestEffort(task.file);
        await removeBestEffort(path.join(samples, `sample-${index}-f${first}.jpg`));
        const attemptColdStart = receipt.coldFrames.length;
        let record;
        const onStale = (frame, originalSha256) => {
          const event = { frame, chunk: index, attempt, originalSha256, redrawSha256: null, at: now() };
          receipt.staleRedraws.push(event);
          receiptDirty = true;
          say(`CAPTURE: STALE REDRAW chunk=${index} frame=${frame} attempt=${attempt} fresh=page`);
          return event;
        };
        try {
          record = await captureChunk({ task, dir, samples, session, spec, encoding, step, key, signal, previousSha256, onStale, target: samplePlan.get(index) });
        } catch (e) {
          await checkpointRun();
          if (signal.aborted) throw signal.reason;
          if (fatalChunkFault(e)) throw e;
          attempts.push(traceFailure(e, attempt));
          if (e instanceof ChunkCountError) countFaults++;
          if (attempt < CHUNK_TRIES && countFaults < 2) {
            prepare = attempt === 1 && session.browserAlive ? 'page' : 'browser';
            recoveries++;
            await checkpointProgress();
            say(`CAPTURE: RECOVERY chunk=${index} frame=${e.frame ?? 'n/a'} attempt=${attempt + 1}/${CHUNK_TRIES} fresh=${prepare}: ${singleLine(e)}`);
            continue;
          }
          const failed = { index, first, last: task.chunk.last, frame: e.frame ?? null, error: e.message, attempts, failedAt: now() };
          failures.set(index, failed);
          await checkpointFailures();
          const latest = await checkpointProgress();
          displayProgress(latest, failed, 'failed', null, say);
          // Keep moving while there is renderable work elsewhere; do not
          // carry a possibly poisoned page or GPU process to the next chunk.
          await closeSession();
          break;
        }
        const checkpoints = performance.now();
        record.gateManifestSha256 = manifestSha256;
        record.gateReportSha256 = gateBaseline.reportSha256;
        record.gateCommit = gateBaseline.commit;
        Object.assign(record, gateApproval);
        record.successfulAttemptSeconds = record.seconds;
        record.seconds = elapsed(chunkBegan);
        const finalCold = receipt.coldFrames.slice(attemptColdStart).filter((x) => x.ok);
        const sumColdSeconds = (records) => records.reduce((n, x) => n + x.seconds, 0);
        record.coldFrames = new Set(finalCold.map((r) => r.frame)).size;
        record.coldAttemptSeconds = sumColdSeconds(receipt.coldFrames.slice(chunkColdStart));
        record.warmDrawSeconds = Math.max(0, record.drawSeconds - sumColdSeconds(finalCold));
        found.set(index, record);
        await checkpointInventory();
        await checkpointSampleIndex();
        if (failures.delete(index)) await checkpointFailures();
        const latest = await checkpointProgress();
        const line = displayProgress(latest, record, 'drawn', record.overheadSeconds + elapsed(checkpoints), say);
        await fs.promises.appendFile(chunkLog, `${line}\n`, 'utf8');
        break;
      }
    }
    checkHalt();
    await closeSession();
    checkHalt();
    const records = sorted();
    if (failures.size) throw new Error(`failed chunks=${[...failures.keys()].sort((a, b) => a - b).join(',')}`);
    const total = mend ? exactMendSpan(records, plan) : validateSpan(records, spec, { complete: true });
    need(total === spec.framesTotal && records.length === tasks.length && records.reduce((n, c) => n + c.ffprobeFrames, 0) === total,
      'The chunk proof counts do not add up to the exact requested timeline.');
    for (const [i, task] of tasks.entries()) {
      const record = records[i];
      assertRecord(record, task.chunk, spec);
      await verifyChunkRecord(dir, record, spec, { count: false, signal });
      need(regularFile(path.join(dir, record.sample)).size > 0, `Missing final sample for chunk ${record.index}.`);
      await verifyCutSamples(dir, record, samplePlan.get(record.index));
    }
    checkIdentity();
    checkHalt();
    const endedAt = now();
    const cutProofs = cutSampleIndex(records, samplePlan);
    const report = { schema: REPORT, verdict: 'COMPLETE', captureKey: key, spec, backend: gate.backend, chrome, identity, gate: gateBaseline,
      ...gateApproval, ...(mend ? { mend } : {}), containsProvisionalChunks: hasProvisionalChunks(), staleRedraws: receipt.staleRedraws, staleRedrawCount: receipt.staleRedraws.length,
      versions, encoding: encoding.signature, startedAt, endedAt, invocationHours: elapsed(began) / 3600,
      hours: (Date.parse(endedAt) - Date.parse(startedAt)) / 3600000,
      chunkHours: records.reduce((n, c) => n + c.seconds, 0) / 3600, restarts, recoveries, browserStartFailures, plannedBrowserRecycles,
      chunksTotal: records.length, framesTotal: total, bytes: records.reduce((n, c) => n + c.bytes, 0), coldFrames: receipt.coldFrames,
      cutSamples: { count: cutProofs.samplesDone, bytes: cutProofs.bytes, index: 'samples/index.json' },
      startFreeGb: receipt.startFreeGb, currentStartFreeGb: startFreeGb, endFreeGb: freeGb(dir), chunks: records };
    if (mend) await atomicText(path.join(dir, MEND_INVENTORY), mendInventoryText(records));
    await atomicJson(reportFile, report);
    return report;
  } catch (error) {
    failure = error;
    throw error;
  } finally {
    let cleanup;
    try { await session?.close(); } catch (error) { cleanup = error; }
    if (temp) {
      try { removeRuntime(temp); }
      catch (error) { say(`capture: could not remove temporary Chrome runtime ${temp}: ${singleLine(error)}`); }
    }
    for (const [k, v] of Object.entries(savedTemp)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    try { await release(); } catch (error) { cleanup ??= error; }
    if (cleanup) {
      if (!failure) throw cleanup;
      say(`capture: cleanup after stopping: ${singleLine(cleanup)}`);
    }
  }
}

if (isMain(import.meta)) {
  const argv = process.argv.slice(2);
  const readOnly = argv.includes('--progress');
  if (!readOnly) console.log(`capture: nodePid=${process.pid}`);
  const stop = new AbortController();
  const signals = ['SIGINT', 'SIGTERM'];
  const handlers = signals.map((signame) => () => stop.abort(new Error(`Stopped by ${signame}; rerun the same command to resume.`)));
  signals.forEach((name, i) => process.on(name, handlers[i]));
  try {
    const args = captureArgs(argv);
    if (args.progress) console.log(readProgress(args));
    else {
      const report = await runCapture(args, { signal: stop.signal });
      console.log(`CAPTURE: COMPLETE chunks=${report.chunksTotal} frames=${report.framesTotal} gate=${report.gateVerdict}${report.mend ? ' list=mend' : ''}`);
    }
  } catch (e) {
    console.log(`${readOnly ? 'PROGRESS: UNAVAILABLE' : 'CAPTURE: INCOMPLETE'} ${singleLine(e)}`);
    process.exitCode = 1;
  } finally {
    signals.forEach((name, i) => process.removeListener(name, handlers[i]));
  }
}
