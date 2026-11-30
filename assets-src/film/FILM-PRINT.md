# The Carcass: one print, wave five

The table records the eight optional values read from each unit's own look source at its named branch pin. `off` means the field is not set. The stock settings are listed separately: optional print grain and vignette replace the corresponding stock process; they do not add to it. `unavailable` means the unit's head was not available at a checkpoint, not that its fields were off.

Use the approved pictures to decide whether a field helps a place. Compare the same native crop with the field on and off, then check the actual unit boundary for a change in grain, corner falloff or black weight. An expected change in scene light is not evidence of a different stock. Preview pairs can expose broad changes but do not prove grain continuity at UHD or temporal stability.

## Starting control

Read from `origin/agent/p15-<unit>-start`. The eight switches are off on all seven starts. The existing legacy vignette settings and the shared legacy grain are recorded to distinguish inherited scene grading from a new print change.

| Field | Ribs | Heart | Breath | Marsh | Spine | Eye | Reveal |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Pin | `11c28da80447` | `3c28da363642` | `9a9965e3f81d` | `d39d4a27703b` | `50655c40fae0` | `680435118379` | `77e363af5c05` |
| `lensBloom` | off | off | off | off | off | off | off |
| `focusDiscs` | off | off | off | off | off | off | off |
| `printShoulder` | off | off | off | off | off | off | off |
| `printToe` | off | off | off | off | off | off | off |
| `printSplitTone` | off | off | off | off | off | off | off |
| `printVignette` | off | off | off | off | off | off | off |
| `printGrain` | off | off | off | off | off | off | off |
| `halation` | off | off | off | off | off | off | off |
| Stock `vignette` | `0.16` | `0.06` | `0.1` | `0.1` | `0.14` | `0.14` | `0.1` |
| Stock `grain` | `0.006` | `0.006` | `0.006` | `0.006` | `0.006` | `0.006` | `0.006` |

### Lead notes on the starts

- **Ribs, f2081:** The split-tone proposal on trial `5e7149be5a4b` changes the worst native chest-box channel by at most five codes, with mean deltas under one code per channel. The stock and trial remain similarly bright and opaque next to the approved torn chest and wet weed. Direct detail ratio `0.99504` to `0.99497` supplies no case to keep the split. Keep all eight optional fields off. Do not retry the old split-toe pair that crossed below the detail floor.
- **Reveal, f10027 and f11743:** The split-tone proposal on trial `44408c6cdee8` makes the southwest coast crop fractionally cooler, at most two codes, without bringing cloud, coast and ocean nearer the approved relationships. The last lit frame stays visually the same at final/preview. Keep all eight optional fields off. Protect the land coverage, the blue limb, the separated glint and the dark body behind the final ember.

The two trials were local and are not part of `agent/p15-look-polish`. No unit value or shared runtime file has been edited on this branch.

### Byte parity control

On `a4f332b4cab6f65bfd8e698362af92ff286547c3`, two independent sets of forced PNGs drawn in the same session with the pinned Chromium software renderer passed `cmp` at all eight required points: draft/preview f0, f1241, f2722, f4409, f7234, f10027, f11743, and final/preview f7234. This is a same-build repeatability control, not proof for a later mend.

The Builder's approved MEND 1 changes only final HD and UHD pixel-to-lens sampling. Look merged it as `1a70f8b44fc2264fe51749282cc5c8e0d567b513` and rebased the control ref to `3bd3e80f9d821cf42003b46a0a3223b7e02231eb`. Fresh draws on that exact start match the previous controls at all eight listed points, and fresh draws from the merge match the exact new start at all eight. Strict TypeScript, production build, G8, 34 look tests and 3 sampling tests passed. No look-owned runtime file has changed from the new start.

Native comparisons were refreshed rather than reused. Ribs `f9159184128bc85a9c671c22af987b3015ba34e5` versus local trial `93572be78070dc62ae3864fac28a256bf10c963a`: f2081 chest-box mean blue moved by -0.27 code, max six, with no visible approved-match gain. Reveal `4995f8665d1585dec8ba905f1c7c81acf09c3dc7` versus local trial `e61dc140c5d423e5d45553f2cf71f2742fa063bd`: f10027 coast-box max two, no visible gain. In the corresponding stock three-frame crops (f2081–83 and f10027–29), neither tested box shows an isolated drop in sharpness. These are local witnesses, not a claim about every frame.

### Baseline cut pairs

Each side was independently forced at final/preview on its own unit pin from the starting table. The eight optional fields are off in every pair. Keep these as visual controls for later head pairs, not as a motion or native grain proof.

| Frames | Cut | Visible control |
| --- | --- | --- |
| 2506 / 2507 | Ribs / Heart | Bright surf and blue-gray water give way to dark rock, warm lava and localized smoke. Black weight changes with the scene. |
| 4220 / 4221 | Heart / Breath | Lava against a dim wall cuts to bright reflected sun at upper left and stratified mist. The bright region is directional rather than radial. |
| 5617 / 5618 | Breath / Marsh | Backlit, warm shelf cuts to a pale horizon and red-gray brine; reduced contrast belongs to the overcast scene. |
| 7014 / 7015 | Marsh / Spine | Overcast brine cuts to white snow, blue storm cloud and a localized bolt. The top of the image darkens with the sky. |
| 8304 / 8305 | Spine / Eye | Shaded ice arch cuts to an open basin with a warm horizon and orange-blue water. The left wall that darkens the outgoing corner does not exist in the incoming view. |
| 9540 / 9541 | Eye / Reveal | The blue-black lake opening and surrounding clouds match in weight. Clouds shift along their edges. Full-frame mean luma 107.64 to 107.68 codes; mean absolute RGB difference 6.12 codes. |

No optional-print jump is present in these baseline stills. The Eye-to-Reveal cut is the strongest guard against a visible grade step because both frames present nearly the same subject and lighting.

A local trial at f9541 changed only the Reveal's inherited vignette from `0.10` to the Eye's `0.14` (`eaa8374f982f`). It lowered each corner box's mean by about 1.7 display-luma codes and left the centre unchanged. The whole cut did not visibly improve, and the lake blacks did not change. Keep the existing legacy values rather than equalizing numbers without a visible gain. This is not an optional `printVignette` trial.

### Reported look faults

| Unit and field | Native witness and disposition |
| --- | --- |
| Heart `printToe` | Reported and independently reproduced on `7c00c064cfa19c44cf6d489241dd06951aa34da9`, final/UHD f2722. Adding `-0.065` to shoulder `[1.95,9]` moved the detail ratio from `0.7530063` to `0.7429326` against a `0.75` floor. All changed pixels brighten by at most one RGB code. The curve lowers local contrast in this range as designed; no visible approved-match gain. Closed: leave off, no runtime mend. |
| Marsh `focusDiscs` | Marsh sky's final/UHD f5943 on/off crop shows new hard red frond steps against the sky near x600 y2. Lens reproduced on exact post-sampling-fix start `65ddb98620a2d4ea07431a1c3668fb1f238c379b`. The mend returns near-frond edges close to the stock appearance across f5943–45 and preserves the f6158 far-frond witness box byte for byte against the old enabled version. Offered at `f6381ff93d59f8240b72b683b2b84c564a12a0d3` after the proof below. Marsh keeps it off: the live stock forest still stands up and there is no demonstrated approved-match gain from re-enabling. |

### Focus-disc mend proof

The whole lens branch at `0d6e4aab928173fdac1c13d3967ecef00f9a55b6` was merged as `f6381ff93d59f8240b72b683b2b84c564a12a0d3`. The only runtime change is `src/core/blur.ts`: the optional fine gather restores existing filtered coverage at mixed near-depth footprints, leaving the look setting, centre seed, far profile, off shader, passes and fetch count as they were. The native f5943–45 witness at x600 y2 w255 h179 showed vertical luma second-difference RMS of 13.037 / 16.206 / 19.478 before and 7.423 / 8.470 / 9.277 after, close to the stock 6.806 / 8.107 / 9.306. The three frames were inspected at native size, not judged by the numbers alone.

Both exact start `3bd3e80f9d821cf42003b46a0a3223b7e02231eb` and the merge were freshly forced in the same verification session with the pinned browser. All eight comparisons passed with the fields off: draft/preview f0, f1241, f2722, f4409, f7234, f10027 and f11743, and final/preview f7234. Strict TypeScript, production build, G8 and 37 focused look/sampling tests passed. No unit used `focusDiscs` in the GitHub read at 14:18 UTC.

## Minute 80: GitHub polish heads

Fetched at 13:50:01 UTC. No optional field is set on these seven heads; the existing look literals also match their post-sampling-fix starts.

| Field | Ribs | Heart | Breath | Marsh | Spine | Eye | Reveal |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Pin | `d853c22d85a9` | `b2dee7b97923` | `f907ee379fb2` | `ed551ba51893` | `f297f8406071` | `9551f627e021` | `3306581bbf3c` |
| `lensBloom` | off | off | off | off | off | off | off |
| `focusDiscs` | off | off | off | off | off | off | off |
| `printShoulder` | off | off | off | off | off | off | off |
| `printToe` | off | off | off | off | off | off | off |
| `printSplitTone` | off | off | off | off | off | off | off |
| `printVignette` | off | off | off | off | off | off | off |
| `printGrain` | off | off | off | off | off | off | off |
| `halation` | off | off | off | off | off | off | off |
| Stock `vignette` | `0.16` | `0.06` | `0.1` | `0.1` | `0.14` | `0.14` | `0.1` |
| Stock `grain` | `0.006` | `0.006` | `0.006` | `0.006` | `0.006` | `0.006` | `0.006` |

All six final/preview pairs were drawn from the respective heads above. No visible grain, corner or black-weight jump is attributable to the print. The Ribs surf to Heart basalt and the Breath sun to Marsh overcast are expected changes in scene lighting. At the continuity-sensitive Eye / Reveal handoff, f9540 and f9541 individually match their earlier controls byte for byte. These two still matches are not a native motion proof.

### Between-checkpoint guards

- **Heart cut isolation:** First live grade on `f3ed524697e9f951dd1a36b07d36badc7ef7f8b5`, shoulder `[1.95, 9]` and bloom `[0.075, 0.7, 0.19]` only. Disposable stock comparison `3286b292ab3b4d99f3b172e787a3247de11ce0ff` removes just those values. On the exact same frames at final/preview, mean luma changes by -0.50 code at f2507 and -0.61 at f4220. The f2507 share below 24 display-luma codes moves from 12.45% to 13.06%; f4220 remains 0%. In the actual incoming (`67cebe4`) and outgoing (`d00cd61`) cut pairs, no visible corner, black-weight or grain discontinuity is attributable to the grade. The sky and surface light change intentionally.
- **Heart approved-key guard:** Exact merged f2722 native red clipping falls from 9,179 top-code pixels to 0; the warm edge holds and the hot centre gains gradation. The basalt relief holds f2722–24 under moving steam. In final previews of f3156 and f4006, feeding tips and vessel strands stay legible, with red top-code counts 2,012 to 0 and 2,742 to 0. These guard previews are not a native three-frame proof of those two keys.
- **Ribs and Reveal native motion:** Stock Ribs `680d374` at f2081–83 (1250,210,490,520) and stock Reveal `792d1fc` at f10027–29 (865,1190,480,440) show no isolated change in detail or grain in the inspected boxes. The chest remains more opaque than the approved hide, and the coast needs material and cloud work rather than split tone.
- **Eye / Reveal native seam:** Final/UHD f9540 (`7496c82`), f9541–42 (`792d1fc`) hold black weight and grain in the inspected lake/cloud and lower-left boxes. Whole-frame mean display luma f9540/f9541 is 107.22/107.17 codes; corner movements follow cloud structure, not a radial change. This is the seam at those exact heads, not a claim about later assemblies.

## Minute 140: GitHub polish heads

Fetched at 14:50:01 UTC. The Heart alone is using optional look fields. Stock grain and the existing vignette values are unchanged.

| Field | Ribs | Heart | Breath | Marsh | Spine | Eye | Reveal |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Pin | `65249ec656c4` | `3ef2c9b655af` | `7ad8de47af24` | `c6b9f708f0ec` | `5eb2a9015f5f` | `7496c82cd970` | `792d1fcb28f4` |
| `lensBloom` | off | `[0.075, 0.7, 0.19]` | off | off | off | off | off |
| `focusDiscs` | off | off | off | off | off | off | off |
| `printShoulder` | off | `[1.95, 9]` | off | off | off | off | off |
| `printToe` | off | off | off | off | off | off | off |
| `printSplitTone` | off | off | off | off | off | off | off |
| `printVignette` | off | off | off | off | off | off | off |
| `printGrain` | off | off | off | off | off | off | off |
| `halation` | off | off | off | off | off | off | off |
| Stock `vignette` | `0.16` | `0.06` | `0.1` | `0.1` | `0.14` | `0.14` | `0.1` |
| Stock `grain` | `0.006` | `0.006` | `0.006` | `0.006` | `0.006` | `0.006` | `0.006` |

All six cuts were checked at final/preview on these respective heads. f2506, f2507, f4220 and f4221 each match the earlier judged Heart isolation cut versions byte for byte, so the same judgement applies. In the other pairs, the dark ice wall and bright Eye horizon belong to different compositions, and the Marsh / Spine change belongs to the storm and snow. No visible grain, corner or black-weight jump is attributable to the print. The Eye / Reveal mean luma is 107.64 / 107.68 codes at this format; the independently drawn native seam above is on these very same two pins.

### Note 3: leave the print as set

These are the exact scene heads drawn for the notes, not a claim that the final assemblies were drawn at the same keys. Only Heart retains optional values. None of the seven places needs another look adjustment.

| Unit | Drawn scene head | Keep | Native and motion guard |
| --- | --- | --- | --- |
| Ribs | `03bcd888720e251bb5e7ab9d6496a0920cdd38dc` | Stock | The local split-only trial `22c540b1903aa13cac44bd2d047a417aaf3aa6b2` reaches six codes at f2081, with mean blue -0.27 code, without recovering the torn approved hide against wet weed. The earlier stock strip guards f2081–83. |
| Heart | `3ef2c9b655af07182001b82d6af1c7bab2bf3d56` | Shoulder `[1.95, 9]`, optical bloom `[0.075, 0.70, 0.19]`; other six off | Native stock/live f2722 red top-code counts 9,179/0, with the warm seam edge intact; f4006 counts 53,748/0, with the warm curtain and closed crown intact. No toe. |
| Breath | `f1bb53a990b0fea8e0c753784a3da9ebb269bd02` | Stock | Split tone does not put mist between the f4409 ledges and recesses; leave the f5253 feet and warm water glints alone. Watch stationary ledges through drifting vapour at f4409–11. |
| Marsh | `c6b9f708f0ecca6c8bb8a9bb2b36eef21728eade` | Stock | The repaired focus option offers no demonstrated approved-match gain; protect the near red fronds at f5943–45 and the far hatching at f6158. The unit declined reactivation. |
| Spine | `f5cfd138a7bb59baa8da0a2871c0b409c7f2065e` | Stock | Shoulder cannot place the f7234 bolt behind the cloud. Keep the violet branches and the cool f8172 exit; at f7234–36 distinguish lightning changes from loss of snow-ridge detail. |
| Eye | `b07e663176f928970994b0a99b89735386d2bbcb` | Stock | Split changes at most one RGB code at f8412 and f8780, with no clipping or approved-match gain; the shelf streak is not a grade issue. The fixed wall has no isolated softness pulse at f9003–05. |
| Reveal | `65f04778e1c866e3bbb05ab121589cafae713a43` | Stock | Local split-only trial `58d96d1317fbd95c0bc857b0337af8a650d448e6` moves the f10027 coast by at most two codes with no visible gain. The earlier stock strip guards f10027–29; f11743 final/preview retains the blue limb, dark body and discrete ember. |

### Heart after the lake-bank restore

On exact `e20e4e1534ae18dfec5b46ef58265ea1714c301c`, the same shoulder and tight bloom are live; the toe and remaining five optional fields are off. Forced final/UHD draws at f2722, f3477 and f4006 each contain zero code-255 pixels in each of the three RGB channels. The peak channel codes are respectively `[251,236,182]`, `[251,238,190]`, `[251,240,195]`. In the native boxes, the warm seam edge stays defined at f2722, the lit channel and dark restored bank remain distinct at f3477, and the warm curtain, darker breaks and closed east crown hold at f4006. Keep both values. This is a three-key check on the requested lake-restore pin, not a new render of those keys on later scene heads.

The two cut frames f2507 and f4220, forced separately at final/preview on that same restore pin, match their minute-140 Heart counterparts byte for byte. The restore does not invalidate the earlier cut isolation on those two stills.

## Minute 200: GitHub polish heads

Fetched at 15:50:01 UTC. The Heart's look literal on `5c54292743d3b7170624f4df28ce3669c4d6a7bb` is unchanged from the requested lake-restore pin. The other six units use the stock print and lens. No unit has enabled the repaired focus discs or either optional stock override.

| Field | Ribs | Heart | Breath | Marsh | Spine | Eye | Reveal |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Pin | `d17dd44eb6de` | `5c54292743d3` | `df4c4ea02c19` | `c0fa19c71fc5` | `34c5b7be87fb` | `11c5bdf14921` | `fc41b55c6807` |
| `lensBloom` | off | `[0.075, 0.7, 0.19]` | off | off | off | off | off |
| `focusDiscs` | off | off | off | off | off | off | off |
| `printShoulder` | off | `[1.95, 9]` | off | off | off | off | off |
| `printToe` | off | off | off | off | off | off | off |
| `printSplitTone` | off | off | off | off | off | off | off |
| `printVignette` | off | off | off | off | off | off | off |
| `printGrain` | off | off | off | off | off | off | off |
| `halation` | off | off | off | off | off | off | off |
| Stock `vignette` | `0.16` | `0.06` | `0.1` | `0.1` | `0.14` | `0.14` | `0.1` |
| Stock `grain` | `0.006` | `0.006` | `0.006` | `0.006` | `0.006` | `0.006` | `0.006` |

All twelve cut sides were forced at final/preview on the respective exact heads. They were cached before the checkpoint; the GitHub read matched all seven full pins. The six paired stills show no visible grain, corner or black-weight jump attributable to the print or lens.

| Frames | Cut | Final witness |
| --- | --- | --- |
| 2506 / 2507 | Ribs / Heart | The bore and foreground water cut to dark basalt and a warm seam. The light changes with the scene; the incoming Heart frame matches its minute-140 PNG. |
| 4220 / 4221 | Heart / Breath | A local hot fall cuts to directional sun over the shelf, not a radial corner change. The outgoing Heart frame matches its minute-140 PNG. |
| 5617 / 5618 | Breath / Marsh | The warm backlit shelf cuts to the overcast brine horizon. The flatter contrast belongs to the mist and sky. |
| 7014 / 7015 | Marsh / Spine | Pale brine cuts to deep storm cloud, white snow and a localized bolt, with no separate change at the corners. |
| 8304 / 8305 | Spine / Eye | The outgoing ice wall shades the left corner; the open Eye basin has no corresponding wall. The difference follows the composition. |
| 9540 / 9541 | Eye / Reveal | Each exact-head PNG matches its respective minute-140 PNG byte for byte. The shifting clouds do not lift or crush the lake opening. Mean luma is 107.64 / 107.68 display codes. |

**Look-only decision:** Go on all seven units as set: Heart keeps its two values; Ribs, Breath, Marsh, Spine, Eye and Reveal stay stock. Neither of the two reported optional-field faults is active. This is not a claim that every frame, or the assembled film, is ready to render.
