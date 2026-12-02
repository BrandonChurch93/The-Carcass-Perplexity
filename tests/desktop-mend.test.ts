// @ts-nocheck
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { captureArgs } from '../tools/desktop-capture.mjs';
import { parseGateArgs } from '../tools/desktop-gate.mjs';
import { readReferencePictures } from '../tools/lib/desktop-gate-evidence.mjs';
import { isOrder } from '../tools/desktop-wait.mjs';
import { assertMendGate, comparisonsInPieces, exactMendSpan, mendInventoryText, mendReferenceBindings,
  parseMendList, pieceFile, readMendReferences, selectMendPieces, validateBasePieces } from '../tools/lib/desktop-mend.mjs';
import { planCutSamples } from '../tools/lib/desktop-samples.mjs';
import { INVENTORY, REPORT, RUN } from '../tools/lib/desktop-proof.mjs';
import { mixedPieces } from '../handoff/review-copy/mixed-pieces.mjs';
import { assertPrivateRepo, publishReview } from '../tools/desktop-mend-review.mjs';

const json = (p, v) => fs.writeFileSync(p, JSON.stringify(v));
const read = (name) => JSON.parse(fs.readFileSync(new URL(name, import.meta.url), 'utf8'));
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const listBytes = (pieces) => JSON.stringify({ schema: 'the-carcass/mend-list/v1', pieces });
const realScope = () => {
  const m = read('../handoff/desktop/manifest.json');
  const rows = validateBasePieces(read('../handoff/review-copy/pieces.json'));
  const list = parseMendList(fs.readFileSync(new URL('../handoff/review-copy/mend.json', import.meta.url)), rows.length);
  return { m, rows, pieces: selectMendPieces(list, rows) };
};
const d = 'd'.repeat(64), g = 'e'.repeat(64), key = 'f'.repeat(64), commit = 'c'.repeat(40);
const temps: string[] = [];
const temp = () => { const t = fs.mkdtempSync(path.join(os.tmpdir(), 'mend-')); temps.push(t); return t; };
afterEach(() => { for (const p of temps.splice(0)) fs.rmSync(p, { recursive: true, force: true }); });

function fixture() {
  const root = temp();
  const oldDir = path.join(root, 'old'), newDir = path.join(root, 'new');
  for (const dir of [oldDir, newDir]) fs.mkdirSync(path.join(dir, 'chunks'), { recursive: true });
  const spec = { rehearsal: true, width: 64, height: 48, format: 'preview', tier: 'draft', rate: 60, frames: 6 };
  const chunks = [0, 1, 2].map((index) => {
    const row = { index, first: index * 2, last: index * 2 + 1, frames: 2 };
    const bytes = Buffer.from(`original piece ${index}`);
    const file = pieceFile(row, spec.format, spec.tier);
    fs.writeFileSync(path.join(oldDir, file), bytes);
    return { ...row, file, bytes: bytes.length, sha256: hash(bytes) };
  });
  const base = { schema: 'the-carcass/review-copy-pieces/v1', frames: 6, chunks };
  const list = parseMendList(listBytes([0, 2]), chunks.length);
  const identity = { engine: 'a'.repeat(16), units: { film: 'b'.repeat(16) }, commit };
  const gate = { manifestSha256: d, reportSha256: g, commit };
  const bits = { captureKey: key, mend: list, identity, backend: 'swiftshader', gate, chrome: { version: '1.2.3.4' },
    spec: { ...spec, first: 0, last: 5, filmFrames: 6, framesTotal: 4 } };
  const replacements = selectMendPieces(list, chunks).map((row) => {
    const newer = Buffer.from(`replacement ${row.index}`);
    fs.writeFileSync(path.join(newDir, row.file), newer);
    json(path.join(newDir, `${row.file}.json`), { ...row, ...spec, frames: row.frames, desktopEncodingKey: key, kind: 'chunk', what: 'film',
      name: path.posix.basename(row.file, '.mp4'), built: identity, engine: identity.engine, browser: bits.chrome.version });
    return { ...row, bytes: newer.length, sha256: hash(newer), ffprobeFrames: row.frames,
      frameSha256: [d, g], seconds: 0, sample: `samples/sample-${row.index}-f${row.first}.jpg`,
      gateCommit: commit, gateManifestSha256: d, gateReportSha256: g };
  });
  const report = { ...bits, schema: REPORT, verdict: 'COMPLETE', chunks: replacements, chunksTotal: 2, framesTotal: 4 };
  const inventory = { ...bits, schema: INVENTORY, chunks: replacements };
  const run = { ...bits, schema: RUN, plan: replacements, currentGate: gate };
  json(path.join(newDir, 'capture-report.json'), report);
  json(path.join(newDir, 'inventory.json'), inventory);
  json(path.join(newDir, 'capture-run.json'), run);
  fs.writeFileSync(path.join(newDir, 'redrawn-pieces.txt'), mendInventoryText(replacements));
  const args = { base, list, oldDir, newDir, commit, manifestSha256: d, gateReportSha256: g, spec };
  return { args, report, inventory, run };
}

describe('one MEND piece list', () => {
  it('binds exact bytes and keeps the original sparse indexes without filling gaps', () => {
    const bytes = listBytes([0, 2]);
    const t = [{ index: 0, first: 0, last: 1, frames: 2 }, { index: 1, first: 2, last: 3, frames: 2 },
      { index: 2, first: 4, last: 5, frames: 2 }];
    const list = parseMendList(bytes, 3);
    expect(list.listSha256).toBe(hash(bytes));
    const pick = selectMendPieces(list, t);
    expect(pick.map((c) => c.index)).toEqual([0, 2]);
    expect(exactMendSpan(pick, pick)).toBe(4);
    expect(() => exactMendSpan(t, pick)).toThrow(/exact piece list/);
    const sample = planCutSamples({ shots: [{ first: 0, last: 5, id: 'one' }],
      manifest: { frames: [{ frame: 2 }] }, first: 0, last: 5, chunks: pick, sparse: true });
    expect([...sample.values()].flat().map((r) => r.frame)).toEqual([0, 5]);
  });

  it.each([[], [2, 1], [1, 1], [3], [-1], ['1'], [0.5]].map((value) => [value]))(
    'refuses an invalid list %j', (indexes) => expect(() => parseMendList(listBytes(indexes), 3)).toThrow(/in-range/));

  it('covers every Heart piece, with four comparison frames in the real MEND list', () => {
    const { m, rows, pieces } = realScope();
    const heart = read('../cut/CUTLIST.json').shots.filter(({ unit }) => unit === 'heart');
    const heartPieces = rows.filter(({ first, last }) => heart.some((shot) => first <= shot.last && last >= shot.first));
    expect(rows).toHaveLength(112);
    expect(pieces).toHaveLength(23);
    expect(pieces.reduce((sum, piece) => sum + piece.frames, 0)).toBe(2467);
    expect(heartPieces).toHaveLength(16);
    expect(pieces).toEqual(expect.arrayContaining(heartPieces));
    expect(comparisonsInPieces(m.frames, pieces).map((row) => row.frame)).toEqual([3120, 4218, 7875, 8172]);
    expect(m.determinismFrames).toContain(4218);
  });

  it('disallows production overrides and routes a true MEND order through the watcher', () => {
    expect(() => captureArgs(['--gate', 'gate', '--mend', '--dir', 'dir', '--mend-list', 'other'])).toThrow(/rehearsal/);
    expect(() => captureArgs(['--gate', 'gate', '--mend', '--dir', 'dir', '--first', '0'])).toThrow(/limited frame span/);
    expect(() => captureArgs(['--gate', 'gate', '--mend'])).toThrow(/requires --dir/);
    expect(() => parseGateArgs(['--backend', 'd3d11', '--mend'])).toThrow(/Vulkan/);
    expect(parseGateArgs(['--backend', 'vulkan', '--mend']).mend).toBe(true);
    expect(isOrder('MEND: partial drawing')).toBe(true);
    expect(isOrder('Status 422: MEND draft')).toBe(false);
  });
});

describe('renewed gate and mixed picture', () => {
  it('binds all four real software receipts and their PNGs to the tracked manifest', async () => {
    const { m, pieces } = realScope();
    const root = fileURLToPath(new URL('../', import.meta.url));
    const chosen = comparisonsInPieces(m.frames, pieces);
    expect(readMendReferences(m, pieces, root).map(({ frame }) => frame)).toEqual(chosen.map(({ frame }) => frame));
    const dir = path.resolve(root, m.referenceDir);
    for (const row of chosen) expect(await readReferencePictures(dir, row)).toHaveLength(4);
  });

  it('rejects the old software reference and a report that did not actually compare the renewed files', () => {
    const files = Object.fromEntries(['a', 'b', 'c', 'whole'].map((n) => [n, { image: n, sha256: d }]));
    const identity = { engine: 'a'.repeat(16), units: { heart: 'b'.repeat(16), film: 'c'.repeat(16) } };
    const shot = { frame: 4, unit: 'heart', shot: 'heart-01', files, referenceRawSha256: d, referencePeakCode: 250 };
    const manifest = { identity, frameCount: 6, referenceBrowser: '1.2.3.4', frames: [shot] };
    const receipt = { ...shot, schema: 'the-carcass/desktop-reference/v1', frameCount: 6, rawSha256: d,
      peakCode: 250, browser: '1.2.3.4', rendererBuilt: identity, built: identity };
    const list = parseMendList(listBytes([0]), 3), pieces = [{ first: 4, last: 5 }];
    expect(() => mendReferenceBindings(manifest, pieces, () => ({ ...receipt, built: { ...identity, units: { heart: 'a'.repeat(16) } } })))
      .toThrow(/renewed final drawing/);
    const [r] = mendReferenceBindings(manifest, pieces, () => receipt);
    const gate = { mend: list, identity: { commit }, backend: 'vulkan', chrome: { source: 'pinned' }, frames: [{ frame: 4 }] };
    expect(() => assertMendGate(gate, list, [r], commit)).toThrow(/did not compare/);
    gate.frames[0].mendReference = r;
    expect(() => assertMendGate(gate, list, [r], commit)).not.toThrow();
  });

  it('joins only the replacements into the original order, and does not alter either drawing', () => {
    const { args } = fixture();
    const { ready, text } = mixedPieces(args);
    expect(ready.map((c) => fs.readFileSync(c.absolute, 'utf8'))).toEqual(['replacement 0', 'original piece 1', 'replacement 2']);
    expect(ready.map((c) => hash(fs.readFileSync(c.absolute)))).toEqual(ready.map((c) => c.sha256));
    expect(fs.readFileSync(path.join(args.oldDir, ready[0].file), 'utf8')).toBe('original piece 0');
    expect(text.trimEnd().split('\n')).toHaveLength(3);
  });

  it('refuses a different gate, incomplete proof, and changed text inventory', () => {
    const { args, report, inventory } = fixture();
    expect(() => mixedPieces({ ...args, gateReportSha256: key })).toThrow(/another list/);
    json(path.join(args.newDir, 'inventory.json'), { ...inventory, chunks: [{ ...inventory.chunks[0], bytes: 1 }, inventory.chunks[1]] });
    expect(() => mixedPieces(args)).toThrow(/proofs differ/);
    json(path.join(args.newDir, 'inventory.json'), inventory);
    json(path.join(args.newDir, `${report.chunks[0].file}.json`), {});
    expect(() => mixedPieces(args)).toThrow(/missing the matching stock sidecar/);
    const other = fixture();
    fs.writeFileSync(path.join(other.args.newDir, 'redrawn-pieces.txt'), 'not the inventory\n');
    expect(() => mixedPieces(other.args)).toThrow(/text inventory differs/);
  });

  it('refuses a linked replacement capture folder', () => {
    const { args } = fixture();
    const alias = path.join(path.dirname(args.newDir), 'alias');
    fs.symlinkSync(args.newDir, alias, process.platform === 'win32' ? 'junction' : 'dir');
    expect(() => mixedPieces({ ...args, newDir: alias })).toThrow(/not a plain directory/i);
  });
});

describe('MEND in the PC Bash helper', () => {
  it.skipIf(process.platform === 'win32')('binds one fresh gate and the fixed third target without touching the legacy override', () => {
    const mock = temp();
    const script = fileURLToPath(new URL('../tools/desktop-pc.sh', import.meta.url));
    const output = execFileSync('bash', ['-c', `
. "$1" || exit 1
F="$2"; W="$F/work"; CARCASS_HALT="$F/HALT"
mkdir -p "$W"
: > "$W/JOURNAL.md"
printf '%s\\n' "$W/capture-vulkan-2" > "$W/capture-dir-vulkan.txt"
mkdir "$W/gate-vulkan-1"
printf '%s\\n' "$W/gate-vulkan-1" > "$W/authorizing-gate.txt"
_carcass_mend_head() { printf '%s\\n' '${commit}'; }
_carcass_start_lock() { mkdir "$W/mock.lock"; }
_carcass_start_unlock() { rmdir "$W/mock.lock"; }
_carcass_free_to_start() { :; }
node() {
 local arg last=''
 for arg; do last="$arg"; done
 case "$1" in
   tools/desktop-gate.mjs) [ "$last" = --mend ] || return 99;
     mkdir "$W/gate-vulkan-2" && printf '{}\\n' > "$W/gate-vulkan-2/report.json" || return 99;
     echo 'GATE: PASS fixture';;
   tools/desktop-capture.mjs) printf '%s\\n' "$@" > "$W/capture-args"; echo 'CAPTURE: COMPLETE chunks=2 frames=4 gate=PASS list=mend';;
   *) return 98;;
 esac
}
carcass_mend write && exit 10
carcass_gate vulkan mend && exit 11
test -f "$W/authorizing-gate.txt" || exit 12
carcass_note "MEND $(_carcass_mend_head): manifest check passed, fixture" || exit 13
carcass_gate vulkan mend || exit 14
carcass_gate vulkan mend && exit 15
carcass_gate vulkan && exit 16
carcass_capture mend 2 && exit 17
carcass_mend intent && carcass_mend write && carcass_mend written || exit 18
carcass_mend written && exit 19
carcass_capture mend 1 && exit 20
carcass_capture && exit 21
touch "$CARCASS_HALT"
carcass_capture mend 2 && exit 22
rm "$CARCASS_HALT"
carcass_capture mend 2 || exit 23
test "$(cat "$W/capture-dir-vulkan.txt")" = "$W/capture-vulkan-2" || exit 24
grep -Fx "$W/capture-vulkan-3" "$W/capture-args" && grep -Fx -- --mend "$W/capture-args"
`, 'mend-shell', script, mock], { encoding: 'utf8' });
    expect(output).toContain('CAPTURE: COMPLETE chunks=2 frames=4 gate=PASS list=mend');
    expect(output).toContain('WRITTEN: RECORDED');
    expect(output).toContain('MEND gate needs its manifest, no HALT and no earlier attempt');
  });
});

describe('private review release', () => {
  const deliver = { master: '/new/The-Carcass-Review-Copy-2-3840x2160-60fps.mp4',
    hd: '/new/The-Carcass-Review-Copy-2-1920x1080-60fps.mp4', masterBytes: 11, hdBytes: 7 };
  const repo = { nameWithOwner: 'BrandonChurch93/The-Carcass-Private', visibility: 'PRIVATE',
    url: 'https://github.com/BrandonChurch93/The-Carcass-Private' };
  const view = { tagName: 'review-copy-2', isDraft: true,
    assets: [{ name: path.basename(deliver.master), size: 11 }, { name: path.basename(deliver.hd), size: 7 }] };

  it('refuses a wrong repo, oversize file, existing tag, existing draft or incomplete draft', async () => {
    expect(() => assertPrivateRepo({ ...repo, visibility: 'PUBLIC' })).toThrow(/visibility/);
    const call = vi.fn();
    await expect(publishReview({ ...deliver, masterBytes: 2147483648 }, { call, fresh: vi.fn() })).rejects.toThrow(/do not fit/);
    expect(call).not.toHaveBeenCalled();
    call.mockResolvedValueOnce(JSON.stringify(repo)).mockResolvedValueOnce('[{"ref":"refs/tags/review-copy-2"}]');
    await expect(publishReview(deliver, { call, fresh: vi.fn() })).rejects.toThrow(/tag already exists/);
    expect(call).toHaveBeenCalledTimes(2);
    call.mockReset().mockResolvedValueOnce(JSON.stringify(repo)).mockResolvedValueOnce('[]')
      .mockResolvedValueOnce('[[{"tag_name":"review-copy-2","draft":true}]]');
    await expect(publishReview(deliver, { call, fresh: vi.fn() })).rejects.toThrow(/release or draft already exists/);
    expect(call).toHaveBeenCalledTimes(3);
    call.mockReset().mockResolvedValueOnce(JSON.stringify(repo)).mockResolvedValueOnce('[]').mockResolvedValueOnce('[[]]')
      .mockResolvedValueOnce('').mockResolvedValueOnce(JSON.stringify({ ...view, assets: [view.assets[0]] }));
    await expect(publishReview(deliver, { call, fresh: vi.fn() })).rejects.toThrow(/both exact asset/);
    expect(call).toHaveBeenCalledTimes(5);
  });

  it('only publishes a confirmed two-asset private draft after another fresh clearance', async () => {
    const fresh = vi.fn();
    const call = vi.fn().mockResolvedValueOnce(JSON.stringify(repo)).mockResolvedValueOnce('[]').mockResolvedValueOnce('[[]]')
      .mockResolvedValueOnce('').mockResolvedValueOnce(JSON.stringify(view)).mockResolvedValueOnce(JSON.stringify(repo)).mockResolvedValueOnce('')
      .mockResolvedValueOnce(JSON.stringify({ ...view, isDraft: false }));
    await publishReview(deliver, { call, fresh });
    expect(fresh).toHaveBeenCalledTimes(2);
    expect(call.mock.calls[3][1]).toEqual(expect.arrayContaining(['review-copy-2', '--draft', deliver.master, deliver.hd]));
    expect(call.mock.calls[6][1]).toEqual(expect.arrayContaining(['edit', 'review-copy-2', '--draft=false']));
  });
});
