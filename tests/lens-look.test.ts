import { describe, expect, it } from 'vitest';
import { discCoverage, discOnset, discVisibility, FINE_GATE, FINE_SPACING } from '../src/core/focus';
import { LENS_CORE_KERNEL, opticalBloomMask, opticalBloomProfile, opticalBloomSettings, opticalHalationSource } from '../src/core/post';

describe('the optional lens scatter', () => {
  it('does not switch on with absent, zero or invalid gain', () => {
    for (const option of [undefined, [0, 0.7] as [number, number], [-0.1, 0.7] as [number, number], [NaN, 0.7] as [number, number]]) {
      expect(opticalBloomSettings(option)).toBeNull();
    }
    expect(opticalBloomSettings([0.08, 0.8])).toEqual({ gain: 0.08, threshold: 0.8, skirt: 0.18 });
    expect(opticalBloomSettings([10, 0, 1])).toEqual({ gain: 0.18, threshold: 0.05, skirt: 0.4 });
  });

  it('keeps diffuse whites below threshold and lets isolated light through without clipping or chasing fireflies', () => {
    const threshold = 0.75;
    for (const y of [0, 0.18, 0.5, threshold]) expect(opticalBloomMask(y, threshold)).toBe(0);
    expect(opticalBloomMask(threshold + 0.0001, threshold)).toBeLessThan(1e-9);
    expect(opticalBloomMask(1, threshold)).toBeGreaterThan(0);
    const scatter = (y: number): number => y * opticalBloomMask(y, threshold);
    expect(scatter(10)).toBeGreaterThan(scatter(5));
    expect(scatter(1e6)).toBeLessThan(6);
  });

  it('has a centered, normalized tight kernel and limits broad support to a minority of the scatter', () => {
    expect(LENS_CORE_KERNEL.reduce((a, b) => a + b)).toBe(1);
    expect(LENS_CORE_KERNEL.reduce((a, w, i) => a + (i - 2) * w, 0)).toBe(0);
    expect(LENS_CORE_KERNEL.reduce((a, w, i) => a + (i - 2) ** 2 * w, 0)).toBe(1);
    for (const height of [540, 1080, 2160]) {
      const profile = opticalBloomProfile(0.18, height);
      expect(profile.reduce((a, b) => a + b)).toBeCloseTo(1, 12);
      expect(profile[0]).toBeGreaterThanOrEqual(0.82);
      expect(profile.some((w, i) => i > 0 && w > 0)).toBe(true);
      expect(opticalBloomProfile(0, height)).toEqual([1, 0, 0, 0]);
    }
    expect(opticalBloomProfile(0.18, 540)[3]).toBe(0);
    expect(opticalBloomProfile(0.18, 2160)[3]).toBeGreaterThan(0);
  });

  it('keeps the film return empty below the bright-source floor and fades into its bounded tail', () => {
    expect(opticalHalationSource(1.25)).toBe(0);
    expect(opticalHalationSource(1.251)).toBeLessThan(1e-7);
    expect(opticalHalationSource(2)).toBeCloseTo(0.75 / (1 + 0.25 * 0.75), 12);
    expect(opticalHalationSource(8)).toBeGreaterThan(opticalHalationSource(3));
    expect(opticalHalationSource(1e6)).toBeLessThan(4);
  });
});

describe('the optional fine focus discs', () => {
  it('fills the interval where widely spaced taps used to switch in as a step', () => {
    const ramp = (r: number): number => discOnset(r, FINE_SPACING[0], FINE_GATE[0]);
    expect(ramp(0.5)).toBe(0);
    expect(ramp(2.6)).toBeGreaterThan(0.2);
    expect(ramp(2.6)).toBeLessThan(ramp(3.15));
    expect(ramp(3.15)).toBeLessThan(1);
    expect(ramp(4)).toBe(1);
    expect(ramp(2.601) - ramp(2.6)).toBeLessThan(0.002);
  });

  it('gives the disc a continuous rim and blocks far radiance behind the foreground', () => {
    expect(discCoverage(3, 2)).toBe(1);
    expect(discCoverage(3, 3)).toBeCloseTo(0.5, 12);
    expect(discCoverage(3, 4)).toBe(0);
    expect(discVisibility(-2, 10)).toBe(0);
    expect(discVisibility(-2, -2.1)).toBe(1);
    expect(discVisibility(-2, -1.2)).toBeCloseTo(0.5, 12);
    expect(discVisibility(10, -2)).toBe(1);
  });
});
