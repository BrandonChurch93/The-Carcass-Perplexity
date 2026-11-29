import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import sharp from 'sharp';
import { report, tool, CUT_LIST } from './inputs.mjs';
import { ROOT } from '../lib/paths.mjs';
import { state } from '../lib/hash.mjs';
import { chunkPlan, filmUnit, joinRecord, psnr, stillRecord, webSize } from '../lib/film-core.mjs';
import { decodeFirst } from '../lib/film-run.mjs';
import { CARD_WEB_RECEIPT, cardMediaSha256, cardPaths, sameCardPaths, verifyCardWebReceipt } from '../lib/card-web-receipt.mjs';

const requireD6 = (ok, message) => { if (!ok) throw new Error(message); };
const named = /^[a-z\d][a-z\d._-]*$/i;
const digest = /^[a-f\d]{16}$/;
const present = (value) => typeof value === 'string' && value.trim().length > 0;
const rateIs = (value, fps) => {
  const r = /^(\d+)\/(\d+)$/.exec(value ?? '');
  return r && BigInt(r[2]) > 0n && BigInt(r[1]) === BigInt(fps) * BigInt(r[2]);
};

function cardInputs(root, files) {
  const { cardLoop: master, cardLoopWeb: web, cardStill: still } = files;
  requireD6([master, web, still].every((name) => typeof name === 'string' && named.test(name)) &&
    /\.mp4$/i.test(master) && /\.mp4$/i.test(web) && /\.jpe?g$/i.test(still) &&
    new Set([master, web, still]).size === 3, 'The configured D6 card names must be distinct MP4/MP4/JPEG basenames.');
  const work = 'out/work/loop';
  const names = {
    cut: CUT_LIST,
    workMaster: `${work}/${master}`, masterRecord: `${work}/${master}.json`,
    workWeb: `${work}/${web}`, webRecord: `${work}/${web}.json`,
    workStill: `${work}/${still}`, stillRecord: `${work}/${still}.json`,
    keptMaster: `deliver/film/${master}`, keptWeb: `deliver/${web}`, keptWebRecord: `deliver/${web}.json`,
    keptStill: `deliver/${still}`,
  };
  const paths = cardPaths(Object.fromEntries(Object.entries(names).map(([key, rel]) => [key, [path.join(root, rel)]])));
  for (const [role, loc] of Object.entries(paths)) {
    requireD6(loc.file === path.join(root, names[role]), `D6 path uses a redirected directory: ${names[role]}.`);
  }
  return paths;
}

// FFprobe's last decoded sample duration need not include an MP4 edit list's
// shorter presentation end. Read the independent, stock single-track timeline;
// seek over media payloads and reject unsupported fragmented or edited layouts.
function movieTimeline(file, invalid) {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const stat = fs.fstatSync(fd);
    const size = stat.size;
    requireD6(stat.isFile() && Number.isSafeInteger(size), invalid);
    const read = (offset, n, limit = size) => {
      requireD6(offset + n <= limit, invalid);
      const data = Buffer.alloc(n);
      requireD6(fs.readSync(fd, data, 0, n, offset) === n, invalid);
      return data;
    };
    const boxes = (start, end) => {
      const out = [];
      for (let i = start; i < end;) {
        const h = read(i, 8, end);
        let bytes = h.readUInt32BE(0);
        const header = bytes === 1 ? 16 : 8;
        if (bytes === 1) bytes = Number(read(i + 8, 8, end).readBigUInt64BE());
        if (bytes === 0) bytes = end - i;
        requireD6(Number.isSafeInteger(bytes) && bytes >= header && bytes <= end - i && out.length < 10_000, invalid);
        out.push({ kind: h.toString('latin1', 4), start: i + header, end: i + bytes });
        i += bytes;
      }
      return out;
    };
    const one = (all, kind, optional = false) => {
      const hits = all.filter((b) => b.kind === kind);
      requireD6(hits.length === 1 || (optional && !hits.length), invalid);
      return hits[0];
    };
    const children = (box) => boxes(box.start, box.end);
    const top = boxes(0, size);
    requireD6(!top.some((b) => b.kind === 'moof'), invalid);
    const movie = children(one(top, 'moov'));
    const track = children(one(movie, 'trak'));
    const header = (box) => {
      const data = (n) => read(box.start, n, box.end);
      const version = data(1)[0];
      requireD6(version === 0 || version === 1, invalid);
      return { data, version };
    };
    const mh = header(one(movie, 'mvhd'));
    const th = header(one(track, 'tkhd'));
    const scale = BigInt(mh.version ? mh.data(24).readUInt32BE(20) : mh.data(16).readUInt32BE(12));
    const end = mh.version ? mh.data(32).readBigUInt64BE(24) : BigInt(mh.data(20).readUInt32BE(16));
    const trackEnd = th.version ? th.data(36).readBigUInt64BE(28) : BigInt(th.data(24).readUInt32BE(20));
    requireD6(scale > 0n && end > 0n && trackEnd === end, invalid);
    const edits = one(track, 'edts', true);
    if (edits) {
      const edit = header(one(children(edits), 'elst'));
      const v1 = edit.version === 1;
      const data = edit.data(v1 ? 28 : 20);
      const editEnd = v1 ? data.readBigUInt64BE(8) : BigInt(data.readUInt32BE(8));
      const mediaTime = v1 ? data.readBigInt64BE(16) : BigInt(data.readInt32BE(12));
      requireD6(data.readUInt32BE(4) === 1 && editEnd === end && mediaTime >= 0n &&
        data.readUInt32BE(v1 ? 24 : 16) === 0x00010000, invalid);
    }
    return { scale, end };
  } finally {
    fs.closeSync(fd);
  }
}

const ceilDiv = (a, b) => (a + b - 1n) / b;
const between = (n, a, b) => n >= a && n <= b;
const micros = (value) => {
  const m = /^(\d+)\.(\d{6})$/.exec(value ?? '');
  return m ? BigInt(m[1]) * 1_000_000n + BigInt(m[2]) : -1n;
};

function checkDisplayEnd(file, format, stream, clock, count, fps, lastPts) {
  const invalid = `${path.basename(file)} has an invalid MP4 display endpoint for ${count} frames at ${fps} fps.`;
  const { scale, end } = movieTimeline(file, invalid);
  const [num, den] = clock.slice(1).map(BigInt);
  const frameTicks = num * BigInt(fps);
  const countTicks = BigInt(count) * den;
  const low = countTicks / frameTicks;
  const high = ceilDiv(countTicks, frameTicks);
  // Allow only the two native clock roundings (track samples, then movie ticks).
  requireD6(scale >= BigInt(fps) &&
    between(end, low * num * scale / den, ceilDiv(high * num * scale, den)), invalid);
  requireD6(stream.start_pts === 0 && Number.isSafeInteger(stream.duration_ts) &&
    stream.duration_ts > lastPts && micros(format.start_time) === 0n, invalid);
  const duration = BigInt(stream.duration_ts);
  const movieInTrack = end * den;
  const trackInMovie = scale * num;
  requireD6(between(duration, low, high) ||
    between(duration, movieInTrack / trackInMovie, ceilDiv(movieInTrack, trackInMovie)), invalid);
  // FFprobe prints its effective format span in microseconds. It may expose
  // the track duration or the movie/edit duration after rescaling; allow only
  // the adjacent integer microseconds of either independently checked span.
  const effective = micros(format.duration);
  const a = duration * num * 1_000_000n;
  const b = end * 1_000_000n;
  requireD6(between(effective, a / den, ceilDiv(a, den)) ||
    between(effective, b / scale, ceilDiv(b, scale)), invalid);
}

function checkMovie(file, size, fps, count, { container, videoCodec, pixelFormat }) {
  const failedProbe = `ffprobe could not decode ${path.basename(file)} without errors.`;
  const r = tool('ffprobe', ['-v', 'error', '-count_frames', '-show_frames',
    '-show_entries', 'format=format_name,start_time,duration:stream=index,codec_type,codec_name,pix_fmt,width,height,sample_aspect_ratio,r_frame_rate,avg_frame_rate,nb_read_frames,time_base,start_pts,duration_ts:stream_side_data=side_data_type:frame=stream_index,pts,best_effort_timestamp,width,height,pix_fmt',
    '-of', 'json', file]);
  requireD6(r.code === 0 && !r.err.trim(), failedProbe);
  const { streams = [], format, frames } = JSON.parse(r.out);
  const [v] = streams;
  const name = path.basename(file);
  requireD6(streams.length === 1 && v.codec_type === 'video', `${name} must contain exactly one video stream and no audio or other streams.`);
  requireD6(format?.format_name?.split(',').includes(container) && v.codec_name === videoCodec && v.pix_fmt === pixelFormat &&
    v.width === size.width && v.height === size.height && [undefined, 'N/A', '1:1'].includes(v.sample_aspect_ratio) &&
    !v.side_data_list?.some((s) => s.side_data_type === 'Display Matrix'), `${name} has the wrong native dimensions, display geometry or video encoding.`);
  requireD6(rateIs(v.r_frame_rate, fps) && rateIs(v.avg_frame_rate, fps) && Number(v.nb_read_frames) === count &&
    Array.isArray(frames) && frames.length === count, `${name} must decode to ${count} frames at ${fps} fps.`);
  requireD6(frames.every((f) => f.width === size.width && f.height === size.height && f.pix_fmt === pixelFormat),
    `${name} has decoded frames with the wrong native dimensions or pixel format.`);
  const clock = /^(\d+)\/(\d+)$/.exec(v.time_base ?? '');
  requireD6(clock, `${name} has no valid presentation time base.`);
  const tick = BigInt(clock[1]) * BigInt(fps);
  const second = BigInt(clock[2]);
  requireD6(tick > 0n && second >= tick && frames.every((f, i) => {
    if (f.stream_index !== v.index || !Number.isSafeInteger(f.pts) || f.pts !== f.best_effort_timestamp ||
      (i === 0 ? f.pts !== 0 : f.pts <= frames[i - 1].pts)) return false;
    // An integer track clock can quantize timestamps. Check each absolute presentation
    // timestamp to the nearest representable tick, without permitting cumulative drift.
    const delta = BigInt(f.pts) * tick - BigInt(i) * second;
    return (delta < 0n ? -delta : delta) * 2n <= tick;
  }), `${name} does not have a complete zero-based CFR presentation timestamp sequence.`);
  checkDisplayEnd(file, format, v, clock, count, fps, frames.at(-1).pts);
}

export async function runD6(ctx, { now = state } = {}) {
  try {
    const cfg = ctx.config;
    const root = fs.realpathSync(ctx.root);
    requireD6(now !== state || root === fs.realpathSync(ROOT), 'D6 must read the build state from the same repository as the card.');
    const paths = cardInputs(root, cfg.export.files);
    const fp = (role) => paths[role].file;
    const read = (role) => fs.readFileSync(fp(role));
    const json = (role) => JSON.parse(read(role).toString('utf8'));
    const loop = cfg.deliver.cardLoop;
    const fps = cfg.film.fps;
    const frames = loop.seconds * fps;
    const cut = json('cut');
    requireD6(Number.isSafeInteger(fps) && fps > 0 && Number.isSafeInteger(frames) && frames > 0 &&
      cut.fps === fps && Number.isSafeInteger(cut.frameCount) && cut.frameCount > 0, 'The current cut and configured loop have no valid shared film rate and frame count.');
    const built = now();
    requireD6(typeof built?.engine === 'string' && digest.test(built.engine) && built.units &&
      Object.keys(built.units).length === cfg.units.length && cfg.units.every(({ id }) => typeof built.units[id] === 'string' && digest.test(built.units[id])) &&
      cfg.units.some(({ id }) => id === loop.unit), 'The current frozen picture state or card unit is incomplete.');

    const record = json('masterRecord');
    const master = cfg.formats.master;
    const { cardLoop, cardLoopWeb } = cfg.export.files;
    requireD6(record?.format === master.id && record.tier === 'final',
      `D6 requires formats.master (${master.id}) at final tier; the HD/Mac exception has no machine-verifiable frozen evidence.`);
    requireD6(present(record.browser) && present(record.machine), 'The D6 master record lacks browser or machine provenance.');
    const span = { first: 0, last: frames - 1 };
    const chunks = chunkPlan({ what: 'loop', ...span, unit: loop.unit, cfg, format: master.id, tier: 'final', rate: fps });
    const renderer = { built, browser: record.browser, machine: record.machine };
    const expected = joinRecord({ renderer, what: 'loop', name: cardLoop, format: master.id, tier: 'final',
      rate: fps, ...span, whole: true, frames, chunks });
    requireD6(isDeepStrictEqual(record, expected), 'The D6 master record is stale or differs from the current whole-loop join record.');

    const still = json('stillRecord');
    const expectedStill = stillRecord({ renderer: { ...renderer, machine: still?.machine },
      format: master.id, tier: 'final', unit: loop.unit, also: [filmUnit(cfg)] });
    requireD6(present(still?.machine) && isDeepStrictEqual(still, expectedStill), 'The D6 still record is not exact loop frame 0 of the current build, format and tier.');
    const receiptBytes = read('webRecord');
    requireD6(receiptBytes.equals(read('keptWebRecord')), 'The kept D6 web receipt is not the byte-exact producer receipt.');
    const receipt = JSON.parse(receiptBytes.toString('utf8'));
    const size = webSize(cfg, master.id);
    const evidence = verifyCardWebReceipt({ record: receipt, master: fp('keptMaster'), webCopies: [fp('workWeb'), fp('keptWeb')] });
    const derivation = {
      kind: CARD_WEB_RECEIPT,
      master: { file: cardLoop, sha256: evidence.master.sha256 },
      web: { file: cardLoopWeb, sha256: evidence.web.sha256 }
    };
    requireD6(isDeepStrictEqual(receipt, { ...expected, name: cardLoopWeb, from: cardLoop, ...size, derivation }),
      'The D6 web receipt disagrees with the exact current join provenance or v1 derivation schema.');
    requireD6(cardMediaSha256(fp('workMaster')) === evidence.master.sha256 &&
      cardMediaSha256(fp('workStill')) === cardMediaSha256(fp('keptStill')), 'The D6 master or still differs from its exact work copy.');

    checkMovie(fp('keptMaster'), master, fps, frames, cfg.export.master);
    checkMovie(fp('keptWeb'), size, fps, frames, cfg.export.master);
    const jpg = sharp(fp('keptStill'), { failOn: 'warning' });
    const meta = await jpg.metadata();
    requireD6(meta.format === 'jpeg' && (meta.orientation === undefined || meta.orientation === 1), 'The kept D6 still is not an unrotated JPEG.');
    // Compare native top-down, full-range 8-bit RGB (all three channels); no rescale,
    // crop, flip, or autorotation. The stock video decoder uses the stream colour tags.
    const a = await decodeFirst(fp('keptMaster'));
    const b = await jpg.toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true });
    requireD6([a, b].every(({ data, info }) => info.width === master.width && info.height === master.height &&
      info.channels === 3 && data.length === master.width * master.height * 3), 'The D6 still and decoded frame 0 do not share native RGB dimensions.');
    const value = psnr(a.data, b.data);
    const measured = value === Infinity ? 'identical RGB pixels' : `${value.toFixed(2)} dB PSNR`;
    requireD6(Number.isFinite(loop.stillMinPsnr) && loop.stillMinPsnr > 0 && value >= loop.stillMinPsnr,
      `The D6 still against decoded frame 0 gives ${measured}; requires at least ${loop.stillMinPsnr} dB.`);
    requireD6(isDeepStrictEqual(built, now()), 'The current picture state changed during D6 verification.');
    sameCardPaths(paths);
    return report({ info: [`D6 verified the retained master and v1 web derivative: ${frames} silent CFR frames at ${fps} fps, with the retained frame-0 still at ${measured}.`] });
  } catch (e) {
    return report({ faults: [String(e.message).split('\n')[0]] });
  }
}
