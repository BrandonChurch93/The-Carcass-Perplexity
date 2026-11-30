# The pictures of the land

The ground of the rise is drawn from the Builder's four nested satellite maps (`public/assets/reveal/maps/`, recipe in `assets-src/reveal/maps/RECIPE.md`). This folder makes what the shader needs beside them: the relief of each map as slopes, the shore and the light. In the second wave it also holds two regions of the maps drawn again as country (the last two sections), which `make_country.py` lays into maps a, b and c before the relief is made.

## `public/assets/reveal/land/talus-a.jpg`, `talus-b.jpg`, `talus-c.jpg`, `talus-d.jpg`

Made by: `assets-src/reveal/land/make_talus.py` on Python 3 with NumPy, SciPy, Pillow and numba.
From: the four `public/assets/reveal/maps/map-*-h.png` and their widths from `maps.json`.
Command: `python3 assets-src/reveal/land/make_talus.py`.
Why: split-flow downslope accumulation into eight neighbours and erodibility-dependent cutting give the lower slopes their own structure separately from the painted ridge lines. The shader blends these slopes with the existing relief; the original maps still own crests, height, shore, and the night and orbital body. Red and green encode the two normal gradients, and blue, runoff. No colour is baked in. JPEG uses no chroma subsampling.
Cradle refinement: `LEVELS=cd python3 assets-src/reveal/land/make_talus.py` runs only the two close maps (2560 × 1440 for c, 3072 × 1728 for d). The bake derives headwaters, gullies and ravines from the same split-flow field. A local structure tensor separates the narrow heads from the broad accumulation field and rejects rounded runoff pockets. The blue channel contains only the connected threads; the gradients change only beneath them and otherwise inherit the V1 escarpments. These maps supply shading and runoff only, not elevation or shoreline placement.
Date: 2026-11-30.

## `public/assets/reveal/land/provinces.png`

Made by: `assets-src/reveal/land/body/make_provinces.py` on Python 3 with NumPy, SciPy and Pillow.
From: the orbital `body-relief.jpg` elevation, `shore-a.png`, and the fixed Heart and Breath anchors in the widest key.
Command: `python3 assets-src/reveal/land/body/make_provinces.py`. The fixed 1024 × 714 footprint is (1480, 1000, 1190, 830) master px.
Takes: one computed recipe with fixed seed 149; repeated bakes match byte for byte.
Why: lava fronts advance down dry terrain, pool in low country and attenuate as they cool; the Breath's carbonate collects on benches rather than across the throat's steep walls. Red is basalt coverage, green the younger flow fronts, and blue limestone abundance. The PNG encodes data, not rendered colour or light. The existing lake bathymetry also carries into the orbital ground treatment without changing the shoreline.
Date: 2026-11-30.

## `public/assets/reveal/land/bathymetry.jpg`

Made by: `assets-src/reveal/land/lake/make_bathymetry.py` on Python 3 with NumPy, SciPy and Pillow.
From: `public/assets/reveal/land/lakebed.png`, used without modification.
Command: `python3 assets-src/reveal/land/lake/make_bathymetry.py`.
Why: keep the signed shoreline separate from the underwater floor. The enclosing slope is shaped by near and far bank distance; the silt and delta fans carry shallower tongues over it. Red encodes square-root depth (full scale 42 km in the shader's illustrative domain), green sediment fraction, blue roughness. This is a synthetic bed, not a survey. The shader gives it wavelength-dependent attenuation and the existing sediment hook stays as its own pigment feature. JPEG uses no chroma subsampling.
Date: 2026-11-30.

## `public/assets/reveal/land/relief-a.png`

Made by: `assets-src/reveal/land/make_relief.py` on Python 3 with numpy, scipy and Pillow.
From: `public/assets/reveal/maps/map-<level>-h.png` (the height) and `public/assets/reveal/maps/map-<level>.jpg` (only how light the water is).
Prompt or command: `python3 assets-src/reveal/land/make_relief.py` from the root of the repo (under a minute).
Takes: not generated. The numbers at the top of the script were set by looking at the keys.
Why this one: the shader lights the land from a slope and never differences a stored 8 bit height, which is what gave the first owner's close frames their contour banding. Red and green are the slope on x and y (0.5 is level), taken in floating point after a small blur, with the step at the coast taken out. Blue over 0.3 is the height of the land; blue under 0.25 is water and how shallow it is.
Date: 2026-11-26

Each file has the size of its map: when a larger copy of a map arrives under the same name, run the script again.

Third wave: the land no longer reads this file (it reads `relief-<level>.jpg`, next heading) and levels b, c and d of it are removed. Level a stays as it was, byte for byte, because the sky reads its blue channel (`src/places/reveal/sky/index.ts`, `assets-src/reveal/sky/make_banks.py`, `make_cover.py`). The script still writes all four; only `relief-a.png` is kept.

## `public/assets/reveal/land/relief-{a,b,c,d}.jpg`

Made by: `assets-src/reveal/land/make_relief_native.py` on Python 3 with numpy, scipy and Pillow.
From: `public/assets/reveal/maps/map-<level>-h.png` (the height), `public/assets/reveal/maps/map-<level>.jpg` (only how light the water is) and `public/assets/reveal/land/basins.png` (the pools, cut as bowls).
Prompt or command: `python3 assets-src/reveal/land/make_relief_native.py` from the root of the repo (about six minutes for the four levels; `LEVELS=ab` bakes some, `PREVIEW=1` also writes a lit picture of each under `out/work/`).
Takes: not generated. Five passes of the numbers at the top of the script (the size worked at, the unevenness, the depth of the cut), each judged on a lit preview and on frames 9675, 9739 and 10027.
Why this one: the second wave's relief was the slope of an enlarged 1672 px painted height, so every level was soft and the only fine structure was the colour map's combed strokes. Here each level is worked at 3072 x 1728: the height is made uneven at sizes that are a few texels to a few hundred texels of that level and anchored in the world (so two levels agree where they overlap), the pools of `basins.png` are sunk as bowls with a low rim, water is traced down it (pits closed, eight neighbours, the count of cells that drain through each) and the land is cut where water gathers, deeper where more gathers and less on the crests. The slopes are then taken as before: red and green the slope on x and y (0.5 is level), blue over 0.3 the height of the land, blue under 0.25 water and how shallow. Stored as JPEG at quality 86 with no chroma subsampling: 3.4 MB for the four against 10.3 MB for the PNGs, and at that quality the coast code in blue shows no speckle (looked at on 9675 and 10027 at uhd).
Date: 2026-11-28

## `public/assets/reveal/land/body-watersheds.jpg`

Made by: `assets-src/reveal/land/body/make_body.py` with numpy, scipy, Pillow and numba.
From: the existing orbital height in `body-relief.jpg`, albedo in `body-colour.jpg` and dry terrain mask in `shore-a.png`. Same footprint and registration.
Prompt or command: `STAGE=watersheds python3 assets-src/reveal/land/body/make_body.py`.
Takes: computed from deterministic seed 5193.
Why this one: three geomorphic scales separate resistant spurs, broad ridges and floodplains. The left pane packs new normals and a three-ray, multiscale directional horizon that retains coherent cast shade without making each short side cut equally dark. The right pane packs albedo by exposed stone and alluvium; a spill-filled height field partitions discharge across adjacent downhill directions to connect tributaries, floodplains and mouth deposits. Both panes have mip gutters. It changes the daylight interior only as the camera reaches orbit; the original coast, water and night body remain the sources.
Date: 2026-11-30

## `public/assets/reveal/land/basins.png`

Made by: `assets-src/reveal/land/basins/make_basins.py` on Python 3 with numpy, scipy and Pillow.
From: `references/approved/7-reveal/reveal-2-skull-massif.jpg` and its window in the master from `references/approved/7-reveal/pullback.json`. The picture is measured, not copied: where it has dark round water. No pixel of it is read as colour.
Prompt or command: `python3 assets-src/reveal/land/basins/make_basins.py` from the root of the repo (a few seconds; `PREVIEW=1` writes what it found over the picture under `out/work/basins/`).
Takes: not generated. Three passes: a detector of dark blobs (it took mountain shade for water), then 20 seed ovals measured on the picture and each traced by a threshold of its own, then 19 (the great north basin is the shader's own crater lake and was drawn twice).
Why this one: the second approved picture is a field of dark round basins and the film had long ridges there. This is where those pools lie, 2048 x 1152 over that picture's window (0.45 km a texel), as one channel in the code of `shore-*.png`: the signed distance to the shore, 0.5 on it. The shader draws them with the lake's water model and `make_relief_native.py` sinks the ground under them. The lake of the Eye and its two pools are left out (they are `lakebed.png`).
Date: 2026-11-28

## `public/assets/reveal/land/lakebed.png`

Made by: `assets-src/reveal/land/lake/make_lakebed.py` on Python 3 with numpy, scipy and Pillow.
From: `references/approved/7-reveal/reveal-1-above-the-lake.jpg` and its window in the master from `references/approved/7-reveal/pullback.json`. The picture is measured, not copied: where it has water, how much amber stands in that water, where the feeder's mouth lies. No pixel of it is read as colour.
Prompt or command: `python3 assets-src/reveal/land/lake/make_lakebed.py` from the root of the repo (about a minute and a half).
Takes: not generated. Four passes of the numbers at the top of the script, each set beside the first approved picture.
Why this one: the lake of the Eye was a round of constants broken by noise, its shore a bent circle that stood about a sixth too wide on the west. This map is the bed of the lake and of the two pools in that window, 2048 x 1152 over the window of the first approved picture (0.123 km a texel). Red is the signed distance to the shore in the code of `shore-*.png` (so the depth of the water is read from it, and the shore under the mist of the north east wall is traced by hand along the wall's foot). Green is how much silt stands in the water, drawn along the way the water turns so it frays into threads, and on land the silt of the nearest water, which says where the shore is stained. Blue is the pale bars of the delta at the feeder's mouth, a fan that branches, seeded.
Date: 2026-11-27

## `public/assets/reveal/land/shore-{a,b,c,d}.png`

Made by: `assets-src/reveal/land/make_bake.py` on Python 3 with numpy, scipy and Pillow.
From: `public/assets/reveal/land/relief-<level>.png` (blue: land or water) and `public/assets/reveal/maps/map-<level>-h.png` (the height the rivers drain by).
Prompt or command: `python3 assets-src/reveal/land/make_bake.py` from the root of the repo (under a minute).
Takes: not generated. The numbers at the top of the script were set by looking at the keys.
Why this one: the coast has to be a line with a shelf, a wet edge and surf, and a line needs a distance, not a mask. Each file stores the signed distance to the nearest coast (0.5 is the coast, land above, water below), measured in floating point; the rivers found by drainage are cut into levels a and b with their widths and delta fans.
Date: 2026-11-26

## `public/assets/reveal/land/light-{a,b,c,d}.jpg`

Made by: `assets-src/reveal/land/make_bake.py` on Python 3 with numpy, scipy and Pillow.
From: `public/assets/reveal/maps/map-<level>-h.png` (the height) and `public/assets/reveal/land/relief-<level>.png` (land or water).
Prompt or command: `python3 assets-src/reveal/land/make_bake.py` from the root of the repo (under a minute).
Takes: not generated. The numbers at the top of the script were set by looking at the keys.
Why this one: red is the height of the horizon toward the azimuth of the sun, so the shader compares it with the sun's height and the shadows lengthen as the day ends; green is how much sky a point sees; blue marks water shut inside the land. A fixed shadow would have stood still through the ending.
Date: 2026-11-26

## `assets-src/reveal/land/chest/chest-take3.jpg`, `chest-take3-h.png`

Made by: the image model behind `generate_image` (through Perplexity, the tool's default model; the tool did not return the model's name), then `assets-src/reveal/land/make_country.py` on Python 3 with numpy, scipy, OpenCV and Pillow.
From: the rectangle 1950, 1022 to 3486, 2046 of the master (the chest) cut out of `public/assets/reveal/maps/map-a.jpg` as it stood at commit 6e539cf, one px of the picture to one px of the master (1536 x 1024), and the real photograph `references/drafts/working/real/orb-modis-arabia.jpg` as the standard. `chest-take3-h.png` is the same model's reading of `chest-take3.jpg` with prompt `h` of `assets-src/reveal/maps/prompt-levels.json`, kept as 8 bit grey.
Prompt or command: STATED from the builder's notes, the calls' strings were not written to a log. "Edit the first image, a straight-down satellite view of a region about 1,300 km wide. The central valley with its river and the range along it stay exactly as they are, and the outer tenth of the picture stays exactly as it is. The country on both sides is drawn again as two orders of mountains. Six of the long ranges of the reference remain on each side as great ranges, each a continuous line of snow and pale bare rock, most of them 300 to 450 km long, of unlike length, spacing and bend; two of them are broken in the middle with the outer half shifted sideways. Between them lies lower country without snow: oblique ranges, foothills, and valley floors of unlike width. Same colours as the first image, orthographic, soft light from the upper left, as real as the second image, a photograph. No text." Then `python3 assets-src/reveal/land/make_country.py`, `make_relief.py`, `make_bake.py` (LEVELS=abc for the three maps that changed).
Takes: 5 of 6. Take 5 (from the first map, asked to keep the parallel ranges and leave five or six a side great) turned the ranges along the valley and fanned them from the neck: not used. Take 1 (basin and range, no two ranges alike, three broken, two merged) lost the ribs altogether at frame 10027. Take 2 (the same from a warped, blurred guide) came out as river country. Take 4 (about six ranges a side, one forked, one pair merged into a massif) broke the figure more than take 3 at 10027. All four were tried in the build at frames 9756, 9841 and 10027.
Why this one: on the Builder's map each rib is one even pale range, all of one spacing, and from frame 9700 that is a ribcage (Brandon's note 10, the lead's list item 1). Take 3 reads as mountain country at 9756 and 9841 and still holds a ragged figure of ranges at 10027. It is laid into map a and into the part of map b that holds it (b is the take enlarged 1.56 times: softer there than b's own detail).
Date: 2026-11-26
Now: these two files are no longer laid whole. They are the eastern part of `chest.jpg` and `chest-h.png` (next section).

## `assets-src/reveal/land/chest/chest.jpg`, `chest-h.png`, and through them `public/assets/reveal/maps/map-{a,b}.jpg`, `map-{a,b}-h.png`

Made by: `assets-src/reveal/land/chest/blend_first.py` on Python 3 with numpy, OpenCV and Pillow, then `make_country.py`, `make_relief.py`, `make_bake.py`.
From: the rectangle 1950, 1022 to 3486, 2046 of the master cut out of `map-a.jpg` and `map-a-h.png` as they stood at commit 6e539cf (the Builder's chest, its ranges parallel, leaving the valley of the spine along its length), and `chest-take3.jpg`, `chest-take3-h.png`.
Prompt or command: `python3 assets-src/reveal/land/chest/blend_first.py` from the root of the repo (the first map west of 0.6 of the width, take 3 east of it, over a seam 140 px wide that wanders by smoothed noise, seed 7), then `LEVELS=ab python3 assets-src/reveal/land/make_country.py && LEVELS=ab python3 assets-src/reveal/land/make_relief.py && LEVELS=ab python3 assets-src/reveal/land/make_bake.py`.
Takes: 1, computed.
Why this one: with take 3 laid whole the chest's pale ranges splayed from the neck like a river fan at frames 9756 and 10027, and at 400 px no ribcage was read (the lead's last order, and the approved pictures reveal-3 and reveal-4 hold parallel ribs). The first map's ranges leave the spine along its length. That they are not one even comb is now the shader's work: `pick` in `src/places/reveal/land/index.ts` lets pale rock stand on some of them and on a part of their length only.
Date: 2026-11-26

## `assets-src/reveal/land/hip/hip.jpg`, `hip-h.png`, and through them `public/assets/reveal/maps/map-a.jpg`, `map-a-h.png`

Made by: the image model behind `generate_image` (through Perplexity, the tool's default model; the tool did not return the model's name), then `assets-src/reveal/land/make_country.py` on Python 3 with numpy, scipy, OpenCV and Pillow.
From: the rectangle 2999.18, 1699.33 to 3999.87, 2449.2 of the master (the country south of the spine by the pelvis, and the thigh) cut out of `public/assets/reveal/maps/map-a.jpg` as it stood with the chest laid in (774 x 580 texels, enlarged twice for the model, kept at 1000 x 750). `hip-h.png` is the same model's reading of `hip.jpg` with prompt `h` of `assets-src/reveal/maps/prompt-levels.json`, kept as 8 bit grey.
Prompt or command: "Edit the first image, a straight-down orthographic satellite view of mountain country about 850 km wide. Keep everything as it is, in place and in colour: every mountain range, ridge, valley, river, forest, the white salt pan with red pools at the top right, the sea and the coasts at the bottom, and the outer tenth of the picture exactly. Change two things only. First: the smooth orange and cream sand field with swirled streaks at the left of centre is now a high eroded massif of pale bare rock: a broken summit ridge with many sharp branching spurs and deep dendritic gullies running down on all sides, dark shadowed ravines, scree fans at its foot, the same kind of rugged pale snowless mountains as the white ranges in the upper middle of the picture. Second: the smooth orange slope at the right of centre is now a long rugged mountain range running from the upper left to the lower right, with a sharp crest line, many side ridges and gullies on both flanks, pale rock on the crest and rust and tan on the lower flanks. No smooth, soft or blurred areas anywhere. Same sharpness, grain and colours as the rest of the first image, soft light from the upper left, no text, no border." Then `python3 assets-src/reveal/land/make_country.py`, `make_relief.py`, `make_bake.py`.
Takes: 1 of 6.
Why this one: on the Builder's map a field of sand lay there, and the shader takes the maps' warmth down: at frame 10027 it stood as one smooth cream dome south of the spine, and the thigh beside it as one soft pale slope (the lead's note after V2: airbrushed, give them relief). The take keeps every range, river and coast round them and gives both places crests, spurs and gullies of the kind the ranges beside them have. The top sixth of the picture, which holds the salt pan of the pelvis, is not laid.
Date: 2026-11-26

## `assets-src/reveal/land/lakes/lakes.jpg`, `lakes-h.png`, and through them `public/assets/reveal/maps/map-{a,b,c}.jpg`, `map-{a,b,c}-h.png`

Made by: the image model behind `generate_image` (through Perplexity, the tool's default model; the tool did not return the model's name), then `assets-src/reveal/land/make_country.py`.
From: the rectangle 1300, 330 to 2836, 1354 of `public/assets/reveal/maps/map-c.jpg` as it stood at commit 6e539cf (1536 x 1024, the massif above the lake of the Eye; in px of the master 1066.49, 1354.03 to 1490.24, 1636.53), and the approved picture `references/approved/7-reveal/reveal-2-skull-massif.jpg` for the look of its lakes. `lakes-h.png` is the same model's reading of `lakes.jpg` with prompt `h` of `assets-src/reveal/maps/prompt-levels.json`, kept as 8 bit grey.
Prompt or command: "Edit the first image, a straight-down orthographic satellite view of dry mountain country about 360 km wide. Keep everything as it is, in place and in colour: the great round crater lake at the bottom with its tan rim, the small lakes at the right, the sea inlet at the lower right corner, every range, valley and river, and the outer tenth of the picture exactly. Change one thing only: in the upper middle, where the snowy massif stands, there is now a lake district. A cluster of four dark deep lakes of unlike sizes and shapes: the largest an irregular oval about a third as wide as the crater lake, a second half that size and kidney shaped, and two small tarns, none of them round, set unevenly, none in line. Each lake lies in its own basin among the ridges, with a pale crenellated frilly rim of bare rock and dry silt terraces round it, short gullies running down into it, and deep dark blue-black water with a thin teal shallow margin, as the dark lakes and their pale frilly rims in the second image. The ridges between the lakes stay mountain country, as elsewhere in the picture. Same sharpness, grain and colours as the first image, soft light from the upper left, no text, no border." Then `python3 assets-src/reveal/land/make_country.py`, which lays only the window of the picture that holds the district (0.17 to 0.7 of its width, the upper 0.42 of its height).
Takes: 2 of 6. Take 2 (one long bent lake, one lobed lake, a tarn) was as good; take 1 has the more unlike sizes.
Why this one: at frames 9675 and 9700 the lake of the Eye and one dark basin beside it stood as two sockets of a face (the lead's list item 1). The approved picture reveal-2 has a lake district there: several dark lakes of unlike sizes with pale frilled rims, so no two pair. The lakes are real water in the maps at every height: the height picture is black on them, so the relief, the shore and the light are made from them like any other lake.
Date: 2026-11-26

## `public/assets/reveal/land/body-colour.jpg`, `body-relief.jpg`, `body-light.jpg`

Made by: `assets-src/reveal/land/body/make_body.py` on Python 3 with numpy, scipy, Pillow and numba (numba only makes the erosion fast).
From: `public/assets/reveal/maps/map-a-h.png` (where the bones stand and how high), `public/assets/reveal/maps/map-a.jpg` (the colour of the salt pan of the hips and of the water, kept), `public/assets/reveal/land/shore-a.png` (land or water: the coast is not moved), `relief-a.jpg` and `light-a.jpg` (the water's own values, kept; the old water of the strait).
Prompt or command: `python3 assets-src/reveal/land/body/make_body.py` from the root of the repo (about five minutes; `F=2` works at half size in under a minute; `STAGE=outputs` writes the pictures again from the kept height field under `out/work/body/`; `BODYW` sets how much of a bone's body is pale beside its crest line).
Takes: not generated. Seed 30. The numbers of the uplift, the erosion and the colours were set by looking at frames 10027, 11100 and 11743.
Why this one: the old maps of the wide level were pictures with relief guessed from their light and dark, so from orbit the ranges were soft smears and the country one brown fill. Here the whole continent is one height field worn by running water (uplift along the bones' middle lines, a filled surface, steepest descent drainage, stream power erosion, 60 passes at 4096 x 2305): every bone is a range with a crest line, spurs and valleys of unlike length that fork. From that one field: the relief in the encoding of `relief-a.jpg` (slope in red and green, height in blue; the strait's water kept where it stood), the light in the encoding of `light-a.jpg` (the horizon toward the day's sun, the open sky, the shut waters), and the colour of the country computed from height, slope, drainage and the distance to the shore, province by province (dark lava plain, olive plain, pale dunes, rust, dry fans, salt pans, damp valley floors, stained rock, pale crests, old snow on the highest only, a hairline of beach, dark rock on steep shores). No light is in the colour. The outer ranges of the chest are left dark so each side reads five or six ribs. Each bone keeps its mass: the whole breadth of the old bone is pale rock (the old height, blurred, between 0.36 and 0.68), stained where water runs in its gullies and where it rots, and the low country is kept under half its value, in brown, olive, rust and slate. The pan of the hips is a basin worn into the field with a broken shore (uplift taken down inside a ring of uneven reach, seed 37), and the old colour is kept on its floor only. One range a rib: the slope and the horizon of the light are taken from a land on which the broad form of each bone stands lower than it is (`RIBFLAT` 0.7 of the height between 6 and 22 cells of blur), so a bone is one pale band ridged by its spurs and not two lines with the crest's shade between; the lesser ranges of the chest toward the belly are lowered in the light the same way (`LESSFLAT` 0.75) and kept dark. The height in the relief's blue is the true one. The country west of the hips carries more rust (weight 0.6, fans 84,60,46), so the old rust land and the body's are near in colour where the one gives way to the other. Behind the beach lies a coastal plain, dark wet growth and grey flats within an uneven reach of 8 to 48 cells of the shore on low ground (seeds 41 and 42). The beach is on fewer reaches and on the land's side of the water only; the bed of a river is dark with silt. The shelves: under water the relief's blue is the old map's shallows or, where it is more, a shelf that stays shallow a long way off low shores (to 68 cells, `SHELF` 60, seed 43) and falls at once off high ground, barred (seed 44) and crossed by lanes of deeper water at a larger size (seed 45), so no shelf is one sheet of one depth. `PAL=b` draws the second palette of the low country (green and slate) for a choice and is not the committed picture.
Date: 2026-11-28
