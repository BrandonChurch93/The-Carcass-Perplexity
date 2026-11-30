# The Eye, frames 8305 to 9540: fifth-wave handover

## Findings

Baseline is Mend 1, `agent/p15-eye-start2` at `0e04c910fc292734cf9d7343305f479909f76e7b`. The later findings refer to the same fixed boxes and the same approved pictures as the Start2 4K list. “Mended” records the independent 4K eye's word, not the builder's judgment. The final picture is `11c5bdf14921e82efda98615ff0c74121746e6f9`; only this handover document changes after it unless the late-version record below says otherwise.

| Finding | Latest 4K verdict and picture take |
| --- | --- |
| A1, f8761 underwater shelf and drop-off | Same/open, LOOK 3. No merge; the cutout lip and stretched blue comb still need replacement. |
| A2, f9221 ruled gold and dark parallel bands | Same, LOOK 2. `65c81dd` widens some highlights but the ruled runs still dominate. |
| A3, f9003 intact inverted drinkers | Same, LOOK 1. `ced36d9` is a foreleg pose change, not a new water response; A/B both held. |
| A4, f9221 rubber swell and pinprick belt | Mended, LOOK 2, `65c81dd`. Crossed crests replaced drips and belt; the face and foot still lack small ripples. |
| A5, f8412 perched right bank | Same/open, LOOK 3. `353f597` made it worse; `7496c82` removed that receiver and restored the entire box to Start2. |
| A6, f8600 flat bed under amber mats | Same, LOOK 3. No substrate merge; darker gaps do not make the pale stone rise or the strands drape. |
| A7, f8761 tidy high ribs | Same/open overall, LOOK 3. `9551f62` lowers three ribs, weathers ends and adds local roots and crust. Pale high arches remain. |
| A8, f8412 stepped stream ribbon | Same, LOOK 3. No merge on its water; wet rock still does not interrupt the broad ribbon. |
| A9, f8761 thin shelf threads over flat stone | Same/open, LOOK 3. No shelf substrate merge; exact Start2 pixels in this box. |
| A10, f8600 hard mist edge and blue stripe | Same/open, LOOK 3. `42d5517` improved direct mist at the mats but did not rebuild the reflected join. |
| A11, f8412 boulder teeth and fan smear | Mended, LOOK 3, `11c5bdf`. Broken seams and mineral grain replace false teeth and stretched marks; shaded lower bands remain. |
| A12, f9003 straight blue shore stripe | Same, LOOK 1. No merge in the f9003 seam. |
| A13, f9003 square hock and glossy shank | Mended, LOOK 1, `04bb086`. Better taper and dirty wet streaks into the foot; keep them. |
| A14, f9221 white ruler stripe by cave | Same, LOOK 2. No reflected-mist merge; stripe also at f9349. |
| A15, f9003 even dark gravel and weak wet glint | Same, LOOK 1. No gravel merge at this key. |
| A16, f8600 solid bubble beads | Same, LOOK 3. No bubble merge. |
| N1, f8761 dark duplicate overhang | Same/open, LOOK 3; exact Start2 pixels. No merge; narrow reflection-only scouts stayed out. |
| N2, f8600 stamped neck and shoulder | Mended in the requested middle neck only, LOOK 3, `b07e663`. Shoulder and tip stay open; the take does not treat the watchers at f9221. |
| N3, f9349 jelly crest and circular scale gap | Same overall, LOOK 2. `65c81dd` reduced the waxy crest, but the detailed water still ends inside broad smooth rings. |
| N4, f8412 grey prop below the high right block | Mended by removal, reconfirmed LOOK 3, `7496c82`. Full box pixel-exact to Start2. A5 is not mended. |

LOOK 3 found no new or worse finding on the pinned picture in nine final UHD draws, including adjacent-frame strips. Its scores, unchanged from Start2 on these keys, were f8412 5/10, f8600 6/10 and f8761 5/10. It did not redraw f9003 or f9221; those verdicts above carry forward.

P13 is the earlier motion pass, so use its film-frame numbers at 60 fps, not its half-rate preview indices.

- **P13 #1, f9492–9508:** Taken by the Reveal's H. The approved Eye and Brandon's protected choices held in the supplied H strip; the alternate I strip also drew no Eye objection. Neither is in this branch. No local wisp trial survives.
- **P13 #2, f8916–8982:** Foreleg buckle mended, LOOK 1, `ced36d9`. Weight settles into a standing foreleg before its partner folds and places. The separate near-hind-leg sweep at f9032–9052 was left alone.
- **P13 #3, f9222–9399:** `673640a` changes only time along the existing `eye-05` path. Both watchers clear over about 29 and 27.75 film frames, versus 12 and 11.25. Both full meshes were behind the camera at f9279.5 and f9282.5; catch-up starts after clearance. Position, quaternion and FOV strings at f9165/f9221/f9400/f9498/f9540, 45 fractional samples at those anchors, and 1,570 eighth-frame samples outside the authorized window were identical. The path rejoins at f9345; integrated f9346 and f9540 matched stock in draft and final UHD. No actor, f9221 key, cut, join, or cloud edit.
- **P13 #4, f8658–8680:** Left as directed. The solo lift, reflection, and f8682 cut are protected even though the lift still stops at the shoulder.
- **P13 #5, f8472–8516:** `2e54645` puts the chest over the planted front foot, then moves the hips and replants. The wide change is modest; f8412 stays exact before the later left-rock take.
- **P13 #6, f9348–9364:** Crest mended, LOOK 2, `65c81dd`. Runoff fades in sections instead of as a patch. The broad quiet rings are protected; even inner contact rings still fall short.

## Done, part by part

- **Baseline:** `649eb7f` is Builder-authorized Mend 1, a whole take of Start2. All before draws and measures used the exact Start2 tree, with the optional look off. The eight optional print/lens fields stay unset throughout the wave; the lens review did not find an approved-match gain or a one-frame softness pulse at its checked stock frames.
- **Life:** `04bb086` tapers and textures the lead hock; `ced36d9` stages a one-sided foreleg transfer; `2e54645` makes the wide bank walker travel through stance and replant; `673640a` eases the watcher camera exit; `b07e663` replaces short bright stamps with tapered recessed folds in the center of the f8600 drinker's neck. The material change uses a rest-space mask, not a rig or reflection change. Its temporal crop f8599–8601 holds together; shoulder and distal repeats remain. Builder pose/contact checks at 1,285 eighth-frame samples were exact, and the integrated changed f8600 final UHD drew identical bytes three times. The wet muzzle is still matte and the cloudy light is unchanged.
- **Ground:** `353f597` put a separate spur below the high block, so `7496c82` removed that entire receiver. `9551f62` lowers three selected ribs and embeds their feet in crust and roots without moving the whole skeleton. `11c5bdf` (builder `8495f38`) projects the left boulder's texture onto the shell; radius mismatch limits the coarse texture fallback to bridge facets. Existing cavity detail plus two scales of local grain keep the supported faces readable. F8390 and f8412 improve without changing geometry, stream, right bank, or A7. Duller recesses remain; do not broaden the material by default.
- **Sky:** `42d5517` adds a finite direct mist sheet aligned to the shore at the mats. It separates the air from the cliff toe without widening the late veil; f9221 was byte-exact. The adjacent blue strip is in water, not a reason to thicken the direct mist.
- **Fluid:** `65c81dd` crosses the central folds and stops their highlights and runoff unevenly. It keeps the warm late reflection and the outer rings; f9221 has less patterned runoff, f9349 is less waxy. Existing exported animal contacts, deep-look protection and outer water were retained. No A1, A3 or N1 trial was merged.
- **Film-pick fallback:** Take `11c5bdf` on the picture evidence; do not restore `353f597`. If the final integration finds a regression isolated to A11, use first-parent `b07e663`; if isolated to N2, use first-parent `7496c82` (also drops the later A11). These are rollback points, not a recommendation to drop either mend.
- **Late versions:** None pending. There is no unmeasured picture merge after the report 3 pin. The last two draft pairs and the carried-forward report 3 key sheet therefore show the final picture.

## Still wrong, worst first

- **f9003 A3, f9221 near necks:** The mid-distance drinkers stand behind a gravel band over a nearly complete duplicate. The f9221 close watchers read soft and clay-like at small size. The approved images want hoof/muzzle water with patchy gaps at wet stones and wet edges, plus clumped hair and damp skin folds; the overhead posture and scarred shoulder are deliberate. The world-locked contact producer is already in the film and is not the bottleneck. Wave-five A/B altered the short-wave response; A made a common staircase, B broke most of that but left an interruption shared by several leg reflections and too much intact silhouette. B cost 17.14 to 18.36 seconds on the builder machine and did not earn its take. The accepted f8600 N2 treatment is not a fix for either f9003 herd skins or the two foreground watchers at f9221.
- **f8600 A6/A16, f8761 A9:** Long amber streaks cross broad pale flats. There are already darker gaps and scattered relief, but not pitted stone that visibly rises through the bundles. The approved shots ask for thick draped bunches separated by broken ledges and dark wet gaps. The bubble beads also lack dark interiors. No wave-five take reshaped this substrate; independent A10 mist and N2 neck changes do not address it.
- **f8761/f8780 A1/N1:** The shelf narrows to a cutout and turquoise comb where the approved picture shows a submerged rocky face dissolving through blue/teal in depth. The far-right plate also presents a second intact dark cliff below the horizon. The first-hit A1 trial added depth at one frame but opened a foreground trench at f8780. N1 tests traced the correct reflected plate, but displaced rims, ribbons, or a line through the nose replaced the intact edge. G held the direct and left regions exact at f8761, with one one-code pixel in the deep box; it still drew an oblique cut in motion. These are two optical problems; a plate treatment does not correct a distorted submerged first hit.
- **f9221 A2/A14/N3 and f8600/f9003 A10/A12:** Gold still makes long straight runs and the detailed center still gives way too uniformly to the broad rings. The pale level f9221 stripe survives in the lake pass with reflected mist; f8600/f9003 retain the blue seam. Suppressing reflective mist shows its contribution but is not a film look. Don't blur the wall into a broad smear or erase the wide ring scale.
- **f8412 A5/A8 and f8761 A7:** Keep the opening sidelight and overhang. The exposed underside of the high right block still needs genuine bedding rather than a prop. The inlet still steps like a ribbon, and the top open skeletal arcs read tidier and paler than the collapsed, stained remains in the approved picture.

## Versions held back

- **A1 Fluid** `agent/p15-eye-fluid` at `0bd70840f54e7aad3e9da8ca766b5d9bb658a287`: f8780 opened a blue trench and bleached the near crust. Not in accepted `agent/p15-eye-fluid-v2`.
- **Sky seam** `agent/p15-eye-sky` at `8e25027a21b08d10460b5a29c905ac4ebf99c5a5`: f9221 drew a harder white reflected edge. Only the isolated f8600 direct mist was taken. The reflected-mist bypass for A14 was diagnosis, not a take.
- **A5 Ground** `c091856f36621340b782a1321e561233982d3fdd` merged initially in `353f597`, removed in `7496c82`; later wedge studies did not recover bedding without introducing support geometry. `680abd986b386e1589806d44042c9020c2e64036` lacked grain and was held as the waxy A11 version; `8495f38` supersedes it in `11c5bdf`.
- **A3 Fluid** `agent/p15-eye-fluid-a3` parked at `65c81dd`; A and B never committed. The native evidence covers f8934/f8952/f9003, not a merged picture.
- **N1 Fluid** `agent/p15-eye-fluid-n1` parked at `7496c82`. Trials A–G never entered the accepted branch; G's patch is local to its builder and its f8760–8762 native strip shows the coherent line. The correct source is the reflected read of `mat/far-edge2.jpg`, not the directly drawn plate.
- **Reveal join:** No local Eye version was taken or left on the branch. Reveal H (`7f832cf7d7458f9776d19fd121a70a6570a7a3c8` as pictured) was the assigned owner of the lid arrival; any later final choice between H/I is for the Reveal and film builder, not this branch.

## What to try next for the worst three

1. **Break contact and improve visible hide (f9003/f9221):** Keep contact location world-locked; test a bounded irregular footprint from shallow submerged cobbles and overlap of contact normals, so a wet foot stays clean at its join while shapes farther down the reflection separate. Read several film frames and the actual whole shot rather than approving one still. For the two near watchers, preserve the new camera timing and scarred shoulder; test irregular strands and resting skin fold shapes at the existing focus. Don't enlarge the animals or sharpen focus as a substitute unless the film Builder specifically authorizes it.
2. **Give amber mats rock to bend around (f8600/f8761):** Separate the transmitted stone hit from the mat layer. Test one connected, irregular bed with true relief and light-catching lips, then let clumps drape around it with dark breaks. Do not just darken another texture channel or add a field of discrete stone cubes. Protect the bare channel and the existing solo lift; check f8600 and f8681 with the low shot moving.
3. **Build a broken shelf into depth (f8761/f8780):** Inspect refracted first-hit distance, facing and path length separately from the reflected plate. Use a contiguous broken shelf face to tie those three quantities together, without reopening f8780's trench or weakening the inner −18 wall. Treat the far-right crest as a separate reflected-only experiment: carry the registered plate's hit through naturally irregular multi-directional surface normals, not a warped plate, one-dimensional mask, global contrast reduction, or a new strip of mist. Prove f8725/f8761/f8780, opening f8305 and at least three adjacent native frames.

## Traps, recipes and proof

- **Ownership and scope:** `src/core/`, `src/places/eye/handoff.json`, and `src/places/eye/flight.ts` are untouched. The last two belong to the Reveal's climb. Keep f9540/f9541. Camera adjustment has one owner and one window. Keep animals eyeless and earless, wet to no more than the ankles, with adult and calf size differences. The warm cliff sidelight, pale forms in the depth, scarred f9221 shoulder, and established outer rings are intentional.
- **Separation:** Dry rock and skeleton, local reflected water, and direct air need separate proof. The lake owns submerged optics and reflection, drinkers supply contact events, and direct haze cannot be substituted for reflected haze. Preserve the old W4 inner −18 work, f8681 feather and protected solo lift. Source recipes stay by the assets; for a future outcrop geometry/height bake use `npx tsx assets-src/eye/land/bake-outcrop.ts`. A solo layer is diagnosis only; judge the integrated picture.
- **Draws:** Chrome for Testing `147.0.7727.15`, software WebGL2, one lane for build/draw/measure. On `11c5bdf`, the three forced f8600 drafts repeat, f1241/f4409/f7234 guard PNGs match the Start2 before set exactly, f8412 final UHD invalid is zero, and G8 passed. R3 f9003/f8761/f9221 drafts match R2; the f8600 final was independently repeated on the Life take. The five frame/approved pairs are f8412 f9003 f8600 f8761 f9221 in `references/approved/6-eye/` order. The assets subtotal before this documentation edit is 166,776,215 bytes, unchanged from Start2 and within the +9 MB cap.
- **Cost:** At f8305 / f8412 / f9003 / f9221 the same-machine Start2 times were 13.42 / 12.77 / 16.92 / 16.26 s. The final picture (`11c5bdf`) took 13.40 / 12.65 / 16.58 / 16.22 s, below the caps of 19.59 / 18.64 / 24.70 / 23.73 s. These are better-of-two UHD draft one-sample runs, parts none. No full film render was run.
- **Measures:** All five keys were measured on the exact report 3 picture `11c5bdf`. All were green. The command can exit zero with red lines; look at the printed verdict. M2 and M3 floors are 3% and 0.75. Lowest margin at f9003: measure it first.
- **Handing over:** The repository contains the recipes and source, not the evidence PNGs. On the lead machine `out/work/report-1/`, `out/work/report-2/`, `out/work/report-3/` and `out/work/round-3/` contain local receipts. Report 2's verified bundle was mirrored by the Builder; prefer a pushed, verified exact hash. Do not rewrite shared history.

| Key | R3 M1 invalid pixels | R3 M2 | R3 M3 |
| --- | ---: | ---: | ---: |
| f8412 | 0 | 9.16% | 1.4903 |
| f9003 | 0 | 34.06% | 1.0278 |
| f8600 | 0 | 58.52% | 3.2259 |
| f8761 | 0 | 49.29% | 2.3228 |
| f9221 | 0 | 39.30% | 3.055 |
