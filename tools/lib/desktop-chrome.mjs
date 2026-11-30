import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { findChrome } from '../render-local.mjs';
import { LOCAL_FLAGS } from './film-core.mjs';

// Long shader compiles should be bounded by the desktop tools, not Chrome's
// internal watchdog; this does not change Windows' own GPU recovery timeout.
export const desktopHardwareFlags = (backend) => [...LOCAL_FLAGS, '--disable-gpu-watchdog', '--use-gl=angle', `--use-angle=${backend}`];

export function checkInstalledChrome(selection, rehearsal, allowed, { env = process.env, platform = process.platform } = {}) {
  if (rehearsal || allowed) return;
  const standardInstall = platform === 'win32' && typeof selection.path === 'string' &&
    [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean).some((base) =>
      path.win32.normalize(selection.path).toLowerCase() === path.win32.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe').toLowerCase());
  if (selection.source === 'installed' || standardInstall) {
    throw new Error('installed Chrome is self-updating; use a pinned or explicitly selected stable Chrome, or an order with --allow-installed-chrome.');
  }
}

async function realChrome(file, optional = false) {
  const absolute = path.resolve(file);
  try {
    const real = await fs.realpath(absolute);
    if (!(await fs.stat(real)).isFile()) throw new Error('not a file');
    return real;
  } catch (error) {
    if (optional) return null;
    throw new Error(`Cannot use Chrome at ${absolute}: ${error.message}`);
  }
}

// An explicit override wins or fails; never silently use another browser.
// The Playwright revision is local and deliberately not downloaded here.
export async function resolveChrome({ env = process.env, pinnedPath = () => chromium.executablePath(), installedPath = () => findChrome({ env }) } = {}) {
  if (env.CARCASS_BROWSER !== undefined) {
    if (!env.CARCASS_BROWSER) throw new Error('CARCASS_BROWSER was supplied but is empty.');
    return { path: await realChrome(env.CARCASS_BROWSER), source: 'env' };
  }
  let pinned;
  try { pinned = pinnedPath(); } catch { /* pinned executable path is not available on this host */ }
  if (pinned) {
    const real = await realChrome(pinned, true);
    if (real) return { path: real, source: 'pinned' };
  }
  return { path: await realChrome(installedPath()), source: 'installed' };
}
