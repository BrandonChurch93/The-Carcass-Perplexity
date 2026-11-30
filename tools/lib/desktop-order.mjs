// The start/resume check is deliberately fail-closed and ignores orders-seen.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { setTimeout as pauseFor } from 'node:timers/promises';
import * as desktopWait from '../desktop-wait.mjs';
import { ROOT } from './paths.mjs';

const exec = promisify(execFile);
const runGit = (argv, { root, signal }) => exec('git', argv, {
  cwd: root, timeout: 120000, windowsHide: true, shell: false, signal, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024,
  env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
});
const shortError = (e) => String(e?.stderr?.trim() || e?.message || e).replace(/\s+/g, ' ').slice(0, 1000);
const { parseLog } = desktopWait;
// Current upstream exports openOrders. Older checkouts already expose the
// same filter as newOrders with an empty seen set; do not ship the watcher.
const openOrders = desktopWait.openOrders ?? ((commits) => desktopWait.newOrders(commits, []));
const orderRef = 'refs/carcass/order-check';

export async function checkDesktopOrder({ root = ROOT, signal, say = () => {}, git = runGit, pause = pauseFor } = {}) {
  const run = (argv) => git(['-c', 'gc.auto=0', '-c', 'maintenance.auto=false', ...argv], { root, signal });
  for (let attempt = 1; ; attempt++) {
    // --refmap= keeps this fetch from also moving origin/main, which the watcher
    // may be writing at the same moment.
    try { await run(['fetch', '--quiet', '--no-write-fetch-head', '--refmap=', 'origin', `+refs/heads/main:${orderRef}`]); break; }
    catch (e) {
      signal?.throwIfAborted();
      if (attempt === 3) throw new Error(`order check: fetching origin/main failed 3 times: ${shortError(e)}`, { cause: e });
      say(`order check: fetch attempt ${attempt}/3 failed; retrying in 20 seconds: ${shortError(e)}`);
      await pause(20000, undefined, { signal });
    }
  }
  let stdout;
  try {
    // The watcher or a concurrent fetch of another branch cannot overwrite
    // this dedicated ref through FETCH_HEAD or a remote-tracking refspec.
    ({ stdout } = await run(['log', '--first-parent', '--reverse', '--format=%H%x09%s', `HEAD..${orderRef}`]));
  } catch (e) { throw new Error(`order check: could not read the freshly fetched first-parent log: ${shortError(e)}`, { cause: e }); }
  const orders = openOrders(parseLog(stdout));
  if (orders.length) {
    const list = orders.map(({ hash, subject }) => `${hash.slice(0, 7)} ${subject}`).join('; ');
    throw new Error(`order check: ${list} ahead of this checkout`);
  }
  say('order check: fresh origin/main; no order ahead of this checkout');
}
