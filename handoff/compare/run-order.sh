#!/usr/bin/env bash
# Run only after the frozen S8-in, from the checked-out measurement order.
set +e
set +u
set -o pipefail

hold() { printf 'COMPARE: HOLD %s\n' "$*"; exit 1; }
trap 'hold "task interrupted; preserve everything and watch only"' HUP INT TERM
fixed_subject='CURE: Read-only comparison of the two preserved captures'
fixed_origin='https://github.com/BrandonChurch93/The-Carcass-Perplexity.git'
cure='f2792c35bbd39629a61384017faefb7343e4184c'
order_sha="${1:-}"
s8_exit="${2:-}"
s8_output="${3:-}"
load_helper() {
  film="$(pwd -P)" || return 1
  [ "${film##*/}" = 'The-Carcass-Perplexity' ] && [ -f tools/desktop-pc.sh ] &&
    . tools/desktop-pc.sh >/dev/null 2>&1 || return 1
  unset NODE_OPTIONS NODE_PATH CARCASS_OWN_CHECK
  unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_COMMON_DIR GIT_NAMESPACE GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES GIT_CONFIG_COUNT GIT_CONFIG_PARAMETERS
  export GIT_OPTIONAL_LOCKS=0 GIT_NO_REPLACE_OBJECTS=1
}
film_git() {
  git --no-replace-objects -C "$F" -c gc.auto=0 -c maintenance.auto=false -c core.fsmonitor=false "$@"
}
order_at_head() {
  local head subject status origin_url
  head="$(film_git rev-parse HEAD)" || return 1
  subject="$(film_git log -1 --format=%s HEAD)" || return 1
  status="$(film_git status --porcelain=v1 --untracked-files=all)" || return 1
  origin_url="$(film_git remote get-url --all origin)" || return 1
  [ "$head" = "$order_sha" ] && [ "$subject" = "$fixed_subject" ] && [ "$origin_url" = "$fixed_origin" ] &&
    [ -z "$status" ] && film_git diff --quiet "$cure" "$order_sha" -- package.json package-lock.json
}
known_probe() {
  # Do not let the helper initialize its PowerShell way or journal a probe fallback.
  [ -f "$W/powershell-way.txt" ] && [ ! -L "$W/powershell-way.txt" ] || return 1
  CARCASS_PS_WAY="$(head -n 1 "$W/powershell-way.txt" | tr -d '\r')" || return 1
  case "$CARCASS_PS_WAY" in encoded|plain) export CARCASS_PS_WAY ;; *) return 1 ;; esac
}
idle_now() {
  local open
  [ -d "$W/start.lock" ] && [ ! -L "$W/start.lock" ] &&
    [ -f "$W/start.lock/measurement-owner.txt" ] && [ ! -L "$W/start.lock/measurement-owner.txt" ] &&
    [ "$(head -n 1 "$W/start.lock/measurement-owner.txt")" = "$order_sha" ] &&
    [ ! -e "$W/npm-ci-needed.txt" ] && [ ! -L "$W/npm-ci-needed.txt" ] || return 1
  open="$(_carcass_open_log_paths)" || return 1
  [ -z "$open" ]
}
fresh_idle_order() {
  local round newest last only_orders oldest_parents
  order_at_head && known_probe && idle_now || return 1
  round="$(TZ=UTC carcass_round 2>&1)" || return 1
  printf '%s\n' "$round"
  last="$(printf '%s\n' "$round" | tail -n 1)" || return 1
  [[ "$last" == 'WAIT: no new order on main (looked '* ]] || return 1
  case "$round" in *'fetch failed'*|*'WAIT: FAULT'*) return 1 ;; esac
  [ "$(printf '%s\n' "$round" | grep -cFx 'STATE: probe: TOOL CLEAR')" = 1 ] || return 1
  # HEAD..origin/main being empty is not proof that HEAD was published.
  newest="$(film_git log --first-parent --format='%H %s' "$cure..refs/remotes/origin/main" |
    awk '/^[0-9a-f]+ (READY|CURE|HALT|FINISH)([ :]|$)/ && !found { print; found=1 }')" || return 1
  [ "$newest" = "$order_sha $fixed_subject" ] || return 1
  only_orders="$(film_git log --first-parent --format='%H %s' "$cure..$order_sha" |
    awk '/^[0-9a-f]+ (READY|CURE|HALT|FINISH)([ :]|$)/ { print }')" || return 1
  oldest_parents="$(film_git log --first-parent --format='%P' "$cure..$order_sha" | tail -n 1)" || return 1
  [ "${oldest_parents%% *}" = "$cure" ] || return 1
  [ "$only_orders" = "$order_sha $fixed_subject" ] && idle_now && order_at_head
}
if [ "$#" -eq 2 ] && [ "$s8_exit" = '--reserved-idle' ]; then
  # Only a read-only child of the supervisor. There is no checkout, report or repair entry here.
  trap - HUP INT TERM
  [[ "$order_sha" =~ ^[0-9a-f]{40}$ ]] && load_helper && fresh_idle_order
  exit "$?"
fi

[ "$#" -eq 3 ] && [[ "$order_sha" =~ ^[0-9a-f]{40}$ ]] ||
  hold 'M0: need the exact authenticated S8 order SHA, task exit and output file'
timeout_version="$(timeout --version 2>/dev/null)" && [[ "$timeout_version" == *'GNU coreutils'* ]] ||
  hold 'M0: GNU timeout is unavailable; do not run unbounded'
[ "$s8_exit" = '0' ] && [ -f "$s8_output" ] && [ ! -L "$s8_output" ] ||
  hold 'M0: old S8-in did not return an intact exit-zero receipt'
[[ "$s8_output" = /* || "$s8_output" =~ ^[A-Za-z]:[/\\] ]] ||
  hold 'M0: old S8-in receipt path is not absolute'
receipt="$(LC_ALL=C timeout -k 2s 15s head -c 16385 -- "$s8_output" | tr -d '\r')" ||
  hold 'M0: old S8-in receipt read failed or timed out'
[ "${#receipt}" -le 16384 ] || hold 'M0: old S8-in receipt is too long'
[ "$receipt" = "IDENTITY: OK engine=10ef2df13d6e1058"$'\n'"ORDER: BROUGHT IN $order_sha $fixed_subject" ] ||
  hold 'M0: old S8-in did not prove the exact identity and checkout without installation'
load_helper || hold 'M0: cannot load the frozen helper from the film folder'
command -v cygpath >/dev/null && bash_exe="$(cygpath -am "$BASH")" ||
  hold 'M0: cannot identify the native Git Bash executable'
case "${bash_exe,,}" in *.exe) ;; *) bash_exe="$bash_exe.exe" ;; esac

out="$(MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' timeout --foreground -k 5s 45m node "$F/handoff/compare/measure.mjs" \
  supervise "$W" "$R" "$order_sha" "$F" "$bash_exe" 2>&1)"
rc="$?"
last="$(printf '%s\n' "$out" | tail -n 1)"
printf '%s\n' "$out" | grep -Ev '^(RESULT:|COMPARE:)' || :
if [ "$(printf '%s\n' "$out" | grep -c '^RESULT:')" != 1 ]; then
  hold "M1-M9: comparison supervisor has no unique final receipt, exit $rc; do not retry"
fi
case "$rc:$last" in
  '0:RESULT: COMPARED')
    [ "$(printf '%s\n' "$out" | grep -cE '^REPORT: PUSHED [0-9a-f]{40}$')" = 1 ] ||
      hold 'M8: missing or non-unique exact push receipt'
    printf 'COMPARE: REPORT SENT; no picture verdict. Return to S8.\n'
    ;;
  '1:RESULT: HOLD '*) hold "${last#RESULT: HOLD }" ;;
  *) hold "M1-M9: comparison receipt and process exit disagree, exit $rc; do not retry" ;;
esac
