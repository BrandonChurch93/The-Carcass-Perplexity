// @ts-nocheck
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { gateCommand, REGISTRY, runGate, selectChecks } from '../tools/gate.mjs';
import { args, config } from '../tools/lib/paths.mjs';
import { state } from '../tools/lib/hash.mjs';
import { chunkArgs, chunkPlan, filmUnit, joinRecord, stillRecord } from '../tools/lib/film-core.mjs';
import { makeCardWeb } from '../tools/lib/film-run.mjs';
import { keep } from '../tools/keep.mjs';

const fixture = await vi.hoisted(async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  return { root: fs.mkdtempSync(path.join(os.tmpdir(), 'carcass-d6-gate-')), join: path.join, observe: vi.fn(), media: vi.fn() };
});
vi.mock('../tools/lib/paths.mjs', async (original) => ({
  ...await original(),
  ROOT: fixture.root,
  rel: (...parts) => fixture.join(fixture.root, ...parts),
}));
vi.mock('../tools/lib/hash.mjs', async (original) => {
  const actual = await original();
  return { ...actual, state: () => fixture.observe(actual.state) };
});
vi.mock('node:child_process', async (original) => {
  const actual = await original();
  const observeMedia = (call) => (cmd, ...parameters) => {
    if (cmd === 'ffmpeg' || cmd === 'ffprobe') fixture.media(cmd);
    return call(cmd, ...parameters);
  };
  return { ...actual, spawnSync: observeMedia(actual.spawnSync), execFileSync: observeMedia(actual.execFileSync) };
});

const { root, observe, media } = fixture;
const cfg = config();
Object.assign(cfg.formats.master, { width: 96, height: 54 });
Object.assign(cfg.deliver.cardLoop, { seconds: 0.2, webWidth: 64 });
const git = (...a) => execFileSync('git', ['-C', root, ...a], { encoding: 'utf8', stdio: 'pipe' }).trim();
const asFixture = (...a) => git('-c', 'user.name=Inert fixture', '-c', 'user.email=fixture@example.invalid', ...a);
const digest = (data) => createHash('sha256').update(data).digest('hex');
const write = (file, data) => fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
const proofFile = path.join(root, 'fixture-freeze-proof.json');
let oid, built;
const proof = () => ({ schema: 'carcass/picture-freeze/v1', commit: oid, built: structuredClone(built) });
const approved = (data = proof()) => {
  write(proofFile, data);
  return ['--freeze-proof', path.basename(proofFile), '--freeze-proof-sha256', digest(fs.readFileSync(proofFile))];
};
const run = (flags = [], only = 'D6', more = {}) => gateCommand(args(['--phase', '6', '--only', only, '--json', ...flags]), {
  root, cfg, dir: path.join(root, 'gate-output'), print: () => {}, ...more,
});
const expectRed = (output, why) => expect(output).toMatchObject({
  code: 1, result: { failed: ['D6'], results: [{ id: 'D6', status: 'fail', ok: false, skipped: [], lines: [expect.stringContaining(why)] }] },
});

beforeAll(() => {
  git('init', '-q', '--object-format=sha1');
  for (const dir of ['config', 'cut']) fs.mkdirSync(path.join(root, dir));
  write(path.join(root, 'config/showcase.json'), cfg);
  write(path.join(root, 'cut/CUTLIST.json'), { fps: cfg.film.fps, frameCount: 1234 });
  git('add', 'config/showcase.json', 'cut/CUTLIST.json');
  asFixture('commit', '-qm', 'Synthetic test-only inputs');
  oid = git('rev-parse', 'HEAD');
  asFixture('commit', '--allow-empty', '-qm', 'Synthetic later evidence-only commit');
  observe.mockImplementation((read) => read());
  built = state();
});
beforeEach(() => {
  observe.mockReset().mockImplementation((read) => read());
  media.mockClear();
});
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

describe('registered D6 freeze-input route', () => {
  it('blocks missing or malformed options before picture observation or FFmpeg, only on the D6 route', async () => {
    expect(() => selectChecks(REGISTRY, 5, ['D6'])).toThrow('not a check of phase 5');
    expectRed(await run(), 'requires --freeze-proof PATH and --freeze-proof-sha256 HEX');
    expectRed(await run(['--freeze-proof', 'one.json', 'two.json', '--freeze-proof-sha256', approved().at(-1)]), 'requires --freeze-proof PATH');
    const unrelated = await run([], 'D7');
    expect(unrelated.result.results).toEqual([expect.objectContaining({ id: 'D7', status: 'fail', lines: [expect.stringContaining('out/work/local/proof.json')] })]);
    expect(observe).not.toHaveBeenCalled();
    expect(media).not.toHaveBeenCalled();
  });

  it('rejects bad path, digest, schema, incomplete state, exact commit and wrong repository before FFmpeg', async () => {
    const correct = approved();
    expectRed(await run(['--freeze-proof', 'missing.json', '--freeze-proof-sha256', correct.at(-1)]), 'Cannot open the D6 freeze proof');
    fs.symlinkSync(proofFile, path.join(root, 'linked-proof.json'));
    expectRed(await run(['--freeze-proof', 'linked-proof.json', '--freeze-proof-sha256', correct.at(-1)]), 'not a regular file');
    expectRed(await run([...correct.slice(0, -1), '0'.repeat(64)]), 'does not match the approved handoff');
    fs.writeFileSync(proofFile, '[');
    expectRed(await run([...correct.slice(0, -1), digest('[')]), 'not valid UTF-8 JSON');
    expectRed(await run(approved({ ...proof(), extra: true })), 'exact v1 commit and complete picture fingerprint');
    expectRed(await run(approved({ ...proof(), built: { ...built, units: {} } })), 'complete picture fingerprint');
    expectRed(await run(approved({ ...proof(), commit: 'f'.repeat(40) })), 'not a known exact commit');
    asFixture('tag', '-am', 'test-only tag', 'fixture');
    expectRed(await run(approved({ ...proof(), commit: git('rev-parse', 'fixture') })), 'not a known exact commit');
    const orphan = asFixture('commit-tree', git('rev-parse', 'HEAD^{tree}'), '-m', 'Test-only unrelated history');
    expectRed(await run(approved({ ...proof(), commit: orphan })), 'not a known exact commit');
    const other = path.join(root, 'other-repo');
    fs.mkdirSync(other);
    expectRed(await run(approved(), 'D6', { root: other }), 'same repository as its approved freeze');
    expect(observe).not.toHaveBeenCalled();
    expect(media).not.toHaveBeenCalled();
  });

  it('rejects a hash-approved but stale fingerprint before FFmpeg', async () => {
    const stale = proof();
    stale.built.engine = '2'.repeat(16);
    expectRed(await run(approved(stale)), 'differs from the approved freeze');
    expect(observe).toHaveBeenCalledTimes(1);
    expect(media).not.toHaveBeenCalled();
  });

  it('does not let an approved freeze hide missing canonical media', async () => {
    expectRed(await run(approved()), 'Missing card file');
    expect(media).not.toHaveBeenCalled();
  });
});

const hasTools = ['ffmpeg', 'ffprobe'].every((cmd) => spawnSync(cmd, ['-version'], { stdio: 'ignore' }).status === 0);
describe.skipIf(!hasTools)('D6 registered route with real inert FFmpeg payload', () => {
  beforeAll(async () => {
    const work = path.join(root, 'out/work/loop');
    fs.mkdirSync(work, { recursive: true });
    const rate = cfg.film.fps;
    const frames = 12;
    const { cardLoop, cardLoopWeb, cardStill } = cfg.export.files;
    const master = path.join(work, cardLoop);
    const web = path.join(work, cardLoopWeb);
    const still = path.join(work, cardStill);
    const renderer = { built, browser: 'inert browser', machine: 'inert machine' };
    const { id: format, width, height } = cfg.formats.master;
    const tier = 'final';
    const span = { first: 0, last: frames - 1 };
    const unit = cfg.deliver.cardLoop.unit;
    const chunks = chunkPlan({ what: 'loop', ...span, unit, cfg, format, tier, rate });
    const record = joinRecord({ renderer, what: 'loop', name: cardLoop, format, tier, rate, ...span, whole: true, frames, chunks });
    const pixels = Buffer.alloc(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      pixels.fill(32 + 160 * (i % width) / width + 32 * Math.floor(i / width) / height, i * 4, i * 4 + 3);
      pixels[i * 4 + 3] = 255;
    }
    execFileSync('ffmpeg', chunkArgs({ cfg, format, rate, out: master }), { input: Buffer.concat(Array(frames).fill(pixels)) });
    await sharp(pixels, { raw: { width, height, channels: 4 } }).flip().removeAlpha()
      .jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).toFile(still);
    write(`${master}.json`, record);
    write(`${still}.json`, stillRecord({ renderer, format, tier, unit, also: [filmUnit(cfg)] }));
    makeCardWeb({ cfg, src: master, file: web, format, rate, frames, record });
    expect((await keep({ root, cfg, deliver: true })).refused).toEqual([]);
  });

  it('routes the supplied proof through the registered gate, verifies the real inert card and records approval identity', async () => {
    const flags = approved();
    const approvedBytes = fs.readFileSync(proofFile);
    const gateReport = path.join(root, 'out/work/gate/phase-6-only.json');
    const result = await run(flags, 'D6', { dir: undefined });
    expect(result).toMatchObject({ code: 0, result: { results: [{
      id: 'D6', status: 'pass', lines: [expect.stringContaining('12 silent CFR frames'), `Approved D6 freeze: ${oid}; proof SHA-256 ${flags.at(-1)}.`],
    }], file: gateReport } });
    expect(JSON.parse(fs.readFileSync(gateReport, 'utf8')).ok).toBe(true);
    expect(fs.readFileSync(proofFile)).toEqual(approvedBytes);
    expect(fs.readdirSync(path.dirname(gateReport)).some((n) => n.startsWith('.d6-gate-report-'))).toBe(false);
    expect(observe).toHaveBeenCalledTimes(3);
    expect(media).toHaveBeenCalledWith('ffprobe');
  });

  it('rejects a byte-identical proof replacement during the final picture observation', async () => {
    let calls = 0;
    observe.mockImplementation((read) => {
      if (++calls === 3) {
        expect(media).toHaveBeenCalledWith('ffprobe');
        const replacement = `${proofFile}.replacement`;
        fs.copyFileSync(proofFile, replacement);
        fs.renameSync(replacement, proofFile);
      }
      return read();
    });
    expect(await run(approved())).toMatchObject({ code: 1, result: { file: null, failed: ['D6'], results: [{
      id: 'D6', status: 'fail', lines: [
        expect.stringContaining('report suppressed'),
        expect.stringContaining('freeze proof changed'),
      ],
    }] } });
    expect(calls).toBe(3);
  });

  it('rejects picture drift at final observation despite a stable approved proof and valid retained media', async () => {
    const newPicture = path.join(root, 'index.html');
    observe.mockImplementationOnce((read) => read()).mockImplementationOnce((read) => read())
      .mockImplementationOnce((read) => {
        fs.writeFileSync(newPicture, 'inert midcheck picture change\n');
        return read();
      });
    try {
      expectRed(await run(approved()), 'differs from the approved freeze');
      expect(media).toHaveBeenCalledWith('ffprobe');
    } finally {
      fs.rmSync(newPicture, { force: true });
    }
  });

  it.each([
    ['same path', false], ['hardlink', false], ['same path', true], ['hardlink', true],
  ])('suppresses an aliased ordinary report and preserves the proof (%s, invalid digest=%s)', async (alias, invalid) => {
    const gateReport = path.join(root, 'out/work/gate/phase-6-only.json');
    fs.mkdirSync(path.dirname(gateReport), { recursive: true });
    fs.rmSync(gateReport, { force: true });
    const flags = approved();
    const actualProof = alias === 'same path' ? gateReport : proofFile;
    const approvedBytes = fs.readFileSync(proofFile);
    if (alias === 'same path') {
      fs.copyFileSync(proofFile, gateReport);
      flags[1] = path.relative(root, gateReport);
    } else {
      fs.linkSync(proofFile, gateReport);
    }
    if (invalid) flags[3] = '0'.repeat(64);
    try {
      const result = await run(flags, 'D6', { dir: undefined });
      expectRed(result, 'report suppressed');
      expect(result.result.file).toBeNull();
      expect(fs.readFileSync(actualProof).equals(approvedBytes)).toBe(true);
      expect(fs.readFileSync(gateReport).equals(approvedBytes)).toBe(true);
      expect(media).not.toHaveBeenCalled();
    } finally {
      fs.rmSync(gateReport, { force: true });
      fs.writeFileSync(proofFile, approvedBytes);
    }
  });

  it('announces no provisional green and suppresses a report alias introduced after D6 verifies', async () => {
    const gateReport = path.join(root, 'out/work/gate/phase-6-only.json');
    fs.mkdirSync(path.dirname(gateReport), { recursive: true });
    fs.rmSync(gateReport, { force: true });
    const [, file, , bytesDigest] = approved();
    const approvedBytes = fs.readFileSync(proofFile);
    const notifications = [];
    const late = {
      id: 'X1', title: 'Inert follow-up', kind: 'machine', phase: 6,
      run: () => {
        expect(media).toHaveBeenCalledWith('ffprobe');
        fs.linkSync(proofFile, gateReport);
        return { ok: false, lines: ['Inert follow-up failure'] };
      }
    };
    try {
      const out = await runGate({
        phase: 6, only: ['D6', 'X1'], root, cfg, registry: [...REGISTRY, late],
        freezeProof: { file, digest: bytesDigest }, onResult: (r) => notifications.push([r.id, r.status])
      });
      expect(out).toMatchObject({ ok: false, file: null, failed: ['D6', 'X1'], results: [
        { id: 'D6', ok: false, status: 'fail', lines: [expect.stringContaining('report suppressed')] },
        { id: 'X1', ok: false, status: 'fail' }
      ] });
      expect(notifications).toEqual([['D6', 'fail'], ['X1', 'fail']]);
      expect(fs.readFileSync(gateReport)).toEqual(approvedBytes);
      expect(fs.readFileSync(proofFile)).toEqual(approvedBytes);
    } finally {
      fs.rmSync(gateReport, { force: true });
    }
  });

  it('uses the original proof input when the caller changes its path after report planning', async () => {
    const gateReport = path.join(root, 'out/work/gate/phase-6-only.json');
    fs.mkdirSync(path.dirname(gateReport), { recursive: true });
    const [, file, , digest] = approved();
    const approvedBytes = fs.readFileSync(proofFile);
    fs.copyFileSync(proofFile, gateReport);
    const request = { file, digest };
    let ready, release;
    const entered = new Promise(resolve => { ready = resolve; });
    const held = new Promise(resolve => { release = resolve; });
    const earlier = { id: 'X0', phase: 6, title: 'Inert earlier check', kind: 'machine', run: async () => {
      ready();
      await held;
      return { ok: true };
    } };
    const opened = vi.spyOn(fs, 'openSync');
    try {
      const pending = runGate({
        phase: 6, only: ['X0', 'D6'], root, cfg, registry: [earlier, ...REGISTRY],
        freezeProof: request,
      });
      await entered;
      request.file = path.relative(root, gateReport);
      release();
      const out = await pending;
      expect(out).toMatchObject({ ok: true, file: gateReport, results: [{ id: 'X0', status: 'pass' }, { id: 'D6', status: 'pass' }] });
      expect(opened.mock.calls.some(([file]) => file === proofFile)).toBe(true);
      expect(opened.mock.calls.some(([file]) => file === gateReport)).toBe(false);
      expect(fs.readFileSync(proofFile)).toEqual(approvedBytes);
      expect(fs.readFileSync(gateReport).equals(approvedBytes)).toBe(false);
      expect(JSON.parse(fs.readFileSync(gateReport, 'utf8')).results[1].id).toBe('D6');
    } finally {
      release();
      opened.mockRestore();
      fs.rmSync(gateReport, { force: true });
    }
  });

  it('refuses injected smaller config against a committed and approved canonical 4K config', async () => {
    const approvedConfigPath = path.join(root, 'config/showcase.json');
    const canonical = structuredClone(cfg);
    Object.assign(canonical.formats.master, { width: 3840, height: 2160 });
    write(approvedConfigPath, canonical);
    git('add', 'config/showcase.json');
    asFixture('commit', '-qm', 'Inert canonical 3840x2160 config');
    const live = state();
    const flags = approved({ ...proof(), commit: git('rev-parse', 'HEAD'), built: live });
    const { cardLoop, cardLoopWeb, cardStill } = cfg.export.files;
    const dir = path.join(root, 'out/work/loop');
    const master = path.join(dir, cardLoop);
    const web = path.join(dir, cardLoopWeb);
    const still = path.join(dir, cardStill);
    const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
    const record = { ...readJson(`${master}.json`), built: live };
    const renderer = { built: live, browser: record.browser, machine: record.machine };
    write(`${master}.json`, record);
    write(`${still}.json`, stillRecord({ renderer, format: record.format, tier: record.tier,
      unit: cfg.deliver.cardLoop.unit, also: [filmUnit(cfg)] }));
    makeCardWeb({ cfg, src: master, file: web, format: record.format, rate: record.rate, frames: record.frames, record });
    expect((await keep({ root, cfg, deliver: true })).refused).toEqual([]);
    expectRed(await run(flags, 'D6', { cfg: canonical }), 'wrong native dimensions');
    media.mockClear();
    expectRed(await run(flags), 'canonical config/showcase.json');
    expect(media).not.toHaveBeenCalled();
  });
});
