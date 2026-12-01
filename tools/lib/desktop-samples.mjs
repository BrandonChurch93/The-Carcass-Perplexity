import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { execMedia, need, regularFile, replaceFile, sha256File } from './desktop-proof.mjs';

export const CUT_SAMPLE_SCHEMA = 'the-carcass/desktop-cut-samples/v1';
export const CUT_SAMPLE_WIDTH = 1920;
export const CUT_SAMPLE_HEIGHT = 1080;
export const CUT_SAMPLE_QUALITY = 90;
export const cutSampleName = (frame) => `sample-f${String(frame).padStart(5, '0')}.jpg`;

export function planCutSamples({ shots, manifest, first, last, chunks, sparse = false }) {
  const wanted = new Set((manifest.frames ?? []).map((entry) => entry.frame));
  for (const { first, last } of shots) { wanted.add(first); wanted.add(last); }
  for (let frame = Math.ceil(first / 600) * 600; frame <= last; frame += 600) wanted.add(frame);
  const byChunk = new Map(chunks.map((c) => [c.index, []]));
  for (const frame of [...wanted].sort((a, b) => a - b)) {
    if (frame < first || frame > last) continue;
    const shot = shots.find((s) => frame >= s.first && frame <= s.last);
    const chunk = chunks.find((c) => frame >= c.first && frame <= c.last);
    if (sparse && !chunk) continue;
    need(shot && chunk, `Could not bind the sample plan at frame ${frame} to a shot and chunk.`);
    byChunk.get(chunk.index).push({ frame, shotId: shot.id, chunk: chunk.index, file: cutSampleName(frame) });
  }
  return byChunk;
}

export async function writeCutSamples({ encoded, samplesDir, target, first, frameSha256, chunkFile, signal }) {
  if (!target.length) return [];
  const stage = fs.mkdtempSync(path.join(samplesDir, `.cut-proof-${process.pid}-`));
  try {
    // Select presentation-order frame numbers from the encoded attempt, not
    // approximate timestamp seeks. Decode through the last requested offset.
    const offsets = target.map(({ frame }) => `eq(n\\,${frame - first})`).join('+');
    await execMedia('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', encoded, '-map', '0:v:0', '-an',
      '-vf', `select=${offsets},scale=${CUT_SAMPLE_WIDTH}:${CUT_SAMPLE_HEIGHT}:flags=lanczos`,
      '-frames:v', String(target.length), '-fps_mode', 'passthrough', '-c:v', 'png', '-threads', '1',
      '-f', 'image2', path.join(stage, 'frame-%03d.png')], { signal });
    const receipts = [];
    for (const [i, meta] of target.entries()) {
      signal.throwIfAborted();
      const png = path.join(stage, `frame-${String(i + 1).padStart(3, '0')}.png`);
      const jpg = path.join(stage, meta.file);
      await sharp(png).jpeg({ quality: CUT_SAMPLE_QUALITY, chromaSubsampling: '4:4:4' }).toFile(jpg);
      const bytes = regularFile(jpg).size;
      need(bytes > 0, `Empty cut sample ${meta.file}.`);
      const sha256 = await sha256File(jpg);
      await replaceFile(jpg, path.join(samplesDir, meta.file));
      receipts.push({ ...meta, chunkFile, rawSha256: frameSha256[meta.frame - first], sha256, bytes });
    }
    return receipts;
  } finally {
    await fs.promises.rm(stage, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {});
  }
}

export async function verifyCutSamples(dir, record, target) {
  need(Array.isArray(record.cutSamples) && record.cutSamples.length === target.length,
    `Chunk ${record.index} has a missing cut sample receipt.`);
  for (const [i, meta] of target.entries()) {
    const got = record.cutSamples[i];
    need(got && Object.keys(meta).every((key) => got[key] === meta[key]) && got.chunkFile === record.file &&
      got.rawSha256 === record.frameSha256[meta.frame - record.first] && Number.isSafeInteger(got.bytes) && got.bytes > 0 &&
      /^[a-f0-9]{64}$/.test(got.sha256 ?? ''), `Chunk ${record.index} has a cut sample proof mismatch at f${meta.frame}.`);
    const file = path.join(dir, 'samples', meta.file);
    need(regularFile(file).size === got.bytes && await sha256File(file) === got.sha256,
      `Cut sample file ${meta.file} does not match its receipt.`);
  }
}

export function cutSampleIndex(chunks, byChunk) {
  const samples = chunks.flatMap((c) => c.cutSamples).sort((a, b) => a.frame - b.frame);
  return { schema: CUT_SAMPLE_SCHEMA, width: CUT_SAMPLE_WIDTH, height: CUT_SAMPLE_HEIGHT, jpegQuality: CUT_SAMPLE_QUALITY,
    sampling: 'decoded from the verified H.264 chunks in presentation order',
    samplesDone: samples.length, samplesTotal: [...byChunk.values()].reduce((sum, frames) => sum + frames.length, 0),
    bytes: samples.reduce((sum, r) => sum + r.bytes, 0), samples };
}
