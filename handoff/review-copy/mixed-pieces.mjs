import path from 'node:path';
import { assertRecord, INVENTORY, REPORT, RUN } from '../../tools/lib/desktop-proof.mjs';
import { assertPlainDirectory, exactMendSpan, HASH, MEND_INVENTORY, mendInventoryText, readPlain,
  sameMend, selectMendPieces, validateBasePieces } from '../../tools/lib/desktop-mend.mjs';

const need = (ok, why) => { if (!ok) throw new Error(why); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Paths and piece indexes come from the checked lists, never from a report option.
export function mixedPieces({ base, list, oldDir, newDir, commit, manifestSha256, gateReportSha256,
  spec = { rehearsal: false, width: 3840, height: 2160, format: 'uhd', tier: 'final', rate: 60, frames: 11861 } }) {
  const old = assertPlainDirectory(oldDir), fresh = assertPlainDirectory(newDir);
  need(old !== fresh && path.dirname(old) === path.dirname(fresh), 'Old and new capture roots must be distinct siblings.');
  assertPlainDirectory(path.join(old, 'chunks'));
  assertPlainDirectory(path.join(fresh, 'chunks'));
  const rows = validateBasePieces(base, null, spec), planned = selectMendPieces(list, rows);
  const read = (name) => JSON.parse(readPlain(path.join(fresh, name)));
  const report = read('capture-report.json'), inventory = read('inventory.json'), run = read('capture-run.json');
  const frames = exactMendSpan(report.chunks, planned);
  need(report.schema === REPORT && inventory.schema === INVENTORY && run.schema === RUN &&
    report.verdict === 'COMPLETE' && report.chunksTotal === planned.length && report.framesTotal === frames &&
    HASH.test(report.captureKey) && [inventory, run].every((x) => x.captureKey === report.captureKey),
  'The MEND capture does not have a complete matching report, inventory and run receipt.');
  need(same(report.spec, inventory.spec) && same(report.spec, run.spec) &&
    ['rehearsal', 'width', 'height', 'format', 'tier', 'rate'].every((k) => report.spec[k] === spec[k]) &&
    report.spec.filmFrames === spec.frames && report.spec.framesTotal === frames &&
    report.spec.first === planned[0].first && report.spec.last === planned.at(-1).last &&
    report.backend === (spec.rehearsal ? 'swiftshader' : 'vulkan') &&
    [report, inventory, run].every((x) => sameMend(x.mend, list) && x.identity?.commit === commit) &&
    [report.gate, inventory.gate, run.currentGate].every((g) => g?.manifestSha256 === manifestSha256 &&
      g.reportSha256 === gateReportSha256 && g.commit === commit),
  'The MEND capture belongs to another list, checkout, format or gate.');
  exactMendSpan(inventory.chunks, planned);
  exactMendSpan(run.plan?.map((c) => ({ ...c, frames: c.last - c.first + 1 })), planned);
  need(same(inventory.chunks, report.chunks), 'The MEND inventory and final chunk proofs differ.');
  const replacements = new Map();
  for (const [i, record] of report.chunks.entries()) {
    const expected = planned[i];
    assertRecord(record, expected, report.spec);
    need(record.file === expected.file && record.gateCommit === commit &&
      record.gateManifestSha256 === manifestSha256 && record.gateReportSha256 === gateReportSha256,
    `MEND piece ${record.index} was not proved by the exact authorizing gate.`);
    const sidecar = read(`${record.file}.json`);
    need(sidecar.desktopEncodingKey === report.captureKey && sidecar.kind === 'chunk' && sidecar.what === 'film' &&
      sidecar.name === path.posix.basename(record.file, '.mp4') &&
      ['first', 'last', 'frames'].every((k) => sidecar[k] === record[k]) &&
      ['format', 'tier', 'rate'].every((k) => sidecar[k] === spec[k]) &&
      same(sidecar.built?.units, report.identity.units) && sidecar.engine === report.identity.engine &&
      sidecar.built?.engine === report.identity.engine && sidecar.browser === report.chrome?.version,
    `MEND piece ${record.index} is missing the matching stock sidecar.`);
    replacements.set(record.index, record);
  }
  const text = mendInventoryText(report.chunks);
  need(readPlain(path.join(fresh, MEND_INVENTORY)).equals(Buffer.from(text)), 'The MEND text inventory differs from the piece proofs.');
  return {
    ready: rows.map((row) => {
      const replacement = replacements.get(row.index);
      const c = replacement ?? row;
      return { ...c, absolute: path.join(replacement ? fresh : old, c.file) };
    }),
    text,
  };
}
