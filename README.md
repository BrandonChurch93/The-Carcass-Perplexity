# The Carcass

## The film

The Carcass is a narrated film of about three minutes. A grim voice walks through a strait under stone ribs, a lake of fire, a shelf that breathes, red salt flats, a ridge above the storm and a lake with no bottom. Then the camera rises without a cut, and the land is the body of a dead titan.

Every frame is drawn in three.js. The master is 3840 x 2160 at 60 frames a second. The film is finished at its limit of three rounds and not by the pass bar. Brandon watched the joined 4K review copy 2 and approved its quality. See [the build log](kit/PROGRESS.md) for the status and the record of his review.

This repo holds the source and build plan. Start with [the kit](kit/00-README.md), [the build rules](AGENTS.md) or [the kickoff guide](kit/10-KICKOFF.md). The settings and approved picture keys are in [the config](config/showcase.json).

## Review page

Watch the film on [the public review page](https://www.perplexity.ai/computer/a/the-carcass-review-page-7QI3VL4UT7SHInYTED6jvw). The separate [published build](https://www.perplexity.ai/computer/a/the-carcass-xp_kROepRIapoVuOG1cmNw) is behind the owner's sign-in. Its Review page link opens the working `review.html` beside it. The player and review flows are in [FLOWS.md](FLOWS.md).

## Deliverables

The harness keeps the finished film files and the full-size card loop in `deliver/film/`, and the card loop's web copy and the card still in `deliver/` itself. Their names come from `export.files` in the config: `the-carcass-4k60.mp4` for the master, `the-carcass-1080p60.mp4`, `the-carcass-preview.mp4`, `card-loop.mp4`, `card-loop-web.mp4` and `card-still.jpg`. The local renderer on a Mac writes all of its files to `deliver/film/`. A clean clone has no `deliver/` folder. Film files are never committed. Download the copies below from the [review-copy-2-split release](https://github.com/BrandonChurch93/The-Carcass-Perplexity/releases/tag/review-copy-2-split).

| File | What it is | Bytes |
| --- | --- | ---: |
| [The-Carcass-Review-Copy-2-3840x2160-60fps.mp4.part1of2](https://github.com/BrandonChurch93/The-Carcass-Perplexity/releases/download/review-copy-2-split/The-Carcass-Review-Copy-2-3840x2160-60fps.mp4.part1of2) | First half of 4K review copy 2, 60 fps | 1,125,076,818 |
| [The-Carcass-Review-Copy-2-3840x2160-60fps.mp4.part2of2](https://github.com/BrandonChurch93/The-Carcass-Perplexity/releases/download/review-copy-2-split/The-Carcass-Review-Copy-2-3840x2160-60fps.mp4.part2of2) | Second half of the same film | 1,125,076,818 |
| [HOW-TO-JOIN.txt](https://github.com/BrandonChurch93/The-Carcass-Perplexity/releases/download/review-copy-2-split/HOW-TO-JOIN.txt) | How to join the two halves and check the result | 943 |
| [SHA256SUMS.txt](https://github.com/BrandonChurch93/The-Carcass-Perplexity/releases/download/review-copy-2-split/SHA256SUMS.txt) | Checksums for the two halves and the joined 4K film | 354 |
| [the-carcass-1080p60-stock-from-master.mp4](https://github.com/BrandonChurch93/The-Carcass-Perplexity/releases/download/review-copy-2-split/the-carcass-1080p60-stock-from-master.mp4) | 1080p copy of the film, 60 fps, made from the joined 4K review copy 2 by the repo's stock tool; about three times the size of the web copies | 604,291,330 |
| [the-carcass-1080p60-web2.mp4](https://github.com/BrandonChurch93/The-Carcass-Perplexity/releases/download/review-copy-2-split/the-carcass-1080p60-web2.mp4) | Newer 1080p web copy of the film, 60 fps | 205,929,519 |
| [the-carcass-1080p60.mp4](https://github.com/BrandonChurch93/The-Carcass-Perplexity/releases/download/review-copy-2-split/the-carcass-1080p60.mp4) | Earlier 1080p web copy of the film, 60 fps | 200,473,693 |
| [the-carcass-portfolio-1080p30.mp4](https://github.com/BrandonChurch93/The-Carcass-Perplexity/releases/download/review-copy-2-split/the-carcass-portfolio-1080p30.mp4) | 1080p portfolio copy of the film, 30 fps | 92,091,934 |
| [the-carcass-preview-540p30-frozen-build.mp4](https://github.com/BrandonChurch93/The-Carcass-Perplexity/releases/download/review-copy-2-split/the-carcass-preview-540p30-frozen-build.mp4) | Preview film made from the frozen build, 960 x 540, 30 fps, with sound and the words on screen | 82,350,159 |
| [the-carcass-card-loop-2160p60.mp4](https://github.com/BrandonChurch93/The-Carcass-Perplexity/releases/download/review-copy-2-split/the-carcass-card-loop-2160p60.mp4) | Full-size silent 4K card loop, 60 fps | 95,221,518 |
| [the-carcass-card-loop-web-720p60-mended.mp4](https://github.com/BrandonChurch93/The-Carcass-Perplexity/releases/download/review-copy-2-split/the-carcass-card-loop-web-720p60-mended.mp4) | 720p web copy of the card loop, 60 fps, mended where the loop starts again | 3,746,573 |
| [the-carcass-card-loop-card-1600x800-60fps-mended.mp4](https://github.com/BrandonChurch93/The-Carcass-Perplexity/releases/download/review-copy-2-split/the-carcass-card-loop-card-1600x800-60fps-mended.mp4) | Card form of the mended loop for a card twice as wide as it is high: the top eight ninths of the frame at 1600 x 800, 60 fps | 5,141,441 |
| [the-carcass-card-loop-web-720p60.mp4](https://github.com/BrandonChurch93/The-Carcass-Perplexity/releases/download/review-copy-2-split/the-carcass-card-loop-web-720p60.mp4) | Earlier 720p web copy of the card loop, not to be used | 3,945,492 |
| [the-carcass-card-still-2160p.jpg](https://github.com/BrandonChurch93/The-Carcass-Perplexity/releases/download/review-copy-2-split/the-carcass-card-still-2160p.jpg) | 4K card still from loop frame 0 | 3,124,331 |

For the web, use `the-carcass-card-loop-web-720p60-mended.mp4`. Do not use the earlier `the-carcass-card-loop-web-720p60.mp4`: it pulses once a second at its key frames. It stays on the release because nothing is removed from it. The record of the mend is in [the build log](kit/PROGRESS.md). For a card that is twice as wide as it is high, use `the-carcass-card-loop-card-1600x800-60fps-mended.mp4`: the same mended loop cut to the top eight ninths of the frame, made with `node tools/card-web.mjs --crop 3840:1920:0:0 --size 1600x800 --output <file>`. The portfolio site lays in its own copy of that file with only the colour names changed, the transfer named sRGB (`iec61966-2-1`) where the file on the release names BT.709, and no frame encoded again: 5,141,477 bytes by its builder's measure. The file on the release stays as uploaded.

The two 4K film halves do not play on their own. Join them in order using the instructions above. The release filenames are not the local render filenames. The configured 960 x 540 preview, `the-carcass-preview.mp4`, is not on this release.

## Render on a Mac

Use Node as specified in `package.json`, an installed Chrome, and `ffmpeg` and `ffprobe` on your path. The local renderer opens Chrome in a visible window with its graphics card on. It does not download a browser.

From the repo root, install the dependencies and start with the film test:

```sh
npm ci
npm run render:local -- --what film --test
```

The test draws a judged frame and compares it with a kept still if it finds a match. It then renders the first ten seconds of the film and tries to open `out/work/local/test-film.mp4`. The film test needs the final mix unless you pass `--silent`.

Once the test looks and sounds right, render the full film and the card loop:

```sh
npm run render:local -- --what film --go
npm run render:local -- --what loop
```

The film command writes the 4K, 60 fps master `the-carcass-4k60.mp4` to `deliver/film/`. Run the same command again after an interruption to reuse matching chunks. Add `--prores` to the film command to also write `the-carcass-4k60.mov` for editing.

The loop command writes the silent 4K, 60 fps `card-loop.mp4`, its `card-loop-web.mp4` web copy and `card-still.jpg` to `deliver/film/`. The still is frame 0 of the loop. The loop needs no mix.

For other local work, `npm run dev` starts the player, and `npm run build && npm run review` builds the site and its working review page in `dist/`. `npm run still -- --frame N` draws one film frame. See [the harness guide](tools/README.md) for the other commands.

## Sound files

This revision includes the music in `audio/supplied/`, the cleaned track in `audio/cleaned/`, the kept narration in `audio/kept/narration/` and the sound effects in `audio/kept/sounds/`. The sound records are in `audio/records/`. The final mix is `audio/mix/mix.flac`.

If your checkout has no sound files, restore them from this revision or ask the owner for the sound archive through the Computer thread. If you get the archive, unpack it and restore the files to the folders above. Put the final mix at `audio/mix/mix.flac`. The release does not include that archive.

The renderer uses the newest supported audio file in `audio/mix/`. With no mix, it stops before the film test or full film render. If you only need the picture, add `--silent` after `--test` or `--go`.

## Comparisons and scores

The reference set is the 34 approved pictures named in the config. They are in [references/approved/](references/approved/). The [draft references](references/drafts/) record how the look was found. The [kept stills and comparisons](out/stills/) are grouped by place, and the [status pictures](out/stills/status/) are grouped together. See [the Heart comparison](out/stills/heart/compare-heart-0.jpg) for an example.

The [scorecards](scorecards/) hold the review rounds. The final scores are in [the round 32 summary](scorecards/round-032/SUMMARY.md) and [the build log](kit/PROGRESS.md).

## Credits

Music supplied by Brandon. Royalty-free, cleared by Brandon for this project. Narration and sound effects were made with ElevenLabs. The captions use Lato Medium by Lukasz Dziedzic under the [SIL Open Font License](assets-src/subs/OFL.txt).

Generated pictures were made through Perplexity. Public-domain photographs were used as a standard for light in the reference runs. See [the asset record](ASSETS.md) for the credits and terms, and [the photo credits](references/drafts/working/real/CREDITS.md) for the individual photographs.
