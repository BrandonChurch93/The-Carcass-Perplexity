# Picture freeze record v1: what it is and what its audit found

`picture-freeze-v1.json` in this folder is the record that the stock D6 check (`tools/checks/d6-gate.mjs`) asks for with `--freeze-proof` and `--freeze-proof-sha256`. It states the picture of the frozen build: the commit that last touched the picture's paths, and the marks of the engine and of the eight units of the config (the six places, the reveal and the film).

- Written by: the Builder, from its own measurements, on 2 December 2026 between about 11:22 and 11:36 UTC (decision 31 in `kit/PROGRESS.md`).
- The file: 450 bytes, SHA-256 `33858aca3e8e4683043587f0dbd8dfa34287cf43db9231d89f506ae3a049c65a`.
- What it is not: it is a record of the build. It is not an approval, and none of Brandon's words is claimed for it.
- Checked by: a fresh helper, `/root/freeze_proof_auditor`, in a sandbox of its own. It was given seven claims, C1 to C7, and returned the report below at 11:31 UTC on 2 December 2026.
- Result: six of the seven claims hold. Claim C6, that the record's two files have no side effect, does not hold as the Builder wrote it. What the auditor found is in its section C6 below. In short: a file that lies untracked in a checkout makes that checkout dirty, and the Windows preflight and the desktop order refuse a dirty checkout; the report publisher refuses these paths in the report clone; and a commit moves HEAD, as every commit does. The picture's marks do not change: the auditor measured the same state with the two files and without them.
- Why it is committed all the same (decision 32 in `kit/PROGRESS.md`): the effects that the auditor names are those of any new tracked file and of any new commit on main, and every status makes such a commit. Committed, the files are not untracked in a fresh checkout. They must never be staged in the report clone. D6 is to be run from a film checkout that holds `bb90f045`, not from the report branch, and the digest above is to be given to whoever runs it apart from the file. No threshold is lowered and no check is changed.
- The auditor's own D6 run in its scratch clone stopped at the missing card file, after the record had been accepted. It was a probe and is not one of the three tries at D6.

## The auditor's final mail, word for word

As the harness showed it, where `&gt;` and `&lt;` stand for the two angle brackets.

~~~text
Freeze proof audit: full-history blobless clone, non-cone sparse checkout of all hash inputs plus tools, tests and handoff. git ls-remote confirmed unchanged tips: main 9e4dbe4a38cba52ad9100dd3e590f3508fe6c4b5, local-render-report da3230c481f1b8a7315de34b6a728121e37f1511. No film render, commit or push.

C1 HOLDS. git merge-base --is-ancestor bb90f045 origin/main exited 0. Read hash.mjs and paths.mjs: engine walks src except src/places, config except basename webgl-caps.json, public except public/assets, plus package-lock.json, cut/CUTLIST.json, tools/lib/judged.mjs, index.html and vite.config.ts; walk skips .DS_Store. Units walk src/places/ID and public/assets/ID, except the last config ID, film, walks src/film (also in engine). pictureBytes filters selected JSON keys.
With those pathspecs, git log -1 --first-parent --diff-merges=first-parent gave engine 41048923 and units bb90f045; git log --full-history bb90f045..origin/main was empty for both sets. git diff --name-status bb90f045^ bb90f045 on those paths gave M src/places/heart/{fall/index.ts,fall/look.ts,land/rocks.ts} only.
Plain Node importing state() in the two detached checkouts bb90f045 and main returned the draft built exactly. Its sole parent 2f0acdf7b172b8a5d715815ce83905abbb963162 returned the same marks except heart=d4095a1a006ca2b3 instead of be4e22ffcbe9b278. No npm dependencies needed for state().

C2 HOLDS. Plain Node in detached 6a73c8f13f5386632d50352ac066950c5e01ba2e returned the draft built exactly. merge-base --is-ancestor exited 0 for bb90f045 -&gt; 6a73c8f and 6a73c8f -&gt; origin/main. git rev-list --first-parent origin/main includes both, and git rev-parse 6a73c8f^ returned bb90f045.

C3 HOLDS. git show origin/local-render-report:&lt;path&gt; piped to jq exact comparison returned true for all four: capture-vulkan-report-3/{capture-report.json,capture-run.json,inventory.json} and gate-vulkan-3/report.json under handoff/reports/windows-rtx5080. Each identity engine/units matched built and identity.commit was 6a73c8f13f5386632d50352ac066950c5e01ba2e. Capture report: verdict=COMPLETE, gateVerdict=LOOK, provisional=true, staleRedrawCount=0. Gate report: verdict=LOOK.

C4 HOLDS. Node deep comparison of all 15 tracked reference JSON records with draft built: f03120, f04218, f07875 and f08172 match; git log -1 on each gives bb90f045. The 11 others (f00084, f02081, f04972, f05253, f06158, f06420, f08780, f09504, f10027, f11743, f11744), all last touched at 84ca86c7, have the same engine and differ only in heart=45229c736911dcd4, breath=a50bc51f294f7a1c, spine=13d6af953b6ec3cb and eye=29bc6d19859873e9.

C5 HOLDS. Read all of d6-gate.mjs and its card path helpers. Draft passes fatal UTF-8/JSON decoding; exact parsed keys schema/commit/built and engine/units; schema carcass/picture-freeze/v1; exact canonical config unit ID set, not key order; lowercase hex lengths of 40 for commit, 16 for engine/all units, 64 for the separate digest. File must be stable, regular, 1..65536 bytes, not a symlink, not through a redirected parent, and distinct by pathname/inode from config and gate report. handoff/freeze/picture-freeze-v1.json meets these rules with real directories and a plain file. Code does not actually enforce repository containment or a .json filename; keep the proposed path anyway. Commit must resolve to the exact commit object, with replacements disabled, locally known and ancestor of HEAD in the same repository. The gate checks live state against built; it does not recompute the named commit's historical state.
After npm ci --ignore-scripts --no-audit --no-fund for gate dependencies, npm run gate -- --phase 6 --only D6 --freeze-proof handoff/freeze/picture-freeze-v1.json --freeze-proof-sha256 &lt;C7 digest&gt; exited 1, printing these exact result lines after the npm preamble:
D6 FAIL  The card exists
    Missing card file: /tmp/carcass-freeze-audit/out/work/loop/card-loop.mp4.
gate phase 6 (only D6): FAIL. 0 of 1 passed, 1 failed, 0 not built.
gate: out/work/gate/phase-6-only.json
That missing media check is reached only after proof validation. No media created.

C6 DOES NOT HOLD as written. Adding the two scratch files left state() exactly equal (692 unique hash paths, zero in handoff). rg scans for handoff, readdir, glob, walk, ls-files, untracked and status found counterexamples to the broader promise. Before adding files git status --porcelain --untracked-files=normal was empty, then returned '?? handoff/freeze/'. tools/windows-preflight.mjs:147-149 fails on that result with 'Wrong or dirty detached checkout. Do not switch an active render.' It also pins exact HEAD, so committing the files does not preserve an older preflight pin. tools/desktop-pc.sh:713-714 similarly refuses carcass_order on a dirty worktree. Its separate report publisher refuses these paths if staged or queued in the report clone; I ran only its pure path predicate, which returned 68 and 'REPORT: REFUSED, a file outside handoff/reports/windows-rtx5080 would go out: ...' for both files.
G9 also scans tracked handoff text for secret-like strings and counts tracked sizes (repo.mjs:315-345). Direct findSecrets calls produced [] for the exact proof and a plain scratch note; the actual report text was not supplied. I found no targeted handoff/freeze scan in checks or tests, and ran no test suite. Stock D6 does not require a clean tree and reached the missing-media check with the files untracked.

C7 HOLDS. wc -c: 450; sha256sum: 33858aca3e8e4683043587f0dbd8dfa34287cf43db9231d89f506ae3a049c65a. Byte verification: no CR, exactly one trailing LF; tail -c 5 | od -An -tx1: 20 7d 0a 7d 0a.

OTHER. Run D6 from a film checkout containing bb90f045, not the local-render-report checkout: git merge-base origin/main origin/local-render-report and git merge-base --is-ancestor bb90f045 origin/local-render-report both exited 1. Give the helper the authorized digest independently of the received file; hashing whatever file arrived and then using that hash as the flag does not verify handoff authenticity. The proof check is not verification of the retained card media or owner approval.
AUDIT: DOES NOT HOLD (C6)
~~~
