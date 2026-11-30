import { compareRgb, signalAboveBlack } from '../windows-preflight.mjs';

export const SOFT_LOOK_KEYS = Object.freeze(['maxWindowBlockRgbMae', 'maxBlockRgbMae', 'maxFarBlockShare',
  'minNativeDetailRatio', 'maxNativeDetailRatio', 'minNativeContrastRatio', 'maxNativeContrastRatio', 'minBlockCorrelation']);
export const SOFT_LOOK_MIN_BLOCK_CORRELATION = 0.95;

export const DEFAULT_THRESHOLDS = Object.freeze({
  minBlockCorrelation: 0.985,
  minCorrelationSpread: 2,
  maxFarBlockShare: 0.045,
  farBlockCode: 8,
  activeBlockCode: 8,
  maxBlockRgbMae: 2.5,
  maxWindowBlockRgbMae: 4.5,
  maxMeanChannelDrift: 2.5,
  maxChromaDriftRatio: 0.32,
  minReferenceChromaCode: 4,
  minLitSignalRatio: 0.65,
  minLitSignalPixels: 96,
  minReferenceDetailCode: 0.13,
  minReferenceContrastCode: 0.60,
  minNativeDetailRatio: 0.63,
  maxNativeDetailRatio: 3.0,
  minNativeContrastRatio: 0.67,
  maxNativeContrastRatio: 1.50,
  maxDeterminismMeanAbsCode: 0.25,
  maxDeterminismOver8Share: 0.005,
  softLookMinBlockCorrelation: SOFT_LOOK_MIN_BLOCK_CORRELATION,
  softLookKeys: SOFT_LOOK_KEYS,
});

const range = {
  minBlockCorrelation: [-1, 1], minCorrelationSpread: [0, 255], maxFarBlockShare: [0, 1],
  farBlockCode: [0, 255], activeBlockCode: [0, 255], maxBlockRgbMae: [0, 255], maxWindowBlockRgbMae: [0, 255],
  maxMeanChannelDrift: [0, 255], maxChromaDriftRatio: [0, 127.5], minReferenceChromaCode: [0.01, 255],
  minLitSignalRatio: [0, 1], minLitSignalPixels: [1, 960 * 540], minReferenceDetailCode: [0.01, 255],
  minReferenceContrastCode: [0.01, 255], minNativeDetailRatio: [0, 1], maxNativeDetailRatio: [1, 10],
  minNativeContrastRatio: [0, 1], maxNativeContrastRatio: [1, 10], maxDeterminismMeanAbsCode: [0, 255],
  maxDeterminismOver8Share: [0, 1],
};
export const need = (condition, message) => { if (!condition) throw new Error(message); };
const object = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function readThresholds(raw = {}, frames = []) {
  const readSet = (pairs, prefix) => {
    const out = {};
    for (const [k, v] of pairs) {
      if (k === 'softLookKeys') {
        need(Array.isArray(v) && new Set(v).size === v.length && v.every((key) => SOFT_LOOK_KEYS.includes(key)),
          'Threshold softLookKeys must be a unique subset of the permitted soft LOOK comparison keys.');
        out[k] = [...v];
        continue;
      }
      if (k === 'softLookMinBlockCorrelation') {
        need(Number.isFinite(v) && v >= SOFT_LOOK_MIN_BLOCK_CORRELATION && v <= 1,
          `Threshold softLookMinBlockCorrelation must be between ${SOFT_LOOK_MIN_BLOCK_CORRELATION} and 1.`);
        out[k] = v;
        continue;
      }
      need(Object.hasOwn(range, k), `Unknown threshold ${prefix}${k}.`);
      const [min, max] = range[k];
      need(Number.isFinite(v) && v >= min && v <= max && (k !== 'minLitSignalPixels' || Number.isSafeInteger(v)),
        `Threshold ${prefix}${k} is ${JSON.stringify(v)}; expected ${min} to ${max}${k === 'minLitSignalPixels' ? ' (integer)' : ''}.`);
      out[k] = v;
    }
    return out;
  };
  need(object(raw), 'Manifest thresholds must be an object.');
  const { byFrame = {}, ...overrides } = raw;
  need(object(byFrame), 'Manifest thresholds.byFrame must be an object.');
  const base = { ...DEFAULT_THRESHOLDS, ...readSet(Object.entries(overrides), '') };
  const each = {};
  for (const [f, set] of Object.entries(byFrame)) {
    need(frames.some((n) => String(n) === f) && object(set), `Invalid thresholds.byFrame entry for frame ${f}.`);
    each[f] = readSet(Object.entries(set), `byFrame.${f}.`);
  }
  return { ...base, byFrame: each };
}

export function thresholdsAt(all, frame) {
  const { byFrame, ...base } = all;
  const overrides = byFrame?.[frame] ?? {};
  return { ...base, ...overrides,
    softLookMinBlockCorrelation: Math.max(base.softLookMinBlockCorrelation ?? SOFT_LOOK_MIN_BLOCK_CORRELATION,
      overrides.softLookMinBlockCorrelation ?? SOFT_LOOK_MIN_BLOCK_CORRELATION),
    softLookKeys: (base.softLookKeys ?? SOFT_LOOK_KEYS).filter((key) => !overrides.softLookKeys || overrides.softLookKeys.includes(key)) };
}

// 8-bit display-code luma. Areas, positions and dominant hue are represented by
// means of broad blocks, not by matching a particular pixel or grain pattern.
const luma = (r, g, b) => (54 * r + 183 * g + 19 * b) / 256;
const clip = (x, cap) => Math.min(Math.abs(x), cap);

function blockSummary(a, b, width, height, t) {
  const cols = Math.min(width, 32), rows = Math.min(height, 18);
  const accum = () => Array.from({ length: cols * rows }, () => [0, 0, 0, 0]);
  const actual = accum(), ref = accum();
  const xBlock = Array.from({ length: width }, (_, x) => Math.floor(x * cols / width));
  for (let y = 0, i = 0; y < height; y++) {
    const base = Math.floor(y * rows / height) * cols;
    for (let x = 0; x < width; x++, i += 3) {
      const at = base + xBlock[x];
      const p = actual[at], q = ref[at];
      for (let c = 0; c < 3; c++) { p[c] += a[i + c]; q[c] += b[i + c]; }
      p[3]++;
    }
  }
  const errors = [];
  let sumX = 0, sumY = 0, sumXX = 0, sumYY = 0, sumXY = 0;
  let active = 0, far = 0, ae = 0, chromaAE = 0, chromaRef = 0;
  for (let i = 0; i < actual.length; i++) {
    const p = actual[i], q = ref[i], n = p[3];
    const pr = p[0] / n, pg = p[1] / n, pb = p[2] / n, qr = q[0] / n, qg = q[1] / n, qb = q[2] / n;
    const x = luma(pr, pg, pb), y = luma(qr, qg, qb);
    sumX += x; sumY += y; sumXX += x * x; sumYY += y * y; sumXY += x * y;
    const d = [Math.abs(pr - qr), Math.abs(pg - qg), Math.abs(pb - qb)];
    const blockError = (d[0] + d[1] + d[2]) / 3;
    errors.push(blockError);
    if (Math.max(pr, pg, pb, qr, qg, qb) < t.activeBlockCode) continue;
    active++;
    if (Math.max(...d) > t.farBlockCode) far++;
    ae += blockError;
    chromaAE += (Math.abs((pr - pg) - (qr - qg)) + Math.abs((pb - pg) - (qb - qg))) / 2;
    chromaRef += (Math.abs(qr - qg) + Math.abs(qb - qg)) / 2;
  }
  const n = actual.length;
  const spreadA = Math.sqrt(Math.max(0, sumXX / n - (sumX / n) ** 2));
  const spreadR = Math.sqrt(Math.max(0, sumYY / n - (sumY / n) ** 2));
  const corr = spreadA > 1e-6 && spreadR > 1e-6
    ? Math.max(-1, Math.min(1, (sumXY / n - (sumX / n) * (sumY / n)) / (spreadA * spreadR))) : null;

  // Sliding one-quarter-width, one-third-height macro regions. Blocking before
  // this pooling avoids a gate on per-pixel errors; moving the window avoids
  // splitting a single missing large object over four insensitive fixed tiles.
  const wc = Math.max(1, Math.ceil(cols / 4)), wr = Math.max(1, Math.ceil(rows / 3));
  let maxWindow = 0;
  for (let row = 0; row <= rows - wr; row++) for (let col = 0; col <= cols - wc; col++) {
    let s = 0;
    for (let dy = 0; dy < wr; dy++) for (let dx = 0; dx < wc; dx++) s += errors[(row + dy) * cols + col + dx];
    maxWindow = Math.max(maxWindow, s / (wr * wc));
  }
  const cm = chromaAE / (active || 1), cr = chromaRef / (active || 1);
  return {
    blockCorrelation: corr,
    blockReferenceSpread: spreadR,
    blockActualSpread: spreadA,
    activeBlocks: active,
    totalBlocks: n,
    farBlocks: far,
    farBlockShare: far / (active || 1),
    blockRgbMae: ae / (active || 1),
    maxWindowBlockRgbMae: maxWindow,
    blockChromaMae: cm,
    blockReferenceChroma: cr,
    chromaDriftRatio: cm / Math.max(cr, t.minReferenceChromaCode),
  };
}

function texture(rgb, w, h) {
  const lum = new Float32Array(w * h);
  for (let i = 0, p = 0; p < lum.length; i += 3, p++) lum[p] = luma(rgb[i], rgb[i + 1], rgb[i + 2]);
  let hf = 0, hfN = 0, contrast = 0, contrastN = 0;
  for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) {
    const v = lum[p];
    // Winsorize so one spurious bright line or hard edge cannot witness all of
    // the fine texture. Orthogonal second differences measure native detail.
    if (x > 0 && x + 1 < w) { hf += clip(lum[p - 1] + lum[p + 1] - 2 * v, 24); hfN++; }
    if (y > 0 && y + 1 < h) { hf += clip(lum[p - w] + lum[p + w] - 2 * v, 24); hfN++; }
    if (x + 8 < w) { contrast += clip(lum[p + 8] - v, 64); contrastN++; }
    if (y + 8 < h) { contrast += clip(lum[p + w * 8] - v, 64); contrastN++; }
  }
  return { detail: hf / (hfN || 1), contrast: contrast / (contrastN || 1) };
}

export function pictureMetrics(a, b, t = DEFAULT_THRESHOLDS) {
  const { raster: actual, width, height } = a;
  const { raster: ref } = b;
  need(width === b.width && height === b.height && actual.length === width * height * 3 && ref.length === actual.length,
    'Desktop and reference RGB shapes differ.');
  const signalPixels = signalAboveBlack(actual), referenceSignalPixels = signalAboveBlack(ref);
  const fine = compareRgb(actual, ref, width, height);
  const at = texture(actual, width, height), bt = texture(ref, width, height);
  return { ...blockSummary(actual, ref, width, height, t), ...fine,
    maxMeanChannelDrift: Math.max(...fine.meanSignedCodeByChannel.map(Math.abs)),
    signalPixels, referenceSignalPixels, signalRatio: referenceSignalPixels === 0 ? null : signalPixels / referenceSignalPixels,
    detail: at.detail, referenceDetail: bt.detail, contrast: at.contrast, referenceContrast: bt.contrast,
    detailRatio: bt.detail === 0 ? null : at.detail / bt.detail,
    contrastRatio: bt.contrast === 0 ? null : at.contrast / bt.contrast,
  };
}

export const printNumber = (n) => n == null ? 'n/a' : Number.isInteger(n) ? String(n) : n.toPrecision(7);

function limits(label) {
  const reasons = [];
  const add = (n, op, v, k, limitKey) => {
    if (v != null && (op === '<' ? v < n : v > n)) reasons.push(`${label} ${k} ${printNumber(v)} ${op} ${printNumber(n)} (${limitKey})`);
  };
  return { reasons, min: (n, ...args) => add(n, '<', ...args), max: (n, ...args) => add(n, '>', ...args) };
}

export function frameComparison({ frame, expect, actual, reference, upright, thresholds: t = DEFAULT_THRESHOLDS }) {
  const rgbSignalPixels = signalAboveBlack(upright);
  const photos = actual.map((p, i) => ({ name: p.name, ...pictureMetrics(p, reference[i], t) }));
  return comparisonFromPhotos({ frame, expect, photos, rgbSignalPixels, thresholds: t });
}

export function comparisonFromPhotos({ frame, expect, photos, rgbSignalPixels, thresholds: t = DEFAULT_THRESHOLDS }) {
  const label = `f${String(frame).padStart(5, '0')}`;
  const w = photos[0];
  const checks = limits(`${label} whole`);
  const hard = limits(`${label} whole`);
  const { min, max } = checks;
  if (expect === 'black') {
    hard.max(0, rgbSignalPixels, 'native pixels above code 8', 'expected black');
    for (const p of photos) hard.max(0, p.referenceSignalPixels, `reference ${p.name} pixels above code 8`, 'expected black');
    max(t.maxMeanChannelDrift, w.maxMeanChannelDrift, 'black floor mean channel drift', 'maxMeanChannelDrift');
  } else {
    hard.min(t.minLitSignalPixels, rgbSignalPixels, 'native pixels above code 8', 'minLitSignalPixels');
    // A reference with no visible structure cannot independently witness a lit draw.
    hard.min(1, w.referenceSignalPixels, 'reference pixels above code 8', 'expected lit');
    min(t.minLitSignalRatio, w.signalRatio, 'signal ratio', 'minLitSignalRatio');
    if (w.blockReferenceSpread >= t.minCorrelationSpread) {
      min(t.minBlockCorrelation, w.blockCorrelation ?? 0, 'luma block correlation', 'minBlockCorrelation');
    }
    max(t.maxFarBlockShare, w.farBlockShare, 'far-block share', 'maxFarBlockShare');
    max(t.maxBlockRgbMae, w.blockRgbMae, 'block RGB mean absolute error', 'maxBlockRgbMae');
    max(t.maxMeanChannelDrift, w.maxMeanChannelDrift, 'mean channel drift', 'maxMeanChannelDrift');
    max(t.maxChromaDriftRatio, w.chromaDriftRatio, 'block chroma drift ratio', 'maxChromaDriftRatio');
    for (const p of photos) {
      const c = limits(`${label} ${p.name}`);
      c.max(t.maxWindowBlockRgbMae, p.maxWindowBlockRgbMae, 'max local block RGB mean absolute error', 'maxWindowBlockRgbMae');
      if (p.name !== 'whole' && p.referenceDetail >= t.minReferenceDetailCode) {
        c.min(t.minNativeDetailRatio, p.detailRatio, 'native detail ratio', 'minNativeDetailRatio');
        c.max(t.maxNativeDetailRatio, p.detailRatio, 'native detail ratio', 'maxNativeDetailRatio');
      }
      if (p.name !== 'whole' && p.referenceContrast >= t.minReferenceContrastCode) {
        c.min(t.minNativeContrastRatio, p.contrastRatio, 'native 8px contrast ratio', 'minNativeContrastRatio');
        c.max(t.maxNativeContrastRatio, p.contrastRatio, 'native 8px contrast ratio', 'maxNativeContrastRatio');
      }
      checks.reasons.push(...c.reasons);
    }
  }
  const reasons = [...hard.reasons, ...checks.reasons];
  return { rgbSignalPixels, photos, hardReasons: hard.reasons, reasons, pass: reasons.length === 0 };
}

const finite = (x) => typeof x === 'number' && Number.isFinite(x);
const sameList = (a, b) => Array.isArray(a) && a.length === b.length && a.every((v, i) => v === b[i]);
const heldResult = (...held) => ({ captureAllowed: false, held: [...new Set(held)] });

// Rebuild the picture decisions from the numeric report fields and the current
// SHA-bound manifest thresholds; neither the stored boolean nor reason names
// alone authorize provisional capture.
export function captureDecision(report, thresholds, comparisons) {
  if (report.verdict === 'PASS') return { captureAllowed: true, held: [] };
  if (report.verdict !== 'LOOK') return heldResult(...(report.reasons?.length ? report.reasons : ['The gate did not pass.']));
  if (!Array.isArray(report.hardReasons) || !Array.isArray(report.comparisonReasons)) return heldResult('LOOK is missing the classified gate reasons.');
  if (report.hardReasons.length) return heldResult(...report.hardReasons);
  if (!Array.isArray(report.frames) || !Array.isArray(comparisons) || !comparisons.length ||
    !sameList(report.frames.map((f) => `${f?.frame}:${f?.expect}`), comparisons.map((f) => `${f.frame}:${f.expect}`))) {
    return heldResult('LOOK does not contain all of the manifest comparison frames.');
  }
  const reasons = [], held = [];
  for (const f of report.frames) {
    const label = `f${String(f.frame).padStart(5, '0')}`;
    const t = thresholdsAt(thresholds, f.frame);
    if (!Number.isSafeInteger(f.rgbSignalPixels) || f.rgbSignalPixels < 0 || !Array.isArray(f.photos) ||
      !sameList(f.photos.map((p) => p?.name), ['whole', 'a', 'b', 'c']) ||
      f.photos.some((p) => !Number.isSafeInteger(p.referenceSignalPixels) || p.referenceSignalPixels < 0)) {
      return heldResult(`${label} LOOK lacks complete comparable picture metrics.`);
    }
    const [w, ...crops] = f.photos;
    if (!finite(w.maxMeanChannelDrift) || (f.expect === 'lit' && (
      ![w.signalRatio, w.blockReferenceSpread, w.farBlockShare, w.blockRgbMae, w.chromaDriftRatio].every(finite) ||
      (w.blockCorrelation !== null && !finite(w.blockCorrelation)) ||
      f.photos.some((p) => !finite(p.maxWindowBlockRgbMae)) || crops.some((p) =>
        ![p.referenceDetail, p.referenceContrast].every(finite) ||
        (p.referenceDetail >= t.minReferenceDetailCode && !finite(p.detailRatio)) ||
        (p.referenceContrast >= t.minReferenceContrastCode && !finite(p.contrastRatio)))))) {
      return heldResult(`${label} LOOK lacks complete comparable picture metrics.`);
    }
    const calculated = comparisonFromPhotos({ ...f, thresholds: t });
    held.push(...calculated.hardReasons);
    const frameReasons = calculated.reasons.filter((r) => !calculated.hardReasons.includes(r));
    reasons.push(...frameReasons);
    if (f.expect === 'lit' && w.blockReferenceSpread >= t.minCorrelationSpread &&
      (!finite(w.blockCorrelation) || w.blockCorrelation < t.softLookMinBlockCorrelation)) {
      held.push(`${label} whole block correlation ${printNumber(w.blockCorrelation)} is below the provisional minimum ${t.softLookMinBlockCorrelation}.`);
    }
    for (const reason of frameReasons) {
      const key = /\(([^()]+)\)$/.exec(reason)?.[1];
      if (!t.softLookKeys.includes(key)) held.push(reason);
    }
  }
  if (!sameList(report.comparisonReasons, reasons) || !sameList(report.reasons, reasons) || !reasons.length) {
    held.push('LOOK comparison reasons do not match the recorded picture metrics.');
  }
  return held.length ? heldResult(...held) : { captureAllowed: true, held: [] };
}

export function determinismMetrics(a, b, t = DEFAULT_THRESHOLDS) {
  need(a.length === b.length && a.length > 0 && a.length % 4 === 0, 'Determinism RGBA shapes differ.');
  let sum = 0, max = 0, pixelsDiffering = 0, pixelsOver8 = 0;
  const pixels = a.length / 4;
  for (let i = 0; i < a.length; i += 4) {
    let local = 0;
    for (let c = 0; c < 4; c++) {
      const d = Math.abs(a[i + c] - b[i + c]);
      sum += d;
      local = Math.max(local, d);
    }
    if (local > 0) pixelsDiffering++;
    if (local > 8) pixelsOver8++;
    max = Math.max(max, local);
  }
  const meanAbsCode = sum / a.length, shareOver8 = pixelsOver8 / pixels;
  const c = limits('determinism');
  c.max(t.maxDeterminismMeanAbsCode, meanAbsCode, 'raw RGBA mean absolute error', 'maxDeterminismMeanAbsCode');
  c.max(t.maxDeterminismOver8Share, shareOver8, 'raw pixels more than eight codes off', 'maxDeterminismOver8Share');
  return { pixelsDiffering, shareDiffering: pixelsDiffering / pixels, pixelsOver8, shareOver8, meanAbsCode, maxAbsCode: max, reasons: c.reasons };
}
