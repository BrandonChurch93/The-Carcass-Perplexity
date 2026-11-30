#!/usr/bin/env bash
# Exact draft bytes for the hosted tests; this does not install a handoff at the repository root.
cat <<'PREFLIGHT_DOCUMENT_EOF'
# The Carcass: optional preflight on Brandon's PC

This is the daytime HALT: PREFLIGHT ONLY order, not tonight's READY. Read this file through before starting. Do not read or follow `handoff/LOCAL-RENDER.md`. The only picture work is the gate against the 15 pinned cloud reference frames. Do not run or prepare capture, join, finish, or any alternate renderer. Even PASS is evidence for the Builder, not permission to draw a piece.

Use Brandon's local interactive Claude Code with Git for Windows Bash, v2.1.288 or later, launched the same way as for the unattended Solar System film, with background tasks enabled and persistent permission for these Bash calls. A single approval does not carry to the evening session. Use the internal NTFS Desktop root below; no replacement clone or report folder. Require 100 GB free, an idle RTX 5080, an unlocked local console, and a visible primary display. Keep the PC on AC, and leave the Chrome window alone, in front and unminimized. If anyone uses the PC, changes displays, or interferes during the test, journal when and what changed and flag the evidence as affected. Do not close other apps, bypass approval, touch drivers, or modify Defender or Windows Update.

Brandon stays through setup and the first real setup report attempt. Ask him to confirm Windows Update is paused for one week. Tell him in chat immediately, in one plain line beginning OWNER NEEDED:, if only he can approve, resolve an elevation or restart, pause updates, or sign in. Stop until a required setup blocker is resolved. Keep device codes and credentials out of logs and reports.

Run each Bash block in its own shell. Replace PIN_SHA with the exact 40-character SHA from Brandon's paste line, once in each block that contains it. Run marked background calls in the same Claude Code conversation with its Bash background option, not `&`, nohup, or an outer timeout. Read the task's output file and actual exit; a task ID or “moved to the background” is not a verdict. Never pipe helper calls. Do not set Bash stop-on-error. If a required check fails, journal the exact step, result and exit, tell Brandon if needed, and stop test work without capture. Still account for every started task and restore power when safe as directed below.

## Setup while Brandon is present

Check disk with `df -h /c/Users/Brandon/Desktop`. Run PF-clone only if the film clone does not exist. If a failed clone leaves a directory, do not erase or replace it. An existing clone must belong to this film, be quiet and clean, and have the exact origin below. Do not checkout while any other session, start lock, Node tool, or package work may still own it.

~~~bash
# PF-clone (background)
mkdir -p /c/Users/Brandon/Desktop/The-Carcass-4K/work &&
cd /c/Users/Brandon/Desktop/The-Carcass-4K &&
GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never git clone --depth 1 --single-branch --branch main -c core.autocrlf=false https://github.com/BrandonChurch93/The-Carcass-Perplexity.git The-Carcass-Perplexity
~~~

~~~bash
# PF-find
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity &&
PIN='PIN_SHA' &&
test "$(git config --local --get-all remote.origin.url)" = 'https://github.com/BrandonChurch93/The-Carcass-Perplexity.git' &&
test -z "$(git status --porcelain)" &&
git config --local core.autocrlf false &&
GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never git -c gc.auto=0 -c maintenance.auto=false fetch --deepen=32 origin main &&
HISTORY="$(git log --first-parent --format='%H %s' origin/main)" || exit $?
FIRST="$(printf '%s\n' "$HISTORY" | grep -m 1 -E '^[0-9a-f]{40} (READY|CURE|HALT|FINISH)([ :]|$)')" || exit 1
printf '%s\n' "$FIRST"
if [ "$FIRST" = "$PIN HALT: PREFLIGHT ONLY" ]; then exit 0; fi
printf '%s\n' 'PREFLIGHT ORDER: SKIP, the first named order is not this pin'
exit 66
~~~

Require the first match to be exactly the supplied SHA with HALT: PREFLIGHT ONLY. An unnamed status or polish commit above it is not an order. If there is no match and the fetch succeeded, repeat PF-find at most twice to deepen. A failed fetch never permits the test. Require the approved r8 helper in the clone. If absent, stop rather than copying it from somewhere else.

At any PF-find, if the first named order is not the supplied pin, it prints PREFLIGHT ORDER: SKIP. End test work immediately without taking in that order or starting any more tests. Account for every task; if you changed power, restore it when safe below. If you placed the marker, leave it and the evidence in place; if there was an authorizing receipt, withdraw it below. Write the skip note using PF-skip-note. If you already validated and used the report clone in setup, send the note with the normal report helper (`carcass_report note`, with the exact skip and SHA in its text), once, and do not try a new sign-in. Otherwise leave the journal note local and use queued. Do not call a failure, mismatch or leftover state clean. Once every task is ended, use the exact SKIPPED ending at the bottom instead of a gate verdict.

~~~bash
# PF-skip-note
W=/c/Users/Brandon/Desktop/The-Carcass-4K/work &&
mkdir -p -- "$W" &&
printf '%s\n' 'PREFLIGHT SKIPPED PIN_SHA: the first named order was not this pin; no film pieces' >> "$W/JOURNAL.md"
~~~

~~~bash
# PF-programs
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
node --version && git --version && npm --version && ffmpeg -version && ffmpeg -hide_banner -encoders && ffprobe -version &&
nvidia-smi --query-gpu=name,driver_version,memory.total --format=csv &&
carcass_pc
~~~

Require Node 22+, npm, FFmpeg with libx264 (`ffmpeg -hide_banner -encoders`), ffprobe, and the RTX 5080; ask Brandon to resolve missing tools or elevation before proceeding. After a successful winget install, prepend `export PATH="/c/Users/Brandon/AppData/Local/Microsoft/WinGet/Links:/c/Program Files/nodejs:$PATH" &&` to every later block and recheck. Require PC readouts or Brandon's Settings to confirm the local console, primary display, NTFS disk, safe lock settings, one-week pause and no pending restart. Record the driver/display, room on disk, and any uncertainty. No unrecognized open log, live task, start lock, pre-existing HALT, pre-existing capture permission, or earlier preflight may be ignored or removed to run this order.

~~~bash
# PF-pin (background)
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity &&
test "$(sha256sum tools/desktop-pc.sh | cut -d' ' -f1)" = f44831c81bca22e0b22be0421513be06ca69747f0299e2a0631c214932bb0b28 &&
. tools/desktop-pc.sh &&
PIN='PIN_SHA' &&
test ! -e "$W/start.lock" && test ! -e "$CARCASS_HALT" &&
test ! -e "$W/authorizing-gate.txt" &&
carcass_order "$PIN"
~~~

Require IDENTITY: OK engine=4c711b8d6f06f3f4 and ORDER: BROUGHT IN for that SHA, even if already on it. If 74 says npm failed, repeat the same pinned PF-pin once when idle. A helper hash mismatch or other refusal is a blocker, not permission to clear locks. Then run these blocks in sequence. Repeat a failed install once only when its task is confirmed ended. Require the browser check to print its existing pinned Chromium; do not switch to installed Chrome.

~~~bash
# PF-npm (background)
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh && npm ci
~~~

~~~bash
# PF-chromium (background)
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
PLAYWRIGHT_SKIP_BROWSER_GC=1 node node_modules/playwright-core/cli.js install chromium
~~~

~~~bash
# PF-browser
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
node --input-type=module -e 'import fs from "node:fs"; import {chromium} from "playwright-core"; const p=chromium.executablePath(); fs.accessSync(p); console.log("BROWSER: "+p)'
~~~

Read the AC timers before changing them. Require no existing preflight power receipt when starting this one. Retain the original receipt after restoration for tonight; do not replace it with a receipt of the zero values. If setup partly changes power, restore from this receipt when idle, verify, and stop.

~~~bash
# PF-power
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
test ! -e "$W/power-ac-before.json" && carcass_power show && carcass_power setup
~~~

Require POWER: VERIFIED action=setup, both AC timers zero, and activeSchemeReapplied=True. Do not change DC or hibernate. Make R only if absent and this film owns the fixed root; do not use a different report branch or raw Git push.

~~~bash
# PF-report-clone (background)
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never git clone --depth 1 --single-branch --branch local-render-report -c core.autocrlf=false https://github.com/BrandonChurch93/The-Carcass-Perplexity.git "$R"
~~~

~~~bash
# PF-report-setup (background)
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
PIN='PIN_SHA' &&
test "$(git -C "$R" config --local --get-all remote.origin.url)" = 'https://github.com/BrandonChurch93/The-Carcass-Perplexity.git' &&
test -z "$(git -C "$R" config --local --get-all remote.origin.pushurl)" &&
test "$(git -C "$R" symbolic-ref --quiet --short HEAD)" = local-render-report &&
carcass_report note "PREFLIGHT $PIN setup on Brandon's PC; report and graphics test only"
~~~

Exit 0 with REPORT: PUSHED verifies saved Git write access for this report clone. If 3 includes an authentication/access refusal, say OWNER NEEDED: and set only this idle report clone to use saved gh credentials with PF-use-gh; retry the queued report with PF-retry. If credentials are still refused, Brandon may run `gh auth login --hostname github.com --git-protocol https --web` once in his own terminal and finish the browser sign-in; then use PF-retry once. Never copy a device code. If still refused or offline, tell him the named reason; leave the report queued. No sign-in after setup. A 79 means a held index or failed rebase, not proof of network trouble. Do not remove a lock or clear a rebase in preflight; tell Brandon and leave it for evening recovery.

~~~bash
# PF-use-gh (only after the setup report's origin and branch passed)
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
gh --version &&
git -C "$R" config --local --replace-all credential.https://github.com.helper '' &&
git -C "$R" config --local --add credential.https://github.com.helper '!gh auth git-credential'
~~~

~~~bash
# PF-retry (background; only while Brandon is present)
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
carcass_report push "Retry queued preflight setup report"
~~~

When the report lands, or Brandon has been told exactly why it cannot land and no required setup prerequisite remains, write `SETUP DONE, nothing more needs you.` Do not end your turn or wait for a reply. Continue directly to PF-find and the test below. Record the setup result, actual driver, free disk, browser, power receipt, and Brandon's statement that Windows Update is paused (STATED) in `work/JOURNAL.md`. The report authentication is tested again only by normal helper pushes, never by printing credentials.

## Run and report the test only

Repeat PF-find immediately before the test, even if setup took a while. Require the same named pinned order with no later fetch fault. Then write the one fixed HALT with the SHA inside so tonight can identify it. Refuse any older or unknown marker rather than taking ownership. Require the confirmation printed below. The test ignores HALT; starting or resuming a partial capture does not. This order never calls capture.

For PF-mark, PF-withdraw and PF-clean, `carcass_clear` must say TOOL CLEAR. On 1 with TOOL BUSY, wait and account for those tools; never bypass an active tool. If the query instead fails (exit 1, 2, 96, or no usable answer), use PF-clear-fallback below, the Claude Code task list, and Windows Task Manager Details (PID and Command line) as needed. Account for every Node and Bash/npm, setup, report, and Git task. No output, localized ambiguity or a disappeared task does not prove absence. Only if those independent checks establish that all tasks ended may you journal the specific proof in PF-journal, then rerun only the intended block with just its `carcass_clear &&` line omitted. Keep every other check, including the start lock and open logs. If you cannot account for a task or write the proof, stop; do not proceed on that fallback.

~~~bash
# PF-clear-fallback
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity &&
MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' tasklist.exe /FI 'IMAGENAME eq node.exe' /FO CSV /NH
~~~

~~~bash
# PF-mark
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
PIN='PIN_SHA' &&
test "$(git rev-parse HEAD)" = "$PIN" &&
test ! -e "$W/start.lock" && test ! -e "$W/npm-ci-needed.txt" &&
test ! -e "$W/authorizing-gate.txt" && test ! -e "$CARCASS_HALT" &&
test -z "$(_carcass_open_log_paths)" &&
carcass_clear &&
carcass_note "PREFLIGHT START $PIN; placing preflight-only HALT" &&
mkdir -p -- "$F/out/work/desktop" &&
( set -o noclobber; printf 'PREFLIGHT %s\n' "$PIN" > "$CARCASS_HALT" ) &&
test "$(cat "$CARCASS_HALT")" = "PREFLIGHT $PIN" &&
printf 'PREFLIGHT HALT: %s\n' "$CARCASS_HALT"
~~~

~~~bash
# PF-d3d11 (background)
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
PIN='PIN_SHA' &&
test "$(git rev-parse HEAD)" = "$PIN" &&
test "$(cat "$CARCASS_HALT")" = "PREFLIGHT $PIN" &&
carcass_gate d3d11
~~~

Watch its numbered log, with the console left alone. Open a separate read-only state check while the task runs. Do not start another gate because the window is blank or because the first shaders take minutes. If the numbered log is silent for 25 minutes, or a task vanishes before its exit receipt, keep everything in place and report that the preflight is interrupted. Do not kill the Bash wrapper or manually remove a lock. Stay with the task checks; do not say PREFLIGHT DONE or tell Brandon to close the window while a task is running or its end is unproved. Only mark done after every test, report and Git task has ended and its exit is known.

~~~bash
# PF-state
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh && carcass_state
~~~

| Completed test, matching exit receipt | After reporting it |
|---|---|
| PASS 0 or LOOK 2 with capture=allowed and recorded permission | End testing. Never consume the permission. |
| LOOK 2 with capture=held, or FAIL 1 for graphics, picture or repeatability | From d3d11, run Vulkan once only if repeating PF-find still gives the same pin and no fetch fault. From Vulkan, end. |
| FAIL 1 for fresh order check, identity, Chrome, disk, setup or permission | End. Do not switch backend to evade a common fault. If the native fresh order check reports a named order ahead, run PF-find once; its SKIP result triggers the skipped ending above. |
| No final verdict, mismatched exit, missing receipt, or wrapper 74/75/76/77 | Stop this preflight as interrupted. Preserve the evidence and tell Brandon what is needed. Never guess a verdict. |

~~~bash
# PF-vulkan (background; only for the table's permitted row)
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
PIN='PIN_SHA' &&
test "$(git rev-parse HEAD)" = "$PIN" &&
test "$(cat "$CARCASS_HALT")" = "PREFLIGHT $PIN" &&
carcass_gate vulkan
~~~

Send each ended run before deciding next steps. Replace BACKEND and NUMBER with the exact printed backend and run number, not a file guessed by date. Journal the actual SHA, backend, run number, final line and exit before the report. Include any PC interference. The report helper copies the available proof pictures and entire gate log, including any per-frame timing lines, speed, estimate and slowest draw printed by the gate, plus the exit receipt and journal. If the gate did not reach speed measurement, say not measured; do not invent it. Do not attach film or sound. REPORT: PUSHED with exit 0 means sent; exit 3 means queued unless the earlier lines show a sign-in or access failure, then cannot sign in. Other refusals leave a local report and must be journalled. Never repeat the gate to resend its report.

~~~bash
# PF-report-gate (background)
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
B='BACKEND' && N='NUMBER' &&
carcass_report gate "$B" "$N"
~~~

~~~bash
# PF-journal
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
carcass_note 'SAFE_JOURNAL_ENTRY'
~~~

## Leave the PC ready for tonight

If a gate permitted capture, wait for all tasks to end, then withdraw only the permission that names your exact numbered preflight gate. Put the actual backend/number in BACKEND and NUMBER. Do not overwrite an earlier receipt. If there was no authorizing receipt, skip PF-withdraw and let PF-clean verify its absence. Keep the numbered logs, gate folders, pictures, reports and any queued commits. Tonight's numbers continue from these; old reports may go out with the next successful push. A changed engine makes today's verdict evidence only, not approval for tonight.

~~~bash
# PF-withdraw
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
PIN='PIN_SHA' && B='BACKEND' && N='NUMBER' &&
test "$(git rev-parse HEAD)" = "$PIN" &&
test "$(cat "$CARCASS_HALT")" = "PREFLIGHT $PIN" &&
test ! -e "$W/start.lock" &&
test -z "$(_carcass_open_log_paths)" &&
test -f "$W/logs/gate-$B-$N.log.exit" &&
test "$(head -n 1 "$W/authorizing-gate.txt" | tr -d '\r')" = "$W/gate-$B-$N" &&
test ! -e "$W/preflight-$PIN-authorizing-gate.withdrawn.txt" &&
carcass_clear &&
mv -- "$W/authorizing-gate.txt" "$W/preflight-$PIN-authorizing-gate.withdrawn.txt" &&
test ! -e "$W/authorizing-gate.txt"
~~~

Restore the two original AC timer values as soon as all tasks end, even after a setup or test failure if power was changed and the receipt exists. Require POWER: VERIFIED action=restore, the original values and activeSchemeReapplied=True; verify with the final show. Keep the receipt for tonight. If restoration cannot be verified, tell Brandon the original settings in plain words and how to put them back; keep the receipt and HALT. Do not claim a clean preflight. If you cannot prove a tool ended, leave the PC on AC with the current timers; tell him the blocker rather than changing anything under a live tool.

~~~bash
# PF-restore
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
test ! -e "$W/start.lock" &&
carcass_power restore && carcass_power show
~~~

Check Claude Code's task list yourself: no gate, report, setup, or other Git task from this session may still be running. Then require the clean line from PF-clean. A known preflight HALT with that exact pinned SHA must remain; no lock, unclosed log, pending npm flag, or permission may remain. Tell Brandon immediately about anything unexpected. An interrupted preflight is handled at tonight's owner-present start; never guess that it is safe.

~~~bash
# PF-clean
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh &&
PIN='PIN_SHA' &&
test "$(git rev-parse HEAD)" = "$PIN" &&
test "$(cat "$CARCASS_HALT")" = "PREFLIGHT $PIN" &&
test ! -e "$W/start.lock" && test ! -e "$W/npm-ci-needed.txt" &&
test ! -e "$W/authorizing-gate.txt" &&
test -z "$(_carcass_open_log_paths)" &&
test -z "$(git status --porcelain)" &&
carcass_clear &&
printf '%s\n' 'PREFLIGHT CLEAN: tagged HALT remains; no start lock, open log, pending npm, permission, or dirty film files'
~~~

After sending the reports and restoring power, journal `PREFLIGHT DONE PIN_SHA` followed by the actual backend/run numbers, verdicts, report states and restoration result using PF-journal. Do not write that journal line if an exit is unproved or cleanup failed. If SKIPPED after placing the marker, write it with SKIPPED instead of a verdict only after all those same checks pass. If any required report remains only local, use queued or cannot sign in as appropriate, not sent. Do not start an evening watch in this session.

If PF-find skipped and no task is left running, end your chat with this exact form, using the actual report outcome:

PREFLIGHT DONE: SKIPPED, tonight's order is already out, report <sent|queued|cannot sign in>. Close this window. Nothing was drawn.

Otherwise, for a completed preflight end your chat with the exact form below, using the last test's actual verdict and the overall report outcome:

PREFLIGHT DONE: <PASS|LOOK|FAIL>, report <sent|queued|cannot sign in>. Close this window. Nothing was drawn.
PREFLIGHT_DOCUMENT_EOF
