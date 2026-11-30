// @ts-nocheck
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';

const tool = (name) => import(new URL(`../tools/${name}.mjs`, import.meta.url).href);
const wait = await tool('desktop-wait');
const identity = await tool('desktop-identity');
const hash = await tool('lib/hash');
const { rel } = await tool('lib/paths');

describe('the orders the desktop waits for', () => {
  it('takes only commits that start with an order word', () => {
    expect(wait.isOrder('READY: gate and capture tools')).toBe(true);
    expect(wait.isOrder('READY 2 the tools again')).toBe(true);
    expect(wait.isOrder('CURE: thresholds for frame 4218')).toBe(true);
    expect(wait.isOrder('HALT')).toBe(true);
    expect(wait.isOrder('FINISH: join, captions, sound')).toBe(true);
    expect(wait.isOrder('READYING the tools')).toBe(false);
    expect(wait.isOrder('Status 325: Preview 12')).toBe(false);
    expect(wait.isOrder('ready: lower case is a note')).toBe(false);
    expect(wait.isOrder(' READY with a space before it')).toBe(false);
  });

  it('reads the log oldest first and keeps every order that is ahead', () => {
    const commits = wait.parseLog('aaa1111\tStatus 325\r\nbbb2222\tREADY: tools\nccc3333\tCURE 1\twith a tab\n\n');
    expect(commits).toEqual([
      { hash: 'aaa1111', subject: 'Status 325' },
      { hash: 'bbb2222', subject: 'READY: tools' },
      { hash: 'ccc3333', subject: 'CURE 1\twith a tab' },
    ]);
    expect(wait.openOrders(commits).map((c) => c.hash)).toEqual(['bbb2222', 'ccc3333']);
    expect(wait.openOrders(commits.slice(0, 1))).toEqual([]);
  });

  it('one call fits a ten minute limit and git never repacks or asks', () => {
    // Eight minutes of waiting plus one fetch that hangs for its whole 120 s limit is still under ten minutes.
    expect(wait.DEFAULT_MINUTES).toBeLessThanOrEqual(8);
    expect(wait.GIT_SAFE).toEqual(['-c', 'gc.auto=0', '-c', 'maintenance.auto=false']);
  });
});

describe('the identity the desktop checks before it draws', () => {
  const manifest = JSON.parse(fs.readFileSync(rel('handoff', 'desktop', 'manifest.json'), 'utf8'));

  it('the manifest names the picture of this checkout', () => {
    expect(identity.identityFaults(hash.state(), manifest.identity)).toEqual([]);
  });

  it('names every part that differs', () => {
    const now = JSON.parse(JSON.stringify(manifest.identity));
    now.engine = '0000000000000000';
    delete now.units.spine;
    now.units.extra = '1111111111111111';
    const wrong = identity.identityFaults(now, manifest.identity);
    expect(wrong).toHaveLength(3);
    expect(wrong[0]).toContain('engine 0000000000000000');
    expect(wrong.join(' ')).toContain('spine missing');
    expect(wrong.join(' ')).toContain('extra is not in the manifest');
  });
});
