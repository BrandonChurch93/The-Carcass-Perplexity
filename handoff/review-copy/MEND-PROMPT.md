# Paste into Brandon's local Claude Code session

I am done watching the film. Run this one MEND order on the PC, without another handoff between drawing and making review copy 2. The exact order is `MEND_COMMIT_SHA`. Wait for old tasks and the current watch round to end, confirm the PC is clear, then take a fresh S8-round with no fetch fault. The old watcher does not name MEND. In Git Bash, the following reads the freshly fetched first-parent chain. The line must start with my exact 40-character SHA followed by `MEND:`. If it does not, stop.

~~~bash
cd /c/Users/Brandon/Desktop/The-Carcass-4K/The-Carcass-Perplexity &&
L="$(git log --first-parent --format='%H %s' origin/main)" &&
printf '%s\n' "$L" | grep -m 1 -E '^[0-9a-f]{40} (READY|CURE|MEND|HALT|FINISH)([ :]|$)'
~~~

Use S8-in with that exact SHA, not a manual checkout. Read `handoff/LOCAL-RENDER.md` from the updated clone and follow The newest order through C4, both private review copies, and S8. Leave both old drawings untouched. Nothing heavy may run while I am watching. If any check fails, keep the evidence, send R1 and wait. Do not sign in, retry a failed review or start FINISH.
