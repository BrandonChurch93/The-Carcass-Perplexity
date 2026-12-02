# Helpers for Claude Code on Brandon's Windows PC, for the 4K capture of The Carcass.
# handoff/LOCAL-RENDER.md says when to call which. Use them in Git Bash, from the film's clone, and
# source this file at the start of every shell call, because a new call may be a new shell:
#
#   cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity && . tools/desktop-pc.sh && carcass_state
#
# Sourcing changes nothing on the PC. It sets four variables and defines the functions below:
#   F  the film's clone, W  the work folder beside it, R  the report clone beside it (all three in the
#   form C:/Users/..., which Node and PowerShell both read), and CARCASS_WORK_WIN, the same as W.
#
# The Bash parts of this file were run in the cloud against stand-ins for Node, Git and PowerShell.
# The PowerShell programs were checked for syntax only: no Windows machine has run them yet. When one
# of them ends with a PowerShell error instead of the line it promises, that is a fault of the helper
# and not of the PC. The order names the plain fallback for each.

_carcass_native() { if command -v cygpath >/dev/null 2>&1; then cygpath -am "$1"; else printf '%s\n' "$1"; fi; }
_carcass_here="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")/.." && pwd -P)" || return 1
F="$(_carcass_native "$_carcass_here")"
W="$(_carcass_native "$(dirname "$_carcass_here")")/work"
R="$(_carcass_native "$(dirname "$_carcass_here")")/The-Carcass-Report"
export CARCASS_WORK_WIN="$W"
CARCASS_REPORT_DIR="handoff/reports/windows-rtx5080"
CARCASS_HALT="$F/out/work/desktop/HALT"

# win PROGRAM   runs one PowerShell program. There are two ways to hand a program from Git Bash to
# powershell.exe: as base64 (-EncodedCommand, no quoting can touch it) and as plain text (-Command).
# Neither was ever run on Windows, so the first call tries each with a small program that holds the
# hard cases (double quotes, a here-string, a backslash, an exit code, a variable from Bash) and
# keeps the first way that returns it intact, in work/powershell-way.txt. Git Bash must not rewrite
# anything as a path in either way.
_carcass_ps_encoded() {
  local b
  b="$(printf '%s' "$1" | iconv -f UTF-8 -t UTF-16LE | base64 -w0)" || return 97
  [ -n "$b" ] || return 97
  MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' powershell -NoProfile -NonInteractive -EncodedCommand "$b"
}
_carcass_ps_plain() {
  MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' powershell -NoProfile -NonInteractive -Command "$1"
}
CARCASS_PS_SELFTEST="$(cat <<'PS'
$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
$here = @'
a"b c\d
'@
$want = 'a' + [char]34 + 'b c' + [char]92 + 'd'
$pattern = '[\\/]x(?:"|\s|$)'
if ($here -ceq $want -and ('q/x' + [char]34) -match $pattern -and "$env:CARCASS_SELFTEST" -ceq 'from bash') { 'CARCASS POWERSHELL INTACT'; exit 7 }
'CARCASS POWERSHELL MANGLED'; exit 8
PS
)"
_carcass_ps_try() {
  local out x
  out="$(CARCASS_SELFTEST='from bash' "_carcass_ps_$1" "$CARCASS_PS_SELFTEST" 2>&1)"; x=$?
  [ "$x" = 7 ] && [ "$(printf '%s' "$out" | tr -d '\r' | tail -n 1)" = 'CARCASS POWERSHELL INTACT' ]
}
_carcass_ps_way() {
  local way
  if [ -n "${CARCASS_PS_WAY:-}" ]; then printf '%s\n' "$CARCASS_PS_WAY"; return 0; fi
  way="$(head -n 1 "$W/powershell-way.txt" 2>/dev/null | tr -d '\r')"
  case "$way" in encoded|plain) printf '%s\n' "$way"; return 0 ;; esac
  for way in encoded plain; do
    if _carcass_ps_try "$way"; then
      mkdir -p "$W" && printf '%s\n' "$way" > "$W/powershell-way.txt"
      carcass_note "PowerShell programs go the $way way (self-test passed)"
      printf '%s\n' "$way"; return 0
    fi
  done
  carcass_note "PowerShell self-test failed both ways"
  return 1
}
win() {
  local way
  way="$(_carcass_ps_way)" || { echo "POWERSHELL: NO WAY, the self-test failed both ways of calling PowerShell; use the plain fallback the order names"; return 96; }
  CARCASS_PS_WAY="$way"
  "_carcass_ps_$way" "$1"
}

carcass_note() {
  mkdir -p "$W" || return 1
  printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M:%S %z')" "$*" >> "$W/JOURNAL.md"
}
# Runs a command with a time limit when GNU timeout is here (Git for Windows ships it); else without.
_carcass_limit() {
  local t=timeout
  [ -x /usr/bin/timeout ] && t=/usr/bin/timeout
  if "$t" --version 2>/dev/null </dev/null | grep -qi 'coreutils'; then "$t" "$@"; else shift; "$@"; fi
}

# ---------------------------------------------------------------------------------------------------
# Power: the two timers that would put the PC or its display to sleep, on mains power.
#   carcass_power show     reads them (seconds; 0 means never) and changes nothing
#   carcass_power setup    saves them once to work/power-ac-before.json, then sets both to 0
#   carcass_power restore  writes the saved values back; only the FINISH order calls it
# ---------------------------------------------------------------------------------------------------
CARCASS_PS_POWER="$(cat <<'PS'
$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class CarcassPower {
  [DllImport("powrprof.dll")] public static extern uint PowerGetActiveScheme(IntPtr root, out IntPtr scheme);
  [DllImport("powrprof.dll")] public static extern uint PowerReadACValueIndex(IntPtr root, ref Guid scheme, ref Guid group, ref Guid setting, out uint value);
  [DllImport("powrprof.dll")] public static extern uint PowerWriteACValueIndex(IntPtr root, ref Guid scheme, ref Guid group, ref Guid setting, uint value);
  [DllImport("powrprof.dll")] public static extern uint PowerSetActiveScheme(IntPtr root, ref Guid scheme);
  [DllImport("kernel32.dll")] public static extern IntPtr LocalFree(IntPtr ptr);
}
'@
function OK([uint32]$code, [string]$operation) {
  if ($code -ne 0) { throw "$operation Win32 error=$code" }
}
function ActiveScheme {
  $p = [IntPtr]::Zero
  OK ([CarcassPower]::PowerGetActiveScheme([IntPtr]::Zero,[ref]$p)) 'PowerGetActiveScheme'
  try { return [guid][Runtime.InteropServices.Marshal]::PtrToStructure($p,[type][guid]) }
  finally { [void][CarcassPower]::LocalFree($p) }
}
function ReadAC([guid]$plan,[guid]$group,[guid]$setting) {
  [uint32]$value = 0
  OK ([CarcassPower]::PowerReadACValueIndex([IntPtr]::Zero,[ref]$plan,[ref]$group,[ref]$setting,[ref]$value)) 'PowerReadACValueIndex'
  return $value
}
function WriteAC([guid]$plan,[guid]$group,[guid]$setting,[uint32]$value) {
  OK ([CarcassPower]::PowerWriteACValueIndex([IntPtr]::Zero,[ref]$plan,[ref]$group,[ref]$setting,$value)) 'PowerWriteACValueIndex'
}
$sleepGroup   = [guid]'238c9fa8-0aad-41ed-83f4-97be242c8f20'
$sleepSetting = [guid]'29f6c1db-86da-48c5-9fdb-f2b67b1f44da'
$videoGroup   = [guid]'7516b95f-f776-4464-8c53-06167f40cc99'
$videoSetting = [guid]'3c0bc021-c8a8-4e07-a973-6b14cbcb2b7e'
$receipt = Join-Path $env:CARCASS_WORK_WIN 'power-ac-before.json'
$active = ActiveScheme
switch ($env:CARCASS_POWER_ACTION) {
  'show' {
    "POWER: NOW scheme=$active sleepAcSeconds=$(ReadAC $active $sleepGroup $sleepSetting) displayAcSeconds=$(ReadAC $active $videoGroup $videoSetting) receipt=$(Test-Path -LiteralPath $receipt)"
    exit 0
  }
  'setup' {
    if (Test-Path -LiteralPath $receipt) { 'POWER: ALREADY SAVED, nothing changed (the receipt exists; read the values with: carcass_power show)'; exit 3 }
    $plan = $active
    $old = [ordered]@{schema=1; scheme="$plan"; sleepAcSeconds=(ReadAC $plan $sleepGroup $sleepSetting); displayAcSeconds=(ReadAC $plan $videoGroup $videoSetting)}
    $bytes = [Text.Encoding]::UTF8.GetBytes((($old | ConvertTo-Json -Compress) + "`n"))
    $f = [IO.File]::Open($receipt,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
    try { $f.Write($bytes,0,$bytes.Length); $f.Flush($true) } finally { $f.Dispose() }
    "POWER: SAVED scheme=$plan sleepAcSeconds=$($old.sleepAcSeconds) displayAcSeconds=$($old.displayAcSeconds)"
    [uint32]$sleep = 0; [uint32]$video = 0
  }
  'restore' {
    $old = Get-Content -LiteralPath $receipt -Raw | ConvertFrom-Json
    if ($old.schema -ne 1 -or $null -eq $old.sleepAcSeconds -or $null -eq $old.displayAcSeconds) { throw 'Invalid power receipt' }
    $plan = [guid]$old.scheme
    [uint32]$sleep = $old.sleepAcSeconds; [uint32]$video = $old.displayAcSeconds
  }
  default { throw 'Expected show, setup or restore' }
}
if ($env:CARCASS_POWER_ACTION -eq 'setup' -and (ActiveScheme) -ne $plan) { throw 'Active power scheme changed before setup; no setting changed' }
WriteAC $plan $sleepGroup $sleepSetting $sleep
WriteAC $plan $videoGroup $videoSetting $video
$reapplied = ((ActiveScheme) -eq $plan)
if ($reapplied) { OK ([CarcassPower]::PowerSetActiveScheme([IntPtr]::Zero,[ref]$plan)) 'PowerSetActiveScheme' }
if ((ReadAC $plan $sleepGroup $sleepSetting) -ne $sleep -or (ReadAC $plan $videoGroup $videoSetting) -ne $video) { throw 'Power AC readback mismatch' }
if ($env:CARCASS_POWER_ACTION -eq 'setup' -and -not $reapplied) { throw 'Active power scheme changed; the saved scheme needs restoration' }
"POWER: VERIFIED action=$env:CARCASS_POWER_ACTION scheme=$plan sleepAcSeconds=$sleep displayAcSeconds=$video activeSchemeReapplied=$reapplied"
PS
)"
carcass_power() {
  case "${1:-}" in show|setup|restore) ;; *) echo "carcass_power: say show, setup or restore"; return 64 ;; esac
  mkdir -p "$W" || return 1
  CARCASS_POWER_ACTION="$1" win "$CARCASS_PS_POWER"
}

# ---------------------------------------------------------------------------------------------------
# One desktop tool at a time. carcass_clear prints TOOL CLEAR, TOOL BUSY nodePids=... or TOOL UNKNOWN ...
# ---------------------------------------------------------------------------------------------------
CARCASS_PS_PROCESS="$(cat <<'PS'
$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
$toolPattern = '^\s*(?:"(?:[^"]*[\\/])?node(?:\.exe)?"|(?:[^\s"]*[\\/])?node(?:\.exe)?)\s+(?:"(?:[^"]*[\\/])?tools[\\/]desktop-(?:gate|capture|join-check|finish|mend-review)\.mjs"|(?:[^\s"]*[\\/])?tools[\\/]desktop-(?:gate|capture|join-check|finish|mend-review)\.mjs)(?=\s|$)'
function IsDesktopTool($p) { $null -ne $p -and $p.Name -ieq 'node.exe' -and $p.CommandLine -match $toolPattern }
PS
)"
CARCASS_PS_CLEAR="$(cat <<'PS'
$nodes = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'")
$busy = @($nodes | Where-Object { IsDesktopTool $_ } | ForEach-Object { [uint32]$_.ProcessId })
# The tools this helper started that have no exit file yet, by the Node PID at the top of each log:
# such a Node counts as running however its command line is spelled.
foreach ($path in @("$env:CARCASS_OPEN_LOGS" -split '\|' | Where-Object { $_ })) {
  $log = Get-Item -LiteralPath $path
  $named = $null
  foreach ($text in @(Get-Content -LiteralPath $log.FullName -TotalCount 20)) {
    $m = [regex]::Match([string]$text,'^(?:desktop-gate|capture): nodePid=([0-9]+)$')
    if ($m.Success) { $named = [uint32]$m.Groups[1].Value; break }
  }
  if ($null -eq $named) { continue }
  $p = $nodes | Where-Object { [uint32]$_.ProcessId -eq $named } | Select-Object -First 1
  if ($null -eq $p -or $p.CreationDate -isnot [datetime]) { continue }
  $offset = ($p.CreationDate.ToUniversalTime() - $log.CreationTimeUtc).TotalSeconds
  if ($offset -ge -2 -and $offset -le 120 -and $busy -notcontains $named) { $busy += $named }
}
if ($busy.Count) { 'TOOL BUSY nodePids=' + ($busy -join ','); exit 1 }
$unknown = @($nodes | Where-Object { -not $_.CommandLine })
if ($unknown.Count) { 'TOOL UNKNOWN uninspectable-node-pids=' + ($unknown.ProcessId -join ','); exit 2 }
'TOOL CLEAR'
exit 0
PS
)"
# The logs of this helper's tools that have no exit file, one path on each line.
_carcass_open_log_paths() {
  local L
  for L in "$W"/logs/gate-*.log "$W"/logs/capture-*.log; do
    if [ -e "$L" ] && [ ! -e "$L.exit" ]; then printf '%s\n' "$L"; fi
  done
  return 0
}
carcass_clear() {
  local logs
  logs="$(_carcass_open_log_paths | tr '\n' '|')"
  CARCASS_OPEN_LOGS="$logs" win "$CARCASS_PS_PROCESS
$CARCASS_PS_CLEAR"
}
_carcass_log_pid() {
  head -n 20 "$1" | tr -d '\r' | sed -n 's/^\(desktop-gate\|capture\): nodePid=\([0-9][0-9]*\)$/\2/p' | head -n 1
}
# Without PowerShell: is the Node that a log names still there? Returns 0 gone, 1 there, 2 cannot tell.
_carcass_log_pid_state() {
  local pid out
  pid="$(_carcass_log_pid "$1")" || return 2
  [ -n "$pid" ] || return 2
  out="$(MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' tasklist /FI "PID eq $pid" /FO CSV /NH 2>&1)" || return 2
  out="$(printf '%s' "$out" | tr -d '\r' | tr 'A-Z' 'a-z')"
  case "$out" in
    *'"node.exe","'"$pid"'",'*) return 1 ;;
    *'","'"$pid"'",'*) return 0 ;;
    'info: no tasks'*) return 0 ;;
  esac
  return 2
}

# A log of this run without its .exit file belongs to a tool that still runs, or to one that was cut
# off with its shell (a restart of the PC, a closed session). Prints such logs as: quiet seconds,
# the limit past which the tool counts as hung, the log.
#   The test writes a line every 30 seconds while it draws: its limit is 25 minutes.
#   The capture writes one line for each piece of about 106 frames and renews progress.json with it;
#   on a slow PC one piece can take 20 minutes: its limit is 45 minutes, counted from whichever of
#   the log and progress.json changed last.
_carcass_open_logs() {
  local L P now quiet q limit
  now="$(date +%s)"
  for L in "$W"/logs/gate-*.log "$W"/logs/capture-*.log; do
    [ -e "$L" ] || continue
    [ -e "$L.exit" ] && continue
    quiet=$(( now - $(stat -c %Y "$L") ))
    case "${L##*/}" in
      gate-*) limit=1500 ;;
      *) limit=2700
        P="$(head -n 1 "$W/capture-dir.txt" 2>/dev/null | tr -d '\r')/progress.json"
        if [ -e "$P" ]; then q=$(( now - $(stat -c %Y "$P") )); [ "$q" -lt "$quiet" ] && quiet="$q"; fi ;;
    esac
    printf '%s %s %s\n' "$quiet" "$limit" "$L"
  done
}

# Decides whether a test, a capture or a checkout may start now.
#   1. An open log that changed in the last 90 seconds: a tool is starting or running.
#   2. The process probe: only its exact answers count, TOOL CLEAR with exit 0 or TOOL BUSY with exit 1.
#   3. Every log without an exit file is then settled one by one, by asking Windows for the PID in
#      it: gone closes that log as cut off; a Node there stops the start (75), regardless of CIM;
#      no PID or no answer stops it with TOOL UNKNOWN (76) and names carcass_cutoff.
#   4. With no answer from the probe and nothing else against it, the start still stops with TOOL
#      UNKNOWN (76): a tool started without this helper would not show in any log. Your own check
#      then decides: CARCASS_OWN_CHECK="how you know" in front of the same call lets it start.
# Each tool also holds a lock on its own folder, so two writers never share a folder.
_carcass_free_to_start() {
  local probe rc=0 L s quiet limit
  while read -r quiet limit L; do
    [ -n "$L" ] || continue
    if [ "$quiet" -lt 90 ]; then echo "NOT STARTED: ${L##*/} has no exit file and changed $quiet s ago; a tool is starting or running. If it was cut off, call again in two minutes"; return 75; fi
  done <<EOF
$(_carcass_open_logs)
EOF
  probe="$(carcass_clear 2>&1)" || rc=$?
  probe="$(printf '%s\n' "$probe" | tr -d '\r' | tail -n 1 | cut -c1-300)"
  case "$rc:$probe" in
    '0:TOOL CLEAR') ;;
    '1:TOOL BUSY nodePids='*) echo "NOT STARTED: a desktop tool is running ($probe)"; return 75 ;;
    *) carcass_note "the process probe gave no answer (exit $rc): $probe" || : ;;
  esac
  while IFS= read -r L; do
    [ -n "$L" ] || continue
    s=0; _carcass_log_pid_state "$L" || s=$?
    case "$s" in
      0) printf 'cut-off\n' > "$L.exit" && carcass_note "closed ${L##*/}: Windows no longer has the Node it names (cut off)" || : ;;
      1) echo "NOT STARTED: the Node PID $(_carcass_log_pid "$L") of ${L##*/} is still present (probe: $probe); independently rule out the tool and any PID reuse"
         echo "If this is the tool's own Node, wait for it to end (or follow the order's hung-tool steps)."
         echo "Only if the original tool and its launcher have ended and you have confirmed the PID belongs to a different Node, record the cutoff and repeat the original call:"
         printf '  carcass_note %q && printf '\''cut-off\\n'\'' > %q\n' "confirmed PID reuse for ${L##*/}; original tool and launcher ended" "$L.exit"
         return 75 ;;
      *) echo "TOOL UNKNOWN: ${L##*/} has no exit file and Windows did not say whether its Node has ended (probe: $probe)."
         echo "TOOL UNKNOWN: make sure by your own means that its test or capture has ended (your own background task has ended, or the PC restarted after it), then call: carcass_cutoff \"$L\" \"how you know\" and start again"
         return 76 ;;
    esac
  done <<EOF
$(_carcass_open_log_paths)
EOF
  if [ "$rc:$probe" = '0:TOOL CLEAR' ]; then return 0; fi
  if [ -n "${CARCASS_OWN_CHECK:-}" ]; then
    if carcass_note "start allowed without the probe, on the operator's own check: $(printf '%s' "$CARCASS_OWN_CHECK" | tr -d '\r\n' | cut -c1-300)"; then
      echo "NOTE: the process probe gave no answer ($probe); going on by your own check, which is now in the journal"
      return 0
    fi
    echo "TOOL UNKNOWN: your own check could not be written into $W/JOURNAL.md, so nothing starts on it. Make the journal writable and call again"
    return 76
  fi
  echo "TOOL UNKNOWN: the process probe gave no answer ($probe), so a desktop tool started without this helper cannot be ruled out."
  echo "TOOL UNKNOWN: make sure by your own means that no test, capture or finish is running on this PC (none of your background tasks, no node.exe that you cannot account for), then put CARCASS_OWN_CHECK=\"how you know\" in front of the same call"
  return 76
}
# One start at a time: held through the supervised run and its exit receipt (or until the order is
# in). The clock never takes the lock away: a lock whose owner is gone is removed by hand.
_carcass_start_lock() {
  mkdir -p "$W" || return 1
  mkdir "$W/start.lock" 2>/dev/null && return 0
  echo "NOT STARTED: $W/start.lock exists: another carcass_gate, carcass_capture or carcass_order is starting or running. Wait for it to end and call again. Only after you have made sure by your own means that its shell and any npm or Node work of it have ended, remove the empty lock with: rmdir \"$W/start.lock\""
  return 75
}
_carcass_start_unlock() { rmdir "$W/start.lock" 2>/dev/null || :; }
# While work/npm-ci-needed.txt exists, the packages of the newest order are not (fully) installed.
_carcass_npm_mark_line() {
  local c
  c="$(head -n 1 "$W/npm-ci-needed.txt" 2>/dev/null | tr -d '\r')"
  if printf '%s' "$c" | grep -Eq '^[0-9a-f]{40}$'; then echo "NOT STARTED: the packages of the newest order are not installed yet; call again: carcass_order $c"
  else echo "NOT STARTED: the packages of the newest order are not installed yet; call carcass_order again with the 40 characters of the newest order"; fi
}
# The verdict of a log: the tool's last GATE: or CAPTURE: verdict line; a late warning below it must
# not hide it. Falls back to the last line when the tool never reached a verdict.
_carcass_verdict() {
  local v
  v="$(tr -d '\r' < "$1" | grep -aE '^(GATE: (PASS|LOOK|FAIL)|CAPTURE: (COMPLETE|INCOMPLETE))( |$)' | tail -n 1)" || :
  [ -n "$v" ] || v="$(tail -n 1 "$1" | tr -d '\r')" || :
  printf '%s\n' "$v" | cut -c1-300
}
# carcass_cutoff LOG "how you know"   only where a helper answered TOOL UNKNOWN. It records that the
# tool of this log has ended without an exit file, so the next start is not held up. It ends nothing.
carcass_cutoff() {
  local log="${1:-}" why="${2:-}" native s=0
  if [ ! -f "$log" ] || [ -z "$why" ]; then echo 'carcass_cutoff: give the log and, in quotes, how you know that its tool has ended'; return 64; fi
  native="$(_carcass_native "$log")" || return 65
  case "$native" in "$W"/logs/gate-*.log|"$W"/logs/capture-*.log) ;; *) echo "carcass_cutoff: $native is not a log of this work folder"; return 65 ;; esac
  if [ -e "$native.exit" ]; then echo "CUTOFF: ${native##*/} already has its exit file"; return 0; fi
  _carcass_log_pid_state "$native" || s=$?
  if [ "$s" = 1 ]; then echo "CUTOFF: REFUSED, the Node of ${native##*/} is still there"; return 75; fi
  printf 'cut-off\n' > "$native.exit" || return 1
  carcass_note "declared cut off by hand: $native ($why)" || :
  echo "CUTOFF: ${native##*/} is closed"
}

# ---------------------------------------------------------------------------------------------------
# carcass_stop LOG   ends one hung test or capture, by the Node PID in the first lines of ITS log.
# Only where the order says so. It checks the PID, the script and the start time before it kills.
# ---------------------------------------------------------------------------------------------------
CARCASS_PS_STOP="$(cat <<'PS'
[uint32]$targetId = 0
if (-not [uint32]::TryParse($env:CARCASS_TOOL_PID,[ref]$targetId) -or $targetId -eq 0) { throw 'Expected one positive Node PID from the tool log' }
$log = Get-Item -LiteralPath $env:CARCASS_TOOL_LOG
if (Test-Path -LiteralPath ($log.FullName + '.exit')) { throw 'This tool already has its exit file; nothing killed' }
$line = $null
foreach ($text in @(Get-Content -LiteralPath $log.FullName -TotalCount 20)) {
  $m = [regex]::Match([string]$text,'^(desktop-gate|capture): nodePid=([0-9]+)$')
  if ($m.Success) { $line = $m; break }
}
if ($null -eq $line -or [uint32]$line.Groups[2].Value -ne $targetId) { throw 'The log does not name this Node PID; nothing killed' }
$toolKind = if ($line.Groups[1].Value -eq 'desktop-gate') { 'gate' } else { 'capture' }
$all = @(Get-CimInstance Win32_Process)
$root = $all | Where-Object { $_.ProcessId -eq $targetId }
if (-not (IsDesktopTool $root) -or $root.CommandLine -notmatch ('[\\/]desktop-' + $toolKind + '\.mjs(?:"|\s|$)')) { throw 'PID is absent or not the tool in this log; nothing killed' }
if ($root.CreationDate -isnot [datetime]) { throw 'The start time of the process cannot be read; nothing killed' }
$offset = ($root.CreationDate.ToUniversalTime() - $log.CreationTimeUtc).TotalSeconds
if ($offset -lt -2 -or $offset -gt 120) { throw 'Log and Node creation times do not match this invocation; nothing killed' }
$seen = @{}; $seen[[uint32]$root.ProcessId] = $root
$todo = [Collections.Generic.Queue[object]]::new(); $todo.Enqueue($root)
while ($todo.Count) {
  $parent = $todo.Dequeue()
  foreach ($p in $all) {
    if ($p.ParentProcessId -eq $parent.ProcessId -and $p.CreationDate -ge $parent.CreationDate -and -not $seen.ContainsKey([uint32]$p.ProcessId)) {
      $seen[[uint32]$p.ProcessId] = $p; $todo.Enqueue($p)
    }
  }
}
$chrome = @($seen.Values | Where-Object { $_.Name -ieq 'chrome.exe' })
'STOP: snapshot nodePid=' + $targetId + ' observedChromePids=' + ($chrome.ProcessId -join ',')
$now = Get-CimInstance Win32_Process -Filter "ProcessId=$targetId"
if (-not (IsDesktopTool $now) -or $now.CreationDate -ne $root.CreationDate) { throw 'Process identity changed; nothing killed' }
& "$env:SystemRoot\System32\taskkill.exe" /PID $targetId /T /F
$rc = $LASTEXITCODE
Start-Sleep -Seconds 2
$current = @(Get-CimInstance Win32_Process)
$left = @($current | Where-Object {
  $seen.ContainsKey([uint32]$_.ProcessId) -and
    $_.CreationDate -eq $seen[[uint32]$_.ProcessId].CreationDate
})
if ($rc -ne 0 -or $left.Count) { "STOP: UNVERIFIED taskkillExit=$rc observedSurvivors=$($left.ProcessId -join ',')"; exit 2 }
"STOP: observed tree gone nodePid=$targetId observedChromeCount=$($chrome.Count) (a child that left the tree earlier is not ruled out)"
PS
)"
carcass_stop() {
  local log="${1:-}" pid native
  [ -f "$log" ] || { echo "STOP: REFUSED, give the log of the hung tool, for instance $W/logs/capture-d3d11-1.log; nothing killed"; return 64; }
  native="$(_carcass_native "$log")" || return 65
  case "$native" in "$W"/logs/gate-*.log|"$W"/logs/capture-*.log) ;; *) echo "STOP: REFUSED, $native is not a log of this work folder; nothing killed"; return 65 ;; esac
  if [ -e "$native.exit" ]; then echo "STOP: REFUSED, ${native##*/} has its exit file, so that tool has ended; nothing killed"; return 65; fi
  pid="$(_carcass_log_pid "$native")"
  [ -n "$pid" ] || { echo "STOP: REFUSED, the log names no Node PID in its first lines; nothing killed"; return 65; }
  carcass_note "forced stop asked for PID $pid of $native" || :
  CARCASS_TOOL_PID="$pid" CARCASS_TOOL_LOG="$native" win "$CARCASS_PS_PROCESS
$CARCASS_PS_STOP"
}

# ---------------------------------------------------------------------------------------------------
# The test. One call is one whole test: a new numbered folder and log, the tool, the exit file.
#   carcass_gate d3d11      (or vulkan)   start it as a background task
# ---------------------------------------------------------------------------------------------------
_carcass_mend_head() {
  local subject
  subject="$(git -C "$F" log -1 --format=%s)" && [[ "$subject" == 'MEND: '* ]] &&
    git -C "$F" rev-parse --verify HEAD
}
_carcass_mend_journal() {
  [ -f "$W/JOURNAL.md" ] && [ ! -L "$W/JOURNAL.md" ] && grep -qF -- " MEND $1: $2" "$W/JOURNAL.md"
}
_carcass_mend_target() {
  local O="$W/mend-capture-target.txt" D="$W/capture-vulkan-3"
  if [ -L "$O" ]; then echo WRONG
  elif [ -f "$O" ] && [ "$(cat -- "$O"; printf x)" = "$1 $D"$'\n'x ]; then echo RIGHT
  elif [ -e "$O" ]; then echo WRONG
  else echo ABSENT; fi
}

# MEND has its own fixed target note. The old Vulkan override is never changed.
carcass_mend() (
  local action="${1:-}" S O="$W/mend-capture-target.txt" D="$W/capture-vulkan-3" target folder rc=0
  S="$(_carcass_mend_head)" || { echo 'MEND: WRONG ORDER'; return 64; }
  case "$action" in check|intent|write|written) ;; *) echo 'MEND: UNKNOWN ACTION'; return 64 ;; esac
  [ ! -e "$CARCASS_HALT" ] && [ ! -L "$CARCASS_HALT" ] || { echo 'MEND: HALT PRESENT'; return 1; }
  if [ "$action" != check ]; then
    _carcass_start_lock || return $?
    trap '_carcass_start_unlock' EXIT
    _carcass_free_to_start || return $?
    [ "$(_carcass_mend_head)" = "$S" ] && [ ! -e "$CARCASS_HALT" ] && [ ! -L "$CARCASS_HALT" ] || return 1
  fi
  target="$(_carcass_mend_target "$S")"
  if [ -L "$D" ]; then folder=LINK
  elif [ -d "$D" ]; then folder=PRESENT
  elif [ -e "$D" ]; then folder=WRONG
  else folder=ABSENT; fi
  case "$action" in
    check)
      printf 'COMMIT: %s\nTARGET: %s\nFOLDER: %s\n' "$S" "$target" "$folder"
      if [ -f "$W/JOURNAL.md" ] && [ ! -L "$W/JOURNAL.md" ]; then
        grep -F -e "order $S brought in" -e " MEND $S: " -e "folder $D," "$W/JOURNAL.md" | sed 's/^/JOURNAL: /' || :
      fi
      if [ -f "$W/mend-gate-start-$S.txt" ] && [ ! -L "$W/mend-gate-start-$S.txt" ]; then
        printf 'GATE NUMBER: '; cat -- "$W/mend-gate-start-$S.txt"
      fi
      echo 'MEND-check: END'
      ;;
    intent)
      [ "$target:$folder" = ABSENT:ABSENT ] && ! _carcass_mend_journal "$S" 'target ' &&
        [ -f "$W/JOURNAL.md" ] && [ ! -L "$W/JOURNAL.md" ] &&
        carcass_note "MEND $S: target intended, $O names $D" && echo 'INTENT: WRITTEN' || rc=1
      ;;
    write)
      [ "$target:$folder" = ABSENT:ABSENT ] &&
        _carcass_mend_journal "$S" 'target intended, ' && ! _carcass_mend_journal "$S" 'target written, ' &&
        ( set -o noclobber; printf '%s %s\n' "$S" "$D" > "$O" ) && echo 'TARGET: WRITTEN' || rc=1
      ;;
    written)
      [ "$target:$folder" = RIGHT:ABSENT ] &&
        _carcass_mend_journal "$S" 'target intended, ' && ! _carcass_mend_journal "$S" 'target written, ' &&
        carcass_note "MEND $S: target written, $O names $D" && echo 'WRITTEN: RECORDED' || rc=1
      ;;
  esac
  [ "$rc" = 0 ] || echo 'MEND: TARGET STEP REFUSED'
  return "$rc"
)

carcass_gate() {
  local B="${1:-}" mode="${2:-}" S n=1 G L x last
  local args=()
  case "$B" in d3d11|vulkan) ;; *) echo "carcass_gate: say d3d11 or vulkan"; return 64 ;; esac
  case "$mode" in ''|mend) ;; *) echo 'carcass_gate: unknown mode'; return 64 ;; esac
  _carcass_start_lock || return $?
  x=0; _carcass_free_to_start || x=$?
  [ "$x" = 0 ] || { _carcass_start_unlock; return "$x"; }
  [ ! -e "$W/npm-ci-needed.txt" ] || { _carcass_npm_mark_line; _carcass_start_unlock; return 74; }
  mkdir -p "$W/logs" || { _carcass_start_unlock; return 1; }
  while [ -e "$W/gate-$B-$n" ] || [ -e "$W/logs/gate-$B-$n.log" ]; do n=$((n + 1)); done
  G="$W/gate-$B-$n"; L="$W/logs/gate-$B-$n.log"
  S="$(_carcass_mend_head)" || S=
  if [ "$mode" = mend ]; then
    if [ -z "$S" ] || [ "$B" != vulkan ] || [ -e "$CARCASS_HALT" ] || [ -L "$CARCASS_HALT" ] ||
      ! _carcass_mend_journal "$S" 'manifest check passed, ' ||
      ! ( set -o noclobber; printf '%s\n' "$n" > "$W/mend-gate-start-$S.txt" ); then
      echo 'NOT STARTED: MEND gate needs its manifest, no HALT and no earlier attempt'; _carcass_start_unlock; return 67
    fi
    args+=(--mend)
  elif [ -n "$S" ]; then echo 'NOT STARTED: use the MEND Vulkan gate'; _carcass_start_unlock; return 67
  fi
  # A new test puts the older one in doubt: only the newest finished test can allow the capture.
  if [ -e "$W/authorizing-gate.txt" ]; then
    mv -f "$W/authorizing-gate.txt" "$W/authorizing-gate.withdrawn.txt" || {
      echo "NOT STARTED: the permission of the older test could not be withdrawn; rename $W/authorizing-gate.txt by hand to authorizing-gate.withdrawn.txt and call again"; _carcass_start_unlock; return 77; }
  fi
  : > "$L" || { _carcass_start_unlock; return 1; }
  carcass_note "test $B $n starts, folder $G, log $L" || :
  echo "carcass_gate: test $B number $n, log $L"
  x=0
  ( cd "$F" && node tools/desktop-gate.mjs --backend "$B" --out "$G" --order-check "${args[@]}" ) > "$L" 2>&1 || x=$?
  last="$(_carcass_verdict "$L")" || :
  case "$x:$last" in
    "0:GATE: PASS "*|"2:GATE: LOOK "*" capture=allowed "*)
      if [ -s "$G/report.json" ]; then printf '%s\n' "$G" > "$W/authorizing-gate.txt" || echo "NOTE: could not write $W/authorizing-gate.txt; the capture stays not allowed" >&2
      else echo "NOTE: $G/report.json is missing; the capture stays not allowed" >&2; fi ;;
  esac
  printf '%s\n' "$x" > "$L.exit" || echo "NOTE: could not write $L.exit" >&2
  _carcass_start_unlock
  carcass_note "test $B $n ended, exit $x: $last" || :
  if [ "$(head -n 1 "$W/authorizing-gate.txt" 2>/dev/null | tr -d '\r')" = "$G" ]; then echo "PERMISSION: recorded for $G (carcass_capture checks it again)"; else echo "PERMISSION: none from this test"; fi
  echo "$last"
  return "$x"
}

# ---------------------------------------------------------------------------------------------------
# The capture. One call is one run of the capture tool into the fixed folder of its backend. Starting
# it again after a stop goes on behind the last proven piece. It refuses unless a test allowed it.
#   carcass_capture         start it as a background task
# ---------------------------------------------------------------------------------------------------
carcass_capture() {
  local G B D L n=1 x last mode="${1:-}" gateNumber="${2:-}" S GL
  local args=()
  case "$mode" in ''|mend) ;; *) echo 'carcass_capture: unknown mode'; return 64 ;; esac
  _carcass_start_lock || return $?
  x=0; _carcass_free_to_start || x=$?
  [ "$x" = 0 ] || { _carcass_start_unlock; return "$x"; }
  [ ! -e "$W/npm-ci-needed.txt" ] || { _carcass_npm_mark_line; _carcass_start_unlock; return 74; }
  # The permission is read only now, with the lock held: no test can replace it in between.
  [ -s "$W/authorizing-gate.txt" ] || { echo "NOT STARTED: no test has allowed the capture (there is no $W/authorizing-gate.txt)"; _carcass_start_unlock; return 65; }
  G="$(head -n 1 "$W/authorizing-gate.txt" | tr -d '\r')" || { echo "NOT STARTED: $W/authorizing-gate.txt cannot be read"; _carcass_start_unlock; return 66; }
  [ -s "$G/report.json" ] || { echo "NOT STARTED: $G/report.json is missing"; _carcass_start_unlock; return 66; }
  B="${G##*/gate-}"; B="${B%-*}"
  case "$B" in d3d11|vulkan) ;; *) echo "NOT STARTED: cannot read the backend from $G"; _carcass_start_unlock; return 67 ;; esac
  D="$W/capture-$B"
  S="$(_carcass_mend_head)" || S=
  if [ "$mode" = mend ]; then
    D="$W/capture-vulkan-3"
    GL="$W/logs/gate-vulkan-$gateNumber.log"
    if [ -z "$S" ] || [ "$B" != vulkan ] || [[ ! "$gateNumber" =~ ^[1-9][0-9]*$ ]] ||
      [ "$G" != "$W/gate-vulkan-$gateNumber" ] || [ -L "$W/mend-gate-start-$S.txt" ] ||
      [ "$(cat -- "$W/mend-gate-start-$S.txt" 2>/dev/null)" != "$gateNumber" ] ||
      [ -e "$CARCASS_HALT" ] || [ -L "$CARCASS_HALT" ] || [ -L "$D" ] ||
      [ "$(_carcass_mend_target "$S")" != RIGHT ] || ! _carcass_mend_journal "$S" 'target intended, ' ||
      ! _carcass_mend_journal "$S" 'target written, ' ||
      { [ -e "$D" ] && { [ ! -d "$D" ] || [ ! -f "$W/JOURNAL.md" ] ||
        ! grep -qF -- "starts, test $G, folder $D," "$W/JOURNAL.md"; }; }; then
      echo 'NOT STARTED: MEND gate, target or journal does not match'; _carcass_start_unlock; return 67
    fi
    case "$(tr -d '\r\n' < "$GL.exit"):$(_carcass_verdict "$GL")" in
      '0:GATE: PASS '*|'2:GATE: LOOK '*' capture=allowed '*) ;;
      *) echo 'NOT STARTED: MEND gate has no matching completed authorization'; _carcass_start_unlock; return 67 ;;
    esac
    args+=(--mend)
  elif [ -n "$S" ]; then echo 'NOT STARTED: use the fixed MEND capture'; _carcass_start_unlock; return 67
  elif [ -s "$W/capture-dir-$B.txt" ]; then
    D="$(sed -n '1{s/\r$//;p;q;}' "$W/capture-dir-$B.txt")" && [ -n "$D" ] || {
      echo "NOT STARTED: cannot read the capture directory override"; _carcass_start_unlock; return 67; }
    # Check the spelling before cygpath can normalize away a forbidden component.
    case "${D//\\//}" in */../*|*/..|*/./*) D=bad ;;
      *) D="$(_carcass_native "$D")" || {
        echo "NOT STARTED: cannot read the capture directory override"; _carcass_start_unlock; return 67; } ;;
    esac
  fi
  case "$D" in */../*|*/..|*/./*) D=bad ;; esac
  case "$D" in "$W"/capture-?*) ;; *) echo "NOT STARTED: $W/capture-dir-$B.txt must name a folder in $W whose name starts with capture-"; _carcass_start_unlock; return 67 ;; esac
  mkdir -p "$W/logs" || { _carcass_start_unlock; return 1; }
  while [ -e "$W/logs/capture-$B-$n.log" ]; do n=$((n + 1)); done
  L="$W/logs/capture-$B-$n.log"
  { printf '%s\n' "$D" > "$W/capture-dir.txt" && printf '%s\n' "$L" > "$W/capture-log.txt" && printf '%s\n' "$B" > "$W/capture-backend.txt"; } || {
    echo "NOT STARTED: could not write capture-dir.txt, capture-log.txt and capture-backend.txt in $W"; _carcass_start_unlock; return 1; }
  : > "$L" || { _carcass_start_unlock; return 1; }
  if ! carcass_note "capture $B run $n starts, test $G, folder $D, log $L" && [ "$mode" = mend ]; then
    printf '1\n' > "$L.exit"; echo 'NOT STARTED: MEND start could not be recorded'; _carcass_start_unlock; return 1
  fi
  echo "carcass_capture: capture $B run $n, folder $D, log $L"
  x=0
  ( cd "$F" && node tools/desktop-capture.mjs --gate "$G/report.json" --dir "$D" --order-check "${args[@]}" ) > "$L" 2>&1 || x=$?
  last="$(_carcass_verdict "$L")" || :
  printf '%s\n' "$x" > "$L.exit" || echo "NOTE: could not write $L.exit" >&2
  _carcass_start_unlock
  carcass_note "capture $B run $n ended, exit $x: $last" || :
  echo "$last"
  return "$x"
}

# The review worker owns the same start lock until both the encode and its private release end.
carcass_mend_review() (
  local N="${1:-}" S D="$W/capture-vulkan-3" CL L x=0
  [[ "$N" =~ ^[1-9][0-9]*$ ]] || { echo 'MEND: name the proven Vulkan gate number'; return 64; }
  _carcass_start_lock || return $?
  trap '_carcass_start_unlock' EXIT
  _carcass_free_to_start || return $?
  S="$(_carcass_mend_head)" || return 67
  L="$W/logs/mend-review-$S.log"
  CL="$(head -n 1 "$W/capture-log.txt" | tr -d '\r')" || return 67
  if [ -e "$CARCASS_HALT" ] || [ -L "$CARCASS_HALT" ] || [ -L "$D" ] ||
    [ "$(_carcass_mend_target "$S")" != RIGHT ] || ! _carcass_mend_journal "$S" 'C4 pushed, ' ||
    [ "$(head -n 1 "$W/authorizing-gate.txt" | tr -d '\r')" != "$W/gate-vulkan-$N" ] ||
    [ "$(head -n 1 "$W/capture-dir.txt" | tr -d '\r')" != "$D" ] ||
    [ -e "$L.exit" ] || [ -L "$L.exit" ] || [ ! -f "$CL" ] ||
    [ "$(tr -d '\r\n' < "$CL.exit")" != 0 ] ||
    [[ "$(_carcass_verdict "$CL")" != 'CAPTURE: COMPLETE '*' list=mend' ]] ||
    ! ( set -o noclobber; : > "$L" ); then
    echo 'NOT STARTED: MEND review needs the completed reported capture, no HALT and no earlier review attempt'
    return 67
  fi
  if ! carcass_note "MEND $S: review starts, gate $N, log $L"; then
    printf '1\n' > "$L.exit"; echo 'MEND: review start could not be recorded'; return 1
  fi
  echo "MEND: review log $L"
  ( cd "$F" && node tools/desktop-mend-review.mjs "$N" "$S" ) > "$L" 2>&1 || x=$?
  printf '%s\n' "$x" > "$L.exit" || { echo 'MEND: review exit could not be recorded'; return 1; }
  carcass_note "MEND $S: review ended, exit $x: $(tail -n 1 "$L" | tr -d '\r')" || return 1
  tail -n 1 "$L"
  return "$x"
)

# Shares the finished review copy 2 in two byte parts. It draws, tests and encodes nothing, and it
# owns the start lock until the cut, its proof and the private release end.
carcass_review_parts() (
  local S L x=0
  _carcass_start_lock || return $?
  trap '_carcass_start_unlock' EXIT
  _carcass_free_to_start || return $?
  S="$(_carcass_mend_head)" || return 67
  L="$W/logs/review-parts-$S.log"
  if [ -e "$CARCASS_HALT" ] || [ -L "$CARCASS_HALT" ] || [ -e "$L.exit" ] || [ -L "$L.exit" ] ||
    ! ( set -o noclobber; : > "$L" ); then
    echo 'NOT STARTED: review parts need no HALT and no earlier parts attempt under this order'
    return 67
  fi
  if ! carcass_note "MEND $S: review parts start, log $L"; then
    printf '1\n' > "$L.exit"; echo 'MEND: review parts start could not be recorded'; return 1
  fi
  echo "MEND: review parts log $L"
  ( cd "$F" && node tools/desktop-review-parts.mjs "$S" ) > "$L" 2>&1 || x=$?
  printf '%s\n' "$x" > "$L.exit" || { echo 'MEND: review parts exit could not be recorded'; return 1; }
  carcass_note "MEND $S: review parts ended, exit $x: $(tail -n 1 "$L" | tr -d '\r')" || return 1
  tail -n 1 "$L"
  return "$x"
)

# ---------------------------------------------------------------------------------------------------
# carcass_state   what is true right now, read from the disk. Safe at any time; it changes nothing.
# carcass_round   one round of the watch: waits up to 7 minutes for an order, then prints the state,
#                 then the ORDER: or WAIT: line once more as the last line.
# ---------------------------------------------------------------------------------------------------
carcass_state() {
  local L D quiet limit probe rc=0 tail1
  echo "STATE: $(date '+%Y-%m-%d %H:%M:%S %z') film at $(git -C "$F" log -1 --format='%h %s' 2>/dev/null | cut -c1-90)"
  probe="$(carcass_clear 2>&1)" || rc=$?
  probe="$(printf '%s\n' "$probe" | tr -d '\r' | tail -n 1 | cut -c1-300)"
  case "$rc:$probe" in '0:TOOL CLEAR'|'1:TOOL BUSY nodePids='*) ;; *) probe="NO ANSWER (exit $rc): $probe" ;; esac
  echo "STATE: probe: $probe"
  if [ -e "$CARCASS_HALT" ]; then echo "STATE: the HALT marker is present"; else echo "STATE: no HALT marker"; fi
  if [ -s "$W/authorizing-gate.txt" ]; then echo "STATE: newest test that allowed the capture: $(head -n 1 "$W/authorizing-gate.txt" | tr -d '\r') (carcass_capture checks it again; a newer order, a newer test or the HALT marker comes first)"
  else echo "STATE: no test has allowed the capture"; fi
  ls -t "$W"/logs/*.log 2>/dev/null | head -n 4 | while IFS= read -r L; do
    if [ -e "$L.exit" ]; then echo "STATE: ${L##*/} ended, exit $(tr -d '\r\n' < "$L.exit"): $(_carcass_verdict "$L")"; fi
  done || :
  _carcass_open_logs | while read -r quiet limit L; do
    [ -n "$L" ] || continue
    tail1="$(tail -n 1 "$L" | tr -d '\r' | cut -c1-300)"
    case "$probe" in
      'TOOL CLEAR')
        if [ "$quiet" -lt 90 ]; then echo "STATE: ${L##*/} has no exit file and changed $quiet s ago: STARTING, look again in two minutes: $tail1"
        else echo "STATE: ${L##*/} has no exit file and no tool runs: CUT OFF, start it again as the order says: $tail1"; fi ;;
      'TOOL BUSY'*)
        if [ "$quiet" -lt "$limit" ]; then echo "STATE: ${L##*/} RUNNING, quiet for $quiet s of $limit s allowed: $tail1"
        else echo "STATE: ${L##*/} QUIET PAST ITS LIMIT ($quiet s, limit $limit s): $tail1"; fi ;;
      *) echo "STATE: ${L##*/} has no exit file, RUNNING OR CUT OFF (the probe gave no answer), quiet for $quiet s of $limit s allowed: $tail1" ;;
    esac
  done || :
  if [ -s "$W/capture-dir.txt" ]; then
    D="$(head -n 1 "$W/capture-dir.txt" | tr -d '\r')"
    echo "STATE: $( ( cd "$F" && node tools/desktop-capture.mjs --dir "$D" --progress ) 2>&1 | tr -d '\r' | tail -n 1 | cut -c1-300)"
  fi
  return 0
}
carcass_round() {
  local out
  out="$( ( cd "$F" && node tools/desktop-wait.mjs --minutes 7 ) 2>&1 | tr -d '\r')" || :
  printf '%s\n' "$out"
  carcass_state || :
  printf '%s\n' "$out" | tail -n 1
}

# ---------------------------------------------------------------------------------------------------
# carcass_order HASH   brings one order in, as S8 says: only with no tool running and a clean clone.
# ---------------------------------------------------------------------------------------------------
carcass_order() {
  local c="${1:-}"
  printf '%s' "$c" | grep -Eq '^[0-9a-f]{40}$' || { echo "carcass_order: give the 40 characters of the ORDER: line"; return 64; }
  local x=0
  _carcass_start_lock || { x=$?; echo "ORDER: NOT BROUGHT IN, another start is under way (the line above says what to do)"; return "$x"; }
  _carcass_free_to_start || x=$?
  if [ "$x" != 0 ]; then _carcass_start_unlock; echo "ORDER: NOT BROUGHT IN, a desktop tool is running or cannot be ruled out"; return "$x"; fi
  ( cd "$F" || exit 1
    status="$(git status --short)" || { echo "ORDER: NOT BROUGHT IN, the state of the film's clone cannot be read"; exit 70; }
    if [ -n "$status" ]; then echo "ORDER: NOT BROUGHT IN, files of the film's clone have changed:"; printf '%s\n' "$status"; exit 70; fi
    old="$(git rev-parse HEAD)" || exit 71
    git cat-file -e "$c^{commit}" 2>/dev/null || { echo "ORDER: NOT BROUGHT IN, this clone does not hold $c (run carcass_round once and try again)"; exit 72; }
    # The mark is written before HEAD moves and stays until npm ci has succeeded, so a failed or
    # interrupted install runs again with the next call.
    changed="$(git diff --name-only "$old" "$c" -- package-lock.json package.json)" || { echo "ORDER: NOT BROUGHT IN, the two commits cannot be compared"; exit 73; }
    if [ -n "$changed" ]; then printf '%s\n' "$c" > "$W/npm-ci-needed.txt" || { echo "ORDER: NOT BROUGHT IN, could not write $W/npm-ci-needed.txt"; exit 73; }; fi
    git -c advice.detachedHead=false checkout -q -B main "$c" || { echo "ORDER: NOT BROUGHT IN, the checkout failed"; exit 73; }
    if [ -e "$W/npm-ci-needed.txt" ]; then
      echo "ORDER: the packages changed, running npm ci"
      npm ci || { echo "ORDER: npm ci failed; start nothing, call carcass_order with the same characters again"; exit 74; }
      rm -f "$W/npm-ci-needed.txt" || exit 74
    fi
    node tools/desktop-identity.mjs || exit $?
    git log -1 --format='ORDER: BROUGHT IN %H %s' ) || { x=$?; _carcass_start_unlock; return "$x"; }
  _carcass_start_unlock
  carcass_note "order $c brought in: $(git -C "$F" log -1 --format=%s | cut -c1-120)" || :
}

# ---------------------------------------------------------------------------------------------------
# Reports. Everything goes to the branch local-render-report from the report clone, never from the
# film's clone, and never a film or sound file.
#   carcass_report gate d3d11 1     the evidence of one test (its pack, log and exit code)
#   carcass_report capture          the receipts and the cut pictures of the capture so far, never its pieces
#   carcass_report progress         one line of progress, appended to progress.md
#   carcass_report note "text"      one line for the Builder, appended to notes.md
#   carcass_report push "message"   commits and pushes what you put into the report folder yourself
#                                   (text, JSON and pictures only: .md .txt .json .log .jpg .jpeg .png)
# ---------------------------------------------------------------------------------------------------
# Reads paths (NUL-separated, from the root of the report clone) and refuses the first that is not a
# report file: outside the report folder, or not text, JSON or a picture by its name.
_carcass_report_path_ok() {
  case "$1" in
    "$CARCASS_REPORT_DIR"/*) ;;
    *) printf 'REPORT: REFUSED, a file outside %s would go out: %s\n' "$CARCASS_REPORT_DIR" "$1"; return 68 ;;
  esac
  case "$1" in
    *.md|*.txt|*.json|*.log|*.jpg|*.jpeg|*.png) ;;
    *) printf 'REPORT: REFUSED, a report holds only .md .txt .json .log .jpg .jpeg .png files, not: %s\n' "$1"; return 68 ;;
  esac
  return 0
}
_carcass_report_paths_ok() {
  local p
  while IFS= read -r -d '' p; do
    [ -n "$p" ] || continue
    _carcass_report_path_ok "$p" || return 68
  done
  return 0
}
# Reads "git diff --raw -z" records and refuses the first entry that is not a plain report file by
# its DATA: a link, a submodule, a blob over 45 MB, a .jpg or .png that is not one, text that is not
# clean UTF-8, JSON that does not parse. This catches a wrong file under a right name, in the index
# and in every queued commit; it does not claim to catch bytes hidden on purpose inside a picture.
_carcass_report_delta_ok() (
  # In a subshell of its own: the list is written through descriptor 3, which ends with it.
  rc=0
  list="$(mktemp .git/carcass-delta.XXXXXX)" || { echo 'REPORT: REFUSED, cannot create private delta list'; exit 68; }
  trap 'rm -f -- "$list"' EXIT
  exec 3> "$list" || { echo 'REPORT: REFUSED, the list of changed files could not be written'; exit 68; }
  # The loop below starts no program: on Windows every start costs a tenth of a second or more, and
  # a capture report holds hundreds of pictures. It writes "oid NUL path NUL" for one Node to read.
  while IFS= read -r -d '' meta; do
    IFS= read -r -d '' p || { echo 'REPORT: REFUSED, the list of changed files could not be read'; exit 68; }
    _carcass_report_path_ok "$p" || exit 68
    mode="${meta#* }"; mode="${mode%% *}"
    oid="${meta#* * * }"; oid="${oid%% *}"
    [ "$mode" != 000000 ] || continue
    if [ "$mode" != 100644 ] && [ "$mode" != 100755 ]; then printf 'REPORT: REFUSED, not a plain file (mode %s): %s\n' "$mode" "$p"; exit 68; fi
    [[ "$oid" =~ ^[0-9a-f]{40}$ ]] || { printf 'REPORT: REFUSED, cannot read the data of: %s\n' "$p"; exit 68; }
    printf '%s\0%s\0' "$oid" "$p" >&3 || { echo 'REPORT: REFUSED, the list of changed files could not be written'; exit 68; }
  done
  exec 3>&-
  if [ ! -s "$list" ]; then rm -f "$list"; exit 0; fi
  # One Node reads the sizes of all the files with one "git cat-file --batch-check" and then their
  # data with one "git cat-file --batch" for every 16 files.
  out="$(MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' node --input-type=commonjs -e '
    const fs = require("fs"), { spawnSync } = require("child_process");
    const f = fs.readFileSync(process.argv[1], "utf8").split("\0"); f.pop();
    const todo = []; for (let i = 0; i + 1 < f.length; i += 2) todo.push({ oid: f[i], path: f[i + 1] });
    const refuse = (why, p) => { console.log(`REPORT: REFUSED, ${why}: ${p}`); process.exit(1); };
    const git = (args, list, max) => spawnSync("git", args, { input: list.map((e) => e.oid).join("\n") + "\n", maxBuffer: max, stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
    const head = (text) => String(text).replace(/\r$/, "").split(" ");
    const okData = (k, b) => {
      try {
        if (/\.jpe?g$/.test(k)) return b.length > 4 && b.subarray(0, 3).toString("hex") === "ffd8ff" && b.subarray(-2).toString("hex") === "ffd9";
        if (/\.png$/.test(k)) return b.length > 20 && b.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" && b.subarray(-12).toString("hex") === "0000000049454e44ae426082";
        const s = new TextDecoder("utf-8", { fatal: true }).decode(b);
        if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(s)) return false;
        if (/\.json$/.test(k)) JSON.parse(s);
        return true;
      } catch { return false; }
    };
    const sizes = git(["cat-file", "--batch-check"], todo, 1048576 + todo.length * 256);
    if (sizes.status !== 0 || !sizes.stdout) refuse("cannot read the data of", todo[0].path);
    const lines = sizes.stdout.toString("latin1").split("\n");
    todo.forEach((e, i) => {
      const h = head(lines[i] ?? "");
      if (h[0] !== e.oid || h[1] !== "blob" || !/^[0-9]+$/.test(h[2] ?? "")) refuse("cannot read the data of", e.path);
      e.size = Number(h[2]);
      if (e.size > 45000000) refuse("over 45 MB", e.path);
    });
    for (let at = 0; at < todo.length; at += 16) {
      const group = todo.slice(at, at + 16);
      const r = git(["cat-file", "--batch"], group, 16 * 45000000 + 65536);
      if (r.status !== 0 || !r.stdout) refuse("cannot read the data of", group[0].path);
      let pos = 0;
      for (const e of group) {
        const nl = r.stdout.indexOf(10, pos);
        const h = nl < 0 ? [] : head(r.stdout.subarray(pos, nl).toString("latin1"));
        if (h[0] !== e.oid || h[1] !== "blob" || Number(h[2]) !== e.size) refuse("cannot read the data of", e.path);
        const b = r.stdout.subarray(nl + 1, nl + 1 + e.size);
        if (b.length !== e.size) refuse("cannot read the data of", e.path);
        pos = nl + 1 + e.size + 1;
        if (!okData(e.path.toLowerCase(), b)) refuse("the data is not what the name says (a picture, clean text or JSON)", e.path);
      }
    }
  ' "$list" </dev/null 2>&1)" || rc=68
  rm -f "$list"
  if [ "$rc" != 0 ]; then
    [ -z "$out" ] || printf '%s\n' "$out" | tail -n 4
    case "$out" in *'REPORT: REFUSED, '*) ;; *) echo 'REPORT: REFUSED, the check of the data could not run (Node gave no verdict), so nothing goes out' ;; esac
  fi
  exit "$rc"
)
# Copies a log or a note into the report as clean text: bytes that are not UTF-8 become the Unicode
# replacement sign and control characters become "?", so a stray byte cannot hold up a report. The
# copy says so in its first line; the original stays where it is. With the same file as source and
# destination it mends that file in place, without a first line, and leaves a clean file untouched.
#   _carcass_text_copy SOURCE DEST [last N lines]
_carcass_text_copy() {
  MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' node --input-type=commonjs -e '
    const fs = require("fs");
    const [src, dest, n] = process.argv.slice(1);
    const raw = fs.readFileSync(src);
    let s = raw.toString("utf8").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "?");
    if (src === dest) { if (!Buffer.from(s, "utf8").equals(raw)) fs.writeFileSync(dest, s); process.exit(0); }
    if (n) { const l = s.split("\n"); s = l.slice(Math.max(0, l.length - Number(n) - 1)).join("\n"); }
    fs.writeFileSync(dest, "(copy for the report as clean text" + (n ? ", last " + n + " lines" : "") + "; the original stays on the PC: " + src + ")\n" + s);
  ' "$1" "$2" "${3:-}" </dev/null
}
_carcass_report_push() {
  local message try bad oid err= queued candidate
  # The title of the commit is one line of plain ASCII: a colour code or a stray byte in a note or
  # in a tool's last line must not reach the terminal or the history.
  message="$(printf '%s' "$1" | tr '\r\n' '  ' | LC_ALL=C tr -c ' -~' '?' | cut -c1-240)"
  [ -n "$message" ] || message='report'
  [ -d "$R/.git" ] || { echo "REPORT: NOT PUSHED, there is no report clone at $R (S7 makes it)"; return 69; }
  ( set -o pipefail; cd "$R" || exit 1
    export GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never GIT_ASKPASS= GH_PROMPT_DISABLED=1
    # Never remove Git's lock on a timer, or try to abort a rebase while it is present.
    if [ -e .git/index.lock ]; then
      echo "REPORT: NOT PUSHED, $R/.git/index.lock is present. Wait for the report clone's Git command to end, then retry. Only if you independently confirm the owning Git command and any of its children have ended, remove that stale lock with: rm -- \"$R/.git/index.lock\" (exit 79: this does not clear by itself)"
      exit 79
    fi
    # A call that was cut off in the middle of a rebase must not poison this one.
    if [ -d .git/rebase-merge ] || [ -d .git/rebase-apply ]; then git rebase --abort 2>/dev/null || :; fi
    if [ -d .git/rebase-merge ] || [ -d .git/rebase-apply ]; then echo "REPORT: NOT PUSHED, an earlier report left a rebase in the report clone that git rebase --abort could not undo (exit 79: this does not clear by itself); look at: git -C \"$R\" status"; exit 79; fi
    if [ "$(git symbolic-ref --quiet --short HEAD)" != local-render-report ]; then echo "REPORT: REFUSED, the report clone is not on the branch local-render-report"; exit 69; fi
    bad="$(/usr/bin/find "$CARCASS_REPORT_DIR" \( -type l -o \( -type f -size +45000000c \) \) -print | head -n 5)" || { echo "REPORT: REFUSED, the report folder could not be read through"; exit 68; }
    if [ -n "$bad" ]; then echo "REPORT: REFUSED, a link or a file over 45 MB is in the report folder; take it out and call again:"; printf '%s\n' "$bad"; exit 68; fi
    # Only the report folder is ever added. Anything else that sits staged in this clone is refused
    # below by its path; it is not silently taken out of the index.
    git ls-files -z --cached --others --exclude-standard -- "$CARCASS_REPORT_DIR" | _carcass_report_paths_ok || exit 68
    git add -- "$CARCASS_REPORT_DIR" || exit 1
    git diff --cached --raw --no-abbrev --no-renames -z | _carcass_report_delta_ok || exit 68
    if git diff --cached --quiet; then echo "REPORT: nothing new to commit"
    elif git config user.email >/dev/null 2>&1 && git config user.name >/dev/null 2>&1; then git commit -q -m "$message" -m 'Co-authored-by: Perplexity <noreply@perplexity.ai>' || exit 1
    else git -c user.name=local -c user.email=local@render.invalid commit -q -m "$message" -m 'Co-authored-by: Perplexity <noreply@perplexity.ai>' || exit 1; fi
    for try in 1 2 3; do
      # Nothing but report files may leave this PC: every commit the push would carry is checked.
      err="$(_carcass_limit 120 git -c http.lowSpeedLimit=1 -c http.lowSpeedTime=30 fetch -q origin local-render-report </dev/null 2>&1)" \
        || { printf '%s\n' "$err" | tail -n 2; echo "REPORT: NOT PUSHED, the fetch from GitHub failed (no network, or the sign-in was refused); it stays in the report clone and goes out with the next report"; exit 3; }
      candidate="$(git rev-parse --verify 'HEAD^{commit}')" || { echo "REPORT: NOT PUSHED, the report clone has no commit to send"; exit 68; }
      queued="$(git rev-list "FETCH_HEAD..$candidate")" || { echo "REPORT: NOT PUSHED, the queued commits cannot be listed"; exit 68; }
      for oid in $queued; do
        git diff-tree --root --no-commit-id --raw --no-abbrev --no-renames -r -m -z "$oid" | _carcass_report_delta_ok \
          || { echo "REPORT: REFUSED, that file is in a commit that already waits in the report clone ($(printf '%s' "$oid" | cut -c1-12)), which a new commit cannot mend. Undo the waiting commits (this keeps every file): git -C \"$R\" reset --soft origin/local-render-report   then take the file out of the report folder if it is still there, and call again"; exit 68; }
      done
      if err="$(_carcass_limit 300 git -c push.followTags=false -c push.recurseSubmodules=no -c http.lowSpeedLimit=1 -c http.lowSpeedTime=30 push -q origin "$candidate:refs/heads/local-render-report" </dev/null 2>&1)"; then
        echo "REPORT: PUSHED $(printf '%s' "$candidate" | cut -c1-12) $(printf '%s' "$message" | cut -c1-240)"; exit 0; fi
      if [ "$try" -lt 3 ]; then
        _carcass_limit 180 git -c http.lowSpeedLimit=1 -c http.lowSpeedTime=30 pull -q --rebase origin local-render-report </dev/null || git rebase --abort 2>/dev/null || :
        sleep 5
      fi
    done
    printf '%s\n' "$err" | tail -n 4
    echo "REPORT: NOT PUSHED, it stays in the report clone and goes out with the next report"; exit 3 )
}
carcass_report() {
  local kind="${1:-}" B n G L D dest k=1 X="$R/$CARCASS_REPORT_DIR"
  [ -d "$R/.git" ] || { echo "REPORT: NOT PUSHED, there is no report clone at $R (S7 makes it)"; return 69; }
  mkdir -p "$X" || return 1
  case "$kind" in
    gate)
      B="${2:-}"; n="${3:-}"
      case "$B" in d3d11|vulkan) ;; *) echo "carcass_report: say for instance: carcass_report gate d3d11 1"; return 64 ;; esac
      case "$n" in ''|0*|*[!0-9]*) echo "carcass_report: say for instance: carcass_report gate d3d11 1"; return 64 ;; esac
      G="$W/gate-$B-$n"; L="$W/logs/gate-$B-$n.log"
      [ -e "$L" ] || { echo "carcass_report: there is no $L"; return 64; }
      dest="$X/gate-$B-$n"; mkdir -p "$dest" || return 1
      if [ -d "$G/pack" ]; then cp -r "$G/pack/." "$dest/" || return 1
        if [ -f "$dest/REPORT.md" ]; then _carcass_text_copy "$dest/REPORT.md" "$dest/REPORT.md" || :; fi
      elif [ -s "$G/report.json" ]; then cp "$G/report.json" "$dest/report.json" || return 1; fi
      _carcass_text_copy "$L" "$dest/gate.log.txt" || return 1
      if [ -e "$L.exit" ]; then cp "$L.exit" "$dest/gate.exit.txt" || return 1; fi
      if [ -f "$W/JOURNAL.md" ]; then _carcass_text_copy "$W/JOURNAL.md" "$X/JOURNAL.md" || :; fi
      _carcass_report_push "Test $B $n: $(_carcass_verdict "$L" | cut -c1-200)"
      ;;
    capture)
      [ -s "$W/capture-dir.txt" ] || { echo "carcass_report: no capture has been started"; return 64; }
      D="$(head -n 1 "$W/capture-dir.txt" | tr -d '\r')"
      B="$(head -n 1 "$W/capture-backend.txt" 2>/dev/null | tr -d '\r')"; [ -n "$B" ] || B="${D##*/capture-}"
      case "$B" in d3d11|vulkan) ;; *) echo "carcass_report: cannot tell the backend of $D"; return 64 ;; esac
      L="$(head -n 1 "$W/capture-log.txt" 2>/dev/null | tr -d '\r')"
      [ -f "$L" ] || L="$(ls -t "$W"/logs/capture-"$B"-*.log 2>/dev/null | head -n 1)"
      while [ -e "$X/capture-$B-report-$k" ]; do k=$((k + 1)); done
      dest="$X/capture-$B-report-$k"; mkdir -p "$dest" || return 1
      for G in capture-run.json inventory.json progress.json failed.json capture-report.json chunks.log; do
        if [ -e "$D/$G" ]; then
          case "$G" in *.log) _carcass_text_copy "$D/$G" "$dest/$G" || return 1 ;; *) cp "$D/$G" "$dest/$G" || return 1 ;; esac
        fi
      done
      if [ "$D" = "$W/capture-vulkan-3" ] && [[ "$(_carcass_verdict "$L")" == 'CAPTURE: COMPLETE '*' list=mend' ]]; then
        if [ ! -f "$D/redrawn-pieces.txt" ] || [ -L "$D/redrawn-pieces.txt" ]; then
          echo 'REPORT: REFUSED, the complete MEND capture has no plain redrawn-pieces.txt'; return 68
        fi
        cp -- "$D/redrawn-pieces.txt" "$dest/redrawn-pieces.txt" || return 1
      fi
      # Each report carries its own pictures and their index of that moment: the picture of each
      # piece and the pictures on both sides of every cut, with the SHA-256 of every cut picture.
      # A picture that did not change since the last report costs nothing more: Git stores it once.
      if [ -d "$D/samples" ]; then
        mkdir -p "$dest/samples" || return 1
        for G in "$D"/samples/sample-f[0-9]*.jpg "$D"/samples/sample-[0-9]*-f[0-9]*.jpg; do
          if [ -f "$G" ]; then cp "$G" "$dest/samples/" || return 1; fi
        done
        if [ -e "$D/samples/index.json" ]; then cp "$D/samples/index.json" "$dest/samples/index.json" || return 1; fi
      fi
      if [ -f "$L" ]; then
        _carcass_text_copy "$L" "$dest/capture-log-tail.txt" 400 || return 1
        if [ -e "$L.exit" ]; then cp "$L.exit" "$dest/capture.exit.txt" || return 1; fi
      fi
      if [ -f "$W/JOURNAL.md" ]; then _carcass_text_copy "$W/JOURNAL.md" "$X/JOURNAL.md" || :; fi
      _carcass_report_push "Capture $B report $k: $( [ -f "$L" ] && _carcass_verdict "$L" | cut -c1-200)"
      ;;
    progress)
      [ -s "$W/capture-dir.txt" ] || { echo "carcass_report: no capture has been started"; return 64; }
      D="$(head -n 1 "$W/capture-dir.txt" | tr -d '\r')"
      L="$( ( cd "$F" && node tools/desktop-capture.mjs --dir "$D" --progress ) 2>&1 | tr -d '\r' | tail -n 1 | cut -c1-300)" || :
      printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M %z')" "$L" >> "$X/progress.md" || return 1
      _carcass_text_copy "$X/progress.md" "$X/progress.md" || :
      if [ -f "$W/JOURNAL.md" ]; then _carcass_text_copy "$W/JOURNAL.md" "$X/JOURNAL.md" || :; fi
      _carcass_report_push "Progress: $L"
      ;;
    note)
      [ -n "${2:-}" ] || { echo "carcass_report: say the note in quotes"; return 64; }
      printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M %z')" "$2" >> "$X/notes.md" || return 1
      # A note with a stray byte in it (a colour code, for instance) must not hold up this and every later report.
      _carcass_text_copy "$X/notes.md" "$X/notes.md" || :
      carcass_note "note to the Builder: $2" || :
      if [ -f "$W/JOURNAL.md" ]; then _carcass_text_copy "$W/JOURNAL.md" "$X/JOURNAL.md" || :; fi
      _carcass_report_push "Note: $(printf '%s' "$2" | cut -c1-200)"
      ;;
    push)
      [ -n "${2:-}" ] || { echo "carcass_report: say the commit message in quotes"; return 64; }
      if [ -f "$W/JOURNAL.md" ]; then _carcass_text_copy "$W/JOURNAL.md" "$X/JOURNAL.md" || :; fi
      _carcass_report_push "$2"
      ;;
    *) echo "carcass_report: say gate, capture, progress, note or push"; return 64 ;;
  esac
}

# ---------------------------------------------------------------------------------------------------
# carcass_pc   reads the PC once for the setup report. It changes nothing. The full answers go to
# work/pc-readout.txt, which stays on the PC; the lines that start with "PC:" are for the report.
# ---------------------------------------------------------------------------------------------------
CARCASS_PS_PC="$(cat <<'PS'
$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
function ReadValue($path,$name) {
  $v = Get-ItemProperty -LiteralPath $path -Name $name -ErrorAction SilentlyContinue
  if ($null -ne $v) { $v.$name }
}
function Keep([string]$text) { if ($script:readout) { try { Add-Content -LiteralPath $script:readout -Value $text } catch { $script:readout = $null } } }
function Say([string]$text) { $text; Keep $text }
try {
  $script:readout = Join-Path $env:CARCASS_WORK_WIN 'pc-readout.txt'
  Set-Content -LiteralPath $script:readout -Value ("pc readout " + (Get-Date -Format o))
} catch { $script:readout = $null; "PC: the readout file could not be written ($($_.Exception.Message))" }
try {
  $os = Get-CimInstance Win32_OperatingSystem
  $cv = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
  Say "PC: os=$($os.Caption) build=$($os.BuildNumber).$($cv.UBR) version=$($cv.DisplayVersion)"
  Get-CimInstance Win32_VideoController | ForEach-Object { Say "PC: gpu=$($_.Name) driver=$($_.DriverVersion)" }
} catch { Say "PC: os and gpu unknown ($($_.Exception.Message))" }
try {
  $root = [IO.Path]::GetPathRoot($env:CARCASS_WORK_WIN)
  $vol = [IO.DriveInfo]::new($root)
  $free = $vol.AvailableFreeSpace
  Say ('PC: workDisk={0} filesystem={1} freeBytes={2} freeGB={3:F2}' -f $vol.Name,$vol.DriveFormat,$free,($free / 1000000000.0))
} catch { Say "PC: workDisk unknown ($($_.Exception.Message))" }
try {
  Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class CarcassDisplay {
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int x,y; }
  [DllImport("kernel32.dll")] public static extern uint WTSGetActiveConsoleSessionId();
  [DllImport("wtsapi32.dll", EntryPoint="WTSQuerySessionInformationW", ExactSpelling=true, SetLastError=true)] [return: MarshalAs(UnmanagedType.Bool)]
  public static extern bool WTSQuerySessionInformation(IntPtr server, uint session, int query, out IntPtr ptr, out uint bytes);
  [DllImport("wtsapi32.dll")] public static extern void WTSFreeMemory(IntPtr ptr);
  [DllImport("user32.dll", EntryPoint="SystemParametersInfoW", ExactSpelling=true, SetLastError=true)] [return: MarshalAs(UnmanagedType.Bool)]
  public static extern bool SystemParametersInfo(uint what, uint unused, out uint value, uint flags);
}
'@
  [uint32]$session = [Diagnostics.Process]::GetCurrentProcess().SessionId
  $console = [CarcassDisplay]::WTSGetActiveConsoleSessionId()
  $ptr = [IntPtr]::Zero; [uint32]$len = 0; $protocol = 'unknown'
  try {
    if ([CarcassDisplay]::WTSQuerySessionInformation([IntPtr]::Zero,$session,16,[ref]$ptr,[ref]$len) -and $len -ge 2) {
      $protocol = [Runtime.InteropServices.Marshal]::ReadInt16($ptr)
    }
  } finally { if ($ptr -ne [IntPtr]::Zero) { [CarcassDisplay]::WTSFreeMemory($ptr) } }
  $where = if ($session -eq $console -and "$protocol" -eq '0') { 'console' } elseif ("$protocol" -eq '2') { 'remote' } else { 'unknown' }
  Say "PC: session=$where"
  Keep "session current=$session activeConsole=$console protocol=$protocol name=$env:SESSIONNAME"
  Add-Type -AssemblyName System.Windows.Forms
  $screen = [Windows.Forms.Screen]::PrimaryScreen
  if ($null -ne $screen) { Say "PC: primaryDisplay=$($screen.Bounds.Width)x$($screen.Bounds.Height) (as this session sees it; scaling may make it smaller than the panel)" }
  else { Say 'PC: primaryDisplay=none' }
  Say 'PC: primaryDisplayScale=unknown (not read; Windows Settings, System, Display shows Scale and Display resolution)'
  function ReadSPI([uint32]$what) {
    [uint32]$v = 0
    if ([CarcassDisplay]::SystemParametersInfo($what,0,[ref]$v,0)) { return $v }
    return 'unknown'
  }
  $saver = ReadSPI 0x0010; $secure = ReadSPI 0x0076; $idle = ReadSPI 0x000E
  $machine = ReadValue 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System' 'InactivityTimeoutSecs'
  Keep "screensaverActive=$saver screensaverSecure=$secure screensaverIdleSeconds=$idle machineIdleLockSeconds=$machine"
  $lock = if ("$saver" -eq 'unknown' -or "$secure" -eq 'unknown') { 'unknown' } elseif (("$saver" -eq '1' -and "$secure" -eq '1') -or ($null -ne $machine -and [int]$machine -gt 0)) { 'on' } else { 'none-found' }
  Say "PC: lockTimer=$lock"
} catch { Say "PC: session, display and lock unknown ($($_.Exception.Message))" }
try {
  $wu  = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired'
  $cbs = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending'
  try { $info = New-Object -ComObject Microsoft.Update.SystemInfo; $com = [bool]$info.RebootRequired } catch { $com = 'unknown' }
  $k1 = Test-Path -LiteralPath $wu; $k2 = Test-Path -LiteralPath $cbs
  $ux = 'HKLM:\SOFTWARE\Microsoft\WindowsUpdate\UX\Settings'
  Keep "updateRebootRequired=$com windowsUpdateKey=$k1 componentServicingKey=$k2 activeHoursStart=$(ReadValue $ux 'ActiveHoursStart') activeHoursEnd=$(ReadValue $ux 'ActiveHoursEnd')"
  $pending = if ("$com" -eq 'True' -or $k1 -or $k2) { 'yes' } elseif ("$com" -eq 'unknown') { 'unknown' } else { 'no' }
  Say "PC: rebootPending=$pending"
  Say "PC: storedActiveHoursStart=$(ReadValue $ux 'ActiveHoursStart') storedActiveHoursEnd=$(ReadValue $ux 'ActiveHoursEnd') (as stored; Windows Update may use other hours)"
} catch { Say "PC: rebootPending=unknown ($($_.Exception.Message))" }
try {
  $p = Get-MpPreference -ErrorAction Stop
  if ($null -eq $p.EnableControlledFolderAccess) { throw 'the state of Controlled folder access cannot be read' }
  $n = [int]$p.EnableControlledFolderAccess
  Keep "controlledFolderAccess=$n"
  $label = switch ($n) { 0 {'disabled'} 1 {'blocking'} 2 {'audit'} 3 {'disk-sector-block-only'} 4 {'disk-sector-audit-only'} default {'unknown'} }
  Say "PC: folderProtection=$label mode=$n"
} catch { Say 'PC: folderProtection=unknown' }
PS
)"
carcass_pc() { mkdir -p "$W" || return 1; win "$CARCASS_PS_PC"; }
