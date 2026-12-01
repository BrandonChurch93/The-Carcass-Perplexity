# Audited helper for the literal local FINISH order. Source only after its tree check.
carcass_finish_probe_clear() {
  local output rc=0
  output="$(rc=0; carcass_clear 2>&1 || rc=$?; printf '\036'; exit "$rc")" || rc=$?
  output="${output%$'\036'}"
  printf '%s' "$output"
  output="${output%$'\n'}"
  output="${output%$'\r'}"
  [ "$rc" -eq 0 ] && [ "$output" = 'TOOL CLEAR' ]
}

# Exactly one fresh S8 look, with no checkout. The stock wait tool reports a
# failed fetch in the text even when the process exits zero.
carcass_finish_fresh_order() {
  local expected="$1" output rc=0
  output="$(rc=0; node tools/desktop-wait.mjs --minutes 0 --every 60 2>&1 || rc=$?; printf '\036'; exit "$rc")" || rc=$?
  output="${output%$'\036'}"
  printf '%s' "$output"
  output="${output%$'\n'}"
  output="${output%$'\r'}"
  [ "$rc" -eq 0 ] || return 74
  local fresh='^WAIT: no new order on main \(looked 1 times, last at [0-9]{2}:[0-9]{2}:[0-9]{2}, [0-9]+ commits ahead of this checkout\)$'
  [[ "$output" =~ $fresh ]] || return 75
  output="$(node tools/desktop-finish.mjs --check-current-order "$expected" 2>&1)" || rc=$?
  printf '%s\n' "$output"
  [ "$rc" -eq 0 ] && [ "${output%$'\r'}" = "FINISH CURRENT ORDER: OK $expected" ]
}

# Used in a single background Bash task, after the literal authenticated
# bootstrap. Save the shell and Node exits independently of captured text.
carcass_finish_run() {
  local order="$1" capture="$2" inputs="$3" run log rc prior
  [[ "$order" =~ ^[0-9a-f]{40}$ ]] || exit 64
  _carcass_start_lock || exit $?
  CARCASS_FINISH_PHASE='before child'
  trap 'case "$CARCASS_FINISH_PHASE" in "before child"|"child ended") _carcass_start_unlock ;; esac' EXIT
  if [ -e "$CARCASS_HALT" ] || [ -L "$CARCASS_HALT" ] ||
     [ -e "$W/npm-ci-needed.txt" ] || [ -L "$W/npm-ci-needed.txt" ]; then exit 75; fi
  for prior in "$W/logs/finish-${order:0:12}-"????????; do
    if [ -e "$prior" ] || [ -L "$prior" ]; then
      printf 'FINISH TASK HOLD: this order already has a numbered attempt, use read-only recovery, no retry\n'
      exit 75
    fi
  done
  carcass_finish_probe_clear || exit 76
  run="$(mktemp -d "$W/logs/finish-${order:0:12}-XXXXXXXX")" || exit 74
  log="$run/finish.log"
  set -C
  : >"$log" || exit 74
  printf 'FINISH TASK log=%s journal=%s order=%s capture=%s\n' "$log" "$run/task.jsonl" "$order" "${capture##*/}"
  CARCASS_FINISH_PHASE='child may be live'
  rc=0
  # Direct children of this Bash, so Node's native parent PID identifies
  # the actual task shell rather than the Git Bash compatibility PID.
  node tools/desktop-finish.mjs --native-selftest "$run" "$order" >>"$log" 2>&1 || rc=$?
  if [ "$rc" -eq 0 ]; then
    node tools/desktop-finish.mjs --capture "$capture" --order-commit "$order" --assets "$inputs" --native-receipt "$run/native-selftest.json" >>"$log" 2>&1 || rc=$?
  fi
  node tools/desktop-finish.mjs --record-task-exit "$run" "$order" "$rc" || {
    printf 'FINISH TASK HOLD: could not bind the actual shell-observed exit %s to the numbered journal\n' "$rc"
    exit 74
  }
  CARCASS_FINISH_PHASE='child ended'
  tail -n 2 -- "$log"
  exit "$rc"
}
