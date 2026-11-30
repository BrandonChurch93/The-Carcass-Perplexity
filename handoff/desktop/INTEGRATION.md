# Desktop gate and capture handoff

The Windows tools measure the locked film, then draw 112 verified silent chunks after a `PASS` or an explicitly allowed, provisional `LOOK`. They do not join, mux, add captions, publish or push anything. Read `handoff/LOCAL-RENDER.md` for the PC operating order and use this handoff for the gate-to-capture rules. The commands below assume Git Bash in the film clone on native Windows 11.

## Gate, capture, and resume on the PC

Keep the PC and visible Chrome running as instructed in the PC operating order. Use the same Chrome selection for gate and capture. If `CARCASS_BROWSER` is unset, both tools choose the Playwright-pinned browser if present; an installed fallback is refused in production unless the Builder's order explicitly grants `--allow-installed-chrome`. When granted, add it to gate, capture, and resume. An explicit override is checked first and never silently falls through; pointing it at a standard installed Chrome path does not bypass the key. The exact selected path, source, executable SHA-256, live version, ANGLE backend, GPU and driver must continue to match the authorizing gate report. Don't install, update or change browsers while the tools are running.

```bash
node tools/desktop-identity.mjs
q='C:/Users/Brandon/Desktop/The-Carcass-4K/work' # Fixed work folder in the PC order.
mkdir -p "$q/logs" out/work/desktop
backend=d3d11
# Use backend=vulkan instead only if the Builder orders that backend.
dest="$q/capture-$backend"
stamp=$(date +%Y%m%d-%H%M%S)
gate_dir="$q/gate-$backend-$stamp"
gate="$gate_dir/report.json"
gate_log="$q/logs/gate-$backend-$stamp.log"
(node tools/desktop-gate.mjs --backend "$backend" --out "$gate_dir" --order-check >"$gate_log" 2>&1; x=$?; printf '%s\n' "$x" >"$gate_log.exit"; exit "$x") &
```

Watch the gate log and use the exit file only after the process finishes. A `PASS` is exit 0 and authorizes capture. A `LOOK` is exit 2 and always needs the Builder's visual review; `capture=allowed` authorizes only provisional capture in parallel with that review. A `LOOK capture=held` or `FAIL` (exit 1) does not authorize capture. Preserve and send the gate evidence on every `LOOK`; do not release provisional footage as a final deliverable without the Builder's decision.

```bash
tail -n 5 "$gate_log"
# Only after the matching gate completed PASS or LOOK capture=allowed, with no HALT marker:
stamp=$(date +%Y%m%d-%H%M%S)
capture_log="$q/logs/capture-$backend-$stamp.log"
(node tools/desktop-capture.mjs --gate "$gate" --dir "$dest" --order-check >"$capture_log" 2>&1; x=$?; printf '%s\n' "$x" >"$capture_log.exit"; exit "$x") &
tail -n 5 "$capture_log"
```

Gate outputs are `report.json`, `REPORT.md`, JPG comparison pages and the `pack/` folder under `$gate_dir`. Capture writes to `$dest`, with `chunks/`, first-frame Lanczos 960 × 540 JPEGs, separate 1920 × 1080 cut proofs and `samples/index.json`, plus `capture-run.json`, `progress.json`, `chunks.log`, `inventory.json`, `failed.json`, and a final `capture-report.json` only on completion. Capture reports the target drive's actual free space, FFmpeg and ffprobe versions, and each chunk's span, count, SHA-256, byte length and completion time. Use a fixed local NTFS path with the same `--dir` every time; both commands accept paths with spaces. If `--out` or `--dir` is omitted, that tool defaults to its own directory under checkout-root `out/work/desktop/`.

The fresh order check defaults on for native gate and capture, including resume; passing `--order-check` explicitly also enables it during rehearsal. It fetches `origin` main into its dedicated `refs/carcass/order-check` ref with a 120 s timeout per attempt, pauses 20 s between retries, and fails closed after three failed fetches. It checks the freshly fetched first-parent history for `READY`, `CURE`, `HALT` or `FINISH` ahead of this checkout. The check does not use the order-watcher's seen file or Git's shared `FETCH_HEAD`, does not move `origin/main` (`--refmap=`, so it cannot meet the watcher on that ref's lock), and disables automatic Git maintenance on these calls. If refused, resolve the named order before trying again, rather than trusting an older gate report. Once drawing begins, capture does not fetch again; on an active capture use the HALT file.

For an authorized HALT order, create the marker in the film checkout even if the capture uses a separate drive: `touch out/work/desktop/HALT`. Capture finishes the active chunk and checkpoints it before exiting. Capture does not delete the marker. At startup, a leftover marker blocks any unfinished run without drawing; an already complete capture re-verifies its proofs and reports COMPLETE without drawing. Remove the marker only when the Builder's order allows resumption (`rm out/work/desktop/HALT`). Do not pull a new order into the active render clone before HALT has completed. If moving to a fresh clone while a HALT still applies, explicitly carry the marker into the new checkout before invoking capture.

After an approved CURE that changes `handoff/desktop/manifest.json`, rerun the gate block above with a new timestamped `--out` and select that new `report.json` with `--gate`. The old report cannot authorize work under the changed manifest. Use the same `--dir` and a fresh log filename. A changed checkout path or Git commit, or changes to gate thresholds or timing, do not invalidate proven chunks. A difference in picture, Chrome bytes/live build, ANGLE backend, renderer/driver or encoder settings will not mix old and new chunks in one folder. Don't improvise a replacement destination after such a fault; report it.

```bash
# Resume: select the current authorizing report; always use the same capture directory.
stamp=$(date +%Y%m%d-%H%M%S)
resume_log="$q/logs/resume-$backend-$stamp.log"
(node tools/desktop-capture.mjs --gate "$gate" --dir "$dest" --order-check >"$resume_log" 2>&1; x=$?; printf '%s\n' "$x" >"$resume_log.exit"; exit "$x") &
```

To read progress while capture runs, use `node tools/desktop-capture.mjs --gate "$gate" --dir "$dest" --progress`. When using the default directory you can omit `--dir`; with a custom directory, `--dir "$dest" --progress` works without any gate read. This command only reads the last atomically published `progress.json`: it does not acquire the capture lock, fetch, or launch Chrome. JSON includes counts, rolling whole-chunk seconds per warm frame, observed drawing seconds per frame (all and warm-only), total active seconds per completed frame, estimated finish in ISO UTC, retries, parked chunk indexes, backend, Chrome version and gate/provisional status. Each chunk checkpoint also records `nodeRssBytes` and `freeDiskGb`. The one-line CLI shows total active seconds per frame, including real compile time; the finish estimate uses recent completed chunks and excludes cold draws. `chunks.log` gets one line for each newly completed chunk, not for verified chunks kept on a normal resume.

After COMPLETE, use `node tools/desktop-join-check.mjs "$dest"` on the PC or point it at the copied folder on the cloud. At minimum copy `inventory.json` and `chunks/` with names unchanged; keep `capture-report.json` and `samples/` for review. The checker is read-only, checks the picture identity against the checked-out desktop manifest and the raw-hash inventory shape, independently hashes and decodes each MP4, and prints the absolute MP4 filenames in frame order, one per line. It refuses rehearsal inventories unless passed `--rehearsal` explicitly. To save the production list as a log: `node tools/desktop-join-check.mjs "$dest" >"$q/logs/join-check-$backend.txt" 2>"$q/logs/join-check-$backend.err"`. An empty error log and exit 0 indicate success. This command does not assemble or approve the film.

The checker refuses any inventory containing chunks drawn under a provisional LOOK, even if a later PASS authorized the rest. Only after the Builder accepts that LOOK, add `--accept-provisional` to the check command. Rehearsal still requires `--rehearsal` separately; each flag may appear at most once.

### Last-line contract

| Tool | Last line | Exit |
| --- | --- | --- |
| Gate pass | `GATE: PASS backend=<d3d11 or vulkan> secondsPerFrame=<n> estimateHours=<n>` | 0 |
| Gate visual review | `GATE: LOOK backend=<backend> secondsPerFrame=<n> estimateHours=<n> capture=allowed\|held frames=<comma-separated frame numbers>` | 2 |
| Gate blocked by fresh orders | `GATE: FAIL order check: <reason>` | 1 |
| Gate failed/prerequisite refused | `GATE: FAIL <reason>` | 1 |
| Full capture success | `CAPTURE: COMPLETE chunks=112 frames=11861 gate=PASS\|LOOK` | 0 |
| Held LOOK refusal | `CAPTURE: INCOMPLETE gate LOOK is held for the Builder: <first held reason>` | 1 |
| Capture stopped by marker | `CAPTURE: INCOMPLETE halted` | 1 |
| Incomplete capture blocked by existing marker | `CAPTURE: INCOMPLETE halted: out/work/desktop/HALT is present` | 1 |
| Capture finished with parked chunks | `CAPTURE: INCOMPLETE failed chunks=<comma-separated chunk indexes>` | 1 |
| Capture start or resume blocked by fresh orders | `CAPTURE: INCOMPLETE order check: <reason>` | 1 |
| Capture cannot re-establish the gated renderer | `CAPTURE: INCOMPLETE renderer: <reason>` | 1 |
| Capture found a different Chrome | `CAPTURE: INCOMPLETE browser changed: <reason>` | 1 |
| Capture other refusal/fault | `CAPTURE: INCOMPLETE <reason>` | 1 |
| Progress success | `PROGRESS: chunks=57/112 frames=6042/11861 secondsPerFrame=2.13 finish=2026-11-30T12:41:00Z retries=2 failed=none` (example; before a chunk, `n/a` and `unknown`) | 0 |
| Progress unreadable | `PROGRESS: UNAVAILABLE <reason>` | 1 |
| Join check success | Ordered absolute filenames, ending with the MP4 whose name ends `-011860.mp4`; no status footer | 0 |
| Join check failure | `JOIN CHECK: FAIL <reason>` on stderr, no filename list | 1 |

The first log line of a gate or capture invocation gives its Node PID as `desktop-gate: nodePid=...` or `capture: nodePid=...`. `--progress` remains a single read-only line with no PID. An externally killed process cannot print a last line. Resume from the last durable progress; a partially encoded MP4 is never published. The first draw of a page, the first frame of each shot, and any draw after a discontinuous seek get 15 minutes, with `GATE: HEARTBEAT` or `CAPTURE: HEARTBEAT` every 30 seconds naming the frame and elapsed seconds. Consecutive draws inside one shot get four minutes. Gate records cold draws in `report.json` and `REPORT.md`; capture checkpoints cold draw attempts in `capture-run.json` and copies them into the final report. Gate's successful readback mean excludes both the first draw of each speed run and any additional cold draws. Capture's ETA includes encoding and proof time, but omits cold draws; allow extra time for future shader compiles.

Gate and capture hold OS-level locks: named pipes on Windows, Unix sockets on Linux. The `.lock` JSON files are informational and an old PID cannot block a resume. Do not delete a live socket or run two writers in the same folder. Capture records each accepted raw frame SHA-256 in presentation order. When a draw hashes to the last accepted frame, including a frame in a verified preceding chunk, capture discards that candidate and draws again on a fresh page. Equal pixels on the fresh page are legal, including the black tail. The run record lists each fresh-page redraw by frame and its hashes. The gate rejects duplicate raw frames within any speed run outside the known black hold.

Leave the display awake and Chrome alone; follow the PC operating order's sleep settings. See [REHEARSAL.md](REHEARSAL.md) for the exact emergency stop and recovery procedure. The desktop wrappers disable Chrome's own GPU watchdog while preserving Node deadlines; Windows GPU recovery (TDR) is unchanged. The gate logs its slowest successful draw including readback, which is not a measurement of a single GPU submission. A fresh browser with the wrong renderer or driver is retried, never drawn on, and after five failed starts the run stops. An allowed installed Chrome can auto-update; a changed byte hash, executable selection or live version stops capture and requires a fresh gate.

For cut review, copy the `sample-fNNNNN.jpg` files and their `samples/index.json`. The plan deduplicates the first and last frames of all 33 shots, the 15 sentinel frames from the manifest, and frames 0, 600, 1200, and so on through 11,400. This yields **97 samples**, not 101. Each indexed JPEG is exactly 1920 × 1080 at quality 90, decoded in presentation order from the relevant H.264 chunk; the receipt gives the shot ID, chunk index and filename, raw frame SHA-256, JPEG SHA-256 and byte length. These are additional to the 112 first-frame 960 × 540 chunk thumbnails.

### Disk and browser checks

| Item | Requirement or estimate |
| --- | --- |
| Production disk | At least 60 GB free on the output drive at startup and on resume; stop if free space drops below 2 GB between chunks. Rehearsal uses 1 GB and 0.25 GB respectively. |
| CRF 10 planned bytes | STATED planning estimate: about 59 MB per full 120-frame chunk and 5.9 GB for 11,861 frames. This scales a measured five-frame 960 × 540 draft sample (154,405 bytes) by pixel area and frame count; it is not a film-average measurement or a bound. In 3840 × 2160 final rehearsal, one independently encoded lit frame measured 933,682 bytes; the one-frame black shot MP4 measured 44,199 bytes. Those are single-frame files with no interframe compression, not samples of a 120-frame chunk. |
| 1080p cut proofs | 97 JPEGs. Planning estimate: roughly 25–50 MB total, separate from the 960 × 540 thumbnails. Two measured JPEGs from 4K inputs were 414,306 bytes for lit f11743 and 24,566 bytes for black f11744; `samples/index.json` records actual bytes. |
| Fresh browser checks | Yes. Before every fresh capture browser launch, the shared resolver reselects the path/source and rehashes the Chrome binary. Each connection compares the live Chrome version; each new page probes the live ANGLE backend, GPU renderer/vendor and device/driver signatures before drawing. |

## Gate-to-capture contract

- **Path and verdict:** The gate writes `out/work/desktop/gate-<backend>/report.json` (`--out` overrides the directory) with schema `the-carcass/desktop-gate/v1`. Capture uses that JSON, not `REPORT.md` or the console line. A LOOK is provisional only if every failing metric is on the soft list, no hard faults occurred and all lit frames clear a 0.95 whole-picture block-correlation floor (or the reference spread is below its `minCorrelationSpread`). Limit keys and correlation floors are printed in the effective thresholds; the capture derives eligibility from the report's numeric measurements and the current manifest, not from `captureAllowed` alone. Receipts record the current `gateVerdict` and `provisional`, and per-chunk provenance remains intact if a later authorizing gate changes the current verdict.
- **Identity and backend:** The field names already matched (`identity.engine`, complete `identity.units`, `identity.commit` provenance, `backend`). Capture now checks the explicit gate `rehearsal` flag too, verifies the recorded live WebGL2 backend before drawing, and matches the live GPU renderer, vendor, WebGL capability and device/driver signatures on each opening. Commit provenance is recorded but isn't a picture hash.
- **Chrome:** Gate already emitted `{path, sha256, version, source}`. Capture now shares the resolver and insists that the same path and source are still selected, rehashes that binary, and checks the launched version. A different `CARCASS_BROWSER` setting that selects the same file by a different source still calls for the original environment or a fresh gate.
- **Manifest:** Both tools bind `manifestSha256` to the exact bytes, without newline normalization; the gate rechecks before publishing an authorizing verdict, and capture rejects old/missing digests or later edits at chunk boundaries. Only software rehearsal allows a separate `--manifest FILE` on either tool. Each chunk retains `gateManifestSha256` and `gateReportSha256`, plus the gate commit, verdict and provisional flag it was drawn under.
- **Speed:** Gate v2 already nested `secondsPerFrame`, `estimateHours`, `framesTimed` under `speed`. Capture v2 ignored them. Capture now validates, logs and stores these as the gate baseline in the receipts. The rolling capture ETA remains measured from capture itself.

## Verification in the cloud

For tonight's frozen picture, merge `410489236fbc78ecafb433c82f71e441a53ad597`, the new reference manifest was committed at `84ca86c7d978834b96ffec1206149cd22dce8f20`. Its SHA-256 is `232581864468c59f99d25cc80ed26c78cf6a25d576d83c7f56dc09934e401dc3`. Require `IDENTITY: OK engine=10ef2df13d6e1058` with that manifest. It binds 15 comparison frames with four PNGs each, determinism frames 4218 and 10027, and the same six speed runs. Empty `thresholds: {}` selects the built-in defaults; the native gate on this manifest determines whether the RTX 5080 run may proceed.

The historical measurements below used checkout `f02f78eac9c8ee2834cb404fbcf8627ba725877a` with its earlier picture and are not measurements of tonight's freeze. The archive omitted `tools/desktop-wait.mjs`; the order check uses the watcher in the checkout and supports the stock exports in both the original checkout and `982ad96c`. Rehearsal uses a temporary manifest under ignored `out/work/desktop/integration/` with the checkout's picture identity and official reference bindings, just two comparison frames and one two-frame speed run. Gate still measures 3840 × 2160 final, while capture uses 960 × 540 draft at 60 fps for speed. The historical rehearsal ran on Node 22.23.5 and 24.22.3, with explicitly selected Chrome headless shell 147.0.7727.15 on SwiftShader (`22d72b589f908111fa29ff4e61ead8a0601e925177f59c70e2e851c22e9b1886`) and FFmpeg/ffprobe 8.0.1-3ubuntu2. This is real rendering and FFmpeg, not a measurement of Windows hardware or production throughput.

```bash
q=out/work/desktop/integration
node tools/desktop-gate.mjs --rehearsal --manifest "$q/fast-pass-manifest.json" --out "$q/final-gate"
node tools/desktop-capture.mjs --gate "$q/final-gate/report.json" --dir "$q/chain-22" --rehearsal --manifest "$q/fast-pass-manifest.json" --format preview --tier draft --first 11739 --last 11747
# While FFmpeg is active in the first chunk: touch out/work/desktop/HALT
# After INCOMPLETE halted: remove the marker, then rerun the identical capture command.
node tools/desktop-join-check.mjs "$q/chain-22" --rehearsal
node tools/desktop-gate.mjs --rehearsal --manifest "$q/soft-look-manifest.json" --out "$q/provisional-gate24"
node tools/desktop-capture.mjs --gate "$q/provisional-gate24/report.json" --dir "$q/provisional-chain24" --rehearsal --manifest "$q/soft-look-manifest.json" --format preview --tier draft --first 11739 --last 11747
```

The PASS fixture uses unmodified comparison bindings for f11743 and f11744, no determinism frames, and one two-frame speed run. The provisional LOOK fixture forces a soft comparison miss without a hard, color, signal or black failure. The held LOOK fixture has four separate copies of f11743 references brightened by four code values and their SHA bindings updated. These changes were made only in ignored rehearsal fixtures.

- **Node 22 live PASS chain:** `GATE: PASS backend=swiftshader secondsPerFrame=12.340181 estimateHours=40.6575`. HALT arrived during FFmpeg, kept 5 frames in chunk 0 and ended `CAPTURE: INCOMPLETE halted` (exit 1). Resume reported one verified chunk retained and ended `CAPTURE: COMPLETE chunks=2 frames=9 gate=PASS`. The read-only checker printed ranges 11739–11743 and 11744–11747 in that order; all nine decoded frame hashes matched the independent stock oracle.
- **LOOK paths:** Node 24's real soft LOOK ended `GATE: LOOK backend=swiftshader secondsPerFrame=11.092761 estimateHours=36.5476 capture=allowed frames=11743` (exit 2), then capture completed both chunks provisionally. The held LOOK ended `capture=held frames=11743`; capture refused with `CAPTURE: INCOMPLETE gate LOOK is held for the Builder: f11743 whole mean channel drift 4 > 2.500000 (maxMeanChannelDrift)`. The regression suite also rejects a report bound to the old manifest and accepts a new authorizing report without redrawing proven frames.
- **Test suites:** The desktop regression suite covers provisional join refusal and opt-in, the startup Node PIDs, simulated Windows sharing faults and failed cleanup, and a competing fetch in a real depth-1 single-branch clone. After archive r2 the Builder changed five lines on the Windows reviewer's finding: the clean-up of private temporary files in `atomicJson` and `atomicText` and of the evidence pack's staging and backup folders now uses the same bounded retry (`removeBestEffort`: 40 tries with about 29.5 s of pauses between them in all, not counting the time of the file-system calls themselves, sharing faults only, never throwing), and the order check's fetch carries `--refmap=`; `tests/desktop-ops.test.ts` asserts the real retry and that `origin/main` stays where it was. The pre-audit `npx vitest run` on Node 22 tallied 1,110 passed, 1 skipped, and only the pre-existing actual-repository G9 failure (`tests/repo-checks.test.ts:386`, tracked audio on a public repo and unfetched remote branch refs). Neither the repository rules nor the stock tests were changed.

The separate external-folder cross-clone run in [REHEARSAL.md](REHEARSAL.md) started with 7.91 GB free and resumed with 5.88 GB free. These were the actual preview artifacts; the SHA-256 identifies each complete MP4, not its JPEG or raw buffer.

| Chunk | Inclusive span | ffprobe frames | Measured seconds | Bytes | MP4 SHA-256 |
| --- | --- | ---: | ---: | ---: | --- |
| 0, kept | 11739–11743 | 5 | 14.570 | 154,405 | `2f0e8a16d2466ff5672cf2d01b85ba37f5e61341505dbf9ff1fefc23e7c30520` |
| 1, new gate | 11744–11747 | 4 | 5.049 | 4,487 | `3f7494c5f49e3b33d43ed05480cad276edeb455083b031293193db596657bf19` |

The prior capture-only fault rehearsal used SIGKILL on Node after a partial FFmpeg input, killed Chrome externally, truncated a verified MP4, and injected a persistent fault at f11740. The tests preserved healthy files, rejected the partial/corrupt attempt, redrew only missing chunks, and matched each ordered decoded frame against a separate stock-renderer oracle. The integrated test suite additionally changes a threshold between HALT and resume, checks rejection of the old PASS and proves the new PASS retains the completed chunk. The raw-alpha test verifies that an invalid readback does not enter the encoded timeline and is recovered with a fresh page.
