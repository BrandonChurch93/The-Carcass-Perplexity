import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import sharp from 'sharp';
import { chromium } from 'playwright-core';
import { ROOT, rel, readJson, writeJson, config, utc } from './paths.mjs';
import { state, filesHash } from './hash.mjs';
import { assertRawFrame } from './raw-frame.mjs';
import { WEB_MIX } from './webmix.mjs';
import { addLook } from '../look.mjs';

export const SITE = rel('out', 'work', 'site');
export const STILLS = rel('out', 'work', 'stills');
export const LOCK = rel('out', 'work', 'render.lock');
const STANDINS_PAGE = 'tools/standins-tool.html';
const standinsToolHash = () => filesHash([STANDINS_PAGE, 'tools/standins-tool.ts', 'tools/standins-tool.config.ts']);

export const FLAGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--no-sandbox'];
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ktx2': 'image/ktx2',
  '.glb': 'model/gltf-binary',
  '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
};
const require = createRequire(import.meta.url);

export function browserPath() {
  if (process.env.CARCASS_BROWSER) return process.env.CARCASS_BROWSER;
  const base = path.join(os.homedir(), '.cache', 'ms-playwright');
  const dirs = fs.existsSync(base) ? fs.readdirSync(base).filter((d) => d.startsWith('chromium_headless_shell-')).sort() : [];
  for (const d of dirs.reverse()) {
    const file = path.join(base, d, 'chrome-headless-shell-linux64', 'chrome-headless-shell');
    if (fs.existsSync(file)) return file;
  }
  throw new Error(`No browser found under ${base}. Set CARCASS_BROWSER to a Chrome binary.`);
}

export function freeGb(dir = ROOT) {
  const s = fs.statfsSync(dir);
  return (Number(s.bavail) * Number(s.bsize)) / 1e9;
}

export function ensureDisk(cfg = config(), { noPrune = false } = {}) {
  const need = cfg.sandbox.minFreeDiskGb;
  if (freeGb() >= need) return;
  if (noPrune) throw new Error(`Only ${freeGb().toFixed(1)} GB is free; the render needs ${need} GB. Nothing was removed.`);
  for (const dir of ['frames', 'bigfile', 'imgtest', 'gate', 'agents']) fs.rmSync(rel('out', 'work', dir), { recursive: true, force: true });
  const day = Date.now() - 24 * 3600 * 1000;
  if (fs.existsSync(STILLS)) {
    for (const f of fs.readdirSync(STILLS)) {
      const file = path.join(STILLS, f);
      if (fs.statSync(file).isFile() && fs.statSync(file).mtimeMs < day) fs.rmSync(file, { force: true });
    }
  }
  if (freeGb() < need) throw new Error(`Only ${freeGb().toFixed(1)} GB of disk is free and a render needs ${need} GB. Nothing was rendered.`);
}

// The page carries parts/PARTS.json for info().standIns, and no hash of the engine or of a unit
// covers it, so the site is also built again when the register has changed.
export function ensureSite(site = SITE, { pictureOnly = false, reusePinnedSiteOnly = false } = {}) {
  if (reusePinnedSiteOnly && (pictureOnly || site === SITE || !fs.existsSync(site) || fs.existsSync(path.join(site, WEB_MIX)))) {
    throw new Error('Pinned site reuse requires an existing, isolated, silent site.');
  }
  if (pictureOnly && (site === SITE || fs.existsSync(site))) throw new Error('Picture-only preflight requires a fresh dedicated site.');
  const now = state();
  const file = path.join(site, 'build.json');
  const mark = path.join(site, 'register.json');
  const register = filesHash(['parts/PARTS.json']);
  const tool = site === SITE;
  const inputs = tool ? { register, standinsTool: standinsToolHash() } : { register };
  const same = (f, v) => fs.existsSync(f) && JSON.stringify(readJson(f)) === JSON.stringify(v);
  if (same(file, now) && same(mark, inputs) && (!tool || fs.existsSync(path.join(site, STANDINS_PAGE)))) return now;
  if (reusePinnedSiteOnly) throw new Error('The existing pinned site does not match the current build/register. It was not rebuilt.');
  const viteCli = path.join(path.dirname(require.resolve('vite/package.json')), 'bin', 'vite.js');
  const env = { ...process.env, CARCASS_OUT_DIR: site };
  if (pictureOnly) env.CARCASS_CAPTURE_NO_WEB_MIX = '1';
  else delete env.CARCASS_CAPTURE_NO_WEB_MIX;
  const viteArgs = [viteCli, 'build', '--logLevel', 'error'];
  if (tool) viteArgs.push('--config', 'tools/standins-tool.config.ts');
  const r = spawnSync(process.execPath, viteArgs, { cwd: ROOT, env, encoding: 'utf8',
    ...(site === SITE ? {} : { timeout: 180000 }) });
  if (r.error) throw new Error(`The site builder could not start: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`The site did not build:\n${(r.stdout + r.stderr).trim().split('\n').slice(-20).join('\n')}`);
  if (pictureOnly && fs.existsSync(path.join(site, WEB_MIX))) throw new Error('A picture-only build unexpectedly contains a web mix.');
  writeJson(mark, inputs);
  return now;
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function takeLock() {
  fs.mkdirSync(path.dirname(LOCK), { recursive: true });
  const limit = Date.now() + config().sandbox.stepTimeoutMinutes * 60000;
  for (;;) {
    const holder = fs.existsSync(LOCK) ? Number(fs.readFileSync(LOCK, 'utf8').trim().split(' ')[0]) : 0;
    if (!holder || holder === process.pid || !alive(holder)) break;
    if (Date.now() > limit) throw new Error(`Another render process, pid ${holder}, has held the render slot for too long.`);
    await new Promise((r) => setTimeout(r, 1500));
  }
  fs.writeFileSync(LOCK, `${process.pid} ${utc()}\n`);
}

function dropLock() {
  if (!fs.existsSync(LOCK)) return;
  if (Number(fs.readFileSync(LOCK, 'utf8').trim().split(' ')[0]) === process.pid) fs.rmSync(LOCK, { force: true });
}

let shared = null;
let launch = null;
let opening = null;

export function configureRenderer(options = null) {
  if (shared || opening) throw new Error('configureRenderer has to be called before the first frame is asked for.');
  launch = options;
}

export function startServer(site = SITE) {
  const waiting = new Map();
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (req.method === 'POST' && url.pathname.startsWith('/frame/')) {
      const token = url.pathname.slice(7);
      const parts = [];
      const fail = () => {
        const done = waiting.get(token);
        waiting.delete(token);
        if (done) done(null);
      };
      req.once('aborted', fail);
      req.once('error', fail);
      req.on('data', (d) => parts.push(d));
      req.on('end', () => {
        const done = waiting.get(token);
        waiting.delete(token);
        if (done) done(Buffer.concat(parts));
        res.writeHead(done ? 200 : 404).end();
      });
      return;
    }
    if (url.pathname === '/favicon.ico') {
      res.writeHead(204).end();
      return;
    }
    const name = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    const file = path.join(site, name);
    if (!file.startsWith(site + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
  let cancelBound;
  const bound = new Promise((resolve, reject) => {
    cancelBound = () => reject(new Error('Renderer HTTP startup was cancelled.'));
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      const address = server.address();
      if (address) resolve(`http://127.0.0.1:${address.port}`);
      else cancelBound();
    });
  });
  return { server, waiting, bound, cancelBound };
}

export function closeServer(s) {
  if (s.serverClosed) return s.serverClosed;
  s.cancelBound();
  for (const finish of s.waiting.values()) finish(null);
  s.waiting.clear();
  s.serverClosed = new Promise((resolve, reject) => {
    s.server.close((error) => error && error.code !== 'ERR_SERVER_NOT_RUNNING' ? reject(error) : resolve());
    s.server.closeAllConnections();
  });
  return s.serverClosed;
}

async function openPage(s, { portableOnly = false } = {}) {
  const page = await s.browser.newPage({ viewport: { width: 640, height: 360 } });
  page.standinsTool = s.standinsTool;
  page.captureOrigin = s.origin;
  const problems = [];
  page.on('pageerror', (e) => problems.push(String(e.message)));
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(m.text());
  });
  if (portableOnly) {
    await page.addInitScript((list) => {
      const allowed = new Set(list);
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        const gl = original.call(this, type, ...rest);
        if (gl && String(type).startsWith('webgl') && !gl.leanOnly) {
          const get = gl.getExtension.bind(gl);
          const list = gl.getSupportedExtensions.bind(gl);
          gl.getExtension = (n) => (allowed.has(n) ? get(n) : null);
          gl.getSupportedExtensions = () => (list() || []).filter((n) => allowed.has(n));
          gl.leanOnly = true;
        }
        return gl;
      };
    }, readJson(rel('config', 'portable.json')).portable);
  }
  page.problems = problems;
  await loadCapturePage(page, false);
  return page;
}

async function loadCapturePage(page, standins) {
  const name = standins ? STANDINS_PAGE : 'index.html?mode=capture';
  await page.goto(`${page.captureOrigin}/${name}`);
  try {
    await page.waitForFunction(() => Boolean(window.__carcass), null, { timeout: 180000 });
    await page.evaluate(() => window.__carcass.ready);
  } catch (e) {
    throw new Error(`The capture page did not start: ${page.problems.join(' | ') || e.message}`);
  }
  page.captureStandins = standins;
}

async function open() {
  if (shared) return shared;
  if (opening) return opening.ready;
  const options = launch;
  ensureDisk(config(), { noPrune: options?.noPrune === true });
  const site = options?.siteDir ?? SITE;
  const built = ensureSite(site, { pictureOnly: options?.pictureOnly === true, reusePinnedSiteOnly: options?.reusePinnedSiteOnly === true });
  const s = startServer(site);
  s.built = built;
  s.standinsTool = site === SITE ? standinsToolHash() : null;
  s.formats = new Map(Object.values(config().formats).map((f) => [f.id, f]));
  opening = s;
  const current = () => {
    if (s.cancelled) throw new Error('Renderer startup was cancelled.');
  };
  s.ready = (async () => {
    try {
      s.origin = await s.bound;
      current();
      s.browser = await chromium.launch({ executablePath: options?.executablePath ?? browserPath(),
        headless: options?.headless ?? true, args: options?.args ?? FLAGS, timeout: options?.startTimeoutMs ?? 30000 });
      current();
      s.version = s.browser.version();
      s.page = await openPage(s);
      current();
      s.film = await s.page.evaluate(() => window.__carcass.film());
      current();
      s.count = 0;
      shared = s;
      return s;
    } catch (error) {
      const results = await Promise.allSettled([closeServer(s), closeBrowser(s)]);
      s.cleanupError = results.find((r) => r.status === 'rejected')?.reason;
      throw error;
    } finally {
      if (opening === s) opening = null;
    }
  })();
  return s.ready;
}

function closeBrowser(s) {
  if (s.browser && !s.browserClosed) s.browserClosed = s.browser.close();
  return s.browserClosed;
}

export async function closeRenderer({ strict = false } = {}) {
  const s = shared ?? opening;
  let lockError;
  try { dropLock(); } catch (error) { lockError = error; }
  if (!s) {
    if (lockError && strict) throw lockError;
    return;
  }
  s.cancelled = true;
  shared = null;
  const results = await Promise.allSettled([closeServer(s), closeBrowser(s), s.ready.catch(() => {})]);
  if (strict) {
    const error = results.find((r) => r.status === 'rejected')?.reason ?? s.cleanupError ?? lockError;
    if (error) throw error;
  }
}

export async function filmInfo() {
  return (await open()).film;
}

export async function pageInfo() {
  const s = await open();
  return s.page.evaluate(() => window.__carcass.info());
}

function resolveFrame(film, { frame, key, id, loop }) {
  if (key !== undefined && key !== null) {
    if (!(key in film.keyFrames)) throw new Error(`The film has no key frame for ${key} yet.`);
    return { frame: film.keyFrames[key], loop: null, key, what: `key-${key}` };
  }
  if (id !== undefined && id !== null) {
    const judged = film.judged ?? {};
    if (!(id in judged)) throw new Error(`The film has no judged frame named ${id} yet.`);
    return { frame: judged[id], loop: null, key: null, id, what: `id-${id}` };
  }
  if (loop !== undefined && loop !== null) {
    const n = Number(loop);
    if (!Number.isInteger(n) || n < 0 || n > film.loop.frameCount) throw new Error(`No such loop frame: ${loop}`);
    return { frame: null, loop: n, key: null, what: `loop-${n}` };
  }
  const n = Number(frame);
  if (!Number.isInteger(n) || n < 0 || n >= film.frameCount) throw new Error(`No such film frame: ${frame}. The film has ${film.frameCount} frames.`);
  return { frame: n, loop: null, key: null, what: `frame-${n}` };
}

function unitsShown(s, at) {
  const unit = at.loop !== null ? s.film.loop.unit : (s.film.shots.find((x) => at.frame >= x.first && at.frame <= x.last)?.unit ?? null);
  const shotUnit = at.loop !== null && !(s.film.shots ?? []).some((x) => x.unit === unit) ? null : unit;
  return shotUnit && s.built.units[shotUnit] ? { [shotUnit]: s.built.units[shotUnit] } : {};
}

// `lens` overrides the place's lens for a test picture: { aperture, focus }, the radius of the lens and the focus distance in metres, either one null to keep the place's own.
// `held` is the hold in seconds: the frame's camera with the world that many seconds on.
async function draw(page, at, tier, format, diag, part = null, lens = null, held = 0) {
  const started = process.hrtime.bigint();
  const standins = diag === 'standins' && Boolean(page.standinsTool);
  if (standins !== page.captureStandins) await loadCapturePage(page, standins);
  await page.evaluate(
    async ({ at, tier, format, diag, part, lens, held }) => {
      const c = window.__carcass;
      c.setFormat(format);
      c.setDiagnostic(diag, part);
      c.setLens(lens?.aperture ?? null, lens?.focus ?? null);
      c.setHold(held);
      try {
        if (at.loop !== null) await c.renderLoopFrame(at.loop, tier);
        else await c.renderFilmFrame(at.frame, tier);
      } finally {
        c.setLens(null, null);
        c.setHold(0);
      }
    },
    { at, tier, format, diag, part, lens, held },
  );
  if (page.problems.length) throw new Error(`The page reported: ${page.problems.join(' | ')}`);
  return Number(process.hrtime.bigint() - started) / 1e9;
}

async function grabRaw(s, page, { at, format, tier }) {
  const token = `${process.pid}-${++s.count}`;
  try {
    const body = new Promise((resolve) => s.waiting.set(token, resolve));
    const size = await page.evaluate((url) => window.__carcass.grab(url), `${s.origin}/frame/${token}`);
    const raw = await body;
    if (!raw) throw new Error('Renderer readback was cancelled.');
    assertRawFrame(raw, size, s.formats.get(format), { frame: at.frame, loop: at.loop, format, tier });
    return { raw, size };
  } finally {
    s.waiting.delete(token);
  }
}

async function grab(s, page, file, request) {
  const { raw, size } = await grabRaw(s, page, request);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await sharp(raw, { raw: { width: size.width, height: size.height, channels: 4 } }).flip().removeAlpha().png({ compressionLevel: 3 }).toFile(file);
  return size;
}

export async function holdRenderer() {
  await open();
  await takeLock();
}

export function releaseRenderer() {
  dropLock();
}

export async function renderRaw({ frame, key, id, loop, tier = 'draft', format = 'preview', diag = null, part = null, hold = false, lens = null } = {}) {
  const s = await open();
  const at = resolveFrame(s.film, { frame, key, id, loop });
  if (!hold) await takeLock();
  try {
    const seconds = await draw(s.page, at, tier, format, diag ?? null, part ?? null, lensOf(lens));
    const { raw, size } = await grabRaw(s, s.page, { at, format, tier });
    return { data: raw, width: size.width, height: size.height, seconds, frame: at.frame, loop: at.loop };
  } finally {
    if (!hold) dropLock();
  }
}

export async function filmStates(frames) {
  const s = await open();
  const list = Array.isArray(frames) ? frames : Array.from({ length: frames.last - frames.first + 1 }, (_, i) => frames.first + i);
  return s.page.evaluate((list) => list.map((f) => window.__carcass.filmState(f)), list);
}

export async function unitParts(unit) {
  const s = await open();
  return s.page.evaluate((u) => window.__carcass.partsOf(u), unit);
}

export async function rendererState() {
  const s = await open();
  return { built: s.built, browser: s.version, machine: os.hostname() };
}

export async function rendererGraphics() {
  const s = await open();
  const cdp = await s.browser.newBrowserCDPSession();
  try {
    const { gpu } = await cdp.send('SystemInfo.getInfo');
    const live = await s.page.evaluate(() => {
      // The installed capture engine owns the first canvas. Requerying its
      // established context does not create a second canvas or draw a picture.
      const canvas = document.querySelector('canvas');
      const gl = canvas?.getContext('webgl2');
      return Boolean(gl && gl instanceof WebGL2RenderingContext && !gl.isContextLost());
    });
    return {
      renderer: String(gpu?.auxAttributes?.glRenderer ?? ''),
      vendor: String(gpu?.auxAttributes?.glVendor ?? ''),
      webgl: String(gpu?.featureStatus?.webgl ?? ''),
      captureWebgl2: live,
      devices: (gpu?.devices ?? []).map(({ vendorId, deviceId, deviceString, driverVersion }) =>
        ({ vendorId, deviceId, deviceString, driverVersion })),
    };
  } finally {
    await cdp.detach();
  }
}

// A lens override as the page takes it, or null when neither number is given.
export function lensOf(lens) {
  const num = (v, what) => {
    if (v === undefined || v === null) return null;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || (what === 'focus' && n === 0)) throw new Error(`The ${what} is a number of metres${what === 'focus' ? ', more than zero' : ', zero or more'}: ${v}`);
    return n;
  };
  const aperture = num(lens?.aperture, 'aperture');
  const focus = num(lens?.focus, 'focus');
  return aperture === null && focus === null ? null : { aperture, focus };
}

export async function renderStill({
  frame,
  key,
  id,
  loop,
  tier = 'review',
  format = 'hd',
  diag = null,
  part = null,
  force = false,
  fresh = false,
  portableOnly = false,
  name = null,
  look = true,
  by = 'builder',
  caption = null,
  lens = null,
  held = 0,
} = {}) {
  const s = await open();
  const cfg = config();
  if (!cfg.tiers[tier]) throw new Error(`No such tier: ${tier}`);
  if (!Object.values(cfg.formats).some((f) => f.id === format)) throw new Error(`No such format: ${format}`);
  const at = resolveFrame(s.film, { frame, key, id, loop });
  const partName = part ? `-${String(part).replace(/[^a-z0-9]+/gi, '_')}` : '';
  const over = lensOf(lens);
  const hold = Number(held ?? 0);
  if (!Number.isFinite(hold)) throw new Error(`The hold is a number of seconds: ${held}`);
  const lensName = over ? `${over.aperture === null ? '' : `-a${over.aperture}`}${over.focus === null ? '' : `-f${over.focus}`}` : '';
  const file = path.join(STILLS, `${name ?? `${at.what}-${format}-${tier}${diag ? `-${diag}` : ''}${partName}${lensName}${hold ? `-h${hold}` : ''}`}.png`);
  const want = { engine: s.built.engine, units: unitsShown(s, at), format, tier, diag: diag ?? null, part: part ?? null, browser: s.version, frame: at.frame, loop: at.loop, key: at.key, ...(over ? { lens: over } : {}), ...(hold ? { hold } : {}) };
  if (diag === 'standins' && s.standinsTool) want.standinsTool = s.standinsTool;
  if (!force && !fresh && !portableOnly && fs.existsSync(file) && fs.existsSync(`${file}.json`)) {
    const record = readJson(`${file}.json`);
    const same = Object.keys(want).every((k) => JSON.stringify(record[k]) === JSON.stringify(want[k]));
    if (same) return { file, record, reused: true, seconds: 0 };
  }
  await takeLock();
  let seconds;
  try {
    let page = s.page;
    if (portableOnly) page = await openPage(s, { portableOnly: true });
    else if (fresh) {
      await s.page.close();
      s.page = page = await openPage(s);
    }
    seconds = await draw(page, at, tier, format, diag ?? null, part ?? null, over, hold);
    await grab(s, page, file, { at, format, tier });
    if (portableOnly) await page.close();
  } finally {
    dropLock();
  }
  const record = { ...want, machine: os.hostname(), made: utc(), seconds: Math.round(seconds * 1000) / 1000, portableOnly, id: at.id ?? null };
  writeJson(`${file}.json`, record);
  if (look) {
    const where = at.loop !== null ? `Loop frame ${at.loop}` : at.key ? `The frame that answers ${at.key}, film frame ${at.frame}` : `Film frame ${at.frame}`;
    addLook(file, caption ?? `${where}, ${format}, ${tier} tier${diag ? `, ${diag} view` : ''}${over ? `, lens set by hand${over.aperture === null ? '' : `, radius ${over.aperture} m`}${over.focus === null ? '' : `, focus ${over.focus} m`}` : ''}${hold ? `, camera held, the world ${hold} s on` : ''}`, by);
  }
  return { file, record, reused: false, seconds };
}

export async function timeFrame({ frame, loop, tier = 'draft', format = 'hd' } = {}) {
  const s = await open();
  const at = resolveFrame(s.film, { frame, loop });
  await takeLock();
  try {
    const seconds = await draw(s.page, at, tier, format, null);
    return { seconds, samples: config().tiers[tier].samplesPerFrame };
  } finally {
    dropLock();
  }
}

export async function startCost() {
  ensureSite();
  const s = await open();
  await takeLock();
  try {
    const started = process.hrtime.bigint();
    const browser = await chromium.launch({ executablePath: browserPath(), headless: true, args: FLAGS });
    const page = await openPage({ ...s, browser });
    await draw(page, { frame: 0, loop: null }, 'draft', config().formats.preview.id, null);
    const seconds = Number(process.hrtime.bigint() - started) / 1e9;
    await browser.close();
    return { seconds };
  } finally {
    dropLock();
  }
}
