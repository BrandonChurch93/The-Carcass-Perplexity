// @ts-nocheck
import { describe, expect, it } from 'vitest';

const { assertRawFrame } = await import(new URL('../tools/lib/raw-frame.mjs', import.meta.url).href);
const size = { width: 3, height: 2 };
const native = { width: 3840, height: 2160 };
const film = { frame: 7460, loop: null, format: 'uhd', tier: 'final' };
const loop = { frame: null, loop: 0, format: 'preview', tier: 'draft' };
const opaque = (rgb = [0, 0, 0]) => Buffer.from(Array.from({ length: 6 }, () => [...rgb, 255]).flat());
const localized = (...bad: [number, number][]) => {
  const raw = opaque([0, 1, 2]);
  for (const [pixel, alpha] of bad) raw[pixel * 4 + 3] = alpha;
  return raw;
};

describe('raw capture at the Node boundary', () => {
  it.each([
    ['opaque black', () => opaque()],
    ['opaque, varied RGB', () => Buffer.from([0, 1, 2, 255, 255, 64, 0, 255, 3, 2, 1, 255, 10, 20, 30, 255, 0, 0, 0, 255, 255, 255, 255, 255])],
  ])('accepts %s without mutating the payload', (_, make) => {
    const raw = make(), before = Buffer.from(raw);
    expect(() => assertRawFrame(raw, size, size, film)).not.toThrow();
    expect(raw).toEqual(before);
  });

  it.each([
    ['same area, wrong shape', () => opaque(), { width: 2, height: 3 }, size, film, /film frame 7460 \(uhd, final tier\): received dimensions 2 x 3, expected 3 x 2/],
    ['zero reported width', () => Buffer.alloc(0), { width: 0, height: 2 }, size, loop, /loop frame 0 \(preview, draft tier\): received dimensions 0 x 2/],
    ['fractional reported width', () => opaque(), { width: 3.5, height: 2 }, size, film, /received dimensions 3.5 x 2, expected 3 x 2/],
    ['missing reported dimensions', () => opaque(), null, size, film, /received dimensions undefined x undefined/],
    ['invalid configured dimensions', () => Buffer.alloc(0), null, { width: Number.MAX_SAFE_INTEGER, height: 2 }, film, /configured dimensions/],
    ['one byte short', () => opaque().subarray(0, 23), size, size, film, /received 23 bytes, expected 24/],
    ['one byte long', () => Buffer.concat([opaque(), Buffer.alloc(1)]), size, size, film, /received 25 bytes, expected 24/],
    ['full-sized zero readback', () => Buffer.alloc(native.width * native.height * 4), native, native, film, /film frame 7460 \(uhd, final tier\): alpha 0 at pixel 0 \(x=0, y=0, zero-based from bottom-left\), expected 255/],
    ['first of several bad alphas', () => localized([3, 7], [5, 4]), size, size, loop, /loop frame 0 \(preview, draft tier\): alpha 7 at pixel 3 \(x=0, y=1, zero-based from bottom-left\)/],
    ['only the final alpha byte is bad', () => localized([5, 254]), size, size, film, /alpha 254 at pixel 5 \(x=2, y=1, zero-based from bottom-left\)/],
  ])('rejects %s', (_, make, reported, expected, context, error) => {
    expect(() => assertRawFrame(make(), reported, expected, context)).toThrow(error);
  });
});
