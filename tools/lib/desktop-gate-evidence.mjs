import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { pngOf, WHOLE } from '../desktop-reference.mjs';
import { need, printNumber } from './desktop-gate-metrics.mjs';
import { removeBestEffort, replaceFile } from './desktop-proof.mjs';

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const frameName = (frame) => `f${String(frame).padStart(5, '0')}`;
export const PICTURE_NAMES = Object.freeze(['whole', 'a', 'b', 'c']);
const jpeg = { quality: 92, chromaSubsampling: '4:4:4' };
const MAX_SHEET = 1_000_000;
const MAX_PACK_FILE = 45_000_000;

const rawPipe = (p) => sharp(p.raster, { raw: { width: p.width, height: p.height, channels: 3 } });

export async function readReferencePictures(dir, { frame, files }) {
  return Promise.all(PICTURE_NAMES.map(async (name) => {
    const item = files[name];
    const bytes = await fs.readFile(path.join(dir, item.image));
    const got = sha256(bytes);
    need(got === item.sha256, `${frameName(frame)} ${name} reference SHA-256 ${got} != ${item.sha256} (${item.image})`);
    const reader = sharp(bytes, { limitInputPixels: WHOLE.width * WHOLE.height });
    const m = await reader.metadata();
    need(m.format === 'png' && m.channels === 3 && m.depth === 'uchar' && m.space === 'srgb' &&
      m.width === WHOLE.width && m.height === WHOLE.height && !m.isPalette && !m.hasAlpha,
    `${item.image} must be a ${WHOLE.width} x ${WHOLE.height} 8-bit RGB PNG; got ${m.width} x ${m.height}, ${m.format}, ${m.depth}, ${m.channels} channels, ${m.space}`);
    const { data, info } = await reader.raw().toBuffer({ resolveWithObject: true });
    return { name, raster: data, width: info.width, height: info.height };
  }));
}

// The full 960 x 540 desktop quadrants are always retained as quality-92 JPEGs.
// The contact sheet keeps quality 92 too, reducing only its presentation size
// if necessary. None of these encoded images are used in any comparison.
export async function writeSheet(dir, frame, desktop, reference) {
  const stem = frameName(frame);
  await fs.mkdir(path.join(dir, 'desktop'), { recursive: true });
  const desktopFiles = await Promise.all(desktop.map(async (p) => {
    const image = `desktop/${stem}-${p.name}.png`;
    const preview = `${stem}-${p.name}-desktop.jpg`;
    const bytes = await pngOf(p);
    await Promise.all([fs.writeFile(path.join(dir, image), bytes), rawPipe(p).jpeg(jpeg).toFile(path.join(dir, preview))]);
    return { name: p.name, image, preview, bytes: bytes.length, sha256: sha256(bytes) };
  }));
  const sheet = `sheet-${stem}.jpg`;
  for (const cellWidth of [960, 864, 768, 672, 576, 480, 384, 320, 240]) {
    const cellHeight = Math.round(cellWidth * WHOLE.height / WHOLE.width);
    const gap = 10, title = 33, label = 22;
    const width = 2 * cellWidth + 3 * gap;
    const height = title + 4 * (label + cellHeight + gap);
    const captions = [
      `<text x="${gap}" y="23" font-size="17">${stem} | desktop (local draw)</text>`,
      `<text x="${2 * gap + cellWidth}" y="23" font-size="17">${stem} | software reference</text>`,
    ];
    const labels = ['Whole frame', 'Crop A | lower left', 'Crop B | centre', 'Crop C | upper right'];
    const panels = await Promise.all(desktop.flatMap((p, i) => {
      const top = title + i * (label + cellHeight + gap);
      return [p, reference[i]].map(async (image, col) => {
        const left = gap + col * (gap + cellWidth);
        captions.push(`<text x="${left}" y="${top + 16}" font-size="14">${labels[i]}</text>`);
        const input = await rawPipe(image).resize(cellWidth, cellHeight).png().toBuffer();
        return { input, left, top: top + label };
      });
    }));
    const overlay = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><g fill="#f7f5f4" font-family="Arial,sans-serif">${captions.join('')}</g></svg>`);
    const bytes = await sharp({ create: { width, height, channels: 3, background: '#161618' } })
      .composite([...panels, { input: overlay, top: 0, left: 0 }]).jpeg(jpeg).toBuffer();
    if (bytes.length > MAX_SHEET) continue;
    await fs.writeFile(path.join(dir, sheet), bytes);
    return { sheet, sheetBytes: bytes.length, sheetCellWidth: cellWidth, desktop: desktopFiles };
  }
  throw new Error(`Could not fit ${sheet} inside ${MAX_SHEET} bytes.`);
}

// Package only current evidence (no stale JPEGs, picture site, raw readbacks,
// or unrelated files). The older pack is replaced only if owned by this gate.
export async function writePack(dir, report) {
  const pack = path.join(dir, 'pack');
  const stage = await fs.mkdtemp(path.join(dir, '.pack-'));
  let old = null, adopted = false;
  const files = ['report.json', 'REPORT.md', ...report.frames.flatMap((f) => f.evidence
    ? [f.evidence.sheet, ...f.evidence.desktop.map((p) => p.image)] : [])];
  let totalBytes = 0;
  try {
    for (const file of files) {
      const from = path.join(dir, file), to = path.join(stage, file);
      if (file === 'report.json') {
        const bytes = Buffer.from(`${JSON.stringify(report, null, 2)}\n`);
        need(bytes.length <= MAX_PACK_FILE, `Pack file ${file} is ${bytes.length} bytes; maximum is ${MAX_PACK_FILE}.`);
        await fs.writeFile(to, bytes);
        totalBytes += bytes.length;
        continue;
      }
      const s = await fs.stat(from);
      need(s.isFile() && s.size <= MAX_PACK_FILE, `Pack file ${file} is ${s.size} bytes; maximum is ${MAX_PACK_FILE}.`);
      await fs.mkdir(path.dirname(to), { recursive: true });
      await fs.copyFile(from, to);
      totalBytes += s.size;
    }
    let existing;
    try { existing = await fs.lstat(pack); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (existing) {
      need(existing.isDirectory(), `Can't replace non-directory ${pack}.`);
      let owned = false;
      try { owned = JSON.parse(await fs.readFile(path.join(pack, 'report.json'), 'utf8')).schema === report.schema; } catch { /* not a gate pack */ }
      need(owned, `Can't replace ${pack}; it is not a previous desktop-gate pack.`);
      const backup = `${pack}-previous-${randomUUID()}`;
      await replaceFile(pack, backup);
      old = backup;
    }
    await replaceFile(stage, pack);
    adopted = true;
    return { path: pack, totalBytes, fileCount: files.length };
  } catch (error) {
    if (old) {
      try { await replaceFile(old, pack); }
      catch (restoreError) {
        throw new AggregateError([error, restoreError], `${error.message}; previous pack remains at ${old}: ${restoreError.message}`);
      }
    }
    throw error;
  } finally {
    // Bounded retries on Windows sharing violations; a leftover folder is
    // harmless and must never replace the error that is being reported.
    if (!adopted) await removeBestEffort(stage, { recursive: true });
    else if (old) await removeBestEffort(old, { recursive: true });
  }
}

export async function atomicText(file, value) {
  const tmp = `${file}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(tmp, value, { flag: 'wx' });
    await replaceFile(tmp, file);
  } finally {
    await removeBestEffort(tmp);
  }
}

const n = printNumber;
const text = (v) => String(v ?? 'n/a').replace(/[\r\n]+/g, ' ').replace(/\|/g, '\\|');
const metricTable = (p) => `| ${p.name} | ${n(p.signalPixels)} / ${n(p.referenceSignalPixels)} | ${n(p.blockCorrelation)} | ${n(p.farBlockShare)} (${p.farBlocks}/${p.activeBlocks}) | ${n(p.blockRgbMae)} | ${n(p.maxWindowBlockRgbMae)} | ${n(p.maxMeanChannelDrift)} | ${n(p.chromaDriftRatio)} | ${n(p.detailRatio)} | ${n(p.contrastRatio)} | ${n(p.psnr)} | ${n(p.minTilePsnr)} |`;

export function reportMarkdown(r) {
  return [
    '# The Carcass desktop gate', '',
    `Verdict: **${r.verdict}**. Backend: ${text(r.backend)}${r.rehearsal ? ' (software rehearsal only)' : ''}.`, '',
    `Capture: ${r.captureAllowed ? (r.verdict === 'LOOK' ? 'provisional only, pending the Builder’s review' : 'allowed') : 'held'}.`, '',
    ...(r.held?.length ? ['## Reasons to hold capture', '', ...r.held.map((v) => `- ${text(v)}`), ''] : []),
    `Chrome: ${text(r.chrome.version)} from ${text(r.chrome.source)} at \`${text(r.chrome.path)}\`. Executable SHA-256: \`${text(r.chrome.sha256)}\`. Reference Chrome: ${text(r.referenceBrowser)}.`, '',
    `Graphics: ${text(r.gpu?.renderer)}. WebGL: ${text(r.gpu?.webgl)}. Live capture WebGL2: ${text(r.gpu?.captureWebgl2)}.`, '',
    `Picture: engine \`${text(r.identity?.engine)}\`; checkout \`${text(r.identity?.commit ?? 'unavailable')}\`. Start ${r.startedAt}; end ${r.endedAt}.`, '',
    `Exact gate manifest SHA-256: \`${text(r.manifestSha256)}\`.`, '',
    ...(r.reasons.length ? [`## ${r.verdict === 'LOOK' ? 'Picture differences to inspect' : 'Rejection reasons'}`, '', ...r.reasons.map((v) => `- ${text(v)}`), ''] : []),
    ...(r.warnings.length ? ['## Warnings', '', ...r.warnings.map((v) => `- ${text(v)}`), ''] : []),
    ...(r.thresholds ? ['## Effective manifest thresholds', '',
      ...Object.entries(r.thresholds).filter(([k]) => k !== 'byFrame').map(([k, v]) => `- \`${k}\`: ${text(JSON.stringify(v))}`),
      ...Object.entries(r.thresholds.byFrame ?? {}).map(([f, v]) => `- ${frameName(Number(f))} overrides: \`${text(JSON.stringify(v))}\`.`), ''] : []),
    '## Draw speed', '',
    ...(r.slowestDraw ? [`Slowest successful draw/readback: ${frameName(r.slowestDraw.frame)} (${text(r.slowestDraw.purpose)}) at ${n(r.slowestDraw.seconds)} seconds. This is elapsed time, not the duration of a single GPU submission.`, ''] : []),
    ...(r.speed ? [
      `${n(r.speed.secondsPerFrame)} seconds/frame over ${r.speed.framesTimed} timed frames. Estimated ${n(r.speed.estimateHours)} hours for ${r.speed.filmFrames} frames.`,
      `Slowest timed frame: ${frameName(r.speed.slowestFrame.frame)} at ${n(r.speed.slowestFrame.seconds)} seconds.`,
      'The estimate excludes the first frame of each run and any later cold frames (shot boundary, discontinuity or page restart). Times include a successful draw and raw readback, not failed attempts, browser restarts, encoding or chunk joins.',
      '', '| Consecutive run | Excluded first frame (s) | Timed frames | Mean (s) | Slowest timed frame (s) |',
      '| --- | ---: | ---: | ---: | --- |',
      ...r.speed.runs.map((run) => `| ${frameName(run.first)} to ${frameName(run.first + run.count - 1)} | ${n(run.firstFrameSeconds)} | ${run.framesTimed} | ${n(run.secondsPerFrame)} | ${run.slowestFrame ? `${frameName(run.slowestFrame.frame)} (${n(run.slowestFrame.seconds)})` : 'n/a'} |`),
    ] : ['The gate did not finish all speed runs.']), '',
    '## Cold frame draws', '',
    ...(r.coldFrames?.length ? r.coldFrames.map((s) => `- ${frameName(s.frame)} (${text(s.shot)}, ${text(s.purpose)}, attempt ${s.attempt}): ${n(s.seconds)} s, ${s.ok ? 'valid' : 'failed'}.`) : ['No cold draw was recorded.']), '',
    '## Frame retries', '',
    `${r.retries?.count ?? 0} retries needed. Each retry starts a newly opened Chrome capture page.`, '',
    ...(r.retries?.events ?? []).map((e) => `- ${frameName(e.frame)} ${text(e.purpose)}, attempt ${e.failedAttempt}: ${text(e.error)}`), '',
    '## Repeatability', '',
    ...(r.determinism.length ? ['| Frame | Raw hash repeated | Changed pixels | Pixels over 8 codes | Mean absolute RGBA code | Peak code delta |',
      '| --- | --- | ---: | ---: | ---: | ---: |',
      ...r.determinism.map((d) => `| ${frameName(d.frame)} | ${d.repeats ? 'yes' : 'no'} | ${d.pixelsDiffering} | ${d.pixelsOver8} | ${n(d.meanAbsCode)} | ${n(d.maxAbsCode)} |`)] : ['No repeat readback was completed.']), '',
    '## Reference comparisons', '',
    'The block tests compare broad shape and colour rather than matching individual pixels. Far-block share is the fraction of active blocks whose largest channel difference exceeds the allowed code difference. Native detail and contrast compare fine texture in the three full-size crops. Codes run from 0 to 255; the fine PSNR numbers are for inspection only.', '',
    ...r.frames.flatMap((f) => [
      `### ${frameName(f.frame)}${f.shot ? ` (${text(f.shot)})` : ''}`, '',
      `${f.pass ? 'Pass' : 'Fail'}, expected ${f.expect}. Full readback: ${f.rgbSignalPixels} pixels over code 8. Draw and readback: ${n(f.elapsedSeconds)} s.`,
      ...(f.evidence ? [`[Desktop and reference JPEG sheet](${f.evidence.sheet}). Lossless desktop pictures: ${f.evidence.desktop.map((p) => `[${p.name}](${p.image})`).join(', ')}.`] : []), '',
      ...f.reasons.map((v) => `- ${text(v)}`),
      '| Picture | Pixels over 8, desktop / reference | Block correlation | Far-block share | Block RGB MAE | Worst local block MAE | Max mean channel drift | Chroma drift ratio | Native detail ratio | 8px contrast ratio | Fine PSNR dB | Worst-tile PSNR dB |',
      '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
      ...f.photos.map(metricTable), '',
    ]),
  ].join('\n');
}
