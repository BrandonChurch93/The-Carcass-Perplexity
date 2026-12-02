// @ts-nocheck
import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';

const tool = (name) => import(new URL(`../tools/${name}.mjs`, import.meta.url).href);
const { hasMacDeferral, MAC_ITEM, parseDecodedProbe, runD5 } = await tool('checks/d5');
const { LISTEN_RATE } = await tool('checks/d4');
const { CUT_LIST, MIX } = await tool('checks/inputs');
const { config } = await tool('lib/paths');
const cfg = config();
const frameCount = 11861;
const master = `deliver/film/${cfg.export.files.master}`;
const hd = `deliver/film/${cfg.export.files.hd}`;
const progress = 'kit/PROGRESS.md';
const openItem = `## Open items\n\n- **${MAC_ITEM}**: the estimate ruled out 4K.\n`;
const digest = (body) => createHash('sha256').update(body).digest('hex');
const picture = (key) => ({ ...cfg.formats[key], fps: cfg.film.fps, averageFps: cfg.film.fps, frames: frameCount, sound: true });
const sound = Float32Array.from({ length: 2 * LISTEN_RATE }, (_, i) => 0.1 * Math.sin(i / 11 + i * i / 3e6));
const changed = sound.map((x, i) => i < LISTEN_RATE ? x : -x);
const roots = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'carcass-d5-'));
  roots.push(root);
  const put = (file, body) => {
    const full = path.join(root, file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, body);
  };
  put(CUT_LIST, JSON.stringify({ frameCount }));
  put(MIX, 'mix bytes');
  const run = (probe = (full) => picture(full.endsWith(cfg.export.files.hd) ? 'hd' : 'master'), listen = () => sound) =>
    runD5({ root, config: cfg }, probe, listen);
  return { put, run, root };
}

describe('D5, the final film', () => {
  it('uses the decoded frame count, not the packet count or the container claim', () => {
    const video = { codec_type: 'video', width: 3840, height: 2160, r_frame_rate: '60/1', avg_frame_rate: '120/2',
      nb_frames: '99', nb_read_packets: '98', nb_read_frames: '97' };
    const parse = (s) => parseDecodedProbe(JSON.stringify({ streams: [s, { codec_type: 'audio' }] }));
    expect(parse(video)).toEqual({ width: 3840, height: 2160, fps: 60, averageFps: 60, frames: 97, sound: true });
    expect(parse({ ...video, nb_read_frames: 'N/A' }).frames).toBeNull();
  });

  it('accepts a master without a sidecar, prints both hashes, and reads MIX from this root', async () => {
    const { put, run, root } = fixture();
    put(master, 'film bytes');
    const read = [];
    const got = await run(undefined, (full) => { read.push(full); return sound; });
    expect(read).toEqual([path.join(root, MIX), path.join(root, master)]);
    expect(got.ok).toBe(true);
    expect(got.lines.join('\n')).toContain(`${MIX} SHA-256 ${digest('mix bytes')}`);
    expect(got.lines.join('\n')).toContain(`${master} SHA-256 ${digest('film bytes')}`);
  });

  it('rejects the wrong folder, wrong size or rate, and a mismatched or uncounted picture', async () => {
    const { put, run } = fixture();
    put(`out/work/film/${cfg.export.files.master}`, 'film');
    expect((await run()).ok).toBe(false);
    put(master, 'film');
    for (const bad of [{ width: cfg.formats.hd.width }, { height: 1 }, { fps: 30 }, { averageFps: 30 }, { frames: frameCount - 1 }, { frames: null }]) {
      expect((await run(() => ({ ...picture('master'), ...bad }))).ok).toBe(false);
    }
    put(CUT_LIST, '{}');
    expect((await run()).ok).toBe(false);
  });

  it('requires a headed Mac item in the Open items section, not a mention anywhere in the log', async () => {
    const { put, run } = fixture();
    put(hd, 'film');
    expect((await run()).ok).toBe(false);
    for (const text of [
      `## Decisions\n### ${MAC_ITEM}\n`,
      `## Open items\n- Earlier we said: ${MAC_ITEM}\n`,
      `## Open items\n- ${MAC_ITEM}: closed after the 4K delivery.\n`,
      `## Open items\n## Closed items\n### ${MAC_ITEM}\n`
    ]) {
      expect(hasMacDeferral(text)).toBe(false);
      put(progress, text);
      expect((await run()).ok).toBe(false);
    }
    expect(hasMacDeferral(`## Open items\n### ${MAC_ITEM}\n`)).toBe(true);
    put(progress, openItem);
    expect((await run()).ok).toBe(true);
    put(master, 'film');
    expect((await run(() => picture('hd'))).ok).toBe(true);
    expect((await run(() => ({ ...picture('hd'), frames: frameCount - 1 }))).ok).toBe(false);
  });

  it('rejects missing audio, a mismatch in one window, excessive length drift, and a missing mix', async () => {
    const { put, run, root } = fixture();
    put(master, 'film');
    expect((await run(() => ({ ...picture('master'), sound: false }))).lines.join('\n')).toContain('no sound stream');
    const wrong = await run(undefined, (full) => full.endsWith('.flac') ? sound : changed);
    expect(wrong.ok).toBe(false);
    expect(wrong.lines.join('\n')).toContain('is not the mix');
    const short = await run(undefined, (full) => full.endsWith('.flac') ? sound : sound.slice(0, LISTEN_RATE));
    expect(short.ok).toBe(false);
    expect(short.lines.join('\n')).toContain('is 1 s long');
    fs.unlinkSync(path.join(root, MIX));
    expect((await run()).lines.join('\n')).toContain(`There is no ${MIX}`);
  });
});
