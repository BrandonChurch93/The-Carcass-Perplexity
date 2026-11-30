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
