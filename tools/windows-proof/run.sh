#!/usr/bin/env bash
# Hosted runner only. Never invoke the production capture with permission.
# Git commands under test cannot write to any public ref.
set -u
root="$(cd "$(dirname "$0")/../.." && pwd -P)" || exit 2
scripts="$root/tools/windows-proof"
order="$root/handoff/LOCAL-RENDER.md"
bits="$root/tools/desktop-pc.sh"

extract() {
  mkdir -p "$1" || return 1
  awk -v out="$1" -f "$scripts/extract.awk" "$order" > "$1/sequence.txt" || return 1
  while IFS= read -r name; do bash -n "$1/$name.bash" || return 1; done < "$1/sequence.txt"
}
[ "${1:-}" != --extract-only ] || { extract "$2"; exit $?; }
[[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_OS:-} == Windows && ${GITHUB_REF:-} == refs/heads/agent/windows-proof ]] || exit 2

e="$root/proof-evidence"
b="$e/order-blocks"
base=/c/Users/Brandon/Desktop/The-Carcass-4K
film="$base/The-Carcass-Perplexity"
work="$base/work"
report="$base/The-Carcass-Report"
spaces="$base/Probe Space"
spfilm="$spaces/Film with spaces"
spwork="$spaces/work"
url=https://github.com/BrandonChurch93/The-Carcass-Perplexity.git
fixture="$base/hosted-proof.git"
export GIT_CONFIG_NOSYSTEM=1 GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never GIT_ASKPASS=
unset GIT_CONFIG_PARAMETERS GIT_CONFIG_COUNT GITHUB_TOKEN GH_TOKEN
mkdir -p "$e" "$base" || exit 2
export GIT_CONFIG_GLOBAL="$(cygpath -am "$base/credential-free.gitconfig")"
git config --global credential.helper '' || exit 2
git config --global core.autocrlf false || exit 2
git config --global gc.auto 0 || exit 2
git config --global maintenance.auto false || exit 2

collect() {
  local p
  if [ -f "$work/power-ac-before.json" ] && [ -f "$film/tools/desktop-pc.sh" ]; then
    bash -c 'cd "$1" && . tools/desktop-pc.sh && carcass_power restore' _ "$film" > "$e/power-restore.txt" 2>&1
    printf 'POWER RESTORE rc=%s\n' "$?"
    cat "$e/power-restore.txt"
  fi
  for p in "$work" "$spwork"; do
    [ -d "$p" ] || continue
    if [ "$p" = "$work" ]; then dest="$e/film-work"; else dest="$e/spaces-work"; fi
    mkdir -p "$dest"
    cp -a "$p"/. "$dest"/
  done
  if [ -d "$report/handoff/reports" ]; then cp -a "$report/handoff/reports" "$e/local-report-files"; fi
}
trap collect EXIT
extract "$b" || exit 2
sha256sum "$bits" "$order" | tee "$e/input-sha256.txt"
[ "$(sha256sum "$bits" | cut -d' ' -f1)" = f44831c81bca22e0b22be0421513be06ca69747f0299e2a0631c214932bb0b28 ] || exit 2
printf 'case\texit\tseconds\n' > "$e/results.tsv"

case_rc=0
run() {
  local label="$1" start
  shift
  start=$SECONDS
  "$@" > "$e/$label.txt" 2>&1
  case_rc=$?
  printf '%s\t%s\t%s\n' "$label" "$case_rc" "$((SECONDS-start))" >> "$e/results.tsv"
  printf 'PROOF %s rc=%s seconds=%s\n' "$label" "$case_rc" "$((SECONDS-start))"
  if [ "$(wc -l < "$e/$label.txt")" -gt 90 ]; then
    head -n 12 "$e/$label.txt"
    tail -n 55 "$e/$label.txt"
  else
    cat "$e/$label.txt"
  fi
  return 0
}
block() { local name="$1"; shift; run "$name" "$@" bash --noprofile --norc "$b/$name.bash"; }
filled() {
  local label="$1" name="$2" sub="$3"
  sed "$sub" "$b/$name.bash" > "$e/$label.bash" || return 1
  run "$label" bash --noprofile --norc "$e/$label.bash"
}
at_film() { run "$1" bash --noprofile --norc -c 'cd "$1" && . tools/desktop-pc.sh && shift && "$@"' _ "$film" "${@:2}"; }

run windows-environment bash -c '
  uname -a; printf "image=%s version=%s\n" "${ImageOS:-unknown}" "${ImageVersion:-unknown}"
  git --version; node --version; npm --version; bash --version | head -n 1
  type -a powershell powershell.exe pwsh tasklist taskkill cygpath timeout
  MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL="*" powershell.exe -NoProfile -NonInteractive -Command '"'"'
    Get-CimInstance Win32_OperatingSystem | Select-Object Caption,Version,BuildNumber | Format-List
    Get-CimInstance Win32_VideoController | Select-Object Name,DriverVersion,CurrentHorizontalResolution,CurrentVerticalResolution | Format-List
    Get-Culture | Select-Object Name; [Console]::OutputEncoding | Select-Object CodePage,EncodingName
  '"'"'
'
run spaces-probes bash "$scripts/probes.sh" "$spfilm" "$bits" "$scripts" "$e"

block S1-disk
block S1-clone /usr/bin/timeout 12m
[ "$case_rc" = 0 ] || { echo 'BLOCKED: exact public S1 clone did not complete'; exit 2; }
block S1-check
run S1-public-baseline bash -c '
  git -C "$1" rev-parse --is-shallow-repository
  git -C "$1" rev-list --count HEAD
  if test -f "$1/tools/desktop-pc.sh"; then echo "Public main has the helper"; else echo "Public main does not have the helper"; fi
' _ "$film"
run S1-public-find-order /usr/bin/timeout 6m bash --noprofile --norc "$b/S1-find-order.bash"
printf 'Public clone under test had SHA %s\n' "$(git -C "$film" rev-parse HEAD)"

# Seed a disk-only remote with the exact proof tree and inert named order history.
# The fetch below is read-only and pinned to this run's pushed proof commit.
git -C "$film" fetch --no-tags --depth=1 origin "$GITHUB_SHA" || exit 2
git -C "$film" cat-file -e "$GITHUB_SHA^{commit}" || exit 2
git init -q --bare "$fixture" || exit 2
printf '%s\n' "$(cygpath -am "$film/.git/objects")" > "$fixture/objects/info/alternates"
cp "$film/.git/shallow" "$fixture/shallow" || exit 2
fixture_url="file:///$(cygpath -am "$fixture")"
git config --global "url.$fixture_url.insteadOf" "$url" || exit 2
id=( -c 'user.name=Brandon Church' -c 'user.email=200545962+BrandonChurch93@users.noreply.github.com' )
trailer='Co-authored-by: Perplexity <noreply@perplexity.ai>'
tree="$(git -C "$film" rev-parse "$GITHUB_SHA^{tree}")" || exit 2
ready="$(git -C "$film" "${id[@]}" commit-tree "$tree" -p "$GITHUB_SHA" -m 'READY: hosted proof fixture only' -m "$trailer")" || exit 2
status="$(git -C "$film" "${id[@]}" commit-tree "$tree" -p "$ready" -m 'Status: hosted proof fixture only' -m "$trailer")" || exit 2
empty="$(git -C "$film" mktree </dev/null)" || exit 2
report_seed="$(git -C "$film" "${id[@]}" commit-tree "$empty" -m 'Disk-only Windows report proof fixture' -m "$trailer")" || exit 2
git --git-dir="$fixture" update-ref refs/heads/main "$status" &&
git --git-dir="$fixture" update-ref refs/heads/local-render-report "$report_seed" &&
git -C "$film" checkout -q -B main "$status" || exit 2
echo "FIXTURE: exact proof tree, disk-only remote: READY=$ready; status=$status; report=$report_seed"
test "$(git -C "$film" remote get-url --push origin)" = "$fixture_url" || exit 2
block S1-find-order
grep -Fq "$ready READY:" "$e/S1-find-order.txt" || exit 2
block S2-programs
block S2-pc /usr/bin/timeout 2m
block S2-pc-fallback
filled S8-bootstrap-in S8-in "s/40_CHARACTERS_FROM_ORDER/$ready/"
[ "$case_rc" = 0 ] && grep -Fq "ORDER: BROUGHT IN $ready READY:" "$e/S8-bootstrap-in.txt" || exit 2
block S3-npm /usr/bin/timeout 5m
npm_rc=$case_rc
if [ "$npm_rc" -ne 0 ]; then run S3-npm-retry /usr/bin/timeout 5m bash "$b/S3-npm.bash"; npm_rc=$case_rc; fi
browser_rc=1
if [ "$npm_rc" = 0 ]; then
  block S3-chromium /usr/bin/timeout 6m
  if [ "$case_rc" -ne 0 ]; then run S3-chromium-retry /usr/bin/timeout 6m bash "$b/S3-chromium.bash"; fi
  block S3-browser-check
  browser_rc=$case_rc
fi
block S4-identity
block S5-show
block S5-setup
block S5-fallback-read
filled J1-setup J1 's/"ENTRY"/"Hosted proof setup; hardware host requirements not waived for the real PC"/g'
block S7-clone
[ "$case_rc" = 0 ] || exit 2
test "$(git -C "$report" remote get-url --push origin)" = "$fixture_url" || exit 2
git -C "$report" config --local user.name 'Brandon Church' &&
git -C "$report" config --local user.email '200545962+BrandonChurch93@users.noreply.github.com' || exit 2
block S7-check
# The local remote answers fetch but rejects writes before updating the ref.
git --git-dir="$fixture" config receive.hideRefs refs/heads/local-render-report || exit 2
filled R1-local-rejected R1-note 's/"NOTE"/"Hosted Git for Windows proof; local remote refuses writes"/g'
if [ -f "$b/S7-use-gh.bash" ]; then
  block S7-use-gh
  run S7-gh-config-check bash -c 'git -C "$1" config --local --get-all credential.https://github.com.helper' _ "$report"
fi
test "$(git --git-dir="$fixture" rev-parse refs/heads/local-render-report)" = "$report_seed" || exit 2
# A test-owned, pre-existing Windows file is never automatically reclaimed.
printf 'hosted synthetic holder\n' > "$report/.git/index.lock"
run R3-push-index-locked bash "$b/R3-push.bash"
run R3-lock-preserved bash -c 'test -f "$1/.git/index.lock" && cat "$1/.git/index.lock"' _ "$report"
rm -- "$report/.git/index.lock" || exit 2
block R3-status
# Point both URLs explicitly at disk, even if the global rewrite were removed.
git -C "$report" remote set-url --push origin "$fixture_url" || exit 2

echo 'Recent fixture S1 fetch and exact S8-in establish READY (no extra polling wait under the amended T1 order)'
block W1-clock
block P-clear
block P-clear-fallback
block P-state
if [ "$npm_rc" = 0 ] && [ "$browser_rc" = 0 ]; then
  block T1-d3d11 env DEBUG=pw:browser /usr/bin/timeout --kill-after=15s 17m
  if [ -f "$work/logs/gate-d3d11-1.log" ]; then
    run native-gate-tape bash -c 'tail -n 90 "$1"; if test -f "$1.exit"; then printf "RECEIPT: "; cat "$1.exit"; fi' _ "$work/logs/gate-d3d11-1.log"
    block R2-gate-d3d11 /usr/bin/timeout 3m
  fi
else
  echo "BLOCKED: native gate cannot start; npm=$npm_rc browser=$browser_rc"
fi
block P-restart

# HALT is the exact fixed file, not a proof of a successful gate. Never capture
# if a production gate allowed it, including an unexpected software-adapter pass.
block W2-halt
run HALT-native-path bash -c 'cd "$1" && . tools/desktop-pc.sh &&
  node -e '"'"'const fs = require("fs"); console.log(process.argv[1], fs.existsSync(process.argv[1])); process.exitCode = +!fs.existsSync(process.argv[1])'"'"' "$CARCASS_HALT"' _ "$film"
block P-state
if [ ! -s "$work/authorizing-gate.txt" ] && [ ! -d "$work/start.lock" ]; then block C1; fi
block W2-release
run HALT-gone test ! -e "$film/out/work/desktop/HALT"
block F1-disk
test "$(git --git-dir="$fixture" rev-parse refs/heads/local-render-report)" = "$report_seed" || exit 2
