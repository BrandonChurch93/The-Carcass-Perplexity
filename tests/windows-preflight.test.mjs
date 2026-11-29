import assert from 'node:assert/strict';
import test from 'node:test';
import { backendOK, compareRgb, signalAboveBlack } from '../tools/windows-preflight.mjs';

test('the Windows gate requires an actual RTX hardware renderer and the explicit backend', () => {
  const base = { webgl: 'enabled', captureWebgl2: true, renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 5080 Direct3D11 vs_5_0, D3D11)' };
  assert.equal(backendOK(base, 'd3d11'), true);
  assert.equal(backendOK(base, 'vulkan'), false);
  assert.equal(backendOK({ ...base, renderer: 'ANGLE (NVIDIA, Vulkan 1.3 (NVIDIA GeForce RTX 5080))' }, 'vulkan'), true);
  assert.equal(backendOK({ ...base, renderer: `${base.renderer} SwiftShader` }, 'd3d11'), false);
  assert.equal(backendOK({ ...base, renderer: 'ANGLE (Intel, Intel Graphics Direct3D11)' }, 'd3d11'), false);
  assert.equal(backendOK({ ...base, webgl: 'unavailable_software' }, 'd3d11'), false);
  assert.equal(backendOK({ ...base, captureWebgl2: false }, 'd3d11'), false);
  assert.equal(backendOK({ ...base, renderer: base.renderer.replace('5080', '5080 Laptop GPU') }, 'd3d11'), false);
  assert.equal(backendOK({ ...base, renderer: base.renderer.replace('ANGLE', 'Other') }, 'd3d11'), false);
  assert.equal(backendOK({ ...base, renderer: `${base.renderer} D3D11on12` }, 'd3d11'), false);
});

test('a small floor lift or a wholly opaque black raster cannot witness a body', () => {
  assert.equal(signalAboveBlack(Buffer.alloc(9, 0)), 0);
  assert.equal(signalAboveBlack(Buffer.alloc(9, 3)), 0);
  assert.equal(signalAboveBlack(Buffer.from([0, 8, 0, 9, 1, 1, 0, 9, 1])), 2);
});

test('one corrupted tile is not diluted into a whole-frame score', () => {
  const expected = Buffer.alloc(8 * 8 * 3, 12);
  const actual = Buffer.from(expected);
  actual.fill(244, 0, 3);
  const a = compareRgb(actual, expected, 8, 8);
  assert.ok(a.minTilePsnr < a.psnr);
  assert.equal(a.peakCode, 244);
  assert.equal(a.meanSignedCode, (244 - 12) / 64);
  assert.equal(compareRgb(expected, expected, 8, 8).minTilePsnr, 99);
  assert.throws(() => compareRgb(actual.subarray(1), expected, 8, 8), /length/);
});
