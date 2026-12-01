import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const order = JSON.parse(fs.readFileSync(new URL('./order-data.json', import.meta.url)));
export const WIDTH = 3840, HEIGHT = 2160, FRAMES = 12;
const pixels = WIDTH * HEIGHT, frameBytes = pixels * 3 / 2, rawBytes = frameBytes * FRAMES;
const freeMin = 512 * 1024 * 1024;
const captures = ['capture-vulkan', 'capture-vulkan-2'];
const scratchName = 'compare-captures-1-scratch';
const packName = 'compare-captures-1';
const reportDir = 'handoff/reports/windows-rtx5080';
const reportBranch = 'local-render-report';
const origin = 'https://github.com/BrandonChurch93/The-Carcass-Perplexity.git';
const fields = ['codec_name', 'profile', 'pix_fmt', 'width', 'height', 'r_frame_rate', 'nb_frames',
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
function ascii(s) { return typeof s === 'string' && /^[\x20-\x7e]+$/.test(s); }
function version(program) {
  const s = run(program, ['-version']).stdout.split(/\r?\n/, 1)[0];
  need(ascii(s) && s.startsWith(program + ' version '), program + ' first version line invalid');
  return s;
}
export function probe(file) {
  const { stdout } = run('ffprobe', ['-v', 'error', '-protocol_whitelist', 'file', '-select_streams', 'v',
    '-show_entries', 'stream=' + fields.join(','), '-of', 'json', '-i', file]);
  const streams = JSON.parse(stdout).streams;
  need(Array.isArray(streams) && streams.length === 1, 'expected exactly one video stream');
  const stream = Object.fromEntries(fields.map(k => {
    const v = streams[0][k];
    need(v === undefined || (ascii(v) && v.length <= 160) || Number.isSafeInteger(v), 'invalid stream field ' + k);
    return [k, v ?? null];
  }));
  return stream;
}
export function assertNative(s) {
  need(s.pix_fmt === 'yuv420p' && s.width === WIDTH && s.height === HEIGHT,
    'no conversion: pix_fmt=' + s.pix_fmt + ' size=' + s.width + 'x' + s.height);
}

function decode(source, dest) {
  need(!fs.existsSync(dest), 'raw path already occupied');
  const { stderr } = run('ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'info', '-xerror', '-n',
    '-noauto_conversion_filters', '-protocol_whitelist', 'file', '-noautorotate', '-i', source,
    '-map', '0:v:0', '-an', '-sn', '-dn', '-filter_threads', '1', '-vf', 'showinfo=checksum=0',
    '-fps_mode', 'passthrough', '-frames:v', String(FRAMES), '-c:v', 'rawvideo', '-threads:v', '1',
    '-pix_fmt', '+yuv420p', '-f', 'rawvideo', dest]);
  const trace = [...stderr.matchAll(/\bn:\s*(\d+)\s+pts:\s*(-?\d+)\s+pts_time:\S+.*?\bfmt:(\S+).*?\bs:(\d+)x(\d+)\s/g)]
    .map(([, n, pts, fmt, w, h]) => ({ n: Number(n), pts: Number(pts), pix_fmt: fmt, width: Number(w), height: Number(h) }));
  // A bounded encoder may ask the decoder for a look-ahead frame. Only n=0..11 are written.
  need(trace.length >= FRAMES && trace.slice(0, FRAMES).every((t, i) => t.n === i && t.pix_fmt === 'yuv420p' &&
    t.width === WIDTH && t.height === HEIGHT && Number.isSafeInteger(t.pts) && (i === 0 || t.pts > trace[i - 1].pts)),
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
    psnrDb: square ? 10 * Math.log10(255 * 255 * samples / square) : 'Infinity' };
  if (sums) {
    let best = 0, over2 = 0, over4 = 0, over8 = 0;
    const area = 4096;
    for (let i = 0; i < sums.length; i++) {
      if (sums[i] > sums[best]) best = i;
      if (sums[i] > 2 * area) over2++;
      if (sums[i] > 4 * area) over4++;
      if (sums[i] > 8 * area) over8++;
    }
    stats.blocks64 = { count: sums.length, over2, over4, over8, worst: {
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
function cropWindow(worst) {
  const clip = (v, high) => Math.min(high, Math.max(0, v));
  return { x: clip(worst.x + 32 - cropWidth / 2, WIDTH - cropWidth),
    y: clip(worst.y + 32 - cropHeight / 2, HEIGHT - cropHeight), width: cropWidth, height: cropHeight };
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
  const header = 'place\tfilm_frame\toffset\tflagged\tplane\tsamples\tchanged\tMAE\tmax\tbounds_inclusive\tPSNR_dB\tworst64_x\tworst64_y\tworst64_MAE\tblocks_gt_2\tblocks_gt_4\tblocks_gt_8';
  return [header, ...rows.flatMap(r => Object.entries(r.planes).map(([k, p]) => {
    const b = p.bounds, t = p.blocks64, fixed = n => typeof n === 'number' ? n.toFixed(8) : n;
    return [r.place, r.frame, r.offset, r.flagged, k, p.samples, p.changedSamples, fixed(p.meanAbsoluteDifference),
      p.maxAbsoluteDifference, b ? b.xMin + ',' + b.yMin + ':' + b.xMax + ',' + b.yMax : 'none', fixed(p.psnrDb),
      t?.worst.x ?? '', t?.worst.y ?? '', t ? fixed(t.worst.meanAbsoluteDifference) : '',
      t?.over2 ?? '', t?.over4 ?? '', t?.over8 ?? ''].join('\t');
  }))].join('\n') + '\n';
}

const colorMethod = 'Nearest chroma: U,V at floor(x/2),floor(y/2). RGB channel math uses reported signed Q16 coefficients, adds 32768 then floors and clamps to 0..255. PNG is lossless RGB of that integer conversion, not raw planes.';
export async function measure(work, { data = order, free = bytesFree, beforeRepeat = () => {} } = {}) {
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
  json(path.join(pack, 'custody-before.json'), { startedUtc: beforeStartUtc, endedUtc: new Date().toISOString(),
    reports: data.captureReports, freeBytesBeforeScratch: String(available), ...before });
  const facts = { ffmpeg: version('ffmpeg'), ffprobe: version('ffprobe'), colorMethod, pieces: [] };
  const rows = [], crops = [];
  let workFault = null;
  try {
    for (const p of data.pieces) {
      const sources = captures.map(c => path.join(pieceDir(work, c), p.file));
      const pair = { place: p.place, file: p.file, streams: [] };
      facts.pieces.push(pair);
      for (const [i, source] of sources.entries()) pair.streams.push({ capture: i + 1, ...probe(source) });
      for (const s of pair.streams) { assertNative(s); s.cropConversion = outputColor(s); }
      const rawPath = [path.join(scratch, 'capture-1.yuv'), path.join(scratch, 'capture-2.yuv')];
      for (const [i, source] of sources.entries()) pair.streams[i].presentation = decode(source, rawPath[i]);
      const raw = rawPath.map(f => fs.readFileSync(f));
      need(raw.every(b => b.length === rawBytes), 'raw readback length changed');
      const pairRows = Array.from({ length: FRAMES }, (_, offset) => ({
        place: p.place, frame: p.first + offset, offset, flagged: p.flagged.includes(offset),
        planes: compareFrame(raw[0], raw[1], offset),
      }));
      rows.push(...pairRows);
      const controlFrom = p.flagged[0]; // Fixed control offset in the window of the earliest flagged frame.
      for (const offset of [...p.flagged, p.control]) {
        const at = offset === p.control ? controlFrom : offset;
        const win = cropWindow(pairRows[at].planes.Y.blocks64.worst);
        for (const [i, b] of raw.entries()) {
          const name = p.place + '-f' + String(p.first + offset).padStart(6, '0') + '-capture' + (i + 1) +
            '-x' + String(win.x).padStart(4, '0') + '-y' + String(win.y).padStart(4, '0') + '.png';
          writeCrop(path.join(pack, name), b, offset, win, pair.streams[i].cropConversion);
          crops.push({ file: name, place: p.place, filmFrame: p.first + offset, offset, capture: i + 1,
            windowFromFilmFrame: p.first + at, ...win });
        }
      }
      json(path.join(scratch, p.place + '-rows.json'), pairRows);
      for (const f of rawPath) { fileStat(f); fs.unlinkSync(f); }
    }
  } catch (e) { workFault = e; }
  json(path.join(pack, 'stream-facts.json'), facts);
  if (workFault) throw workFault; // A failed pair is not cleared, retried or published.
  need(rows.length === 60 && crops.length === 30, 'row or crop count departed from the order');
  await beforeRepeat();
  const afterStartUtc = new Date().toISOString();
  const after = await snapshot(work, data);
  const matches = same(before, after) && after.problems.length === 0;
  json(path.join(pack, 'custody-after.json'), { startedUtc: afterStartUtc, endedUtc: new Date().toISOString(),
    reports: data.captureReports, matchedM2: matches, ...after });
  const status = matches ? 'COMPARED' : 'HOLD_M7_INPUT_CHANGED';
  if (matches) {
    json(path.join(pack, 'comparison.json'), { rows, crops, method: {
      psnr: '10*log10(255^2/MSE), Infinity for zero square error',
      bounds: 'inclusive zero-based per-plane coordinates, null for exact equality',
      blocks64: '60 columns, 34 rows; y=0,64,...,2048,2096. Bottom row overlaps by 16 lines. Strict MAE >2, >4, >8. Ties use topmost then leftmost.',
      colorMethod,
    } });
    text(path.join(pack, 'comparison.txt'), table(rows));
  }
  text(path.join(pack, 'index.txt'), [
    'MEASUREMENT STATUS: ' + status,
    'Only existing encoded pieces were decoded. These numbers do not recover pre-encode RGBA or explain its change.',
    'The PC makes no visual or C4 decision.',
    matches ? 'comparison.json: 60 frame rows, 30 crops. comparison.txt: 180 plane rows.' :
      'Evidence-only M7 HOLD: only this index and the two custody records are eligible for publication.',
    'Capture reports: ' + data.captureReports.join(' and '),
    'Approved controls: offsets 0-4 and 8-11. Each crop control is offset 4 at the earliest flagged window.',
    '',
  ].join('\n'));
  return status;
}

function repoGit(root, ...args) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', GIT_ASKPASS: '', GH_PROMPT_DISABLED: '1', GIT_OPTIONAL_LOCKS: '0' };
  for (const key of Object.keys(env)) if (/^GIT_(DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|CONFIG_PARAMETERS|CONFIG_COUNT|CONFIG_KEY_\d+|CONFIG_VALUE_\d+)$/.test(key)) delete env[key];
  return run('git', ['--no-replace-objects', '-C', root, '-c', 'gc.auto=0', '-c', 'maintenance.auto=false', '-c', 'core.fsmonitor=false', ...args], { env }).stdout;
}
function gitMeta(root, label) {
  const git = (...args) => repoGit(root, ...args);
  const dir = safeDir(path.join(root, '.git'), 'report .git');
  for (const name of ['index.lock', 'rebase-merge', 'rebase-apply', 'MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'sequencer'])
    need(!fs.existsSync(path.join(dir, name)), 'report clone has pending Git work: ' + name);
  need(pathKey(git('rev-parse', '--show-toplevel').trim()) === pathKey(root),
    'report Git root mismatch');
  need(git('symbolic-ref', '--quiet', '--short', 'HEAD').trim() === reportBranch, 'report branch mismatch');
  need(git('remote', 'get-url', '--all', 'origin').trim() === label &&
    git('remote', 'get-url', '--push', '--all', 'origin').trim() === label, 'report origin mismatch');
  const head = git('rev-parse', '--verify', 'HEAD^{commit}').trim();
  const remote = git('ls-remote', '--exit-code', '--refs', 'origin', 'refs/heads/' + reportBranch).trim();
  need(oid.test(head) && remote === head + '\trefs/heads/' + reportBranch, 'report clone is not at the freshly observed remote tip');
  need(git('ls-files', '-v', '-z').split('\0').filter(Boolean).every(line => line.startsWith('H ')),
    'report index has hidden, unmerged or skipped paths');
  const changes = git('status', '--porcelain=v1', '-z', '--untracked-files=all', '--ignored=matching').split('\0').filter(Boolean);
  return { git, changes };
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
function optionalPlain(p) {
  try { need(fileStat(p).nlink === 1n, 'journal or notes path has an alternate link'); }
  catch (e) { if (e.code !== 'ENOENT') throw e; }
}
function journalPaths(work, report) {
  optionalPlain(path.join(work, 'JOURNAL.md'));
  const { base } = packPaths(report);
  optionalPlain(path.join(base, 'JOURNAL.md'));
  return base;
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
  const { changes } = gitMeta(report, remote);
  const { target } = packPaths(report);
  const base = journalPaths(work, report);
  if (action === 'note') {
    need(changes.length === 0, 'R1 blocked because report clone is not clean');
    optionalPlain(path.join(base, 'notes.md'));
    return 'R1 CLONE: CLEAN AT REMOTE TIP';
  }
  const scratch = safeDir(path.join(work, scratchName), 'measurement scratch');
  const source = safeDir(path.join(scratch, 'report'), 'scratch report');
  const expected = knownFiles(source);
  for (const n of expected) need(fileStat(path.join(source, n)).size < 45_000_000n, 'scratch file exceeds the report helper limit');
  if (action === 'prepare') {
    need(changes.length === 0, 'report clone is not clean before staging the new pack');
    fs.mkdirSync(target);
    for (const n of expected) fs.copyFileSync(path.join(source, n), path.join(target, n), fs.constants.COPYFILE_EXCL);
    return 'COMPARE REPORT: COPIED NEW FOLDER ONLY';
  }
  need(action === 'outgoing', 'unknown report preflight action');
  safeDir(target, 'measurement report destination');
  need(same(changes.sort(), expected.map(n => '?? ' + inPack(n)).sort()), 'report changes are not exactly the unstaged new pack');
  need(same(fs.readdirSync(target).sort(), expected), 'report folder is not the exact planned file set');
  for (const n of expected) {
    fileStat(path.join(target, n));
    need(await fileSha(path.join(target, n)) === await fileSha(path.join(source, n)), 'report copy bytes differ');
  }
  return 'COMPARE REPORT: EXACT OUTGOING PACK PLUS FROZEN JOURNAL COPY';
}

async function cli([cmd, work, report, ...rest]) {
  need(rest.length === 0 && work, 'expected measure W or a report check W R');
  if (cmd === 'measure' && report === undefined) {
    const status = await measure(work);
    console.log('COMPARE: ' + status);
    return status === 'COMPARED' ? 0 : 7;
  }
  need(report && ['prepare', 'outgoing', 'note'].includes(cmd), 'unknown measurement action');
  console.log(await checkReport(work, report, cmd));
  return 0;
}
if (process.argv[1] && pathKey(path.resolve(process.argv[1])) === pathKey(fileURLToPath(import.meta.url))) {
  try { process.exitCode = await cli(process.argv.slice(2)); }
  catch (e) {
    console.error('COMPARE: HOLD ' + String(e?.message ?? 'unknown failure').replace(/[\r\n]/g, ' ').slice(0, 400));
    process.exitCode = 1;
  }
}
