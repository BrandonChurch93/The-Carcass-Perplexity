# The Carcass: Windows 4K capture handoff

State: preparation only. This file is not a freeze record, PC access authorization, or permission to start a full render. Until the Builder supplies an exact handoff checkout, approved reference-manifest digest, work-volume floor, and confirms the real preflight result, do not start the 4K run.

## What the desktop is being asked to do

- Produce the silent picture for 11,861 timeline frames (0–11860) at 3840×2160, 60 fps, final four-shutter tier. Capture only. No prompts, audio, captions, NVENC substitution, look changes or public media uploads.
- Run a short hardware preflight in a detached, immutable checkout. Pick only a tested NVIDIA RTX 5080 ANGLE backend. The Linux reference uses SwiftShader; different backends need not give identical bytes, but may not change composition, geometry, dense material, cut, or the last-lit/body and first-black frames.
- Park verified chunks on the desktop SSD. Return compact reports first; the Builder separately accepts the chunks, exact joins, mastering and release. The stock film join must not be used for release: short tails can preserve picture count but shift the timeline.

## Install and verify the test checkout

Use an isolated local SSD checkout, not the existing Solar workspace. Keep Git line-ending conversion off before checkout and check the verified picture tree, rather than treating one branch name as a pin. The Builder will give the exact checkout and manifest separately. Keep enough Git history to verify the original picture pin is an ancestor of that checkout. The isolated capture site explicitly skips audio even when the detached checkout includes the inherited mix. Do not move or delete another checkout's audio, change a tracked file, or switch commits while a test or capture is running.

From PowerShell report `git rev-parse HEAD`, `git status --short`, `git config --get core.autocrlf`, `node --version`, `npm.cmd --version`, `ffmpeg -version`, `ffprobe -version`, `nvidia-smi`, `Get-PSDrive -PSProvider FileSystem`, and the active power plan. Check that FFmpeg has `libx264`. Record the exact Chrome executable and version; use the same executable for the test and capture. Install locked Node dependencies with `npm.cmd ci` in the isolated checkout. Do not sign in or change power settings unless Brandon authorizes the desktop operator to do so. Stop if software falls back, local access fails, or there is insufficient approved SSD headroom.

## Preflight only

After the Builder supplies reference SHA and green-lights the preflight, unpack the private reference bundle outside Git. Verify its exact manifest digest against the independently supplied value. It must contain exact frames from the retained look, their 960×540 context references and selected unscaled crops. Use a different vacant report directory for each backend. Set `CARCASS_BROWSER` to the approved full path when supplied. Run one at a time:

```powershell
node tools/windows-preflight.mjs d3d11 "$manifest" "$approvedManifestSha256" "$freshD3d11ReportDir"
node tools/windows-preflight.mjs vulkan "$manifest" "$approvedManifestSha256" "$freshVulkanReportDir"
```

Report the real ANGLE backend, driver and Chrome build; latest checkout and manifest SHA; exact native sentinels, dimensions and raw guard; each frame’s render/readback timing; and the context/crop outputs plus `report.json`. A `STOP` or `LOOK` starts nothing. `CHECKS_PASS_REVIEW_REQUIRED` only means the bounded automatic checks passed. It does not certify all frames, full GOP timing, sustained capacity, repeatability, or permission to start. Report both attempted backends even if one fails. Do not substitute D3D11 or Vulkan based on the Solar schedule.

Preserve the reference manifest and return the digest and the unmodified `report.json` with its digest to the Builder through the private route. For visual review, return the scored whole-frame PNGs and native crops with their recorded digests. Whole-image and tile error plus per-channel bias are screening signals, not cross-GPU equivalence. Framing, missing material, structured seams and last-lit body readability are reviewed by eye even when those metrics pass.

Keep the short preflight supervised. Confirm the checkout, output and browser temporary profile resolve to accessible local volumes with approved free space, not a share or redirected junction; the Vite build has its own timeout before the browser window. If Chrome or the test process remains after a timeout or the receipt reports `cleanupError`, do not rerun or start the other backend. Keep the report and tell the Builder; this version does not have a separate, unattended Windows process-tree supervisor.

## Overnight gate and return

Before full capture, the Builder must issue the exact immutable picture pin, select one real desktop backend and executable with passing evidence, qualify the capture-only guard/resume recipe and write the approved disk thresholds, and provide an exact command. Brandon must authorize that run. Keep the PC powered, awake, cool and free of competing work during the approved window. Do not pause for a silent log while the same process runs; never start a second process, git pull, npm install, test draw, or build over an active capture.

When capture tooling is cleared, use only its own staging root, with no raw-frame disk spool. Preserve only same-pin, same-backend, hash-validated MP4/sidecar/guard-receipt groups on resume. Stop and keep failed artifacts quarantined if any native raw dimensions or opacity, exact planned frame range, decoder count, timing or disk condition fails. Do not fall back to 30 fps, another encoder, older cached chunks, or a different browser or GPU backend without a new approved test.

Return the small manifests, inventory, timings and diagnostics through the agreed private route. The Builder will specify the media transfer after the size preflight; keep the original SSD files and hashes until the Builder verifies delivery. The repo is public during the build. No clips, PCM, isolated audio, raw frames or diagnostic pictures go into Git or a public release. If no private media transfer is approved, keep files on the desktop and report their paths and checksums.

After delivery the Builder performs exact silent assembly, frozen color checks and the final 22 cue bake, final mix/mux, card and viewing derivatives, and public signed-out playback only once the finished film heads the review page. There is one captioned narrative cut opening directly on picture, not two prompt variants.
