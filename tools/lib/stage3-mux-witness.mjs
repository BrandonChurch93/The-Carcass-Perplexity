import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { cardMediaSha256, cardPaths, sameCardPaths } from './card-web-receipt.mjs';
import { RECIPE_SCHEMA } from './mix-receipt.mjs';
import { exactStage3Endpoint } from './stage3-mp4-endpoint.mjs';

// Standalone engineering witness. These inputs must already be approved
// elsewhere. This module issues neither a freeze nor a caption/mix approval.
const SCHEMA = 'carcass/stage3-mux-witness 1';
const RATE = 48000;
const PART = 1024;
const AAC_LC_STEREO_ASC = 'SHA256:b3108813350006ef07740046fab14af9c374938867d16db02fe1a8baa5e72f10';
const HEX = /^[a-f0-9]{64}$/;
const PROBE_HEX = /^SHA256:[a-f0-9]{64}$/;
const digest = (data) => createHash('sha256').update(data).digest('hex');
const orderedDigest = (data) => digest(JSON.stringify(data));
const need = (ok, message) => { if (!ok) throw new Error(message); };
const isDigest = (value) => typeof value === 'string' && HEX.test(value);
const integer = (value) => Number.isSafeInteger(value) && value > 0;
const fileRoles = ['video', 'flac', 'mixReport', 'output', 'receipt'];
const noFollowRead = fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK;
const stamp = (s) => [s.dev, s.ino, s.mode, s.size, s.mtimeNs, s.ctimeNs].join(':');
const fdPath = (fd) => `/proc/self/fd/${fd}`;

function tool(cmd, args, fds) {
  const run = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: 120_000,
    stdio: ['ignore', 'pipe', 'pipe', ...fds] });
  need(!run.error && run.status === 0 && !run.stderr.trim(), `${cmd} failed in the stage-3 witness: ${run.stderr?.trim().slice(0, 300) || run.error?.message || run.status}.`);
  return run.stdout;
}
const probe = (fd, ...args) => JSON.parse(tool('ffprobe', ['-v', 'error', ...args, '-of', 'json', fdPath(3)], [fd]));
// -y can only reopen the precreated private output inode (child fd 5).
const ffmpeg = (video, flac, output, ...args) => tool('ffmpeg', ['-v', 'error', '-nostdin', '-xerror', '-y',
  '-i', fdPath(3), '-i', fdPath(4), ...args, fdPath(5)], [video, flac, output]);

function withStage(dir, action) {
  need(process.platform === 'linux' && fs.existsSync('/proc/self/fd'), 'The stage-3 witness requires Linux seekable inherited file descriptors.');
  const temp = fs.mkdtempSync(path.join(dir, '.stage3-mux-'));
  const fds = [];
  try {
    return action(temp, (fd) => { fds.push(fd); return fd; });
  } finally {
    for (const fd of fds) { try { fs.closeSync(fd); } catch {} }
    try { fs.rmSync(temp, { recursive: true, force: true }); } catch {}
  }
}

function openPinned(p) {
  const fd = fs.openSync(p.file, noFollowRead);
  const stat = fs.fstatSync(fd, { bigint: true });
  if (!stat.isFile() || stat.size <= 0n || stamp(stat) !== p.stamp) {
    fs.closeSync(fd);
    throw new Error(`Stage-3 file changed while opening: ${p.file}.`);
  }
  return fd;
}

// Independent reads at explicit offsets keep descriptor position immaterial.
// Stock, seekable MP4 must not be sent through a non-seekable pipe.
function walkFd(fd, onBytes) {
  const before = fs.fstatSync(fd, { bigint: true });
  need(before.isFile() && before.size > 0n && before.size <= BigInt(Number.MAX_SAFE_INTEGER), 'Invalid stage-3 media file.');
  const bytes = Buffer.alloc(1024 * 1024);
  const size = Number(before.size);
  let position = 0;
  while (position < size) {
    const n = fs.readSync(fd, bytes, 0, Math.min(bytes.length, size - position), position);
    need(n > 0, 'A stage-3 media descriptor truncated while reading.');
    onBytes(bytes.subarray(0, n));
    position += n;
  }
  need(stamp(fs.fstatSync(fd, { bigint: true })) === stamp(before),
    'A stage-3 media descriptor changed while reading.');
}

function hashFd(fd) {
  const h = createHash('sha256');
  walkFd(fd, (bytes) => h.update(bytes));
  return h.digest('hex');
}

// Preserve exact bytes first; a stable re-open of an external name is not a
// proof that a child saw those bytes. The child receives only a private fd.
function approvedCopy(loc, expected, label, extension, dir, keep, message) {
  const from = openPinned(loc);
  try {
    const dest = path.join(dir, `${label}-${expected}.${extension}`);
    const to = fs.openSync(dest, 'wx+', 0o600);
    try {
      walkFd(from, (bytes) => {
        for (let offset = 0; offset < bytes.length;) {
          const n = fs.writeSync(to, bytes, offset, bytes.length - offset);
          need(n > 0, 'Could not stage the approved media bytes.');
          offset += n;
        }
      });
      fs.fchmodSync(to, 0o400);
      const pinned = keep(fs.openSync(fdPath(to), fs.constants.O_RDONLY));
      need(hashFd(pinned) === expected, message);
      sameCardPaths([loc]);
      return pinned;
    } finally {
      fs.closeSync(to);
    }
  } finally {
    fs.closeSync(from);
  }
}

const streams = (file, format, wanted) => {
  const p = probe(file, '-show_entries', 'format=format_name:stream=codec_name,time_base,sample_rate,channels,start_pts,duration_ts');
  need(p.format?.format_name?.split(',').includes(format) && Array.isArray(p.streams) &&
    isDeepStrictEqual(p.streams.map((s) => s.codec_name), wanted), 'Unexpected stage-3 stream layout or container.');
  return p.streams;
};
const packets = (file, kind) => probe(file, '-select_streams', `${kind}:0`, '-show_streams', '-show_packets',
  '-show_data_hash', 'sha256', '-show_entries',
  'stream=codec_name,codec_tag_string,extradata_hash,extradata_size,profile,level,width,height,pix_fmt,sample_aspect_ratio,color_space,color_transfer,color_primaries,color_range,r_frame_rate,avg_frame_rate,time_base,sample_rate,channels,channel_layout,start_pts,duration_ts:packet=pts,dts,duration,size,flags,data_hash:packet_side_data:stream_side_data=side_data_type');
const payload = (p) => integer(Number(p.size)) && PROBE_HEX.test(p.data_hash) && typeof p.flags === 'string';
const packetRow = ({ pts, dts, duration, size, flags, data_hash, side_data_list }) =>
  [pts, dts, duration, size, flags, data_hash, side_data_list ?? []];

function videoEvidence(file, frames, fps) {
  const { streams: [s], packets: p } = packets(file, 'v');
  const match = /^1\/([1-9]\d*)$/.exec(s.time_base);
  const scale = Number(match?.[1]);
  const step = scale / fps;
  const ticks = frames * step;
  need(integer(scale) && scale <= 0x7fffffff && integer(step) && integer(ticks) && s.codec_name === 'h264' &&
    s.codec_tag_string === 'avc1' && s.pix_fmt === 'yuv420p' && integer(s.width) && integer(s.height) &&
    s.color_space === 'bt709' && s.color_transfer === 'bt709' && s.color_primaries === 'bt709' && s.color_range === 'tv' &&
    !s.side_data_list?.some((d) => d.side_data_type === 'Display Matrix') && s.start_pts === 0 && s.duration_ts === ticks &&
    s.r_frame_rate === `${fps}/1` && s.avg_frame_rate === `${fps}/1` && integer(s.extradata_size) &&
    PROBE_HEX.test(s.extradata_hash), 'Wrong stage-3 H.264 stream properties or exact presentation duration.');
  need(p.length === frames && p[0].pts === 0 && p[0].dts <= 0 && p.every((row, i) => payload(row) &&
    Number.isSafeInteger(row.pts) && Number.isSafeInteger(row.dts) && row.duration === step &&
    row.dts === p[0].dts + i * step), 'Wrong stage-3 H.264 packet count, timing or payload.');
  const observed = probe(file, '-select_streams', 'v:0', '-show_frames', '-show_entries',
    'frame=pts,best_effort_timestamp,width,height,pix_fmt').frames;
  need(observed?.length === frames && observed.every((f, i) => f.pts === i * step && f.best_effort_timestamp === f.pts &&
    f.width === s.width && f.height === s.height && f.pix_fmt === s.pix_fmt), 'Wrong stage-3 H.264 decoded presentation grid.');
  const { tags: ignored, ...coded } = s;
  return { coded, scale, ticks, mediaStart: Math.abs(p[0].dts), orderedSha256: orderedDigest(p.map(packetRow)) };
}

function flacClock(file, samples) {
  const [s] = streams(file, 'flac', ['flac']);
  need(s.sample_rate === String(RATE) && s.channels === 2 && s.time_base === '1/48000' &&
    s.start_pts === 0 && s.duration_ts === samples, 'The bound FLAC must contain exactly the stereo 48 kHz cut span.');
  const decoded = probe(file, '-select_streams', 'a:0', '-show_frames', '-show_entries', 'frame=pts,nb_samples').frames;
  let end = 0;
  for (const f of decoded ?? []) {
    need(f.pts === end && integer(f.nb_samples), 'Noncontiguous FLAC decoded samples.');
    end += f.nb_samples;
  }
  need(end === samples, 'The bound FLAC does not decode to the exact sample count.');
}

function aacEvidence(file, samples) {
  const { streams: [s], packets: p } = packets(file, 'a');
  need(s.codec_name === 'aac' && s.profile === 'LC' && s.channels === 2 && s.channel_layout === 'stereo' &&
    s.sample_rate === String(RATE) && s.time_base === '1/48000' && s.start_pts === 0 && s.duration_ts === samples &&
    s.extradata_size === 5 && s.extradata_hash === AAC_LC_STEREO_ASC, 'Wrong stage-3 AAC ASC, stream layout or presentation duration.');
  const count = Math.ceil(samples / PART);
  const duration = (pts) => Math.min(PART, samples - pts);
  const skip = [{ side_data_type: 'Skip Samples', skip_samples: PART, discard_padding: 0, skip_reason: 0, discard_reason: 0 }];
  need(p.length === count + 1 && p.every((row, i) => {
    const pts = (i - 1) * PART;
    return payload(row) && row.pts === pts && row.dts === pts && row.duration === duration(pts) &&
      isDeepStrictEqual(row.side_data_list ?? [], i === 0 ? skip : []);
  }), 'Wrong stage-3 AAC packet clock, priming or packet endpoint.');
  const decoded = probe(file, '-select_streams', 'a:0', '-show_frames', '-show_entries',
    'frame=pts,best_effort_timestamp,duration,nb_samples').frames;
  need(decoded?.length === count && decoded.every((f, i) => f.pts === i * PART && f.best_effort_timestamp === f.pts &&
    f.duration === duration(f.pts) && f.nb_samples === PART), 'Wrong stage-3 AAC decoded PTS, priming or decoded presentation endpoint.');
  return {
    ascSha256: s.extradata_hash.slice(7), orderedSha256: orderedDigest(p.map(packetRow)), packetCount: p.length,
    primingSamples: PART, presentationSamples: samples, decodedTailPadSamples: count * PART - samples,
  };
}

function options(input, existing) {
  const paths = cardPaths(Object.fromEntries(fileRoles.map((role, i) => {
    need(typeof input[role] === 'string' && path.isAbsolute(input[role]), 'Stage-3 paths must be absolute.');
    return [role, [path.resolve(input[role]), i < 3 || existing]];
  })), { separateAncestors: true });
  for (const p of Object.values(paths)) need(p.file === p.requested, 'Redirected stage-3 paths are not supported.');
  const { videoSha256, mixReportSha256, frames, fps } = input.approved ?? {};
  const frameSamples = RATE / fps;
  const samples = frames * frameSamples;
  need(isDigest(videoSha256) && isDigest(mixReportSha256) && integer(frames) && integer(fps) &&
    integer(frameSamples) && integer(samples), 'Stage-3 requires independently approved bake and mix report digests and an exact sample span.');
  return { paths, frames, fps, samples, videoSha256, mixReportSha256 };
}

function boundInputs(opts) {
  const { paths, videoSha256, mixReportSha256, samples, frames, fps } = opts;
  const readRecord = (p, expected) => {
    const fd = openPinned(p);
    try {
      const s = fs.fstatSync(fd, { bigint: true });
      need(stamp(s) === p.stamp && s.size < 1024n * 1024n, 'Invalid or changed stage-3 record.');
      const bytes = Buffer.alloc(Number(s.size) + 1);
      let count = 0, n;
      while (count < bytes.length && (n = fs.readSync(fd, bytes, count, bytes.length - count, null)) > 0) count += n;
      sameCardPaths([p]);
      const raw = bytes.subarray(0, count);
      need(count === Number(s.size) && digest(raw) === expected, 'The externally approved stage-3 record SHA-256 does not match.');
      return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
    } finally {
      fs.closeSync(fd);
    }
  };
  const report = readRecord(paths.mixReport, mixReportSha256);
  const flacSha256 = report?.receipt?.outputSha256;
  need(report?.schema === 'carcass/mix 1' && report.file === 'audio/mix/mix.flac' && report.sampleRate === RATE &&
    report.channels === 2 && report.receipt?.schema === RECIPE_SCHEMA && isDigest(report.receipt.recipeSha256) &&
    isDigest(flacSha256), 'An independently approved stage-3 v2 mix report is required.');
  sameCardPaths([paths.video, paths.flac, paths.mixReport]);
  return { readRecord, inputs: { videoSha256, mixReportSha256, flacSha256, frames, fps, samples } };
}

function approvedSources(paths, inputs, temp, keep) {
  return {
    pictureFd: approvedCopy(paths.video, inputs.videoSha256, 'bake', 'mp4', temp, keep, 'The approved caption-bake SHA-256 does not match.'),
    flacFd: approvedCopy(paths.flac, inputs.flacSha256, 'mix', 'flac', temp, keep, 'The FLAC SHA-256 does not match the approved v2 mix report.'),
  };
}

function observeSource({ pictureFd, flacFd }, inputs) {
  streams(pictureFd, 'mp4', ['h264']);
  const video = videoEvidence(pictureFd, inputs.frames, inputs.fps);
  exactStage3Endpoint(pictureFd, inputs.samples, video.scale, video.ticks, video.mediaStart, false);
  flacClock(flacFd, inputs.samples);
  return video;
}

function observeOutput(file, inputs, video) {
  streams(file, 'mp4', ['h264', 'aac']);
  exactStage3Endpoint(file, inputs.samples, video.scale, video.ticks, video.mediaStart, true);
  need(isDeepStrictEqual(videoEvidence(file, inputs.frames, inputs.fps), video),
    'The ordered H.264 packets, AVC configuration or display grid differ from the approved bake.');
  return aacEvidence(file, inputs.samples);
}

// Verification requires the digest of a separately trusted producer receipt.
// No checked JSON by itself establishes caption, mix, picture, or freeze approval.
export function verifyStage3Mux(input) {
  const opts = options(input, true);
  const { paths } = opts;
  const { receiptSha256 } = input;
  need(isDigest(receiptSha256), 'A separately approved stage-3 producer receipt SHA-256 is required.');
  const { inputs, readRecord } = boundInputs(opts);
  const record = readRecord(paths.receipt, receiptSha256);
  need(record?.schema === SCHEMA && isDigest(record.outputSha256) &&
    isDeepStrictEqual(record.inputs, inputs), 'Wrong stage-3 producer receipt or input binding.');
  return withStage(os.tmpdir(), (temp, keep) => {
    const approved = approvedSources(paths, inputs, temp, keep);
    const output = approvedCopy(paths.output, record.outputSha256, 'mux', 'mp4', temp, keep, 'The exact stage-3 container digest does not match.');
    const video = observeSource(approved, inputs);
    const audio = observeOutput(output, inputs, video);
    need(isDeepStrictEqual({ schema: SCHEMA, inputs, outputSha256: record.outputSha256, video, audio }, record),
      'The stage-3 producer receipt does not match observed H.264 and ordered AAC evidence.');
    sameCardPaths(paths);
    return record;
  });
}

// No replacement of existing outcomes. Publish a checked media file and then
// its receipt, each atomically, in one physical destination directory.
export function produceStage3Mux(input) {
  const opts = options(input, false);
  const { paths } = opts;
  const dir = path.dirname(paths.output.file);
  need(path.dirname(paths.receipt.file) === dir && fs.statSync(dir).isDirectory() &&
    !paths.output.inode && !paths.receipt.inode, 'Stage-3 needs distinct vacant output and receipt paths in one existing directory.');
  const { inputs } = boundInputs(opts);
  return withStage(dir, (temp, keep) => {
    const approved = approvedSources(paths, inputs, temp, keep);
    const video = observeSource(approved, inputs);
    const candidate = path.join(temp, 'candidate.mp4');
    const finalRecord = path.join(temp, 'receipt.json');
    const writing = keep(fs.openSync(candidate, 'wx+', 0o600));
    ffmpeg(approved.pictureFd, approved.flacFd, writing, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy',
      '-c:a', 'aac', '-b:a', '320k', '-ar', String(RATE), '-ac', '2', '-flags:a', '+bitexact',
      '-fflags', '+bitexact', '-map_metadata', '-1', '-map_chapters', '-1', '-movflags', '+faststart',
      '-use_editlist', '1', '-avoid_negative_ts', 'disabled', '-video_track_timescale', String(video.scale),
      '-movie_timescale', String(RATE), '-f', 'mp4');
    fs.fchmodSync(writing, 0o400);
    const observed = keep(fs.openSync(fdPath(writing), fs.constants.O_RDONLY));
    const staged = cardPaths({ candidate: [candidate] });
    need(stamp(fs.fstatSync(observed, { bigint: true })) === staged.candidate.stamp, 'The private stage-3 candidate path changed.');
    const audio = observeOutput(observed, inputs, video);
    const record = { schema: SCHEMA, inputs, outputSha256: hashFd(observed), video, audio };
    const bytes = Buffer.from(JSON.stringify(record, null, 2) + '\n');
    fs.writeFileSync(finalRecord, bytes, { flag: 'wx' });
    const stagedReceipt = cardPaths({ finalRecord: [finalRecord] }).finalRecord;
    sameCardPaths(paths);
    sameCardPaths(staged);
    fs.linkSync(candidate, paths.output.file);
    const promoted = cardPaths({ output: [paths.output.file] }).output;
    need(promoted.file === paths.output.file && promoted.parentId === paths.output.parentId &&
      promoted.inode === staged.candidate.inode && cardMediaSha256(promoted.file) === record.outputSha256,
    'The published stage-3 media changed before receipt issuance.');
    sameCardPaths([paths.video, paths.flac, paths.mixReport, paths.receipt, promoted, stagedReceipt]);
    fs.linkSync(finalRecord, paths.receipt.file);
    return { receiptSha256: digest(bytes), record };
  });
}
