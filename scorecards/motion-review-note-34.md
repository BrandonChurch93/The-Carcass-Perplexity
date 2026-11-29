# Animal motion review: Preview 07

This is a production audit, not a scored round or a pass. The delivered file is the current 960×540, 30 fps, 197.7-second review cut. A full decode completed without errors; that checks the file, not the animation. Picture, config, public assets, and cut inputs were unchanged from the preview build. The existing soundtrack and words were left in place.

## What the picture shows

| Place | Evidence from the existing cut | Next check |
| --- | --- | --- |
| Ribs, opening | At 0:00–0:01.2 the main flyer changes wing pose but stays near the same screen area. The later left/up movement competes with spray, while most other flyers are small. The birds are present; their flight path needs to read sooner. | Compare the same opening at speed and frame by frame. Keep a clean silhouette against sky for at least one sustained flight beat, with a clear path relative to rock and unsynchronized wing phases. Leave the camera, water cues and approved composition in place. |
| Ribs, shore | At 0:28.3–0:30.5 the near feeder lowers its head and disturbs the water. Farther feeders stay in similar poses. | Keep the near action. Check whether the background animals repeat or hold in sync, and whether feet and water contacts agree. |
| Heart | In the 0:42–0:48 wide the striders' poses look similar as the camera approaches. At 0:50–0:54 the near and right striders visibly change legs and neck poses. | Prioritize the wide, separate its gait phases, and check ground contact before modifying the clearer closer beat. |
| Breath | At 1:25–1:29 the near-center wader lifts a leg and raises its neck, while a second animal stays lower. | Keep the varied actions. Use a native-cadence crop to check the lift, contact and reflected pose. |
| Blood Marsh | At 1:45–1:49 the big wallower dips its head and sways slowly; the smaller animal barely changes. The later foreground lift around 1:54 is clearer. | Give the small animal an independent weight shift and make the big animal's weight read in the mud. Do not force a walk into a wallow. Compare the later lift for smoothness. |
| Spine exterior and snow cave | The dark exterior silhouettes near 2:02–2:04 change, but are too small for a gait judgment. In the cave the walker is there from 2:11 and alternates low shapes under its coat around 2:15–2:17. The rear view, fur and dark floor obscure individual steps. | Make the single walk read without enlarging it or changing the cut. Inspect foot separation, load transfer, floor contact and progression against static floor features. |
| Eye | At 2:27.4–2:31.1 the near drinker lowers its neck and holds; most of the flank and leg silhouettes behind it barely change while water and framing do. The direction of camera parallax is not evidence of sliding. | Check the single drinker near 2:23, then give the group staggered neck, breath and weight changes. Compare planted toes against the lakebed, not the moving reflection. |
| Reveal | No living figure resolves at the orbital scale. | Not a creature-gait item. Compare storm and cloud drift separately in the established Reveal polish. |

## Verification before merge

- Spine native-frame follow-up: baseline frames 8159–8164 show a sudden growth and backward jump of the lead walker between 8161 and 8162 (136.0167–136.0333 seconds) against the continuous cave. The Spine builder's root trace reports approximately 0.73 m backward in that frame interval at a sampled canal-basis flip. Treat this separately from gait readability. Require matched native frames and world/projection continuity before taking a seam fix, and reject a gait change with unresolved plant reach. Neither has landed.
- The broad Spine gait trial shows cleaner gaps between legs at 135.4–136.2 seconds in its still comparisons, but the walker travels materially farther right. Its builder's audit found a 14.7 cm planted-sole reach miss at frame 8139. Hold the broad gait. The seam-only trial is independent.
- Compare the same before and after windows with the same cut, playback rate, camera, grade and crop. Check both normal speed and dense individual frames. Do not infer a hold or slide just from sparse samples or a moving reflection.
- For walk cycles, watch one full stance-to-swing transition on both sides, the foot at landing and takeoff, and the torso loading the planted leg. For flyer motion, check continuous travel relative to background, wing silhouette through the stroke, and separation from spray.
- A scene can contain quiet animals. The goal is believable weight and distinct timing, not constant activity. Keep the original approved views, eyeless designs, quiet pauses and sound.
- Run the existing machine checks and relevant quality measures on any changed keys before a merge. Screen the assembled new preview across the entire timeline afterward; a clean opening and cave do not certify the rest.

## Next full preview

The 112 Preview 07 picture chunks and sidecars are available, each with the pinned browser version. The preview assembler compares engine, unit hashes, span, tier, format, rate and browser; reuse only chunks it accepts without modification. The source chunk counts are Ribs 23, Heart 16, Breath 14, Blood Marsh 13, Spine 13, Eye 13 and Reveal 20. Rebuild the invalidated chunks on separate machines from the exact merged picture commit and join with the existing soundtrack and caption timing. Do not relabel old evidence or overwrite the already shared Preview 07. Keep rendering off the Builder machine: free disk is below the renderer's 3 GB working floor.
