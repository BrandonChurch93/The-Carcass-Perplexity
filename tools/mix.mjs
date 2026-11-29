import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, args, rel, writeJson } from './lib/paths.mjs';
import { isMain, one } from './lib/img.mjs';
import { decode, wavBytes } from './lib/loudness.mjs';
import { buildMix, BITS } from './lib/mix-core.mjs';
import { RECIPE_SCHEMA, checkMixFile, checkMixPaths, mixInputFiles, mixRecipeSha256, snapshotMixFile } from './lib/mix-receipt.mjs';

export const USAGE = 'usage: npm run mix [-- --cut PATH] [--out PATH] [--wav PATH] [--report PATH]';
export const NAME = 'mix';
const CUT_LIST = 'cut/CUTLIST.json';
const OUT = 'audio/mix/mix.flac';
const REPORT = 'audio/mix/mix.json';
const WAV_HEADER_BYTES = 44;
const MAX_BUFFER = 2 ** 31 - 1;

const named = (file) => path.relative(ROOT, path.resolve(ROOT, file)).split(path.sep).join('/');

export const inputFiles = mixInputFiles;

export function writeFlac(file, wav, rate) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const r = spawnSync(
    'ffmpeg',
    ['-v', 'error', '-y', '-f', `s${BITS}le`, '-ar', String(rate), '-ac', '2', '-i', 'pipe:0', '-fflags', '+bitexact', '-flags', '+bitexact', '-map_metadata', '-1', '-c:a', 'flac', '-sample_fmt', `s${BITS}`, '-f', 'flac', file],
    { input: wav.subarray(WAV_HEADER_BYTES), maxBuffer: MAX_BUFFER }
  );
  if (r.error || r.status !== 0) throw new Error(`ffmpeg could not write ${named(file)}`);
  return file;
}

export function mixCommand(a = {}, deps = {}) {
  const print = deps.print ?? console.log;
  const began = Date.now();
  const cutFile = path.resolve(ROOT, one(a.cut, CUT_LIST));
  const out = path.resolve(ROOT, one(a.out, OUT));
  const reportFile = path.resolve(ROOT, one(a.report, REPORT));
  const wavFile = a.wav && a.wav !== true ? path.resolve(ROOT, one(a.wav)) : null;
  if (!fs.existsSync(cutFile)) throw new Error(`${named(cutFile)} does not exist`);
  const cutSource = snapshotMixFile(cutFile, true);
  const configSource = snapshotMixFile(rel('config', 'showcase.json'), true);
  const cut = JSON.parse(cutSource.bytes.toString('utf8'));
  const stockCfg = JSON.parse(configSource.bytes.toString('utf8'));
  const cfg = deps.cfg ?? stockCfg;
  if (!cut.music?.file) throw new Error(`${named(cutFile)} names no music file`);
  const files = inputFiles(cut);
  const inputPaths = files.map((file) => {
    const full = path.resolve(ROOT, file);
    if (!fs.existsSync(full)) throw new Error(`${file} is named by the cut list and does not exist`);
    return full;
  });
  checkMixPaths([cutFile, configSource.file, ...inputPaths], [out, wavFile, reportFile].filter(Boolean));
  const inputs = inputPaths.map((file) => snapshotMixFile(file));
  const sources = [cutSource, configSource, ...inputs];
  const recipeSha256 = mixRecipeSha256(cut, cfg);
  const canIssueReceipt = cfg === stockCfg || recipeSha256 === mixRecipeSha256(cut, stockCfg);
  // Single writer, stable sources: FFmpeg opens paths itself, not the hashed descriptors.
  // Checkpoints detect changes, but cannot exclude a transient swap and restore between them.
  const rate = cfg.audio.sampleRate;
  const music = decode(path.resolve(ROOT, cut.music.file), { rate, channels: 2 });
  const cache = new Map();
  const clips = (file) => {
    if (!cache.has(file)) cache.set(file, decode(path.resolve(ROOT, file), { rate }));
    return cache.get(file);
  };
  const made = buildMix({ cut, cfg, music, clips, name: NAME });
  const wav = wavBytes(made.pcm, rate, BITS);
  const stages = new Map();
  const stage = (file) => {
    const dir = path.dirname(file);
    if (!stages.has(dir)) {
      fs.mkdirSync(dir, { recursive: true });
      stages.set(dir, fs.mkdtempSync(path.join(dir, '.mix-')));
    }
    return path.join(stages.get(dir), path.basename(file));
  };
  let report;
  try {
    const stagedFlac = stage(out);
    writeFlac(stagedFlac, wav, rate);
    const stagedWav = wavFile && stage(wavFile);
    if (stagedWav) fs.writeFileSync(stagedWav, wav);
    const { sha256: outputSha256 } = snapshotMixFile(stagedFlac);
    const stagedReport = stage(reportFile);
    report = {
      ...made.report, file: named(out), inputs: files.map((file, i) => ({ file, sha256: inputs[i].sha256 })),
      ...(made.ok && canIssueReceipt ? { receipt: { schema: RECIPE_SCHEMA, recipeSha256, outputSha256 } } : {}),
    };
    writeJson(stagedReport, report);
    sources.forEach(checkMixFile);
    if (stagedWav) fs.renameSync(stagedWav, wavFile);
    fs.renameSync(stagedFlac, out);
    sources.forEach(checkMixFile);
    if (snapshotMixFile(out).sha256 !== outputSha256) throw new Error('the promoted mix changed; no new receipt was issued');
    // Receipt last. A late failure may leave new media with an old/missing report;
    // this is a digest check, not multi-file rollback or crash durability. WAV is not attested.
    fs.renameSync(stagedReport, reportFile);
  } finally {
    for (const dir of stages.values()) fs.rmSync(dir, { recursive: true, force: true });
  }
  for (const line of made.printed) print(line);
  print(`${NAME}: wrote ${named(out)}, ${fs.statSync(out).size} bytes`);
  if (wavFile) print(`${NAME}: wrote ${named(wavFile)}`);
  print(`${NAME}: wrote ${named(reportFile)}`);
  print(`${NAME}: took ${((Date.now() - began) / 1000).toFixed(1)} s`);
  return { out, wav: wavFile, reportFile, report, printed: made.printed, ok: made.ok };
}

if (isMain(import.meta)) {
  try {
    const a = args();
    if (a.help) console.log(USAGE);
    else if (!mixCommand(a).ok) throw new Error('the files are written, and the true peak is still over audio.truePeakDb');
  } catch (e) {
    console.error(`${NAME}: ${String(e.message).split('\n')[0]}`);
    process.exit(1);
  }
}
