import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const order = JSON.parse(fs.readFileSync(new URL('./order-data.json', import.meta.url)));
export const WIDTH = 3840, HEIGHT = 2160, FRAMES = 12;
const pieceFrames = 120;
const pixels = WIDTH * HEIGHT, frameBytes = pixels * 3 / 2, rawBytes = frameBytes * FRAMES;
const freeMin = 512 * 1024 * 1024;
const captures = ['capture-vulkan', 'capture-vulkan-2'];
const scratchName = 'compare-captures-1-scratch';
const attemptName = 'compare-captures-1-attempt';
const packName = 'compare-captures-1';
const reportDir = 'handoff/reports/windows-rtx5080';
const reportBranch = 'local-render-report';
const origin = 'https://github.com/BrandonChurch93/The-Carcass-Perplexity.git';
const fields = ['codec_name', 'profile', 'pix_fmt', 'width', 'height', 'r_frame_rate', 'avg_frame_rate', 'nb_frames',
  'time_base', 'start_pts', 'start_time', 'duration_ts',
  'color_range', 'color_space', 'color_transfer', 'color_primaries', 'chroma_location'];
const plainFiles = ['index.txt', 'custody-before.json', 'custody-after.json', 'stream-facts.json',
  'comparison.json', 'comparison.txt'];
const notes = new Set(['index.txt', 'custody-before.json', 'custody-after.json']);
const cropName = /^(ribs|heart|marsh|spine|reveal)-f[0-9]{6}-capture[12]-x[0-9]{4}-y[0-9]{4}\.png$/;
const sha = /^[0-9a-f]{64}$/;
const oid = /^[0-9a-f]{40}$/;

function need(ok, reason) {
  if (!ok) throw new Error(reason);
}
function pathKey(s) {
  const n = path.normalize(s);
  return process.platform === 'win32' ? n.toLowerCase() : n;
}
function safeDir(p, label) {
  const st = fs.lstatSync(p);
  need(st.isDirectory() && !st.isSymbolicLink(), label + ': not a plain directory');
  need(pathKey(fs.realpathSync.native(p)) === pathKey(path.resolve(p)), label + ': redirected directory');
  return p;
}
function fileStat(p) {
  const st = fs.lstatSync(p, { bigint: true });
  need(st.isFile() && !st.isSymbolicLink(), 'not a plain file');
  need(st.size <= BigInt(Number.MAX_SAFE_INTEGER), 'file size outside exact number range');
  return st;
}
function statRecord(st) {
  return { bytes: Number(st.size), mtimeUtc: new Date(Number(st.mtimeMs)).toISOString(),
    mtimeNs: String(st.mtimeNs), ctimeNs: String(st.ctimeNs), device: String(st.dev), inode: String(st.ino) };
}
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function pieceDir(work, capture) {
  const dir = safeDir(path.join(work, capture), capture);
  return safeDir(path.join(dir, 'chunks'), capture + '/chunks');
}
function checkedWork(work) {
  need(path.isAbsolute(work) && path.basename(path.resolve(work)) === 'work', 'expected the fixed W/work directory');
  return safeDir(path.resolve(work), 'W');
}
function code(e) { return /^[A-Z0-9_]{2,25}$/.test(e?.code ?? '') ? e.code : 'UNAVAILABLE'; }
async function fileSha(p) {
  const sum = createHash('sha256');
  for await (const b of fs.createReadStream(p, { flags: 'r' })) sum.update(b);
  return sum.digest('hex');
}

export async function snapshot(work, data = order) {
  const result = { captures: [], problems: [] };
  // Complete both directory censuses before opening a named piece for hashing.
  for (const [i, capture] of captures.entries()) {
    const record = { capture: i + 1, directory: capture + '/chunks', fileCount: null, totalBytes: null, pieces: [] };
    result.captures.push(record);
    try {
      const dir = pieceDir(work, capture);
      const names = fs.readdirSync(dir).sort();
      let bytes = 0n;
      for (const name of names) bytes += fileStat(path.join(dir, name)).size;
      need(bytes <= BigInt(Number.MAX_SAFE_INTEGER), 'chunk total exceeds exact number range');
      record.fileCount = names.length;
      record.totalBytes = Number(bytes);
    } catch (e) { result.problems.push('capture ' + (i + 1) + ' chunk census: ' + code(e)); }
  }
  for (const [i, capture] of captures.entries()) {
    const record = result.captures[i];
    for (const piece of data.pieces) {
      const [expectedBytes, expectedSha256] = piece.expected[i];
      const r = { place: piece.place, file: piece.file, expectedBytes, expectedSha256 };
      record.pieces.push(r);
      try {
        const p = path.join(pieceDir(work, capture), piece.file);
        Object.assign(r, statRecord(fileStat(p)));
        r.sha256 = await fileSha(p);
        const afterRead = statRecord(fileStat(p));
        if (!Object.keys(afterRead).every(k => r[k] === afterRead[k])) {
          r.afterRead = afterRead;
          result.problems.push('capture ' + (i + 1) + ' ' + piece.place + ' changed during fingerprint');
        }
        if (r.bytes !== expectedBytes || r.sha256 !== expectedSha256)
          result.problems.push('capture ' + (i + 1) + ' ' + piece.place + ' differs from the public ledger');
      } catch (e) {
        r.error = code(e);
        result.problems.push('capture ' + (i + 1) + ' ' + piece.place + ' fingerprint: ' + r.error);
      }
    }
  }
  return result;
}

function run(program, args, options = {}) {
  const out = spawnSync(program, args, { encoding: 'utf8', windowsHide: true, timeout: 120000,
    maxBuffer: 8 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], ...options });
  need(!out.error && out.status === 0,
    program + ' failed (' + (out.error ? code(out.error) : (out.status ?? 'no exit status')) + ')');
  return out;
}
function av(program, args) {
  const env = { ...process.env, AV_LOG_FORCE_NOCOLOR: '1' };
  delete env.FFREPORT;
  delete env.AV_LOG_FORCE_COLOR;
  return run(program, args, { env });
}
function ascii(s) { return typeof s === 'string' && /^[\x20-\x7e]+$/.test(s); }
function version(program) {
  const s = av(program, ['-version']).stdout.split(/\r?\n/, 1)[0];
  need(ascii(s) && s.startsWith(program + ' version '), program + ' first version line invalid');
  return s;
}
export function probe(file, ignoreEdit = false) {
  const { stdout } = av('ffprobe', ['-v', 'error', '-protocol_whitelist', 'file', '-f', 'mov',
    '-ignore_editlist', ignoreEdit ? '1' : '0', '-select_streams', 'v', '-show_packets',
    '-show_entries', 'stream=' + fields.join(',') + ':packet=pts,dts,duration,pos,size,flags', '-of', 'json', '-i', file]);
  const { streams, packets } = JSON.parse(stdout);
  need(Array.isArray(streams) && streams.length === 1, 'expected exactly one video stream');
  const stream = Object.fromEntries(fields.map(k => {
    const v = streams[0][k];
    need(v === undefined || (ascii(v) && v.length <= 160) || Number.isSafeInteger(v), 'invalid stream field ' + k);
    return [k, v ?? null];
  }));
  return { ...stream, packets };
}
export function assertNative(s) {
  need(s.pix_fmt === 'yuv420p' && s.width === WIDTH && s.height === HEIGHT,
    'no conversion: pix_fmt=' + s.pix_fmt + ' size=' + s.width + 'x' + s.height);
}

const integer = value => Number.isSafeInteger(value) ? value :
  (typeof value === 'string' && /^-?(0|[1-9][0-9]*)$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : null);
function clockTicks(tb) {
  const m = /^([1-9][0-9]*)\/([1-9][0-9]*)$/.exec(tb ?? '');
  need(m && m[1].length <= 10 && m[2].length <= 10, 'M4: no exact positive stream time base');
  const p = BigInt(m[1]), q = BigInt(m[2]), denom = 60n * p;
  need(q % denom === 0n, 'M4: time base does not represent the exact 60 Hz grid');
  return Number(q / denom);
}
function packetGrid(stream, ordinary) {
  assertNative(stream);
  need(stream.codec_name === 'h264' && stream.r_frame_rate === '60/1' && stream.avg_frame_rate === '60/1' &&
    integer(stream.nb_frames) === pieceFrames, 'M4: stream is not H.264 with the full 120 frames at 60 Hz');
  const step = clockTicks(stream.time_base);
  need(integer(stream.duration_ts) === pieceFrames * step && Array.isArray(stream.packets) &&
    stream.packets.length === pieceFrames, 'M4: incomplete or wrong-length packet timeline');
  const grid = stream.packets.map(p => ({
    pts: integer(p.pts), dts: integer(p.dts), duration: integer(p.duration),
    pos: integer(p.pos), size: integer(p.size), flags: p.flags,
  }));
  need(grid.every((p, i) => p.pts !== null && p.dts !== null && p.pos !== null && p.pos >= 0 &&
    p.size > 0 && p.duration === step && (!i || p.dts === grid[i - 1].dts + step) &&
    typeof p.flags === 'string' && /^[K_]+$/.test(p.flags)),
  'M4: packet gaps, invalid timing, or discarded/corrupt samples');
  need(new Set(grid.map(p => p.pos)).size === pieceFrames, 'M4: packet byte positions are not unique');
  const pts = grid.map(p => p.pts).sort((a, b) => a - b);
  const start = pts[0];
  need(integer(stream.start_pts) === start && (!ordinary || (start === 0 && /^0(?:\.0+)?$/.test(stream.start_time ?? ''))) &&
    pts.every((p, i) => p === start + i * step), 'M4: nonzero edited start or broken 60 Hz presentation sequence');
  return { step, start, grid };
}
export function verifyTiming(ordinary, unedited) {
  const a = packetGrid(ordinary, true);
  const b = packetGrid(unedited, false);
  need(ordinary.time_base === unedited.time_base && a.grid.every((p, i) => {
    const q = b.grid[i];
    return p.pos === q.pos && p.size === q.size && p.pts - a.start === q.pts - b.start &&
      p.dts - a.start === q.dts - b.start && p.duration === q.duration && p.flags === q.flags;
  }), 'M4: edit list changes sample identity or presentation alignment');
  return { frameCount: pieceFrames, tickStep: a.step, normalStartPts: a.start, ignoredEditStartPts: b.start,
    timeBase: ordinary.time_base, comparedPacketPositions: pieceFrames, grid: 'exact offset/60 seconds',
    orderedPresentationPts: Array.from({ length: pieceFrames }, (_, i) => i * a.step) };
}

function decode(source, dest, timing) {
  need(!fs.existsSync(dest), 'raw path already occupied');
  const { stderr } = av('ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'info', '-xerror', '-n',
    '-noauto_conversion_filters', '-protocol_whitelist', 'file', '-copyts', '-noautorotate', '-i', source,
    '-map', '0:v:0', '-an', '-sn', '-dn', '-filter_threads', '1', '-vf', 'showinfo=checksum=0',
    '-fps_mode', 'passthrough', '-frames:v', String(FRAMES), '-c:v', 'rawvideo', '-threads:v', '1',
    '-pix_fmt', '+yuv420p', '-f', 'rawvideo', dest]);
  const trace = [...stderr.matchAll(/\bn:\s*(\d+)\s+pts:\s*(-?\d+)\s+pts_time:\S+.*?\bfmt:(\S+).*?\bs:(\d+)x(\d+)\s/g)]
    .map(([, n, pts, fmt, w, h]) => ({ n: Number(n), pts: Number(pts), pix_fmt: fmt, width: Number(w), height: Number(h) }));
  const config = /\bconfig in time_base:\s*([0-9]+\/[0-9]+)/.exec(stderr);
  const decodedStep = clockTicks(config?.[1]);
  // A bounded encoder may ask the decoder for a look-ahead frame. Only n=0..11 are written.
  need(trace.length >= FRAMES && trace.slice(0, FRAMES).every((t, i) => t.n === i && t.pix_fmt === 'yuv420p' &&
    t.width === WIDTH && t.height === HEIGHT && Number.isSafeInteger(t.pts) &&
    BigInt(t.pts) * BigInt(timing.tickStep) === BigInt(timing.orderedPresentationPts[i]) * BigInt(decodedStep)),
    'native presentation trace did not prove frames 0 through 11');
  need(fileStat(dest).size === BigInt(rawBytes), 'raw output is not exactly 12 native frames');
  return trace.slice(0, FRAMES);
}

function starts(n) {
  const r = [];
  for (let i = 0; i + 64 <= n; i += 64) r.push(i);
  if (r.at(-1) !== n - 64) r.push(n - 64);
  return r;
}
const blockXs = starts(WIDTH), blockYs = starts(HEIGHT);
function globalWorst(a, b, base, width, height, side, changed) {
  // A rolling rectangle sum evaluates every legal top-left sample, without a full-frame image buffer.
  let best = 0, bestX = 0, bestY = 0;
  if (changed) {
    const cols = new Uint16Array(width); // At most 64 * 255.
    for (let y = 0; y < height; y++) {
      const incoming = base + y * width, outgoing = incoming - side * width;
      let roll = 0;
      for (let x = 0; x < width; x++) {
        cols[x] += Math.abs(a[incoming + x] - b[incoming + x]) -
          (y < side ? 0 : Math.abs(a[outgoing + x] - b[outgoing + x]));
        roll += cols[x] - (x < side ? 0 : cols[x - side]);
        if (x >= side - 1 && y >= side - 1 && roll > best) {
          best = roll; bestX = x - side + 1; bestY = y - side + 1;
        }
      }
    }
  }
  return { x: bestX, y: bestY, side, meanAbsoluteDifference: best / (side * side) };
}
function plane(a, b, base, width, height, isY) {
  const samples = width * height;
  let abs = 0, square = 0, changed = 0, max = 0, xMin = width, yMin = height, xMax = -1, yMax = -1;
  const sums = isY ? new Uint32Array(blockXs.length * blockYs.length) : null;
  for (let y = 0, i = base; y < height; y++) {
    const row = (y >> 6) * blockXs.length;
    const extra = isY && y >= HEIGHT - 64 && y < (blockYs.length - 1) * 64;
    const bottom = (blockYs.length - 1) * blockXs.length;
    for (let x = 0; x < width; x++, i++) {
      const d = Math.abs(a[i] - b[i]);
      if (d === 0) continue;
      changed++; abs += d; square += d * d;
      if (d > max) max = d;
      if (x < xMin) xMin = x;
      if (x > xMax) xMax = x;
      if (y < yMin) yMin = y;
      if (y > yMax) yMax = y;
      if (sums) {
        sums[row + (x >> 6)] += d;
        if (extra) sums[bottom + (x >> 6)] += d;
      }
    }
  }
  const stats = { samples, changedSamples: changed, meanAbsoluteDifference: abs / samples, maxAbsoluteDifference: max,
    bounds: changed ? { xMin, yMin, xMax, yMax } : null,
    psnrDb: square ? 10 * Math.log10(255 * 255 * samples / square) : 'Infinity',
    worstSlidingWindow: globalWorst(a, b, base, width, height, isY ? 64 : 32, changed) };
  if (sums) {
    let best = 0, over2 = 0, over4 = 0, over8 = 0;
    const area = 4096;
    for (let i = 0; i < sums.length; i++) {
      if (sums[i] > sums[best]) best = i;
      if (sums[i] > 2 * area) over2++;
      if (sums[i] > 4 * area) over4++;
      if (sums[i] > 8 * area) over8++;
    }
    stats.fixedGrid64 = { count: sums.length, over2, over4, over8, worstGridCell: {
      x: blockXs[best % blockXs.length], y: blockYs[Math.floor(best / blockXs.length)], meanAbsoluteDifference: sums[best] / area } };
  }
  return stats;
}
export function compareFrame(a, b, offset) {
  const y = offset * frameBytes, u = y + pixels, v = u + pixels / 4;
  return { Y: plane(a, b, y, WIDTH, HEIGHT, true), U: plane(a, b, u, WIDTH / 2, HEIGHT / 2, false),
    V: plane(a, b, v, WIDTH / 2, HEIGHT / 2, false) };
}

// Kr, Kb in 1/10000. Match the declared matrix, not color primaries or transfer.
const matrices = {
  bt709: [2126, 722], smpte170m: [2990, 1140], bt470bg: [2990, 1140],
  fcc: [3000, 1100], smpte240m: [2120, 870], bt2020nc: [2627, 593],
};
function outputColor(s) {
  const matrix = s.color_space === null || s.color_space === 'unknown' || s.color_space === 'unspecified' ? 'bt709' : s.color_space;
  need(Object.hasOwn(matrices, matrix), 'unsupported declared crop matrix: ' + matrix);
  const range = s.color_range === null || s.color_range === 'unknown' || s.color_range === 'unspecified' ? 'tv' : s.color_range;
  need(range === 'tv' || range === 'pc', 'unsupported declared crop range: ' + range);
  const [kr0, kb0] = matrices[matrix], kr = kr0 / 10000, kb = kb0 / 10000, kg = 1 - kr - kb;
  const unit = 65536, yScale = range === 'tv' ? 255 / 219 : 1, chromaScale = range === 'tv' ? 255 / 224 : 1;
  return { matrix, range, defaultedMatrix: matrix !== s.color_space, defaultedRange: range !== s.color_range,
    unit, yOffset: range === 'tv' ? 16 : 0, chromaOffset: 128,
    y: Math.round(unit * yScale), rV: Math.round(unit * chromaScale * 2 * (1 - kr)),
    gU: Math.round(-unit * chromaScale * 2 * kb * (1 - kb) / kg),
    gV: Math.round(-unit * chromaScale * 2 * kr * (1 - kr) / kg),
    bU: Math.round(unit * chromaScale * 2 * (1 - kb)) };
}
const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  let c = i;
  for (let b = 0; b < 8; b++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  return c >>> 0;
});
function pngChunk(type, bytes) {
  const name = Buffer.from(type);
  const result = Buffer.alloc(bytes.length + 12);
  result.writeUInt32BE(bytes.length);
  name.copy(result, 4); bytes.copy(result, 8);
  let c = 0xffffffff;
  for (const data of [name, bytes]) for (const b of data) c = (c >>> 8) ^ crcTable[(c ^ b) & 255];
  result.writeUInt32BE((c ^ 0xffffffff) >>> 0, bytes.length + 8);
  return result;
}
const cropWidth = 640, cropHeight = 360;
function cropWindow(anchor) {
  const clip = (v, high) => Math.min(high, Math.max(0, v));
  return { x: clip(anchor.x + 32 - cropWidth / 2, WIDTH - cropWidth),
    y: clip(anchor.y + 32 - cropHeight / 2, HEIGHT - cropHeight), width: cropWidth, height: cropHeight };
}
function cropAnchor(planes) {
  const { Y, U, V } = planes;
  const plane = Y.changedSamples || (!U.changedSamples && !V.changedSamples) ? 'Y' :
    U.worstSlidingWindow.meanAbsoluteDifference >= V.worstSlidingWindow.meanAbsoluteDifference ? 'U' : 'V';
  const win = planes[plane].worstSlidingWindow;
  const scale = plane === 'Y' ? 1 : 2;
  return { plane, x: win.x * scale, y: win.y * scale };
}
function writeCrop(dest, raw, offset, win, c) {
  const rows = Buffer.alloc((cropWidth * 3 + 1) * cropHeight);
  const base = frameBytes * offset, uv = base + pixels;
  const clip = n => Math.min(255, Math.max(0, Math.floor((n + c.unit / 2) / c.unit)));
  for (let y = 0; y < cropHeight; y++) {
    const sy = win.y + y;
    let i = y * (cropWidth * 3 + 1) + 1;
    for (let x = 0; x < cropWidth; x++) {
      const sx = win.x + x;
      const yv = (raw[base + sy * WIDTH + sx] - c.yOffset) * c.y;
      const chroma = uv + (sy >> 1) * (WIDTH / 2) + (sx >> 1);
      const u = raw[chroma] - 128, v = raw[chroma + pixels / 4] - 128;
      rows[i++] = clip(yv + c.rV * v);
      rows[i++] = clip(yv + c.gU * u + c.gV * v);
      rows[i++] = clip(yv + c.bU * u);
    }
  }
  const hdr = Buffer.alloc(13);
  hdr.writeUInt32BE(cropWidth, 0); hdr.writeUInt32BE(cropHeight, 4); hdr[8] = 8; hdr[9] = 2;
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), pngChunk('IHDR', hdr),
    pngChunk('IDAT', deflateSync(rows, { level: 3 })), pngChunk('IEND', Buffer.alloc(0))]);
  need(png.length < 45_000_000, 'crop exceeds the frozen report limit');
  fs.writeFileSync(dest, png, { flag: 'wx' });
  return createHash('sha256').update(png).digest('hex');
}
function json(dest, value) { fs.writeFileSync(dest, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' }); }
function text(dest, value) { fs.writeFileSync(dest, value, { flag: 'wx' }); }
function testOrder(data) {
  // Production has no fixture, ledger, free-space override, path, or tool options on its CLI.
  need(data.pieces.length === 5 && data.captureReports.length === 2 && data.captureReports.every(s => oid.test(s)), 'order data invalid');
  for (const p of data.pieces) {
    const label = n => String(n).padStart(6, '0');
    need(/^(ribs|heart|marsh|spine|reveal)$/.test(p.place) && p.last === p.first + 119 &&
      p.file === 'film-uhd-final-60fps-' + label(p.first) + '-' + label(p.last) + '.mp4' &&
      p.expected.length === 2 && p.expected.every(([n, h]) => Number.isSafeInteger(n) && n > 0 && sha.test(h)) &&
      p.flagged.length > 0 && p.flagged.every(n => Number.isInteger(n) && n >= 5 && n <= 7) && p.control === 4, 'piece data invalid');
  }
  need(new Set(data.pieces.map(p => p.file)).size === 5 && data.pieces.reduce((sum, p) => sum + p.flagged.length, 0) === 10,
    'piece data missing or duplicate');
}
function bytesFree(work) {
  const s = fs.statfsSync(work, { bigint: true });
  return s.bavail * s.bsize;
}
function table(rows) {
  const header = 'place\tfilm_frame\toffset\tflagged\tplane\tsamples\tchanged\tMAE\tmax\tbounds_inclusive\tPSNR_dB\tworst_sliding_window_x\tworst_sliding_window_y\tworst_sliding_window_side\tworst_sliding_window_MAE\tfixed_grid64_worst_cell_x\tfixed_grid64_worst_cell_y\tfixed_grid64_worst_cell_MAE\tfixed_grid64_cells_gt_2\tfixed_grid64_cells_gt_4\tfixed_grid64_cells_gt_8';
  return [header, ...rows.flatMap(r => Object.entries(r.planes).map(([k, p]) => {
    const b = p.bounds, t = p.fixedGrid64, fixed = n => typeof n === 'number' ? n.toFixed(8) : n;
    return [r.place, r.frame, r.offset, r.flagged, k, p.samples, p.changedSamples, fixed(p.meanAbsoluteDifference),
      p.maxAbsoluteDifference, b ? b.xMin + ',' + b.yMin + ':' + b.xMax + ',' + b.yMax : 'none', fixed(p.psnrDb),
      p.worstSlidingWindow.x, p.worstSlidingWindow.y, p.worstSlidingWindow.side, fixed(p.worstSlidingWindow.meanAbsoluteDifference),
      t?.worstGridCell.x ?? '', t?.worstGridCell.y ?? '', t ? fixed(t.worstGridCell.meanAbsoluteDifference) : '',
      t?.over2 ?? '', t?.over4 ?? '', t?.over8 ?? ''].join('\t');
  }))].join('\n') + '\n';
}

const colorMethod = 'Nearest chroma: U,V at floor(x/2),floor(y/2). RGB channel math uses reported signed Q16 coefficients, adds 32768 then floors and clamps to 0..255. PNG is lossless RGB of that integer conversion, not raw planes.';
export async function measure(work, { data = order, free = bytesFree, beforeRepeat = () => {},
  onScratch = () => {}, onApproval = () => {} } = {}) {
  work = checkedWork(work);
  testOrder(data);
  const scratch = path.join(work, scratchName);
  need(!fs.existsSync(scratch), 'one-time scratch already exists; do not rerun');
  const beforeStartUtc = new Date().toISOString();
  const before = await snapshot(work, data);
  need(before.problems.length === 0, 'M2: ' + before.problems.join('; '));
  const available = free(work);
  need(available >= BigInt(freeMin), 'M3: less than 512 MiB free in W');
  fs.mkdirSync(scratch);
  safeDir(scratch, 'measurement scratch');
  const pack = path.join(scratch, 'report');
  fs.mkdirSync(pack);
  await onScratch();
  const approved = new Map();
  function record(name, body) {
    text(path.join(pack, name), body);
    approved.set(name, createHash('sha256').update(body, 'utf8').digest('hex'));
  }
  function recordJson(name, value) { record(name, JSON.stringify(value, null, 2) + '\n'); }
  recordJson('custody-before.json', { startedUtc: beforeStartUtc, endedUtc: new Date().toISOString(),
    reports: data.captureReports, freeBytesBeforeScratch: String(available), ...before });
  const facts = { ffmpeg: null, ffprobe: null, colorMethod, pieces: [] };
  const rows = [], crops = [];
  let workFault = null;
  let stage = 'M4';
  try {
    facts.ffmpeg = version('ffmpeg');
    facts.ffprobe = version('ffprobe');
    for (const p of data.pieces) {
      stage = 'M4';
      const sources = captures.map(c => path.join(pieceDir(work, c), p.file));
      const pair = { place: p.place, file: p.file, streams: [] };
      facts.pieces.push(pair);
      const observed = sources.map((source, i) => {
        const current = probe(source);
        const { packets, ...shape } = current;
        pair.streams.push({ capture: i + 1, ...shape });
        return current;
      });
      for (const s of pair.streams) assertNative(s);
      for (const [i, source] of sources.entries()) {
        pair.streams[i].timing = verifyTiming(observed[i], probe(source, true));
        pair.streams[i].cropConversion = outputColor(pair.streams[i]);
      }
      need(pair.streams.every(s => s.timing.frameCount === pieceFrames && s.timing.grid === 'exact offset/60 seconds'),
        'M4: the two full presentation domains are not aligned');
      stage = 'M5';
      const rawPath = [path.join(scratch, 'capture-1.yuv'), path.join(scratch, 'capture-2.yuv')];
      for (const [i, source] of sources.entries()) pair.streams[i].presentation = decode(source, rawPath[i], pair.streams[i].timing);
      const raw = rawPath.map(f => fs.readFileSync(f));
      need(raw.every(b => b.length === rawBytes), 'raw readback length changed');
      stage = 'M6';
      const pairRows = Array.from({ length: FRAMES }, (_, offset) => ({
        place: p.place, frame: p.first + offset, offset, flagged: p.flagged.includes(offset),
        planes: compareFrame(raw[0], raw[1], offset),
      }));
      rows.push(...pairRows);
      const controlFrom = p.flagged[0]; // Fixed control offset in the window of the earliest flagged frame.
      for (const offset of [...p.flagged, p.control]) {
        const at = offset === p.control ? controlFrom : offset;
        const anchor = cropAnchor(pairRows[at].planes);
        const win = cropWindow(anchor);
        for (const [i, b] of raw.entries()) {
          const name = p.place + '-f' + String(p.first + offset).padStart(6, '0') + '-capture' + (i + 1) +
            '-x' + String(win.x).padStart(4, '0') + '-y' + String(win.y).padStart(4, '0') + '.png';
          approved.set(name, writeCrop(path.join(pack, name), b, offset, win, pair.streams[i].cropConversion));
          crops.push({ file: name, place: p.place, filmFrame: p.first + offset, offset, capture: i + 1,
            windowFromFilmFrame: p.first + at, anchorLumaCoordinates: anchor, ...win });
        }
      }
      json(path.join(scratch, p.place + '-rows.json'), pairRows);
      for (const f of rawPath) { fileStat(f); fs.unlinkSync(f); }
    }
  } catch (e) { workFault = new Error(stage + ': ' + String(e?.message ?? 'measurement failed')); }
  await beforeRepeat();
  const afterStartUtc = new Date().toISOString();
  const after = await snapshot(work, data);
  const matches = same(before, after) && after.problems.length === 0;
  recordJson('custody-after.json', { startedUtc: afterStartUtc, endedUtc: new Date().toISOString(),
    reports: data.captureReports, matchedM2: matches, ...after });
  if (workFault) text(path.join(scratch, 'PARTIAL.txt'), 'PARTIAL ONLY: ' + workFault.message + '\n');
  recordJson('stream-facts.json', facts);
  if (matches && workFault) throw workFault; // Unchanged inputs do not make a failed pair publishable.
  if (matches) need(rows.length === 60 && crops.length === 30, 'row or crop count departed from the order');
  const status = matches ? 'COMPARED' : 'HOLD_M7_INPUT_CHANGED';
  if (matches) {
    recordJson('comparison.json', { rows, crops, method: {
      psnr: '10*log10(255^2/MSE), Infinity for zero square error',
      bounds: 'inclusive zero-based per-plane coordinates, null for exact equality',
      worstSlidingWindow: 'Every possible full 64 x 64 Y window and every native 32 x 32 rectangle in U and V. Ties use topmost then leftmost. Paired crops center on the true worst Y window, or on the stronger worst U or V window if only chroma changes, converted to luma coordinates. Unchanged frames use the top left.',
      fixedGrid64: 'Worst cell of the fixed grid, not a sliding-window search. 60 columns, 34 rows; y=0,64,...,2048,2096. Bottom grid row overlaps by 16 lines. Counts are cells with strict MAE >2, >4, >8. Ties use topmost then leftmost.',
      colorMethod,
    } });
    record('comparison.txt', table(rows));
  }
  record('index.txt', [
    'MEASUREMENT STATUS: ' + status,
    'Only existing encoded pieces were decoded. These numbers do not recover pre-encode RGBA or explain its change.',
    'The PC makes no visual or C4 decision.',
    matches ? 'comparison.json: 60 frame rows, 30 crops. comparison.txt: 180 plane rows.' :
      'Evidence-only M7 HOLD: only this index and the two custody records are eligible for publication.',
    ...(matches ? ['Worst sliding windows are exhaustive. Separate fixed-grid counts and cell maxima are not sliding results.'] : []),
    'Capture reports: ' + data.captureReports.join(' and '),
    'Approved controls: offsets 0-4 and 8-11. Each crop control is offset 4 at the earliest flagged window.',
    '',
  ].join('\n'));
  onApproval(new Map([...approved].filter(([name]) => matches || notes.has(name))));
  return status;
}

function gitCommand(root, args, options = {}) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', GIT_ASKPASS: '', GH_PROMPT_DISABLED: '1', GIT_OPTIONAL_LOCKS: '0' };
  for (const key of Object.keys(env)) if (/^GIT_(DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|NAMESPACE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|CONFIG_PARAMETERS|CONFIG_COUNT|CONFIG_KEY_\d+|CONFIG_VALUE_\d+)$/.test(key)) delete env[key];
  return { args: ['--no-replace-objects', '-C', root, '-c', 'gc.auto=0', '-c', 'maintenance.auto=false',
    '-c', 'core.fsmonitor=false', '-c', 'http.lowSpeedLimit=1', '-c', 'http.lowSpeedTime=30', ...args],
    options: { ...options, env: { ...env, ...options.env } } };
}
function repoGit(root, args, options = {}) {
  const cmd = gitCommand(root, args, options);
  return run('git', cmd.args, cmd.options).stdout;
}
function repoNetwork(root, args, options = {}) {
  const cmd = gitCommand(root, args, options);
  const win = process.platform === 'win32';
  const child = spawn('git', cmd.args, { env: cmd.options.env, stdio: ['ignore', 'pipe', 'ignore'],
    windowsHide: true, detached: !win });
  return new Promise((resolve, reject) => {
    const chunks = [];
    let bytes = 0, done = false;
    function finish(e, stdout) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (e) reject(e); else resolve(stdout);
    }
    function terminate() {
      if (child.pid && win && child.exitCode === null && child.signalCode === null) {
        // Only this exact spawned process's tree, never a desktop task identified by name.
        try {
          const killer = spawn('C:\\Windows\\System32\\taskkill.exe', ['/PID', String(child.pid), '/T', '/F'],
            { stdio: 'ignore', windowsHide: true });
          let killCap;
          const clear = () => clearTimeout(killCap);
          killer.on('error', clear); killer.on('close', clear);
          killCap = setTimeout(() => { killer.kill(); child.kill(); }, 5000);
          killCap.unref();
          killer.unref();
        } catch { child.kill(); }
      } else if (child.pid && !win) {
        try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); }
      }
      child.stdout.destroy();
      child.unref();
    }
    const timer = setTimeout(() => { terminate(); finish(new Error('git failed (transport wall deadline)')); },
      options.timeout ?? 120000);
    child.stdout.on('data', b => {
      bytes += b.length;
      if (bytes > 1_048_576) { terminate(); finish(new Error('git failed (transport output cap)')); }
      else chunks.push(b);
    });
    child.on('error', e => finish(new Error('git failed (' + code(e) + ')')));
    child.on('close', status => {
      if (status === 0) finish(null, Buffer.concat(chunks).toString('utf8'));
      else finish(new Error('git failed (transport exit ' + (status ?? 'signal') + ')'));
    });
  });
}
function absent(file, label) {
  try { fs.lstatSync(file); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
  throw new Error(label);
}
async function gitMeta(root, label, lease, networkMs) {
  const git = (...args) => repoGit(root, args);
  const dir = safeDir(path.join(root, '.git'), 'report .git');
  if (lease) lease();
  else absent(path.join(dir, 'index.lock'), 'report clone has an existing index lock');
  for (const name of ['rebase-merge', 'rebase-apply', 'MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'sequencer', 'info/grafts'])
    absent(path.join(dir, name), 'report clone has pending Git work or grafts: ' + name);
  need(pathKey(git('rev-parse', '--show-toplevel').trim()) === pathKey(root),
    'report Git root mismatch');
  need(git('symbolic-ref', '--quiet', '--short', 'HEAD').trim() === reportBranch, 'report branch mismatch');
  need(git('remote', 'get-url', '--all', 'origin').trim() === label &&
    git('remote', 'get-url', '--push', '--all', 'origin').trim() === label, 'report origin mismatch');
  const head = git('rev-parse', '--verify', 'HEAD^{commit}').trim();
  const remote = (await repoNetwork(root, ['ls-remote', '--exit-code', '--refs', 'origin',
    'refs/heads/' + reportBranch], { timeout: networkMs })).trim();
  need(oid.test(head) && remote === head + '\trefs/heads/' + reportBranch, 'report clone is not at the freshly observed remote tip');
  need(git('ls-files', '-v', '-z').split('\0').filter(Boolean).every(line => line.startsWith('H ')),
    'report index has hidden, unmerged or skipped paths');
  const changes = git('status', '--porcelain=v1', '-z', '--untracked-files=all', '--ignored=matching').split('\0').filter(Boolean);
  return { git, changes, head };
}
function checkReportRoot(report) {
  report = path.resolve(report);
  need(path.basename(report) === 'The-Carcass-Report', 'expected the frozen sibling report clone');
  return safeDir(report, 'report clone');
}
function packPaths(report) {
  const base = reportDir.split('/').reduce((p, name) => safeDir(path.join(p, name), 'report subtree'), report);
  return { base, target: path.join(base, packName) };
}
function knownFiles(source) {
  const index = fs.readFileSync(path.join(source, 'index.txt'), 'utf8').split('\n', 1)[0];
  const all = fs.readdirSync(source).sort();
  if (index === 'MEASUREMENT STATUS: HOLD_M7_INPUT_CHANGED') {
    for (const n of notes) fileStat(path.join(source, n));
    return [...notes].sort();
  }
  need(index === 'MEASUREMENT STATUS: COMPARED', 'wrong or incomplete scratch index');
  const pngs = all.filter(n => cropName.test(n));
  const allowed = [...plainFiles, ...pngs].sort();
  need(pngs.length === 30 && same(all, allowed), 'scratch pack is not the exact 6 records and 30 crops');
  return allowed;
}
function inPack(name) { return reportDir + '/' + packName + '/' + name; }
function checkReportPair(work, report) {
  work = checkedWork(work);
  report = checkReportRoot(report);
  need(pathKey(path.dirname(work)) === pathKey(path.dirname(report)), 'work and report clone are not siblings');
  return [work, report];
}
export async function checkReport(work, report, action, remote = origin) {
  [work, report] = checkReportPair(work, report);
  const { changes } = await gitMeta(report, remote);
  const { target } = packPaths(report);
  need(changes.length === 0, 'report clone is not clean');
  absent(target, 'report destination already exists');
  need(['publish', 'note'].includes(action), 'unknown report preflight action');
  return 'COMPARE REPORT: CLEAN AT REMOTE TIP; NOTHING STAGED OR COPIED';
}

export function claimAttempt(work, orderSha = 'a'.repeat(40)) {
  work = checkedWork(work);
  need(oid.test(orderSha), 'noncanonical attempt SHA');
  absent(path.join(work, scratchName), 'measurement scratch already exists; do not rerun');
  const attempt = path.join(work, attemptName + '-' + orderSha);
  fs.mkdirSync(attempt);
  return safeDir(attempt, 'measurement attempt');
}

function sameEntry(a, b) {
  return a.dev === b.dev && a.ino === b.ino && a.ino !== 0n && a.birthtimeNs === b.birthtimeNs;
}

export function verifyLocalTopology(film, work, report) {
  need([film, work, report].every(path.isAbsolute), 'all managed roots must be absolute');
  [work, report] = checkReportPair(work, report);
  film = safeDir(path.resolve(film), 'film clone');
  need(path.basename(film) === 'The-Carcass-Perplexity' && pathKey(path.dirname(film)) === pathKey(path.dirname(work)),
    'managed clones are not fixed siblings');
  const parent = path.dirname(work);
  for (let at = parent; ; at = path.dirname(at)) {
    safeDir(at, 'managed ancestor');
    if (path.dirname(at) === at) break;
  }
  for (const p of [path.join(film, '.git'), path.join(report, '.git'), path.join(work, 'logs'),
    ...captures.map(cap => pieceDir(work, cap)), packPaths(report).base]) safeDir(p, 'managed subtree');
  for (const n of ['JOURNAL.md', 'powershell-way.txt']) {
    const st = fileStat(path.join(work, n));
    need(st.nlink === 1n, 'alternate link or redirected managed file: ' + n);
  }
}

// Cooperative exclusion, not a system-wide execution ban. Legacy helpers respect W/start.lock,
// ordinary Git respects its own index.lock, and this publisher never writes either ordinary index.
export function reserveLocal(film, work, report, orderSha) {
  need(oid.test(orderSha), 'noncanonical lease SHA');
  work = checkedWork(work);
  report = checkReportRoot(report);
  film = safeDir(path.resolve(film), 'film clone');
  need(path.basename(film) === 'The-Carcass-Perplexity' && pathKey(path.dirname(film)) === pathKey(path.dirname(work)) &&
    pathKey(path.dirname(report)) === pathKey(path.dirname(work)), 'managed clones are not fixed siblings');
  const locks = [];
  function owned(x) {
    const actual = fileStat(x.file);
    return actual.nlink === 1n && sameEntry(actual, x.stat) && sameEntry(fs.fstatSync(x.fd, { bigint: true }), x.stat) &&
      fs.readFileSync(x.file, 'utf8') === orderSha + '\n' &&
      (!x.dir || sameEntry(fs.lstatSync(x.dir, { bigint: true }), x.dirStat));
  }
  function acquire(file, dir = null, dirStat = null) {
    const fd = fs.openSync(file, 'wx');
    const x = { file, fd, stat: fs.fstatSync(fd, { bigint: true }), dir, dirStat };
    locks.push(x);
    fs.writeFileSync(fd, orderSha + '\n', 'ascii');
    fs.fsyncSync(fd);
    need(owned(x), 'reservation path was altered during acquisition');
  }
  function verify() {
    need(locks.length === 3 && locks.every(owned), 'managed reservation no longer intact');
  }
  function release() {
    let clean = true;
    for (const x of locks.toReversed()) {
      let proved = false;
      try { proved = owned(x); } catch { /* Never delete an unproved replacement. */ }
      try {
        fs.closeSync(x.fd);
        if (!proved) { clean = false; continue; }
        need(sameEntry(fileStat(x.file), x.stat), 'reservation changed after closing handle');
        fs.unlinkSync(x.file);
        if (x.dir) fs.rmdirSync(x.dir);
      } catch { clean = false; }
    }
    locks.length = 0;
    return clean;
  }
  try {
    const start = path.join(work, 'start.lock');
    fs.mkdirSync(start);
    acquire(path.join(start, 'measurement-owner.txt'), start, fs.lstatSync(start, { bigint: true }));
    acquire(path.join(safeDir(path.join(film, '.git'), 'film .git'), 'index.lock'));
    acquire(path.join(safeDir(path.join(report, '.git'), 'report .git'), 'index.lock'));
    verify();
    return { verify, release };
  } catch (e) {
    release();
    throw e;
  }
}

function winRoot(folder, child) {
  need(process.platform === 'win32', 'native Windows custody proof required');
  const root = 'C:\\Users\\Brandon\\Desktop\\The-Carcass-4K';
  const expected = path.join(root, child);
  need(path.isAbsolute(folder) && pathKey(path.resolve(folder)) === pathKey(expected), 'fixed Windows path mismatch for ' + child);
  return safeDir(expected, child);
}
function startNativeGuard(film, work, report, orderSha) {
  const ps = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
  const guard = path.join(film, 'handoff', 'compare', 'native-guard.ps1');
  const body = fs.readFileSync(guard, 'utf8');
  need(body.length < 10_000 && ascii(body.split('\n', 1)[0]), 'native guard bytes outside bounds');
  const quote = value => "'" + value.replaceAll("'", "''") + "'";
  const command = '& {\n' + body + '\n} -OwnerPid ' + process.pid + ' -OrderSha ' + quote(orderSha) +
    ' -Film ' + quote(film) + ' -Work ' + quote(work) + ' -Report ' + quote(report);
  const child = spawn(ps, ['-NoLogo', '-NoProfile', '-NonInteractive',
    '-EncodedCommand', Buffer.from(command, 'utf16le').toString('base64')],
  { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  let waiting, ended = false;
  const queue = [];
  function send(line) {
    if (waiting) { const f = waiting; waiting = null; f(line); }
    else if (!queue.length) queue.push(line); else ended = true;
  }
  function end() { ended = true; send(null); }
  child.on('error', end); child.on('close', end); child.stdin.on('error', end);
  const rl = createInterface({ input: child.stdout, crlfDelay: Infinity });
  rl.on('line', send);
  function response() {
    return new Promise((resolve, reject) => {
      if (ended) return reject(new Error('native custody helper stopped'));
      function finish(line) {
        clearTimeout(timer);
        if (line === 'NATIVE: HELD') resolve(); else reject(new Error('native custody or process proof refused'));
      }
      const timer = setTimeout(() => { waiting = null; reject(new Error('native custody proof timed out')); }, 45000);
      if (queue.length) finish(queue.shift()); else waiting = finish;
    });
  }
  async function request(command) {
    need(!ended, 'native custody helper not alive');
    child.stdin.write(command + '\n');
    await response();
  }
  return {
    ready: response, request,
    close() { if (!ended) child.stdin.end('close\n'); rl.close(); child.kill(); },
  };
}

function approvedBlob(source, name) {
  const p = path.join(source, name);
  const before = fileStat(p);
  need(before.nlink === 1n && before.size > 0n && before.size < 2_000_000n, 'report file size or link refused: ' + name);
  const bytes = fs.readFileSync(p);
  need(same(statRecord(before), statRecord(fileStat(p))) && BigInt(bytes.length) === before.size,
    'report bytes changed while reading: ' + name);
  if (name.endsWith('.png')) {
    need(bytes.length > 57 && bytes.subarray(0, 16).toString('hex') === '89504e470d0a1a0a0000000d49484452' &&
      bytes.readUInt32BE(16) === 640 && bytes.readUInt32BE(20) === 360 && bytes[24] === 8 && bytes[25] === 2 &&
      bytes.subarray(-12).toString('hex') === '0000000049454e44ae426082', 'wrong crop format: ' + name);
  } else {
    const clean = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    need(!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(clean), 'report text is not clean: ' + name);
    if (name.endsWith('.json')) JSON.parse(clean);
  }
  return bytes;
}

// This is deliberately not the frozen report helper. Use a private index and commit object; the
// report branch, index and working files stay put even on success. The only remote write is one
// nonforce push of the proved object to the fixed report ref. The hook pins the advertised old
// tip from that very push, including refusal if the report branch was deleted or moved backward.
export async function publishReport(work, report, action, orderSha, remote = origin, lease = null, reason = 'M2',
  approved = null, deadlines = { look: 120000, push: 300000 }) {
  [work, report] = checkReportPair(work, report);
  need(oid.test(orderSha) && ['publish', 'note'].includes(action), 'unqualified report action');
  const attempt = safeDir(path.join(work, attemptName + '-' + orderSha), 'measurement attempt');
  const send = path.join(attempt, 'send');
  fs.mkdirSync(send);
  const hooks = safeDir(send, 'measurement send');
  const initial = await gitMeta(report, remote, lease, deadlines.look);
  need(initial.changes.length === 0, 'report clone is not clean');
  absent(packPaths(report).target, 'report destination already exists');
  const parent = initial.head;
  const ref = 'refs/heads/' + reportBranch;
  const env = { GIT_INDEX_FILE: path.join(send, 'index') };
  const g = (args, opts = {}) => repoGit(report, ['-c', 'core.hooksPath=' + hooks, ...args], {
    ...opts, env: { ...env, ...opts.env },
  });
  const candidatePaths = [];
  function stage(name, bytes) {
    const where = inPack(name);
    const id = g(['hash-object', '-w', '--no-filters', '--stdin'], { input: bytes, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
    need(oid.test(id), 'cannot establish report blob ID');
    g(['update-index', '--add', '--cacheinfo', '100644,' + id + ',' + where]);
    candidatePaths.push('A\t' + where);
  }
  g(['read-tree', parent]);
  let title;
  if (action === 'note') {
    need(/^M[2-7]$/.test(reason), 'unapproved public note reason code');
    title = 'Measurement HOLD: fixed R1 note';
    stage('hold.txt', Buffer.from(new Date().toISOString() + ' Measurement HOLD ' + orderSha +
      ': ' + reason + ' stopped before a qualified result. No metrics or images were sent.\n'));
  } else {
    const base = safeDir(path.join(work, scratchName), 'measurement scratch');
    const source = safeDir(path.join(base, 'report'), 'scratch report');
    const expected = knownFiles(source);
    if (approved) need(same([...approved.keys()].sort(), expected), 'M8: report paths depart from the measured allowlist');
    for (const name of expected) {
      const bytes = approvedBlob(source, name);
      if (approved) need(createHash('sha256').update(bytes).digest('hex') === approved.get(name),
        'M8: report bytes differ from the approved measurement output: ' + name);
      stage(name, bytes);
    }
    title = expected.length === 3 ? 'Measurement HOLD: before and after custody records' :
      'Read-only comparison of the two preserved Vulkan captures';
  }
  const tree = g(['write-tree']).trim();
  need(oid.test(tree), 'cannot establish isolated report tree');
  const author = 'Brandon Church';
  const email = '200545962+BrandonChurch93@users.noreply.github.com';
  const now = new Date().toISOString();
  const candidate = g(['-c', 'commit.gpgSign=false', '-c', 'i18n.commitEncoding=UTF-8', 'commit-tree', tree, '-p', parent,
    '-m', title, '-m', 'Co-authored-by: Perplexity <noreply@perplexity.ai>'], {
    env: { GIT_AUTHOR_NAME: author, GIT_AUTHOR_EMAIL: email, GIT_AUTHOR_DATE: now,
      GIT_COMMITTER_NAME: author, GIT_COMMITTER_EMAIL: email, GIT_COMMITTER_DATE: now },
  }).trim();
  need(oid.test(candidate) &&
    g(['rev-list', '--parents', '-n', '1', candidate]).trim() === candidate + ' ' + parent,
  'candidate is not the exact one-child report commit');
  const delta = g(['diff-tree', '--no-commit-id', '--no-renames', '--name-status', '-r', parent, candidate])
    .trim().split('\n').map(line => line.replace(/\r$/, '')).sort();
  need(same(delta, candidatePaths.sort()), 'candidate would send something beyond the exact standalone report additions');
  const final = await gitMeta(report, remote, lease, deadlines.look);
  need(final.head === parent && final.changes.length === 0, 'report clone or public tip changed before push');
  absent(packPaths(report).target, 'report destination appeared before push');
  const hook = [
    '#!/bin/sh',
    'IFS=" " read -r source new target old extra || exit 1',
    'test -z "$extra" && test "$new" = ' + candidate + ' && test "$target" = ' + ref +
      ' && test "$old" = ' + parent + ' || exit 1',
    'if IFS= read -r extra; then exit 1; fi',
    'exit 0',
    '',
  ].join('\n');
  fs.writeFileSync(path.join(hooks, 'pre-push'), hook, { flag: 'wx', mode: 0o755 });
  const prePushInput = path.join(hooks, 'pre-push.input');
  fs.writeFileSync(prePushInput, candidate + ' ' + candidate + ' ' + ref + ' ' + parent + '\n', { flag: 'wx' });
  const prePush = g(['hook', 'run', '--to-stdin=' + prePushInput, 'pre-push', '--', 'origin', remote]);
  need(prePush.length === 0, 'unexpected pre-push capability output');
  if (lease) lease();
  await repoNetwork(report, ['-c', 'core.hooksPath=' + hooks, '-c', 'push.followTags=false', '-c', 'push.recurseSubmodules=no',
    '-c', 'push.pushOption=', 'push', '--porcelain', remote, candidate + ':' + ref], { env, timeout: deadlines.push });
  return candidate;
}

async function supervise(workArg, reportArg, orderSha, filmArg, bashExe) {
  let lease, native;
  let stage = 'M1', outcome;
  const diagnostic = e =>
    console.log('DETAIL: ' + String(e?.message ?? 'unknown failure').replace(/[\r\n]/g, ' ').slice(0, 400));
  try {
    const film = winRoot(filmArg, 'The-Carcass-Perplexity');
    const work = winRoot(workArg, 'work');
    const report = winRoot(reportArg, 'The-Carcass-Report');
    verifyLocalTopology(film, work, report);
    need(path.isAbsolute(bashExe) && path.basename(bashExe).toLowerCase() === 'bash.exe',
      'unqualified native Git Bash executable');
    need(oid.test(orderSha), 'noncanonical order SHA');
    native = startNativeGuard(film, work, report, orderSha);
    await native.ready();
    claimAttempt(work, orderSha);
    await native.request('attempt');
    lease = reserveLocal(film, work, report, orderSha);
    async function idle() {
      lease.verify();
      const phase = run(bashExe, ['./handoff/compare/run-order.sh', orderSha, '--reserved-idle'], {
        cwd: film, timeout: 605000,
      });
      process.stdout.write(phase.stdout);
      await native.request('check');
      lease.verify();
    }
    await idle();
    stage = 'M2';
    let status, failed, approved;
    try {
      status = await measure(work, { onScratch: () => native.request('scratch'), onApproval: plan => { approved = plan; } });
    } catch (e) {
      failed = e;
      diagnostic(e);
    }
    if (failed) {
      const tag = /^M[2-7]\b/.exec(String(failed.message ?? ''))?.[0] ?? stage;
      stage = tag;
      try {
        await idle();
        const sent = await publishReport(work, report, 'note', orderSha, origin, lease.verify, tag);
        console.log('REPORT: PUSHED ' + sent);
        outcome = 'HOLD ' + tag + ': measurement stopped; only a fixed R1 note was sent';
      } catch (e) {
        diagnostic(e);
        outcome = 'HOLD ' + tag + ': measurement stopped; no proved report, preserve the local evidence';
      }
    } else {
      stage = 'M8';
      await idle();
      need(approved instanceof Map, 'measured report byte manifest missing');
      const sent = await publishReport(work, report, 'publish', orderSha, origin, lease.verify, undefined, approved);
      console.log('REPORT: PUSHED ' + sent);
      outcome = status === 'COMPARED' ? 'COMPARED' :
        'HOLD M7: input changed; only both custody records and their HOLD index were sent';
    }
  } catch (e) {
    diagnostic(e);
    outcome = 'HOLD ' + stage + ': comparison refused; preserve the local evidence and do not retry';
  } finally {
    if (lease && !lease.release())
      outcome = 'HOLD M9: reservation could not be safely released; no retry or repair';
    native?.close();
  }
  console.log('RESULT: ' + outcome);
  return outcome === 'COMPARED' ? 0 : 1;
}

async function cli([cmd, work, report, sha, film, bashExe, ...rest]) {
  need(rest.length === 0 && cmd === 'supervise' && work && report && oid.test(sha) && film && bashExe, 'invalid comparison entry');
  return supervise(work, report, sha, film, bashExe);
}
if (process.argv[1] && pathKey(path.resolve(process.argv[1])) === pathKey(fileURLToPath(import.meta.url))) {
  try { process.exitCode = await cli(process.argv.slice(2)); }
  catch (e) {
    console.error('DETAIL: ' + String(e?.message ?? 'unknown failure').replace(/[\r\n]/g, ' ').slice(0, 400));
    process.exitCode = 1;
  }
}
