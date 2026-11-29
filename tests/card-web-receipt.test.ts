// @ts-nocheck
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { keep } from '../tools/keep.mjs';
import { cardLoopPathRoles, makeCardWeb, probe } from '../tools/lib/film-run.mjs';
import { config } from '../tools/lib/paths.mjs';
import { CARD_WEB_RECEIPT, cardPaths, verifyCardWebReceipt } from '../tools/lib/card-web-receipt.mjs';

const hasFfmpeg = ['ffmpeg', 'ffprobe'].every((cmd) => spawnSync(cmd, ['-version'], { stdio: 'ignore' }).status === 0);
const hash = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const roots = [];
afterAll(() => { for (const root of roots) fs.rmSync(root, { recursive: true, force: true }); });

function fixture() {
  const base = config();
  const cfg = {
    ...base,
    formats: { ...base.formats, master: { ...base.formats.master, width: 96, height: 54 } },
    deliver: { ...base.deliver, cardLoop: { ...base.deliver.cardLoop, webWidth: 64 } },
  };
  const { cardLoop, cardLoopWeb } = cfg.export.files;
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'carcass-card-web-receipt-'));
  roots.push(root);
  const work = path.join(root, 'out', 'work', 'loop');
  const other = path.join(root, 'unrelated');
  for (const dir of [work, other]) fs.mkdirSync(dir, { recursive: true });
  const master = path.join(work, cardLoop);
  const web = path.join(work, cardLoopWeb);
  const keptMaster = path.join(root, 'deliver', 'film', cardLoop);
  const keptWeb = path.join(root, 'deliver', cardLoopWeb);
  const otherMaster = path.join(other, cardLoop);
  const otherWeb = path.join(other, cardLoopWeb);
  const rate = cfg.film.fps, frames = 12, format = cfg.formats.master.id;
  for (const [filter, file] of [['testsrc2', master], ['smptebars', otherMaster]]) {
    execFileSync('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', `${filter}=size=96x54:rate=${rate}`,
      '-frames:v', String(frames), '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', file
    ]);
  }
  const producer = { cfg, format, rate, frames, record: { kind: 'loop', format, tier: 'final' } };
  makeCardWeb({ ...producer, src: master, file: web });
  makeCardWeb({ ...producer, src: otherMaster, file: otherWeb });
  return { cfg, root, work, master, web, keptMaster, keptWeb, otherMaster, otherWeb, producer };
}

describe.skipIf(!hasFfmpeg)('producer-bound card web receipt, real FFmpeg inert picture', () => {
  it('accepts the produced transcode, then rejects two identical same-probe substitutions against the unchanged receipt', async () => {
    const { cfg, root, master, web, keptMaster, keptWeb, otherMaster, otherWeb } = fixture();
    const produced = fs.readFileSync(`${web}.json`);
    const record = JSON.parse(produced.toString());
    const result = await keep({ root, cfg, deliver: true });
    expect(result.refused).toEqual([]);
    expect(fs.readFileSync(`${keptWeb}.json`).equals(produced)).toBe(true);
    const artifacts = { record, master: keptMaster, webCopies: [web, keptWeb] };
    const receipt = verifyCardWebReceipt(artifacts);
    expect(receipt).toEqual({
      kind: CARD_WEB_RECEIPT,
      master: { file: path.basename(master), sha256: hash(master) },
      web: { file: path.basename(web), sha256: hash(web) },
    });
    expect(hash(keptMaster)).toBe(receipt.master.sha256);
    expect(hash(keptWeb)).toBe(receipt.web.sha256);
    expect(() => verifyCardWebReceipt({ ...artifacts, webCopies: [web, web] })).toThrow('paths alias each other');

    // Full probe cannot distinguish these (64x36, same rate, 12 H.264/yuv420p frames, silent).
    expect(probe(otherWeb)).toEqual(probe(web));
    expect(hash(otherWeb)).not.toBe(receipt.web.sha256);
    fs.copyFileSync(otherWeb, web);
    fs.copyFileSync(otherWeb, keptWeb);
    expect(hash(web)).toBe(hash(keptWeb));
    expect(fs.readFileSync(`${web}.json`).equals(produced)).toBe(true);
    expect(fs.readFileSync(`${keptWeb}.json`).equals(produced)).toBe(true);
    for (const file of [web, keptWeb]) {
      expect(() => verifyCardWebReceipt({ ...artifacts, webCopies: [file] })).toThrow('derivative SHA-256 mismatch');
    }
    expect(() => verifyCardWebReceipt(artifacts)).toThrow('derivative SHA-256 mismatch');
    expect((await keep({ root, cfg, deliver: true })).refused).toEqual([
      expect.objectContaining({ file: `deliver/${path.basename(keptWeb)}`, why: expect.stringContaining('derivative SHA-256 mismatch') })
    ]);
    expect(fs.readFileSync(`${keptWeb}.json`).equals(produced)).toBe(true);

    // A matching producer derivative is still invalid when the expected muxed master bytes change.
    expect(probe(otherMaster)).toEqual(probe(master));
    fs.copyFileSync(otherMaster, keptMaster);
    expect(() => verifyCardWebReceipt(artifacts)).toThrow('master SHA-256 mismatch');
  });

  it('leaves the old derivative and receipt intact if the new private encode fails its probe', () => {
    const { master, web, producer, work } = fixture();
    const before = [hash(web), hash(`${web}.json`)];
    expect(() => makeCardWeb({ ...producer, frames: producer.frames + 1, src: master, file: web })).toThrow('it holds 12 frames, not 13');
    expect([hash(web), hash(`${web}.json`)]).toEqual(before);
    expect(fs.readdirSync(work).some((name) => name.startsWith('.card-web-'))).toBe(false);
  });

  it('refuses a differently named hardlink alias to the master before encoding', () => {
    const { master, producer, work } = fixture();
    const alias = path.join(work, 'alias-web.mp4');
    fs.linkSync(master, alias);
    expect(() => makeCardWeb({ ...producer, src: master, file: alias })).toThrow('paths alias each other');
    expect(fs.existsSync(`${alias}.json`)).toBe(false);
  });

  it.each([false, true])('does not replace a custom master with the producer receipt (symlinked parent: %s)', (withSymlink) => {
    const { root, master, producer, work } = fixture();
    const source = path.join(work, 'custom-web.mp4.json');
    fs.copyFileSync(master, source);
    const before = hash(source);
    const dir = withSymlink ? path.join(root, 'work-alias') : work;
    if (withSymlink) fs.symlinkSync(work, dir, 'dir');
    const output = path.join(dir, 'custom-web.mp4');
    expect(() => makeCardWeb({ ...producer, src: source, file: output })).toThrow('paths alias each other');
    expect(hash(source)).toBe(before);
    expect(fs.existsSync(output)).toBe(false);
  });

  it('preserves the coherent kept tuple with changed master and stale, missing, or malformed receipt evidence', async () => {
    const { cfg, root, master, web, keptMaster, keptWeb, otherMaster } = fixture();
    expect((await keep({ root, cfg, deliver: true })).refused).toEqual([]);
    const finals = [keptMaster, keptWeb, `${keptWeb}.json`];
    const before = finals.map(hash);
    fs.copyFileSync(otherMaster, master);
    expect((await keep({ root, cfg, deliver: true })).refused[0].why).toContain('master SHA-256 mismatch');
    expect(finals.map(hash)).toEqual(before);
    fs.writeFileSync(`${web}.json`, '{unparseable');
    expect((await keep({ root, cfg, deliver: true })).refused).toHaveLength(1);
    expect(finals.map(hash)).toEqual(before);
    fs.unlinkSync(`${web}.json`);
    expect((await keep({ root, cfg, deliver: true })).refused[0].why).toContain('Missing card file');
    expect(finals.map(hash)).toEqual(before);
    fs.unlinkSync(web);
    expect((await keep({ root, cfg, deliver: true })).missing).toContain(`out/work/loop/${path.basename(web)}`);
    expect(finals.map(hash)).toEqual(before);
  });

  it.each(['symlink', 'hardlink'])('does not write through a kept-master %s to the work derivative', async (kind) => {
    const { cfg, root, web, keptMaster, keptWeb } = fixture();
    fs.mkdirSync(path.dirname(keptMaster), { recursive: true });
    if (kind === 'symlink') fs.symlinkSync(web, keptMaster, 'file');
    else fs.linkSync(web, keptMaster);
    const originals = [web, `${web}.json`].map(hash);
    const result = await keep({ root, cfg, deliver: true });
    expect(result.refused[0].why).toMatch(kind === 'symlink' ? /not a regular file/ : /paths alias each other/);
    expect([web, `${web}.json`].map(hash)).toEqual(originals);
    expect(fs.existsSync(keptWeb)).toBe(false);
  });

  it('rejects a producer receipt directory before promoting a replacement derivative', () => {
    const { master, web, otherMaster, producer } = fixture();
    const before = hash(web);
    fs.unlinkSync(`${web}.json`);
    fs.mkdirSync(`${web}.json`);
    fs.copyFileSync(otherMaster, master);
    expect(() => makeCardWeb({ ...producer, src: master, file: web })).toThrow('not a regular file');
    expect(hash(web)).toBe(before);
    expect(fs.statSync(`${web}.json`).isDirectory()).toBe(true);
  });

  it('rejects a kept receipt directory before promoting either replacement video', async () => {
    const { cfg, root, web, master, keptMaster, keptWeb, otherMaster, producer } = fixture();
    expect((await keep({ root, cfg, deliver: true })).refused).toEqual([]);
    const before = [keptMaster, keptWeb].map(hash);
    fs.copyFileSync(otherMaster, master);
    makeCardWeb({ ...producer, src: master, file: web });
    fs.unlinkSync(`${keptWeb}.json`);
    fs.mkdirSync(`${keptWeb}.json`);
    expect((await keep({ root, cfg, deliver: true })).refused[0].why).toContain('not a regular file');
    expect([keptMaster, keptWeb].map(hash)).toEqual(before);
    expect(fs.statSync(`${keptWeb}.json`).isDirectory()).toBe(true);
  });

  it('does not accept a replacement web pathname while hashing the old open inode', () => {
    const { master, web, otherWeb } = fixture();
    const record = JSON.parse(fs.readFileSync(`${web}.json`, 'utf8'));
    const inode = fs.statSync(web).ino;
    let replaced = false;
    const read = fs.readSync;
    const spy = vi.spyOn(fs, 'readSync').mockImplementation((fd, ...args) => {
      const got = read(fd, ...args);
      if (got > 0 && !replaced && fs.fstatSync(fd).ino === inode) {
        fs.renameSync(otherWeb, web);
        replaced = true;
      }
      return got;
    });
    try {
      expect(() => verifyCardWebReceipt({ record, master, webCopies: [web] })).toThrow('Card path changed');
      expect(replaced).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });

  it('never blesses new kept videos if interrupted at the receipt-last rename', async () => {
    const { cfg, root, web, master, keptMaster, keptWeb, otherMaster, producer } = fixture();
    expect((await keep({ root, cfg, deliver: true })).refused).toEqual([]);
    const receiptFile = `${keptWeb}.json`;
    const old = fs.readFileSync(receiptFile);
    const previous = [keptMaster, keptWeb].map(hash);
    fs.copyFileSync(otherMaster, master);
    makeCardWeb({ ...producer, src: master, file: web });
    const rename = fs.renameSync;
    const mock = vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
      if (to === receiptFile) throw new Error('injected receipt-last interruption');
      return rename(from, to);
    });
    try {
      expect((await keep({ root, cfg, deliver: true })).refused[0].why).toContain('injected receipt-last interruption');
    } finally {
      mock.mockRestore();
    }
    expect([keptMaster, keptWeb].map(hash)).not.toEqual(previous);
    expect(fs.readFileSync(receiptFile).equals(old)).toBe(true);
    expect(() => verifyCardWebReceipt({ record: JSON.parse(old.toString()), master: keptMaster, webCopies: [keptWeb] })).toThrow('SHA-256 mismatch');
    for (const f of [keptMaster, keptWeb]) {
      expect(fs.readdirSync(path.dirname(f)).some((n) => n.startsWith('.card-web-keep-'))).toBe(false);
    }
  });

  it.each(['symlink to kept web', 'hardlink to work web'])('rejects kept still alias: %s', async (alias) => {
    const { cfg, root, web, keptMaster, keptWeb, work } = fixture();
    expect((await keep({ root, cfg, deliver: true })).refused).toEqual([]);
    const record = JSON.parse(fs.readFileSync(`${keptWeb}.json`, 'utf8'));
    const workStill = path.join(work, cfg.export.files.cardStill);
    const keptStill = path.join(root, 'deliver', cfg.export.files.cardStill);
    fs.writeFileSync(workStill, Buffer.from('independent inert still fixture'));
    const victim = alias === 'symlink to kept web' ? keptWeb : web;
    if (alias.startsWith('symlink')) fs.symlinkSync(victim, keptStill, 'file');
    else fs.linkSync(victim, keptStill);
    const paths = [web, keptMaster, keptWeb, `${keptWeb}.json`];
    const previous = paths.map(hash);
    expect((await keep({ root, cfg, deliver: true })).refused[0].why).toMatch(/not a regular file|paths alias each other/);
    expect(paths.map(hash)).toEqual(previous);
    verifyCardWebReceipt({ record, master: keptMaster, webCopies: [web, keptWeb] });
  });

  it('preserves independent still keep with no loop, without changing still bytes or record handling', async () => {
    const { cfg, root, master, web, work } = fixture();
    for (const f of [master, web]) fs.unlinkSync(f);
    const workStill = path.join(work, cfg.export.files.cardStill);
    const keptStill = path.join(root, 'deliver', cfg.export.files.cardStill);
    fs.writeFileSync(workStill, Buffer.from('independent inert still fixture'));
    fs.writeFileSync(`${workStill}.json`, '{"kind":"card-still","loop":0}\n');
    const result = await keep({ root, cfg, deliver: true });
    expect(result.refused).toEqual([]);
    expect(result.kept.map(x => x.file)).toEqual([`deliver/${cfg.export.files.cardStill}`]);
    expect(hash(keptStill)).toBe(hash(workStill));
    expect(fs.existsSync(`${keptStill}.json`)).toBe(false);
  });

  it('checks the complete keeper package collision grid, all 66 unordered hardlink pairs', async () => {
    const { cfg, root, master, web, keptMaster, keptWeb, work } = fixture();
    const workStill = path.join(work, cfg.export.files.cardStill);
    const keptStill = path.join(root, 'deliver', cfg.export.files.cardStill);
    fs.writeFileSync(workStill, 'independent inert still fixture');
    expect((await keep({ root, cfg, deliver: true })).refused).toEqual([]);
    const roles = [master, web, workStill, keptMaster, keptWeb, keptStill].flatMap(f => [f, `${f}.json`]);
    for (const f of roles) if (!fs.existsSync(f)) fs.writeFileSync(f, '{}');
    let cases = 0;
    for (const [i, source] of roles.entries()) {
      for (const dest of roles.slice(i + 1)) {
        const original = fs.readFileSync(dest);
        fs.unlinkSync(dest);
        fs.linkSync(source, dest);
        try {
          const before = roles.map(hash);
          const result = await keep({ root, cfg, deliver: true });
          expect(result.kept).toEqual([]);
          expect(result.refused[0].why).toContain('paths alias each other');
          expect(roles.map(hash)).toEqual(before);
          cases++;
        } finally {
          fs.unlinkSync(dest);
          fs.writeFileSync(dest, original);
        }
      }
    }
    expect(cases).toBe(66);
  });

  it('checks the producer writer grid, all 28 unordered hardlink pairs and custom still collisions', () => {
    const { cfg, master, web, work } = fixture();
    const still = path.join(work, cfg.export.files.cardStill);
    const chunks = path.join(work, 'chunks');
    fs.mkdirSync(chunks);
    const spec = cardLoopPathRoles({ master, web, still, chunks });
    const files = Object.values(spec).map(([f]) => f);
    for (const f of files) if (!fs.existsSync(f)) fs.writeFileSync(f, '{}');
    expect(() => cardPaths(spec)).not.toThrow();
    let cases = 0;
    for (const [i, source] of files.entries()) {
      for (const dest of files.slice(i + 1)) {
        const original = fs.readFileSync(dest);
        fs.unlinkSync(dest);
        fs.linkSync(source, dest);
        try {
          expect(() => cardPaths(spec)).toThrow('paths alias each other');
          cases++;
        } finally {
          fs.unlinkSync(dest);
          fs.writeFileSync(dest, original);
        }
      }
    }
    expect(cases).toBe(28);
    for (const collision of files.filter(f => f !== still && f !== `${still}.json`)) {
      expect(() => cardPaths(cardLoopPathRoles({ master, web, still: collision, chunks }))).toThrow('paths alias each other');
    }
  });

  it.each(['symlink', 'hardlink'])('documented film+deliver protects the kept card from a selected film destination %s', async (alias) => {
    const { cfg, root, master, web, keptMaster, keptWeb, otherMaster } = fixture();
    expect((await keep({ root, cfg, deliver: true })).refused).toEqual([]);
    const recordFile = `${keptWeb}.json`;
    const record = JSON.parse(fs.readFileSync(recordFile, 'utf8'));
    verifyCardWebReceipt({ record, master: keptMaster, webCopies: [keptWeb] });
    const filmName = cfg.export.files.master;
    const workFilm = path.join(root, 'out', 'work', 'film', filmName);
    const keptFilm = path.join(root, 'deliver', 'film', filmName);
    expect(keptFilm).not.toBe(keptMaster);
    fs.mkdirSync(path.dirname(workFilm), { recursive: true });
    fs.copyFileSync(otherMaster, workFilm);
    if (alias === 'symlink') fs.symlinkSync(keptMaster, keptFilm);
    else fs.linkSync(keptMaster, keptFilm);
    const protectedFiles = [keptMaster, keptWeb, recordFile, web];
    const before = protectedFiles.map(hash);
    fs.copyFileSync(otherMaster, master); // Card master changed; its producer receipt is now stale.
    const result = await keep({ root, cfg, film: true, deliver: true });
    expect(result.kept).toEqual([]);
    expect(result.refused[0].why).toMatch(/^Film and card preflight: .*not a regular file|^Film and card preflight: .*paths alias each other/);
    expect(protectedFiles.map(hash)).toEqual(before);
    verifyCardWebReceipt({ record, master: keptMaster, webCopies: [keptWeb] });
  });

  it('refuses a selected film sidecar copy through a hardlink to the kept card receipt before copying the film', async () => {
    const { cfg, root, keptWeb, otherMaster } = fixture();
    expect((await keep({ root, cfg, deliver: true })).refused).toEqual([]);
    const filmName = cfg.export.files.master;
    const workFilm = path.join(root, 'out', 'work', 'film', filmName);
    const keptFilm = path.join(root, 'deliver', 'film', filmName);
    fs.mkdirSync(path.dirname(workFilm), { recursive: true });
    fs.copyFileSync(otherMaster, workFilm);
    fs.writeFileSync(`${workFilm}.json`, '{"fixture":"unrelated-film-record"}');
    fs.linkSync(`${keptWeb}.json`, `${keptFilm}.json`);
    const before = hash(`${keptWeb}.json`);
    const result = await keep({ root, cfg, film: true, deliver: true });
    expect(result.kept).toEqual([]);
    expect(result.refused[0].why).toContain('paths alias each other');
    expect(hash(`${keptWeb}.json`)).toBe(before);
    expect(fs.existsSync(keptFilm)).toBe(false);
  });

  it('refuses the absent-source film sidecar deletion when its pathname is a kept card role', async () => {
    const { cfg, root, otherMaster } = fixture();
    const filmName = cfg.export.files.master;
    cfg.export = { ...cfg.export, files: { ...cfg.export.files, cardStill: `film/${filmName}.json` } };
    const workFilm = path.join(root, 'out', 'work', 'film', filmName);
    const keptFilm = path.join(root, 'deliver', 'film', filmName);
    for (const dir of [path.dirname(workFilm), path.dirname(keptFilm)]) fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(otherMaster, workFilm);
    fs.writeFileSync(`${keptFilm}.json`, 'independent kept still fixture');
    const before = hash(`${keptFilm}.json`);
    const result = await keep({ root, cfg, film: true, deliver: true });
    expect(result.kept).toEqual([]);
    expect(result.refused[0].why).toContain('paths alias each other');
    expect(hash(`${keptFilm}.json`)).toBe(before);
    expect(fs.existsSync(keptFilm)).toBe(false);
  });

  it('does not create a destination needed as both a file and a previously missing directory', async () => {
    const { cfg, root, otherMaster } = fixture();
    const filmName = cfg.export.files.master;
    cfg.export = { ...cfg.export, files: { ...cfg.export.files, cardStill: `film/${filmName}/still.jpg` } };
    const workFilm = path.join(root, 'out', 'work', 'film', filmName);
    fs.mkdirSync(path.dirname(workFilm), { recursive: true });
    fs.copyFileSync(otherMaster, workFilm);
    const result = await keep({ root, cfg, film: true, deliver: true });
    expect(result.kept).toEqual([]);
    expect(result.refused[0].why).toContain('also required as a directory');
    expect(fs.existsSync(path.join(root, 'deliver'))).toBe(false);
  });

  it('refuses a dangling delivery parent symlink without creating its target', async () => {
    const { cfg, root, otherMaster } = fixture();
    const workFilm = path.join(root, 'out', 'work', 'film', cfg.export.files.master);
    const target = path.join(root, 'missing');
    fs.mkdirSync(path.dirname(workFilm), { recursive: true });
    fs.copyFileSync(otherMaster, workFilm);
    fs.symlinkSync(target, path.join(root, 'deliver'), 'dir');
    const result = await keep({ root, cfg, film: true, deliver: true });
    expect(result.kept).toEqual([]);
    expect(result.refused[0].why).toContain('Film and card preflight');
    expect(fs.existsSync(target)).toBe(false);
  });

  it('keeps newest film and its record with the verified card on first delivery', async () => {
    const { cfg, root, master, web, keptMaster, keptWeb, otherMaster } = fixture();
    const filmName = cfg.export.files.master;
    const workFilm = path.join(root, 'out', 'work', 'film', filmName);
    const newestFilm = workFilm.replace(/\.mp4$/i, '-newest.mp4');
    const keptFilm = path.join(root, 'deliver', 'film', filmName);
    fs.mkdirSync(path.dirname(workFilm), { recursive: true });
    fs.copyFileSync(master, workFilm);
    fs.copyFileSync(otherMaster, newestFilm);
    fs.utimesSync(workFilm, 1000, 1000);
    fs.utimesSync(newestFilm, 2000, 2000);
    fs.writeFileSync(`${newestFilm}.json`, '{"fixture":"newest"}');
    expect(fs.existsSync(path.join(root, 'deliver'))).toBe(false);
    const result = await keep({ root, cfg, film: true, deliver: true });
    expect(result.refused).toEqual([]);
    expect(result.kept.map(x => x.file)).toEqual([`deliver/film/${filmName}`, path.relative(root, keptMaster), path.relative(root, keptWeb)]);
    expect(hash(keptFilm)).toBe(hash(newestFilm));
    expect(fs.statSync(keptFilm).mtimeMs).toBe(fs.statSync(newestFilm).mtimeMs);
    expect(hash(`${keptFilm}.json`)).toBe(hash(`${newestFilm}.json`));
    verifyCardWebReceipt({ record: JSON.parse(fs.readFileSync(`${keptWeb}.json`, 'utf8')), master: keptMaster, webCopies: [web, keptWeb] });
  });
});
