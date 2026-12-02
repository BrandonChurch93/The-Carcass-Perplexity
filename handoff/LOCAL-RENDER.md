# The Carcass: the 4K film on Brandon's Windows PC

Read this file to the end before you run anything. This is the order for Claude Code on Brandon's Windows 11 desktop with the NVIDIA RTX 5080. Do S1 through S7 while Brandon is at the PC. Once setup is done and READY applies, continue immediately to the unattended test. After setup assume Brandon is away: do not ask him a question, wait for an answer, or turn a request for approval into a different command.

The whole film has 11,861 frames at 3840 × 2160, 60 frames a second, in 112 silent pieces. A named order may draw fewer pieces. The Builder reads the reports and sends orders from the cloud. The film is finished only on the Builder's FINISH order.

## The newest order

**MEND parts, Wednesday 2 December 2026: share review copy 2 in two parts.** The drawing, the check and both encodes of 1 December are done and are not repeated. The review step stopped before any upload because the 4K file, 2,250,153,636 bytes, is larger than one release file may be (2,147,483,648 bytes). Brandon asked on 1 December at 11:44 PM Mountain Time that it be split in two parts, shared that way and joined again by the Builder. This order does only that. It draws nothing, tests nothing and encodes nothing. One command reads the two finished files in `review-copy-2`, checks each against the size and the SHA-256 beginning this PC reported, cuts the 4K file by bytes into two parts in the new folder `review-copy-2/parts` while the whole file stays unchanged where it is, proves that the two parts read back in order are the whole file, and puts four files into the new private release `review-copy-2`: the two parts, the 1080p copy whole, and a text file that says how to join the parts.

1. Start only when no test, capture, report, review or checkout is active and nothing heavy runs. Use the pinned order SHA in the pasted prompt and a successful fresh S8-round, then S8-in. The end must give `IDENTITY: OK engine=10ef2df13d6e1058` and `ORDER: BROUGHT IN` with the exact SHA. Reread this file from the updated clone. Start nothing if HALT exists, if an order is newer, or if any result disagrees.
2. Run none of the steps of the order of 1 December below: no MEND-manifest, gate, intent, write, capture or MEND-review. The capture folders, both drawings and both finished files stay untouched.
3. Run MEND-parts as a background task and wait for it. It needs 3 GB free beside the checkout. The cut and its proof take minutes. The upload of about 2.9 GB may take up to three hours. Start nothing else while it runs, and do not stop it for being slow.
4. Require exit 0 and the last line `MEND: REVIEW COPY 2 PARTS UPLOADED review-copy-2`. Send a short R1 note with the `WHOLE:` line and the four `ASSET:` lines of its log, which give each name, its bytes and its SHA-256, and the release tag. Then wait at S8. Do not start FINISH or restore power.

Any other end stops this order: the last line `MEND: REVIEW COPY 2 PARTS STOP`, a `NOT STARTED` line, a missing line or a nonzero exit. Keep every file, the parts and any draft release. Do not run MEND-parts a second time, do not delete a draft, and do not cut or upload by another command. Write the `STOP:` line of the log and the exit to the journal, send R1 with the last ten lines of the log, then wait at S8. Do not ask Brandon, sign in, look at credentials or change settings. After a restart during MEND-parts, account for tasks and locks as in restart and P below, do not repeat it, send R1 and wait.

If, on Brandon's own word, you cut or uploaded the 4K file by another way before this order reached you, run nothing here. Send R1 saying what you made, with each file's name, bytes and SHA-256 and where it was put, then wait at S8. The Builder checks it from there.

### MEND-parts command

~~~bash
# MEND-parts (background)
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh && TZ=MST7 carcass_review_parts
~~~

## The order before this one, done on 1 December

Kept as the record of what was done under the order `6a73c8f13f5386632d50352ac066950c5e01ba2e` and for the commands the helper still names. Under the MEND parts order above, run none of it.

**MEND, Tuesday 1 December 2026: patch the second Vulkan drawing.** Brandon named three motion faults after watching the first review copy. This order draws only the pieces in `handoff/review-copy/mend.json`, using the renewed Heart, Spine and Eye. The finished copies for Brandon are for review, not FINISH. Keep both earlier capture folders, their logs, receipts, chunks and old override exactly as they are. Do not move, rename, overwrite or write into either earlier drawing.

1. Start only when Brandon has stopped watching and no earlier test, capture, report, review or checkout is active. Use the pinned order SHA in the pasted prompt and a successful fresh S8-round, then S8-in. The old watcher does not name MEND; the prompt tells you how to confirm this exact newest order on the fetched first-parent main. The end must give `IDENTITY: OK engine=10ef2df13d6e1058` and `ORDER: BROUGHT IN` with the exact SHA. Reread this file from the updated clone. Start nothing if HALT exists, if an order is newer, or if any result disagrees.
2. Run MEND-manifest. It proves the exact tracked manifest bytes, engine, and all units the Builder filled in, and records the check. Proceed only on exit 0 and `MANIFEST: RIGHT`. Run one fresh numbered Vulkan test using MEND-gate, not the general T3 command. Use the pinned S3 Chromium, not installed Chrome. The gate draws the comparison frames in manifest order on one page unless it opens a new page for an automatic retry. It draws Heart frame 4218 just after 3120, then checks 4218 again later in the same test. Let the tool do both. Do not change the order, open a fresh page yourself, or run D3D11 or a second test. Watch during the test as W1 says. Note the actual test number, read its completed task output and exit receipt, then send its T2 report using R2-gate-vulkan. Wait for that report to finish before continuing.
3. Only exit 0 with `GATE: PASS` and recorded permission, or exit 2 with `GATE: LOOK`, `capture=allowed` and recorded permission, can start the drawing. LOOK is provisional. In the matching gate JSON require the manifest SHA from MEND-manifest and this order's commit. The gate records `mend` with the list SHA and piece indexes, and for every manifest comparison in a listed piece it puts `mendReference` on that frame's report row. The tool requires the renewed software receipt to match the new identity and manifest, and verifies the PNG bytes before comparing. Do not take an older permission, a report without this proof, or a held LOOK.
4. Run MEND-check, MEND-intent, MEND-write, then MEND-written. The target note is `$W/mend-capture-target.txt`; it is separate from the old `capture-dir-vulkan.txt`, which must not be written. Only the helper may start the fixed third capture, `$W/capture-vulkan-3`. Do not create it by hand. The first check must give `TARGET: ABSENT`, `FOLDER: ABSENT`, and no target intent or written lines in the journal. The next three blocks must give `INTENT: WRITTEN`, `TARGET: WRITTEN`, and `WRITTEN: RECORDED` with exit 0. Run MEND-check again immediately before every launch. Require `TARGET: RIGHT`, both target journal lines, and either `FOLDER: ABSENT` or `FOLDER: PRESENT` with a recorded start naming that folder and this gate.
5. Run MEND-capture as a background task, copying in the actual gate number. Watch during drawing as W1 says. Treat a newer MEND like a CURE under W2. The only success is exit 0 and `CAPTURE: COMPLETE chunks=<n> frames=<m> gate=<PASS or LOOK> list=mend`, with counts matching the capture receipt and the listed pieces. The new folder contains only the selected picture pieces, their proofs and run files. The tool resumes verified pieces rather than drawing them again. On an interruption, check for newer orders and prove the old task is gone; resume only under the normal C2 limits, with this same gate, list, target and helper. Stop first for any unexplained exit or state.
6. Send C4 with R2-capture, with no report task already active. It includes `redrawn-pieces.txt` with the name, bytes and SHA-256 of every redrawn piece. After exit 0 and `REPORT: PUSHED`, record that exact report commit with MEND-C4-record. On incomplete capture send its available C4 evidence when idle, and send R1, but do not record C4 as a complete push or start review.
7. No second go-ahead from Brandon is needed. Once the complete C4 push is recorded, and no task is active and Brandon is not watching, take another fresh S8-round. If it finds no newer order and no fetch fault, run MEND-review in the background using the same gate number. The tool verifies the old pieces it uses against `pieces.json` and the new ones against the third capture's receipts. It uses the prepared Colour, Alpha and AAC files from private release `finish-inputs-1`. It checks both caption steps, the whole picture count, key frames, and the copied sound packets. It writes two files into the new sibling folder `review-copy-2`: `The-Carcass-Review-Copy-2-3840x2160-60fps.mp4` and `The-Carcass-Review-Copy-2-1920x1080-60fps.mp4`. These two files may go only to fresh release `review-copy-2` in `BrandonChurch93/The-Carcass-Private`. There is no film or sound upload to the public repo. If either file is too large to upload, keep both local and stop before creating the release. A partial or failed upload may leave a private draft; do not publish it, fix it or retry it.
8. Require exit 0 and `MEND: REVIEW COPY 2 UPLOADED review-copy-2`. Send a short R1 note giving the names of the two local files and the private release tag, then wait at S8. Do not start FINISH or restore power. Do not leave any encode, upload or other heavy work running while Brandon watches the copy.

Any failure, missing proof, unclear task, stale or unfilled value, held gate, or disagreement stops the next step. Keep all files, write the failing step, last safe line and exit to the journal, send R1 when safe, then wait at S8. If a report cannot be sent, leave it queued and still wait; do not go on from a failed C4. Do not ask Brandon, change settings, sign in, look at credentials, or use another command to get past a refusal. If a newer order comes during review, journal it and, for HALT, CURE or MEND, put down the W2 marker. The review worker stops at its next boundary and checks orders again before publishing. Do not checkout while it or its upload may still run.

### MEND commands

Use the same main Git Bash session and background task rules as below. This order does not reinstall the PC, remove a HALT marker, change an override, retry a failed test, or reuse a prior gate.

~~~bash
# MEND-manifest (foreground)
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
S="$(_carcass_mend_head)" &&
M='34f25d258fd9c1e2236ede9bbf2d54e31bf7657860b98f3e131109e4e61518be' &&
U='{"heart":"be4e22ffcbe9b278","ribs":"a47e1bb458475047","breath":"a80db67eb4b1638c","marsh":"21a5beac24efc1b3","spine":"9fe0112538ad3b5e","eye":"5e934e78c096af5f","reveal":"05069ab891b92f17","film":"a811eb13089eda90"}' &&
node --input-type=module - "$M" "$U" <<'MEND_JS' &&
import fs from 'node:fs';
import { createHash } from 'node:crypto';
const [wanted, json] = process.argv.slice(2);
const bytes = fs.readFileSync('handoff/desktop/manifest.json');
const manifest = JSON.parse(bytes);
const units = JSON.parse(json);
const got = manifest.identity?.units;
const keys = Object.keys(units);
if (/^[a-f0-9]{64}$/.test(wanted) === false ||
    createHash('sha256').update(bytes).digest('hex') !== wanted ||
    manifest.identity?.engine !== '10ef2df13d6e1058' ||
    keys.length !== 8 || Object.keys(got ?? {}).length !== keys.length ||
    keys.every((name) => /^[a-f0-9]{16}$/.test(units[name]) && units[name] === got[name]) === false) {
  console.log('MANIFEST: WRONG');
  process.exitCode = 1;
}
MEND_JS
TZ=MST7 carcass_note "MEND $S: manifest check passed, $M" && echo 'MANIFEST: RIGHT'
~~~

~~~bash
# MEND-gate (background)
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh && TZ=MST7 carcass_gate vulkan mend
~~~

~~~bash
# MEND-check (read only)
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh && carcass_mend check
~~~

~~~bash
# MEND-intent
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh && TZ=MST7 carcass_mend intent
~~~

~~~bash
# MEND-write
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh && TZ=MST7 carcass_mend write
~~~

~~~bash
# MEND-written
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh && TZ=MST7 carcass_mend written
~~~

~~~bash
# MEND-capture (background, replace GATE_NUMBER)
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh && TZ=MST7 carcass_capture mend 'GATE_NUMBER'
~~~

~~~bash
# MEND-C4-record (replace REPORT_COMMIT with the hex hash from this successful C4 push)
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
S="$(_carcass_mend_head)" && C='REPORT_COMMIT' && [[ "$C" =~ ^[a-f0-9]{12}$ ]] &&
H="$(git -C "$R" rev-parse --verify HEAD)" && [ "${H:0:12}" = "$C" ] &&
TZ=MST7 carcass_note "MEND $S: C4 pushed, $C"
~~~

~~~bash
# MEND-review (background, replace GATE_NUMBER)
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh && TZ=MST7 carcass_mend_review 'GATE_NUMBER'
~~~

### After a restart during MEND

First account for tasks and locks as in restart and P below. Once idle, take a fresh S8-round and follow a newer order if one appears. Verify the brought-in SHA and the manifest in the journal. Use the first step not proved done. The actual gate number must agree among MEND-check, the gate log and its permission. An interrupted or failed possible gate start is not permission for a second test. Leave it and send R1.

Only two interrupted target states may be finished: with intent, no written line, and both target and folder absent, run MEND-write and MEND-written; with intent, no written line, target right and folder absent, run MEND-written only. Every other unexpected state stops the run. Never correct a wrong target or remove a lock to evade a check. For a cut-off capture, follow C2 within its limits, but never change the gate or target. If a matching capture is already complete, report it if not yet reported and go on to review when allowed. If the review already ended successfully, do not run it again. If review was interrupted, or it may have reached a private draft or release without a matching successful exit receipt, do not repeat it. Send R1 and wait.

### For the Builder, before giving this order

Use the 23-piece list in `handoff/review-copy/mend.json`. It covers all five Heart shots and all four pieces of Spine-05. The matching references are 3120 and 4218 in the Heart, and 7875 and 8172 in Spine-05. The Eye's two Vulkan comparisons, 8780 and 9504, are outside Eye-04 and are not renewed for that shot.

Use the four software references made with the Heart's third lava version and the rock fix. The four records entered main at `bb90f045aeeb3d09cf3f0abb7f247c068dae134b` from `82356ab61d96e30e29ae4a6b53b91014344399ef`. The reference command uses UHD and final tier with the pinned software browser:

~~~bash
node tools/desktop-reference.mjs handoff/desktop/reference 3120 4218 7875 8172
~~~

Read the draw times from the four new records, not the earlier Heart records. The manifest binds each renewed reference's four PNG names and SHA-256 values, raw SHA-256 and peak code. Both identity stamps in all four receipts must match the full manifest identity, even if some picture bytes did not change. Check the manifest identity with `node tools/desktop-identity.mjs`. The two MEND-manifest values above are the first field of `sha256sum handoff/desktop/manifest.json` and the output of `jq -c '.identity.units' handoff/desktop/manifest.json`. Replace `MEND_COMMIT_SHA` in the text pasted to the PC with the exact published order SHA. Do not edit the checked-out prompt or use the draft branch SHA as the order.

STATED: The first review copy used Brandon's pasted FFmpeg graph. The PC report does not give the command. MEND uses the pinned fallback's medium preset and CRF 15 at 4K or CRF 16 at 1080p, with a key frame at least every 60 frames.

## Rules for the night

1. Use native Windows Git Bash, not WSL or a PowerShell shell. Use the one folder tree below. F is the film clone, W is work, and R is the report clone. Do not make a replacement clone or move any of these mid-run. Run no second test, capture, or finish. Never bring an order in, pull, build, install packages, switch branches, or change files in F while a test or capture is running. W and the report clone are separate. The order watch may run during drawing.
2. Do not edit the picture, locked sources, helper, packages, manifest, or handoff files. Do not use another render command, change a limit, clear a tool's own output-folder lock, kill all Chrome or Node processes, or repair a picture by hand. Do not move receipts or run Git resets except the T4 permission-receipt move and the R3 soft reset under their stated conditions. Leave the Solar System folders alone. Leave the visible Chrome window open, in front, and unminimized; do not lock the screen. Do not alter Windows Update, Defender, lock policy, boot settings, or drivers. Only Brandon pauses Windows Update in Settings during setup.
3. Do not push from F. In R push only with the report helper, only to local-render-report. The only sign-in exception is the first setup report in S7, with Brandon present; every Git push still uses the helper. Reports are public. Send only these tools' evidence and your own checked text, JSON, and JPG/PNG pictures. Keep film pieces, full films, sound, secrets, and unrelated files off the public repo. Only the two named review copies may go to the named private release under MEND. Do not paste credentials or unreviewed console dumps. Reports may show local file paths. A report file being accepted by the helper is not proof that it contains no secret or hidden data.
4. If stuck, write the failing step, command, last lines, exit code, and what you did into the journal. Send a short safe note by R1 if possible, then keep watching for an order. Leave the original logs and files in place. Do not ask Brandon and do not improvise another way to draw or push.
5. Use the final verdict AND its exit code. A line above the last line can explain a refusal; keep it too. Never pipe a helper call to another command, because the other command can hide its exit code. Do not use Bash's stop-on-error setting (set -e). Return codes shown here are for the helper itself, not for an output reader or Claude's background launch receipt.

## Run Bash tasks this way

1. Use Brandon's open, local, interactive Claude Code session in the main conversation. Keep it open. Do not run this order in a foreground subagent, a headless print run, an SDK job, or a cloud session. Use local Claude Code v2.1.288 or newer with background tasks enabled, so the capture is not subject to the background duration limit ([Claude Code background command limits](https://code.claude.com/docs/en/tools-reference.md#time-limit-for-background-commands)). If the available session cannot support a background task for the full night, do not start a long run in a foreground tool or detach it with an ampersand. Record that blocker.
2. For every block marked **background**, call Claude Code's Bash tool with the whole block as its command and run_in_background set to true. No ampersand, no nohup, and no shell timeout around the command. Use the full foreground allowance for the short calls that might take longer. The point of the separate background task is to avoid relying on that foreground allowance, which can be ten minutes or less.
3. Bash returns a task ID and an output file, not the command's verdict. Read that file with Claude Code's Read tool. Use the completion notice and read its output again at the end; use /tasks if you need to check that task's status ([Claude Code background commands](https://code.claude.com/docs/en/tools-reference.md#background-commands)). Save the task ID, output-file path, and, when printed, the numbered work log in the journal. Do not stop the Bash wrapper to stop a renderer. It writes the .exit file and releases the start lock only after Node ends.
4. Keep working through the watch rounds while a task runs. Do not end your answer just because Bash accepted a task. If Claude Code itself blocks a command on permission, do not bypass that decision. During S1 through S7, immediately tell Brandon in chat as below. After setup, do not ask Brandon; record the blocker and run only the already-authorized parts. A command waiting for permission is not running. The session must be launched with permission for these commands and background tasks enabled, as in the unattended Solar System run; a one-time approval is not permission for later calls.

## The journal

The file is F's sibling work/JOURNAL.md. The helper writes starts and ends to it. Add a line after each step, every refusal, and whenever you get a task ID, order ID, retry count, or a final report result. Include the current order SHA, backend and log number where they apply. Record the last proven piece count before restarting a capture. Set all clock times you write to Mountain Time; the tools may show the PC's local offset or a UTC finish time.

~~~bash
# J1: Put the actual step, result, and any task ID or path in ENTRY.
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh && TZ=MST7 carcass_note "ENTRY"
~~~

The call takes seconds. Exit 0 has no printed line: carry on. On 1 or an OS write error, check free disk and access to W as in F1; retry once. If it still fails, keep the note in the task output, and send a safe R1 note if possible. Do not attest to a process check that cannot be recorded.

## S. Set up with Brandon present

Do S1 through S7 while Brandon stays at the PC, in the same local Claude Code session that will run unattended. Before starting, have him confirm that he launched Claude Code the same way as for the unattended Solar System film and paused Windows updates for one week in Settings. Brandon's confirmation is the record (STATED); no helper reads whether updates are paused. Do not pause updates for him. If a command is waiting for his approval, the first report needs sign-in, an install needs elevation, a restart is pending, or updates are not paused, tell him immediately in chat in one plain line starting OWNER NEEDED: and name exactly what only he can do. Journal the blocker when possible. Do not wait silently, approve a prompt for him, or bypass it. After setup, do not ask Brandon.

On this PC during the Solar System run of 27 to 28 November: Node v24.13.0, Git 2.56.0, FFmpeg 9.1 full build with libx264, and gh 2.106.0 were measured. Brandon signed in to gh by device login on 28 November. Verify the current programs and the real first report; the earlier gh sign-in does not prove that Git can push.

### S0. Check for an optional daytime preflight first

Do this before the long setup steps, while Brandon can address any blocker. If he did not run preflight and there is no preflight evidence, follow S1 onward normally. Do not run the preflight during this order, rely on its result, or require its files. If preflight may have run, check that its old Claude Code session and reports are actually ended. A missing task window is not proof.

~~~bash
# S0-preflight-state
BASE=/c/Users/Brandon/Desktop/The-Carcass-4K
FILM="$BASE/The-Carcass-Perplexity"
if [ ! -d "$FILM" ]; then
  printf '%s\n' 'PREFLIGHT STATE: no film clone'
  if [ -f "$BASE/work/JOURNAL.md" ]; then grep -a 'PREFLIGHT ' "$BASE/work/JOURNAL.md" || :; fi
  exit 0
fi
cd "$FILM" || exit $?
if [ ! -f tools/desktop-pc.sh ]; then
  printf '%s\n' 'PREFLIGHT STATE: film clone present but helper missing'
  if [ -f "$BASE/work/JOURNAL.md" ]; then grep -a 'PREFLIGHT ' "$BASE/work/JOURNAL.md" | tail -n 12; fi
  for P in out/work/desktop/HALT "$BASE/work/start.lock" "$BASE/work/npm-ci-needed.txt" "$BASE/work/authorizing-gate.txt" "$BASE/work/power-ac-before.json" "$BASE/The-Carcass-Report/.git/index.lock"; do
    if [ -e "$P" ]; then printf 'EXISTS: %s\n' "$P"; fi
  done
  git status --short
  exit $?
fi
. tools/desktop-pc.sh || exit $?
if [ -f "$W/JOURNAL.md" ]; then grep -a 'PREFLIGHT ' "$W/JOURNAL.md" | tail -n 12; fi
for P in "$CARCASS_HALT" "$W/start.lock" "$W/npm-ci-needed.txt" "$W/authorizing-gate.txt" "$W/power-ac-before.json" "$R/.git/index.lock" "$R/.git/rebase-merge" "$R/.git/rebase-apply"; do
  if [ -e "$P" ]; then printf 'EXISTS: %s\n' "$P"; fi
done
if [ -f "$CARCASS_HALT" ]; then head -n 1 -- "$CARCASS_HALT"; fi
git status --short
carcass_state
~~~

| What is there | What to do while Brandon is still available |
|---|---|
| No preflight evidence except a SKIPPED journal note without START or marker, or no preflight evidence at all; and no unexplained lock, marker, owner or permissions | Use S1 onward. A SKIPPED note by itself is not capture permission. A missing film clone is normal only if there is no evidence of a prior run. If the clone exists but helper is missing, check for any prior preflight/lock by its fixed paths before continuing to S1. |
| Known preflight ended cleanly: marker says PREFLIGHT and the exact 40-character SHA also has a matching journal PREFLIGHT DONE, no engine task, start lock, open log, pending npm flag or authorizing file | Keep the tagged marker, gate logs, reports and original power receipt. Use S1/S8 to bring in tonight's READY (not the daytime HALT). If PF restored nonzero AC values, use S5-show, then S5 setup may exit 3; use the S5 fallback to set the existing scheme's two AC timers without replacing the original receipt. |
| Interrupted preflight: marker or START but no matching DONE, a start lock, open log, pending npm flag or old permission | Do not call it clean. Check old Claude tasks and P-state. If an abandoned lock or another owner-only issue is found, tell Brandon immediately with OWNER NEEDED: and the path; no timer cleanup. Resolve it under P/H/R3 using independent proof, not by treating the task as dead. Do not remove any lock before proof. Once idle, bring in tonight's true READY via S8-in; it retries any npm flag. Leave the tagged preflight marker in place, and the fresh gate withdraws any leftover daytime permission before it can authorize. |
| Marker is from an older preflight SHA, picture now differs | Same checks as clean or interrupted, according to that exact SHA's journal and actual state. Keep all older evidence. It cannot authorize tonight's start. Use the evening SHA, identity and new numbered gate. |
| Untagged or suspicious HALT, wrong clone, missing folder with prior preflight evidence, assignment or owner not proved, unrecognized dirty files or any other unexplained state | Tell Brandon immediately with OWNER NEEDED: if his intervention is required. Preserve everything and obtain a clear Builder order. Never remove an unrecognized HALT or permission file. A newer actual HALT or CURE always wins. |

Only a preflight marker whose exact SHA is identified as this film's daytime HALT by its content and matching journal START or DONE can use the special release below. Once evening READY is brought in and all tools are accounted for, this recognized marker alone does not stop the fresh evening gate. It does stop capture until the evening gate has ended with a matching permission and a successful fresh order round has ruled out any later HALT/CURE. Do not release it merely because the checkout changed.

1. **S1, folders and clone.** Use the internal NTFS SSD at C:/Users/Brandon/Desktop/The-Carcass-4K. Do not use a synced, removable, or network folder. Require at least 100 GB free for setup and drawing. If there is already a film clone at this path, use it only if it is the clone Brandon explicitly prepared for this run, or the journal shows you made it for this run. Validate it below. If S1 was cut off, finish checking the same clone; do not overwrite a nonempty path, delete a partial clone, or start a second clone. If the folder is wrong or a clone is partial and cannot be checked, report and wait. Before the helper exists, the bootstrap commands are plain Git Bash.
   
   First check the disk, then run this **background** block only if the film clone is absent. A public clone should not need a sign-in.

   ~~~bash
   # S1-disk
   df -h /c/Users/Brandon/Desktop
   ~~~

   ~~~bash
   # S1-clone
   mkdir -p /c/Users/Brandon/Desktop/The-Carcass-4K/work &&
   cd /c/Users/Brandon/Desktop/The-Carcass-4K &&
   GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never git clone --depth 1 --single-branch --branch main -c core.autocrlf=false https://github.com/BrandonChurch93/The-Carcass-Perplexity.git The-Carcass-Perplexity
   ~~~

   The clone takes minutes. Wait for a successful task before using it. If download failed, wait two minutes and retry once only if no clone directory was left. Otherwise keep what is on disk; follow F1. Use this block to check a completed clone. The last line shows Git's exact HEAD SHA and subject. A dirty status stops this step; do not discard changes.

   ~~~bash
   # S1-check
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity &&
   ORIGIN="$(git config --local --get-all remote.origin.url)" &&
   test "$ORIGIN" = 'https://github.com/BrandonChurch93/The-Carcass-Perplexity.git' &&
   git config --local core.autocrlf false &&
   printf '%s\n' 'ORIGIN: expected public film repository' &&
   git status --short &&
   git log -1 --format='%H %s'
   ~~~

   Require ORIGIN: expected public film repository, a clean status, and tools/desktop-pc.sh and this order file present. If the origin check fails, leave the folder alone. Read this file from the clone. If a fresh depth-one clone's tip is a status note, do not run it as an order. Find the newest first-parent READY, CURE, MEND, HALT, or FINISH with the block below. The first matching line wins. If no line, repeat at most twice (32 more commits each time). Use no checkout other than S8. If there is no order or no helper yet, wait five minutes and try the bootstrap fetch again; do not draw until the Builder's approved helper and order are in place. Do not use this deeper fetch during a run.

   ~~~bash
   # S1-find-order
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity &&
   GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never git -c gc.auto=0 -c maintenance.auto=false fetch --deepen=32 origin main &&
   git log --first-parent --format='%H %s' origin/main |
   grep -m 1 -E '^[0-9a-f]{40} (READY|CURE|MEND|HALT|FINISH)([ :]|$)'
   ~~~

2. **S2, programs and the PC.** Check Node 22 or newer, Git, npm, ffmpeg with libx264, ffprobe, the RTX 5080 and its driver. Use the installed tools. If Node or FFmpeg is missing, install only the named missing package. A later Bash call does not inherit a PATH change made by winget. After a successful install, prepend `export PATH="/c/Users/Brandon/AppData/Local/Microsoft/WinGet/Links:/c/Program Files/nodejs:$PATH" &&` to S2-programs and every later Bash block in this session, including a background block. Check that the installed program is found before proceeding. Do not install a graphics driver or grant a password or elevation prompt. If an install needs elevation, journal it, tell Brandon with OWNER NEEDED: and wait for him to resolve it, then recheck. If the install cannot finish, keep the logs and do not mark setup done.
   
   ~~~bash
   # S2-programs
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   node --version && git --version && npm --version &&
   ffmpeg -version && ffmpeg -hide_banner -encoders && ffprobe -version &&
   nvidia-smi --query-gpu=name,driver_version,memory.total --format=csv
   ~~~

   ~~~bash
   # S2-node-install (background; only if Node is missing or older than 22)
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   winget install --id OpenJS.NodeJS.LTS -e --accept-source-agreements --accept-package-agreements --disable-interactivity
   ~~~

   ~~~bash
   # S2-ffmpeg-install (background; only if FFmpeg or libx264 is missing)
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   winget install --id Gyan.FFmpeg -e --accept-source-agreements --accept-package-agreements --disable-interactivity
   ~~~

   ~~~bash
   # S2-pc
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh && carcass_pc
   ~~~

   carcass_pc takes seconds, allow a minute on first use. Exit 0 ends with PC: folderProtection= (disabled, blocking, audit, disk-sector-block-only, disk-sector-audit-only, or unknown). Read the earlier PC: lines too. Require a local console with a visible primary display and an NTFS work disk. Treat unknown as unknown, not clear. Record resolution, scale if known, driver, free disk, lock timer, pending restart, stored active hours, and folder protection. In Windows Settings, read System > Display, Windows Update, and the screen saver/lock settings if a line is missing. Do not change them. If a restart is pending or updates are not paused for a week, tell Brandon immediately with OWNER NEEDED: and wait for him to resolve it. Do not reboot on your own. If a lock makes the window unsafe or the console/display cannot be checked, tell him what is needed and wait. If another heavy app is drawing, do not close it. Note it and let the gate measure the PC once it is idle.
   
   Exit 1 without a PC: ending can be a work-folder write error: F1. For exit 96 with POWERSHELL: NO WAY or a PowerShell/parser error instead of PC:, use this plain readout and those Windows Settings pages. Do not infer a clear console, no restart, or no folder protection from a failed command.

   ~~~bash
   # S2-pc-fallback
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh || exit $?
   df -h "$W"
   nvidia-smi --query-gpu=name,driver_version,memory.total --format=csv
   MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' query session ||
     printf '%s\n' 'SESSION: unknown from query; check the local console and display with Brandon'
   ~~~

3. **S3, packages and browser.** If S1 found an order behind the tip, bring that exact SHA in via S8 now, idle. If the tip itself is a named order, leave that checkout in place. Run these **background** blocks in order. Run the first before the second. Repeat a failed block once. Do not change the lockfile or run npm install. If the package install says a Windows file is held, wait for this run's installer/file scan to finish before the one retry. If a browser install still fails, record it and wait for a CURE, not installed Chrome.

   ~~~bash
   # S3-npm
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh && npm ci
   ~~~

   ~~~bash
   # S3-chromium
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   PLAYWRIGHT_SKIP_BROWSER_GC=1 node node_modules/playwright-core/cli.js install chromium
   ~~~

   ~~~bash
   # S3-browser-check
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   node --input-type=module -e 'import fs from "node:fs"; import {chromium} from "playwright-core"; const p=chromium.executablePath(); fs.accessSync(p); console.log("BROWSER: "+p)'
   ~~~

   Save the BROWSER: path. The initial pin is Chrome for Testing 147.0.7727.15. The gate records the actual Chrome path, build and hash. Do not point at a different Chrome with an environment variable. This helper has no installed-Chrome switch. Do not add a switch to its command or work around it. No package or browser install while Node is drawing.

4. **S4, check the picture.** Call the order helper on the SHA of the present checkout. This is a check on the same commit, not a move to another one. Use the S8 table for its results. For this first order the line must say IDENTITY: OK engine=10ef2df13d6e1058 before ORDER: BROUGHT IN. If a new order names a different engine, use that engine. Do not draw with IDENTITY: WRONG.

   ~~~bash
   # S4-identity (background)
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   HEAD_SHA="$(git rev-parse HEAD)" && carcass_order "$HEAD_SHA"
   ~~~

5. **S5, keep it awake.** Keep AC power connected. Before changing it, read the two AC timers. Save the old values once and set only the sleep and display AC values to zero. Do not modify DC or hibernate settings. Leave restoration to the final order.

   ~~~bash
   # S5-show
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh && carcass_power show
   ~~~

   ~~~bash
   # S5-setup
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh && carcass_power setup
   ~~~

   Each call takes seconds, allow a minute. With 0, POWER: NOW reports the current values; POWER: VERIFIED action=setup must show both zero and activeSchemeReapplied=True. Retain W/power-ac-before.json. With 3 and POWER: ALREADY SAVED, nothing was changed; read S5-show again. If it is already zero, carry on. If it is not zero, use the plain fallback; preserve the original receipt. With 64 and carcass_power: say show, setup or restore, correct the word. With 1 and a folder write error use F1; with a PowerShell error, or 96 and POWERSHELL: NO WAY, use this read-only fallback before any changes. Use it also to verify after a partial failure. Any other ending goes to F2.

   ~~~bash
   # S5-fallback-read
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   export MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' &&
   powercfg.exe /getactivescheme &&
   powercfg.exe /query SCHEME_CURRENT SUB_SLEEP STANDBYIDLE &&
   powercfg.exe /query SCHEME_CURRENT SUB_VIDEO VIDEOIDLE
   ~~~

   Read the active scheme GUID and each Current AC Power Setting Index (hexadecimal seconds). Record those three original values via J1 before touching the timers if no earlier receipt exists. If a helper setup had already written its receipt, preserve and use that receipt for the original values. If the scheme changed under you, you cannot read the exact old settings, or you cannot journal them, do not change power again. Report and wait. With the recorded scheme still active and the originals safe, use the block below, then repeat S5-fallback-read and require both AC indices to be 0x00000000. On a restart use the read block first; do not save zero over the originals or rerun helper setup just to create a second receipt.

   ~~~bash
   # S5-fallback-set
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   export MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' &&
   powercfg.exe /change standby-timeout-ac 0 &&
   powercfg.exe /change monitor-timeout-ac 0
   ~~~

6. **S6, note setup.** Record the checked commit, versions, GPU and driver, browser path, identity line, old power values or receipt, free disk, and any concern from S2 in the journal. Record Brandon's confirmation that updates are paused as STATED. Keep the names and contents of unrelated programs and the full PC readout local. On a later session do not redo completed setup steps; confirm power, clean checkout and tool state. If an incomplete S step made a receipt, use that receipt rather than starting the step over.
7. **S7, report clone and first setup report.** Make this clone only when it is absent. If it is already there, use only this run's report clone. Check its origin and branch before writing. Use R1 to send the setup note (with approved details from S6). Wait for this first report's real result while Brandon is still present, not for the Builder to reply. Do not label a queued note as pushed.

   ~~~bash
   # S7-clone (background)
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never git clone --depth 1 --single-branch --branch local-render-report -c core.autocrlf=false https://github.com/BrandonChurch93/The-Carcass-Perplexity.git "$R"
   ~~~

   ~~~bash
   # S7-check
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   ORIGIN="$(git -C "$R" config --local --get-all remote.origin.url)" &&
   test "$ORIGIN" = 'https://github.com/BrandonChurch93/The-Carcass-Perplexity.git' &&
   test -z "$(git -C "$R" config --local --get-all remote.origin.pushurl)" &&
   printf '%s\n' 'ORIGIN: expected public report repository' &&
   git -C "$R" status --short --branch
   ~~~

   If the expected ORIGIN: line is missing, do not run a report command in that clone. Keep the evidence in W and note the refused origin check without printing the configured URL. If the branch is wrong, use R3. If the clone is absent and GitHub is temporarily unavailable, try the same S7 clone later only if absent.

   If the first R1 exits 3 with a sign-in or permission error, tell Brandon immediately in chat: OWNER NEEDED: The first setup report could not sign in or write to GitHub. Try S7-use-gh once in the verified, idle report clone, then R3-push, not R1 again. This connects only this clone to the existing gh credential without asking Git or gh to print it. If the first report is still refused for credentials, Brandon may sign in once using GitHub CLI's browser flow while he is there. Ask him to run `gh auth login --hostname github.com --git-protocol https --web` in his own terminal and complete the GitHub sign-in; do not capture or copy a device code. This one interactive exception is for S7 only; it does not make the helper interactive. When Brandon says it is done, try R3-push once and check the result. If it still fails or says access is forbidden, tell him the exact safe reason and stop trying to sign in. Never use a raw Git push or change the film clone's Git credential settings.

   ~~~bash
   # S7-use-gh (only the checked, idle report clone during first setup)
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   gh --version &&
   git -C "$R" config --local --replace-all credential.https://github.com.helper '' &&
   git -C "$R" config --local --add credential.https://github.com.helper '!gh auth git-credential'
   ~~~

   With all other setup requirements satisfied, read the first report result. If it could not land, tell Brandon what stopped it, such as no network, sign-in refused, wrong branch, or a held Git lock. Journal SETUP COMPLETE via J1 with its report SHA or the named local-only outcome. Then write `SETUP DONE, nothing more needs you.` in chat. Do not write it while a render prerequisite or owner permission is still unresolved. Do not end your turn after that line: continue immediately to T1 when the applicable READY is checked out. If there is no applicable READY yet, continue with S8 rounds until the Builder sends one; do not wait for another message from Brandon.

8. **S8, watch for orders and bring one in only when idle.** Use the round below. One round polls for seven minutes plus a potentially slow final fetch and the state readout. Call it with Bash timeout 600000, or as a background task. If the tool says "moved to the background", read its output file and wait for the actual ending; that notice is not a failed or empty ending. If there is no order, call again. After a round returns an order that cannot yet be brought in, delay two minutes while leaving a live test or capture going. Do not spin on the same SHA. Never take a fetch as permission to change F.

   ~~~bash
   # S8-round
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh && carcass_round
   ~~~

   | Last line or earlier note | Exit | Do this |
   |---|---:|---|
   | WAIT: FAULT, or WAIT: ending with last fetch failed | 0 from the wrapper | Check the state printed above it; wait one minute, then round again. After ten in a row journal and send R1; keep watching. |
   | NOTE: the last fetch failed … this order was fetched before, followed by ORDER: | 0 | Treat a cached HALT, CURE or MEND as a reason to stop capture, never as permission to start. Wait for a round with a successful fetch before bringing in an order or resuming. |
   | WAIT: no new order on main, with no fetch fault | 0 | Continue the current step. If idle, round again. |
   | ORDER: and a full 40-character SHA, then subject, with no fetch fault | 0 | Record it. While active, follow W2. When idle, use S8-in. |
   | No WAIT: or ORDER:, an empty ending, or nonzero | other | The helper can hide a failed waiter behind a zero. Use F2, then retry the round once. Continue a known live run without bringing in an order. |

   Where this order says to wait one, two or five minutes before another call, use this **background** block with DELAY_SECONDS set to 60, 120 or 300. Do not use it as the only watch for a live renderer.

   ~~~bash
   # S8-delay (background; 60, 120 or 300 as directed)
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   DELAY_SECONDS=120 && sleep "$DELAY_SECONDS"
   ~~~

   Use the full SHA from the newest successfully fetched ORDER: line, the first matching line from a successful S1 bootstrap fetch, or the exact MEND line proved by the pasted MEND prompt. S4 is the only call that simply uses HEAD. For HALT, put down the fixed W2 marker even if no capture was running, then bring the order in only when idle. Change only ORDER_SHA below, keeping the quotes. Use **background**, because npm ci can run. Read the whole task output. Do not start anything until BROUGHT IN. Once it succeeds, reread this file from the top; follow The newest order. Never remove HALT merely because checkout succeeded. A CURE or MEND can name a new test and capture folder. A FINISH order is when the film is finished; do not devise steps for it here.

   ~~~bash
   # S8-in (background)
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   ORDER_SHA='40_CHARACTERS_FROM_ORDER' && carcass_order "$ORDER_SHA"
   ~~~

   | Last line or clue | Exit | Do this |
   |---|---:|---|
   | ORDER: BROUGHT IN, after the right IDENTITY: OK | 0 | Reread the file and follow the checked-out order. If it printed "the packages changed, running npm ci", run S3-chromium and S3-browser-check before any start. On restart after such an order, use the recorded browser check or run those blocks before starting. |
   | carcass_order: give the 40 characters | 64 | Copy the full SHA shown by S8-round, not its subject or origin/main. |
   | ORDER: NOT BROUGHT IN, another start … or a desktop tool … | 75, 76, sometimes 1 from work-folder creation | Read above it and follow P1–P4 or F1. Do not retry into a running tool. |
   | ORDER: NOT BROUGHT IN, files … have changed, then filenames; or … state … cannot be read | 70 | Keep the files; journal the status and send R1. Do not commit, discard, or reclone. Wait for the Builder. |
   | Git error or no helper line from reading HEAD | 71 | Journal and retry once while idle. If it fails again, R1 and keep watching. |
   | ORDER: NOT BROUGHT IN, this clone does not hold … | 72 | Round again and retry the fresh newest SHA once; if it still fails, R1 and wait. |
   | ORDER: NOT BROUGHT IN, … cannot be compared / could not write … / checkout failed | 73 | Check F1, then retry once while idle. If still blocked, R1 and wait. |
   | ORDER: npm ci failed; … same characters …, or a write error after npm | 74 | No starts. Retry the same SHA once to repair the package receipt. A later, newer order may replace it only if you first bring that order in idle. If still blocked, R1 and wait. |
   | IDENTITY: WRONG | 1 | Leave files in place, send the identity line and commit in R1, wait for CURE. |
   | Shell/Node/Git error or killed task, no BROUGHT IN | 1, 126, 127, 128+, or other | Use F1/F2 and restart recovery. If a package repair was interrupted, deal with the stranded lock (P1) and retry the same SHA once. Never use the new HEAD alone as proof of success. |

## T. Test, send its report, then go by the verdict

1. **T1, start Direct3D 11.** With setup done and the applicable READY checked out, do one fresh S8 round unless a successful S1 clone or find-order fetch, or a successful S8 round, established within the last 15 minutes that no order is newer than the one brought in. S4 and S8-in do not fetch by themselves. Do not use a recent fetch to ignore a newer order or a later failed fetch. The gate independently fetches too. If the round finds a newer order, follow it first; if fetch failed, do not start yet. With no run and no applicable HALT, run this **background** block; the recognized preflight-only marker from S0 is the only exception and stays in place during the gate. It creates a new numbered directory and log. It takes 10–45 minutes. Cold shaders can take minutes; never infer failure from a quiet window or a blank shot. Use W during the test to check the task and look for orders. Once quiet for 25 minutes, use H. At the end read the .exit receipt and the background output. Read the final GATE: line, not a printout from an earlier run. If the .exit is missing, use restart recovery rather than assuming success.

   ~~~bash
   # T1-d3d11 (background)
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh && carcass_gate d3d11
   ~~~

2. **T2, report every ended test.** Use its printed backend and number, not the newest directory name guessed by eye. R2 gives the exact report calls. Send or attempt the report before acting on that verdict. A 3 is a queued report, not a reason to delay the next test or capture. If the report task is still active at ten minutes, leave it running. Use Claude Code's Read tool on R/handoff/reports/windows-rtx5080/gate-BACKEND-NUMBER/gate.log.txt, with the printed backend and number. If the log copy is there, continue a permitted run while the first report task finishes. Do not start a second report. On 79, try the safe R3 recovery once; if still blocked, journal and continue a permitted run. Do not let a broken report network idle a proven GPU.
3. **T3, act on the matching verdict.** The estimate is not a gate: if it exceeds 12 hours, put that fact in the report note and continue when otherwise allowed. A normal gate failure or held LOOK on d3d11 allows one Vulkan test, not a third backend. Run Vulkan with a fresh number, send its report, then use this same table. Do not try Vulkan for a missing common prerequisite, an unchecked order, or a helper refusal.

   ~~~bash
   # T3-vulkan (background; only when this order and the table permit)
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh && carcass_gate vulkan
   ~~~

   | Last line or clue | Exit | Do this |
   |---|---:|---|
   | GATE: PASS, with PERMISSION: recorded | 0 | Start C with that test, after T5 only if the recognized preflight marker is present. Do not test the other backend. |
   | GATE: LOOK … capture=allowed, with PERMISSION: recorded | 2 | Start C provisionally, after T5 only if the recognized preflight marker is present. Send the test pictures so the Builder can look while it draws. |
   | GATE: LOOK … capture=held | 2 | From d3d11, report then run the one Vulkan test. From Vulkan, report and wait for CURE. |
   | GATE: FAIL order check: | 1 | Send the test report. Round again. Handle any order idle. If this was only a failed fetch, wait for a successful fresh round, then retry the same test once. |
   | GATE: FAIL for unusable graphics, picture, or repeatability | 1 | Send the report; use Vulkan once from d3d11. If Vulkan also fails, wait for CURE. |
   | GATE: FAIL for a common prerequisite, identity, Chrome, permission, or full disk | 1 | Send the report; remedy only the named setup problem if S or F allows it, then retry on the same backend once. Otherwise wait for CURE. Do not switch backend to evade a refusal. |
   | PASS or allowed LOOK but PERMISSION: none, a missing receipt, or verdict and exit disagree | 0, 1, 2, or other | Do not start C. If it is a known write failure use F1; otherwise F2. Send the evidence. Once idle, allow one retry of this test; if it recurs wait. |
   | carcass_gate: say d3d11 or vulkan | 64 | Use the correct T command. |
   | NOT STARTED: the packages of the newest order are not installed yet | 74 | S8-in with the SHA printed or the latest known order SHA. |
   | NOT STARTED: … lock exists / … changed … / … tool is running / … Node PID …; or TOOL UNKNOWN: | 75 or 76 | P1–P4. |
   | NOT STARTED: the permission of the older test could not be withdrawn | 77 | Use T4 once, with no run and the old destination not overwritten. Retry the intended gate. |
   | No verdict and a write error; or no verdict and the task stopped, command missing, or other exit | 1 for a write error, 126, 127, 128+, or other | F1 for a write fault. Otherwise use F2 and restart recovery. If the run was interrupted or hung, retry this backend once after it is proved dead. Send the log; on repeat wait for CURE. |

   ~~~bash
   # T4-withdraw
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   test ! -d "$W/start.lock" && test ! -e "$W/authorizing-gate.withdrawn.txt" &&
   mv -- "$W/authorizing-gate.txt" "$W/authorizing-gate.withdrawn.txt"
   ~~~

   If the rename is still blocked or a prior receipt is there, keep both. Send R1 and wait; do not make up a new permission file.

   **T5, release only a recognized preflight HALT.** Skip this if there was no preflight marker. Do not call C1 while any marker remains. After tonight's new gate permits capture under T3, require a fresh successful W/S8 round with no newer named order and no failure. Confirm the current READY SHA, the actual new gate directory/receipt and the old exact preflight SHA from S0. Apply the block only to that marker. If it fails, retain HALT and send R1; do not use W2-release as a workaround. If a newer actual HALT or CURE arrived, bring it in and follow it instead of T5, leaving the marker. The HEAD = READY test is what blocks release after a real HALT is brought in: W2-halt only touches the file, so its PREFLIGHT content may remain unchanged.

   ~~~bash
   # T5-preflight-release
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   OLD='ACTUAL_PREFLIGHT_SHA' && READY='ACTUAL_EVENING_READY_SHA' && B='ACTUAL_BACKEND' && N='ACTUAL_GATE_NUMBER' &&
   [[ "$OLD" =~ ^[0-9a-f]{40}$ && "$READY" =~ ^[0-9a-f]{40}$ && "$N" =~ ^[1-9][0-9]*$ ]] &&
   { case "$B" in d3d11|vulkan) : ;; *) false ;; esac; } &&
   LOG="$W/logs/gate-$B-$N.log" &&
   test "$(git rev-parse HEAD)" = "$READY" &&
   test "$(cat "$CARCASS_HALT")" = "PREFLIGHT $OLD" &&
   test ! -e "$W/start.lock" && test ! -e "$W/npm-ci-needed.txt" &&
   test "$(head -n 1 "$W/authorizing-gate.txt" | tr -d '\r')" = "$W/gate-$B-$N" &&
   test -s "$W/gate-$B-$N/report.json" &&
   { case "$(tr -d '\r\n' < "$LOG.exit"):$(_carcass_verdict "$LOG")" in
       '0:GATE: PASS '*|'2:GATE: LOOK '*' capture=allowed '*) : ;;
       *) false ;;
     esac; } &&
   node -e 'const r=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));process.exit(r.identity&&r.identity.commit===process.argv[2]?0:1)' "$W/gate-$B-$N/report.json" "$READY" &&
   carcass_clear &&
   carcass_note "release of recognized preflight HALT $OLD under READY $READY; fresh gate $B $N" &&
   rm -- "$CARCASS_HALT"
   ~~~

## C. Draw the pieces

1. **C1, start or resume.** Require the matching gate to be fully ended and to have a PASS or allowed LOOK and permission. There is no flag to override this. The helper selects the gate and the folder. Start this **background** block. It takes 6–10 hours, not six to ten minutes. Leave any proven pieces where they are. On resume use the same command and folder. Do not pick another location to evade a refusal.

   ~~~bash
   # C1 (background)
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh && carcass_capture
   ~~~

   The default is W/capture-d3d11 or W/capture-vulkan. Use a different directory for the same backend only if a CURE explicitly names it. For that exception write one canonical absolute path under W, with the same letter case and one new simple capture-* name, no dot segments or link, using Git Bash. Do not write the override from PowerShell. Use this example only with the exact backend and basename substituted from the CURE. Do not create the target directory by hand, overwrite an earlier override without the order telling you to, or use a slash in the basename.

   ~~~bash
   # C1-override (only an explicit CURE; use its backend and basename)
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   B='d3d11' && D='capture-d3d11-cure-1' &&
   printf '%s\n' "$W/$D" > "$W/capture-dir-$B.txt"
   ~~~

2. **C2, read the finished task.** Wait for the task to end and check its .exit. While it is alive, go to W. Read the reason, not just INCOMPLETE. Count consecutive ended attempts without a higher proven piece count. Reset that count only when a new piece is proved. Three ended attempts without a new piece is the limit; send C4 and wait for CURE. Do not count repeated permission refusals as a capture, and do not keep trying them.

   | Last line or clue | Exit | Do this |
   |---|---:|---|
   | CAPTURE: COMPLETE chunks=112 frames=11861 gate=… | 0 | Send C4. Do not start another capture. Wait at S8 for FINISH or a newer order. A LOOK result remains provisional. |
   | CAPTURE: INCOMPLETE halted, including … HALT is present | 1 | Keep the marker. Send C4 if a capture is recorded. If it was placed for an order, bring in that order only after exit and clearance. If it was locally placed for H, follow H's limited release. Never retry through an unexplained marker. |
   | CAPTURE: INCOMPLETE order check: | 1 | Round again. Act on the newest order only when idle. If it was failed fetch only, wait for a fresh clean round, then use the same C1 once. |
   | CAPTURE: INCOMPLETE gate LOOK is held … / identity, Chrome, backend, renderer/driver or proof mismatch | 1 | Do not mix chunks or try another folder. Send C4 and wait for CURE. |
   | CAPTURE: INCOMPLETE renderer: Chrome could not start …; or another temporary renderer or draw error | 1 | Let the tool use its own tries. When it ends, send C4; when idle and still authorized, use the same C1, within the three-attempt limit. If the same frame keeps failing, record the frame and errors. Never skip a piece or alter a scene. |
   | CAPTURE: INCOMPLETE … disk, file sharing, or an output-folder lock | 1 | Follow F1/F3. Recheck clearance and make one same-folder retry only if the underlying condition cleared, within the limit. Otherwise leave all pieces and receipts, send C4, wait. |
   | CAPTURE: INCOMPLETE with another reason, including fatally stopped/retryable work | 1 | Send C4. Retry only if the reason is temporary, the order and gate still match, and the prior tool is gone. Otherwise wait. |
   | NOT STARTED: no test has allowed the capture | 65 | No capture. Recover the actual test verdict. Run T only if the current order still allows a test; never write permission. |
   | NOT STARTED: … cannot be read / … report.json is missing | 66 | Send R1. With no active run use one fresh matching test under the current order; wait if no permission to test. |
   | NOT STARTED: cannot read the backend … / cannot read the capture directory override / … must name a folder … | 67 | For a bad test record, one fresh matching gate. For an override, correct only to the canonical value in the CURE. If there is no CURE, remove only an override you mistakenly wrote for this run, after journaling it and confirming no writer. Leave unknown files alone and wait. |
   | NOT STARTED: the packages … / start.lock … / fresh log / tool running / the Node PID …; or TOOL UNKNOWN: | 74 / 75 / 76 | For 74 use S8-in with the named SHA; otherwise P1–P4. |
   | NOT STARTED: could not write … or other local write error | 1 | F1, then C1 once after it is fixed. |
   | No CAPTURE: verdict, mismatched code, bad counts, or task cut off | 0, 126, 127, 128+, or other | F2 and restart recovery. If it was cut off, resume the same folder only after proving the tool ended and the order and gate still apply. Count the attempt. Never call this complete from an estimate. |

   If you mistakenly made an override on this run without a CURE, remove only your own file in the idle state, using the backend in the refusal.

   ~~~bash
   # C2-override-remove (only the run's own accidental override; use the actual backend)
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   B='d3d11' && rm -- "$W/capture-dir-$B.txt"
   ~~~

3. **C3, watch while it draws.** Follow W. A hang is 45 minutes without either a new log entry or a new progress.json write. Use H. Do not count a sleeping PC's clock gap as proof it hung; after wake, watch for new progress first and use restart recovery.
4. **C4, report what is on disk.** When capture ends, use R2's capture call. It sends the proof receipts and sample JPGs, not the film pieces. Send it on success, stop, or failure, if a capture was recorded. A report can wait in R while you continue the watch. After complete, do not call C1 again; stay at S8 until a new order.

## W. Watch a running test or capture

1. **W1.** Repeat S8-round and read its STATE: lines as well as its last line. Check the active task output or its numbered log. For a test check at each round, not merely at 45 minutes total. For capture send one R2 progress line each hour, at the first round after the Mountain clock rolls to that hour. Put the hour sent in the journal; after restart do not send the same hour twice. If a report task already owns R, put the hour and its present progress line into J1 as queued locally. The next progress or capture report copies that journal entry. Do not overlap report tasks. PROGRESS: UNAVAILABLE means no usable checkpoint; keep the hourly line, inspect the log and use the quiet limit, not the estimate, to decide whether to intervene.

   ~~~bash
   # W1-clock
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   TZ=MST7 date '+%Y-%m-%d %H:%M MST'
   ~~~

2. **W2.** For HALT, CURE or MEND while capture is running, journal the SHA, place the one fixed marker with W2-halt, then let the current piece finish and the task write its receipt. For HALT, CURE or MEND while a test runs, let the test finish (or use H for a real hang). Do not start capture from that test. For READY or FINISH, let the current test or capture end and send its report first. Never bring a new order in while a test, capture or review runs or may still run. Once idle and cleared, do one fresh round for the newest order, bring it in via S8, then reread the file. If a HALT, CURE or MEND appears during a local hang stop, leave the marker for that order. A newer order is not permission to draw by itself.

   ~~~bash
   # W2-halt
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   mkdir -p -- "$F/out/work/desktop" && touch -- "$CARCASS_HALT"
   ~~~

   The marker is only C:/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity/out/work/desktop/HALT. It is not in W or R. A touch error means the request did not land; record it, wait/observe, and do not check out. No tool removes the marker. Use W2-release only when the checked-out order explicitly permits resumption, or under H's local-only case. An existing marker is not one you created for a hang.

   ~~~bash
   # W2-release (only as W2 or H allows)
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   rm -- "$CARCASS_HALT"
   ~~~

## After any restart of your session

1. Read this file again from the fixed film clone. Read the journal and start lock, then use P-state. Do not assume a missing Claude task killed Node. If no setup is recorded, check S's existing receipts before going back to S. The task output or on-disk .exit, numbered log, current SHA, and journal decide the step. Recover a pending package repair through S8, not by running a gate. Do not bring in an order as a diagnostic.
   
   ~~~bash
   # P-restart
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   { if [ -f "$W/JOURNAL.md" ]; then tail -n 100 "$W/JOURNAL.md"; fi
     if [ -d "$W/start.lock" ]; then printf 'START LOCK: %s\n' "$W/start.lock"; fi
     if [ -e "$W/npm-ci-needed.txt" ]; then cat "$W/npm-ci-needed.txt"; fi; }
   ~~~

2. P-state is read-only about the run. It may save the one-time PowerShell route and journal that probe. Use it whenever a watch round or task is missing. Cooldown, open log, or a start lock are not permission. Read the precise log if the last four receipts do not show it. Replace LOG with the full path from the journal, STATE: or the task's output, never a cropped display path.

   ~~~bash
   # P-state
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh && carcass_state
   ~~~

   ~~~bash
   # P-log
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   LOG='FULL_PATH_TO_THE_NUMBERED_LOG' &&
   head -n 20 -- "$LOG" &&
   tail -n 15 -- "$LOG" &&
   grep -aE '^(GATE: (PASS|LOOK|FAIL)|CAPTURE: (COMPLETE|INCOMPLETE))( |$)' "$LOG" | tail -n 1 &&
   { if [ -e "$LOG.exit" ]; then printf 'EXIT RECEIPT: '; cat -- "$LOG.exit"; fi; }
   ~~~

   carcass_state takes seconds, allow a minute. It returns 0 even when the probe failed. The last line starts STATE: and can show a verdict, activity, permission or PROGRESS:. Take these actions:

   | STATE: words | Do this |
   |---|---|
   | probe: TOOL BUSY / RUNNING | Leave the tool alone. Go back to W for this run, even if the task vanished. |
   | STARTING | Look again in two minutes. |
   | CUT OFF | Confirm both the run and shell really ended before resuming. TOOL CLEAR does not by itself settle a reused PID. Use P below. |
   | QUIET PAST ITS LIMIT | Use H on the exact live log. |
   | RUNNING OR CUT OFF / NO ANSWER | Use P4. Do not start or check out on this output alone. |
   | log ended, exit … | Match the numbered log and receipt to T or C. Recover the missing report if any. |
   | newest test that allowed … / no test has allowed … | Treat the stored path as provisional until the current order, log verdict and full receipt agree. Do T if appropriate; do not use an older test to bypass a newer failure. |
   | HALT marker is present | Follow W2; leave it unless explicitly authorized to release it. |
   | PROGRESS: … / PROGRESS: UNAVAILABLE | Watch the live run or look at its ended receipt. A progress line is not completion. |
   | Starts with STATE: but nothing proves which step to take | Read P-log and the journal. Follow P4 if activity is unknown. If the wrapper itself gives another line/nonzero, F2. |

3. If the disk shows an active test/capture, go to W, not T1 or C1. If a checkout, npm or report is itself still active, recover its task and let it finish before another such action. For a verified ended run, finish its report and follow T3 or C2. For a cut-off run, use P, then W/S8 to see the latest order, then retry only within its budget. If a completed capture was already reported, stay at S8. A restart does not reset the attempts or the last hourly report.

## P. No helper start or checkout clearance

1. **P1, 75, start.lock exists.** If a gate, capture, npm, or order shell may still run, wait. A killed shell can leave a stranded lock and a live node.exe. A missing task ID or an old lock alone is no proof. Remove the empty lock only when you have established that its Bash task and any Node/npm it launched are gone. A verified PC reboot after that log, with no new run, can prove the old processes ended. Use the printed rmdir exactly; the fixed-folder form is below. Recheck P-state, then repeat the original call. If P-restart shows no lock directory, the helper may have failed to make it; use F1. If rmdir says nonempty or access refused, do not force it.

   ~~~bash
   # P1-unlock (only after independent proof of no owner)
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   rmdir -- "$W/start.lock"
   ~~~

2. **P2, 75, active.** For NOT STARTED: … changed … s ago, look again in two minutes. For NOT STARTED: a desktop tool is running (TOOL BUSY …), leave it alone; follow W, or H only past the quiet limit. If carcass_order ends with ORDER: NOT BROUGHT IN, use its preceding line to tell these apart.
3. **P3, 75, live PID at an open log.** The line says NOT STARTED: the Node PID … of … is still present. If it is this run, wait or use H. If and only if the refusal says probe: TOOL CLEAR **and** your own background task for that exact log has ended and its launcher is gone, you may confirm that the number belongs to another Node. Paste the helper's one printed carcass_note … && printf line exactly after sourcing, as shown by this pattern, and rerun the original call. It writes only a cut-off receipt and a journal line. Never use it on BUSY, UNKNOWN, missing task information or a suspected age-based guess; never kill that other Node. This is not carcass_cutoff; cutoff refuses a live Node.

   ~~~bash
   # P3-reused-pid: replace the colon with the entire printed command, with its quoting.
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh && :
   ~~~

4. **P4, 76, TOOL UNKNOWN.** Run P-clear; it takes seconds, allow a minute. Exit 0 with exactly TOOL CLEAR is a useful input, not permission to ignore an open log or a lock. Exit 1 with TOOL BUSY nodePids= means wait and use W or H. Exit 2 with TOOL UNKNOWN uninspectable-node-pids= means you cannot account for those Nodes yet. Exit 96 with POWERSHELL: NO WAY or any other PowerShell/error text means the helper's probe failed: use the plain check below. No probe answer is not a clear PC. If the helper says the check could not be written, fix F1 before relying on it.

   ~~~bash
   # P-clear
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh && carcass_clear
   ~~~

   ~~~bash
   # P-clear-fallback
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' tasklist.exe /FI 'IMAGENAME eq node.exe' /FO CSV /NH
   ~~~

   Read the actual list, not the exit code alone. Account for each Node and the Bash/npm task. A localized or garbled tasklist answer does not prove absence. Use Windows Task Manager Details (enable PID and Command line) or the separate one-PID check under H. A reboot is proof only about the previous run, not about new tasks. If unsure, wait, journal, send R1; start and kill nothing.

   If the 76 names a log, use this only after independent, concrete proof that the tool for that log has ended. Put the actual log and proof in the two values. A task that disappeared is not such proof. If 76 names no log, and you accounted for all test/capture/finish processes, repeat the intended function with a concrete check immediately before its name, as in the next three blocks. No check can override 75. Do not set it for later calls or assert one you did not do.

   ~~~bash
   # P-cutoff
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   LOG='FULL_PATH_TO_THE_NUMBERED_LOG' && WHY='ACTUAL_PROOF_THE_TOOL_ENDED' && carcass_cutoff "$LOG" "$WHY"
   ~~~

   | Last line or clue (seconds) | Exit | Do this |
   |---|---:|---|
   | CUTOFF: … is closed / … already has its exit file | 0 | Read the receipt, recheck clearance and retry the intended action if still authorized. |
   | carcass_cutoff: give the log … | 64 | Copy the exact numbered log path and the actual proof in quotes. |
   | carcass_cutoff: … is not a log of this work folder, or path conversion error | 65 | Use the real W/logs file, not a report copy. If conversion failed, verify that path; wait if still unproved. |
   | CUTOFF: REFUSED, the Node … is still there | 75 | Follow P3 only if a fresh original refusal and independent proof allow it. Otherwise wait. |
   | Write error, or other output | 1 or other | F1 for the write, F2 otherwise. Do not fabricate a receipt. |

   ~~~bash
   # P-own-gate (background; use d3d11 or vulkan as the order requires)
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   CARCASS_OWN_CHECK='ACTUAL_CHECK_OF_ALL_NODES_AND_TASKS' carcass_gate d3d11
   ~~~

   ~~~bash
   # P-own-capture (background)
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   CARCASS_OWN_CHECK='ACTUAL_CHECK_OF_ALL_NODES_AND_TASKS' carcass_capture
   ~~~

   ~~~bash
   # P-own-order (background)
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   ORDER_SHA='40_CHARACTERS_FROM_ORDER' &&
   CARCASS_OWN_CHECK='ACTUAL_CHECK_OF_ALL_NODES_AND_TASKS' carcass_order "$ORDER_SHA"
   ~~~

   These calls have the original function's time and exit table. NOTE: the process probe gave no answer … going on by your own check is not the verdict. Read the final line and receipt.

## H. Stop only a proven hung tool

1. A test is hung after 25 minutes with no new log entry. A capture is hung after 45 minutes with no new entry or progress checkpoint. Confirm WALL clock and a live process; a crashed or sleeping PC looks different. For an active capture first send W2-halt. Give it up to ten minutes to finish the active piece after a suspected hang, or after a HALT/CURE marker if the capture has already exceeded its quiet limit. A healthy piece can take longer than ten minutes: do not force-stop a healthy capture for missing this courtesy window. Wait for the next checkpoint or the actual quiet limit. Never use a marker to stop a gate.
2. Past the quiet limit, with the exact open log, run H-stop. Do not kill an unrelated Node, Chrome, FFmpeg, or Bash. If the tool ended during the check, just recover the receipt. Wait for the wrapper and reread P-state and the numbered log. A stop result only refers to the process tree it observed; it cannot promise all old descendants died. Do not resume while any processes from this run are still unexplained.

   ~~~bash
   # H-stop
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   LOG='FULL_PATH_TO_THE_HUNG_TOOL_LOG' && carcass_stop "$LOG"
   ~~~

   | Last line or clue (seconds, allow a minute) | Exit | Do this |
   |---|---:|---|
   | STOP: observed tree gone nodePid=… | 0 | Verify wrapper/receipts and recheck descendants; use P1 only if proven dead. Then follow T or C retry limit. |
   | STOP: UNVERIFIED … | 2 | Start nothing. Inspect and wait; report the exact line. Do not blindly kill a second time. |
   | STOP: REFUSED, give the log … | 64 | Use the real numbered run log. |
   | STOP: REFUSED, … not a log / already has its exit file / names no Node PID; or path conversion error | 65 | Read the real log. If ended, recover; if no PID/unclear identity, do not kill. Use P4. |
   | POWERSHELL: NO WAY or a PowerShell/process identity error | 96 or 1 | Use the plain identity check below. If the error is an identity mismatch, stop here; do not sidestep the refusal. On a pure helper transport/compile failure, you may use the fallback only with the identity proof below. |
   | Other output or code | other | F2 and P4. Do not treat it as a successful stop. |

   Plain fallback: get the exact decimal PID from the tool's first 20 log lines via P-log. In the block put that number and the log's full path. The one-PID CIM call does not use the helper's PowerShell transport; it prints the executable, command line, creation time and log creation time. Match the intended gate or capture command and its log, with Node created from two seconds before to 120 seconds after that log. If missing, inaccessible, changed, or not the same tool, do not kill. Recheck just before using the one-PID taskkill command. After it, read P-state and verify that the known task and its worker stopped. If still unclear, start nothing.

   ~~~bash
   # H-identity
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   CARCASS_CHECK_PID='DECIMAL_PID' CARCASS_CHECK_LOG='FULL_PATH_TO_THE_HUNG_TOOL_LOG' \
   MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' powershell.exe -NoProfile -NonInteractive -Command \
   'Get-CimInstance Win32_Process | Where-Object ProcessId -eq $env:CARCASS_CHECK_PID | Format-List Name,ProcessId,CreationDate,CommandLine; Get-Item -LiteralPath $env:CARCASS_CHECK_LOG | Format-List FullName,CreationTime'
   ~~~

   ~~~bash
   # H-kill (only after exact identity has just been rechecked)
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   PID='DECIMAL_PID' &&
   MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' taskkill.exe /PID "$PID" /T /F
   ~~~

3. After a hang, send the available report. Retry a hung gate on the same backend once. A hung capture may resume in the same folder, within C2's limit. Remove a locally placed HALT for that retry only if you logged that you created it for this hang, it was absent before, the old run is proved dead, and a fresh S8 round shows no newer order or fetch fault. READY permits this limited release. In every other case leave HALT until the checked-out order says to remove it. If three attempts fail to add one more piece, wait for CURE.

## R. Send reports

1. **R1, note.** Put the actual brief setup or fault note in NOTE. Use this to report the setup or a blocked step. Do not copy a command line containing secrets into a public note. Use one **background** report task at a time. The report helper commits only the report folder, checks all outgoing commits, and pushes the report branch. It can take seconds for a note or progress line, several minutes for pictures, and around 27 minutes on the slow retry path. Check its output at ten minutes; do not kill it just for taking longer.

   ~~~bash
   # R1-note (background)
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh && carcass_report note "NOTE"
   ~~~

2. **R2, exact report forms.** For a gate use the backend and positive run number printed by T. Change 1 to that number; never send a different run because it is easier to find. Run capture after the capture's task ends (or recover its cutoff). During W use progress once each hour. Check the task's last line and exit code. Retrying a note or progress with its original kind appends another line, and retrying capture makes a new report directory. If the evidence is already written, use R3-push to retry just the push, not to make another copy. The journal is copied with gate, progress and capture reports.

   ~~~bash
   # R2-gate-d3d11 (background)
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh && carcass_report gate d3d11 1
   ~~~

   ~~~bash
   # R2-gate-vulkan (background)
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh && carcass_report gate vulkan 1
   ~~~

   ~~~bash
   # R2-progress (background)
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh && TZ=MST7 carcass_report progress
   ~~~

   ~~~bash
   # R2-capture (background)
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh && carcass_report capture
   ~~~

3. **R3, recover a report.** Follow the matching line below. Never push by hand. Do not perform any Git repair while another report task may own R. If a report task was cut off, check the owner and repeat R3-push after the lock check; the files or commits already staged may still be there. R3-push is safe to use with nothing new to commit. It validates the outgoing data again.

   | Last line or clue | Exit | Do this |
   |---|---:|---|
   | REPORT: PUSHED …, possibly after REPORT: nothing new to commit | 0 | Journal the short SHA and continue. |
   | REPORT: NOT PUSHED … goes out with the next report | 3 | Leave the files and commits in R. If earlier lines say "could not read Username", "Authentication failed", "403", "terminal prompts disabled", or another clear sign-in/access refusal, journal REPORTS CANNOT SIGN IN once. Outside the owner-present S7 exception, do not sign in or run a separate R3-push for that fault. Carry on; the next report still retries queued work. |
   | REPORT: NOT PUSHED … index.lock is present … exit 79 | 79 | See R3-lock below; this does not clear just because you wait for the next report. |
   | REPORT: NOT PUSHED … rebase … could not undo … exit 79 | 79 | Read R3-status. With all R's Git work ended, try the plain abort once, as below. If it still fails, leave R alone, journal, continue the GPU if allowed, and wait for the Builder to mend the report path. |
   | carcass_report: say … / no capture has been started / there is no … / cannot tell the backend … | 64 | Correct the form, gate number, or log. Do not fabricate a capture report before capture. Use R1 if only a refusal exists. |
   | REPORT: REFUSED … wrong path, extension, link, over 45 MB, wrong bytes, malformed JSON … | 68 | Move only the named offending file that this run created out of the report folder, keep it locally, and retry. If it is staged outside the report folder or not yours, do not silently take it out of the index. Leave R and journal the exact refusal. |
   | REPORT: REFUSED … already waits … / REPORT: NOT PUSHED … cannot list queued commits/no commit | 68 | For a bad queued commit use the printed soft-reset remedy only for this run's own report commits, after confirming the branch, origin, and absence of another R task. It keeps every file. Remove the bad file from the report set and retry. For unreadable Git state, journal and wait instead of guessing. |
   | REPORT: REFUSED … check of the data could not run / cannot create private delta list / cannot read folder | 68 | Check Node, Git Bash's mktemp, disk/access. Use F1/F3, retry once after fixing cause; never skip the check. |
   | REPORT: NOT PUSHED … no report clone / REPORT: REFUSED … not on … local-render-report | 69 | For missing clone do S7. For wrong branch use R3-status; switch only this run's idle, clean R with no rebase, using R3-branch. Otherwise leave R. |
   | Disk/copy/Git add or commit error, no REPORT: verdict | 1 | F1. Read all lines. Retry once once the cause clears; don't requeue a complete copy. |
   | No recognized ending or killed task | 126, 127, 128+, or other | F2, check that the task and its Git children really ended, then retry just the push if the report is already on disk. |

   ~~~bash
   # R3-push (background)
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh && carcass_report push "Retry queued Windows report"
   ~~~

   ~~~bash
   # R3-status
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   git -C "$R" status
   ~~~

   ~~~bash
   # R3-branch (only clean, idle report clone, no rebase)
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   git -C "$R" checkout local-render-report
   ~~~

   ~~~bash
   # R3-rebase-abort (one try, only idle report clone and no index.lock)
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   test ! -e "$R/.git/index.lock" && git -C "$R" rebase --abort
   ~~~

   ~~~bash
   # R3-soft-reset (only the helper's named bad queued report; keeps all files)
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   git -C "$R" reset --soft origin/local-render-report
   ~~~

   For a named bad file created by this run, put its path from the report clone and a new unused local basename in this block. Do not use a path with dot segments or change an unrelated file. This preserves the rejected file on the PC.

   ~~~bash
   # R3-preserve (only a known bad file of this run, with no report task running)
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   BAD='handoff/reports/windows-rtx5080/ACTUAL_BAD_FILE' && KEEP='UNUSED_LOCAL_NAME' &&
   mkdir -p "$W/rejected-reports" && test ! -e "$W/rejected-reports/$KEEP" &&
   mv -- "$R/$BAD" "$W/rejected-reports/$KEEP"
   ~~~

   For an index.lock refusal wait one minute, then use R3-push once. If 79 repeats, check there are no Git processes and no task that could still start a Git child. Use this plain check. Do not assume that old means stale. If the owner or its children may still do work, wait. If Windows shows no Git tasks, the report task and its children are confirmed ended, and you are certain this is its leftover lock, use the exact rm command printed, excluding explanatory text. This block is the same action for the fixed report clone. Then use R3-push.

   ~~~bash
   # R3-git-processes
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' tasklist.exe /FI 'IMAGENAME eq git.exe' /FO CSV /NH
   ~~~

   ~~~bash
   # R3-index-unlock (only a confirmed stale lock)
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   rm -- "$R/.git/index.lock"
   ~~~

## F. If you see this

1. **F1, disk, rights, or sleep.** If a helper cannot make a folder or log, cannot write the journal, or capture gives a free-disk error, read the actual free space on W's drive with the block below. Look at the path in the first error. Capture needs 60 GB free to start or resume; it stops before another piece below 2 GB. Do not delete chunks, reports, other projects, or Windows files to get space. If free space is below the renderer's demand or access is denied, keep the logs, send R1 if possible, and wait for CURE. If free space or access returns, retry the same authorized step once. If the PC slept, on wake read S5-show (or S5-fallback-read), check the session and display, and recover the task by the restart steps. Never assume the clock gap stopped Node. Keep AC and the display on; do not override an enforced lock or policy.

   ~~~bash
   # F1-disk
   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
   df -h "$W"
   ~~~

2. **F2, not in a table.** Treat an ending that fits none of the documented lines, a PowerShell parser/transport error, a wrong verdict/code pair, or a silent wrapper as a helper fault, not a PC or GPU fault. Record the whole ending and exit code safely, use the plain fallback if named, run P-state, and retry one safe, understood call only. Do not interpret malformed output as permission. If a live tool is progressing, leave it; otherwise send R1 and keep watching. If a caller was interrupted, inspect the real Node, Bash/npm/Git work and receipts first. Node not found or a missing tool file is not fixed by editing the project.
3. **F3, Windows-specific symptoms.**
   - **PowerShell says NO WAY, Add-Type, quoting, or access error.** Treat the probe as unknown. Use S2/S5 for the readout or power fallback, P4 for independent process checks, or H for an exact proven hung PID. Never substitute guessed clear.
   - **Open log and tasklist CSV is garbled or localized.** It may leave the log at 76. Read Task Manager/independent PID info, then P4 only after the old worker and launcher are proved gone. If Windows shows Node at that exact PID and the helper won't say TOOL CLEAR, do not take the P3 shortcut.
   - **Start lock remains after a canceled or vanished background task.** Bash may be gone while Node is alive. Use P1; don't remove on age. A growing log or busy process means wait.
   - **Override 67 after a file was made in PowerShell, or with different drive/user case or dot segments.** It may be UTF-16 or converted by cygpath. r8 checks dot segments before conversion too. Rewrite only the authorized one with C1-override in Git Bash. Use exact case and no /../, /.., /./, backslash, or link.
   - **A private .git/carcass-delta.* cannot be created/read, or one is left after a kill.** Use normal Git for Windows Git Bash with its mktemp and readable R/.git. Restore only missing program access and retry with R3-push. A leftover private file in .git is not staged; leave it alone. If Defender holds it briefly, wait. Never bypass the scan.
   - **Git cannot abort a rebase on a held file.** This is 79, not the 3 that queues a report. Follow R3; let known accesses end, try the one safe abort, do not force rebase or edit .git metadata.
   - **EPERM/EBUSY, access denied, a scan, or output-folder lock in gate/capture.** Let the renderer's own sharing retries finish; the announced 29.5 seconds is the sum of pauses, not a strict wall-clock cutoff. Confirm no writer and let a transient hold clear. Do not disable Defender, add exceptions, delete output locks, check Chrome ancestry as a start rule, or make a second destination. Use the bounded retry from T/C if safe.
   - **Network down or sign-in window.** Only Brandon may sign in, once during the first S7 report. After that do not sign in or approve an interactive dialog. Never print or inspect credentials. A failed report with 3 stays local. A failed fresh order fetch blocks a new gate/capture; do not run from a cached all-clear. Keep watching, and keep already-running work going unless a known HALT or CURE requires a stop.
   - **Repeated failure on one frame.** Keep the last proven pieces, the failed frame number, log and proof samples. As in the Solar System run, a repeatable draw issue may need a CURE rather than another rest of the night wasted on the same frame. Follow the T/C try limits. Do not skip it.

## When capture is done

Read the final capture receipt and send C4 without touching the captured pieces. For MEND only, follow The newest order to make and privately upload its two review copies before S8. Otherwise, go straight back to S8. Do not restore power on this order. The film is finished only on the Builder's FINISH order.
