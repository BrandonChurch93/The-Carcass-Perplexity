import { describe, expect, it } from 'vitest';
import { PRINT_FINISH_GLSL, PRINT_TONE_GLSL, printGrainParams, printHalationGain, printShoulderParams, printSplitParams, printToeAmount } from '../src/core/post';
import { neutralLook } from '../src/core/stage';

// These scalar GLSL functions also use valid JavaScript arithmetic after type and intrinsic substitution.
function scalar(name: string): (...args: number[]) => number {
  const fn = (PRINT_TONE_GLSL + PRINT_FINISH_GLSL).match(new RegExp(`^float ${name}\\(([^)]*)\\) \\{([\\s\\S]*?)^\\}`, 'm'));
  if (!fn) throw new Error(`Missing shader function ${name}`);
  const parameters = fn[1]!.split(', ').map((value) => value.replace(/^float /, ''));
  const body = fn[2]!.replace(/\bconst float /g, 'const ').replace(/\bfloat /g, 'let ').replace(/\b(max|min)\(/g, 'Math.$1(');
  const smoothstep = (low: number, high: number, value: number) => {
    const t = Math.min(1, Math.max(0, (value - low) / (high - low)));
    return t * t * (3 - 2 * t);
  };
  const inversesqrt = (value: number) => 1 / Math.sqrt(value);
  const evaluate = new Function('smoothstep', 'inversesqrt', ...parameters, body);
  return (...args) => evaluate(smoothstep, inversesqrt, ...args) as number;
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

describe('optional print finishing', () => {
  it('keeps the black and white ends out of the split tone and separates the two bands', () => {
    const look = neutralLook();
    expect(look).not.toHaveProperty('printSplitTone');
    expect(look).not.toHaveProperty('printVignette');
    expect(look).not.toHaveProperty('printGrain');
    const shadows = scalar('printShadowWeight');
    const highlights = scalar('printHighlightWeight');
    expect(shadows(0)).toBe(0);
    expect(shadows(0.16)).toBe(1);
    expect(shadows(0.65)).toBe(0);
    expect(highlights(0.25)).toBe(0);
    expect(highlights(0.8)).toBe(1);
    expect(highlights(1)).toBe(0);
    expect(printSplitParams([[0, 0, 0], [0, 0, 0]])).toBeUndefined();
    expect(printSplitParams([[NaN, 0, 0], [0, Infinity, 0]])).toBeUndefined();
    expect(printSplitParams([[0, -0.43, 0.1], [0.44, 0, NaN]])).toEqual([[0, -0.32, 0.1], [0.32, 0, 0]]);
  });

  it('sets the specified corner loss with no step or central flat region', () => {
    const transmission = scalar('printFalloff');
    for (const loss of [0.08, 0.18, 0.6]) {
      expect(transmission(0, loss)).toBe(1);
      expect(transmission(1, loss)).toBeCloseTo(1 - loss, 12);
      for (let i = 1; i <= 32; i++) expect(transmission(i / 32, loss)).toBeLessThan(transmission((i - 1) / 32, loss));
    }
  });

  it('suppresses the new grain at black and clipped white but keeps it through midtones', () => {
    const envelope = scalar('printGrainEnvelope');
    expect(envelope(0.01)).toBe(0);
    expect(envelope(0.22)).toBeGreaterThan(envelope(0.04));
    expect(envelope(0.38)).toBe(1);
    expect(envelope(0.71)).toBeGreaterThan(envelope(0.92));
    expect(envelope(1)).toBe(0);
    expect(printGrainParams([0])).toBeUndefined();
    expect(printGrainParams([0.012])).toEqual([0.012, 1.5]);
    expect(printGrainParams([1, 0.001])).toEqual([0.06, 1]);
  });
});

describe('optional print halation', () => {
  it('rejects a negative or absent signal, yields a bounded warm surround, and never adds to the bright core', () => {
    const scatter = scalar('printHalationScatter');
    expect(scatter(0.1, -8)).toBe(0);
    expect(scatter(0.1, 0)).toBe(0);
    expect(scatter(0.2, 2)).toBeCloseTo(0.4, 12);
    expect(scatter(0.6, 2)).toBeLessThan(scatter(0.2, 2));
    expect(scatter(0.6, 2)).toBeGreaterThan(scatter(0.8, 2));
    expect(scatter(1.25, 2)).toBe(0);
    expect(scatter(2, 2)).toBe(0);
    expect(scatter(0.1, 2048)).toBeLessThan(0.5);
    expect(printHalationGain(undefined)).toBe(0);
    expect(printHalationGain(NaN)).toBe(0);
    expect(printHalationGain(-0.1)).toBe(0);
    expect(printHalationGain(0.04)).toBe(0.04);
    expect(printHalationGain(0.99)).toBe(0.18);
  });
});
