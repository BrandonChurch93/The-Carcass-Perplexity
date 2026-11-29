# Reveal handoff, step 2, try 3

**HOLD.** Keep the old join on main. The west bank becomes recognizable before the Eye-to-Reveal cut and remains in the same place across it, but the gain is weak at frame 9510. The cut mean rises in both measured tiers, failing the non-increase rule in `assets-src/reveal/HANDOVER.md`. This is not a fallback or a merge recommendation.

Main for the comparison is `29cebac05bc1900bc95873d0e2d194678c3c0cf6`. The isolated `agent/reveal-join-step2-wave4-try3` ref starts from held try 2, `ede359a92f64a57ed6c88bda359220df3e38b0e5`; the approved plate and packing recipe are unchanged from the held step at `3009dc06`. See [PLATE.md](PLATE.md) for the source and cross-unit cache warning. No new media, camera, grade, timing, audio, handoff data, capture script, or late Reveal work is included.

## Method and decision

The aperture follows the approved west shore in the bowl's world coordinates. Both sides project the plate from the same horizontal datum, not from scene depth. The old mist and cloud coverage stay in place. The shared ground layer keeps the old water footprint and total opacity; only inside the aperture can a portion of that layer take the projected shore, with the plate's baked shade preserved instead of adding a second cast shadow on the dry land.

| Cut f9540 to f9541 | Main | Held try 2 | Locked try 3 | Try 3 minus main |
|---|---:|---:|---:|---:|
| 960 × 540, draft, one shutter sample | 6.35014 | 10.37695 | 6.37140 | +0.02126 |
| 3840 × 2160, final, four shutter samples | 6.36088 | 10.55614 | 6.39228 | +0.03140 |

These are full-frame adjacent RGB mean absolute errors in 8-bit levels, not errors against a reference. The locked shader rendered the same cut pixels as the last scout in both tiers. The scout that came in under the draft mean (6.33912) did not show a useful exposed shore and was over the native guard (6.37700). The wider original-mist version with a clear bank was over both (6.42737 draft, 6.44310 UHD). Narrowing the aperture reduced the penalty, not enough to keep the frame pair.

## Full-span comparison and guards

- **Motion proof:** 164 contiguous draft frames f9438–9601, at 60 fps, without audio or interpolation. Film frame centers are 157.300000–160.016667 s; f9541 is at 159.016667 s in the film and 1.716667 s in the 2.733333 s A/B. The decoded MP4 has 164 frames; labels sit outside the two 960 × 540 pictures. All metrics use the source PNGs.
- **Matched frames:** all 63 frames f9438–9500 are byte-identical. At f9500, the inherited try 1 ghost had an MAE of 7.59427 against main; try 3 is zero. First difference f9501 (0.00129); f9510 (0.05327, vs 17.48947 for try 2) still mostly reads like main. The rim starts to read around f9516–9520 and is clear by f9525, at the cut, and through f9548, f9551 and f9555. Matched main/try 3 MAE at f9540/f9541 is 0.68622/0.73113 in draft and 0.69821/0.74412 in native final. The draft matched difference peaks at f9553 (1.20488); the native spot check there is 1.22883. The last changed draft frame is f9599 (0.00038); f9600 and f9601 are byte-identical.
- **Adjacent draft frames:** the largest increase is f9503 to f9504, 13.58980 to 13.62684, during the existing early cloud brightening. The highest absolute pair in both versions is f9580 to f9581, 21.36615 to 21.33769. There are six increases among the 101 pairs ending f9501 through f9601, including the cut.
- **Native off-cut spot check:** f9503 to f9504, picked as the largest increase at draft, is 14.06985 to 14.11048 at final UHD (+0.04063); the 900 × 1120 crop at x600/y620 is 13.00062 to 13.29782. The cloud brightens in both versions and the new rim is not yet clearly visible. This is a spot check, not a ranking of all UHD adjacent pairs.
- **Eye and later controls:** f9221, f9336, f9621, f9675, f9739, f10027, f11100, f11386 and f11743 are byte-identical to main at draft preview. The Eye and Reveal handoff JSON files compare byte for byte, SHA-256 `c49cc8af67d59fdc5687a03ad14d6f47cf5290e09c1d2ac57672e24e4018cce5`.

## Rim correspondence (diagnostic)

At draft the cut is 1.07567× the main non-cut local median and 1.08098× the try 3 median, using adjacent pairs within f9535–9547. Luma MAE divided by mean spatial gradient, then by the nearby non-cut median, is 1.06279× main and 1.07190× try 3. The fixed warm rim mask (R−B ≥ 32 and R−G ≥ 12, x203/y154, 200 × 362 draft px) overlaps 95.535% without registration, with centroid shift (−0.31083, +1.15235) draft px.

At native final the same scaled mask overlaps 95.928%, with centroid shift (+0.48444, +2.95767) native px. Main has no warm mask in that ROI in either tier. Native rim-region adjacent RGB MAE is 3.84126 on main and 4.07961 on try 3. That region adds 0.03329 in full-frame mean, compared with the total net increase of 0.03140. Luma MAE per spatial gradient at native is 6.66098 to 6.70720. The native cut pair has no native neighbors used for a local median. The measures support rim correspondence, not an acceptance pass.

## Verification and reproduction

- **G12 and G15:** `npm run gate -- --phase 6 --only G12,G15 --json` passes both, with no skips and the same result text as main. G12 checks one shot `reveal-01` for f9541–10027, with reported camera height 155 to 5286 and no fall or jump. G15 checks 34/34 keys inside their units and overshoots of 0.7/29.3, 0.5/107.0, 1.3/250.8 and 2.9/587.3 master pixels (measured/allowed). They do not test the rendered image seam.
- **Build and targeted tests:** `npm run build` passed with a size warning for the film JS chunk. All 103 tests in `rise-join`, `rise-core`, `shutter`, `checks-cut-sound` and `film-parts` passed. `git diff --check` passed. No full-suite, full UHD motion, audio, cost, or full-film QA claim.
- **Rerender:** clean main and this ref in separate worktrees, one capture at a time, using e.g. `npm run still -- --frame 9540 --format uhd --tier final --force`. Draw f9541 the same way. For dense draft substitute `--format preview --tier draft` and draw f9438–9601 and the listed controls. Proof used Chrome 147.0.7727.15 and SwiftShader; the engine hash was `4c711b8d6f06f3f4`, Reveal hashes `6712278becbb3f79` (main) and `d4a81be711eaafab` (try 3). The native cut sheet takes a 900 × 760 crop at x760/y650 from each source, without scaling.
- **Approved references:** all 52 approved manifest hashes match, and all 34 configured key pictures exist.
- **Proof files:** `try3-real-time-ab-9438-9601.mp4`, `try3-dense-matched-and-adjacent.csv`, `try3-cut-uhd-west-rim.png`, `try3-uhd-matched-and-adjacent.csv`, `try3-cut-motion-draft.csv`, `try3-cut-motion-uhd.csv`, `try3-offcut-uhd-9503-9504.png`, `try3-max-matched-uhd-9553.png`, `try3-offcut-uhd-matched-and-adjacent.csv` and `try3-gate.json` were produced under ignored `out/work/step2-wave4/`, not committed.
