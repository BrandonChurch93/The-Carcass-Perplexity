// Standalone real-tool rehearsal: node --test tests/fixtures/stage3-mux-witness.mjs
// The bindings below certify test inputs only; no project media is read.
import assert from 'node:assert/strict';
import cp, { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { mixRecipeSha256, RECIPE_SCHEMA } from '../../tools/lib/mix-receipt.mjs';
import { produceStage3Mux, verifyStage3Mux } from '../../tools/lib/stage3-mux-witness.mjs';

const RATE = 48000, FPS = 60, SCALE = 15360;
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const hashFile = (file) => sha(fs.readFileSync(file));
const json = (file, data) => fs.writeFileSync(file, JSON.stringify(data) + '\n');
const ff = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-nostdin', '-xerror', '-n', ...args]);
const fp = (file, ...args) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', ...args, '-of', 'json', file]));

function bakePicture(file, frames, alternate = false) {
  ff('-f', 'lavfi', '-i', 'testsrc2=s=96x54:r=60', '-frames:v', String(frames),
    '-vf', `${alternate ? 'hflip,' : ''}drawtext=text=INERT:x=6:y=36:fontsize=11:fontcolor=white`,
    '-c:v', 'libx264', '-preset', 'medium',
    '-crf', '16', '-g', '60', '-bf', '2', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709',
    '-color_trc', 'bt709', '-color_range', 'tv', '-x264-params', 'colorprim=bt709:transfer=bt709:colormatrix=bt709:fullrange=off',
    '-an', '-video_track_timescale', String(SCALE), '-movie_timescale',
    String(RATE), '-use_editlist', '1', '-movflags', '+faststart', file);
}

function inputs(t, frames) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'carcass-stage3-inert-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const loc = (file) => path.join(root, file);
  const video = loc('fixture-baked.mp4'), flac = loc('mix.flac'), wrong = loc('add-quiet-tail.flac'),
    mixReport = loc('mix.json'), output = loc('muxed.mp4'), receipt = loc('muxed.receipt.json');
  const samples = frames * RATE / FPS;
  // Follow the audited 179/181 rehearsal clocks, codecs, B frames and color
  // contract. The glyphs are entirely synthetic and already baked.
  bakePicture(video, frames);
  const wave = (hz) => `0.06*sin(2*PI*${hz}*t)*lt(t\\,1.98)`;
  const extra = '+0.08*sin(2*PI*440*t)*gte(t\\,2.15)';
  for (const [file, tail] of [[flac, ''], [wrong, extra]]) {
    ff('-f', 'lavfi', '-i', `aevalsrc=${wave(600)}${tail}|${wave(900)}${tail}:s=${RATE}`, '-af', `atrim=end_sample=${samples}`,
      '-c:a', 'flac', file);
  }
  const flacSha256 = hashFile(flac);
  const cut = { schema: 'carcass/cutlist 1', fps: FPS, frameCount: frames, music: { file: 'synthetic/source.flac', pieces: [] } };
  const cfg = { seed: 'inert stage-3 fixture only', audio: { sampleRate: RATE } };
  json(mixReport, { schema: 'carcass/mix 1', file: 'audio/mix/mix.flac', sampleRate: RATE, channels: 2,
    seconds: Number((frames / FPS).toFixed(4)), inputs: [{ file: cut.music.file, sha256: flacSha256 }],
    receipt: { schema: RECIPE_SCHEMA, recipeSha256: mixRecipeSha256(cut, cfg), outputSha256: flacSha256 } });
  return { video, flac, mixReport, output, receipt, samples, wrong, loc,
    approved: { videoSha256: hashFile(video), mixReportSha256: hashFile(mixReport), frames, fps: FPS } };
}

function substitute(input, output, flac, clock = RATE) {
  ff('-i', input.video, '-i', flac, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '320k',
    '-ar', String(RATE), '-ac', '2', '-flags:a', '+bitexact', '-fflags', '+bitexact', '-map_metadata', '-1',
    '-map_chapters', '-1', '-movflags', '+faststart', '-use_editlist', '1', '-avoid_negative_ts', 'disabled',
    '-video_track_timescale', String(SCALE), '-movie_timescale', String(clock), output);
}

function pretendNewContainer(input, checked, output, label) {
  const receipt = input.loc(`substituted-${label}.json`);
  json(receipt, { ...checked.record, outputSha256: hashFile(output) });
  return { ...input, output, receipt, receiptSha256: hashFile(receipt) };
}

for (const frames of [179, 181]) {
  test(`stage 3: exact ${frames}-frame synthetic caption bake plus bound stereo FLAC`, (t) => {
    const input = inputs(t, frames);
    const first = produceStage3Mux(input);
    assert.equal(hashFile(input.receipt), first.receiptSha256);
    assert.deepEqual(verifyStage3Mux({ ...input, receiptSha256: first.receiptSha256 }), first.record);
    assert.equal(first.record.video.ticks, frames * 256);
    assert.equal(first.record.inputs.samples, frames * 800);
    assert.equal(first.record.audio.primingSamples, 1024);
    assert.equal(first.record.audio.decodedTailPadSamples, frames === 181 ? 608 : 160);
    assert.equal(first.record.audio.packetCount, Math.ceil(input.samples / 1024) + 1);
    assert.throws(() => produceStage3Mux(input), /vacant/);
    assert(!fs.readdirSync(input.loc('.')).some((n) => n.startsWith('.stage3-mux-')));
  });
}

test('stage 3: wrong same-span FLAC and substituted AAC quiet tail fail the exact binding', (t) => {
  const input = inputs(t, 181);
  assert.throws(() => produceStage3Mux({ ...input, flac: input.wrong }), /FLAC SHA-256/);
  assert.throws(() => produceStage3Mux({ ...input, approved: { ...input.approved, mixReportSha256: '0'.repeat(64) } }), /record SHA-256/);
  assert(!fs.existsSync(input.output));
  assert(!fs.existsSync(input.receipt));
  const checked = produceStage3Mux(input);
  assert.throws(() => verifyStage3Mux({ ...input, receiptSha256: '0'.repeat(64) }), /record SHA-256/);
  const wrongMux = input.loc('quiet-interval-replaced.mp4');
  substitute(input, wrongMux, input.wrong);
  assert.throws(() => verifyStage3Mux({ ...input, output: wrongMux, receiptSha256: checked.receiptSha256 }), /exact stage-3 container digest/);
  assert.throws(() => verifyStage3Mux(pretendNewContainer(input, checked, wrongMux, 'quiet-tail')), /ordered AAC evidence/);
});

test('stage 3: edit truncation fails even after rebinding the changed container digest', (t) => {
  const input = inputs(t, 179);
  const checked = produceStage3Mux(input);
  const rounded = input.loc('movie-clock-1000.mp4');
  substitute(input, rounded, input.flac, 1000);
  const raw = fp(rounded, '-select_streams', 'a:0', '-show_packets', '-show_entries', 'packet=pts,duration').packets.at(-1);
  assert.equal(raw.pts + raw.duration, input.samples);
  assert.throws(() => verifyStage3Mux(pretendNewContainer(input, checked, rounded, 'rounded')), /edit endpoint/);

  const bytes = fs.readFileSync(input.output);
  const videoEdit = bytes.indexOf('elst'), audioEdit = bytes.indexOf('elst', videoEdit + 4);
  assert(videoEdit > 0 && audioEdit > videoEdit);
  // In this tiny, known fixture the single audio edit is version zero; change
  // only its segment duration, leaving every media payload byte untouched.
  assert.equal(bytes[audioEdit + 4], 0);
  assert.equal(bytes.readUInt32BE(audioEdit + 12), input.samples);
  bytes.writeUInt32BE(input.samples - 32, audioEdit + 12);
  const truncated = input.loc('truncated-audio-edit.mp4');
  fs.writeFileSync(truncated, bytes);
  const payloads = (file) => fp(file, '-ignore_editlist', '1', '-show_packets', '-show_data_hash', 'sha256',
    '-show_entries', 'packet=data_hash').packets;
  assert.deepEqual(payloads(truncated), payloads(input.output));
  assert.throws(() => verifyStage3Mux(pretendNewContainer(input, checked, truncated, 'edit')), /edit endpoint/);
});

test('stage 3: simulated receipt publication error leaves no valid receipt or private stage', (t) => {
  const input = inputs(t, 179);
  const publish = fs.linkSync;
  fs.linkSync = (source, dest) => {
    if (dest === input.receipt) {
      assert(fs.existsSync(input.output), 'the validated media must be issued first');
      throw new Error('inert interruption before receipt');
    }
    return publish(source, dest);
  };
  try { assert.throws(() => produceStage3Mux(input), /inert interruption/); }
  finally { fs.linkSync = publish; }
  assert(!fs.existsSync(input.receipt));
  assert(!fs.readdirSync(input.loc('.')).some((n) => n.startsWith('.stage3-mux-')));
  assert.throws(() => verifyStage3Mux({ ...input, receiptSha256: '0'.repeat(64) }), /Missing card file/);
  fs.unlinkSync(input.output);
  fs.linkSync = (source, dest) => {
    publish(source, dest);
    if (dest === input.output) {
      fs.unlinkSync(dest);
      fs.copyFileSync(input.wrong, dest);
    }
  };
  try { assert.throws(() => produceStage3Mux(input), /published stage-3 media changed/); }
  finally { fs.linkSync = publish; }
  assert(!fs.existsSync(input.receipt));
  assert(!fs.readdirSync(input.loc('.')).some((n) => n.startsWith('.stage3-mux-')));
});

test('stage 3: FFmpeg and every verifier probe ignore transient external AVC, 1733 Hz FLAC and mux routes', (t) => {
  const frames = 24;
  const input = inputs(t, frames);
  const live = input.loc('live'), alternate = input.loc('alternate'), parked = input.loc('parked');
  const out = input.loc('final-live'), altOut = input.loc('final-alternate'), parkOut = input.loc('final-parked');
  for (const dir of [live, alternate, out, altOut]) fs.mkdirSync(dir);
  const video = path.join(live, 'bake.mp4'), wrongVideo = path.join(alternate, 'bake.mp4');
  const flac = path.join(live, 'mix.flac'), wrongFlac = path.join(alternate, 'mix.flac');
  fs.renameSync(input.video, video);
  bakePicture(wrongVideo, frames, true);
  for (const [file, hz] of [[flac, 440], [wrongFlac, 1733]]) {
    ff('-f', 'lavfi', '-i', `sine=frequency=${hz}:sample_rate=${RATE}`, '-af', `atrim=end_sample=${input.samples}`,
      '-ac', '2', '-c:a', 'flac', file);
  }
  const goodAudio = hashFile(flac), badAudio = hashFile(wrongFlac);
  const goodVideo = hashFile(video), badVideo = hashFile(wrongVideo);
  const bind = (name, sha256) => {
    const file = input.loc(name);
    const v2 = JSON.parse(fs.readFileSync(input.mixReport, 'utf8'));
    v2.receipt.outputSha256 = sha256;
    v2.inputs[0].sha256 = sha256;
    json(file, v2);
    return file;
  };
  const goodReport = bind('approved-v2.json', goodAudio), wrongReport = bind('alternate-v2.json', badAudio);
  const request = (dir, picture, mix, report) => ({
    ...input, video: picture, flac: mix, mixReport: report,
    output: path.join(dir, 'candidate.mp4'), receipt: path.join(dir, 'candidate.json'),
    approved: { frames, fps: FPS, videoSha256: hashFile(picture), mixReportSha256: hashFile(report) },
  });
  const control = produceStage3Mux(request(input.loc('.'), video, flac, goodReport));
  const wrong = produceStage3Mux(request(altOut, wrongVideo, wrongFlac, wrongReport));
  assert.deepEqual(control.record.video.coded, wrong.record.video.coded, 'H.264 metadata must not identify the different picture');
  assert.notEqual(control.record.video.orderedSha256, wrong.record.video.orderedSha256);
  assert.notEqual(control.record.audio.orderedSha256, wrong.record.audio.orderedSha256);
  const attempt = request(out, video, flac, goodReport);
  const swap = (normal, other, hold, action) => {
    fs.renameSync(normal, hold);
    fs.renameSync(other, normal);
    try { return action(); }
    finally {
      fs.renameSync(normal, other);
      fs.renameSync(hold, normal);
    }
  };
  const real = cp.spawnSync;
  const during = (filter, callback, action) => {
    let attempts = 0;
    cp.spawnSync = (command, args, options) => {
      if (command !== filter) return real(command, args, options);
      attempts++;
      return callback(args, options, () => real(command, args, options));
    };
    syncBuiltinESMExports();
    try { return { value: action(), attempts }; }
    finally { cp.spawnSync = real; syncBuiltinESMExports(); }
  };
  const produced = during('ffmpeg', (args, options, child) => swap(live, alternate, parked, () => {
    assert.equal(hashFile(video), badVideo);
    assert.equal(hashFile(flac), badAudio);
    const src = args.flatMap((part, i) => part === '-i' ? [args[i + 1]] : []);
    assert.deepEqual(src, ['/proc/self/fd/3', '/proc/self/fd/4']);
    assert.equal(args.at(-1), '/proc/self/fd/5');
    assert(options.stdio.slice(3).every((fd) => fs.readlinkSync(`/proc/self/fd/${fd}`).includes('.stage3-mux-')));
    return child();
  }), () => produceStage3Mux(attempt));
  assert.equal(produced.attempts, 1);
  assert.deepEqual(produced.value.record, control.record);
  assert.equal(produced.value.receiptSha256, control.receiptSha256);
  assert.equal(hashFile(flac), goodAudio);
  assert.equal(hashFile(video), goodVideo);
  const verified = during('ffprobe', (args, options, child) => swap(live, alternate, parked,
    () => swap(out, altOut, parkOut, () => {
      assert.equal(hashFile(attempt.output), wrong.record.outputSha256);
      assert.equal(args.at(-1), '/proc/self/fd/3');
      assert(fs.readlinkSync(`/proc/self/fd/${options.stdio[3]}`).includes('.stage3-mux-'));
      return child();
    })), () => verifyStage3Mux({ ...attempt, receiptSha256: produced.value.receiptSha256 }));
  assert(verified.attempts >= 8);
  assert.deepEqual(verified.value, control.record);
});
