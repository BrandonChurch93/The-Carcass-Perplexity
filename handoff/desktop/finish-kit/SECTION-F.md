# F. Finish only the accepted desktop capture

This is the audited template, not an order. READY does not authorize FINISH. Only after C4 reports exit 0 and the exact `CAPTURE: COMPLETE chunks=112 frames=11861 gate=PASS` line (or `gate=LOOK` with its exact approved digest), the Builder accepts the C4 receipts and indexed samples, and S8-in brings in the Builder's exact FINISH SHA while idle, proceed. C4 acceptance is separate from the tool: it includes the numbered READY gate and capture provenance, cut/sample review, and the known raw-frame evidence. Do not copy lab data, start a different capture, or read a status commit as an order.

## What the Builder publishes after C4 acceptance

Make a one-parent first-parent commit on main with the subject `FINISH: ...`, and put these two fixed lines and the exact four-line capture block in its commit message. These are the only two values to fill. `ACCEPTED_CAPTURE_DIR` must be literally `$W/capture-d3d11` or `$W/capture-vulkan`, not a drive path, override or quoted shell expansion. `ACCEPTED_GATE_REPORT_SHA256` is the exact lowercase 64-hex digest of the final PASS gate if none of the accepted pieces is provisional. If any piece is provisional, it is the one explicitly accepted LOOK digest that must match all provisional pieces, even if a later PASS authorized completion. C4 must identify both hashes in that latter case. FINISH also checks the actual preserved numbered READY gate files for the exact final and accepted LOOK hashes; it will not substitute another report.

```text
FINISH-MANIFEST-SHA256: b50d2516a013aedbc30cfc569e91e435efac21c4debc2febcf94ab976caccc9c
FINISH-TOOLS-SHA256: a7e7bb8677230c379f39f7f75e089af0dbd9b5cf32a2a018eb135527de040fe1

BEGIN CARCASS FINISH CAPTURE V1
ACCEPTED_CAPTURE_DIR: <ACCEPTED_CAPTURE_DIR>
ACCEPTED_GATE_REPORT_SHA256: <ACCEPTED_GATE_REPORT_SHA256>
END CARCASS FINISH CAPTURE V1
```

In the accepted audit checkout, feed only the filled four-line block to `node tools/desktop-finish.mjs --check-order-block -` (stdin), or pass its file instead of `-`. Require `FINISH ORDER BLOCK: OK`, the intended backend and the exact accepted gate hash. Extra, malformed, missing or unfilled slots are refused both here and on the PC. Publish the exact order SHA through the same authenticated channel used for READY. Do not ask the PC to discover authority from a file, newest timestamp, output filename or local manifest.

## Prepare the PC and launch once

Use the fixed film clone F and its existing W on the PC's internal fixed NTFS drive. Put only the exact three already verified production assets into the local `F/out/work/desktop/finish/inputs` folder before launch. The command gives that path explicitly and neither downloads nor uploads. Do not sign in, fetch media, use rehearsal, change take, retime content, alter the picture, change power or retry automatically. The kit's separate read-only input retrieval is not part of this block. Resolve any missing input with the Builder first.

Use the last fresh authenticated S8 round and verify its newest named order SHA agrees with the Builder's separately stated FINISH SHA. Then S8-in that exact SHA while idle. The literal bootstrap below is copied from that authenticated order, not run from an unknown checkout. It checks the fixed origin, the immutable first-parent order and both audited SHA-256 pins before executing any checkout code, and compares each tracked tool and dependency-source file to its exact committed bytes. The local run requires Node 22 or newer and matching first FFmpeg and ffprobe version lines from both accepted capture receipts. It records the absolute executables, executable byte hashes, complete build-string hashes and QA-file identity, and refuses stale proofs. The capture-time executable bytes are UNKNOWN because READY records only the version lines. Leave the normal S2 tools installed; do not install or substitute a new build at this step.

Run this exact native Git Bash block in one **background** task. Record the task ID independently in the session and retain the printed log location. The existing PowerShell self-test mode in W must already exist and the process probe must return exit 0 and exactly `TOOL CLEAR`. One person operates this PC: do not run a second writer or change the binaries, packages, inputs, capture, or work and output folders while FINISH is working. The native disposable self-test covers same-volume NTFS, a long Unicode path, a junction refusal, free-space reporting, durable rename and no-clobber, interrupted lease and resumption, a controlled disk-full error, and small FFmpeg/ffprobe operations. Native behavior is UNKNOWN until the self-test passes on this PC. It does not open capture receipts or chunks, fill the drive, or render the film. A failure before a task log is created is still a failed launch; retain its task output and exit and send R1.

```bash
# FINISH (background, no checkout or remote write)
set -e -o pipefail
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES
unset NODE_OPTIONS NODE_PATH FFREPORT
export GIT_OPTIONAL_LOCKS=0 GIT_NO_REPLACE_OBJECTS=1 GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never
export PATH="/c/Users/Brandon/AppData/Local/Microsoft/WinGet/Links:/c/Program Files/nodejs:$PATH"
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity
test "$(git config --local --get-all remote.origin.url)" = 'https://github.com/BrandonChurch93/The-Carcass-Perplexity.git'
ORDER="$(git log --first-parent --format='%H %s' refs/remotes/origin/main |
  awk '/^[0-9a-f]+ (READY|CURE|HALT|FINISH)( |:|$)/ {if (seen == 0) print; seen++}')"
case "${ORDER#* }" in 'FINISH: '*) ;; *) exit 64 ;; esac
ORDER="${ORDER%% *}"
[[ "$ORDER" =~ ^[0-9a-f]{40}$ ]]
test "$(git rev-parse HEAD)" = "$ORDER"
test -z "$(git status --porcelain=v1 --untracked-files=all)"
BODY="$(git cat-file commit "$ORDER" | sed '1,/^$/d')"
MF='b50d2516a013aedbc30cfc569e91e435efac21c4debc2febcf94ab976caccc9c'
TOOLS='a7e7bb8677230c379f39f7f75e089af0dbd9b5cf32a2a018eb135527de040fe1'
test "$(printf '%s\n' "$BODY" | sed -n '/^FINISH-MANIFEST-SHA256:/p')" = "FINISH-MANIFEST-SHA256: $MF"
test "$(printf '%s\n' "$BODY" | sed -n '/^FINISH-TOOLS-SHA256:/p')" = "FINISH-TOOLS-SHA256: $TOOLS"
MF_ACTUAL="$(sha256sum -- handoff/desktop/finish.json)"
test "${MF_ACTUAL%% *}" = "$MF"
LIST_SHA="$(git ls-tree -r -z "$ORDER" -- tools package.json package-lock.json config cut assets-src/subs | sha256sum)"
test "${LIST_SHA%% *}" = "$TOOLS"
while IFS= read -r -d '' row; do
  META="${row%%$'\t'*}"
  NAME="${row#*$'\t'}"
  case "$META" in '100644 blob '*|'100755 blob '*) ;; *) exit 65 ;; esac
  test -f "$NAME"
  git cat-file blob "${META##* }" | cmp -s -- "$NAME" -
done < <(git ls-tree -r -z "$ORDER" -- tools package.json package-lock.json config cut assets-src/subs)
BLOCK="$(printf '%s\n' "$BODY" | sed -n '/^BEGIN CARCASS FINISH CAPTURE V1$/,/^END CARCASS FINISH CAPTURE V1$/p')"
printf '%s\n' "$BLOCK" | node tools/desktop-finish.mjs --check-order-block -
case "$(printf '%s\n' "$BLOCK" | sed -n '2p')" in
  'ACCEPTED_CAPTURE_DIR: $W/capture-d3d11') DIR='capture-d3d11' ;;
  'ACCEPTED_CAPTURE_DIR: $W/capture-vulkan') DIR='capture-vulkan' ;;
  *) exit 64 ;;
esac
. tools/desktop-pc.sh
. tools/desktop-finish-launch.sh
CAPTURE="$W/$DIR"
test -d "$W/logs"
node tools/desktop-finish.mjs --check-launch-layout "$CAPTURE" "$ORDER"
test -f "$W/powershell-way.txt"
CARCASS_PS_WAY="$(tr -d '\r\n' < "$W/powershell-way.txt")"
case "$CARCASS_PS_WAY" in encoded|plain) ;; *) exit 65 ;; esac
if [ -e "$CARCASS_HALT" ] || [ -e "$W/npm-ci-needed.txt" ]; then exit 75; fi
carcass_finish_run "$ORDER" "$CAPTURE" "$F/out/work/desktop/finish/inputs"
```

## Monitor, recover and report

- **While live:** Continue READY S8-round in the read-only watch form while checking the same task and numbered log. Do not call S8-in, write a marker, start another task that writes film data or kill the current authorized worker when a newer named order is observed. Log the newer SHA, let the worker end with the lease, and hold acceptance. The worker emits its Node ID and then phase, indexed progress, elapsed time and estimate every 25 seconds; readiness, packet flush and hash phases can have an estimate of pending. Linux held-native calibration measured 27.31 seconds for 162 frames of whole-picture QA and 19.67 seconds for the mandatory exact replay, about 57.3 minutes combined if linearly extrapolated to 11,861. This is not a forecast or timeout: the PC runtime is UNKNOWN. A long active run or a projected hour has no authority to kill it or clear its lease.
- **On failure, fetch failure, interruption, a newer named order or missing/inconsistent verdict:** Preserve capture, the exact task output, log, exit, release files, stage and journal. Do not clear the lease due to age or a missing task ID, remove a marker, salvage a filename, edit parameters or rerun FINISH. Account for the exact shell, Node and FFmpeg children independently under P. If stopped after an interrupt, use the P1 conditions for a stranded empty start lock. Note the safe result via R1 and await the Builder, idle at S8. A cached order, a network refusal or any newer named order cannot authorize acceptance even if local verification ended. No automatic retry.
- **On genuine background task exit 0:** Set the two variables below from the same authenticated FINISH order and its independently recorded task line. Run the separate read-only file verification below while idle. Verify both films in both intended local players, explicitly checking 16:9 display without stretch, normal sound, captions end to end and sync. The two films and reports stay local while the Builder obtains local playback and review acceptance. Output names are `The Carcass - Final Film 4K 60 fps - 3840x2160.mp4` and `The Carcass - Final Film 60 fps from the 4K picture - 1920x1080.mp4`, in `F/out/work/desktop/finish/release` with the report, 24 native JPEGs and conditional byte parts. Reassemble parts only into an empty separate folder, then verify the exact full file hash.
- **Safe R1 note:** In the separate approved R1 note-only channel send order SHA, relative capture directory/backend and accepted gate hash, first-parent capture provenance, take, task exit/final verdict, both byte counts and SHA-256s, measured QA minima and their indices, AAC ledger/PCM proof, and any failure or player-review status. Do not send the media, sound, full path-bearing reports, screenshots or the task command. FINISH itself never sends a report or writes to GitHub. Keep power unchanged unless separately ordered.

Run this while idle after resolving the player review. It requires the same numbered task's native receipt, shell exit and fresh verdict, not a reused verdict from another task. It independently reads both final movie lengths, SHA-256s, presentation records, observed AVC and AAC packet ledgers and playback PCM against the approved local inputs and report. It performs one successful authenticated S8 look after the file checks and immediately verifies that the newest named first-parent SHA is still this exact FINISH SHA. Until the task exits 0 and its last line says `FINISH CURRENT ORDER: OK` with that SHA, there is no acceptance. A noisy result, cached result, fetch fault or different SHA means leave all files alone, send safe R1 and wait at S8 without rerunning FINISH.

```bash
# Separate local acceptance, no checkout, no media transfer
set -e -o pipefail
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES
unset NODE_OPTIONS NODE_PATH FFREPORT
export GIT_OPTIONAL_LOCKS=0 GIT_NO_REPLACE_OBJECTS=1 GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never
export PATH="/c/Users/Brandon/AppData/Local/Microsoft/WinGet/Links:/c/Program Files/nodejs:$PATH"
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity
ORDER='EXACT_AUTHENTICATED_FINISH_SHA'
LOG='EXACT_NUMBERED_FINISH_LOG_FROM_THIS_TASK'
[[ "$ORDER" =~ ^[0-9a-f]{40}$ ]]
test "$(git rev-parse HEAD)" = "$ORDER"
git show "$ORDER:tools/desktop-finish-launch.sh" | cmp -s -- tools/desktop-finish-launch.sh -
node tools/desktop-finish.mjs --check-local-acceptance "$ORDER" "$LOG"
. tools/desktop-finish-launch.sh
carcass_finish_fresh_order "$ORDER"
```

## What a PASS proves

Both the strict decoded 4K and one-pass Lanczos HD pictures are compared against an independently rebuilt caption composite at all 11,861 indexed frames, including f0 through f3 and both ends of all 112 pieces. Every Y, U and V sample belongs to an evaluated local tile, including the HD boundary rows. Minimum full-frame PSNR is 37 dB and minimum per-plane tile PSNR is 27 dB. The sampled outside-band floor remains 37.489 dB, with the original strict distinct-neighbour and hard-cut checks unchanged. There are also 54 gated decoded caption witnesses at each size: band floor 36 dB, glyph-support signal floor 8 dB and a strictly positive margin against the tested small spatial translations. Decode metrics are complemented by mandatory independently regenerated, exact indexed H.264 packet ledgers at both sizes; neither a raw timing tie nor a more similar opposing raw hypothesis can bypass that replay.

Both output containers are fast-start, exact-duration 60 fps H.264. The container proof and the every-index QA each check square pixels and a 16:9 display, including explicit MP4 `pasp`, exact coded and track dimensions and the AVC SPS VUI. The MP4 `colr` and VUI must both declare limited-range BT.709 primaries, transfer and matrix. Movie and track transforms must be identity, with no display-matrix side data. Both tracks must be enabled, in the movie and default, with no extra tracks. Movie rate, movie volume and audio-track volume must each be 1.0.

The only allowed edit per track is one continuous full-duration entry at rate 1.0, with no empty, repeated or shortened segments. The video edit starts at the first composition sample proved on the exact 60 Hz grid (normally 2,000 ticks on the 60 kHz clock for AVC decode reorder). The AAC edit skips exactly 1,024 priming samples and ends at the exact 9,488,800 playable stereo sample pairs; neither trim of playable content nor a late start is allowed. Both outputs retain the identical AAC-LC packet order and decoded playback PCM. The proof cannot certify the approved input's originally authored audio sync, wrong source frames, or local players.

The fixed capture is held read-only against the stock writer. Both newly muxed movies are hashed before QA and rehashed against those same records after QA and at create-only promotion, with stage identities checked across those operations. All release bytes are rehashed before the PASS receipt. The checks are for one authorized operator and the stock writer lock. They do not prove that a concurrent program with the same access never temporarily swapped bytes or changed the operating system, DLLs or permissions. Normal disk/device failure must still be treated as a stop.
