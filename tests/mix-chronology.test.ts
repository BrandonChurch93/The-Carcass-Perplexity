import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest';
// @ts-expect-error These CLI modules are native JavaScript.
import { mixCommand } from '../tools/mix.mjs';
// @ts-expect-error These CLI modules are native JavaScript.
import { RECIPE_SCHEMA, mixRecipeSha256 } from '../tools/lib/mix-receipt.mjs';

// No audio processing or subprocesses: the boundaries exchange ordinary marker bytes.
const seams = vi.hoisted(() => ({
  root: '',
  decode: vi.fn<(file: string, format: { rate: number; channels?: number }) => Buffer>(),
  encode: vi.fn<(command: string, argv: string[], options: { input: Buffer }) => { status: number }>(),
}));
vi.mock('../tools/lib/paths.mjs', async (original) => {
  const [{ mkdtempSync }, { tmpdir }, { join }] = await Promise.all([
    import('node:fs'), import('node:os'), import('node:path'),
  ]);
  seams.root = mkdtempSync(join(tmpdir(), 'carcass-mix-receipt-test-'));
  return { ...await original<object>(), ROOT: seams.root, rel: (...parts: string[]) => join(seams.root, ...parts) };
});
vi.mock('node:child_process', () => ({ spawnSync: seams.encode }));
vi.mock('../tools/lib/loudness.mjs', () => ({
  decode: seams.decode,
  wavBytes: (pcm: Buffer) => Buffer.concat([Buffer.alloc(44), pcm]),
}));
vi.mock('../tools/lib/mix-core.mjs', () => ({
  BITS: 16,
  buildMix: ({ music, clips, cut }: {
    music: Buffer; clips: (file: string) => Buffer; cut: { lines: { file: string }[] };
  }) => ({
    ok: true,
    pcm: Buffer.concat([music, clips(cut.lines[0].file)]),
    printed: [],
    report: { schema: 'carcass/mix 1', channels: 2, sampleRate: 48000, seconds: 2 },
  }),
}));

const cut = { schema: 'carcass/cutlist 1', fps: 60, frameCount: 120,
  music: { file: 'inputs/music', pieces: [{ from: 0, to: 2, at: 0 }] },
  lines: [{ file: 'inputs/voice', first: 0 }],
  sounds: [{ file: 'inputs/voice' }],
};
const cfg = { seed: 'test', audio: { sampleRate: 48000 } };
const local = (...parts: string[]) => path.join(seams.root, ...parts);
const files = {
  cut: local('cut/CUTLIST.json'), config: local('config/showcase.json'),
  music: local(cut.music.file), voice: local(cut.lines[0].file),
  flac: local('audio/mix/mix.flac'), report: local('audio/mix/mix.json'), wav: local('optional/mix.wav'),
};
const fileHash = (file: string) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const outputs = () => [files.flac, files.wav, files.report].map(fileHash);
const run = () => mixCommand({ wav: files.wav }, { print: () => {} });
const reportOnDisk = () => JSON.parse(fs.readFileSync(files.report, 'utf8'));
const stages = () => fs.readdirSync(seams.root, { recursive: true }).filter((p) => path.basename(String(p)).startsWith('.mix-'));

function put(file: string, bytes: string | object) {
  const value = typeof bytes === 'string' ? bytes : JSON.stringify(bytes);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, value);
}

beforeEach(() => {
  for (const name of fs.readdirSync(seams.root)) fs.rmSync(local(name), { recursive: true, force: true });
  put(files.cut, cut);
  put(files.config, cfg);
  put(files.music, 'prior music marker');
  put(files.voice, 'voice marker');
  seams.decode.mockReset().mockImplementation((file) => fs.readFileSync(file));
  seams.encode.mockReset().mockImplementation((_command, argv, { input }) => {
    fs.writeFileSync(argv.at(-1)!, input);
    return { status: 0 };
  });
});
afterEach(() => vi.restoreAllMocks());
afterAll(() => fs.rmSync(seams.root, { recursive: true, force: true }));

it('publishes stable canonical outputs, with an additive v2 receipt bound to exact source and output bytes', () => {
  const r = run();
  const bytes = Buffer.from('prior music markervoice marker');
  expect(r.ok).toBe(true);
  expect([r.out, r.wav, r.reportFile]).toEqual([files.flac, files.wav, files.report]);
  expect(fs.readFileSync(files.flac)).toEqual(bytes);
  expect(fs.readFileSync(files.wav)).toEqual(Buffer.concat([Buffer.alloc(44), bytes]));
  expect(seams.decode.mock.calls).toEqual([[files.music, { rate: 48000, channels: 2 }], [files.voice, { rate: 48000 }]]);
  expect(seams.encode).toHaveBeenCalledTimes(1);
  expect(seams.encode.mock.calls[0][0]).toBe('ffmpeg');
  expect(reportOnDisk()).toEqual({ schema: 'carcass/mix 1', file: 'audio/mix/mix.flac', channels: 2, sampleRate: 48000, seconds: 2,
    inputs: [{ file: cut.music.file, sha256: fileHash(files.music) }, { file: cut.lines[0].file, sha256: fileHash(files.voice) }],
    receipt: { schema: 'carcass/mix-receipt 2', recipeSha256: mixRecipeSha256(cut, cfg), outputSha256: fileHash(files.flac) },
  });
  const before = outputs();
  expect(run().ok).toBe(true);
  expect(outputs()).toEqual(before);
  expect(stages()).toEqual([]);
});

it.each([false, true])('rejects a replacement after decoding the old bytes (prior pair: %s)', (withPrior) => {
  const before = withPrior ? (run(), outputs()) : null;
  seams.decode.mockImplementationOnce((file) => {
    const old = fs.readFileSync(file);
    put(file, 'replacement music marker');
    return old;
  });
  expect(run).toThrow(/music changed during mixing; no new receipt/);
  if (before) expect(outputs()).toEqual(before);
  else expect([files.flac, files.wav, files.report].some((file) => fs.existsSync(file))).toBe(false);
  expect(stages()).toEqual([]);
  expect(run().ok).toBe(true);
  expect(reportOnDisk().receipt.schema).toBe(RECIPE_SCHEMA);
  expect(reportOnDisk().inputs[0].sha256).toBe(fileHash(files.music));
  expect(fs.readFileSync(files.flac, 'utf8')).toBe('replacement music markervoice marker');
});

it.each(['cut', 'config', 'voice'] as const)('checks the exact %s bytes before the first decoder call', (key) => {
  seams.decode.mockImplementationOnce((file) => {
    const old = fs.readFileSync(file);
    // Whitespace leaves cut/config semantics intact; the original bytes still changed in flight.
    fs.appendFileSync(files[key], ' ');
    return old;
  });
  expect(run).toThrow(/changed during mixing; no new receipt/);
  expect([files.flac, files.wav, files.report].some((file) => fs.existsSync(file))).toBe(false);
  expect(stages()).toEqual([]);
});

it.each(['source', 'promoted output'] as const)('keeps the old receipt if the %s changes during promotion', (kind) => {
  expect(run().ok).toBe(true);
  const oldReceipt = fileHash(files.report);
  const oldFlac = fileHash(files.flac);
  put(files.music, 'new music marker');
  const rename = fs.renameSync.bind(fs);
  vi.spyOn(fs, 'renameSync').mockImplementation((src, dest) => {
    rename(src, dest);
    if (dest === files.flac) put(kind === 'source' ? files.music : files.flac, 'late change marker');
  });
  expect(run).toThrow(/changed.*no new receipt/);
  expect(fileHash(files.report)).toBe(oldReceipt);
  expect(fileHash(files.flac)).not.toBe(oldFlac);
  expect(reportOnDisk().receipt.outputSha256).not.toBe(fileHash(files.flac));
  expect(stages()).toEqual([]);
});

it('does not attest a non-stock sound configuration', () => {
  expect(mixCommand({}, { cfg: { ...cfg, seed: 'different sound seed' }, print: () => {} }).ok).toBe(true);
  expect(reportOnDisk().receipt).toBeUndefined();
  expect(fs.existsSync(files.wav)).toBe(false);
});

function rejectPaths(options: { out?: string; report?: string; wav?: string }, error: RegExp) {
  seams.decode.mockClear();
  seams.encode.mockClear();
  expect(() => mixCommand({ wav: files.wav, ...options }, { print: () => {} })).toThrow(error);
  expect(seams.decode).not.toHaveBeenCalled();
  expect(seams.encode).not.toHaveBeenCalled();
  expect(stages()).toEqual([]);
}
const collision = /mix paths collide or cannot be safely distinguished/;

it.each([false, true])('rejects a report reached through a symlinked parent that aliases the FLAC (prior pair: %s)', (withPrior) => {
  const dir = local('physical');
  fs.mkdirSync(dir);
  const alias = local('alias');
  fs.symlinkSync(dir, alias, 'dir');
  const out = path.join(dir, 'new/mix.flac');
  const group = [out, files.report, files.wav];
  const before = withPrior ? (mixCommand({ out, wav: files.wav }, { print: () => {} }), group.map(fileHash)) : null;
  rejectPaths({ out, report: path.join(alias, 'new/mix.flac') }, collision);
  if (before) expect(group.map(fileHash)).toEqual(before);
  else {
    expect(fs.existsSync(path.dirname(out))).toBe(false);
    expect(group.some((file) => fs.existsSync(file))).toBe(false);
  }
});

it('rejects a report reached through a symlinked parent that aliases a source, preserving the previous outputs', () => {
  expect(run().ok).toBe(true);
  const before = outputs();
  const source = fileHash(files.music);
  const alias = local('input-alias');
  fs.symlinkSync(path.dirname(files.music), alias, 'dir');
  rejectPaths({ report: path.join(alias, path.basename(files.music)) }, collision);
  expect(fileHash(files.music)).toBe(source);
  expect(outputs()).toEqual(before);
});

it('rejects a hard link to a source by physical file identity', () => {
  const report = local('hardlink.json');
  const source = fileHash(files.music);
  fs.linkSync(files.music, report);
  rejectPaths({ report }, collision);
  expect(fileHash(report)).toBe(source);
  expect(fs.existsSync(files.flac)).toBe(false);
});

it('rejects directory or symlink destination leaves before replacing a prior FLAC/WAV pair', () => {
  expect(run().ok).toBe(true);
  const before = outputs();
  const dir = local('directory.json');
  const link = local('link.json');
  fs.mkdirSync(dir);
  fs.symlinkSync(local('missing-target'), link);
  for (const report of [dir, link]) {
    rejectPaths({ report }, /must be a regular file/);
    expect(outputs()).toEqual(before);
  }
  expect(fs.lstatSync(link).isSymbolicLink()).toBe(true);
  expect(fs.existsSync(local('missing-target'))).toBe(false);
});

it.each([
  ['custom/Take.flac', 'custom/take.FLAC'],
  ['custom/archive', 'Custom/Archive/receipt.json'],
  ['custom/Amix', 'custom/Ämix'],
])('rejects potentially overlapping new routes %s and %s', (out, report) => {
  rejectPaths({ out: local(out), report: local(report) }, collision);
  expect(fs.existsSync(local('custom'))).toBe(false);
  expect(fs.existsSync(local('Custom'))).toBe(false);
});

it('rejects a destination blocked by a regular file or a dangling symlink ancestor', () => {
  const dangling = local('dangling');
  fs.symlinkSync(local('absent'), dangling, 'dir');
  rejectPaths({ report: path.join(files.music, 'report.json') }, /ENOTDIR|not a directory/);
  rejectPaths({ report: path.join(dangling, 'report.json') }, /ENOENT/);
  expect(fs.lstatSync(dangling).isSymbolicLink()).toBe(true);
  expect(fs.existsSync(files.flac)).toBe(false);
});

it('accepts distinct ordinary custom destinations under new directories and preserves repeat bytes', () => {
  const out = local('custom/Batch/take.flac');
  const report = local('custom/batch/take.json');
  const wav = local('custom/Batch/take.wav');
  const custom = () => mixCommand({ out, report, wav }, { print: () => {} });
  expect(custom().ok).toBe(true);
  const before = [out, report, wav].map(fileHash);
  expect(custom().ok).toBe(true);
  expect([out, report, wav].map(fileHash)).toEqual(before);
  expect(JSON.parse(fs.readFileSync(report, 'utf8')).receipt.outputSha256).toBe(fileHash(out));
  expect(fs.existsSync(files.flac)).toBe(false);
  expect(stages()).toEqual([]);
});
