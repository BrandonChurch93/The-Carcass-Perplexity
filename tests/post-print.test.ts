import { describe, expect, it } from 'vitest';
import { PRINT_TONE_GLSL, printShoulderParams, printToeAmount } from '../src/core/post';
import { neutralLook } from '../src/core/stage';

// These two scalar GLSL functions also use valid JavaScript arithmetic after type and intrinsic substitution.
function scalar(name: string): (...args: number[]) => number {
  const fn = PRINT_TONE_GLSL.match(new RegExp(`^float ${name}\\(([^)]*)\\) \\{([\\s\\S]*?)^\\}`, 'm'));
  if (!fn) throw new Error(`Missing shader function ${name}`);
  const parameters = fn[1]!.split(', ').map((value) => value.replace(/^float /, ''));
  const body = fn[2]!.replace(/\bconst float /g, 'const ').replace(/\bfloat /g, 'let ').replace(/\b(max|min)\(/g, 'Math.$1(');
  return new Function(...parameters, body) as (...args: number[]) => number;
}

const shoulder = scalar('shoulderPeak');
const toe = scalar('printToeLuma');

describe('optional film print tone', () => {
  it('leaves the neutral look off and rejects unsafe optional parameters', () => {
    const look = neutralLook();
    expect(look).not.toHaveProperty('printShoulder');
    expect(look).not.toHaveProperty('printToe');
    expect(look).not.toHaveProperty('halation');
    expect(printShoulderParams([2, 0])).toBeUndefined();
    expect(printShoulderParams([Infinity, 5])).toBeUndefined();
    expect(printShoulderParams([0.001, 100])).toEqual([0.01, 32]);
    expect(printToeAmount(NaN)).toBe(0);
    expect(printToeAmount(-9)).toBe(-0.45);
    expect(printToeAmount(9)).toBe(0.6);
  });

  it('preserves middle exposure and meets its non-clipping shoulder with a unit slope', () => {
    const start = 1.6, headroom = 2.2, dt = 0.00001;
    expect(shoulder(0, start, headroom)).toBe(0);
    expect(shoulder(0.18, start, headroom)).toBe(0.18);
    expect(shoulder(start, start, headroom)).toBe(start);
    expect((shoulder(start + dt, start, headroom) - start) / dt).toBeCloseTo(1, 4);
    for (let p = 2; p <= 65536; p *= 2) {
      expect(shoulder(p * 2, start, headroom)).toBeGreaterThan(shoulder(p, start, headroom));
      expect(shoulder(p, start, headroom)).toBeLessThan(start + headroom);
    }
    expect(shoulder(0.95, 0.96, 0.04)).toBe(0.95);
    expect(shoulder(1.0815, 0.96, 0.04)).toBeLessThan(0.995);
  });

  it('anchors black, retains near-black differences and joins grading without a slope change', () => {
    const join = 0.28, dt = 0.00001;
    for (const contrast of [0.85, 1, 1.1, 1.2]) {
      for (const amount of [-0.45, -0.15, 0.35, 0.6]) {
        expect(toe(0, contrast, amount)).toBe(0);
        expect(toe(dt, contrast, amount) / dt).toBeCloseTo(1 - amount, 3);
        expect((toe(join, contrast, amount) - toe(join - dt, contrast, amount)) / dt).toBeCloseTo(contrast, 3);
        expect(toe(0.58, contrast, amount)).toBe((0.58 - 0.5) * contrast + 0.5);
        for (let i = 1; i <= 128; i++) {
          expect(toe(join * i / 128, contrast, amount)).toBeGreaterThan(toe(join * (i - 1) / 128, contrast, amount));
        }
      }
    }
    expect(toe(0.02, 1.1, -0.15)).toBeGreaterThan(0.02);
    expect(toe(0.02, 1, 0.35)).toBeLessThan(0.02);
  });
});
