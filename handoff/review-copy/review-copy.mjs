#!/usr/bin/env node
// The Carcass, review copy, fallback script.
//
// It reads the pieces of one drawing in the listed order, lays the 18 captions
// over the bottom band, copies the final sound in, and writes two files: the
// film at full size and a smaller copy. It only reads the pieces and the three
// inputs. It writes only inside its own output folder, never inside the film
// clone, the work folder or the report clone.
//
// No package is needed: Node 18 or newer, ffmpeg and ffprobe.
// Every number comes from the list beside it (pieces.json).
// The last line it prints is `REVIEW COPY: DONE ...` or `REVIEW COPY: STOP <reason>`.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = 'C:/Users/Brandon/Desktop/The-Carcass-4K';
const RELEASE_LIMIT = 2147483648;
const STRICT = ['-nostdin', '-hide_banner', '-loglevel', 'error', '-xerror', '-err_detect', 'explode'];
// Label the samples, never convert them. Every input gets the same labels and
// whole-number time stamps by frame count before the three meet in maskedmerge.
// Without equal labels ffmpeg may convert the opacity on its own, and a faint
// veil would lie over the caption band of the whole film.
const TAG = 'setparams=range=limited:colorspace=bt709:color_primaries=bt709:color_trc=bt709';
const STAMP = `settb=expr=1/60000,setpts=N*1000,${TAG}`;

class Stop extends Error {}
const need = (ok, why) => { if (!ok) throw new Stop(why); };
const oneLine = (s) => String(s).replace(/\s+/g, ' ').trim().slice(-700);
const live = new Set();
const unfinished = new Set();
let leftIn;
process.on('exit', () => { for (const p of live) { try { p.kill('SIGKILL'); } catch {} } });

let reportFile;
const say = (line) => {
  process.stdout.write(`${line}\n`);
  if (reportFile) fs.appendFileSync(reportFile, `${line}\n`);
};
// ffmpeg runs at log level error. A line it writes while it still ends with
// exit 0 is shown, not hidden, and the measured checks decide.
const note = (what, text) => { if (text.trim()) say(`NOTE ${what} wrote: ${oneLine(text)}`); };

function options(argv) {
  const known = new Set(['manifest', 'pieces-dir', 'inputs-dir', 'out-dir', 'ffmpeg-dir']);
  const o = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = String(argv[i] ?? '').replace(/^--/, '');
    need(String(argv[i]).startsWith('--') && known.has(key) && argv[i + 1] !== undefined,
      `unknown or incomplete option ${argv[i]}. Options: ${[...known].map((k) => `--${k} <value>`).join(' ')}`);
    o[key] = argv[i + 1];
  }
  return o;
}

function child(program, args, stdin) {
  const p = spawn(program, args, { stdio: [stdin ? 'pipe' : 'ignore', 'pipe', 'pipe'], windowsHide: true, shell: false });
  live.add(p);
  let err = '';
  p.stderr.on('data', (b) => { err = (err + b).slice(-8000); });
  const done = new Promise((resolve, reject) => {
    p.once('error', (e) => { live.delete(p); reject(new Stop(`${path.basename(program)} could not start: ${e.message}`)); });
    p.once('close', (code) => { live.delete(p); resolve(code); });
  });
  done.catch(() => {});
  return { p, done, err: () => err };
}

async function run(program, args, max = 64 * 1024 * 1024) {
  const c = child(program, args, false);
  const out = [];
  let total = 0;
  c.p.stdout.on('data', (b) => { total += b.length; if (total <= max) out.push(b); });
  const code = await c.done;
  need(total <= max, `${path.basename(program)} wrote more than ${max} bytes`);
  return { code, stdout: Buffer.concat(out), stderr: c.err() };
}

const sha256 = (file) => new Promise((resolve, reject) => {
  const h = createHash('sha256');
  fs.createReadStream(file, { highWaterMark: 4 * 1024 * 1024 })
    .on('data', (b) => h.update(b)).on('error', reject).on('end', () => resolve(h.digest('hex')));
});

async function same(file, want, what) {
  let st;
  try { st = fs.lstatSync(file); } catch { throw new Stop(`${what} is missing: ${file}`); }
  need(st.isFile() && st.nlink === 1 && st.size === want.bytes,
    `${what} ${path.basename(file)} is not a plain ${want.bytes}-byte file`);
  const got = await sha256(file);
  need(got === want.sha256, `${what} ${path.basename(file)} has SHA-256 ${got}, the list says ${want.sha256}`);
}

export async function main(argv, mend = null) {
  const opt = options(argv);
  const manifestFile = path.resolve(opt.manifest ?? path.join(HERE, 'pieces.json'));
  const M = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  if (mend) { M.chunks = mend.ready; M.names = mend.names; }
  const outDir = path.resolve(opt['out-dir'] ?? `${ROOT}/review-copy-fallback`);
  const piecesDir = path.resolve(opt['pieces-dir'] ?? `${ROOT}/work/capture-vulkan-2`);
  const inputsDir = path.resolve(opt['inputs-dir'] ?? path.join(outDir, 'inputs'));
  const tool = (name) => (opt['ffmpeg-dir']
    ? path.join(path.resolve(opt['ffmpeg-dir']), process.platform === 'win32' ? `${name}.exe` : name) : name);
  const FFMPEG = tool('ffmpeg'), FFPROBE = tool('ffprobe');

  // 1. The list.
  const W = M.width, H = M.height, N = M.frames, Y = M.band.y, BH = M.band.height, FRAME = W * H * 3 / 2;
  need(M.schema === 'the-carcass/review-copy-pieces/v1', 'this is not a list of pieces for the review copy');
  need(Number.isInteger(FRAME) && W % 2 === 0 && Y > 0 && Y % 2 === 0 && BH > 0 && BH % 2 === 0 && Y + BH === H,
    'the list gives a caption band that is not aligned to the picture');
  need(Array.isArray(M.chunks) && M.chunks.length > 0, 'the list holds no pieces');
  let next = 0;
  for (const c of M.chunks) {
    need(c.first === next && c.frames > 0 && c.last === c.first + c.frames - 1, `the list of pieces has a gap at piece ${c.index}`);
    next = c.last + 1;
  }
  need(next === N, `the listed pieces hold ${next} frames, the film has ${N}`);

  // 2. The folders. Nothing is written inside the film clone, the work folder or the report clone.
  const norm = (p) => path.resolve(p).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  const inside = (p, root) => norm(p) === norm(root) || norm(p).startsWith(`${norm(root)}/`);
  for (const root of [`${ROOT}/The-Carcass-Perplexity`, `${ROOT}/work`, `${ROOT}/The-Carcass-Report`, piecesDir]) {
    need(!inside(outDir, root), `the output folder ${outDir} lies inside ${root}. Choose a folder outside the film clone, the work folder and the report clone`);
  }
  const master = path.join(outDir, M.names.master), hd = path.join(outDir, M.names.hd);
  need(!fs.existsSync(master) && !fs.existsSync(hd),
    `a finished file is already there (${M.names.master} or ${M.names.hd} in ${outDir}). Nothing was overwritten`);
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*$/, '').replace('T', '-');
  const runDir = path.join(outDir, `run-${stamp}`);
  if (mend) fs.mkdirSync(runDir);
  else fs.mkdirSync(runDir, { recursive: true });
  reportFile = path.join(runDir, 'REVIEW-COPY-REPORT.txt');
  const began = Date.now();
  const clock = () => `${Math.round((Date.now() - began) / 1000)} s`;

  say(`REVIEW COPY: START ${new Date().toISOString()}`);
  say(`list: ${manifestFile} (${M.chunks.length} pieces, ${N} frames, ${W} x ${H}, band y ${Y} height ${BH})`);
  say(`pieces: ${piecesDir}`);
  say(`inputs: ${inputsDir}`);
  say(`output: ${outDir}`);
  say(`node: ${process.version}`);
  need(Number(process.versions.node.split('.')[0]) >= 18, 'this script needs Node 18 or newer');
  try {
    const s = fs.statfsSync(outDir), free = Number(s.bavail) * Number(s.bsize), want = N * 500000 + 3 * FRAME;
    say(`free space in the output folder: ${free} bytes (wanted: ${want})`);
    need(free >= want, `the output folder has ${free} bytes free and this run wants ${want}. Nothing was written`);
  } catch (e) { if (e instanceof Stop) throw e; say('free space in the output folder: not measured'); }
  for (const [name, exe] of [['ffmpeg', FFMPEG], ['ffprobe', FFPROBE]]) {
    const r = await run(exe, ['-version']);
    need(r.code === 0, `${name} -version failed: ${oneLine(r.stderr)}`);
    say(`${name}: ${r.stdout.toString().split(/\r?\n/)[0]}`);
  }

  // 3. The three inputs and every piece, by size and SHA-256.
  const colour = path.join(inputsDir, M.inputs.colour.name), alpha = path.join(inputsDir, M.inputs.alpha.name),
    aac = path.join(inputsDir, M.inputs.aac.name);
  await same(colour, M.inputs.colour, 'the Colour strip');
  await same(alpha, M.inputs.alpha, 'the Alpha strip');
  await same(aac, M.inputs.aac, 'the sound file');
  say(`inputs: 3 of 3 match the list by size and SHA-256 (${clock()})`);
  const source = (c) => mend ? c.absolute : path.join(piecesDir, c.file);
  let total = 0;
  for (const c of M.chunks) { mend?.checkHalt(); await same(source(c), c, 'piece'); total += c.bytes; }
  say(`pieces: ${M.chunks.length} of ${M.chunks.length} match the list by size and SHA-256, ${total} bytes (${clock()})`);

  const probe = async (file) => {
    const r = await run(FFPROBE, ['-v', 'error', '-count_packets', '-show_streams', '-show_format', '-of', 'json', file]);
    need(r.code === 0, `ffprobe failed on ${path.basename(file)}: ${oneLine(r.stderr)}`);
    return JSON.parse(r.stdout.toString());
  };
  const sound = (await probe(aac)).streams?.find((s) => s.codec_type === 'audio');
  need(sound?.codec_name === 'aac' && sound.sample_rate === '48000' && sound.channels === 2, 'the sound file is not AAC at 48 kHz in stereo');
  const soundPackets = Number(sound.nb_read_packets);
  say(`sound: aac, 48000 Hz, 2 channels, ${soundPackets} packets, start ${sound.start_time} s, ${sound.duration} s`);
  const packetRows = async (file, stream, fields, extra = []) => {
    const r = await run(FFPROBE, ['-v', 'error', '-select_streams', stream, '-show_packets', '-show_entries',
      `packet=${fields}`, '-of', 'json', ...extra, file]);
    need(r.code === 0, `packet check failed on ${path.basename(file)}: ${oneLine(r.stderr)}`);
    return JSON.parse(r.stdout).packets;
  };
  const audioHashes = async (file) => (await packetRows(file, 'a:0', 'data_hash', ['-show_data_hash', 'sha256'])).map((p) => p.data_hash);
  const pinnedAudio = mend ? await audioHashes(aac) : null;
  if (mend) need(pinnedAudio.length === soundPackets && pinnedAudio.every((v) => /^SHA256:[a-f0-9]{64}$/.test(v)),
    'the prepared sound does not have a valid SHA-256 for every packet');

  const RAWIN = ['-f', 'rawvideo', '-pixel_format', 'yuv420p', '-video_size', `${W}x${H}`, '-framerate', '60', '-i', 'pipe:0'];
  const RAWOUT = ['-c:v', 'rawvideo', '-threads:v', '1', '-pix_fmt', 'yuv420p', '-fps_mode', 'passthrough', '-f', 'rawvideo'];
  const graph = (tail) => [
    `[0:v]${STAMP},split=2[topInput][bandInput]`,
    `[topInput]crop=iw:${Y}:0:0:exact=1[untouched]`,
    `[bandInput]crop=iw:${BH}:0:${Y}:exact=1[bottom]`,
    `[1:v]${STAMP}[colour]`,
    `[2:v]${STAMP}[opacity]`,
    '[bottom][colour][opacity]maskedmerge[covered]',
    `[untouched][covered]vstack=shortest=1,${TAG},setsar=1[composited]`,
    ...tail].join(';');

  // Each piece is decoded by its own ffmpeg and its raw frames go down one pipe
  // into the ffmpeg that composes and encodes. The bytes of each piece are
  // counted: a piece that gives one frame more or less than the list stops the run.
  async function pipePieces(list, sink, { tap, tick } = {}) {
    let gone;
    const sinkGone = new Promise((_, reject) => { gone = reject; });
    sinkGone.catch(() => {});
    let current;
    sink.p.stdin.on('error', () => {});
    sink.p.once('close', (code) => {
      current?.p.kill('SIGKILL');
      gone(new Stop(`ffmpeg ended (exit ${code}) before all pieces were in: ${oneLine(sink.err())}`));
    });
    let offset = 0;
    for (const c of list) {
      mend?.checkHalt();
      const dec = current = child(FFMPEG, [...STRICT, '-threads', '4', '-i', source(c), '-map', '0:v:0', '-an', ...RAWOUT, 'pipe:1'], false);
      let bytes = 0;
      dec.p.stdout.on('data', (b) => { tap?.(b, offset + bytes); bytes += b.length; tick?.(b.length); });
      dec.p.stdout.pipe(sink.p.stdin, { end: false });
      const code = await Promise.race([sinkGone, dec.done]);
      need(code === 0, `piece ${c.file} did not decode (exit ${code}): ${oneLine(dec.err())}`);
      note(`the decoder of ${c.file}`, dec.err());
      need(bytes === c.frames * FRAME, `piece ${c.file} gave ${bytes / FRAME} frames, the list says ${c.frames}`);
      offset += bytes;
    }
    current = undefined;
    sink.p.stdin.end();
  }

  // 4. The caption step, proved on the first piece before anything is encoded.
  // A frame without a caption must leave the step unchanged in every byte.
  // A frame with a caption must keep every byte above the band and change inside it.
  {
    const { clear, caption, minChanged } = M.audit;
    need(Number.isInteger(clear) && Number.isInteger(caption) && clear >= 0 && clear < caption && caption < N,
      'the two check frames are not frames of the film');
    const head = M.chunks.filter((c) => c.first <= caption);
    const auditFile = path.join(runDir, 'caption-step-check.yuv');
    unfinished.add(auditFile);
    const kept = new Map([[clear, Buffer.alloc(FRAME)], [caption, Buffer.alloc(FRAME)]]);
    const tap = (b, at) => {
      for (const [f, buf] of kept) {
        const s = Math.max(at, f * FRAME), e = Math.min(at + b.length, (f + 1) * FRAME);
        if (s < e) b.copy(buf, s - f * FRAME, s - at, e - at);
      }
    };
    const sink = child(FFMPEG, [...STRICT, '-n', '-noauto_conversion_filters', '-filter_complex_threads', '4', ...RAWIN,
      '-threads', '2', '-i', colour, '-threads', '2', '-i', alpha,
      '-filter_complex', graph([`[composited]select='eq(n,${clear})+eq(n,${caption})'[audit]`]),
      '-map', '[audit]', '-an', ...RAWOUT, auditFile], true);
    sink.p.stdout.resume();
    await pipePieces(head, sink, { tap });
    const code = await sink.done;
    need(code === 0, `the caption step ended with exit ${code}: ${oneLine(sink.err())}`);
    note('the caption step', sink.err());
    const out = fs.readFileSync(auditFile);
    need(out.length === 2 * FRAME, `the caption step check wrote ${out.length} bytes, two frames are ${2 * FRAME}`);
    const a = out.subarray(0, FRAME), b = out.subarray(FRAME), src = kept.get(caption);
    need(a.equals(kept.get(clear)),
      `frame ${clear} carries no caption and must leave the caption step unchanged in every byte. It did not: this is the veil. Nothing was encoded`);
    const planes = [[0, W, Y, H], [W * H, W / 2, Y / 2, H / 2], [W * H + (W / 2) * (H / 2), W / 2, Y / 2, H / 2]];
    for (const [at, w, rows] of planes) {
      need(b.subarray(at, at + w * rows).equals(src.subarray(at, at + w * rows)), `frame ${caption}: the picture above the caption band changed. Nothing was encoded`);
    }
    let changed = 0;
    for (let i = W * Y; i < W * H; i++) if (b[i] !== src[i]) changed++;
    need(changed >= minChanged, `frame ${caption} should carry a caption, but only ${changed} samples of its band changed. Nothing was encoded`);
    fs.rmSync(auditFile);
    unfinished.delete(auditFile);
    say(`caption step: frame ${clear} unchanged in every byte, frame ${caption} unchanged above the band and ${changed} samples changed inside it (${clock()})`);
  }

  // 5. The film, once, whole.
  const partMaster = path.join(runDir, `partial-${M.names.master}`), partHd = path.join(runDir, `partial-${M.names.hd}`);
  unfinished.add(partMaster);
  unfinished.add(partHd);
  const enc = (crf) => ['-c:v', 'libx264', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-crf', String(crf), '-g', '60', '-flags:v', '+cgop+bitexact',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];
  const mux = (label, where, video) => ['-map', `[${label}]`, '-map', '3:a:0', ...video, '-fps_mode', 'passthrough', '-c:a', 'copy',
    '-disposition:v', 'default', '-disposition:a', 'default', '-map_metadata', '-1', '-map_chapters', '-1', '-fflags', '+bitexact',
    '-movflags', '+faststart+write_colr', '-use_editlist', '1', '-movie_timescale', '48000', '-video_track_timescale', '60000', '-f', 'mp4', where];
  {
    const sink = child(FFMPEG, [...STRICT, '-n', '-noauto_conversion_filters', '-filter_complex_threads', '4', '-progress', 'pipe:1', ...RAWIN,
      '-threads', '2', '-i', colour, '-threads', '2', '-i', alpha, '-i', aac,
      '-filter_complex', graph(['[composited]split=2[master][smaller]',
        `[smaller]scale=${M.hd.width}:${M.hd.height}:flags=lanczos,${TAG},setsar=1[hd]`]),
      ...mux('master', partMaster, enc(M.crf.master)), ...mux('hd', partHd, enc(M.crf.hd))], true);
    let encoded = 0, text = '', piped = 0, last = Date.now();
    sink.p.stdout.on('data', (b) => {
      text = (text + b).slice(-2000);
      const m = [...text.matchAll(/^frame=\s*(\d+)/gm)].pop();
      if (m) encoded = Number(m[1]);
    });
    const started = Date.now();
    const timer = setInterval(() => {
      const frames = Math.floor(piped / FRAME), secs = (Date.now() - started) / 1000;
      const left = frames > 0 ? Math.round(secs * (N - frames) / frames) : 0;
      say(`PROGRESS ${frames} of ${N} frames in, ${encoded} encoded, ${Math.round(secs)} s, about ${left} s left`);
      if (Date.now() - last > 20 * 60 * 1000) {
        say('no frame moved for 20 minutes, stopping');
        for (const p of live) p.kill('SIGKILL');
      }
    }, 30000);
    try {
      await pipePieces(M.chunks, sink, { tick: (n) => { piped += n; last = Date.now(); } });
      const code = await sink.done;
      need(code === 0, `the encode ended with exit ${code}: ${oneLine(sink.err())}`);
      note('the encode', sink.err());
    } finally { clearInterval(timer); }
    unfinished.clear();
    leftIn = runDir;
    say(`encode: ${N} frames in, done in ${Math.round((Date.now() - started) / 1000)} s`);
  }

  // 6. What was written, measured.
  const check = async (file, w, h, name) => {
    const s = (await probe(file)).streams ?? [];
    need(s.length === 2 && s[0].codec_type === 'video' && s[1].codec_type === 'audio', `${name}: expected one picture stream and one sound stream`);
    const [v, a] = s;
    need(v.codec_name === 'h264' && v.width === w && v.height === h && v.pix_fmt === 'yuv420p', `${name}: not H.264 yuv420p at ${w} x ${h}`);
    need(v.r_frame_rate === '60/1' && v.avg_frame_rate === '60/1', `${name}: frame rate ${v.r_frame_rate} and ${v.avg_frame_rate}, not 60/1`);
    need(Number(v.nb_read_packets) === N, `${name}: ${v.nb_read_packets} picture frames, the film has ${N}`);
    need(Number(v.start_time) === 0, `${name}: the picture starts at ${v.start_time} s, not 0`);
    need(v.color_range === 'tv' && v.color_space === 'bt709', `${name}: colour labels ${v.color_range} ${v.color_space}, not tv bt709`);
    need(a.codec_name === 'aac' && a.sample_rate === '48000' && a.channels === 2, `${name}: the sound is not AAC at 48 kHz in stereo`);
    need(Number(a.nb_read_packets) === soundPackets, `${name}: ${a.nb_read_packets} sound packets, the sound file has ${soundPackets}`);
    need(Math.abs(Number(a.start_time) - Number(sound.start_time)) <= 0.05, `${name}: the sound starts at ${a.start_time} s, in the sound file at ${sound.start_time} s`);
    if (mend) {
      need(v.color_primaries === 'bt709' && v.color_transfer === 'bt709' && v.time_base === '1/60000',
        `${name}: incorrect BT.709 primaries or transfer, or incorrect time base`);
      const measured = await audioHashes(file);
      need(measured.length === pinnedAudio.length && measured.every((v, i) => v === pinnedAudio[i]),
        `${name}: copied AAC packet hashes differ from the prepared sound`);
      const packets = (await packetRows(file, 'v:0', 'pts,flags')).sort((a, b) => a.pts - b.pts);
      need(packets.length === N && packets.every((p, i) => p.pts === i * 1000),
        `${name}: video packets do not cover the exact 60 fps presentation grid`);
      const keys = packets.flatMap((p, i) => p.flags.includes('K') ? [i] : []);
      need(keys[0] === 0 && [...keys.slice(1), N].every((f, i) => f - keys[i] <= 60),
        `${name}: key frames are more than 60 frames apart`);
      say(`${name}: all ${N} presentation ticks, maximum key-frame gap ${Math.max(...[...keys.slice(1), N].map((f, i) => f - keys[i]))}, ${measured.length} AAC packet hashes match`);
    }
    const bytes = fs.statSync(file).size;
    say(`${name}: h264 yuv420p ${w} x ${h}, 60/1, ${v.nb_read_packets} frames, picture ${v.duration} s from ${v.start_time} s, sound ${a.nb_read_packets} packets ${a.duration} s from ${a.start_time} s, ${bytes} bytes`);
    return bytes;
  };
  const masterBytes = await check(partMaster, W, H, 'full size');
  const hdBytes = await check(partHd, M.hd.width, M.hd.height, 'smaller copy');
  // Recheck every source before making either output visible at its final name.
  for (const c of M.chunks) { mend?.checkHalt(); await same(source(c), c, 'after the run, piece'); }
  say(`pieces after the run: ${M.chunks.length} of ${M.chunks.length} still match the list by size and SHA-256`);
  mend?.checkHalt();
  need(!fs.existsSync(master) && !fs.existsSync(hd), 'a finished file appeared during the run. Nothing was overwritten');
  if (mend) {
    fs.writeFileSync(path.join(outDir, 'redrawn-pieces.txt'), mend.text, { flag: 'wx' });
    fs.linkSync(partMaster, master);
    fs.linkSync(partHd, hd);
    fs.unlinkSync(partMaster);
    fs.unlinkSync(partHd);
  } else {
    fs.renameSync(partMaster, master);
    fs.renameSync(partHd, hd);
  }
  leftIn = undefined;
  say(`full size: ${master}`);
  say(`full size SHA-256: ${await sha256(master)}`);
  say(`smaller copy: ${hd}`);
  say(`smaller copy SHA-256: ${await sha256(hd)}`);
  for (const [name, bytes] of [['full size', masterBytes], ['smaller copy', hdBytes]]) {
    say(`UPLOAD ${name}: ${bytes} bytes, ${bytes < RELEASE_LIMIT ? 'fits a GitHub release (under 2,147,483,648 bytes)' : 'does NOT fit a GitHub release, it stays on this PC'}`);
  }

  // 8. Stills at half size for the eye, one frame per caption and one without.
  // One pass over the finished film picks them by frame number, not by time.
  // A failure here does not undo the film.
  try {
    const stills = path.join(runDir, 'stills');
    fs.mkdirSync(stills);
    const list = [...M.stills].sort((a, b) => a - b);
    need(list.every((f) => Number.isInteger(f) && f >= 0 && f < N) && new Set(list).size === list.length, 'the list of stills is not a list of frames of the film');
    const r = await run(FFMPEG, [...STRICT, '-n', '-i', master, '-map', '0:v:0', '-an',
      '-vf', `select='${list.map((f) => `eq(n,${f})`).join('+')}',scale=${W / 2}:${H / 2}:flags=lanczos`,
      '-fps_mode', 'passthrough', '-pix_fmt', 'rgb24', '-c:v', 'png', '-f', 'image2', '-start_number', '0', path.join(stills, 'pick-%02d.png')]);
    need(r.code === 0, oneLine(r.stderr));
    list.forEach((f, i) => fs.renameSync(path.join(stills, `pick-${String(i).padStart(2, '0')}.png`),
      path.join(stills, `frame-${String(f).padStart(5, '0')}.png`)));
    say(`stills: ${list.length} frames at ${W / 2} x ${H / 2} in ${stills} (frame ${M.audit.clear} has no caption, the others have one)`);
  } catch (e) { say(`stills: not made (${oneLine(e.message)}). The film is not affected`); }

  say(`report: ${reportFile}`);
  say(`REVIEW COPY: DONE in ${clock()}. Watch ${master}`);
  return { master, hd, masterBytes, hdBytes };
}

export async function stopReview(e) {
  for (const p of live) { try { p.kill('SIGKILL'); } catch {} }
  if (unfinished.size) await new Promise((r) => { setTimeout(r, 1500); });
  for (const f of unfinished) {
    if (!fs.existsSync(f)) continue;
    try { fs.rmSync(f, { force: true }); say(`removed the unfinished file ${f}`); }
    catch { say(`could not remove the unfinished file ${f}. Delete it by hand`); }
  }
  if (leftIn) say(`the two encoded files stay in ${leftIn} under their partial names. They did not pass their checks`);
  say(`REVIEW COPY: STOP ${e instanceof Stop ? oneLine(e.message) : `unexpected: ${oneLine(e?.stack ?? e)}`}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(async (e) => { await stopReview(e); process.exitCode = 1; });
}
