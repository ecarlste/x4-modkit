# Bench for x4-modkit's own development on Windows

Throwaway branch for the map [Make x4-modkit's own development fast on native Windows](https://github.com/ecarlste/x4-modkit/issues/259), from the ticket [Bench script for the destination's workflows](https://github.com/ecarlste/x4-modkit/issues/266). Pushed, never merged. Whether a bench belongs in the repo is still open on the map.

| File | What it does |
|---|---|
| `bench.ps1` | Times every workflow on native Windows (Windows PowerShell 5.1 or later). |
| `bench.sh` | The same workflows in WSL, for the frozen WSL reference. |
| `summarize.mjs` | Turns a results folder into a Markdown table to paste into a ticket, or compares two folders for a ladder rung. |
| `step.ps1` | One ladder step: runs `bench.ps1` once per `-Only` group, each into its own folder (`bench.ps1` rewrites `results.csv` on every call), and prints the means. |
| `admin.ps1` | The admin steps behind one UAC prompt: stops Armoury Crate (fan control stays) and adds, removes or lists Defender exclusions. Start it elevated with `-Command`; its help shows how. |

## What it times

| Group (`-Only`) | Workflows | Timed runs |
|---|---|---|
| `npm-ci` | `npm ci`, warm npm cache, `node_modules` deleted before each run (untimed) | 5 |
| `probes` | `node -e 0`; the runner CLI's `--help` with no compile cache and with a warm `NODE_COMPILE_CACHE`; `bash -c :`; `git --version` | 10 each |
| `git` | `git status`, `log -50 --oneline`, `diff --stat HEAD~20 HEAD`, `worktree list --porcelain`, `fetch --prune origin` | 10 each |
| `hook` | The SessionStart hook, run as `.claude/settings.json` runs it, in Git for Windows' `bin\bash.exe` | 10 |
| `typecheck`, `contract` | `npm run typecheck`, `npm run contract` | 10 each |
| `test` | `CI=1 npm test`, with Vitest's JSON report for per-file times | 5 |
| `git-write` | `git commit` of a one-line change on a throwaway branch (deleted after); `git switch` between the branch and 10 commits back, alternating | 10 each |

Each workflow gets one untimed warm-up run first (`-Warmup`). Each run is a child process started straight from PowerShell (no `cmd.exe`, no PowerShell pipeline), timed with a Stopwatch from its start to its exit; its output goes to `logs\` after the clock stops. npm runs through `npm.cmd`, git through whichever `git.exe` is first on `PATH` unless `-Git` says otherwise.

The bench never touches an X4 profile. It removes `X4_MODKIT_*` and `X4MK_*` from its environment, and refuses to start if any variable mentions profile 91000001.

## Running it on Windows

Keep the kit outside the clone it times, so it doesn't show up in `git status` or as a worktree the hook lists:

```powershell
git clone --depth 1 --branch bench/windows-dev https://github.com/ecarlste/x4-modkit C:\Users\ecarl\workspace\x4-modkit-benchkit
```

The clone to time must be clean and on a branch. On `main` it must be at `origin/main`, since the hook fast-forwards it and would move the commit mid-bench:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File C:\Users\ecarl\workspace\x4-modkit-benchkit\bench\bench.ps1 -Repo C:\Users\ecarl\workspace\x4-modkit-bench -Label baseline
```

An agent can start it from WSL through interop the same way (`powershell.exe -NoProfile -ExecutionPolicy Bypass -File ...`): the timing happens inside the Windows process tree. Close other heavy programs first; a full run takes about an hour.

Useful options: `-Only probes,git` to time some groups, `-Runs 2 -SlowRuns 1 -Warmup 0` for a quick check, `-Git 'C:\Program Files\Git\mingw64\bin\git.exe'` to time git without the `cmd\git.exe` wrapper.

Results land in `bench\results\<time>-<label>\`: `results.csv` (`workflow,run,ms,exit`), `context.json` (Windows build, CPU, memory speed, power plan, Defender state and exclusions, which drive and file system the clone, `TEMP`, the npm cache and the compile cache are on, Dev Drive status, tool versions, git config), `vitest\<run>.json`, `logs\`, and `summary.md`.

## Running it in WSL

```bash
bench/bench.sh ~/workspace/x4-modkit-bench --label wsl-reference
```

Keep the WSL clone out of `/tmp`: `scripts/test/run-evals.test.ts` checks that the eval CLI's temp folder is outside it, and fails when the clone itself is there. Same options with long names: `--runs`, `--slow-runs`, `--warmup`, `--only "probes git"`, `--out`, `--label`.

## A ladder rung

Run the bench before and after the change, then:

```bash
node bench/summarize.mjs <after-folder> --against <before-folder>
```

It prints both means with their sample SDs and the change, marking a change smaller than the two SDs added together as within noise, and saves it as `compare.md` in the after folder.
