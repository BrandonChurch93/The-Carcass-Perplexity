import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { CUT_LIST, MIX, isWhole, readJsonIf, readTextIf, report, tool } from './inputs.mjs';
import { heardBeside, readSound, soundFaults } from './d4.mjs';

// D5, kit/07-QUALITY-BAR.md: either the master, or an HD delivery with the Phase 6 Mac open item.
const FOLDER = 'deliver/film';
const PROGRESS = 'kit/PROGRESS.md';
export const MAC_ITEM = "The 4K master is to be rendered on Brandon's Mac";

export function hasMacDeferral(progress) {
  let inOpenItems = false;
  for (const raw of (progress ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    if (/^#{1,2}\s/.test(line)) {
      inOpenItems = line === '## Open items';
      continue;
    }
    if (!inOpenItems) continue;
    const item = line.match(/^(?:#{3,6}\s+|[-*+]\s+)(.*)$/)?.[1];
    if (item === undefined) continue;
    for (const title of [MAC_ITEM, `**${MAC_ITEM}**`, `\`${MAC_ITEM}\``]) {
      if (item === title) return true;
      if (item.startsWith(title)) {
        const note = item.slice(title.length);
        if (/^[:.](?:\s|$)/.test(note) && !/^[:.]\s*closed\b/i.test(note)) return true;
      }
    }
  }
  return false;
}

function frameRate(value) {
  const [n, d] = String(value ?? '').split('/').map(Number);
  return d > 0 && n > 0 ? n / d : null;
}

export function parseDecodedProbe(json) {
  const streams = JSON.parse(json).streams ?? [];
  const video = streams.find((s) => s.codec_type === 'video');
  const frames = Number(video?.nb_read_frames);
  return {
    width: video?.width ?? null,
    height: video?.height ?? null,
    fps: frameRate(video?.r_frame_rate),
    averageFps: frameRate(video?.avg_frame_rate),
    frames: isWhole(frames) ? frames : null,
    sound: streams.some((s) => s.codec_type === 'audio')
  };
}

function probeDecoded(full) {
  const r = tool('ffprobe', ['-v', 'error', '-count_frames', '-show_entries',
    'stream=codec_type,width,height,r_frame_rate,avg_frame_rate,nb_read_frames', '-of', 'json', full]);
  if (r.code !== 0) throw new Error(`ffprobe could not read ${path.basename(full)}: ${(r.err || r.out).trim().split('\n')[0]}`);
  return parseDecodedProbe(r.out);
}

async function sha256(file) {
  const hash = createHash('sha256');
  for await (const bytes of fs.createReadStream(file)) hash.update(bytes);
  return hash.digest('hex');
}

async function checkFilm(ctx, key, probe, listen) {
  const cfg = ctx.config;
  const file = `${FOLDER}/${cfg.export.files[key]}`;
  const full = path.join(ctx.root, file);
  if (!fs.statSync(full, { throwIfNoEntry: false })?.isFile()) return report({ faults: [`There is no ${file}.`] });

  const faults = [];
  const info = [];
  const mixFull = path.join(ctx.root, MIX);
  const mixExists = fs.statSync(mixFull, { throwIfNoEntry: false })?.isFile() ?? false;
  const cut = readJsonIf(ctx.root, CUT_LIST);
  info.push(`${file} SHA-256 ${await sha256(full)}.`);
  if (mixExists) info.push(`${MIX} SHA-256 ${await sha256(mixFull)}.`);

  try {
    const read = probe(full);
    const size = cfg.formats[key];
    const sizeLine = `${file} is ${read.width ?? 'unknown'} x ${read.height ?? 'unknown'} and formats.${key} is ${size.width} x ${size.height}.`;
    (read.width === size.width && read.height === size.height ? info : faults).push(sizeLine);
    const rateLine = `${file} runs at ${read.fps ?? 'unknown'} frames a second (average ${read.averageFps ?? 'unknown'}) and film.fps is ${cfg.film.fps}.`;
    (read.fps === cfg.film.fps && read.averageFps === cfg.film.fps ? info : faults).push(rateLine);
    if (cut === null) faults.push(`There is no ${CUT_LIST}, so the frame count of ${file} cannot be read against it.`);
    else if (!isWhole(cut.frameCount)) faults.push(`${CUT_LIST} holds no whole number in frameCount.`);
    else {
      const countLine = `${file} decodes ${read.frames ?? 'an unknown number of'} frames and the cut list has ${cut.frameCount}.`;
      (read.frames === cut.frameCount ? info : faults).push(countLine);
    }
    const heard = read.sound && mixExists ? heardBeside(listen(mixFull), listen(full)) : null;
    const sound = soundFaults({ file, probe: read, mixExists, heard, requireRecord: false });
    faults.push(...sound.faults);
    info.push(...sound.info);
  } catch (e) {
    faults.push(String(e.message).split('\n')[0]);
  }
  return report({ faults, info });
}

export async function runD5(ctx, probe = probeDecoded, listen = readSound) {
  const master = await checkFilm(ctx, 'master', probe, listen);
  if (master.ok) return master;
  if (!hasMacDeferral(readTextIf(ctx.root, PROGRESS))) {
    return { ...master, lines: [...master.lines, `The HD alternative needs the open item "${MAC_ITEM}" in ${PROGRESS}.`] };
  }
  const hd = await checkFilm(ctx, 'hd', probe, listen);
  const item = `${PROGRESS} has the open item "${MAC_ITEM}".`;
  return { ...hd, lines: hd.ok ? [item, ...hd.lines] : [...master.lines, ...hd.lines, item] };
}
