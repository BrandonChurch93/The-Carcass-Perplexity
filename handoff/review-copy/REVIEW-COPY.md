# Review copy, fallback

A fallback and nothing more. Brandon holds a prompt from Partner, sent at 10:12 AM Mountain Time on 1 December 2026, that makes the review copy in one run. Use this guide only if that run fails, or if Brandon or Partner says so. If it is not needed, do nothing here.

## What it makes

The whole film, 11,861 frames at 3840 x 2160 and 60 frames a second, from the 112 pieces of the second drawing (`work\capture-vulkan-2\chunks`), with the 18 captions over the bottom band and the final sound copied in:

- `The-Carcass-Review-Copy-Fallback-3840x2160-60fps.mp4`, H.264 at CRF 15
- `The-Carcass-Review-Copy-Fallback-1920x1080-60fps.mp4`, H.264 at CRF 16, the smaller copy

Both land in `C:\Users\Brandon\Desktop\The-Carcass-4K\review-copy-fallback`. It is a copy for Brandon to watch. It is not the release, and it is not the Builder's FINISH order.

## Authority

Brandon in the build chat at about 10:02 AM Mountain Time on 1 December 2026: "Hey, Claude code should go ahead and render that video so I can take a look myself. Give me a prompt to tell him to do so."

Brandon to Partner at 10:06 AM Mountain Time: "Can we just get everything put in the repo so we can actually make the video audio and everythingaudio and everything I don't wanna do a test I wanna see the actual film so I can catch anything that's off"

For this one job his words replace one sentence of the cure order's guide (`handoff/LOCAL-RENDER.md` at `f2792c35`, line 797): "Do not join, mux, encode a release, add sound or captions, upload the film, or restore power on this order." Everything else in that guide stands.

## Rules

- Read the pieces, never write them. Write only inside the new folder `review-copy-fallback`.
- Touch nothing in the film clone, the work folder or the report clone: no lock, journal, receipt, marker or piece. Run no git command for this job.
- Let a watch round that is running end. Start no new round until this job is done, then go on watching as before.
- Never drop `-noauto_conversion_filters`, and never add a format or scale filter to make an error go away. If the script stops, the stop is the answer.
- Nothing heavy runs on the PC while Brandon watches the film.
- No sound file and no film file goes into the public repository. The inputs come from the private release and the copies go to a private release.

## Step 1, the folder and the two files

In Git Bash:

```bash
mkdir -p "/c/Users/Brandon/Desktop/The-Carcass-4K/review-copy-fallback/inputs"
cd "/c/Users/Brandon/Desktop/The-Carcass-4K/review-copy-fallback"
B=https://raw.githubusercontent.com/BrandonChurch93/The-Carcass-Perplexity/6f142d830c97305e8b30a25bd12836902d18d1d5/handoff/review-copy
curl -fsSL -o review-copy.mjs "$B/review-copy.mjs"
curl -fsSL -o pieces.json "$B/pieces.json"
sha256sum review-copy.mjs pieces.json
```

The two sums must be these 64 characters each. If one differs, stop and say so.

```
db6d8100c7ba8ac22becb5a553e4ec4d10722c51a071cf60e95ea49d70ee1e91  review-copy.mjs
dabebfa68628b14001c4b0468cbea571d8ca2b6c577221813a388dae9998f967  pieces.json
```

`review-copy.mjs` is 21,743 bytes and needs no package: Node 18 or newer, ffmpeg and ffprobe. `pieces.json` is 25,962 bytes: the 112 pieces in film order with their sizes and SHA-256, taken from the PC's own inventory of the second drawing (`capture-vulkan-report-2/inventory.json` at `7f17aacb` on the branch `local-render-report`), and the three inputs with theirs.

## Step 2, the three inputs

```bash
gh release download finish-inputs-1 --repo BrandonChurch93/The-Carcass-Private --dir inputs \
  --pattern 'Carcass-Final-Caption-Strip-Colour.mp4' \
  --pattern 'Carcass-Final-Caption-Strip-Alpha.mp4' \
  --pattern 'Carcass-Final-R2-AAC-320.m4a' </dev/null
```

If the first run already fetched the three files, do not fetch them a second time: pass their folder to the script with `--inputs-dir <folder>`. The script checks the size and the SHA-256 of all three either way. If `gh` cannot fetch them, Brandon can save the three files in his browser from https://github.com/BrandonChurch93/The-Carcass-Private/releases/tag/finish-inputs-1 into `inputs`.

## Step 3, the run

Start it as a background task:

```bash
PATH="/c/Users/Brandon/AppData/Local/Microsoft/WinGet/Links:/c/Program Files/nodejs:$PATH" node review-copy.mjs
```

It prints a `PROGRESS` line every 30 seconds while it encodes. Its last line is one of two: `REVIEW COPY: DONE in <n> s. Watch <path>` or `REVIEW COPY: STOP <reason>`. Everything it prints is also in `run-<stamp>\REVIEW-COPY-REPORT.txt`.

What it does, in this order:

- It refuses an output folder inside the film clone, the work folder, the report clone or the pieces folder, and it stops if a finished file is already there. It overwrites nothing.
- It checks the size and the SHA-256 of the three inputs and of all 112 pieces against the list.
- Before it encodes anything it passes frames 30 and 114 through the caption step alone. Frame 30 carries no caption and must come out unchanged in every byte. Frame 114 carries the first caption and must be unchanged above the band and changed inside it. If not, it stops with the words `this is the veil` and nothing is encoded.
- It encodes the whole film once and writes both files from that one pass, under `partial-` names until every check has passed.
- It checks both files: H.264, the frame size, yuv420p, 60 frames a second, exactly 11,861 frames by count, the picture starting at 0, the BT.709 labels, and the sound as AAC at 48 kHz in stereo with as many packets as the source.
- It hashes the pieces a second time, so the report shows they were not changed.
- It saves 19 stills at half size in `run-<stamp>\stills`: frame 30, and one frame half a second into each of the 18 captions.

Other options, none needed on the PC: `--manifest`, `--pieces-dir`, `--out-dir`, `--ffmpeg-dir`.

## Step 4, when it ends DONE

- Tell Brandon the path of the 4K file. That is the file to watch.
- Open the 19 stills and look at them: `frame-00030.png` has no caption, the other 18 each have one, readable and inside the frame. Say what you saw.
- Upload the smaller copy and the report of the run that ended DONE to a release of its own in the private repository:

```bash
gh release create review-copy-fallback-1 --repo BrandonChurch93/The-Carcass-Private \
  --title "Review copy, fallback 1" --notes "A review copy for Brandon to watch. Not the release." \
  The-Carcass-Review-Copy-Fallback-1920x1080-60fps.mp4 run-<stamp>/REVIEW-COPY-REPORT.txt </dev/null
```

- Add the 4K file only if the script's line `UPLOAD full size` says that it fits a GitHub release (under 2,147,483,648 bytes):

```bash
gh release upload review-copy-fallback-1 --repo BrandonChurch93/The-Carcass-Private \
  The-Carcass-Review-Copy-Fallback-3840x2160-60fps.mp4 </dev/null
```

- Then go on watching as before.

## Step 5, when it ends STOP

- Change nothing. Do not run the encode by hand, do not edit the script, do not drop a flag.
- Give Brandon the STOP line and the path of the report file, word for word.
- A second run is right only when the STOP line names a cause outside the script that you can remove without touching a piece: an input that is missing, too little free space, a finished file already there. Start it the same way.
- If the script says that encoded files stay under `partial-` names, leave them where they are and say so.

## What is measured and what is not

- MEASURED in the Builder's sandbox at 17:27 UTC on 1 December 2026, on Linux with ffmpeg 8.0.1 and Node v20.20.2, with stand-ins: three 4K pieces of 12, 12 and 5 frames, two caption strips of 3840 x 802 and 0.48 s of AAC. The script ended `REVIEW COPY: DONE` in 25 s with 29 of 29 frames in both files. The frame without a caption left the caption step unchanged in every byte, and the caption frame was unchanged above the band. Read back from the finished 4K file, the rows above the band match the pieces as ffmpeg's concat reader gives them at 58.1 to 63.3 dB in the 24 drawn frames and 40.3 to 40.5 dB in the five frames of noise, so the frames are the right ones in the right order and the loss is the encode's. The caption strip's frame N lies on the film's frame N.
- MEASURED in the same place: it stops as it should on an opacity strip that is 16 everywhere (the veil), on a wrong SHA-256, on a finished file already there, on an output folder inside the pieces folder, and on a piece one frame short, both in the caption step and during the encode, where it removes its unfinished files and leaves no ffmpeg running.
- NOT DONE: a run with the three real inputs, and a run with real pieces. The sandbox holds neither.
- UNKNOWN: ffmpeg 9.1 and Node v24.13.0 on the PC, and Windows itself. The script has never run there. Its speed on the PC and the size of the two files are unknown too.
