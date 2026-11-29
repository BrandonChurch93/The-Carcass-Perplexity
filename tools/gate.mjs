import path from 'node:path';
import { ROOT, rel, args, config, utc, writeJson } from './lib/paths.mjs';
import { isMain, one, relPath } from './lib/img.mjs';
import { REGISTRY } from './checks/index.mjs';
import { exec } from './checks/commands.mjs';
import { unitList } from './lib/standins-core.mjs';
import { planD6Report } from './checks/d6-gate.mjs';

export { REGISTRY };

export const USAGE = 'usage: npm run gate -- --phase N [--only G3,G9] [--unit ID ...] [--json] [--freeze-proof PATH --freeze-proof-sha256 HEX for D6]';

export function inPhase(check, phase) {
  return check.phases ? check.phases.includes(phase) : check.phase <= phase;
}

export function parseOnly(value) {
  if (value === undefined || value === null || value === true) return null;
  const list = (Array.isArray(value) ? value : [value]).flatMap((v) => String(v).split(',')).map((s) => s.trim().toUpperCase()).filter(Boolean);
  return list.length ? list : null;
}

export function selectChecks(registry, phase, only = null) {
  const ofPhase = registry.filter((c) => inPhase(c, phase));
  if (!only) return ofPhase;
  for (const id of only) {
    if (!registry.some((c) => c.id === id)) throw new Error(`no check ${id}`);
    if (!ofPhase.some((c) => c.id === id)) throw new Error(`${id} is not a check of phase ${phase}`);
  }
  return ofPhase.filter((c) => only.includes(c.id));
}

async function runOne(check, ctx) {
  const base = { id: check.id, title: check.title, kind: check.kind, phase: check.phase, advisory: Boolean(check.advisory) };
  if (typeof check.run !== 'function') return { ...base, status: 'not built', ok: false, lines: [], skipped: [], seconds: 0 };
  const t0 = Date.now();
  let r;
  try {
    r = await check.run(ctx);
  } catch (e) {
    r = { ok: false, lines: [`The check stopped with an error: ${String(e.message).split('\n')[0]}`], skipped: [] };
  }
  const ok = r.ok === true;
  return { ...base, status: ok ? 'pass' : 'fail', ok, lines: r.lines ?? [], skipped: r.skipped ?? [], seconds: Number(((Date.now() - t0) / 1000).toFixed(1)) };
}

export const counts = (r) => r.status === 'not built' || (r.status === 'fail' && !r.advisory);

function snapshotProof(input) {
  const { file, digest } = input ?? {};
  // An array is invalid as proof input, but retain its path strings for report
  // protection. Never pass a caller-owned object through to the D6 check.
  return Object.freeze({
    file: typeof file === 'string' ? file :
      Array.isArray(file) ? Object.freeze(file.filter((p) => typeof p === 'string')) : null,
    digest: typeof digest === 'string' ? digest : null,
  });
}

export async function runGate({ phase, only = null, units = [], renderer = null, registry = REGISTRY, root = ROOT, dir = null, run = exec, cfg = config(), onResult = null, freezeProof = null }) {
  if (!Number.isInteger(phase) || phase < 0) throw new Error(USAGE);
  const picked = selectChecks(registry, phase, only);
  const withD6 = picked.some(({ id }) => id === 'D6');
  const proofInput = withD6 ? snapshotProof(freezeProof) : null;
  let file = path.join(dir ?? rel('out', 'work', 'gate'), only ? `phase-${phase}-only.json` : `phase-${phase}.json`);
  let publishD6, blocked;
  const suppressed = (e) => `D6 gate report suppressed: ${String(e.message).split('\n')[0]}`;
  if (withD6) {
    try { publishD6 = planD6Report(root, file, proofInput); }
    catch (e) { blocked = suppressed(e); }
  }
  let loaded = renderer;
  let opened = false;
  const ctx = {
    phase,
    units,
    root,
    config: cfg,
    exec: run,
    renderer: async () => {
      if (!loaded) {
        loaded = await import('./lib/render.mjs');
        opened = true;
      }
      return loaded;
    }
  };
  const results = [];
  try {
    for (const check of picked) {
      const checked = check.id === 'D6' && blocked ? { ...check, run: () => ({ ok: false, lines: [blocked] }) } : check;
      const r = await runOne(checked, check.id === 'D6' ? { ...ctx, freezeProof: proofInput } : ctx);
      results.push(r);
      if (onResult && !withD6) onResult(r);
    }
  } finally {
    if (opened) await loaded.closeRenderer().catch(() => {});
  }
  const at = utc();
  const output = () => {
    const failed = results.filter(counts).map((r) => r.id);
    return { phase, at, only, ok: failed.length === 0, failed, results };
  };
  if (!withD6) writeJson(file, output());
  else if (blocked) file = null;
  else {
    try { publishD6(output()); }
    catch (e) {
      const result = results.find((r) => r.id === 'D6');
      Object.assign(result, { status: 'fail', ok: false, advisory: false, lines: [suppressed(e), ...(result.ok ? [] : result.lines)], skipped: [] });
      file = null;
    }
  }
  const out = output();
  if (onResult && withD6) results.forEach((r) => onResult({ ...r, lines: [...r.lines], skipped: [...r.skipped] }));
  return { ...out, file };
}

export function resultLines(r) {
  const word = r.status === 'pass' ? 'pass' : r.status === 'fail' ? 'FAIL' : 'not built';
  const note = r.status === 'fail' && r.advisory ? ' (a sound check: an open item, it does not fail the gate)' : '';
  const out = [`${r.id} ${word}  ${r.title}${note}`];
  if (r.status === 'fail') out.push(...r.lines.map((l) => `    ${l}`));
  out.push(...r.skipped.map((l) => `    not checked: ${l}`));
  return out;
}

export function summaryLine(result) {
  const n = result.results.length;
  const passed = result.results.filter((r) => r.status === 'pass').length;
  const missing = result.results.filter((r) => r.status === 'not built').length;
  const open = result.results.filter((r) => r.status === 'fail' && r.advisory).length;
  const red = n - passed - missing - open;
  const parts = [`${passed} of ${n} passed`, `${red} failed`, `${missing} not built`];
  if (open) parts.push(`${open} sound ${open === 1 ? 'check' : 'checks'} open`);
  return `gate phase ${result.phase}${result.only ? ` (only ${result.only.join(', ')})` : ''}: ${result.ok ? 'pass' : 'FAIL'}. ${parts.join(', ')}.`;
}

export async function gateCommand(a, deps = {}) {
  const print = deps.print ?? ((l) => console.log(l));
  const phase = Number(one(a.phase, NaN));
  if (!Number.isInteger(phase) || phase < 0) {
    print(USAGE);
    return { code: 1, result: null };
  }
  const json = Boolean(a.json);
  let result;
  try {
    result = await runGate({
      ...deps,
      phase,
      only: parseOnly(a.only),
      units: unitList(a.unit),
      freezeProof: { file: a['freeze-proof'], digest: a['freeze-proof-sha256'] },
      onResult: json ? null : (r) => resultLines(r).forEach(print)
    });
  } catch (e) {
    print(`gate: ${e.message}`);
    return { code: 1, result: null };
  }
  if (json) print(JSON.stringify(result, null, 2));
  else {
    print(summaryLine(result));
    print(result.file ? `gate: ${relPath(result.file)}` : 'gate: report not written');
  }
  return { code: result.ok ? 0 : 1, result };
}

if (isMain(import.meta)) {
  gateCommand(args()).then(({ code }) => process.exit(code));
}
