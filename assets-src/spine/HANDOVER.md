# The Spine: fifth wide-polish wave handover

Spine covers film frames 7015–8304. The wave started at `c3162e738276997388f885a8835fda92c3b5d373` after Mend 1. Report 3 proves the picture at `34c5b7be87fbe033a9959d08a236c089739a3073`; later tone-undo decisions and the final take are below. The lead wrote no picture code. Earlier waves' handovers are in Git history.

## Native Eye findings

“Mended” below is the independent 4K Eye's word. Look 1 judged `d7f8f04`; Look 2, `5eb2a90`; Look 3, `34c5b7b`. Look 3 drew f7234, f7418 and f7990 and their controls. Judged-key scores from the latest applicable look: f7234 5/10, f7579 4/10, f7418 5/10, f7668 6/10, f8090 5/10. Between-key f7990 was 4/10. These are not measure scores.

| ID | Latest native finding and ownership | Relevant merge |
|---|---|---|
| A1 | Mended, f7234: irregular packed drift and broken outcrops replace the near comb and ranked facets. Ground. | `2a09161`; `e958f43` kept it while repairing N5. |
| A2 | Mended at f8090: broken glints and exposed rock separate the ice. The f7990 Look 3 tonal setback was taken out; some extra glints in the restored strip went with it, but the raised toe and farther glints remain. Ground. | Onset `2a09161`; narrow flat-floor undo `a8098e0`. |
| A3 | Same, f8090: tips curve better and individual frost reads, but broad parallel strips remain. Life. | `f297f84` |
| A4 | Same, f7418: cliff still reads as long straight slots, not projecting slabs over clefts. Ground. | No scoped wave-five take. |
| A5 | Same, f7579: the strike scar remains glossy resin, not fractured wet plates and grit. Ground. | No scoped A5 edit. |
| A6 | Mended at f7418: veined translucent skins, ragged tears and droplets. Same at f7234: pale long ribbons in the wider shot. Life. | `f5cfd13` |
| A7 | Same, f7990/f8090: blunt opaque spike roots, not wet, fused, irregular ice. Ground. | No scoped take. |
| A8 | Same, f7990/f8090: exit fin is still a silhouette above a dark arc. Some depth-separated powder is visible in motion. Sky. | `e278e55` |
| A9 | Same, f7234: straight dark skyline shelf stays. N5 is the different face below and right of the cave. Ground. | No scoped A9 edit. |
| A10 | Same, f7234: softer ruler and more mist at the bases, but fins still stand as steps. Storm. | `7e204cf` |
| A11 | Same, f7579: kinked shoulder fibers still imply wire. Life. | Combined initial groom `e154a55` was split; accepted `f297f84` retained the original carcass groom. |
| A12 | Same, f7579: less comb nearby, but broad snow patches still lack crust and tracks. Ground. | No scoped take. |
| A13 | Same when last judged, f7668 angular shelves still not present; rounded banded rock holds. Ground. | No scoped take. |
| A14 | Same, f7418: swollen near-identical seats and taut leads are not rooted in broken rock. Life. | A6 `f5cfd13` is membrane material only. |
| A15 | Mended at f7579: diffuse cloud replaces the hard seam behind the fins. Same at f7418: fuller but still horizontally layered. f7668 blue-edge improvement is partial, not independently closed. Storm. | `1dfd3e3` |
| A16 | Mended at f7234: the long serrated slab is replaced by softer banks. Native crowns still smoother and brighter than approved. Storm. | `1dfd3e3`, `7e204cf` |
| A17 | Same, f8090 right rim: diagonal texture seam and shaved edge. Ground. | No scoped take. |
| A18 | Same when last judged, f7668 foreground crag still too ramp-like through focus blur. Ground. | No scoped take. |
| A19 | Same, f7579: headward filaments look rubbery. Life. | No scoped take. |
| A20 | Same when last judged, f7668: far fin cutouts, double rim. Storm. | A20 withdrawn, not in V3. |
| A21 | Same, f7579: foreclaws meet a dark slot rather than compressed gritty slush. Life/Ground. | No scoped take. |
| A22 | Mended at f7234/f7668: thinner forked channel, localized contact and downwind material. Storm. | `dbb0c92`; `d7f8f04` adds the short afterglow. |
| N1 | Same, f8090 standing pad line remains black with little displaced grit. Separate from the authorized later walking retime. Life. | `5eb2a90` |
| N2 | Same, fold/stretch on the inside wall/lip. The approved wall is protected. Ground. | No edit to the approved wall. |
| N3 | Same for physical seating, f7990: near belly shadow is tighter; far pad still clears unbroken ice. Ground berm withdrawn, Life localized contact kept. | `5eb2a90`, temporary `d2cbb1c`, inverse `34c5b7b`. |
| N4 | Mended at f8090: hood of white frost is no longer a flat plate; pad hair is visible. Life. | `5eb2a90` |
| N5 | Mended versus Look 2; same as start rather than a gain. f7234 box (1770,1260,560,610): steep brown triangular face restored, long upper edge remains planar. Ground. | Regression in `2a09161`; repair `e958f43` from `004cb22`. |
| N6 | New/worse in Look 3 at f7990; the addendum finds the broad black crush gone, with varied strands and rime held. The coat does not exactly match start's luma. Life. | Onset `f297f84`; narrow dry-coat undo `17d470d`. |

## Done

- **Engine and controls:** `47aa3cb` took Mend 1 and has the same tree as start2. All final HD/UHD comparisons were refreshed from start2 before reuse. Stock Look throughout: no shoulder/toe/split/print, grain, optical additions, focus discs or halation.
- **Storm:** `dbb0c92` (`87fb052`) shaped A22's lightning channel and strike vapor. `d7f8f04` gives Preview 13 #3 a short fading contact tail around f7680–82, with the same cast/channel/chips and the independently lit right-horn plume. `1dfd3e3` (`658e208`) broke the sea edge and lee bank A15/A16; `7e204cf` (`5e5a061`) added shadowed lower cloud folds and mist at the base of far fins (A16/A10). Dusk retained. Storm V4 `79996a1` was an identical picture and did not need a take.
- **Life:** `f297f84` kept curved resting coat and changed frost/underwool primitives, not the carcass groom. `5eb2a90` took the one authorized gait update: f8168–8270 later rear pad plant, load, coat lag and toe roll (Preview 13 #1). It kept path, camera and basic articulation; standing-pad frost was confined and N4's flat plate removed. Same merge adds only local N3 belly and pad shadow, not body translation. `f5cfd13` (`141f6a6`) makes the f7418 skin transparent and torn across, with distinct edges and veins; cliff anchors and flight do not move.
- **Ground:** `2a09161` takes corrected V1 `223c3c2`: nonrepeating packed drifts, angular seated ice and broken wet glints, not floating shards. `e958f43` restores the exposed brown face of N5 via facet-normal shading, retaining A1. `d2cbb1c` temporarily tested the N3 contact bed; `34c5b7b` reverses its three files exactly, retaining Life AO/pose. f7990 final UHD after the inverse was byte-exact to the earlier pre-bed Life-contact draw.
- **Sky:** `e278e55` (`34190fb`) separated exit powder by depth, without curing A8's distant geometry. `97f9195` (`eaa7964`) gives the f7592–7656 rock two low snow streams and a subtle sheltered wake (Preview 13 #5, previously MOT4). A modest motion gain, negligible in the still. Sky V4 had no picture revision.
- **Motion not taken:** Preview 13 #2 resting breath/settle and #6 lead bow held; no changes to the tether flight. #4 long coherent far shoulder remains unconfirmed by the later A16/A10 stills. #7 curtain fingers not begun. Do not conflate the pinned plant in the late follow with N1's standing toe line.

## Still wrong, worst first

- **f7579 scar and lower body:** Smooth resin, hard black slot at the claws, and wet blur where the approved plate has broken angular ice, gravel and dirty slush edges. Only the depth of the far air clearly closed here; A5 was never begun. More procedural gloss is not that substrate.
- **f7990/f8090 cave:** f7990 has no depressed crust or convincing far-pad seat; the sculpted lip became a separate wedge, especially f8032. The protected wall keeps its texture, but the cutout fin, broad brown wall streaks, blunt ice and small dark huddle still differ from the reference. Recover controls and coat tone before proposing any new body or floor geometry. Brightness is not a surrogate for contact.
- **f7418 cliff and wide sails:** Close skin is mended in the original box, but thick anchors, straight cliff cuts and f7234 pale ribbons remain. The approved cliff holds irregular ledges and rooted ties supporting thin violet-lit edges; a more transparent sheet is not a cliff fix.
- **f7234/f7668 landscape depth:** N5's wave setback is gone, not the existing planar cuts or stepped fins. Softer fog/deeper banks cannot give the approved leaning rock blades their geometry. Foreground f7668 remains a soft diagonal ramp, not a blurred crag in separate shelves.

## Held versions and remaining decisions

- **Ground original V1 `f2f0df298adb6ad88ac82628dfd9a4f94181d96a`:** Held for dark, beveled floating chips. Latest corrected source `223c3c2` was taken instead.
- **Life combined groom `e154a55` (A11):** The carcass scout made f7579 M3 .7476 / .7288 against a .75 minimum. Only the scoped resting coat from its corrected descendant `dd639e9` was taken. Do not restore the old combined picture from history.
- **Ground `b294f17e` / lead `d2cbb1c`:** N3 sculpted bed was removed. First dry-material V4 scout was held with no commit; f7990 still read as a dark wedge and f8032 a separate mound. No berm or enlarged AO in a fallback.
- **Ground `b5a48bdc` and `4261c459`:** Superseded refs, not taken; alternate criss-cross merge base listed Life paths. Clean `agent/p15-spine-ground-r3-clean` offered `004cb22` then `ace2a67`, with exact named-file comparisons, and was taken.
- **Sky V1 / print look:** No picture take. No stock Look fields enabled. Storm A20 and the tether load scout were not submitted as accepted picture.
- **Tone-only reversals after report 3:** See “Final take and measures” for exact decisions and First Parent results. Do not use R3 itself as a picture freeze, since it still contains both tone setbacks.

## What to try next

1. **f7579 substrate:** Separate draw-only height and gloss from the carcass pose. Establish a few irregular exposed planes with granular slush rims before tiny glints; compare at 400 px and native, and verify exact integrated M3 at f7579 stays at least .75. Keep wound opening, right crop and frozen pose.
2. **f7990/f8090 contact and cave:** Retain only the tight Life belly/pad shadow. Separate negative contact geometry and granular displaced rim from the existing wet floor; the previous upraised lip reads as a mound. Test the native pad, floor beyond it and f8032 as well as f8090. Use flash-free matched controls; keep the approved wall and selected late walk.
3. **f7418 cliff and distant sails:** Locate true cliff cavities separately from normal texture before changing the straight slots. Treat the close accepted A6 material as a witness, not a reason to change flight, anchors, or every far skin at once. Use a shorter thin veined edge and one or two staggered visible tears at viewing size while preserving the approved profile.

## Traps and registrations

- **Protected:** Cave wall `b3811375`, tether-kite flight paths, and the original cave gait outside the explicit f8168–8270 pad-load authorization. Keep entrances, beat, camera, cut, near/far parallax, dusk, and separate right-horn plume. No eyes, ears, living faces, people or text. No shared source edit by this unit.
- **Native:** Pinned Chrome for Testing 147.0.7727.15. No render/build/measure overlap on one machine. N3 f7990 rendered crop (1460,1230,620,405); approved-left starts at (820,1190). Both start and candidate f7990 are outside the strike-cast windows. Protected wall and sky control did not darken. Pinned luma reference: rounded 8-bit sRGB Y' with weights .2126/.7152/.0722. ROIs coat (1585,1380,280,132), belly (1580,1525,330,42), floor beyond (1850,1565,230,95), far floor (2540,1660,210,200), wall (1000,950,325,295), sky (2280,600,130,120).
- **Caps and routes:** UHD draft s/sample at f7234/f7579/f8090: start 24.70/34.90/29.06; caps 35.57/50.26/41.85 (+44%). R1 24.68/34.81/29.56; post-R2 at `7e204cf` 25.33/34.19/30.16. Picture assets 143,930,040 B at start and report 3, +0 B vs 8.9 MB. f7579 floor recheck after any changing merge. Exact fetched hash on the shared-sheet merge line, one push attempt then a verified whole-range bundle. User remains sole author; exactly one final Perplexity trailer on every new commit including merges. The inherited `5c8c8c94` is untampered old ancestry. No rewritten history or force push.
- **Report 3 proof:** All five approved-left keys from `34c5b7b`; f1241 and f4409 each byte-identical to their draft guards, f7234 repeated 3/3, final-UHD invalid 0, TypeScript/build/G8 clean. Local proof folders `out/work/{before,rep1,rep2,rep3}` and `out/work/f7990-first-parent`. Do not use final UHD evidence from before Mend 1.

## Final take and measures

The unflashed final-UHD f7990 first-parent trace separates two regressions. ROI order is coat/belly/beyond/far/wall/sky:

| First parent | f7990 native medians | What it establishes |
|---|---|---|
| `dbb0c922aef80f92a5636f92279e792f598bd048` | 39/31/18/62/20/88 | Whole frame byte-exact to start. Retains Storm A22 and is the last pre-setback first-parent fallback. |
| `f297f8406071187847b776928b77f223b7f86c50`, `d7f8f04`, `1dfd3e3` | 20/30/18/62/20/88 | Life A3 resting groom introduces the coat loss; neither following Storm take changes it. |
| `2a09161cdc76c11b24222678ebbef83e1179a7a9`, `e278e55` | 20/16/14/41/20/88 | Ground V1 introduces the floor and mixed belly-strip loss, before Life's localized contact. Sky leaves those medians unchanged. |
| `f5cfd13`, then `34c5b7b` | 19/19/15/41/20/88 | The later sculpted bed is not the cause of either main setback. Its exact inverse returns this pre-bed picture. |

Report 3 is the full proof checkpoint. Its f7579 measure was 0/31.89%/.7878 (M1/M2/M3; .75 floor). Post-R2 f7418 at `97f9195` measured 0/46.77%/.9109. f7234 was measured on start2 only: 0/96.98%/1.0597. Lead did not measure f7668 or f8090. The final tone-only decisions are below; do not attribute the earlier measurements to these later drafts.

- **Life V4:** `17d470dd62e5f2931659d7b08d78b845654bd327` takes `agent/p15-spine-life` at `31e8c64b57e7ce3b8777914ec3cec779eae53df5`, merged on a draft look, not measured by lead. The only change is dry foreground prone fiber dye and undercoat diffuse return; retained varied hair, frost, near pad, pose and separate localized contact. Builder final-UHD coat median 35, versus 39 start and 19 R3, and f8090 standing box unchanged. Builder f8090 29.17→29.99 s/sample (+2.8%). Scratch TypeScript/build pass; the integrated f7579 draft and final UHD are both byte-exact to R3.
- **Ground V4:** `a8098e0538bffc2d7bcb78bd83c04b5a042b5ad5` takes `agent/p15-spine-ground-r3-clean` at `121924317ec3e2105431d4f1c9f7f49cc0323621`, merged on a draft look, not measured by lead. One land shader restores start's wet material across the flat canal run by the prone pad, ending before the fractured toe and excluding the bank. No geometry, AO, light or Life change. Builder f7990 final-UHD 3/3 byte exact and invalid 0; native far-floor 62 and mixed belly strip 32. Standalone f8090 whole PNG byte-exact to R3, M3 1.122529. Builder draft UHD 24.56/35.49/29.72→25.24/35.01/30.65 s/sample. Scratch TypeScript/build pass. Final draft comparisons are in `out/work/look-v4-{life,ground}`; both are against the same f7990 R3 draft.
- **Combined key collateral:** On `a8098e0`, f7234, f7418, f7579 and f7668 preview drafts are byte-exact to R3. Final UHD f7579 is byte-exact to measured R3 as well, retaining its .7878 against the .75 floor. At f8090 the visible change is lighter dry strands in the near-left prone coat. Every RGB change greater than one code value lies in x=0–154/y=337–539 of the 960×540 draft; x=375 and rightwards are pixel-exact. No visible change to the standing walker or glints, and neither the N4 frost plate nor a physical contact fix appears. The latest original key sheet and unchanged off-unit guard, repeat, invalid and G8 evidence are still R3; the combined key checks do not replace that proof pack.
- **Final native read:** Eye's formal Look 3 addendum independently drew exact `a8098e0538bffc2d7bcb78bd83c04b5a042b5ad5`, pinned browser, clean 3840×2160 final. Whole f7990 versus start2: BETTER (estimate remains 4/10). The six exact medians are 35/32/18/62/20/88 against start 39/31/18/62/20/88 and R3 19/19/15/41/20/88. Some local shoulder clumps remain four code values short of start, but the broad black crush is gone and rime and separation remain. Floor tone and wider wet readability return; the local under-belly shadow is retained. f7990 glints in the restored flat strip are reduced relative to R3, but the raised right toe and farther glints remain. N3 physical seating is still same; the far pad is above ice. Three consecutive native frames f7990–7992 were clean, with no independent flicker or one-frame softening in the checked strips. Neither f7234 nor f7418 was redrawn at native for the addendum. Do not present the f7990 restoration as a new contact or floor-texture gain.
- **Film offer, option (1):** Take the exact joined picture `a8098e0538bffc2d7bcb78bd83c04b5a042b5ad5` from pushed `agent/p15-spine-polish`; later commits are handover text only. No wholesale or geometry revert was needed. If the film build disqualifies it, use verified first parent `dbb0c922aef80f92a5636f92279e792f598bd048`, not the darker R3. Retain all R3 proof labels and run full final film measurements at freeze. Zero new picture asset bytes.
