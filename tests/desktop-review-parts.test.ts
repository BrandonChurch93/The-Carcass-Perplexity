// @ts-nocheck
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assertPartsRelease, assertPrivateRepo, CUT, HD, JOIN_NAME, joinText, MASTER, measure, partName, proveWhole,
  publishParts, splitWhole, writeJoin } from '../tools/desktop-review-parts.mjs';

const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const made = [];
const folder = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'review-parts-')); made.push(d); return d; };
afterEach(() => { for (const d of made.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });

describe('review copy 2 in two parts', () => {
  it('pins the PC figures and a cut that leaves both parts under the release limit', () => {
    expect(MASTER.bytes).toBe(2250153636);
    expect(MASTER.sha256Starts).toBe('7b7991b2');
    expect(HD.bytes).toBe(610261515);
    expect(HD.sha256Starts).toBe('756fad75');
    expect(CUT).toBe(1125076818);
    expect(CUT).toBeLessThan(2147483648);
    expect(MASTER.bytes - CUT).toBeLessThan(2147483648);
    expect(HD.bytes).toBeLessThan(2147483648);
    expect(partName(MASTER, 0)).toBe('The-Carcass-Review-Copy-2-3840x2160-60fps.mp4.001');
    expect(partName(MASTER, 1)).toBe('The-Carcass-Review-Copy-2-3840x2160-60fps.mp4.002');
  });

  it('cuts by bytes with no change, proves the join, and keeps whole parts of an earlier run', async () => {
    const dir = folder();
    const bytes = randomBytes(9_000_003);
    const master = path.join(dir, 'film.mp4');
    fs.writeFileSync(master, bytes);
    const spec = { name: 'film.mp4', bytes: bytes.length, sha256Starts: sha(bytes).slice(0, 8) };
    await expect(proveWhole(master, { ...spec, sha256Starts: '00000000' })).rejects.toThrow(/not the finished review copy/);
    await expect(proveWhole(master, { ...spec, bytes: bytes.length + 1 })).rejects.toThrow(/not the finished review copy/);
    const whole = await proveWhole(master, spec);
    expect(whole).toBe(sha(bytes));
    const out = path.join(dir, 'parts');
    fs.mkdirSync(out);
    await expect(splitWhole(master, spec, bytes.length, out, whole)).rejects.toThrow(/two parts/);
    await expect(splitWhole(master, spec, 5_000_000, out, whole, 4_500_000)).rejects.toThrow(/two parts/);
    expect(fs.readdirSync(out)).toEqual([]);
    const parts = await splitWhole(master, spec, 5_000_000, out, whole);
    expect(parts.map((p) => [p.name, p.bytes])).toEqual([['film.mp4.001', 5_000_000], ['film.mp4.002', 4_000_003]]);
    expect(fs.readdirSync(out).sort()).toEqual(['film.mp4.001', 'film.mp4.002']);
    expect(Buffer.concat(parts.map((p) => fs.readFileSync(p.file))).equals(bytes)).toBe(true);
    expect(parts.map((p) => p.sha256)).toEqual([sha(bytes.subarray(0, 5_000_000)), sha(bytes.subarray(5_000_000))]);
    expect(fs.readFileSync(master).equals(bytes)).toBe(true);
    const before = parts.map((p) => fs.statSync(p.file).mtimeMs);
    const again = await splitWhole(master, spec, 5_000_000, out, whole);
    expect(again).toEqual(parts);
    expect(again.map((p) => fs.statSync(p.file).mtimeMs)).toEqual(before);
    const spoiled = Buffer.from(fs.readFileSync(parts[1].file));
    spoiled[17] ^= 1;
    fs.writeFileSync(parts[1].file, spoiled);
    await expect(splitWhole(master, spec, 5_000_000, out, whole)).rejects.toThrow(/not the whole file/);
    fs.writeFileSync(parts[1].file, spoiled.subarray(1));
    await expect(splitWhole(master, spec, 5_000_000, out, whole)).rejects.toThrow(/exact size/);
    fs.symlinkSync(master, path.join(dir, 'link.mp4'));
    await expect(measure(path.join(dir, 'link.mp4'))).rejects.toThrow(/not a plain file/);
  });

  it('writes the join text once, in plain ASCII, with both join commands', () => {
    const dir = folder();
    const parts = [{ name: 'film.mp4.001', bytes: 5, sha256: 'a'.repeat(64) }, { name: 'film.mp4.002', bytes: 4, sha256: 'b'.repeat(64) }];
    const text = joinText(parts, { name: 'film.mp4', bytes: 9, sha256: 'c'.repeat(64) }, { name: 'small.mp4', bytes: 3, sha256: 'd'.repeat(64) });
    expect(text).toContain('copy /b film.mp4.001+film.mp4.002 film.mp4');
    expect(text).toContain('cat film.mp4.001 film.mp4.002 > film.mp4');
    expect(text).toContain(`1. film.mp4.001  5 bytes  sha256 ${'a'.repeat(64)}`);
    expect(text).toContain(`film.mp4  9 bytes  sha256 ${'c'.repeat(64)}`);
    expect(text).toContain(`small.mp4  3 bytes  sha256 ${'d'.repeat(64)}`);
    expect(/^[\x0a\x20-\x7e]*$/.test(text) && !text.includes('!')).toBe(true);
    const join = writeJoin(dir, text);
    expect(join).toEqual({ name: JOIN_NAME, file: path.join(dir, JOIN_NAME), bytes: Buffer.byteLength(text), sha256: sha(Buffer.from(text)) });
    expect(writeJoin(dir, text)).toEqual(join);
    expect(() => writeJoin(dir, `${text}x`)).toThrow(/differs/);
    expect(fs.readFileSync(join.file, 'utf8')).toBe(text);
  });
});

describe('private release of the parts', () => {
  const assets = [
    { name: 'film.mp4.001', file: '/new/parts/film.mp4.001', bytes: 5 }, { name: 'film.mp4.002', file: '/new/parts/film.mp4.002', bytes: 4 },
    { name: 'small.mp4', file: '/new/small.mp4', bytes: 3 }, { name: JOIN_NAME, file: `/new/parts/${JOIN_NAME}`, bytes: 2 },
  ];
  const repo = { nameWithOwner: 'BrandonChurch93/The-Carcass-Private', visibility: 'PRIVATE',
    url: 'https://github.com/BrandonChurch93/The-Carcass-Private' };
  const view = { tagName: 'review-copy-2', isDraft: true, assets: assets.map((a) => ({ name: a.name, size: a.bytes })) };

  it('refuses a wrong repo, an oversize file, an existing tag, an existing draft or an incomplete draft', async () => {
    expect(() => assertPrivateRepo({ ...repo, visibility: 'PUBLIC' })).toThrow(/visibility/);
    expect(() => assertPartsRelease({ ...view, assets: [...view.assets.slice(0, 3), { name: JOIN_NAME, size: 3 }] }, assets, true)).toThrow(/every exact asset/);
    expect(() => assertPartsRelease(view, assets, false)).toThrow(/every exact asset/);
    const call = vi.fn();
    await expect(publishParts([{ ...assets[0], bytes: 2147483648 }, ...assets.slice(1)], { call, fresh: vi.fn() })).rejects.toThrow(/does not fit/);
    await expect(publishParts(assets.slice(0, 3), { call, fresh: vi.fn() })).rejects.toThrow(/does not fit/);
    expect(call).not.toHaveBeenCalled();
    call.mockResolvedValueOnce(JSON.stringify(repo)).mockResolvedValueOnce('[{"ref":"refs/tags/review-copy-2"}]');
    await expect(publishParts(assets, { call, fresh: vi.fn() })).rejects.toThrow(/tag already exists/);
    expect(call).toHaveBeenCalledTimes(2);
    call.mockReset().mockResolvedValueOnce(JSON.stringify(repo)).mockResolvedValueOnce('[]')
      .mockResolvedValueOnce('[[{"tag_name":"review-copy-2","draft":true}]]');
    await expect(publishParts(assets, { call, fresh: vi.fn() })).rejects.toThrow(/release or draft already exists/);
    expect(call).toHaveBeenCalledTimes(3);
    call.mockReset().mockResolvedValueOnce(JSON.stringify(repo)).mockResolvedValueOnce('[]').mockResolvedValueOnce('[[]]')
      .mockResolvedValueOnce('').mockResolvedValueOnce(JSON.stringify({ ...view, assets: view.assets.slice(0, 3) }));
    await expect(publishParts(assets, { call, fresh: vi.fn() })).rejects.toThrow(/every exact asset/);
    expect(call).toHaveBeenCalledTimes(5);
  });

  it('only publishes a confirmed four-asset private draft after another fresh clearance', async () => {
    const fresh = vi.fn();
    const call = vi.fn().mockResolvedValueOnce(JSON.stringify(repo)).mockResolvedValueOnce('[]').mockResolvedValueOnce('[[]]')
      .mockResolvedValueOnce('').mockResolvedValueOnce(JSON.stringify(view)).mockResolvedValueOnce(JSON.stringify(repo)).mockResolvedValueOnce('')
      .mockResolvedValueOnce(JSON.stringify({ ...view, isDraft: false }));
    await publishParts(assets, { call, fresh });
    expect(fresh).toHaveBeenCalledTimes(2);
    expect(call.mock.calls[3][1].slice(0, 4)).toEqual(['release', 'create', 'review-copy-2', '--draft']);
    expect(call.mock.calls[3][1].slice(-4)).toEqual(assets.map((a) => a.file));
    expect(call.mock.calls[3][2]).toBe(10800000);
    expect(call.mock.calls[6][1]).toEqual(['release', 'edit', 'review-copy-2', '--draft=false', '--latest=false']);
    expect(call).toHaveBeenCalledTimes(8);
  });
});
