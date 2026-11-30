import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { sameBuild } from './film-core.mjs';
import { assertRawFrame } from './raw-frame.mjs';
import { closeServer, ensureSite, FLAGS, startServer } from './render.mjs';
import { backendOK } from '../windows-preflight.mjs';
import { desktopHardwareFlags, resolveChrome } from './desktop-chrome.mjs';
import { COLD_FRAME_MS, WARM_FRAME_MS, coldFrameTracker, coldHeartbeat } from './desktop-cold.mjs';
import { need, safeDir, sha256File, singleLine, withDeadline } from './desktop-proof.mjs';

export class RendererLost extends Error {}
export class BrowserStartError extends RendererLost {}
export class BrowserChangedError extends Error {
  constructor(message, opts) { super(`browser changed: ${message}`, opts); }
}
const CONTEXT_LOST = 'DESKTOP_CAPTURE_WEBGL2_LOST';

export function verifyDesktopGraphics(gpu, gate, rehearsal) {
  if (!gpu.captureWebgl2) throw new RendererLost('The capture page could not open or retain its WebGL 2 context.');
  const backendMatches = rehearsal ? /SwiftShader/i.test(gpu.renderer) : backendOK(gpu, gate.backend);
  if (!backendMatches) throw new RendererLost(`Wrong live GPU backend (expected ${rehearsal ? 'SwiftShader' : `RTX 5080 ${gate.backend}`}): ${gpu.renderer}`);
  if (gpu.renderer !== gate.gpu.renderer || gpu.vendor !== gate.gpu.vendor || gpu.webgl !== gate.gpu.webgl) {
    throw new RendererLost(`Live GPU renderer or WebGL capability differs from the gate: ${gpu.renderer}`);
  }
  const key = ({ vendorId, deviceId, deviceString, driverVersion }) => JSON.stringify([vendorId, deviceId, deviceString, driverVersion]);
  if (JSON.stringify(gpu.devices.map(key).sort()) !== JSON.stringify(gate.gpu.devices.map(key).sort())) {
    throw new RendererLost('Live GPU device or driver differs from the gate.');
  }
}

export function samePath(a, b) {
  const norm = (p) => process.platform === 'win32' ? p.toLowerCase() : p;
  return norm(fs.realpathSync(a)) === norm(fs.realpathSync(b));
}

export async function verifiedChrome(chrome, resolve = resolveChrome) {
  try {
    need(fs.existsSync(chrome.path) && fs.statSync(chrome.path).isFile(), `The Chrome file from the gate is missing or unusable: ${chrome.path}`);
    const selected = await resolve();
    need(samePath(selected.path, chrome.path) && selected.source === chrome.source,
      `Selected Chrome (${selected.source}, ${selected.path}) differs from the PASS gate (${chrome.source}, ${chrome.path}). Restore the gated selection or run the gate again.`);
    need(await sha256File(chrome.path) === chrome.sha256, 'Chrome SHA-256 no longer matches the gate. Run the gate again before capturing.');
  } catch (e) { throw new BrowserChangedError(e.message, { cause: e }); }
  return chrome.path;
}

export function silentSite(site, identity) {
  // The stock builder only permits fresh picture-only destinations. A crashed
  // build must not count as usable: the stock reuse option rechecks both hashes
  // and forbids a web mix. Rebuild only this tool's own directory if needed.
  let built;
  if (fs.existsSync(site)) {
    safeDir(site);
    try { built = ensureSite(site, { reusePinnedSiteOnly: true }); }
    catch { fs.rmSync(site, { recursive: true, force: true, maxRetries: 5 }); }
  }
  built ??= ensureSite(site, { pictureOnly: true });
  need(sameBuild(built, identity), 'The silent site was built from a different picture.');
}

async function readGraphics(browser, page) {
  const cdp = await browser.newBrowserCDPSession();
  try {
    const { gpu } = await cdp.send('SystemInfo.getInfo');
    const captureWebgl2 = await page.evaluate(() => {
      const gl = document.querySelector('canvas')?.getContext('webgl2');
      return Boolean(gl && gl instanceof WebGL2RenderingContext && !gl.isContextLost());
    });
    return { renderer: String(gpu?.auxAttributes?.glRenderer ?? ''), vendor: String(gpu?.auxAttributes?.glVendor ?? ''),
      webgl: String(gpu?.featureStatus?.webgl ?? ''), captureWebgl2,
      devices: (gpu?.devices ?? []).map(({ vendorId, deviceId, deviceString, driverVersion }) => ({ vendorId, deviceId, deviceString, driverVersion })) };
  } finally {
    await cdp.detach().catch(() => {});
  }
}

// renderRaw/renderChunks do not expose the page lifetime or per-frame deadlines.
// This is their small, isolated page/draw/readback path with cancellable waits;
// it uses the stock local server, picture-only Vite build and RGBA validator.
export async function openDesktopRenderer({ gate, identity, site, spec, signal, say = () => {}, onCold = () => {} }) {
  const executablePath = await verifiedChrome(gate.chrome);
  const s = startServer(site);
  // Stay local without Playwright request interception: intercepting the
  // readback POST can otherwise duplicate its 33 MB payload through DevTools.
  // The static capture build needs only the loopback server, inline CSS, and
  // local object/data URLs for asset decoders; it never loads audio.
  s.server.prependListener('request', (_req, res) => res.setHeader('Content-Security-Policy',
    "default-src 'self' blob: data:; script-src 'self' blob: 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; " +
    "connect-src 'self' blob: data:; media-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"));
  const lifetime = new AbortController();
  const browserActive = AbortSignal.any([signal, lifetime.signal]);
  let chromeServer;
  let browser;
  let page;
  let pageLifetime;
  let active;
  let closing = false;
  let timing;
  let count = 0;
  let closePromise;
  let problems = [];
  const lost = (why) => { if (!closing && !lifetime.signal.aborted) lifetime.abort(new RendererLost(why)); };
  const close = () => {
    if (closePromise) return closePromise;
    closing = true;
    // BrowserServer provides a public hard kill of the process tree (taskkill
    // internally on Windows); browser.close() via a hung page is not sufficient.
    closePromise = (async () => {
      const jobs = [closeServer(s)];
      if (chromeServer) jobs.push((async () => {
        try { await withDeadline('Chrome close', 10000, () => chromeServer.close()); }
        catch { await withDeadline('Chrome kill', 30000, () => chromeServer.kill()); }
      })());
      const errors = (await Promise.allSettled(jobs)).filter((r) => r.status === 'rejected');
      if (errors.length) throw errors[0].reason;
    })();
    return closePromise;
  };

  const bounded = (label, ms, work, active = browserActive) => withDeadline(label, ms, work, { signal: active,
    timeoutError: () => new RendererLost(`${label} timed out after ${ms / 1000} s.`) });

  async function freshPage(origin) {
    browserActive.throwIfAborted();
    if (page) {
      // Do not let an intentional page replacement trip the new lifetime.
      try { await bounded('Old capture page close', 10000, () => page.context().close()); }
      catch (e) { throw new RendererLost(`The old capture page could not close: ${e.message}`, { cause: e }); }
    }
    pageLifetime = new AbortController();
    active = AbortSignal.any([browserActive, pageLifetime.signal]);
    problems = [];
    let thisPage;
    try { thisPage = await bounded('Page creation', 45000, () => browser.newPage({ viewport: { width: 640, height: 360 } }), active); }
    catch (e) { throw new RendererLost(`Could not create the capture page: ${e.message}`, { cause: e }); }
    page = thisPage;
    const thisLifetime = pageLifetime;
    const pageLost = (why) => { if (!closing && !thisLifetime.signal.aborted) thisLifetime.abort(new RendererLost(why)); };
    const problem = (m) => { if (page === thisPage && problems.length < 8) problems.push(String(m)); };
    page.on('pageerror', (e) => problem(e.message));
    page.on('console', (m) => { if (m.type() === 'error') problem(m.text()); });
    page.once('crash', () => pageLost('The capture page crashed.'));
    page.once('close', () => pageLost('The capture page closed.'));
    let info;
    try {
      info = await bounded('Capture page startup', 180000, async () => {
        await page.addInitScript(() => {
          window.__desktopContextLost = false;
          window.addEventListener('webglcontextlost', () => { window.__desktopContextLost = true; }, true);
        });
        await page.goto(`${origin}/index.html?mode=capture`, { timeout: 60000 });
        await page.waitForFunction(() => Boolean(window.__carcass), null, { timeout: 170000 });
        const { film, live } = await page.evaluate(async () => {
          const c = window.__carcass;
          await c.ready;
          return { film: c.film(), live: c.info() };
        });
        return { film, live, gpu: await readGraphics(browser, page) };
      }, active);
    } catch (e) {
      if (active.aborted) throw active.reason;
      throw new RendererLost(`Capture page startup failed: ${e.message}${problems.length ? `\n${problems.join('\n')}` : ''}`, { cause: e });
    }
    const { film, live, gpu } = info;
    need(sameBuild(live, identity), 'Chrome did not load the approved picture identity.');
    need(film.frameCount === spec.filmFrames && film.fps === spec.rate && live.fps === spec.rate,
      `The live picture has ${film.frameCount} frames at ${film.fps} fps, not the required timeline.`);
    if (problems.length) throw new RendererLost(`The capture page reported: ${problems.join('\n')}`);
    verifyDesktopGraphics(gpu, gate, spec.rehearsal);
    timing = coldFrameTracker(film.shots, onCold);
    return info;
  }

  try {
    const origin = await s.bound;
    if (signal.aborted) throw signal.reason;
    const args = spec.rehearsal ? FLAGS : desktopHardwareFlags(gate.backend);
    // BrowserServer exposes the real child PID and guarantees process-tree
    // teardown; only its loopback endpoint and the built site are used.
    try {
      chromeServer = await chromium.launchServer({ executablePath, headless: spec.rehearsal, args, host: '127.0.0.1', timeout: 45000,
        handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false });
    } catch (e) {
      throw new BrowserStartError(`Chrome launch failed: ${e.message}`, { cause: e });
    }
    chromeServer.once('close', (code, why) => lost(`Chrome process exited (${why ?? code}).`));
    say(`capture: browser pid=${chromeServer.process().pid} backend=${gate.backend}`);
    try { browser = await bounded('Chrome connection', 45000, () => chromium.connect(chromeServer.wsEndpoint(), { timeout: 45000 })); }
    catch (e) { throw new BrowserStartError(`Chrome connection failed: ${e.message}`, { cause: e }); }
    browser.once('disconnected', () => lost('Chrome browser disconnected.'));
    const version = browser.version();
    if (version !== gate.chrome.version) throw new BrowserChangedError(`Chrome version ${version} differs from gate version ${gate.chrome.version}. Run the gate again.`);
    let initial;
    try { initial = await freshPage(origin); }
    catch (e) {
      if (!(e instanceof RendererLost)) throw e;
      throw new BrowserStartError(`Chrome could not open the capture page: ${e.message}`, { cause: e });
    }
    const { film, gpu } = initial;
    const renderer = { built: identity, browser: version, machine: os.hostname() };
    return { film, renderer, gpu, close, freshPage: () => freshPage(origin),
      get browserAlive() { return !browserActive.aborted && browser.isConnected(); }, get signal() { return active; }, draw: async (frame) => {
      const token = `${process.pid}-${++count}`;
      const raw = new Promise((resolve) => s.waiting.set(token, resolve));
      const phase = timing.begin(frame), started = performance.now();
      const stopPulse = coldHeartbeat(phase, started, 'CAPTURE: HEARTBEAT', say);
      let ok = false;
      try {
        const data = await bounded(`Frame ${frame}`, phase.cold ? COLD_FRAME_MS : WARM_FRAME_MS, async () => {
          const size = await page.evaluate(async ({ frame, format, tier, url, loss }) => {
            const c = window.__carcass;
            const healthy = () => {
              const gl = document.querySelector('canvas')?.getContext('webgl2');
              if (window.__desktopContextLost || !gl || gl.isContextLost()) throw new Error(loss);
            };
            healthy();
            c.setFormat(format);
            c.setDiagnostic(null, null);
            c.setLens(null, null);
            c.setHold(0);
            await c.renderFilmFrame(frame, tier);
            healthy();
            const size = await c.grab(url);
            healthy();
            return size;
          }, { frame, format: spec.format, tier: spec.tier, url: `${origin}/frame/${token}`, loss: CONTEXT_LOST });
          const bytes = await raw;
          if (!bytes) throw new RendererLost(`Raw readback for frame ${frame} was cancelled.`);
          assertRawFrame(bytes, size, spec, { frame, format: spec.format, tier: spec.tier });
          need(!problems.length, `The page reported at frame ${frame}: ${problems.join(' | ')}`);
          return bytes;
        }, active);
        ok = true;
        return data;
      } catch (e) {
        if (active.aborted) throw active.reason;
        if (e instanceof RendererLost) throw e;
        if (String(e.message).includes(CONTEXT_LOST) || /target.*closed|page.*crash|browser.*disconnected|execution context.*destroyed/i.test(e.message)) {
          throw new RendererLost(`Renderer was lost at frame ${frame}: ${e.message}`, { cause: e });
        }
        throw new Error(`Draw failed at film frame ${frame}: ${e.message}`, { cause: e });
      } finally {
        stopPulse();
        timing.finish(phase, (performance.now() - started) / 1000, ok);
        s.waiting.delete(token);
      }
    } };
  } catch (e) {
    const error = signal.aborted ? signal.reason : e;
    try { await close(); }
    catch (cleanup) { throw new Error(`Could not clean up the renderer after ${singleLine(error)}: ${singleLine(cleanup)}`, { cause: cleanup }); }
    throw error;
  }
}
