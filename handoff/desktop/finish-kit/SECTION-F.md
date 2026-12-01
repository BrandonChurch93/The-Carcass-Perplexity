# F. Finish only the accepted desktop capture

This is the bound FINISH-2 template, not an order. Unfilled order values are a HOLD. READY, CURE, audit and status commits do not authorize FINISH. Do no FINISH work before accepted C4 and separate authenticated FINISH authority. Use only the numbered CURE Vulkan gate and the fixed second capture after C4 reports exit 0 and the exact `CAPTURE: COMPLETE chunks=112 frames=11861 gate=PASS` line (or `gate=LOOK` with its exact approved digest), the Builder accepts the C4 receipts and indexed samples, and S8-in brings in the exact FINISH SHA while idle. C4 acceptance is separate from the tool: it includes the full CURE capture provenance, cut/sample review, and the known raw-frame evidence. Leave the first READY capture, normal S2 tools and power unchanged. Do not copy lab data or use a different capture.

Quiet waiting does not age out the proof. Keep both captures, gates, logs and normal tools, and continue watch-only S8. Do not start another capture or restore power settings. An ordinary owner reboot after genuinely completed capture is unnecessary and does not by itself change persistent bytes. After any such reboot, revalidate completion, idle state, preserved evidence, tools and fresh authenticated authority; HOLD on a mismatch or uncertainty. Never reboot during work or treat a reboot as proof of a FINISH exit.

## What the Builder publishes after C4 acceptance

Only the Builder publishes FINISH, after independent ACCEPT of the exact bound audit head and accepted C4. Make a one-parent first-parent commit on main with the subject `FINISH: ...`. Its prior first-parent named authority must be the exact bound CURE. Put the two audited pin lines and the exact four-line capture block in the commit message. The directory is fixed literally to `$W/capture-vulkan-2`; no first capture, drive path, override or quoted shell expansion is accepted. The only capture-block value to fill is `ACCEPTED_GATE_REPORT_SHA256`: the exact lowercase 64-hex digest of the final PASS gate if no accepted pieces are provisional. Otherwise use the one explicitly accepted LOOK digest that matches all provisional pieces, even if a later PASS authorized completion. C4 must identify both hashes in that latter case. FINISH checks the actual preserved numbered CURE gate files for both hashes when applicable, not a substitute report.

```text
FINISH-MANIFEST-SHA256: a56a21f3700e1d479447327b46865bffdb7b2a4ffb12994edca6cfb942d8a70d
FINISH-TOOLS-SHA256: df2b9102da09ca2b175bc86b21d47490a78227bd2a012dcdd53f62cafa925aa4

BEGIN CARCASS FINISH CAPTURE V1
ACCEPTED_CAPTURE_DIR: $W/capture-vulkan-2
ACCEPTED_GATE_REPORT_SHA256: <ACCEPTED_GATE_REPORT_SHA256>
END CARCASS FINISH CAPTURE V1
```

In the accepted audit checkout, first authenticate and review C4 independently. In the supplied draft, line 5 takes the full SHA of the actual public `local-render-report` commit that introduced the named pack, not a moving branch tip or a later commit with an inherited pack. Line 6 stays exactly `   local-render-report, in the folder`. Line 7 takes the actual numbered `handoff/reports/windows-rtx5080/capture-vulkan-report-<n>` folder in that commit, not a number inferred from the capture directory. Inspect `capture.exit.txt` (0), the final line of `capture-log-tail.txt`, `capture-run.json.initialGate` and `currentGate`, `inventory.json.gate`, `capture-report.json.gate`, and every `inventory.json.chunks[]` record's `provisional`, `gateVerdict`, `gateReportSha256`, `gateCommit` and `gateManifestSha256`. The three records must agree on `captureKey`, the exact CURE identity and a complete 112-piece capture. Review the indexed samples and known CURE capture evidence independently; a matching hash is not sample acceptance.

Apply exactly one gate case before filling line 8 and the block's digest:

- **Every piece provisional under the accepted LOOK, final LOOK:** The final gate and every piece must share that LOOK digest. For the published `gate-vulkan-2` LOOK, line 8 stays `   and accepts the pinned Vulkan LOOK for $W/capture-vulkan-2.` and the block uses `1c943df6adbdb3deaeb078d2e11dfdc54de732ad98536c16062d5ecef5a53950`.
- **All PASS:** The final gate and every piece must use the same PASS digest. Line 8 is `   and accepts final Vulkan PASS <PASS-SHA256> for $W/capture-vulkan-2.` with the literal lowercase 64-hex SHA-256 substituted. Put the same digest in the block.
- **Later final PASS with provisional LOOK:** Record both verdict/digest roles and any PASS pieces in the C4 acceptance record. The distinct final PASS digest must match every indexed PASS piece; a common accepted LOOK digest must match every provisional piece. Line 8 uses the LOOK wording and the block keeps the common LOOK digest, not the later PASS.
- **Anything else:** HOLD. This includes an unknown gate, missing report bytes, unverified roles, a shared final PASS/provisional LOOK digest, or any inconsistent piece provenance.

For every digest in those roles, preserve the exact `report.json` from its numbered `gate-vulkan-<number>` in the public report commit that contains it. Do not use `REPORT.md`, a reserialized JSON file, or the C4 summary SHA. If an exact public gate commit is not already fetched, use the verified fixed public origin and `GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never git -c credential.helper= fetch --no-tags --no-write-fetch-head origin "$GATE_COMMIT"` (add each distinct gate commit). No sign-in; HOLD if public retrieval fails. For each role, with `GATE_DIR` set to its numbered directory and `GATE_SCRATCH` to a separate empty temporary folder, use `mkdir -p "$GATE_SCRATCH/$GATE_DIR"`, then `git show "$GATE_COMMIT:handoff/reports/windows-rtx5080/$GATE_DIR/report.json" > "$GATE_SCRATCH/$GATE_DIR/report.json"` and `sha256sum -- "$GATE_SCRATCH/$GATE_DIR/report.json"`. Compare the digest to the corresponding final or provisional C4 fields. The original gate-vulkan-2 LOOK is from `c595b055acd6f251962128bf722c798d6ba84621`; a later PASS requires its own actual public gate report bytes and commit.

With the full filled UTF-8 LF-only message outside the clean checkout, run `node tools/desktop-finish.mjs --check-order-message "$FILLED_MESSAGE" "$GATE_SCRATCH"`. It independently fetches `refs/heads/local-render-report` from the fixed public film repository without credentials in a fresh disposable Git directory. It requires the exact C4 SHA on that history and the named pack absent in its sole parent. It reads the five exact blobs by C4 SHA, never substitutes the branch tip, and checks all 112 pieces against the locked plan, including declared media SHA-256s and bytes, raw-frame hash coverage, stock encoding and report/inventory equality. Require `FINISH C4 PUBLIC REF`, `captureKey`, all three receipt hashes, `FINISH C4 PIECE LEDGER: OK` and `FINISH ORDER MESSAGE: OK` to agree with the independently accepted C4 and gate roles. Offline, unavailable ref/commit, failed fetch, or unverifiable pack introduction means HOLD even if a local object or old fetch exists. This checks receipt metadata and actual gate-report bytes, not capture media or visual evidence. The four-line parser `node tools/desktop-finish.mjs --check-order-block -` only checks the block.

Commit the exact checked LF message without added carriage returns or other edits. Before publishing, run `node tools/desktop-finish.mjs --check-order-body "$FINISH_SHA" "$FILLED_MESSAGE"` to compare the raw Git commit body byte-for-byte, and require `FINISH ORDER BODY: OK` with that exact SHA. After publication independently fetch public main, verify that the published first-parent FINISH SHA is the same commit, and repeat the raw-body check on that exact SHA before sending the order through the authenticated READY channel. The PC's normal order check independently rejects CR and invalid UTF-8 in the raw commit body. Do not ask the PC to discover authority from a file, newest timestamp, output filename or local manifest.

## Prepare the PC and launch once

Use the fixed film clone F and its existing W on the PC's internal fixed NTFS drive. Only after accepted C4 and separate authenticated FINISH authority, put the exact three already verified production assets into the local `F/out/work/desktop/finish/inputs` folder before launch. The command gives that path explicitly and neither downloads nor uploads. Do not sign in, fetch media, use rehearsal, change take, retime content, alter the picture, change power or retry automatically. The kit's separate read-only input retrieval is not part of this block. Resolve any missing input with the Builder first.

Use the last fresh authenticated S8 round and verify its newest named order SHA agrees with the Builder's separately stated FINISH SHA. Then S8-in that exact SHA while idle. The literal bootstrap below is copied from that authenticated order, not run from an unknown checkout. It checks the fixed origin, the immutable first-parent order, the bound prior CURE and both audited SHA-256 pins before executing any checkout code, and compares each tracked tool and dependency-source file to its exact committed bytes. The local run requires Node 22 or newer and matching first FFmpeg and ffprobe version lines from both accepted capture receipts. It records the absolute executables, executable byte hashes, complete build-string hashes and QA-file identity, and refuses stale proofs. The capture-time executable bytes and DLLs are UNKNOWN because the capture records only the version lines. Leave the normal S2 tools installed; do not install or substitute a new build at this step.

Before the numbered launcher starts, the non-authorizing `--check-launch-layout` checks the three exact local assets, independently fetches and verifies the public C4 in disposable Git storage, then only reads local capture metadata and numbered gate files. It matches `captureKey` and the three receipt SHA-256s at `$W/capture-vulkan-2` to C4. This is a read-only snapshot of the capture and checkout, before native qualification, not a capture lease or a check of any chunk media. Do not use it as no-writer or launch authority. The worker verifies native proof first, takes the capture read lease, and repeats the full fresh public and local receipt check before opening or hashing chunks and independently verifying decoded frame counts. The worker and separate acceptance retain and verify the public C4 attestation with the exact three receipt hashes. Each separate acceptance, including the repeat before post-reply S8, again needs fresh public retrieval. Offline or a mismatch is a HOLD even when old Git objects or local receipt snapshots agree.

Before launching, qualify the actual local Windows main-session Claude Code Bash controller. Do this only while idle after accepted C4 and separate authenticated FINISH authority. In the main interactive session, submit two separate harmless Bash tasks with `run_in_background=true`: `printf '%s\n' 'FINISH CONTROLLER PROBE ZERO'; exit 0` and `printf '%s\n' 'FINISH CONTROLLER PROBE NONZERO'; exit 76`. Submit and verify them one at a time. For each, save its controller task ID and output-file path, monitor with Read on that path and retain the output with its exact sentinel. Match each distinct task ID to Claude Code's separate completion notice with the actual numeric exit, respectively 0 and 76. The sentinel identifies output, not the exit. A launch response, `/tasks` status or a completion label without the numeric exit is not proof. If either ID, sentinel or actual numeric exit is missing, wrong or unmatchable, HOLD without launching. Linux tests and the native scratch model do not qualify this controller or session.

Only with both qualified observations, run this exact native Git Bash block as one **background** Bash task with `run_in_background=true` in that same main session. Retain the task ID, controller output-file path, monitored output identifying the exact order, numbered log and journal, and Claude Code's matched numeric completion notice. The existing PowerShell self-test mode in W must already exist and the process probe must return exit 0 and exactly `TOOL CLEAR`. One person operates this PC: do not run a second writer or change the binaries, packages, inputs, capture, or work and output folders while FINISH is working. The native disposable self-test checks same-volume NTFS, a long Unicode path, a junction refusal, reported free space, file flush then rename with exact readback, no-clobber, interrupted lease and resumption, and injected disk-full refusal. It also runs the actual finish worker on a tiny synthetic dual delivery in a disposable folder, uses fresh observers to recover the live descendant and the ended worker, and checks both files again in a separate process. Scratch AAC is decoded and compared to its local prepared stream; that does not compare the codec to a golden independent PCM hash or establish authored sync. File flush and rename readback do not prove rename persistence across power loss. The actual Windows Bash/CIM/process and NTFS lifecycle is UNKNOWN until this self-test passes on this PC. The self-test does not fill the drive or render the film, and must pass before the worker opens production capture receipts or chunks. A failure before a task log is created is still a failed launch; retain its task output and exit and send R1.

```bash
# FINISH (background, no checkout or remote write)
set -e -o pipefail
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES
unset GIT_COMMON_DIR GIT_NAMESPACE GIT_CONFIG_COUNT GIT_CONFIG_PARAMETERS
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
STATUS="$(git status --porcelain=v1 --untracked-files=all)"
test -z "$STATUS"
BODY="$(git cat-file commit "$ORDER" | sed '1,/^$/d')"
MF='a56a21f3700e1d479447327b46865bffdb7b2a4ffb12994edca6cfb942d8a70d'
TOOLS='df2b9102da09ca2b175bc86b21d47490a78227bd2a012dcdd53f62cafa925aa4'
[[ "$MF" =~ ^[a-f0-9]{64}$ && "$TOOLS" =~ ^[a-f0-9]{64}$ ]] || exit 64
test "$(printf '%s\n' "$BODY" | sed -n '/^FINISH-MANIFEST-SHA256:/p')" = "FINISH-MANIFEST-SHA256: $MF"
test "$(printf '%s\n' "$BODY" | sed -n '/^FINISH-TOOLS-SHA256:/p')" = "FINISH-TOOLS-SHA256: $TOOLS"
MF_ACTUAL="$(sha256sum -- handoff/desktop/finish.json)"
test "${MF_ACTUAL%% *}" = "$MF"
CURE_LOCK="$(sed -nE 's/^  "lockedCommit": "([a-f0-9]{40})",$/\1/p' handoff/desktop/finish.json)"
[[ "$CURE_LOCK" =~ ^[a-f0-9]{40}$ ]]
PARENTS="$(git rev-list --parents -n 1 "$ORDER")"
[[ "$PARENTS" =~ ^[a-f0-9]{40}\ [a-f0-9]{40}$ ]]
PRIOR="$(git log --first-parent --format='%H %s' "$ORDER^" |
  awk '/^[0-9a-f]+ (READY|CURE|HALT|FINISH)( |:|$)/ {if (seen == 0) print; seen++}')"
case "$PRIOR" in "$CURE_LOCK CURE: "*) ;; *) exit 64 ;; esac
LIST_SHA="$(git ls-tree -r -z "$ORDER" -- tools package.json package-lock.json config cut assets-src/subs | sha256sum)"
test "${LIST_SHA%% *}" = "$TOOLS"
git ls-tree -r -z "$ORDER" -- tools package.json package-lock.json config cut assets-src/subs |
while IFS= read -r -d '' row; do
  META="${row%%$'\t'*}"
  NAME="${row#*$'\t'}"
  case "$META" in '100644 blob '*|'100755 blob '*) ;; *) exit 65 ;; esac
  test -f "$NAME" && test ! -L "$NAME" || exit 65
  git cat-file blob "${META##* }" | cmp -s -- "$NAME" - || exit 65
done
BLOCK="$(printf '%s\n' "$BODY" | sed -n '/^BEGIN CARCASS FINISH CAPTURE V1$/,/^END CARCASS FINISH CAPTURE V1$/p')"
test "$(printf '%s\n' "$BLOCK" | sed -n '2p')" = 'ACCEPTED_CAPTURE_DIR: $W/capture-vulkan-2' || exit 64
printf '%s\n' "$BLOCK" | node tools/desktop-finish.mjs --check-order-block -
. tools/desktop-pc.sh
. tools/desktop-finish-launch.sh
CAPTURE="$W/capture-vulkan-2"
test -d "$W/logs"
node tools/desktop-finish.mjs --check-launch-layout "$CAPTURE" "$ORDER"
test -f "$W/powershell-way.txt"
CARCASS_PS_WAY="$(tr -d '\r\n' < "$W/powershell-way.txt")"
case "$CARCASS_PS_WAY" in encoded|plain) ;; *) exit 65 ;; esac
if [ -e "$CARCASS_HALT" ] || [ -e "$W/npm-ci-needed.txt" ]; then exit 75; fi
carcass_finish_run "$ORDER" "$CAPTURE" "$F/out/work/desktop/finish/inputs"
```

## Monitor, recover and report

- **While live:** Continue stock S8-round in watch-only form while checking the exact numbered FINISH task. Do not call S8-in, write a marker, start another writer, or kill the active worker if a newer named order is observed. Record the new SHA, let the worker end with the lease, and hold acceptance. The worker emits its Node ID, phase, index, elapsed time and estimate every 25 seconds; static phases can show pending. Linux held-native calibration measured 27.31 seconds for 162 frames of whole-picture QA and 19.67 seconds for mandatory replay, about 57.3 minutes combined if linearly extrapolated. That is not a forecast or timeout; PC runtime is UNKNOWN. Neither age nor a missing task ID is proof for clearing a lease.
- **On task or machine-check failure, fetch failure, interruption, new order or ambiguous machine verdict:** Keep both captures and all numbered gate evidence, release and stage including partial files, proved journal, numbered FINISH log, task journal, worker exit, native receipt and scratch, and any controller output and completion notice. Without separate authenticated corrective authority, use only the literal FINISH-only read-only recovery, safe R1 and watch-only S8, even after restarting the agent. Do not use P-log, P3, H-stop or cutoff, accept, start player review, salvage, edit or synthesize evidence, or rerun FINISH.
- **P1 is proof-only for FINISH:** A journaled live or unknown PID, missing journal or worker status, reused PID, missing child exit, unreadable process inventory, or mismatched task identity is a hold, not permission to remove anything. The recovery command does not kill, clear or write. If the empty `W/start.lock` is stranded, preserve it until independent evidence establishes that this exact Bash launcher, both Node phases and all descendants are gone and that no other writer owns it. A verified Windows reboot after this exact journal's launch, with independently verified no new run, may establish that the old processes ended. Check for any new activity; get separate Builder clearance before using only `rmdir -- '/c/Users/Brandon/Desktop/The-Carcass-4K/work/start.lock'` on the confirmed empty stranded directory. No force or substitution. In FINISH the stock P1 instruction to repeat the call does not apply, even after proof and clearance. Report and continue watch-only S8 without rerunning FINISH.
- **On independently observed outer background task exit 0:** Use Claude Code's separate numeric completion notice matched to the exact controller task ID. Read the monitored output again at completion and retain it showing this order SHA and exact numbered `FINISH LOG`. Run the separate read-only acceptance check while idle. The films, reports, 24 native review JPEGs and any conditional byte parts stay local. The check does not freshly inventory the JPEGs or parts; if using parts, reassemble only into an empty separate folder and verify the whole-movie hash. Machine PASS does not wait on players or a human reply.
- **On missing, nonzero or ambiguous outer exit:** HOLD. Preserve everything and use read-only recovery, safe R1 and watch-only S8. Do not run `MODE=accept`. The `finish.log.worker-exit` file and journal record only worker-side status known to Bash before its tail. The journal specifies whether the worker exited or the native preflight stopped it from starting. Neither is the exit of the outer background task. A launch response, task status, printed exit, PASS, removed lock, process absence or reboot cannot establish it. Never infer or synthesize the observation. There is no durable outer observer in this kit; if the controller observation is lost, the outer exit is UNKNOWN and there is no acceptance.
- **Safe R1 note:** In the approved R1 note-only channel send order SHA, relative capture directory/backend and accepted gate hash, first-parent capture provenance, take, numbered task name, separate worker and outer task exits or UNKNOWN, final verdict, both byte counts and SHA-256s, QA minima and indices, AAC ledger/PCM proof, and the player names, versions and status or exact failed point. Report machine PASS as pending human review until answered. Record Brandon's answer word for word, with UTC, in the local session and relay it verbatim via the approved note channel if safe. Do not send media, sound, full path-bearing reports, screenshots or the task command. FINISH writes nothing to GitHub. Keep power unchanged and continue watch-only S8.

To finish from the same capture after HOLD, the Builder must separately authenticate corrective authority naming the same accepted capture, backend and gate, with a newly audited path to adopt and independently reverify complete outputs under a genuinely observed verification task, or a separately fenced noncolliding delivery path proving both movies from the same held chunks and fixed inputs. This kit has no salvage path. A new SHA alone cannot override fixed take 1, an existing proved journal or output names.

Run this entire block for either recovery or the separate check. For recovery keep `MODE=recover` and `TASK=''` to enumerate the exact SHA's numbered tasks. If more than one exists, use only a name independently identified by the original background task or its worker record, set it in `TASK` and run the read-only command again. Never choose newest by timestamp. If the journal was not written, report the discovered numbered path and whatever independent task output survives; do not infer process death. For acceptance set `MODE=accept`, `LOG` to the exact numbered `FINISH LOG` and `OUTER_TASK_ID` and `OUTER_EXIT` from the matched Claude Code completion notice. Set `OUTER_LOG` and `OUTER_ORDER` to the exact numbered `FINISH LOG` and order SHA shown in that task's retained monitored output. These inputs are an operator report of independent evidence, not a cryptographic controller attestation. Never fill them from the worker record or a guess. The same guard authenticates every pinned blob before either mode executes checkout code. The exact local FINISH checkout must still be in place, even if a newer order has been observed. No checkout or remote write.

Acceptance requires the numbered native receipt, journaled worker exit 0, separate controller-observed outer exit 0 and fresh PASS line. It independently checks both movies' lengths, SHA-256s, presentation, indexed video and AAC seek witnesses, observed AVC and AAC packet ledgers and playback PCM against approved local inputs and the report. It then performs one successful authenticated S8 look and verifies the newest named first-parent SHA is still this exact FINISH SHA. Machine verification ends only at exit 0 with last line `FINISH CURRENT ORDER: OK` and that SHA. A noisy or cached result, fetch fault or different SHA is a hold, not a rerun. Builder acceptance additionally waits for the local player review and unconditional post-reply repetition below.

```bash
# FINISH-only recovery or separate local acceptance
set -e -o pipefail
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES
unset GIT_COMMON_DIR GIT_NAMESPACE GIT_CONFIG_COUNT GIT_CONFIG_PARAMETERS
unset NODE_OPTIONS NODE_PATH FFREPORT
export GIT_OPTIONAL_LOCKS=0 GIT_NO_REPLACE_OBJECTS=1 GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never
export PATH="/c/Users/Brandon/AppData/Local/Microsoft/WinGet/Links:/c/Program Files/nodejs:$PATH"
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity
ORDER='EXACT_AUTHENTICATED_FINISH_SHA'
MODE=recover
TASK=''
LOG=''
OUTER_TASK_ID=''
OUTER_EXIT=''
OUTER_LOG=''
OUTER_ORDER=''
[[ "$ORDER" =~ ^[0-9a-f]{40}$ ]]
test "$(git config --local --get-all remote.origin.url)" = 'https://github.com/BrandonChurch93/The-Carcass-Perplexity.git'
test "$(git rev-parse HEAD)" = "$ORDER"
STATUS="$(git status --porcelain=v1 --untracked-files=all)"
test -z "$STATUS"
BODY="$(git cat-file commit "$ORDER" | sed '1,/^$/d')"
MF='a56a21f3700e1d479447327b46865bffdb7b2a4ffb12994edca6cfb942d8a70d'
TOOLS='df2b9102da09ca2b175bc86b21d47490a78227bd2a012dcdd53f62cafa925aa4'
[[ "$MF" =~ ^[a-f0-9]{64}$ && "$TOOLS" =~ ^[a-f0-9]{64}$ ]] || exit 64
test "$(printf '%s\n' "$BODY" | sed -n '/^FINISH-MANIFEST-SHA256:/p')" = "FINISH-MANIFEST-SHA256: $MF"
test "$(printf '%s\n' "$BODY" | sed -n '/^FINISH-TOOLS-SHA256:/p')" = "FINISH-TOOLS-SHA256: $TOOLS"
MF_ACTUAL="$(sha256sum -- handoff/desktop/finish.json)"
test "${MF_ACTUAL%% *}" = "$MF"
CURE_LOCK="$(sed -nE 's/^  "lockedCommit": "([a-f0-9]{40})",$/\1/p' handoff/desktop/finish.json)"
[[ "$CURE_LOCK" =~ ^[a-f0-9]{40}$ ]]
PARENTS="$(git rev-list --parents -n 1 "$ORDER")"
[[ "$PARENTS" =~ ^[a-f0-9]{40}\ [a-f0-9]{40}$ ]]
PRIOR="$(git log --first-parent --format='%H %s' "$ORDER^" |
  awk '/^[0-9a-f]+ (READY|CURE|HALT|FINISH)( |:|$)/ {if (seen == 0) print; seen++}')"
case "$PRIOR" in "$CURE_LOCK CURE: "*) ;; *) exit 64 ;; esac
LIST_SHA="$(git ls-tree -r -z "$ORDER" -- tools package.json package-lock.json config cut assets-src/subs | sha256sum)"
test "${LIST_SHA%% *}" = "$TOOLS"
git ls-tree -r -z "$ORDER" -- tools package.json package-lock.json config cut assets-src/subs |
while IFS= read -r -d '' row; do
  META="${row%%$'\t'*}"
  NAME="${row#*$'\t'}"
  case "$META" in '100644 blob '*|'100755 blob '*) ;; *) exit 65 ;; esac
  test -f "$NAME" && test ! -L "$NAME" || exit 65
  git cat-file blob "${META##* }" | cmp -s -- "$NAME" - || exit 65
done
case "$BODY" in 'FINISH: '*) ;; *) exit 64 ;; esac
BLOCK="$(printf '%s\n' "$BODY" | sed -n '/^BEGIN CARCASS FINISH CAPTURE V1$/,/^END CARCASS FINISH CAPTURE V1$/p')"
test "$(printf '%s\n' "$BLOCK" | sed -n '2p')" = 'ACCEPTED_CAPTURE_DIR: $W/capture-vulkan-2' || exit 64
printf '%s\n' "$BLOCK" | node tools/desktop-finish.mjs --check-order-block -
case "$MODE" in
  recover)
    if [ -n "$TASK" ]; then node tools/desktop-finish.mjs --inspect-task "$ORDER" "$TASK"
    else node tools/desktop-finish.mjs --inspect-task "$ORDER"; fi ;;
  accept)
    if [ -z "$LOG" ] || [ -z "$OUTER_TASK_ID" ] || [ "$OUTER_EXIT" != '0' ] || [ -z "$OUTER_LOG" ] || [ "$OUTER_ORDER" != "$ORDER" ]; then
      printf '%s\n' 'FINISH HOLD: outer background task exit zero not independently observed; preserve all evidence and use recovery or watch-only S8.'
      exit 75
    fi
    node tools/desktop-finish.mjs --check-local-acceptance "$ORDER" "$LOG" "$OUTER_TASK_ID" "$OUTER_EXIT" "$OUTER_LOG" "$OUTER_ORDER"
    . tools/desktop-finish-launch.sh
    carcass_finish_fresh_order "$ORDER" ;;
  *) exit 64 ;;
esac
```

### Local player review

Brandon owns this entire player review, including the visual and listening evidence, exact apps, opens and seeks. The PC agent may relay these instructions and record Brandon's reply, but must not perform the review or supply those findings on his behalf.

Brandon: after the separate machine check has authenticated the exact checkout, run this read-only inventory in Windows PowerShell, not a player installer or update. The OS build chooses Media Player (`Microsoft.ZuneMusic`) on Windows 11 or Movies & TV (`Microsoft.ZuneVideo`) on Windows 10. The other player is Microsoft Edge. Use only the exact detected pair and record both versions before opening either film.

```powershell
Set-Location 'C:\Users\Brandon\Desktop\The-Carcass-4K\The-Carcass-Perplexity'
$playerProof = [scriptblock]::Create((Get-Content -LiteralPath '.\tools\desktop-finish-player.ps1' -Raw))
& $playerProof -Action Check
```

Review both `The Carcass - Final Film 4K 60 fps - 3840x2160.mp4` and `The Carcass - Final Film 60 fps from the 4K picture - 1920x1080.mp4` in `F/out/work/desktop/finish/release`, one film and one player at a time:

- **Media Player or Movies & TV:** In File Explorer, right-click each exact MP4, choose Open with, select exactly the named installed player, and choose Just once if Windows offers that choice. Do not change the default app. Close any other session of that player. For each of the five seek points, run the line below in Windows PowerShell with the literal listed value and visually check the paused picture before the next seek. A refused, rounded beyond one frame or unprovable seek is a failed point.
- **Microsoft Edge:** Open the exact `msedge.exe` printed by the check, then use Ctrl+O and select the exact MP4 in the release folder. Confirm the address begins with `file:` and names that film, not a web page. Use the local file's playback controls for the continuous review. For exact seek times open DevTools with F12, select Console, and type the line below with the listed number, one at a time. Verify it returns the requested time within one frame and inspect the paused picture after each seek. If local playback or console seeks are unavailable, record a hold without changing browser policy or downloading anything.
- **Five seeks per film per player:** `0.00`, `0.20`, `49.40`, `108.70` and `168.00` seconds. Play the first few seconds before seeking back to zero so the first check exercises restart, not just opening. Require the expected picture at each point, not blank, frozen on the previous position or visibly the wrong point. Also play each film end to end in each player and verify unstretched 16:9, normal sound, captions end to end and audio/caption sync. If a player is missing, will not open either film, or fails any point, Brandon includes its exact name and point in his reply. No alternative player, install, download or FINISH retry.

```powershell
& $playerProof -Action PackagedSeek -Seconds '0.20'
```

```javascript
await (async (t) => { const v=document.querySelector('video'); if(location.protocol!=='file:'||!v||!Number.isFinite(v.duration)||v.duration<=t) throw Error('FINISH PLAYER HOLD'); v.pause(); if(Math.abs(v.currentTime-t)>0.001) { await new Promise((ok,fail)=>{const timer=setTimeout(()=>fail(Error('FINISH PLAYER HOLD')),5000);v.addEventListener('seeked',()=>{clearTimeout(timer);ok()},{once:true});v.currentTime=t;}); } if(!v.paused||v.readyState<2||Math.abs(v.currentTime-t)>1/60) throw Error('FINISH PLAYER HOLD'); return v.currentTime; })(0.20)
```

The PC agent asks Brandon for the review once after the first separate machine check succeeds. On any reply, record it verbatim with UTC and repeat the entire separate read-only acceptance block, including its fresh authenticated S8, after that reply. A previous S8 cannot cover this repetition. Send a successful safe R1 only if Brandon explicitly confirms every point and this post-reply check succeeds. No answer, uncertainty, unavailable evidence, any failed point or any failed post-reply check is a hold, not a rerun or substitution. Send safe R1 with the exact hold, then return to watch-only S8.

## What a PASS proves

Both the strict decoded 4K and one-pass Lanczos HD pictures are compared against an independently rebuilt caption composite at all 11,861 indexed frames, including f0 through f3 and both ends of all 112 pieces. Every Y, U and V sample belongs to an evaluated local tile, including the HD boundary rows. Minimum full-frame PSNR is 37 dB and minimum per-plane tile PSNR is 27 dB. The sampled outside-band floor remains 37.489 dB, with the original strict distinct-neighbour and hard-cut checks unchanged. There are also 54 gated decoded caption witnesses at each size: band floor 36 dB, glyph-support signal floor 8 dB and a strictly positive margin against the tested small spatial translations. Decode metrics are complemented by mandatory independently regenerated, exact indexed H.264 packet ledgers at both sizes; neither a raw timing tie nor a more similar opposing raw hypothesis can bypass that replay.

Both output containers are fast-start, exact-duration 60 fps H.264. The container proof and every-index QA check square pixels and 16:9, including explicit MP4 `pasp`, exact coded and track dimensions and the AVC SPS VUI. The MP4 `colr` and VUI must both declare limited-range BT.709 primaries, transfer and matrix. Movie and track transforms must be identity, with no display-matrix side data. Both tracks must be enabled, in the movie and default, with no extra tracks. Movie rate, movie volume and audio-track volume must each be 1.0. User metadata, a substituted title and chapters are refused. Every MP4 sync sample row must identify a true AVC IDR and every true IDR must have its sync entry; the exact decode-order IDR set is included in each independent replay ledger. Five ordinary pre-input seeks at each size must decode the same indexed frame bytes as sequential playback.

The only allowed edit per track is one continuous full-duration entry at rate 1.0, with no empty, repeated or shortened segments. The video edit starts at the first composition sample proved on the exact 60 Hz grid (normally 2,000 ticks on the 60 kHz clock for AVC decode reorder). The AAC edit skips exactly 1,024 priming samples and ends at the exact 9,488,800 playable stereo sample pairs; neither trim of playable content nor a late start is allowed. Every presentation check requires the exact paired AAC roll description and full access-unit map, with one preceding access unit. Both outputs retain the prepared AAC-LC decoder config, packet order and linear playback PCM. At each bounded noninitial witness, the audio-only MP4 test seeks one AAC access unit before the target, not to the target itself. It discards that first decoded unit and compares the following target unit with linear playback PCM byte for byte. A separate fresh decode feeds only the verified preceding and target access units and must also match linear PCM at the target. The prepared audio must pass the same PCM comparison before the picture mux. There is no relaxed fallback for a decoder or source that cannot reproduce those bytes. This is not exhaustive audio seeking or proof that the installed players honor the edit or roll. Originally authored audio sync, actual local-player behavior, and untested seek positions are UNKNOWN.

The fixed capture is held read-only against the stock writer. Both newly muxed movies are hashed before QA and rehashed against those same records after QA and at create-only promotion, with stage identities checked across those operations. All release bytes are rehashed before the PASS receipt. The checks are for one authorized operator and the cooperating stock writer. Temporary same-privilege swaps, changed ACLs, OS and DLL identity, storage faults, writes after verification and rename persistence across power loss are UNKNOWN to this proof. Normal disk/device failure must still be treated as a stop.

Brandon, please review both local FINISH films in the two players named above. Tell me the exact player versions and whether all opens, picture, sound, caption, sync and seek checks pass, or name the player, film and point that fails.
