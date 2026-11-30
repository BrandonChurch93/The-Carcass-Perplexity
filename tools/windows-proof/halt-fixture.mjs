// Hosted-only test of the real capture's pre-render HALT check.
// Synthetic gate evidence is isolated and can never be consumed by r8.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

assert.equal(process.platform, 'win32');
assert.equal(process.env.GITHUB_ACTIONS, 'true');
const evidence = path.resolve(process.argv[2]);
const moduleAt = (name) => pathToFileURL(path.resolve(name)).href;
const { runCapture } = await import(moduleAt('tools/desktop-capture.mjs'));
const { GATE, PRODUCTION } = await import(moduleAt('tools/lib/desktop-proof.mjs'));
const bytes = fs.readFileSync('handoff/desktop/manifest.json');
const manifest = JSON.parse(bytes);
assert.equal(manifest.identity.engine, '4c711b8d6f06f3f4');
assert.equal(fs.existsSync('out/work/desktop/HALT'), true);
const gate = {
  schema: GATE, verdict: 'PASS', backend: 'd3d11', rehearsal: false,
  manifestSha256: createHash('sha256').update(bytes).digest('hex'),
  identity: manifest.identity,
  chrome: { path: process.execPath, sha256: 'a'.repeat(64), version: '147.0.7727.15', source: 'pinned' },
  gpu: { renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 5080 (0x00002C02) Direct3D11 vs_5_0 ps_5_0, D3D11)', webgl: 'enabled',
    captureWebgl2: true, devices: [] },
  speed: { secondsPerFrame: 2, framesTimed: 3, estimateHours: 2 * PRODUCTION.frameCount / 3600, filmFrames: PRODUCTION.frameCount },
  fixtureOnly: 'Synthetic gate solely for testing the real HALT check; not measured speed or GPU evidence.',
};
const file = path.join(evidence, 'synthetic-halt-gate.json');
const destination = path.join(evidence, 'must-not-exist');
fs.writeFileSync(file, JSON.stringify(gate, null, 2) + '\n');
const deny = () => { throw new Error('FIXTURE: must refuse before this stage'); };
const expected = 'halted: out/work/desktop/HALT is present';
await assert.rejects(runCapture({ gate: file, dir: destination, rehearsal: false },
  { checkOrder: deny, openRenderer: deny, prepareSite: deny, resolveExecutable: deny }), { message: expected });
assert.equal(fs.existsSync(destination), false);
console.log('HALT NATIVE: ' + expected + '; no output directory, order fetch, or renderer start');
