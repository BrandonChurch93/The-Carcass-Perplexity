#!/usr/bin/env bash
# Isolated process fixtures: no actual renderer and no public Git transport.
film="$1"; bits="$2"; scripts="$3"; evidence="$4"
mkdir -p "$film/tools" "$evidence/probe-detail" || exit 2
cd "$film" || exit 2
cp "$bits" tools/desktop-pc.sh || exit 2
cp "$scripts/idle-node.cjs" tools/desktop-gate.mjs || exit 2
git init -q . || exit 2
. tools/desktop-pc.sh || exit 2
printf 'SOURCE OK F=%s W=%s R=%s WORK_WIN=%s HALT=%s RECEIPT_BEFORE=%s\n' "$F" "$W" "$R" "$CARCASS_WORK_WIN" "$CARCASS_HALT" "$(test -e "$W/powershell-way.txt"; echo $?)"
if ! mkdir -p "$W/logs"; then exit 2; fi
e="$evidence/probe-detail"

probe() {
  local name="$1" rc
  shift
  "$@" > "$e/$name.txt" 2>&1
  rc=$?
  printf 'PROBE %s rc=%s\n' "$name" "$rc"
  cat "$e/$name.txt"
  return 0
}
no_conversion() { MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' "$@"; }
auto_conversion() { env -u MSYS_NO_PATHCONV -u MSYS2_ARG_CONV_EXCL -u MSYS2_ENV_CONV_EXCL "$@"; }
wait_for_pid() {
  local i pid
  for ((i=0; i<35; i++)); do
    if [ -f "$1" ]; then
      pid="$(_carcass_log_pid "$1")"
      if [[ "$pid" =~ ^[1-9][0-9]*$ ]]; then printf '%s\n' "$pid"; return 0; fi
    fi
    sleep 1
  done
  return 1
}
wait_for_exit_file() {
  local i
  for ((i=0; i<20; i++)); do
    [ ! -f "$1.exit" ] || { printf 'RECEIPT: '; cat "$1.exit"; return 0; }
    sleep 1
  done
  return 1
}
cim_exact() {
  CARCASS_PROOF_PID="$1" CARCASS_PROOF_PATH="$2" win '
    $p = Get-CimInstance Win32_Process -Filter "ProcessId=$env:CARCASS_PROOF_PID"
    if ($null -eq $p -or $p.Name -ine "node.exe") { "OWN NODE ABSENT"; exit 1 }
    $p | Select-Object Name,ProcessId,ParentProcessId,CreationDate,CommandLine | Format-List
    "LogPath=" + (Get-Item -LiteralPath $env:CARCASS_PROOF_PATH).FullName
    exit 0
  '
}
touch_old() { touch -d '15 minutes ago' "$1"; }

probe clear-clean carcass_clear
probe state-clean carcass_state
probe PS-encoded env CARCASS_SELFTEST='from bash' bash -c '. tools/desktop-pc.sh; _carcass_ps_encoded "$CARCASS_PS_SELFTEST"'
probe PS-plain env CARCASS_SELFTEST='from bash' bash -c '. tools/desktop-pc.sh; _carcass_ps_plain "$CARCASS_PS_SELFTEST"'
probe PS-real win '
  "PowerShell " + $PSVersionTable.PSVersion + " at " + (Get-Process -Id $PID).Path
  "WorkVar=" + $env:CARCASS_WORK_WIN
  "ResolvedWork=" + (Get-Item -LiteralPath $env:CARCASS_WORK_WIN).FullName
  "ConsoleEncoding=" + [Console]::OutputEncoding.CodePage
  exit 0
'
probe PS-receipt cat "$W/powershell-way.txt"
probe NODE-argv node -e 'console.log(JSON.stringify(process.argv.slice(1))); for (const s of process.argv.slice(1)) console.log(require("fs").existsSync(s), s)' \
  "$F" "$W" "$R" "$CARCASS_WORK_WIN" "$CARCASS_HALT" "$W/gate-d3d11-1/report.json" "$W/capture-d3d11" "$W/logs"
probe CYGPATH-native cygpath -am "$film/../work"
probe GIT-spaced git -C "$F" status --short

# Use the real Bash wrapper and a benign node.exe that uses its exact gate argv.
L="$W/logs/gate-d3d11-1.log"
bash -c '. tools/desktop-pc.sh && carcass_gate d3d11' > "$e/supervised-wrapper.txt" 2>&1 &
launcher=$!
pid="$(wait_for_pid "$L")" || { echo "BLOCKED: supervised fixture did not surface a Node PID"; exit 2; }
probe supervised-native-argv cat "$L"
probe supervised-cim cim_exact "$pid" "$L"
probe tasklist-protected no_conversion tasklist.exe /FI "PID eq $pid" /FO CSV /NH
probe tasklist-auto auto_conversion tasklist.exe /FI "PID eq $pid" /FO CSV /NH
probe supervised-clear carcass_clear
probe supervised-state carcass_state
probe supervised-lock carcass_gate d3d11
probe supervised-cutoff-refused carcass_cutoff "$L" 'fixture process is known, refusal expected'
probe supervised-stop carcass_stop "$L"
probe supervised-receipt wait_for_exit_file "$L"
probe supervised-wrapper-cat cat "$e/supervised-wrapper.txt"
probe supervised-unlocked test ! -d "$W/start.lock"

# Kill only a second wrapper that this test spawned. Observe whether Windows
# leaves its exact worker; no process or lock is treated as stale by age.
if [ ! -d "$W/start.lock" ] && [ -f "$L.exit" ]; then
  L="$W/logs/gate-d3d11-2.log"
  bash -c '. tools/desktop-pc.sh && carcass_gate d3d11' > "$e/orphan-wrapper.txt" 2>&1 &
  launcher=$!
  if pid="$(wait_for_pid "$L")"; then
    probe orphan-before cim_exact "$pid" "$L"
    probe orphan-kill-our-bash kill -KILL "$launcher"
    wait "$launcher" 2>/dev/null
    probe orphan-after cim_exact "$pid" "$L"
    probe orphan-lock test -d "$W/start.lock"
    probe orphan-no-receipt test ! -e "$L.exit"
    probe orphan-start-refused carcass_gate d3d11
    if _carcass_log_pid_state "$L"; then
      echo "Orphan fixture Node is absent before cleanup"
    else
      s=$?
      if [ "$s" = 1 ]; then probe orphan-stop carcass_stop "$L"; fi
    fi
    probe orphan-clean-check _carcass_log_pid_state "$L"
    if _carcass_log_pid_state "$L"; then
      if [ -d "$W/start.lock" ]; then probe orphan-explicit-unlock rmdir -- "$W/start.lock"; fi
      touch_old "$L"
      probe orphan-recovery _carcass_free_to_start
      probe orphan-receipt cat "$L.exit"
    fi
  else
    echo 'BLOCKED: orphan test did not surface a Node PID'
  fi
fi

# Fixture a reused number with a real unrelated node.exe, and force CRLF only
# in fixture logs. This does not claim Windows naturally recycled the number.
U="$e/unrelated-node.txt"
node "$scripts/idle-node.cjs" > "$U" 2>&1 &
unrelated_launcher=$!
pid="$(wait_for_pid "$U")" || exit 2
L="$W/logs/gate-crlf-fixture.log"
printf 'desktop-gate: nodePid=%s\r\nlate warning ...\r\n' "$pid" > "$L"
CARCASS_PROOF_PATH="$L" win '(Get-Item -LiteralPath $env:CARCASS_PROOF_PATH).CreationTimeUtc = [DateTime]::UtcNow.AddMinutes(-20)' || :
touch_old "$L"
probe CRLF-bytes od -An -tx1 "$L"
probe reused-clear carcass_clear
probe reused-pid-parse _carcass_log_pid "$L"
probe reused-start-refused _carcass_free_to_start
probe reused-cutoff-refused carcass_cutoff "$L" 'fixture stands in for a different Node with a reused number'
probe reused-stop-identity-refused carcass_stop "$L"
probe taskkill-auto auto_conversion taskkill.exe /PID "$pid" /F
s=0
_carcass_log_pid_state "$L" || s=$?
if [ "$s" = 1 ]; then probe taskkill-protected no_conversion taskkill.exe /PID "$pid" /F; fi
probe tasklist-after no_conversion tasklist.exe /FI "PID eq $pid" /FO CSV /NH
probe cutoff-after-death carcass_cutoff "$L" 'fixture-owned Node was stopped and then checked on the hosted runner'
if [ -f "$L.exit" ]; then probe cutoff-receipt cat "$L.exit"; fi
old_cp="$(no_conversion chcp.com 2>/dev/null | tr -d '\r' | sed -n 's/.*[ :]\([0-9][0-9]*\)[[:space:]]*$/\1/p')"
probe codepage-before no_conversion chcp.com
if [[ "$old_cp" =~ ^[0-9]+$ ]]; then
  probe codepage-oem no_conversion chcp.com 437
  probe codepage-tasklist-oem no_conversion tasklist.exe /FI "PID eq $pid" /FO CSV /NH
  probe codepage-tasklist-oem-parse _carcass_log_pid_state "$L"
  probe codepage-utf8 no_conversion chcp.com 65001
  probe codepage-tasklist-utf8 no_conversion tasklist.exe /FI "PID eq $pid" /FO CSV /NH
  probe codepage-tasklist-parse _carcass_log_pid_state "$L"
  probe codepage-reset no_conversion chcp.com "$old_cp"
fi

# Authorizing JSON here is inert fixture text used only to exercise the guard
# that must reject traversal before it could invoke the synthetic worker.
if [ ! -d "$W/start.lock" ] && [ -f "$L.exit" ]; then
  G="$W/gate-d3d11-9"
  mkdir -p "$G" || exit 2
  printf '{}\n' > "$G/report.json"
  printf '%s\r\n' "$G" > "$W/authorizing-gate.txt"
  printf '%s\r\n' "$W/capture-sentinel/../capture-escape" > "$W/capture-dir-d3d11.txt"
  probe capture-traversal carcass_capture
fi
exit 0
