// Waits for an order of the Builder on origin/main. It fetches and reads the log only: no file of the
// working tree changes, so it is safe while a gate or a capture runs.
// An order is a commit whose message starts with READY, CURE, HALT or FINISH. Every other commit on main
// is a status note of the Builder and is not an order.
// usage: node tools/desktop-wait.mjs [--minutes 9] [--every 60] [--all]
//   --minutes N  give up after N minutes with a WAIT line (default 9, so one call fits a 10 minute limit)
//   --every S    seconds between two looks (default 60)
//   --all        list every order that is ahead of this checkout, also those reported before, and do not wait
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, rel } from './lib/paths.mjs';

export const ORDER_WORDS = ['READY', 'CURE', 'HALT', 'FINISH'];
export const isOrder = (subject) => ORDER_WORDS.some((w) => subject === w || subject.startsWith(`${w} `) || subject.startsWith(`${w}:`));
export const parseLog = (text) => String(text ?? '').split(/\r?\n/).filter(Boolean).map((line) => {
  const at = line.indexOf('\t');
  return { hash: line.slice(0, at), subject: line.slice(at + 1) };
});
export const newOrders = (commits, seen) => commits.filter((c) => isOrder(c.subject) && !seen.includes(c.hash));

const SEEN = rel('out', 'work', 'desktop', 'orders-seen.json');
const readSeen = () => {
  try {
    const list = JSON.parse(fs.readFileSync(SEEN, 'utf8'));
    return Array.isArray(list) ? list.filter((h) => typeof h === 'string') : [];
  } catch { return []; }
};
const git = (args) => spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', timeout: 120000, windowsHide: true });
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
  for (const a of argv) if (a.startsWith('--') && !known.includes(a)) throw new Error(`Unknown option ${a}. usage: node tools/desktop-wait.mjs [--minutes 9] [--every 60] [--all]`);
  const minutes = numberOf(argv, '--minutes', 9);
  const every = Math.max(5, numberOf(argv, '--every', 60));
  const all = argv.includes('--all');
  const until = Date.now() + minutes * 60000;
  let looks = 0, ahead = 0, lastFault = '';
  for (;;) {
    looks++;
    const fetched = git(['fetch', '--quiet', 'origin', 'main']);
    if (fetched.status !== 0) lastFault = one(fetched.stderr || fetched.error?.message || `git fetch ended with ${fetched.status}`);
    else lastFault = '';
    const log = git(['log', '--reverse', '--format=%H%x09%s', 'HEAD..origin/main']);
    if (log.status !== 0) throw new Error(`git log failed: ${one(log.stderr || log.error?.message)}`);
    const commits = parseLog(log.stdout);
    ahead = commits.length;
    const seen = readSeen();
    const orders = all ? commits.filter((c) => isOrder(c.subject)) : newOrders(commits, seen);
    if (orders.length || all) {
      for (const c of orders) console.log(`ORDER: ${c.hash.slice(0, 7)} ${c.subject}`);
      if (!orders.length) console.log(`WAIT: no order is ahead of this checkout (${ahead} commits ahead, looked at ${clock()})`);
      fs.mkdirSync(path.dirname(SEEN), { recursive: true });
      fs.writeFileSync(SEEN, `${JSON.stringify([...new Set([...seen, ...orders.map((c) => c.hash)])], null, 2)}\n`);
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
