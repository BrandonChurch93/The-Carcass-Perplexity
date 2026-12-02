// @ts-nocheck
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { makeCardWeb } from '../tools/lib/film-run.mjs';
import { config } from '../tools/lib/paths.mjs';

// Opt in with the downloaded frozen master; the routine suite never downloads media.
const input = process.env.CARCASS_FROZEN_CARD_MASTER;
const W = 1280, H = 720, N = 480, frameBytes = W * H * 3 / 2;
const windows = [
  ['whole', 0, 0, W, H], ['cliff', 0, 0, 320, 180],
  ['centre', 480, 270, 320, 180], ['wet ground', 640, 540, 320, 180],
];
// Measured 15-frame swings of T26s for the same windows, in percentage points.
const baselineSwing = {
  limited: [6.906966, 1.787657, 10.872469, 13.848699],
  full: [6.857888, 1.799000, 10.851314, 13.796119],
};
const fullRange = Uint8Array.from({ length: 256 }, (_, value) =>
  Math.min(255, Math.max(0, Math.round((value - 16) * 255 / 219))));

async function* decode(file, reduce = false) {
  const proc = spawn('ffmpeg', [
    '-nostdin', '-hide_banner', '-loglevel', 'error', '-threads', '1', '-i', file, '-map', '0:v:0', '-an',
    ...(reduce ? ['-filter_threads', '1', '-vf', 'scale=1280:-2:flags=lanczos'] : []),
    '-pix_fmt', 'yuv420p', '-threads', '1', '-f', 'rawvideo', '-',
  ], { stdio: ['ignore', 'pipe', 'inherit'] });
  const closed = new Promise((resolve) => {
    proc.once('close', resolve);
    proc.once('error', resolve);
  });
  let buf = Buffer.allocUnsafe(frameBytes), filled = 0;
  try {
    for await (const chunk of proc.stdout) {
      for (let offset = 0; offset < chunk.length;) {
        const n = Math.min(chunk.length - offset, frameBytes - filled);
        chunk.copy(buf, filled, offset, offset + n);
        filled += n;
        offset += n;
        if (filled === frameBytes) {
          yield buf.subarray(0, W * H);
          buf = Buffer.allocUnsafe(frameBytes);
          filled = 0;
        }
      }
    }
    expect(await closed, `FFmpeg decoding ${file}`).toBe(0);
    expect(filled).toBe(0);
  } finally {
    if (proc.exitCode === null) proc.kill();
  }
}

function detail(f, [, x, y, w, h]) {
  let sum = 0;
  for (let row = y + 1; row < y + h - 1; row++) {
    for (let i = row * W + x + 1, end = i + w - 2; i < end; i++) {
      sum += Math.abs(4 * f[i] - f[i - 1] - f[i + 1] - f[i - W] - f[i + W]);
    }
  }
  return sum / (4 * (w - 2) * (h - 2));
}

function step(a, b, [, x, y, w, h]) {
  let sum = 0;
  for (let row = y; row < y + h; row++) {
    for (let i = row * W + x, end = i + w; i < end; i++) sum += Math.abs(a[i] - b[i]);
  }
  return sum / (w * h);
}

async function pictureStats(file, reduce = false, range = 'limited') {
  const sharpness = windows.map(() => []);
  const maxStep = windows.map(() => 0);
  let first, previous, count = 0;
  for await (const bytes of decode(file, reduce)) {
    const frame = range === 'full' ? bytes.map((value) => fullRange[value]) : bytes;
    windows.forEach((rect, i) => {
      sharpness[i].push(detail(frame, rect));
      if (previous && !reduce) maxStep[i] = Math.max(maxStep[i], step(frame, previous, rect));
    });
    first ??= frame;
    previous = frame;
    count++;
  }
  expect(count).toBe(N);
  return { sharpness, maxStep, wrap: windows.map((rect) => step(first, previous, rect)) };
}

function checkContainer(file) {
  const bytes = fs.readFileSync(file);
  expect(bytes.length).toBeLessThanOrEqual(4_000_000);
  const boxes = [];
  for (let offset = 0; offset < bytes.length;) {
    let length = bytes.readUInt32BE(offset);
    if (length === 1) length = Number(bytes.readBigUInt64BE(offset + 8));
    if (length === 0) length = bytes.length - offset;
    expect(length).toBeGreaterThanOrEqual(8);
    expect(offset + length).toBeLessThanOrEqual(bytes.length);
    boxes.push(bytes.toString('ascii', offset + 4, offset + 8));
    offset += length;
  }
  expect(boxes.indexOf('moov')).toBeGreaterThanOrEqual(0);
  expect(boxes.indexOf('mdat')).toBeGreaterThan(boxes.indexOf('moov'));
  const { streams, frames, format } = JSON.parse(execFileSync('ffprobe', [
    '-v', 'error', '-show_streams', '-show_frames', '-show_format', '-show_entries',
    'stream=codec_type,codec_name,pix_fmt,width,height,r_frame_rate,avg_frame_rate:frame=key_frame,best_effort_timestamp:format=duration',
    '-of', 'json', file,
  ], { encoding: 'utf8' }));
  expect(streams).toEqual([expect.objectContaining({
    codec_type: 'video', codec_name: 'h264', pix_fmt: 'yuv420p', width: W, height: H,
    r_frame_rate: '60/1', avg_frame_rate: '60/1',
  })]);
  expect(frames).toHaveLength(N);
  expect(frames.flatMap((f, i) => f.key_frame ? [i] : [])).toEqual([0]);
  const pts = frames.map((f) => Number(f.best_effort_timestamp));
  expect(pts[0]).toBe(0);
  expect(pts[1]).toBeGreaterThan(0);
  expect(pts.every((p, i) => p === i * pts[1])).toBe(true);
  expect(Number(format.duration)).toBe(N / 60);
}

it.skipIf(!input)('checks the frozen web card against format and seam limits, not a golden output hash', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'carcass-card-web-seam-'));
  try {
    const cfg = config(), file = path.join(root, 'web.mp4');
    const started = Date.now();
    makeCardWeb({ cfg, src: path.resolve(input), file, format: cfg.formats.master.id, rate: 60, frames: N, record: {} });
    console.log(`MEASURED makeCardWeb seconds: ${((Date.now() - started) / 1000).toFixed(3)}`);
    checkContainer(file);
    for (const range of ['limited', 'full']) {
      const [web, master] = await Promise.all([pictureStats(file, false, range), pictureStats(input, true, range)]);
      for (const [i, [name]] of windows.entries()) {
        const label = `${range} ${name}`;
        expect(web.wrap[i], `${label} wrap MAD`).toBeLessThanOrEqual(web.maxStep[i]);
        const ws = web.sharpness[i], ms = master.sharpness[i];
        const retained = ws.map((value, j) => 100 * value / ms[j]);
        const smoothed = retained.map((_, j) =>
          Array.from({ length: 15 }, (_, k) => retained[(j + N + k - 7) % N]).reduce((a, b) => a + b, 0) / 15);
        const swing = Math.max(...smoothed) - Math.min(...smoothed);
        expect(swing, `${label} detail swing`).toBeLessThanOrEqual(baselineSwing[range][i] + 3);
        if (i < 2) {
          const changes = ws.map((value, j) => 100 * (value / ws[(j + N - 1) % N] - 1));
          expect(Math.max(...changes.map(Math.abs)), `${label} one-frame detail change`).toBeLessThanOrEqual(i ? 1.461 : 1.849);
        }
        if (i === 0) expect(retained.reduce((a, b) => a + b, 0) / N).toBeGreaterThanOrEqual(72);
        const sixFrame = retained.map((value, j) => Math.abs(retained[(j + 6) % N] - value));
        const wrapMax = Math.max(...sixFrame.slice(462), ...sixFrame.slice(0, 24));
        const interiorMax = Math.max(...sixFrame.slice(30, 444));
        expect(wrapMax, `${label} six-frame retained-detail change`).toBeLessThanOrEqual(interiorMax);
      }
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}, 300_000);
