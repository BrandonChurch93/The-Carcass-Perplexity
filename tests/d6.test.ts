// @ts-nocheck
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';
import { runD6 } from '../tools/checks/d6.mjs';
import { config } from '../tools/lib/paths.mjs';
import { chunkArgs, chunkPlan, concatList, filmUnit, joinArgs, joinRecord, stillRecord } from '../tools/lib/film-core.mjs';
import { makeCardWeb } from '../tools/lib/film-run.mjs';
import { cardMediaSha256 } from '../tools/lib/card-web-receipt.mjs';
import { keep } from '../tools/keep.mjs';

const hasTools = ['ffmpeg', 'ffprobe'].every(cmd => spawnSync(cmd, ['-version'], { stdio: 'ignore' }).status === 0);
const roots = [];
afterAll(() => { for (const root of roots) fs.rmSync(root, { force: true, recursive: true }); });
const write = (p, v) => fs.writeFileSync(p, JSON.stringify(v, null, 2) + '\n');
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const ffmpeg = (args, input) => execFileSync('ffmpeg', args, { input, maxBuffer: 16 * 1024 * 1024 });

async function fixture({ track = [], native = false, count = native ? 3 : 12 } = {}) {
  const cfg = config();
  if (!native) {
    Object.assign(cfg.formats.master, { width: 96, height: 54 });
    cfg.sandbox.chunkSeconds = 0.1;
  }
  Object.assign(cfg.deliver.cardLoop, { seconds: count / cfg.film.fps, ...(native ? {} : { webWidth: 64 }) });
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'carcass-d6-'));
  roots.push(root);
  const work = path.join(root, 'out/work/loop');
  const cut = path.join(root, 'cut/CUTLIST.json');
  for (const dir of [work, path.dirname(cut)]) fs.mkdirSync(dir, { recursive: true });
  const rate = cfg.film.fps;
  const frames = rate * cfg.deliver.cardLoop.seconds;
  write(cut, { fps: rate, frameCount: 1234 });
  const { cardLoop, cardLoopWeb, cardStill } = cfg.export.files;
  const master = path.join(work, cardLoop);
  const web = path.join(work, cardLoopWeb);
  const photo = path.join(work, cardStill);
  const keptMaster = path.join(root, 'deliver/film', cardLoop);
  const keptWeb = path.join(root, 'deliver', cardLoopWeb);
  const keptPhoto = path.join(root, 'deliver', cardStill);
  const built = { engine: '1'.repeat(16), units: Object.fromEntries(cfg.units.map(({ id }, i) => [id, (i + 1).toString(16).repeat(16)])) };
  const renderer = { built, browser: 'fixture browser', machine: 'fixture machine' };
  const { id: format, width, height } = cfg.formats.master;
  const tier = 'final';
  const first = 0;
  const last = frames - 1;
  const unit = cfg.deliver.cardLoop.unit;
  const chunks = chunkPlan({ what: 'loop', first, last, unit, cfg, format, tier, rate });
  const record = joinRecord({ renderer, what: 'loop', name: cardLoop, format, tier, rate, first, last, whole: true, frames, chunks });
  const production = { cfg, src: master, file: web, format, rate, frames, record };
  const context = { root, config: cfg };

  const pixels = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const luma = 32 + 160 * (i % width) / width + 32 * Math.floor(i / width) / height;
    pixels.fill(luma, i * 4, i * 4 + 3);
    pixels[i * 4 + 3] = 255;
  }
  await sharp(pixels, { raw: { width, height, channels: 4 } }).flip().removeAlpha()
    .jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).toFile(photo);
  write(`${photo}.json`, stillRecord({ renderer, format, tier, unit, also: [filmUnit(cfg)] }));
  const list = path.join(work, 'fixture-list.txt');
  // Real stock encoding across more than one frame, including reordered timestamps.
  const chunkFiles = chunks.map(({ name, frames }) => {
    const file = path.join(work, `${name}.mp4`);
    ffmpeg(chunkArgs({ cfg, format, rate, out: file }), Buffer.concat(Array(frames).fill(pixels)));
    return file;
  });
  fs.writeFileSync(list, concatList(chunkFiles));
  const args = joinArgs({ cfg, list, out: master });
  ffmpeg([...args.slice(0, -1), ...track, args.at(-1)]);
  write(`${master}.json`, record);
  makeCardWeb(production);
  expect((await keep({ root, cfg, deliver: true })).refused).toEqual([]);
  const check = (now = () => structuredClone(built)) => runD6(context, { now });
  return { check, cfg, root, cut, master, web, photo, keptMaster, keptWeb, keptPhoto, production, built };
}

describe.skipIf(!hasTools)('standalone D6, production card receipt and inert FFmpeg', () => {
  it('accepts a stock kept package with CFR and an independently encoded native RGB still', async () => {
    const { check } = await fixture();
    expect(await check()).toMatchObject({ ok: true, lines: [expect.stringMatching(/12 silent CFR frames at 60 fps.*dB PSNR/)], skipped: [] });
  });

  it('accepts a short native 3840×2160 final master and the stock web dimensions', async () => {
    const { check } = await fixture({ native: true });
    expect(await check()).toMatchObject({ ok: true, lines: [expect.stringContaining('3 silent CFR frames at 60 fps')] });
  }, 20_000);

  it('accepts properly quantized CFR timestamps with a 1000 Hz MP4 clock', async () => {
    const { check } = await fixture({ track: ['-video_track_timescale', '1000'] });
    expect(await check()).toMatchObject({ ok: true });
  });

  it('accepts the fractional last frame endpoint on a distinct 1001 Hz movie clock', async () => {
    const { check } = await fixture({ count: 5, track: ['-movie_timescale', '1001'] });
    expect(await check()).toMatchObject({ ok: true, lines: [expect.stringContaining('5 silent CFR frames')] });
  });

  it('rejects nonzero native display PTS with unchanged decoded count and nominal rate', async () => {
    const { check } = await fixture({ track: ['-output_ts_offset', '0.05'] });
    expect(await check()).toMatchObject({ ok: false, lines: [expect.stringContaining('CFR presentation timestamp sequence')] });
  });

  it('rejects incorrect state, current cut, loop span, and HD fallback', async () => {
    const { check, built, cut, master, cfg } = await fixture();
    expect(await check(() => ({ ...built, engine: '2'.repeat(16) }))).toMatchObject({ ok: false, lines: [expect.stringContaining('stale')] });
    const cutRecord = read(cut);
    write(cut, { ...cutRecord, fps: cutRecord.fps - 1 });
    expect(await check()).toMatchObject({ ok: false, lines: [expect.stringContaining('current cut')] });
    write(cut, cutRecord);
    const file = `${master}.json`;
    const record = read(file);
    write(file, { ...record, whole: false });
    expect(await check()).toMatchObject({ ok: false, lines: [expect.stringContaining('whole-loop')] });
    write(file, { ...record, format: cfg.formats.hd.id });
    expect(await check()).toMatchObject({ ok: false, lines: [expect.stringContaining('HD/Mac exception')] });
  });

  it('rejects a stale exact-f0 still record and a low-PSNR same-size replacement JPEG', async () => {
    const { check, photo, keptPhoto, cfg } = await fixture();
    const sidecar = `${photo}.json`;
    const record = read(sidecar);
    write(sidecar, { ...record, frame: 0 });
    expect(await check()).toMatchObject({ ok: false, lines: [expect.stringContaining('exact loop frame 0')] });
    write(sidecar, { ...record, units: {} });
    expect(await check()).toMatchObject({ ok: false, lines: [expect.stringContaining('exact loop frame 0')] });
    write(sidecar, record);
    const { width, height } = cfg.formats.master;
    await sharp({ create: { width, height, channels: 3, background: '#000000' } }).jpeg().toFile(photo);
    fs.copyFileSync(photo, keptPhoto);
    expect(await check()).toMatchObject({ ok: false, lines: [expect.stringContaining('requires at least')] });
  });

  it('rejects configured traversal, hardlinked artifacts, and redirected document roots', async () => {
    const { check, cfg, root, web, keptWeb } = await fixture();
    const name = cfg.export.files.cardLoopWeb;
    cfg.export.files.cardLoopWeb = `./${name}`;
    expect(await check()).toMatchObject({ ok: false, lines: [expect.stringContaining('distinct MP4/MP4/JPEG basenames')] });
    cfg.export.files.cardLoopWeb = name;
    fs.unlinkSync(keptWeb);
    fs.linkSync(web, keptWeb);
    expect(await check()).toMatchObject({ ok: false, lines: [expect.stringContaining('paths alias each other')] });
    fs.unlinkSync(keptWeb);
    fs.copyFileSync(web, keptWeb);
    fs.renameSync(path.join(root, 'deliver'), path.join(root, 'redirect'));
    fs.symlinkSync('redirect', path.join(root, 'deliver'));
    expect(await check()).toMatchObject({ ok: false, lines: [expect.stringContaining('redirected directory')] });
  });

  it('rejects a differing kept receipt and two copies of the same unrelated web derivative', async () => {
    const { check, root, web, keptWeb, production } = await fixture();
    const keptReceipt = `${keptWeb}.json`;
    const exact = fs.readFileSync(keptReceipt);
    fs.appendFileSync(keptReceipt, '\n');
    expect(await check()).toMatchObject({ ok: false, lines: [expect.stringContaining('byte-exact producer receipt')] });
    fs.writeFileSync(keptReceipt, exact);
    const { width, height } = production.cfg.formats.master;
    const other = path.join(root, 'other.mp4');
    const otherWeb = path.join(root, 'other-web.mp4');
    ffmpeg(['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', `smptebars=size=${width}x${height}:rate=${production.rate}`,
      '-frames:v', String(production.frames), '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', other]);
    makeCardWeb({ ...production, src: other, file: otherWeb });
    fs.copyFileSync(otherWeb, web);
    fs.copyFileSync(otherWeb, keptWeb);
    expect(await check()).toMatchObject({ ok: false, lines: [expect.stringContaining('derivative SHA-256 mismatch')] });
  });

  it('rejects a sound stream even when the movie and producer digests agree', async () => {
    const { check, root, master, web, keptMaster, keptWeb, production } = await fixture();
    const remux = path.join(root, 'fixture-audio-stream.mp4');
    ffmpeg(['-hide_banner', '-loglevel', 'error', '-i', master, '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono',
      '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'aac', '-shortest', remux]);
    fs.copyFileSync(remux, master);
    makeCardWeb(production);
    // Manually put the invalid package at the fixture paths: production keep would refuse it.
    for (const [src, dst] of [[master, keptMaster], [web, keptWeb], [`${web}.json`, `${keptWeb}.json`]]) fs.copyFileSync(src, dst);
    expect(await check()).toMatchObject({ ok: false, lines: [expect.stringContaining('no audio or other streams')] });
  });

  it('requires actual decoded web dimensions and count independently of matching receipt digests', async () => {
    const { check, root, web, keptWeb, production } = await fixture();
    const altered = path.join(root, 'fixture-altered-web.mp4');
    const sidecar = `${web}.json`;
    const record = read(sidecar);
    for (const [pattern, n, why] of [
      ['64x36', production.frames - 1, `must decode to ${production.frames} frames`],
      ['80x44', production.frames, 'wrong native dimensions']
    ]) {
      ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=size=${pattern}:rate=${production.rate}`,
        '-frames:v', String(n), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', altered]);
      fs.copyFileSync(altered, web);
      fs.copyFileSync(altered, keptWeb);
      // Simulate coherent on-disk digests: bad media must still fail an independent probe.
      record.derivation.web.sha256 = cardMediaSha256(web);
      write(sidecar, record);
      fs.copyFileSync(sidecar, `${keptWeb}.json`);
      expect(await check()).toMatchObject({ ok: false, lines: [expect.stringContaining(why)] });
    }
  });

  it('rejects the audited 200→190 ms display trim despite unchanged actual PTS/count and a genuine new producer receipt', async () => {
    const { check, master, web, keptMaster, keptWeb, production } = await fixture();
    const bytes = fs.readFileSync(master);
    const box = (type) => {
      const i = bytes.indexOf(Buffer.from(type));
      expect(i).toBeGreaterThan(8);
      expect(bytes[i + 4]).toBe(0);
      return i;
    };
    const movie = box('mvhd'), track = box('tkhd'), edit = box('elst');
    expect(bytes.readUInt32BE(movie + 16)).toBe(1000);
    expect([bytes.readUInt32BE(movie + 20), bytes.readUInt32BE(track + 24), bytes.readUInt32BE(edit + 12)]).toEqual([200, 200, 200]);
    expect(bytes.readUInt32BE(edit + 8)).toBe(1);
    const inspect = (file) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-show_frames',
      '-show_entries', 'format=duration:stream=r_frame_rate,avg_frame_rate,nb_read_frames,duration,duration_ts,time_base:frame=pts,duration',
      '-of', 'json', file], { encoding: 'utf8' }));
    const before = inspect(master);
    bytes.writeUInt32BE(190, movie + 20);
    bytes.writeUInt32BE(190, track + 24);
    bytes.writeUInt32BE(190, edit + 12);
    fs.writeFileSync(master, bytes);
    const after = inspect(master);
    expect(before.format.duration).toBe('0.200000');
    expect(after.format.duration).toBe('0.189974');
    expect(before.streams[0]).toMatchObject({ duration_ts: 3072, time_base: '1/15360' });
    expect(after.streams[0]).toMatchObject({ duration_ts: 2918, r_frame_rate: '60/1', avg_frame_rate: '60/1', nb_read_frames: '12' });
    expect(after.frames).toEqual(before.frames);
    makeCardWeb(production);
    for (const [src, dst] of [[master, keptMaster], [web, keptWeb], [`${web}.json`, `${keptWeb}.json`]]) fs.copyFileSync(src, dst);
    expect(await check()).toMatchObject({ ok: false, lines: [expect.stringContaining('display endpoint')] });
  });

  it('rejects a kept web pathname replaced with the same bytes before the final custody check', async () => {
    const { check, web, keptWeb, built } = await fixture();
    let calls = 0;
    const report = await check(() => {
      if (++calls === 2) {
        const replacement = `${keptWeb}.replacement`;
        fs.copyFileSync(web, replacement);
        fs.renameSync(replacement, keptWeb);
      }
      return structuredClone(built);
    });
    expect(calls).toEqual(2);
    expect(report).toMatchObject({ ok: false, lines: [expect.stringContaining('Card path changed')] });
  });

  it('checks the web endpoint independently even with a matching v1 digest and FFprobe duration', async () => {
    const { check, web, keptWeb } = await fixture();
    const bytes = fs.readFileSync(web);
    const track = bytes.indexOf(Buffer.from('tkhd'));
    expect(track).toBeGreaterThan(8);
    expect(bytes[track + 4]).toBe(0);
    expect(bytes.readUInt32BE(track + 24)).toBe(200);
    const inspect = (file) => JSON.parse(execFileSync('ffprobe', ['-v', 'error',
      '-show_entries', 'format=duration:stream=start_pts,duration_ts', '-of', 'json', file], { encoding: 'utf8' }));
    const before = inspect(web);
    bytes.writeUInt32BE(190, track + 24);
    fs.writeFileSync(web, bytes);
    expect(inspect(web)).toEqual(before);
    fs.copyFileSync(web, keptWeb);
    const workReceipt = `${web}.json`;
    const record = read(workReceipt);
    record.derivation.web.sha256 = cardMediaSha256(web);
    write(workReceipt, record);
    fs.copyFileSync(workReceipt, `${keptWeb}.json`);
    expect(await check()).toMatchObject({ ok: false, lines: [expect.stringContaining('card-loop-web.mp4 has an invalid MP4 display endpoint')] });
  });
});
