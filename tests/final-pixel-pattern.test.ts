import { expect, it } from 'vitest';
import { samplesOf, type FormatId } from '../src/config';
import { renderSamples } from '../src/core/engine';
import { frameSamples } from '../src/core/sampler';

const frames = [7, 1241, 3685, 3686, 3691, 4409, 7234];
const formats: FormatId[] = ['preview', 'hd', 'uhd'];

it('keeps the same centered, stratified pixel sites in lens draw order at final HD and UHD', () => {
  for (const frame of frames) for (const format of ['hd', 'uhd'] as const) {
    const pixels = renderSamples(frame, 'final', format).map(({ px, py }) => [px, py]);
    expect(pixels).toEqual([[1 / 8, 1 / 8], [-3 / 8, -3 / 8], [3 / 8, -1 / 8], [-1 / 8, 3 / 8]]);
    for (const axis of [0, 1]) expect(pixels.reduce((sum, p) => sum + p[axis]!, 0)).toBe(0);
    expect(pixels.reduce((sum, p) => sum + p[0]! ** 2 + p[1]! ** 2, 0) / pixels.length).toBe(5 / 32);
  }
});

it('changes only px and py in the affected samples', () => {
  for (const frame of frames) for (const format of ['hd', 'uhd'] as const) {
    const nonPixel = ({ lensX, lensY, shutter }: ReturnType<typeof renderSamples>[number]) => ({ lensX, lensY, shutter });
    expect(renderSamples(frame, 'final', format).map(nonPixel)).toEqual(frameSamples(frame, samplesOf('final')).map(nonPixel));
  }
});

it('leaves every preview format and the draft and review tiers on their old samples', () => {
  for (const frame of frames) for (const format of formats) for (const tier of ['draft', 'review', 'final']) {
    if (tier === 'final' && format !== 'preview') continue;
    expect(renderSamples(frame, tier, format)).toEqual(frameSamples(frame, samplesOf(tier)));
  }
});
