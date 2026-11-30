# F. Finish the verified desktop capture

Use this reference only on the Builder's separate audited FINISH order, after the locked capture exits with `CAPTURE: COMPLETE chunks=112 frames=11861` and the Builder accepts its evidence. READY does not authorize these commands. The finish reads the completed capture and does not redraw, rename, modify or delete a capture chunk. It produces both sizes from one decoded, indexed 4K picture stream. The kit is an add-on to the approved desktop capture kit, not a substitute for that kit's capture commands or COMPLETE receipts.

### Encode and verify locally

1. From the approved FINISH order checkout with the audited finish files already tracked, open Git Bash. Confirm `git status --short` is empty. Do not copy untracked archive source files into the locked checkout. Use the installed Node, FFmpeg and ffprobe from the approved desktop toolchain. The finish adds no packages, does not call a shell, and does not require Python.
2. Put the verified private finish-input files in `out/work/desktop/finish/inputs/`. Alternatively leave that folder absent: with the owner's existing `gh` access, the tool verifies the repository identity and PRIVATE visibility before downloading only the expected names from its `finish-inputs-1` release. It verifies byte lengths and SHA-256 against `handoff/desktop/finish.json`. An existing folder with missing or wrong media fails rather than triggering a replacement download.
3. Set `CAPTURE` to the directory that contains `capture-run.json`, `inventory.json`, `capture-report.json` and `chunks/`. The production reader requires the frozen engine `10ef2df13d6e1058`, exact unit hashes, and the complete v3 receipt set. Every chunk's authorizing commit and manifest digest, and both capture-run gate receipts, must match the pinned main READY commit and full capture manifest. If an intervening order changes that provenance, do not bypass the pin; obtain a separately audited FINISH instruction. Quote all paths that contain spaces. Run the default command first:

   ```bash
   CAPTURE='D:/Carcass Render/capture'
   node tools/desktop-finish.mjs --capture "$CAPTURE"
   ```

   To read an existing inputs folder at a different path, add `--assets 'D:/Carcass Render/verified finish inputs'`. That directory is read-only to the tool; an explicit missing path fails without downloading. If the Builder explicitly accepts a provisional LOOK, add `--accept-provisional-gate "$ACCEPTED_LOOK_SHA256"`. That SHA-256 must match every provisional chunk, even when the capture finished later under a PASS. For a different production take use `--take 2` (then `3`, etc.); select an unused number. A repeated command for the same inputs and same proved take re-verifies the local outputs and prints `reused=yes`. It does not re-encode. The take number applies to all names and to the optional private release.

STATED: All local tool writes go under `out/work/desktop/finish/`. The disk preflight requires at least the greater of 20 GB and four times the measured capture bytes plus 4 GB, on the finish output drive. It allows for the uncapped local films, partials, review images and conditional byte parts. It does not predict either film's size. The progress line gives a rolling frame count and approximate composition completion time every 25 seconds; media verification follows.

### Read the result

- **`FINISH: PASS`**: The only success line and the last stdout line on exit code 0. The preceding line names the worst measured outside-band PSNR and source frame at both sizes. The default command has not uploaded any output. Check `git status --short` again; finish writes are ignored by the existing `.gitignore`.
- **`FINISH: FAIL …`**: Stop and retain the exact console line, the take number, and any new failure JSON in the finish tree. `FINISH: FAIL inputs: …` means a missing, mismatched or invalid prerequisite. A quality or position failure is not fixed by choosing a lower CRF or accepting an unproved file. Wait for the next order. Do not rename partials into the release folder. A forced termination may leave partials and no final line. The operating system releases the real lock at exit; the `.lock` receipt is informational and does not require manual removal before an authorized retry.
- **Release folder**: The default take writes `The Carcass - Final Film 4K 60 fps - 3840x2160.mp4` and `The Carcass - Final Film 60 fps from the 4K picture - 1920x1080.mp4` under `out/work/desktop/finish/release/`. It also writes `finish-report.json`, `FINISH-REPORT.md` and 24 full 3840×2160 JPEGs at quality 92 under `review/`. A proved publication journal is stored outside `release/` but still inside the managed finish tree.
- **Splits**: At 1,900,000,000 bytes or larger, a film stays locally intact and is also split into ordered byte parts at most 1,800,000,000 bytes each. `PARTS.txt` records exact lengths, hashes and commands. Reassemble into a separate empty folder; the example redirections are for absent output filenames. Verify the full SHA-256 afterwards. No re-encode is done for size.

### Optional private transfer

Do this only when separately ordered, after the local command above passes. Use the same capture, assets and take:

```bash
node tools/desktop-finish.mjs --capture "$CAPTURE" --upload
```

For another take, add the same `--take N` used locally. This mode refuses to encode a new finish. It checks the repository is private, verifies local sizes and SHA-256 again and uses only `final-4k60-N` in `BrandonChurch93/The-Carcass-Private`. It verifies a draft’s uploaded asset sizes and digests before publishing. If byte parts exist, it transfers those in place of the corresponding full film. Portable non-space asset aliases are listed in `PARTS.txt`; exact local filenames do not change. This command does not push a branch, commit or private media into the public repository.

### What the proof covers

- **MEASURED on a passing run**: 11,861 ordered pictures, frames 0 through 11860, 60/1 fps, 197.683333 seconds; strict decode, faststart, BT.709 TV-range H.264 `yuv420p`. Both movies carry the exact same prepared AAC-LC audio packets, including order, priming and end edit. The tool also compares the SHA-256 of the exact 9,488,800 decoded stereo sample pairs within the playback span, excluding normal coded padding beyond the edit. The report contains full-file SHA-256, lengths, and one decoded integrated loudness and true-peak measurement shared by both films' verified identical playback audio.
- **MEASURED on a passing run**: Each audited source index uses independently decoded colour and opacity samples at that same index. The packed blend matches exactly, and every pre-encode sample above the caption band matches the capture. For each finished witness, the report gives outside-band PSNR and SSIM and its measured score margin to either available immediate neighbour; byte-identical captured neighbours alone are exempt. In-band PSNR and SSIM are reported against the silent and composited references. The HD comparison excludes four rows next to the band for the Lanczos support.
- **STATED**: Stock x264 medium quality CRF 15 for 4K and CRF 16 for the one-pass Lanczos 1080p branch. The absolute outside-band floor is a gross-fault check calibrated at both real output sizes, at least 4 dB below the smaller measured PSNR and never above 38 dB. It does not replace the strict relative frame-position test.
- **UNKNOWN until the Windows run**: Windows/RTX 5080 throughput, final file sizes and actual driver/player presentation. The Cloud SwiftShader rehearsals exercise the media path but do not certify a desktop graphics backend.
