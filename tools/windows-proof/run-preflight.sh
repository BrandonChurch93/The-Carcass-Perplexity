#!/usr/bin/env bash
# Each block comes directly from the reviewed preflight/evening draft.
# All Git writes are to an ephemeral bare repository on this runner's C: drive.
set -u
[[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_OS:-} == Windows && ${GITHUB_REF:-} == refs/heads/agent/windows-proof ]] || exit 2
root="$(cd "$(dirname "$0")/../.." && pwd -P)" || exit 2
scripts="$root/tools/windows-proof"
e="$root/proof-evidence"
b="$e/blocks"
base=/c/Users/Brandon/Desktop/The-Carcass-4K
film="$base/The-Carcass-Perplexity"
work="$base/work"
report="$base/The-Carcass-Report"
url=https://github.com/BrandonChurch93/The-Carcass-Perplexity.git
seed="$base/proof-seed"
fixture="$base/pf-proof.git"
mkdir -p "$b" "$base" || exit 2
export GIT_CONFIG_NOSYSTEM=1 GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never GIT_ASKPASS= GIT_ALLOW_PROTOCOL=https:file
export GIT_CONFIG_GLOBAL="$(cygpath -am "$base/gitconfig")"
unset GIT_CONFIG_COUNT GIT_CONFIG_PARAMETERS GH_TOKEN GITHUB_TOKEN
git config --global credential.helper '' || exit 2
git config --global core.autocrlf false || exit 2
git config --global gc.auto 0 || exit 2
git config --global maintenance.auto false || exit 2
git config --global user.name 'Brandon Church' || exit 2
git config --global user.email '200545962+BrandonChurch93@users.noreply.github.com' || exit 2
fixture_url="file:///$(cygpath -am "$fixture")"

collect() {
  local p
  if [ -n "${power_original:-}" ]; then
    MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' powercfg.exe /setacvalueindex SCHEME_CURRENT SUB_SLEEP STANDBYIDLE "${power_original%% *}" || :
    MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' powercfg.exe /setacvalueindex SCHEME_CURRENT SUB_VIDEO VIDEOIDLE "${power_original#* }" || :
    MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' powercfg.exe /setactive SCHEME_CURRENT || :
  fi
  [ ! -d "$work" ] || cp -a "$work" "$e/film-work"
  [ ! -d "$report/handoff/reports" ] || cp -a "$report/handoff/reports" "$e/local-reports"
  for p in "$e"/gate-*.tape.txt; do [ ! -f "$p" ] || tail -n 35 "$p"; done
}
trap collect EXIT

bash "$scripts/preflight-fixture.sh" > "$e/PREFLIGHT.md" || exit 2
sha256sum "$e/PREFLIGHT.md" "$root/handoff/LOCAL-RENDER.md" "$root/tools/desktop-pc.sh" | tee "$e/input-sha.txt"
awk -v out="$b" -f "$scripts/extract.awk" "$e/PREFLIGHT.md" > "$e/preflight-block-sequence.txt" || exit 2
awk -v out="$b" -f "$scripts/extract.awk" "$root/handoff/LOCAL-RENDER.md" > "$e/evening-block-sequence.txt" || exit 2
for f in "$b"/*.bash; do bash -n "$f" || exit 2; done
printf 'case\texit\tseconds\n' > "$e/results.tsv"
case_rc=0
run() {
  local label="$1" start=$SECONDS
  shift
  "$@" > "$e/$label.txt" 2>&1
  case_rc=$?
  printf '%s\t%s\t%s\n' "$label" "$case_rc" "$((SECONDS-start))" >> "$e/results.tsv"
  printf 'PREFLIGHT PROOF %s exit=%s seconds=%s\n' "$label" "$case_rc" "$((SECONDS-start))"
  if [ "$(wc -l < "$e/$label.txt")" -gt 75 ]; then tail -n 65 "$e/$label.txt"; else cat "$e/$label.txt"; fi
}
block() {
  local name="$1" label="$2" B="${3:-d3d11}" N="${4:-1}" entry="${5:-Hosted fixture journal only}"
  sed -e "s/PIN_SHA/$pin/g" -e "s/ACTUAL_PREFLIGHT_SHA/$pin/g" -e "s/ACTUAL_EVENING_READY_SHA/${ready:-$pin}/g" \
      -e "s/ACTUAL_BACKEND/$B/g" -e "s/ACTUAL_GATE_NUMBER/$N/g" -e "s/BACKEND/$B/g" -e "s/NUMBER/$N/g" \
      -e "s/SAFE_JOURNAL_ENTRY/$entry/g" "$b/$name.bash" > "$e/$label.bash" || exit 2
  run "$label" /usr/bin/timeout --kill-after=15s 12m bash --noprofile --norc "$e/$label.bash"
}
expect() { [ "$case_rc" = "$1" ] || { echo "PREFLIGHT PROOF expected $1, got $case_rc"; exit 2; }; }
at_film() { run "$1" bash -c 'cd "$1" && . tools/desktop-pc.sh && shift && "$@"' _ "$film" "${@:2}"; }
paste_check() {
  run "$1" bash --noprofile --norc -c '
    OUT="$HOME/$1"
    curl -fsSL "$2" -o "$OUT" &&
    test "$(sha256sum -- "$OUT" | cut -d " " -f1)" = "$3" &&
    cygpath -am "$OUT" &&
    wc -l < "$OUT"
  ' _ "$2" "$3" "$4"
}
raw="https://raw.githubusercontent.com/BrandonChurch93/The-Carcass-Perplexity/$GITHUB_SHA"
evening_hash="$(sha256sum "$root/handoff/LOCAL-RENDER.md" | cut -d ' ' -f1)"
day_hash="$(sha256sum "$e/PREFLIGHT.md" | cut -d ' ' -f1)"
paste_check evening-paste-https "LOCAL-RENDER-$GITHUB_SHA.md" "$raw/handoff/LOCAL-RENDER.md" "$evening_hash"; expect 0
grep -Fqx "$(wc -l < "$root/handoff/LOCAL-RENDER.md")" "$e/evening-paste-https.txt" || exit 2
paste_check evening-paste-wrong-hash "LOCAL-RENDER-wrong-hash-$GITHUB_SHA.md" "$raw/handoff/LOCAL-RENDER.md" "$(printf '%064d' 0)"; expect 1
test ! -s "$e/evening-paste-wrong-hash.txt" || exit 2
paste_check evening-paste-missing "LOCAL-RENDER-missing-$GITHUB_SHA.md" "$raw/handoff/_missing_windows_proof.md" "$evening_hash"; expect 22
# The official daytime path is not in the public repo. Prove the same curl/hash
# operations with the exact extracted bytes on the VM, without publishing that path.
paste_check preflight-paste-disk "PREFLIGHT-$GITHUB_SHA.md" "file:///$(cygpath -am "$e/PREFLIGHT.md")" "$day_hash"; expect 0
grep -Fqx "$(wc -l < "$e/PREFLIGHT.md")" "$e/preflight-paste-disk.txt" || exit 2

run fixture-seed /usr/bin/timeout 9m git clone --no-checkout --depth=1 --single-branch --branch agent/windows-proof -c core.autocrlf=false "$url" "$seed"
expect 0
git init -q --bare "$fixture" || exit 2
printf '%s\n' "$(cygpath -am "$seed/.git/objects")" > "$fixture/objects/info/alternates"
cp "$seed/.git/shallow" "$fixture/shallow" || exit 2
trailer='Co-authored-by: Perplexity <noreply@perplexity.ai>'
export GIT_INDEX_FILE="$(cygpath -am "$base/fixture.index")"
git -C "$seed" read-tree "$GITHUB_SHA" || exit 2
doc="$(git -C "$seed" hash-object -w "$e/PREFLIGHT.md")" || exit 2
git -C "$seed" update-index --add --cacheinfo "100644,$doc,handoff/PREFLIGHT.md" || exit 2
tree="$(git -C "$seed" write-tree)" || exit 2
unset GIT_INDEX_FILE
pin="$(git -C "$seed" commit-tree "$tree" -p "$GITHUB_SHA" -m 'HALT: PREFLIGHT ONLY' -m "$trailer")" || exit 2
status="$(git -C "$seed" commit-tree "$tree" -p "$pin" -m 'Status: Hosted preflight fixture only' -m "$trailer")" || exit 2
ready="$(git -C "$seed" commit-tree "$tree" -p "$status" -m 'READY: hosted evening fixture only' -m "$trailer")" || exit 2
empty="$(git -C "$seed" mktree </dev/null)" || exit 2
report_seed="$(git -C "$seed" commit-tree "$empty" -m 'Disk-only preflight report fixture' -m "$trailer")" || exit 2
git --git-dir="$fixture" update-ref refs/heads/main "$status" &&
git --git-dir="$fixture" update-ref refs/heads/local-render-report "$report_seed" &&
git config --global "url.$fixture_url.insteadOf" "$url" || exit 2
echo "FIXTURE PIN: $pin; disk-only: $fixture_url"

block S0-preflight-state evening-with-no-clone; expect 0
block PF-clone PF-clone; expect 0
test "$(git -C "$film" remote get-url --push origin)" = "$fixture_url" || exit 2
git --git-dir="$fixture" update-ref refs/heads/main "$ready" || exit 2
block PF-find PF-find-other-order-before-setup; expect 66
grep -Fq "$ready READY:" "$e/PF-find-other-order-before-setup.txt" || exit 2
grep -Fq 'PREFLIGHT ORDER: SKIP' "$e/PF-find-other-order-before-setup.txt" || exit 2
block PF-skip-note PF-skip-note-local-only; expect 0
grep -Fq "PREFLIGHT SKIPPED $pin" "$work/JOURNAL.md" || exit 2
test ! -e "$film/out/work/desktop/HALT" && test ! -e "$report" || exit 2
git --git-dir="$fixture" update-ref refs/heads/main "$status" || exit 2
block PF-find PF-find; expect 0
grep -Fq "$pin HALT: PREFLIGHT ONLY" "$e/PF-find.txt" || exit 2
block PF-programs PF-programs
echo 'Hosted PC does not represent Brandon’s S2 programs/display/GPU prerequisites; the test continues deliberately.'
block PF-pin PF-pin; expect 0
grep -Fq 'IDENTITY: OK engine=4c711b8d6f06f3f4' "$e/PF-pin.txt" || exit 2
block PF-npm PF-npm; expect 0
block PF-chromium PF-chromium; expect 0
block PF-browser PF-browser; expect 0

# Set fixture-only nonzero values so the proof observes real nonzero restoration.
at_film original-runner-timers carcass_power show; expect 0
power_original="$(sed -n 's/.*sleepAcSeconds=\([0-9][0-9]*\) displayAcSeconds=\([0-9][0-9]*\).*/\1 \2/p' "$e/original-runner-timers.txt")"
[[ "$power_original" =~ ^[0-9]+\ [0-9]+$ ]] || exit 2
run set-runner-only-timers bash -c 'export MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL="*"; powercfg.exe /change standby-timeout-ac 11 && powercfg.exe /change monitor-timeout-ac 12'; expect 0
block PF-power PF-power; expect 0
grep -Fq 'POWER: VERIFIED action=setup' "$e/PF-power.txt" || exit 2
block PF-report-clone PF-report-clone; expect 0
test "$(git -C "$report" remote get-url --push origin)" = "$fixture_url" || exit 2
git --git-dir="$fixture" config receive.hideRefs refs/heads/local-render-report || exit 2
block PF-report-setup PF-report-setup-queued; expect 3
block PF-use-gh PF-use-gh; expect 0
git --git-dir="$fixture" config --unset receive.hideRefs || exit 2
block PF-retry PF-retry-read-write-disk; expect 0
test "$(git --git-dir="$fixture" rev-parse refs/heads/local-render-report)" != "$report_seed" || exit 2
block PF-find PF-refetch; expect 0
grep -Fq "$pin HALT: PREFLIGHT ONLY" "$e/PF-refetch.txt" || exit 2
block PF-clear-fallback PF-clear-tasklist; expect 0
block PF-mark PF-mark; expect 0
block S0-preflight-state evening-interrupted; expect 0
block PF-d3d11 PF-d3d11; expect 1
cp "$work/logs/gate-d3d11-1.log" "$e/gate-d3d11.tape.txt" || exit 2
block PF-state PF-state; expect 0
grep -Fq 'GATE: FAIL Expected RTX 5080' "$e/PF-d3d11.txt" || exit 2
block PF-journal PF-journal-d3d11 d3d11 1 "HOSTED FIXTURE $pin d3d11 1 FAIL exit 1; no speed measurement"
block PF-report-gate PF-report-d3d11 d3d11 1; expect 0
block PF-find PF-find-for-vulkan; expect 0
block PF-vulkan PF-vulkan; expect 1
cp "$work/logs/gate-vulkan-1.log" "$e/gate-vulkan.tape.txt" || exit 2
block PF-journal PF-journal-vulkan vulkan 1 "HOSTED FIXTURE $pin vulkan 1 FAIL exit 1; no speed measurement"
block PF-report-gate PF-report-vulkan vulkan 1; expect 0
run HALT-capture-native-check bash -c 'cd "$1" && node "$2" "$3"' _ "$film" "$scripts/halt-fixture.mjs" "$e"; expect 0

# Synthetic positive receipt to exercise permission withdrawal only. No actual
# Windows hosted gate authorized capture and no production capture is started.
mkdir -p "$work/gate-d3d11-77" || exit 2
printf 'GATE: PASS synthetic hosted receipt only\n' > "$work/logs/gate-d3d11-77.log"
printf '0\n' > "$work/logs/gate-d3d11-77.log.exit"
printf '{}\n' > "$work/gate-d3d11-77/report.json"
printf '%s\r\n' "$(cygpath -am "$work/gate-d3d11-77")" > "$work/authorizing-gate.txt"
block PF-withdraw PF-withdraw d3d11 77; expect 0
block PF-restore PF-restore; expect 0
grep -Fq 'sleepAcSeconds=660 displayAcSeconds=720 activeSchemeReapplied=True' "$e/PF-restore.txt" || exit 2
block PF-clean PF-clean; expect 0
block PF-journal PF-journal-done d3d11 1 "PREFLIGHT DONE $pin hosted fixtures; no output pieces, power restored"; expect 0
block S0-preflight-state evening-completed-older-pin; expect 0
block S5-setup evening-power-receipt-reused; expect 3
block S5-fallback-read evening-power-read; expect 0
block S5-fallback-set evening-power-set-zero; expect 0
at_film evening-power-verified carcass_power show; expect 0
grep -Fq 'sleepAcSeconds=0 displayAcSeconds=0 receipt=True' "$e/evening-power-verified.txt" || exit 2

git --git-dir="$fixture" update-ref refs/heads/main "$ready" || exit 2
block PF-find PF-find-other-order-after-restore; expect 66
block S8-round evening-fresh-order; expect 0
grep -Fq "$ready READY:" "$e/evening-fresh-order.txt" || exit 2
sed "s/40_CHARACTERS_FROM_ORDER/$ready/" "$b/S8-in.bash" > "$e/evening-S8-in.bash"
run evening-S8-in bash "$e/evening-S8-in.bash"; expect 0
at_film evening-native-d3d11-gate carcass_gate d3d11; expect 1
grep -Fq 'GATE: FAIL Expected RTX 5080' "$e/evening-native-d3d11-gate.txt" || exit 2
commit_reader='const r=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));console.log("NATIVE GATE JSON HEAD="+r.identity?.commit+" expected="+process.argv[2]);process.exit(r.identity&&r.identity.commit===process.argv[2]?0:1)'
run evening-native-gate-identity-matches node -e "$commit_reader" "$work/gate-d3d11-2/report.json" "$ready"; expect 0
run evening-native-gate-identity-other node -e "$commit_reader" "$work/gate-d3d11-1/report.json" "$ready"; expect 1
block T5-preflight-release evening-release-without-gate d3d11 78; expect 1
test -f "$film/out/work/desktop/HALT" || exit 2
mkdir -p "$work/gate-d3d11-78" || exit 2
printf 'GATE: PASS synthetic hosted receipt only\n' > "$work/logs/gate-d3d11-78.log"
printf '0\n' > "$work/logs/gate-d3d11-78.log.exit"
printf '%s\n' "$(cygpath -am "$work/gate-d3d11-78")" > "$work/authorizing-gate.txt"
# Synthetic authorization only; each JSON input is copied byte-for-byte from a
# distinct real native gate above. Neither receipt caused the hardware gate to PASS.
cp "$work/gate-d3d11-1/report.json" "$work/gate-d3d11-78/report.json" || exit 2
block T5-preflight-release evening-release-other-real-report d3d11 78; expect 1
test -f "$film/out/work/desktop/HALT" || exit 2
cp "$work/gate-d3d11-2/report.json" "$work/gate-d3d11-78/report.json" || exit 2
halt="$(git -C "$seed" commit-tree "$tree" -p "$ready" -m 'HALT: hosted evening fixture only' -m "$trailer")" || exit 2
git --git-dir="$fixture" update-ref refs/heads/main "$halt" || exit 2
block S8-round evening-later-halt; expect 0
grep -Fq "$halt HALT:" "$e/evening-later-halt.txt" || exit 2
at_film evening-brought-in-halt carcass_order "$halt"; expect 0
block W2-halt evening-W2-touch-existing-marker; expect 0
test "$(tr -d '\r\n' < "$film/out/work/desktop/HALT")" = "PREFLIGHT $pin" || exit 2
block T5-preflight-release evening-release-after-real-halt-order d3d11 78; expect 1
test -f "$film/out/work/desktop/HALT" || exit 2
# Reset only the disk stand-in to the positive case, with no later named order.
git --git-dir="$fixture" update-ref refs/heads/main "$ready" || exit 2
at_film evening-restored-fixture-ready carcass_order "$ready"; expect 0
block T5-preflight-release evening-release-aligned-fixture d3d11 78; expect 0
test ! -e "$film/out/work/desktop/HALT" || exit 2
test ! -e "$work/capture-d3d11" && test ! -e "$work/capture-vulkan" || exit 2
echo 'PREFLIGHT PROOF DONE: no capture directory, film piece, or public Git write'
