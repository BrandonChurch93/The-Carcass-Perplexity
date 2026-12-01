// Waits for an order of the Builder on origin/main. It fetches and reads the log only: no file of the
// working tree changes and it writes nothing, so it is safe while a gate or a capture runs.
// An order is a commit whose message starts with READY, CURE, MEND, HALT or FINISH. Every other commit on main
// is a status note of the Builder and is not an order.
// An order counts as open for as long as it is ahead of this checkout. It is closed by checking that very
// commit out, and by nothing else: so an order that was printed but not acted on is printed again by the
// next call, and nothing is remembered in a file that could lose it.
// usage: node tools/desktop-wait.mjs [--minutes 8] [--every 60] [--all]
//   --minutes N  give up after N minutes with a WAIT line (default 8: with one slow fetch of up to 2 minutes
//                a call still ends inside a 10 minute limit)
//   --every S    seconds between two looks (default 60)
//   --all        list every open order, oldest first, and do not wait
// last line: "ORDER: <40 hex> <subject>" for the newest open order, which replaces the older ones,
//            or "WAIT: ..." when there is none, or "WAIT: FAULT ..." when git itself failed.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT } from './lib/paths.mjs';

export const ORDER_WORDS = ['READY', 'CURE', 'MEND', 'HALT', 'FINISH'];
export const isOrder = (subject) => ORDER_WORDS.some((w) => subject === w || subject.startsWith(`${w} `) || subject.startsWith(`${w}:`));
export const parseLog = (text) => String(text ?? '').split(/\r?\n/).filter(Boolean).map((line) => {
  const at = line.indexOf('\t');
  return { hash: line.slice(0, at), subject: line.slice(at + 1) };
});
export const openOrders = (commits) => commits.filter((c) => isOrder(c.subject));

export const DEFAULT_MINUTES = 8;
// A fetch must never start a background repack or maintenance run in a 2 GB clone while a capture runs,
// and git must never stop to ask for a name or a password.
export const GIT_SAFE = ['-c', 'gc.auto=0', '-c', 'maintenance.auto=false'];
const git = (args) => spawnSync('git', [...GIT_SAFE, ...args], { cwd: ROOT, encoding: 'utf8', timeout: 120000, windowsHide: true,
  env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' } });
const clock = () => new Date().toLocaleTimeString('en-GB', { hour12: false });
const one = (text) => String(text ?? '').replace(/[\r\n]+/g, ' ').trim();

function numberOf(argv, flag, fallback) {
  const at = argv.indexOf(flag);
  if (at < 0) return fallback;
  const n = Number(argv[at + 1]);
  if (!Number.isFinite(n) || n < 0) throw new Error(`${flag} takes a number of zero or more.`);
  return n;
}

async function main(argv) {
  const known = ['--minutes', '--every', '--all'];
  for (const a of argv) if (a.startsWith('--') && !known.includes(a)) throw new Error(`Unknown option ${a}. usage: node tools/desktop-wait.mjs [--minutes ${DEFAULT_MINUTES}] [--every 60] [--all]`);
  const minutes = numberOf(argv, '--minutes', DEFAULT_MINUTES);
  const every = Math.max(5, numberOf(argv, '--every', 60));
  const all = argv.includes('--all');
  const until = Date.now() + minutes * 60000;
  let looks = 0, ahead = 0, lastFault = '';
  for (;;) {
    looks++;
    const fetched = git(['fetch', '--quiet', 'origin', 'main']);
    if (fetched.status !== 0) lastFault = one(fetched.stderr || fetched.error?.message || `git fetch ended with ${fetched.status}`);
    else lastFault = '';
    const log = git(['log', '--first-parent', '--reverse', '--format=%H%x09%s', 'HEAD..origin/main']);
    if (log.status !== 0) throw new Error(`git log failed: ${one(log.stderr || log.error?.message)}`);
    const commits = parseLog(log.stdout);
    ahead = commits.length;
    const orders = openOrders(commits);
    if (all) {
      for (const c of orders) console.log(`ORDER: ${c.hash} ${c.subject}`);
      if (!orders.length) console.log(`WAIT: no order is ahead of this checkout (${ahead} commits ahead, looked at ${clock()}${lastFault ? `, the fetch failed: ${lastFault}` : ''})`);
      return;
    }
    if (orders.length) {
      const newest = orders[orders.length - 1];
      if (orders.length > 1) console.log(`NOTE: ${orders.length} orders are ahead of this checkout. The newest replaces the older ones.`);
      if (lastFault) console.log(`NOTE: the last fetch failed (${lastFault}); this order was fetched before.`);
      console.log(`ORDER: ${newest.hash} ${newest.subject}`);
      return;
    }
    if (Date.now() + every * 1000 > until) break;
    await new Promise((resolve) => setTimeout(resolve, every * 1000));
  }
  console.log(`WAIT: no new order on main (looked ${looks} times, last at ${clock()}, ${ahead} commits ahead of this checkout${lastFault ? `, last fetch failed: ${lastFault}` : ''})`);
}

const isMain = Boolean(process.argv[1]) && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  try { await main(process.argv.slice(2)); }
  catch (error) {
    console.log(`WAIT: FAULT ${one(error?.message ?? error)}`);
    process.exitCode = 1;
  }
}
