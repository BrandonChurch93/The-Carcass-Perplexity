#!/usr/bin/env bash
# Run only from the checked-out, authenticated measurement order. No errexit/nounset.
set +e
set +u
set -o pipefail

hold() { printf 'COMPARE: HOLD %s\n' "$*"; exit 1; }
fixed_subject='CURE: Read-only comparison of the two preserved captures'
fixed_origin='https://github.com/BrandonChurch93/The-Carcass-Perplexity.git'
order_sha="${1:-}"
mode="${2:-}"
# The final parameter is a brief safe reason only in note mode.
if [ "$#" -ne 2 ] && { [ "$#" -ne 3 ] || [ "$mode" != note ]; }; then hold 'wrong arguments'; fi
[[ "$order_sha" =~ ^[0-9a-f]{40}$ ]] || hold 'use the exact authenticated S8 order SHA'
case "$mode" in run|note) ;; *) hold 'mode must be run or note' ;; esac
cd -- /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity || hold 'film clone unavailable'
. tools/desktop-pc.sh || hold 'cannot load frozen helper'
unset NODE_OPTIONS NODE_PATH CARCASS_OWN_CHECK
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_COMMON_DIR GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES GIT_CONFIG_COUNT GIT_CONFIG_PARAMETERS
node_measure() {
  MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' node "$F/handoff/compare/measure.mjs" "$@"
}
order_at_head() {
  local head subject status origin_url
  head="$(git -C "$F" rev-parse HEAD)" || return 1
  subject="$(git -C "$F" log -1 --format=%s HEAD)" || return 1
  status="$(git -C "$F" status --porcelain=v1 --untracked-files=all)" || return 1
  origin_url="$(git -C "$F" remote get-url --all origin)" || return 1
  [ "$head" = "$order_sha" ] && [ "$subject" = "$fixed_subject" ] && [ "$origin_url" = "$fixed_origin" ] && [ -z "$status" ]
}
known_probe() {
  # Do not let the helper initialize its PowerShell way or journal a probe fallback.
  [ -f "$W/powershell-way.txt" ] && [ ! -L "$W/powershell-way.txt" ] || return 1
  CARCASS_PS_WAY="$(head -n 1 "$W/powershell-way.txt" | tr -d '\r')" || return 1
  case "$CARCASS_PS_WAY" in encoded|plain) export CARCASS_PS_WAY ;; *) return 1 ;; esac
}
idle_now() {
  local open
  [ ! -e "$W/start.lock" ] && [ ! -L "$W/start.lock" ] &&
    [ ! -e "$W/npm-ci-needed.txt" ] && [ ! -L "$W/npm-ci-needed.txt" ] || return 1
  open="$(_carcass_open_log_paths)" || return 1
  [ -z "$open" ]
}
fresh_idle_order() {
  local round newest last
  order_at_head && known_probe && idle_now || return 1
  round="$(carcass_round 2>&1)" || return 1
  printf '%s\n' "$round"
  last="$(printf '%s\n' "$round" | tail -n 1)" || return 1
  [[ "$last" == 'WAIT: no new order on main (looked '* ]] || return 1
  case "$round" in *'fetch failed'*|*'WAIT: FAULT'*) return 1 ;; esac
  printf '%s\n' "$round" | grep -Fx 'STATE: probe: TOOL CLEAR' >/dev/null || return 1
  # The frozen waiter scans only HEAD..origin/main. Check current named authority too.
  newest="$(git -C "$F" log --first-parent --format='%H %s' refs/remotes/origin/main |
    awk '/^[0-9a-f]+ (READY|CURE|HALT|FINISH)([ :]|$)/ && !found { print; found=1 }')" || return 1
  [ "$newest" = "$order_sha $fixed_subject" ] && idle_now && order_at_head
}

order_at_head || hold 'checkout is not the clean authenticated measurement order'
if [ "$mode" = note ]; then
  reason="${3:-}"
  [ -n "$reason" ] && [ "${#reason}" -le 180 ] || hold 'enter one brief approved R1 reason'
  printf '%s' "$reason" | LC_ALL=C grep -Eq '^[A-Za-z0-9][A-Za-z0-9 ,:._()/=+;-]*$' ||
    hold 'R1 reason must be one plain ASCII line'
  case "$reason" in *$'\n'*|*$'\r'*) hold 'R1 reason must be one line' ;; esac
  node_measure note "$W" "$R" || hold 'R1 is not safe to send from this report clone'
  TZ=UTC carcass_report note "Measurement HOLD $order_sha: $reason"
  exit "$?"
fi

fresh_idle_order || hold 'M0: no fresh, idle, current order proof'
node_measure measure "$W"
measured="$?"
case "$measured" in 0|7) ;; *) hold "M2-M7: measurement stopped, exit $measured; see the exact local reason above" ;; esac
fresh_idle_order || hold 'M8: no fresh, idle, current order proof; scratch evidence kept'
node_measure prepare "$W" "$R" || hold 'M8: report pack not prepared safely'
node_measure outgoing "$W" "$R" || hold 'M8: outgoing change not proved exact'
if [ "$measured" -eq 7 ]; then
  title='Measurement HOLD: before and after custody records'
else
  title='Read-only comparison of the two preserved Vulkan captures'
fi
push_out="$(TZ=UTC carcass_report push "$title" 2>&1)"
pushed="$?"
printf '%s\n' "$push_out"
[ "$pushed" -eq 0 ] || hold "M8: frozen report helper exit $pushed; no retry or repair in this order"
last="$(printf '%s\n' "$push_out" | tr -d '\r' | tail -n 1)"
[[ "$last" =~ ^REPORT:\ PUSHED\ [0-9a-f]{12}\  ]] || hold 'M8: no exact frozen push receipt; no retry'
[ "$measured" -eq 0 ] || hold 'M7: input changed; only both custody records and their HOLD index were sent'
printf 'COMPARE: REPORT SENT; no picture verdict. Return to S8.\n'
