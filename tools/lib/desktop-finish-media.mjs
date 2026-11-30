import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { videoArgs } from './film-core.mjs';
import { need, singleLine } from './desktop-proof.mjs';

export const RATE = 60;
export const VTB = 60000;
export const ATB = 48000;
export const STRICT = ['-nostdin', '-hide_banner', '-loglevel', 'error', '-xerror', '-err_detect', 'explode'];
const EMPTY = () => {};

export function start(program, args, { input = false, signal, stderrText, env } = {}) {
  signal?.throwIfAborted();
  const p = spawn(program, args, { shell: false, windowsHide: true, env, stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
  let stderr = '', error, stdinError;
  p.once('error', (e) => { error = e; });
  p.stdin?.on('error', (e) => { stdinError = e; });
  p.stderr.on('data', (b) => {
    stderr = (stderr + b.toString()).slice(-128 * 1024);
    stderrText?.(b.toString());
  });
  const kill = () => { p.stdin?.destroy(); p.kill('SIGKILL'); };
  const closed = new Promise((resolve) => p.once('close', (code, killed) => {
    signal?.removeEventListener('abort', kill);
    resolve({ code, killed, error, stdinError, stderr });
  }));
  signal?.addEventListener('abort', kill, { once: true });
  if (signal?.aborted) kill();
  const finish = async (label) => {
    const r = await closed;
    signal?.throwIfAborted();
    need(r.code === 0 && !r.error && !r.stdinError,
      `${label}: ${singleLine(r.error ?? (r.stderr.trim() || r.stdinError?.message || r.killed || `exit ${r.code}`))}`);
    return r;
  };
  return { p, closed, finish, kill };
}

export async function run(program, args, { signal, max = 16 * 1024 * 1024, input, ms = 16 * 60 * 1000, env } = {}) {
  const bounded = AbortSignal.timeout(ms);
  const s = start(program, args, { signal: signal ? AbortSignal.any([signal, bounded]) : bounded, input: input !== undefined, env });
  try {
    if (input !== undefined) s.p.stdin.end(input);
    let total = 0; const out = [];
    for await (const b of s.p.stdout) { total += b.length; need(total <= max, `Oversized ${program} proof output.`); out.push(b); }
    const result = await s.finish(`${program} ${args[0]}`);
    return { ...result, stdout: Buffer.concat(out, total) };
  } finally { s.kill(); await s.closed; }
}

export async function probe(file, args, signal) {
  const r = await run('ffprobe', ['-v', 'error', ...args, '-of', 'json', file], { signal });
  need(!r.stderr.trim(), `Decode/probe warning for ${path.basename(file)}: ${singleLine(r.stderr)}`);
  return JSON.parse(r.stdout.toString());
}

export const rawSize = (w, h) => w * h * 3 / 2;
export const rawin = (w, h) => ['-f', 'rawvideo', '-pixel_format', 'yuv420p', '-video_size', `${w}x${h}`, '-framerate', String(RATE), '-i', 'pipe:0'];
const rawout = ['-c:v', 'rawvideo', '-threads:v', '1', '-pix_fmt', 'yuv420p', '-fps_mode', 'passthrough', '-f', 'rawvideo', 'pipe:1'];
export const selectFrames = (indices) => `select=${indices.map((n) => `eq(n\\,${n})`).join('+')}`;

// Fixed-size frame assembler. No concatenation of large streams, no reuse of a
// buffer passed to a consumer, and never count a partial frame as a picture.
export async function readRawFrames(stream, bytes, expected, handle) {
  let n = 0, filled = 0, frame;
  for await (const data of stream) {
    let at = 0;
    while (at < data.length) {
      need(n < expected, `Decode emitted more than ${expected} frames.`);
      frame ??= Buffer.allocUnsafe(bytes);
      const count = Math.min(bytes - filled, data.length - at);
      data.copy(frame, filled, at, at + count);
      filled += count; at += count;
      if (filled === bytes) { await handle(frame, n++); frame = undefined; filled = 0; }
    }
  }
  need(n === expected && filled === 0, `Truncated raw decode: ${n}/${expected} frames, ${filled} orphan bytes.`);
  return n;
}

export async function decodeChunk(file, dims, frames, handle, signal) {
  const p = start('ffmpeg', [...STRICT, '-threads', '4', '-i', file, '-map', '0:v:0', '-an', ...rawout], { signal });
  try {
    await readRawFrames(p.p.stdout, rawSize(dims.width, dims.height), frames, handle);
    await p.finish(`Strict decode ${path.basename(file)}`);
  } finally { p.kill(); await p.closed; }
}

export async function decodeSampleDeck(file, dims, indices, signal) {
  const p = start('ffmpeg', [...STRICT, '-threads', '6', '-i', file, '-map', '0:v:0', '-an', '-vf', selectFrames(indices), ...rawout], { signal });
  const frames = new Map();
  try {
    await readRawFrames(p.p.stdout, rawSize(dims.width, dims.height), indices.length, (b, n) => frames.set(indices[n], b));
    await p.finish('Strict sample deck decode');
    return frames;
  } finally { p.kill(); await p.closed; }
}

export function writeFrame(child, frame, signal, ms = 5 * 60 * 1000) {
  const bounded = AbortSignal.timeout(ms);
  const s = signal ? AbortSignal.any([signal, bounded]) : bounded;
  s.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = () => reject(s.reason);
    s.addEventListener('abort', abort, { once: true });
    child.stdin.write(frame, (err) => {
      s.removeEventListener('abort', abort);
      if (err) reject(err); else resolve();
    });
  });
}

export async function scaleDeck(deck, dims, hd, signal) {
  const indices = [...deck.keys()];
  const p = start('ffmpeg', [...STRICT, ...rawin(dims.width, dims.height), '-map', '0:v:0',
    '-vf', `scale=${hd.width}:${hd.height}:flags=lanczos`, ...rawout], { input: true, signal });
  const scaled = new Map();
  const writing = (async () => {
    for (const at of indices) await writeFrame(p.p, deck.get(at), signal);
    p.p.stdin.end();
  })();
  const reading = readRawFrames(p.p.stdout, rawSize(hd.width, hd.height), indices.length, (b, n) => scaled.set(indices[n], b));
  try { await Promise.all([writing, reading]); await p.finish('Lanczos reference scaling'); return scaled; }
  finally { p.kill(); await p.closed; await Promise.allSettled([writing, reading]); }
}

export function bandGraph({ y, height, fullHeight, width }, hd, auditIndices) {
  need(y > 0 && y % 2 === 0 && width % 2 === 0 && height > 0 && height % 2 === 0 && y + height === fullHeight,
    'The band must be chroma-aligned and end at the bottom row.');
  // Integer frame ticks on every input. Doing N/(60*TB) in floating point
  // makes a few values one tick short, unsafe for maskedmerge frame sync.
  // Label existing samples, never convert matrices. Without equal metadata,
  // FFmpeg can insert a scaler and silently change colour or opacity codes.
  const stamp = 'settb=expr=1/60000,setpts=N*1000,setparams=range=limited:colorspace=bt709';
  const before = `[0:v]${stamp},split=2[topInput][bandInput]`;
  const split = ['[topInput]crop=iw:' + y + ':0:0:exact=1[untouched]',
    `[bandInput]crop=iw:${height}:0:${y}:exact=1[bottom]`];
  return [before, ...split,
    `[1:v]${stamp}[colour];[2:v]${stamp}[opacity]`,
    '[bottom][colour][opacity]maskedmerge[covered]',
    '[untouched][covered]vstack=shortest=1[composited]',
    ...(hd ? ['[composited]split=3[master][smaller][qa]', `[smaller]scale=${hd.width}:${hd.height}:flags=lanczos[hd]`,
      `[qa]${selectFrames(auditIndices)}[audit]`] : ['[composited]null[master]'])].join(';');
}

export function encoderArguments(cfg) {
  return {
    master: videoArgs(cfg, ['-crf', String(cfg.export.master.crf)], RATE),
    hd: videoArgs(cfg, ['-crf', String(cfg.export.hd.crf)], RATE),
  };
}

export function finishArguments({ cfg, dimensions, hd, band, clip, movies, samples, audit }) {
  const enc = encoderArguments(cfg);
  const graph = bandGraph({ ...band, fullHeight: dimensions.height }, hd, samples);
  const mux = (name, where, video) => ['-map', `[${name}]`, '-map', '3:a:0', ...video, '-fps_mode', 'passthrough', '-c:a', 'copy',
    '-map_metadata', '-1', '-map_chapters', '-1', '-fflags', '+bitexact', '-movflags', '+faststart', '-movie_timescale', String(ATB),
    '-video_track_timescale', String(VTB), '-f', 'mp4', where];
  return [...STRICT, '-n', '-noauto_conversion_filters', '-filter_complex_threads', '4', '-progress', 'pipe:1', ...rawin(dimensions.width, dimensions.height),
    '-threads', '2', '-i', clip.colour, '-threads', '2', '-i', clip.alpha, '-i', clip.aac, '-filter_complex', graph,
    ...mux('master', movies.master, enc.master), ...mux('hd', movies.hd, enc.hd), '-map', '[audit]', '-an',
    '-c:v', 'rawvideo', '-threads:v', '1', '-pix_fmt', 'yuv420p', '-fps_mode', 'passthrough', '-f', 'rawvideo', audit];
}

export function ptsGrid(pts, first, step, count, label) {
  need(pts.length === count && pts.every((p, i) => p === first + step * i),
    `${label} has a dropped/duplicated frame, nonzero start or wrong timestamp grid.`);
}

const goodColour = (x) => x === undefined || x === 'unknown' || x === 'bt709';
export async function videoAndPackets(file, dims, count, signal, { strip = false } = {}) {
  const m = await probe(file, ['-show_streams', '-show_format'], signal);
  const v = m.streams[0];
  const tb = strip ? Number(v?.time_base?.split('/')[1]) : VTB;
  const step = tb / RATE;
  need(Number.isInteger(step) && step > 0 && v?.time_base === `1/${tb}` && m.streams.length === (strip ? 1 : 2) && v.codec_type === 'video' && v.codec_name === 'h264' &&
    v.width === dims.width && v.height === dims.height && v.pix_fmt === 'yuv420p' && v.avg_frame_rate === '60/1' && v.r_frame_rate === '60/1' &&
    v.start_pts === 0 && Number(v.duration_ts) === count * step && Number(v.nb_frames) === count, `Unexpected video facts: ${path.basename(file)}.`);
  if (!strip) need(v.color_space === 'bt709' && v.color_range === 'tv' && goodColour(v.color_primaries) && goodColour(v.color_transfer),
    `Wrong BT.709 TV-range tags: ${path.basename(file)}.`);
  const { packets } = await probe(file, ['-select_streams', 'v:0', '-show_packets', '-show_entries', 'packet=pts,duration'], signal);
  need(packets.every((p) => Number(p.duration) === step), `Unexpected video packet durations: ${path.basename(file)}.`);
  ptsGrid(packets.map(({ pts }) => Number(pts)).sort((a,b) => a-b), 0, step, count, path.basename(file));
  return m;
}

export async function audioProof(file, count, signal) {
  const a = (await probe(file, ['-select_streams', 'a:0', '-show_streams'], signal)).streams[0];
  need(a?.codec_name === 'aac' && a.profile === 'LC' && a.sample_rate === '48000' && a.channels === 2 && a.channel_layout === 'stereo' &&
    a.time_base === '1/48000' && a.start_pts === 0 && Number(a.duration_ts) === count * 800, `Unexpected AAC timeline/format: ${path.basename(file)}.`);
  const { packets } = await probe(file, ['-select_streams', 'a:0', '-show_packets', '-show_data_hash', 'sha256', '-show_entries',
    'packet=pts,dts,duration,size,data_hash:packet_side_data=side_data_type,skip_samples,discard_padding'], signal);
  const first = packets[0], last = packets.at(-1);
  need(first?.pts === -1024 && first.side_data_list?.some((p) => p.skip_samples === 1024 && p.side_data_type === 'Skip Samples') &&
    last.pts + Number(last.duration) === count * 800, `Wrong AAC priming or end edit: ${path.basename(file)}.`);
  let at = -1024;
  for (const p of packets) {
    need(p.pts === at && p.dts === at && p.duration > 0 && /^SHA256:[\da-f]{64}$/i.test(p.data_hash), 'AAC packet order/hash is invalid.');
    at += Number(p.duration);
  }
  const packetSha256 = createHash('sha256').update(JSON.stringify(packets)).digest('hex');
  // The last coded AAC block may decode with normal zero-padding beyond the
  // track edit. Compare decoded samples only within the proven playback span.
  const pcm=start('ffmpeg',[...STRICT,'-i',file,'-map','0:a:0','-vn','-af',`atrim=end_sample=${at}`,
    '-c:a','pcm_s16le','-f','s16le','pipe:1'],{signal});
  const decoded=createHash('sha256'); let bytes=0;
  try {
    for await(const data of pcm.p.stdout){bytes+=data.length;need(bytes<=at*4,'AAC decoder exceeded the verified playback span.');decoded.update(data);}
    await pcm.finish(`Strict AAC decode ${path.basename(file)}`);
    need(bytes===at*4,`AAC decoded span is shorter than the timeline: ${path.basename(file)}.`);
  } finally { pcm.kill();await pcm.closed; }
  return { codec: a.codec_name, profile: a.profile, sampleRate: Number(a.sample_rate), channels: a.channels, duration: Number(a.duration),
    timelineSamples: at, playbackPcmSha256:decoded.digest('hex'), bitrate: Number(a.bit_rate), packets: packets.length, packetSha256, first, last };
}

export async function strictDecode(file, count, signal, { loudness = false } = {}) {
  const args = [...STRICT];
  if (loudness) args.splice(args.indexOf('error'), 1, 'info');
  const r = await run('ffmpeg', [...args, '-threads', '6', '-progress', 'pipe:1', '-i', file, '-map', '0:v:0', '-map', '0:a:0',
    ...(loudness ? ['-af', `atrim=end_sample=${count*800},ebur128=peak=true`] : []), '-fps_mode', 'passthrough', '-f', 'null', '-'], { signal, ms: 2 * 60 * 60 * 1000 });
  const progress = r.stdout.toString();
  need(progress.trim().endsWith('progress=end') && Number([...progress.matchAll(/^frame=(\d+)\s*$/gm)].at(-1)?.[1]) === count,
    `Strict decode did not count ${count} frames: ${path.basename(file)}.`);
  if (!loudness) return;
  const result = r.stderr.match(/Summary:[\s\S]*?\bI:\s+(-?\d+(?:\.\d+)?) LUFS[\s\S]*?True peak:\s*Peak:\s+(-?\d+(?:\.\d+)?) dBFS/);
  // Tiny rehearsals may have no 400 ms integration window or zero peak.
  need(result || count < 24, 'EBU R128 summary is missing.');
  return result ? { lufs: Number(result[1]), dbtp: Number(result[2]) } : { lufs: null, dbtp: null, note: 'Span too short for EBU R128 integration.' };
}

export async function isFastStart(file) {
  const fd = await fs.promises.open(file, 'r');
  try {
    const { size } = await fd.stat();
    const head = Buffer.alloc(16);
    let at = 0, sawMoov = false;
    while (at + 8 <= size) {
      const { bytesRead } = await fd.read(head, 0, Math.min(16, size - at), at);
      const kind = head.toString('ascii', 4, 8);
      let next = head.readUInt32BE(0);
      if (next === 1) { if (bytesRead < 16) return false; next = Number(head.readBigUInt64BE(8)); if (next < 16) return false; }
      else if (next === 0) next = size - at;
      if (!Number.isSafeInteger(next) || next < 8 || at + next > size) return false;
      if (kind === 'moov') sawMoov = true;
      if (kind === 'mdat') return sawMoov;
      at += next;
    }
    return false;
  } finally { await fd.close(); }
}
