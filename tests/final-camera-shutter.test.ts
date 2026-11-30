import { expect, it } from 'vitest';
import { samplesOf } from '../src/config';
import { renderSamples } from '../src/core/engine';
import { frameSamples } from '../src/core/sampler';

const frames = [76, 77, 78, 3686, ...Array.from({ length: 12 }, (_, i) => 9618 + i)];

it('uses the same centered, equally spaced short camera shutter sites in final HD and UHD', () => {
  for (const frame of frames) for (const format of ['hd', 'uhd'] as const) {
    const slots = renderSamples(frame, 'final', format).map(({ limitedCameraShutter }) => limitedCameraShutter);
    expect(slots).toEqual([5 / 8, 3 / 8, 1 / 8, 7 / 8]);
  }
});

it('keeps the original world shutter, including its order and jitter', () => {
  for (const frame of frames) for (const format of ['hd', 'uhd'] as const) {
    const stock = frameSamples(frame, samplesOf('final'));
    expect(renderSamples(frame, 'final', format).map(({ shutter }) => shutter)).toEqual(stock.map(({ shutter }) => shutter));
  }
});

it('does not attach camera shutter sites to preview format or lower tiers', () => {
  for (const frame of frames) for (const format of ['preview', 'hd', 'uhd'] as const) for (const tier of ['draft', 'review', 'final']) {
    if (tier === 'final' && format !== 'preview') continue;
    expect(renderSamples(frame, tier, format)).toEqual(frameSamples(frame, samplesOf(tier)));
  }
});
