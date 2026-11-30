# The Carcass: the 4K 60 fps film on Brandon's Windows PC

This file is the order for Claude Code on Brandon's Windows desktop with the RTX 5080. Read it to the end before you run anything, and read it again from the top every time you have brought `main` in.

The film is 11,861 frames (0 to 11860) at 3840 by 2160 and 60 frames a second, 3 minutes 17.7 seconds. The cloud machines of this project draw in software and need about a minute and a half for one such frame; a graphics card needs seconds. So the picture is drawn on this PC, in pieces, and the Builder (the agent in the cloud that made this film) checks it from the reports you push.

Brandon's words for this run, 2026-11-29: "it would be awesome to go ahead and start the 4K render on my desktop PC same as we did with the solar system tonight". As with the Solar System film, nobody waits at the PC: Brandon is asleep or away and is not to be asked anything. Every decision is in this file or comes as a commit from the Builder.

## State of this file

**Stage 1: set up and wait.** The two tools that test and draw the film are being checked in the cloud right now. They arrive with a commit on `main` whose message starts with the word `READY`, and this file then holds their sections. Until then do the setup (S1 to S7) and then wait as S8 says. Do not look for another way to draw the film: `npm run render:local`, `tools/windows-preflight.mjs` and the other render tools of this repository are not for this run.

## Rules that hold all night

- You never change `src/`, `public/`, `config/`, `cut/`, `parts/`, `index.html`, `vite.config.ts`, `package-lock.json` or `handoff/`. The picture is locked, and the tools refuse to draw when one byte of it differs. A fault goes to the Builder as a report (S7), and the Builder answers with a commit.
- `main` is the Builder's alone. Never push to it. Your reports go to the branch `local-render-report`, from a second clone (S7).
- No film, clip, frame sequence or sound file goes to GitHub from this PC, in any branch or release: the repository is public. Pictures the tools write for the reports (PNG and JPG) are allowed.
- An order of the Builder is a commit on `main` whose message starts with `READY`, `CURE`, `HALT` or `FINISH`. All other commits are the Builder's status notes: they change nothing for you, do not bring them in on their own.
- While a test or a capture runs, never pull, never change the branch, never run `npm ci`, a build or a second test in the film's clone. The waiting tool of S8 is safe at any time: it changes no file of the working tree.
- Use Git Bash for every command (not PowerShell, not WSL), except where a line starts with `powershell`. Run anything that takes more than a minute as a background task with its output appended to a log file, and read the end of the log every few minutes.
- Touch nothing outside the two folders of S1 and S7. Delete nothing that this run did not make. The Solar System folders stay as they are.
- If you are stuck, do not ask Brandon and do not stop: write what happened into the report (S7), push it, and go on waiting as S8 says. The Builder reads the branch about every 20 minutes through the night.

## S1. The folder

Make the film's clone in a new folder on the internal SSD, not on a network drive and not in a folder that OneDrive syncs. Unless Brandon's line names another place, use `C:\Users\Brandon\Desktop\The-Carcass-4K`. Keep the path short. The drive needs at least 100 GB free; the Solar System run left about 1.2 TB.

If the line Brandon gave you has made this clone already, do not clone a second time: go into it and run the lines from `git config core.autocrlf false` on. Whether its files are right is decided by the identity check of S4, not by a setting.

If a folder `The-Carcass-Perplexity` is already there that this session did not make, do not use it and do not delete it. Take a new folder beside it, `The-Carcass-4K-b` (then `-c`, and so on), and use that name wherever this file says `The-Carcass-4K`. Say so in the setup report.

```
mkdir -p /c/Users/Brandon/Desktop/The-Carcass-4K
cd /c/Users/Brandon/Desktop/The-Carcass-4K
git clone --depth 1 -c core.autocrlf=false https://github.com/BrandonChurch93/The-Carcass-Perplexity.git
cd The-Carcass-Perplexity
git config core.autocrlf false
git log -1 --format="%H %s"
git status --short
```

- `-c core.autocrlf=false` matters. The picture's hashes are made from the bytes of the working tree, and a line ending changed by Git would look like a changed picture. The repository also carries a `.gitattributes` that forbids the conversion.
- `git status --short` must print nothing.
- The clone downloads about 2 GB, because the repository holds the film's textures, models and review pictures. `--depth 1` keeps it from fetching another 3 GB of history. Run it as a background task and wait for it.

## S2. The programs

```
node --version
git --version
ffmpeg -version | head -1
ffmpeg -hide_banner -encoders 2>/dev/null | grep libx264
ffprobe -version | head -1
nvidia-smi --query-gpu=name,driver_version,memory.total --format=csv
df -h .
```

- Node must be 22 or newer (the Solar System run had v24.13.0). `ffmpeg` must list `libx264`.
- Whatever is missing, install with winget and open a new Git Bash after it: `winget install --id OpenJS.NodeJS.LTS -e --accept-source-agreements --accept-package-agreements`, and the same line with `Git.Git` or `Gyan.FFmpeg`.
- `nvidia-smi` must name the RTX 5080.

## S3. The packages and the pinned browser

```
npm ci
PLAYWRIGHT_SKIP_BROWSER_GC=1 node node_modules/playwright-core/cli.js install chromium
node -e "import('playwright-core').then(p=>console.log(p.chromium.executablePath()))"
```

- If PowerShell policy blocks `npm`, use `npm.cmd ci`.
- The second line fetches Chrome for Testing 147.0.7727.15 (about 170 MB) into `%LOCALAPPDATA%\ms-playwright`. It is the very build the cloud drew the reference frames with, it sits beside the installed Chrome without touching it, and it never updates itself in the middle of the night. The tools use it by themselves when it is there.
- `PLAYWRIGHT_SKIP_BROWSER_GC=1` keeps the installer from removing browsers of other projects in that folder. Keep it on the line.
- The third line prints where it is, on this PC `C:\Users\Brandon\AppData\Local\ms-playwright\chromium-1217\chrome-win64\chrome.exe`. Check that the file exists and note its version: `powershell -NoProfile -Command "(Get-Item '<that path>').VersionInfo.ProductVersion"` should print `147.0.7727.15`.
- If the download fails twice, go on without it and say so in the setup report: the tools then use the installed Chrome.

## S4. The picture is the locked one

```
node tools/desktop-identity.mjs
```

It must print `IDENTITY: OK engine=4c711b8d6f06f3f4`. If it prints `IDENTITY: WRONG`, a file of the picture differs from the Builder's: note what `git status --short` and `git config core.autocrlf` print, then make a second clone with the lines of S1 in a new empty folder beside the first (for instance `The-Carcass-4K-b`), delete nothing, and check the identity there. Go on in the clone whose identity is right. If none is right, put the lines into the setup report, push it, and wait as S8 says in the newest clone. Never draw with a wrong identity.

## S5. Keep the PC awake

Note the power scheme and the two old values (the line "Current AC Power Setting Index" of each query) first, then turn sleep and the display timer off. They stay off until the last order of this run says to set them back.

```
powershell -NoProfile -Command "powercfg /getactivescheme"
powershell -NoProfile -Command "powercfg /query SCHEME_CURRENT SUB_SLEEP STANDBYIDLE"
powershell -NoProfile -Command "powercfg /query SCHEME_CURRENT SUB_VIDEO VIDEOIDLE"
powershell -NoProfile -Command "powercfg /change standby-timeout-ac 0"
powershell -NoProfile -Command "powercfg /change monitor-timeout-ac 0"
```

After the two changes run the two `/query` lines again and check that the line "Current AC Power Setting Index" shows `0x00000000` in both. If a change was refused, say so in the setup report and go on. The old values go into the setup report, so that Brandon can set them back by hand if this run should end without its last order.

The film is drawn in a visible Chrome window. Leave that window alone when it appears: do not minimise it, do not cover it on purpose, and do not lock the screen.

## S6. Nothing else heavy on the graphics card

Look once at `nvidia-smi`. If a game, a render or another Chrome with heavy pages is using the graphics card, note it in the setup report; do not close Brandon's programs.

## S7. The report clone and the setup report

Reports go to the branch `local-render-report` from a second clone beside the film's clone, so the film's clone never leaves `main`:

```
cd /c/Users/Brandon/Desktop/The-Carcass-4K
git clone --depth 1 --branch local-render-report -c core.autocrlf=false https://github.com/BrandonChurch93/The-Carcass-Perplexity.git The-Carcass-Report
cd The-Carcass-Report
git config core.autocrlf false
```

Write `handoff/reports/windows-rtx5080/setup.md` in that clone with: the time (Mountain Time), the commit of the film's clone, the versions of S2, the graphics card and driver, the path and version of the pinned browser (or that it is missing), the line of S4, the two old power values, the free disk, and anything of S6. Then:

```
git add handoff/reports/windows-rtx5080
git commit -m "Setup report of the Windows PC"
git push origin local-render-report
```

Add only that folder, never `git add -A`.

Every later report is pushed the same way. If a push is refused because the branch moved, run `git pull --rebase origin local-render-report` and push again. If Git asks who you are, set `git config user.name "local"` and `git config user.email "local@render.invalid"` in the report clone only. If a push still fails (no network, a sign-in window, refused again after the rebase), keep the report in the clone, sign in nowhere, do not ask Brandon, go on with the work, and push again together with the next report.

## S8. Wait for the order

In the film's clone, run this again and again until its last line starts with `ORDER:`:

```
node tools/desktop-wait.mjs
```

- One call looks at `main` once a minute for at most 9 minutes and then ends with a line that starts with `WAIT:`. That is not a fault and not a reason to stop: start it again at once. The first order is expected between 9:30 and 10:30 PM Mountain Time on 2026-11-29; if it is later, go on waiting, all night if need be.
- `WAIT: FAULT ...` means Git itself failed, for instance because the network was away for a moment. Wait a minute and run it again. A `WAIT:` line that says the last fetch failed means the same. After ten such lines in a row, put the line into a report (S7) and go on trying.
- `ORDER: <40 characters> <message>` names one commit. It is the newest order; if older ones were waiting, it replaces them. The tool keeps printing it on every call until you have brought exactly that commit in, so an order cannot get lost. Bring it in with nothing running in the film's clone, with the 40 characters in place of `ORDER_COMMIT`:

```
git status --short
old=$(git rev-parse HEAD)
git checkout -B main ORDER_COMMIT
git log -1 --format="%H %s"
git diff --name-only "$old" HEAD -- package-lock.json
node tools/desktop-identity.mjs
```

- `git status --short` must print nothing before the checkout. If it lists files, something changed files of this clone by accident. Overwrite nothing: save the list and `git diff` into a report (S7) and push it. Then make a fresh clone with the lines of S1 in a new empty folder beside this one, run S3 and S4 there, bring the order in there, and go on in the fresh clone. Leave the old clone as it is.
- Check out the named commit, not `origin/main`: commits after the order may hold work that is not ready.
- `git log -1` must then show the order's 40 characters and its message. Git may add that the branch is behind and suggest `git pull`: do not pull. Run the six lines in one shell call, so that `$old` is still set at the fifth.
- If the `git diff` line prints `package-lock.json`, run `npm ci` once more.
- The identity line must again start with `IDENTITY: OK`. The Builder may change the picture with a `CURE`; then the order's file names the new engine value, and the line of the tool must show that value.
- Then read this file again from the top. After the `READY` order it holds the sections for the test and for the capture, and you go on there without waiting for anybody.
- Every order is handled this way, also one that starts with `CURE`, `HALT` or `FINISH` before any `READY` has come.
