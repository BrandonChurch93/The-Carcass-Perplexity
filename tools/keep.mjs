import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { ROOT, config, args } from './lib/paths.mjs';
import { cardMediaSha256, cardPaths, sameCardPaths, verifyCardWebReceipt } from './lib/card-web-receipt.mjs';

const MB = 1e6;
const JPEG_QUALITY = 92;
const SOURCES = [
  ['stills', 'still'],
  ['compare', 'compare'],
  ['crops', 'crops'],
  ['sheets', 'sheet']
];
const FILMS = ['master', 'hd', 'preview', 'heartReview', 'animatic'];

const fmt = (bytes) => (bytes >= MB ? `${(bytes / MB).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`);

export function tracked(root, dir) {
  const r = spawnSync('git', ['-C', root, 'check-ignore', '-q', path.join(dir, 'x')], { stdio: 'ignore' });
  return r.status !== 0;
}

export function hasSound(file) {
  try {
    const out = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', file], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    });
    return out.trim().length > 0;
  } catch {
    return null;
  }
}

export function keptName(prefix, file) {
  const base = path.basename(file).replace(/\.png$/i, '');
  return `${prefix}-${base.startsWith(`${prefix}-`) ? base.slice(prefix.length + 1) : base}.jpg`;
}

const readRecord = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

function* planFilms(r, cfg) {
  const from = r('out', 'work', 'film');
  const all = fs.existsSync(from)
    ? fs.readdirSync(from, { withFileTypes: true }).filter((e) => e.isFile() && /\.mp4$/i.test(e.name)).map((e) => e.name)
    : [];
  for (const k of FILMS) {
    const name = cfg.export.files[k];
    const stem = name.replace(/\.mp4$/i, '');
    const newest = all
      .filter((n) => n === name || n.startsWith(`${stem}-`) || n.startsWith(`${stem}.`))
      .map((n) => ({ n, t: fs.statSync(path.join(from, n)).mtimeMs }))
      .sort((a, b) => b.t - a.t || a.n.localeCompare(b.n))[0];
    if (!newest) continue;
    const src = path.join(from, newest.n);
    const to = r('deliver', 'film', name);
    yield { src, to, record: `${src}.json`, keptRecord: `${to}.json` };
  }
}

function cardDeliveryRoles(r, f) {
  const master = r('out', 'work', 'loop', f.cardLoop);
  const web = r('out', 'work', 'loop', f.cardLoopWeb);
  const still = r('out', 'work', 'loop', f.cardStill);
  const keptMaster = r('deliver', 'film', f.cardLoop);
  const keptWeb = r('deliver', f.cardLoopWeb);
  const keptStill = r('deliver', f.cardStill);
  return {
    master: [master, false], masterRecord: [`${master}.json`, false],
    web: [web, false], receipt: [`${web}.json`, false],
    still: [still, false], stillRecord: [`${still}.json`, false],
    keptMaster: [keptMaster, false], keptMasterRecord: [`${keptMaster}.json`, false],
    keptWeb: [keptWeb, false], keptReceipt: [`${keptWeb}.json`, false],
    keptStill: [keptStill, false], keptStillRecord: [`${keptStill}.json`, false]
  };
}

// The card web receipt binds a tuple. Unlike standalone kept files, validate and stage all
// three members before the first destination rename. Temporary files live on their target mount.
function keepCardTuple(files, checkCopy) {
  const scratch = new Map();
  const stage = (dest) => {
    const dir = path.dirname(dest);
    if (!scratch.has(dir)) scratch.set(dir, fs.mkdtempSync(path.join(dir, '.card-web-keep-')));
    return path.join(scratch.get(dir), path.basename(dest));
  };
  try {
    const stagedMaster = stage(files.keptMaster.file);
    const stagedWeb = stage(files.keptWeb.file);
    const stagedReceipt = stage(files.keptReceipt.file);
    const raw = fs.readFileSync(files.receipt.file);
    const record = JSON.parse(raw.toString('utf8'));
    fs.copyFileSync(files.master.file, stagedMaster, fs.constants.COPYFILE_EXCL);
    fs.copyFileSync(files.web.file, stagedWeb, fs.constants.COPYFILE_EXCL);
    fs.writeFileSync(stagedReceipt, raw, { flag: 'wx' });
    checkCopy(stagedMaster, files.keptMaster.requested, files.master.requested, true);
    checkCopy(stagedWeb, files.keptWeb.requested, files.web.requested, true);
    if (cardMediaSha256(stagedReceipt) !== cardMediaSha256(files.receipt.file)) throw new Error('The card receipt changed while it was copied.');
    verifyCardWebReceipt({ record, master: stagedMaster, webCopies: [stagedWeb] });
    sameCardPaths(files);
    const sizes = [stagedMaster, stagedWeb].map((f) => fs.statSync(f).size);
    // Separate atomic renames; an interrupted tuple never gains a new receipt early.
    fs.renameSync(stagedMaster, files.keptMaster.file);
    fs.renameSync(stagedWeb, files.keptWeb.file);
    fs.renameSync(stagedReceipt, files.keptReceipt.file);
    return sizes;
  } finally {
    for (const dir of scratch.values()) fs.rmSync(dir, { recursive: true, force: true });
  }
}

function keepCardStill(files, checkCopy) {
  const dest = files.keptStill.file;
  const tmp = fs.mkdtempSync(path.join(path.dirname(dest), '.card-still-keep-'));
  try {
    const staged = path.join(tmp, path.basename(dest));
    fs.copyFileSync(files.still.file, staged, fs.constants.COPYFILE_EXCL);
    checkCopy(staged, files.keptStill.requested, files.still.requested, false);
    if (cardMediaSha256(staged) !== cardMediaSha256(files.still.file)) throw new Error('The card still changed while it was copied.');
    sameCardPaths(files);
    const bytes = fs.statSync(staged).size;
    fs.renameSync(staged, dest);
    return bytes;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// What `keep --unit ID` takes from a finished unit, by rule: the comparison image of each of the unit's keys, the frame that
// comparison judged, and the sheet of each of the unit's shots. This marks their records, so `keep` copies them.
export function mark({ root = ROOT, cfg = config(), unit } = {}) {
  const r = (...p) => path.join(root, ...p);
  const phase = cfg.units.find((u) => u.id === unit)?.phase ?? null;
  const marked = [];
  const set = (file, units) => {
    const rec = readRecord(`${file}.json`);
    if (!rec || !fs.existsSync(file)) return;
    rec.keep = true;
    rec.phase = phase;
    rec.units = { ...(units ?? {}), ...(rec.units && !Array.isArray(rec.units) ? rec.units : {}) };
    if (!Object.prototype.hasOwnProperty.call(rec.units, unit)) rec.units[unit] = null;
    fs.writeFileSync(`${file}.json`, `${JSON.stringify(rec, null, 2)}\n`);
    marked.push(path.relative(root, file).split(path.sep).join('/'));
  };
  const unitsOf = (rec) => Object.assign({}, ...(rec?.stills ?? []).map((s) => (s?.units && !Array.isArray(s.units) ? s.units : {})));
  for (const key of (cfg.keys ?? []).filter((k) => k.unit === unit)) {
    const file = r('out', 'work', 'compare', `${key.id}.png`);
    const rec = readRecord(`${file}.json`);
    if (!rec) continue;
    set(file, unitsOf(rec));
    if (typeof rec.frame === 'string') set(r(...rec.frame.split('/')), unitsOf(rec));
  }
  const sheets = r('out', 'work', 'sheets');
  if (fs.existsSync(sheets)) {
    for (const n of fs.readdirSync(sheets).filter((x) => new RegExp(`^shot-${unit}-\\d+\\.png$`).test(x)).sort()) {
      const file = path.join(sheets, n);
      set(file, unitsOf(readRecord(`${file}.json`)));
    }
  }
  return marked;
}

export async function keep({ root = ROOT, cfg = config(), unit = null, phase = null, film = false, deliver = false } = {}) {
  const r = (...p) => path.join(root, ...p);
  const shown = (p) => path.relative(root, p).split(path.sep).join('/');
  const limit = cfg.repo.maxFileMb * MB;
  const kept = [];
  const refused = [];
  const missing = [];
  const isTracked = new Map();
  const inTracked = (dir) => {
    if (!isTracked.has(dir)) isTracked.set(dir, tracked(root, dir));
    return isTracked.get(dir);
  };
  const tooLarge = (bytes, dir) => inTracked(dir) && bytes > limit;
  const say = (bytes) => `${fmt(bytes)} is over repo.maxFileMb, ${cfg.repo.maxFileMb} MB`;

  const cardRoles = deliver ? cardDeliveryRoles(r, cfg.export.files) : null;
  let filmPlan = null;
  if (film && deliver) {
    try {
      filmPlan = [...planFilms(r, cfg)];
      // Freeze the chosen paths, not the bytes. Include the potential stale-record removal
      // as a writer even when the selected film has no source record.
      const combined = { ...cardRoles };
      for (const [i, f] of filmPlan.entries()) {
        combined[`film${i}`] = [f.src];
        combined[`filmRecord${i}`] = [f.record, false];
        combined[`keptFilm${i}`] = [f.to, false];
        combined[`keptFilmRecord${i}`] = [f.keptRecord, false];
      }
      cardPaths(combined, { separateAncestors: true });
    } catch (e) {
      refused.push({ file: shown(cardRoles.keptWeb[0]), why: `Film and card preflight: ${e.message}` });
      return { kept, refused, missing };
    }
  }

  const copyFile = (src, to, { mustBeSilent = false, keepTime = false } = {}) => {
    if (!fs.existsSync(src)) {
      missing.push(shown(src));
      return;
    }
    const dir = path.dirname(to);
    const bytes = fs.statSync(src).size;
    if (tooLarge(bytes, dir)) return void refused.push({ file: shown(to), why: say(bytes) });
    if ((mustBeSilent || inTracked(dir)) && /\.(mp4|mov|m4v|webm)$/i.test(src)) {
      const sound = hasSound(src);
      if (sound === null) return void refused.push({ file: shown(to), why: 'ffprobe could not read it, so it is not known to be silent' });
      if (sound) return void refused.push({ file: shown(to), why: 'it has a sound stream' });
    }
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(src, to);
    // A kept clip carries the time it was made, not the time it was copied: the review page plays newest first.
    if (keepTime) {
      const made = fs.statSync(src).mtime;
      fs.utimesSync(to, made, made);
    }
    kept.push({ file: shown(to), bytes });
  };

  if (unit !== null || phase !== null) {
    const label = unit !== null ? String(unit) : `phase-${phase}`;
    const dir = r('out', 'stills', label);
    const match = (rec) =>
      rec?.keep === true && (unit !== null ? Object.prototype.hasOwnProperty.call(rec.units ?? {}, String(unit)) : Number(rec.phase) === Number(phase));
    for (const [folder, prefix] of SOURCES) {
      const from = r('out', 'work', folder);
      if (!fs.existsSync(from)) continue;
      for (const n of fs.readdirSync(from).filter((x) => /\.png$/i.test(x)).sort()) {
        const src = path.join(from, n);
        const rec = readRecord(`${src}.json`);
        if (!match(rec)) continue;
        const to = path.join(dir, keptName(prefix, n));
        const jpeg = await sharp(src).flatten({ background: '#000000' }).jpeg({ quality: JPEG_QUALITY }).toBuffer();
        if (tooLarge(jpeg.length, dir)) {
          refused.push({ file: shown(to), why: say(jpeg.length) });
          continue;
        }
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(to, jpeg);
        fs.copyFileSync(`${src}.json`, `${to}.json`);
        kept.push({ file: shown(to), bytes: jpeg.length });
      }
    }
    copyFile(r('out', 'work', 'clips', `${label}.mp4`), r('out', 'clips', `${label}.mp4`), { mustBeSilent: true, keepTime: true });
    // The clip's record, when it has one, goes with it: it holds how the clip was made and the note the review page shows.
    const clipRecord = r('out', 'work', 'clips', `${label}.mp4.json`);
    if (fs.existsSync(r('out', 'clips', `${label}.mp4`)) && fs.existsSync(clipRecord)) fs.copyFileSync(clipRecord, r('out', 'clips', `${label}.mp4.json`));
  }

  if (film) {
    let any = false;
    for (const { src, to, record, keptRecord } of filmPlan ?? planFilms(r, cfg)) {
      any = true;
      copyFile(src, to);
      // The review page plays the films newest first, so a kept film carries the time it was made, not the time it was copied.
      if (fs.existsSync(to)) {
        const made = fs.statSync(src).mtime;
        if (fs.statSync(to).size === fs.statSync(src).size) fs.utimesSync(to, made, made);
      }
      if (fs.existsSync(record)) fs.copyFileSync(record, keptRecord);
      else fs.rmSync(keptRecord, { force: true });
    }
    if (!any) missing.push(`${shown(r('out', 'work', 'film'))}/*.mp4 with a name from export.files`);
  }

  if (deliver) {
    const roles = cardRoles;
    const { master: [master], web: [web], still: [still], keptMaster: [keptMaster], keptWeb: [keptWeb], keptStill: [keptStill] } = roles;
    try {
      const present = (file) => !!fs.lstatSync(file, { throwIfNoEntry: false });
      const complete = [master, web].map(present).every(Boolean);
      const haveStill = present(still);
      missing.push(...[master, web, still].filter((file) => !present(file)).map(shown));
      if (complete || haveStill) {
        for (const file of [master, web, still, keptMaster, keptWeb, keptStill]) fs.mkdirSync(path.dirname(file), { recursive: true });
        // Preflight the complete card namespace before either route is allowed to write.
        const paths = cardPaths(roles);
        const checkCopy = (src, to, original, loop) => {
          const bytes = fs.statSync(src).size;
          if (tooLarge(bytes, path.dirname(to))) throw new Error(`${shown(to)}: ${say(bytes)}`);
          if (loop || inTracked(path.dirname(to)) && /\.(mp4|mov|m4v|webm)$/i.test(original)) {
            const sound = hasSound(src);
            if (sound !== false) throw new Error(`${shown(original)}: ${sound === null ? 'ffprobe could not confirm silence' : 'it has a sound stream'}.`);
          }
        };
        if (complete) {
          try {
            if (!paths.receipt.inode) throw new Error(`Missing card file: ${web}.json.`);
            const sizes = keepCardTuple(paths, checkCopy);
            kept.push({ file: shown(keptMaster), bytes: sizes[0] }, { file: shown(keptWeb), bytes: sizes[1] });
          } catch (e) {
            refused.push({ file: shown(keptWeb), why: e.message });
          }
        }
        // The still is kept independently, but never through an aliased destination or a direct copy.
        if (haveStill) {
          try {
            const bytes = keepCardStill(cardPaths(roles), checkCopy);
            kept.push({ file: shown(keptStill), bytes });
          } catch (e) {
            refused.push({ file: shown(keptStill), why: e.message });
          }
        }
      }
    } catch (e) {
      refused.push({ file: shown(keptWeb), why: e.message });
    }
  }

  return { kept, refused, missing };
}

export function report({ kept, refused, missing }) {
  const out = [];
  for (const k of kept) out.push(`kept ${k.file} (${fmt(k.bytes)})`);
  for (const x of refused) out.push(`refused ${x.file}: ${x.why}`);
  for (const m of missing) out.push(`not there ${m}`);
  out.push(`kept ${kept.length}, refused ${refused.length}`);
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const a = args();
  const cfg = config();
  const usage = () => {
    console.error('usage: npm run keep -- --unit ID | --phase N [--film] [--deliver]');
    process.exit(1);
  };
  const unit = a.unit === undefined ? null : a.unit;
  const phase = a.phase === undefined ? null : a.phase;
  if (unit === true || phase === true || Array.isArray(unit) || Array.isArray(phase)) usage();
  if (unit !== null && phase !== null) usage();
  if (unit === null && phase === null && !a.film && !a.deliver) usage();
  if (unit !== null && !cfg.units.some((u) => u.id === unit)) {
    console.error(`keep: no unit ${unit} in the config. Units: ${cfg.units.map((u) => u.id).join(', ')}`);
    process.exit(1);
  }
  if (phase !== null && !Object.prototype.hasOwnProperty.call(cfg.budget.phaseHours, String(phase))) {
    console.error(`keep: no phase ${phase} in the config. Phases: ${Object.keys(cfg.budget.phaseHours).join(', ')}`);
    process.exit(1);
  }
  if (unit !== null) for (const f of mark({ cfg, unit })) console.log(`marked ${f}`);
  const result = await keep({ cfg, unit, phase: phase === null ? null : Number(phase), film: Boolean(a.film), deliver: Boolean(a.deliver) });
  for (const line of report(result)) console.log(line);
}
