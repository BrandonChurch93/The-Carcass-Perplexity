# Reveal handoff, step 2

The plate and packing recipe come from the held try at `3009dc06`. The source is the first approved Reveal picture, `references/approved/7-reveal/reveal-1-above-the-lake.jpg`. The crop starts at x177, y113 and measures 1105 × 635 px. The recipe downsamples it to 768 × 442 px and packs the RGB texels into `src/places/reveal/join/plate.data.ts`. No image was generated for this try.

To rebuild from the repository root after `npm ci`, run `node assets-src/reveal/join/pack-plate.mjs`. The inherited `plate.data.ts` SHA-256 is `a21742b3d08ae752a157523b0801d32ba3cc6d16b50aa8ec5062dbffed4659f3`.

Try 2 keeps the old ground and mist at frame 9500. It transfers to the held plate beneath the existing cloud lid, with already covered ground changing before exposed shoreline. The transfer is complete at frame 9510. It does not change the cut at frame 9541, the camera, or the banks under the lid.

The Eye imports `reveal/join/lid.ts`, but the still and film chunk freshness checks do not track imports across places. If this try is used, redraw affected Eye-side stills with `--force` and invalidate reusable Eye shot `eye-05` chunks spanning 9405–9524 and 9525–9540 at the formats and tiers in use. Reveal-side chunks are invalidated by the Reveal unit hash.
