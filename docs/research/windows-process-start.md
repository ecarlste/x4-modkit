# What cuts Node and Vitest process-start cost on Windows

Research for [#265](https://github.com/ecarlste/x4-modkit/issues/265), part of the map [#259](https://github.com/ecarlste/x4-modkit/issues/259). The question is what cuts the cost of starting processes, Node above all, on native Windows, for this repo's Vitest suite and npm scripts. Checked 2026-12-18 against Node v26.15.1, Vitest 5.1.2 and npm 11. **Nothing here was measured on Windows.** The only timings of our own are from WSL and are marked [WSL]; every Windows number is someone else's and is quoted with its source. The baseline ticket and the Defender recording are what turn these candidates into a ranking with numbers.

Sources:

- **[NMOD]** Node.js v26 docs, module compile cache: https://nodejs.org/api/module.html#module-compile-cache
- **[NCLI]** Node.js v26 docs, CLI (`--run`, `--build-snapshot`, `--disable-warning`, `NODE_COMPILE_CACHE`): https://nodejs.org/api/cli.html
- **[NCP]** Node.js v26 docs, child_process: https://nodejs.org/api/child_process.html
- **[CVE]** Node.js security release, April 2024 (CVE-2024-27980): https://nodejs.org/en/blog/vulnerability/april-2024-security-releases-2
- **[N66584]** nodejs/node#66584, compile cache costs more than it saves on Windows: https://github.com/nodejs/node/issues/66584
- **[N67707]** nodejs/node#67707 (draft PR), packed compile-cache layout: https://github.com/nodejs/node/pull/67707
- **[N56629]** nodejs/node#56629 (merged, Node 23.x), TypeScript output in the compile cache: https://github.com/nodejs/node/pull/56629
- **[N67098]** nodejs/node#67098 (merged to `main` 2026-11-28, in no v26 release as of v26.15.1), delay-loaded Windows DLLs: https://github.com/nodejs/node/pull/67098
- **[UV5389]** libuv/libuv#5389 (open), lazy console resize watcher: https://github.com/libuv/libuv/pull/5389
- **[VPERF]** Vitest 5 docs, Improving performance: https://vitest.dev/guide/improving-performance
- **[VPOOL]** Vitest 5 docs, `pool`: https://vitest.dev/config/pool
- **[VMAXW]** Vitest 5 docs, `maxWorkers`: https://vitest.dev/config/maxworkers
- **[V10742]** vitest-dev/vitest#10742 (merged), compile cache made opt-in, flushed on fork teardown: https://github.com/vitest-dev/vitest/pull/10742
- **[V12135]** vitest-dev/vitest#12135 (merged 2026-12-01), compile cache on by default for forks, Linux only: https://github.com/vitest-dev/vitest/pull/12135
- **[V11901]** vitest-dev/vitest#11901 (open), `fsModuleCache` ENOTEMPTY on Windows: https://github.com/vitest-dev/vitest/issues/11901
- **[V10812]** vitest-dev/vitest#10812 (open), "failed to find the runner" at suite scale on Windows: https://github.com/vitest-dev/vitest/issues/10812
- **[DEVDRV]** Microsoft Learn, Set up a Dev Drive: https://learn.microsoft.com/en-us/windows/dev-drive/
- **[PERFMODE]** Microsoft Learn, Defender performance mode: https://learn.microsoft.com/en-us/defender-endpoint/microsoft-defender-endpoint-antivirus-performance-mode
- **[EXCL]** Microsoft Learn, Exclusions in Defender Antivirus: https://learn.microsoft.com/en-us/defender-endpoint/microsoft-defender-antivirus-exclusions-overview
- **[MPPERF]** Microsoft Learn, Defender performance analyzer: https://learn.microsoft.com/en-us/defender-endpoint/tune-performance-defender-antivirus
- **[WPR]** Microsoft Learn, WPR command-line options: https://learn.microsoft.com/en-us/windows-hardware/test/wpt/wpr-command-line-options
- **[CYG]** Cygwin User's Guide, Highlights, "Process Creation": https://cygwin.com/cygwin-ug-net/highlights.html
- **[MSYS]** MSYS2 wiki, How does MSYS2 differ from Cygwin: https://www.msys2.org/wiki/How-does-MSYS2-differ-from-Cygwin/
- **[REPO]** this repo at `origin/main` e5b0871: `vitest.config.ts`, `package.json`, the test helpers named below
- **[WSL]** our own timings on 2026-12-18, WSL2 on the dev machine, Node 26.15.1, mean of 10 runs

## Summary

Where the suite's process starts come from [REPO]:

- **Runner CLI children.** `packages/runner/test/helpers.ts` spawns `node --conditions=x4-modkit-source src/bin.ts` for every `runner(...)` (105 call sites) and `startRunner(...)` (12). On Windows the runner project runs **one file at a time** (`fileParallelism: false`), so these starts are serial. Each one loads about 125 TypeScript modules through type stripping. [WSL]: `node -e 0` takes 28 ms, `bin.ts --help` 163 ms, and with a warm `NODE_COMPILE_CACHE` 71 ms. **Module loading, not process creation, is most of each start**, and the Windows multiplier applies to both.
- **Git Bash scripts.** `session-start-sync.test.ts` (75 tests) and `merge-into-integration.test.ts` (87 tests) run Git for Windows' `bash.exe` once per test, plus dozens of `git` calls in each test's setup. The scripts themselves use `$(...)`, pipes, `timeout` and `tr`: 24 and 15 command substitutions. Each of those is a Cygwin-style `fork()` in MSYS2. [CYG, MSYS]
- **Vitest workers.** The `forks` pool (the default) starts a Node process per worker and, with `isolate: true` (the default), a fresh one per test file: about 83 files here. [VPERF, VPOOL]
- **npm and npx through `cmd.exe`.** `scripts/pack.ts` runs `npm` with `shell: true` on Windows, and the packed-bin tests run `npx -y …` the same way. Each is `cmd.exe` → `npm.cmd` → `node npm-cli.js`. `npm run contract` chains `npm run build --workspaces`, which starts npm again per workspace. [REPO, NCP]

Ranked candidate levers. "Config" is something a contributor sets with no code change. "Code" is a change for `/to-spec`. The rank is an estimate from where the starts come from, not a measurement.

| # | Lever | Kind | Why it should matter here | Main risk |
|---|---|---|---|---|
| 1 | Call the runner's `main(argv, io)` in-process instead of spawning `bin.ts`, for the tests that don't need a real process | Code | Removes most of the ~117 serial runner starts, each a Node start plus ~125 module loads | It changes a documented test seam (`docs/agents/codebase.md`, Test seams): needs a decision, not just a patch |
| 2 | Pass `NODE_COMPILE_CACHE` through `baseEnv()` (runner and contract helpers) so CLI children can use a cache | Code (tiny) + config | [WSL] cuts a runner start from 163 to 71 ms. Today `baseEnv` drops every variable except a keep-list, so a contributor's `NODE_COMPILE_CACHE` never reaches these children | On Windows the per-file cache layout can cost more than it saves [N66584]; measure, and put the cache on the Dev Drive |
| 3 | Fewer forks in the Git Bash hook and `merge-into-integration.sh`: fewer `$(...)`, pipes and `timeout` wrappers, or a Node rewrite | Code | Every fork in MSYS2 is a copy-based emulation that "will almost certainly always be inefficient under Win32" [CYG] | A rewrite changes what the SessionStart hook depends on |
| 4 | Vitest `pool: 'threads'` for projects whose tests don't need process APIs, and `isolate: false` where files don't leak state | Code (config file) | Worker threads avoid a Node process start per file [VPOOL, VPERF] | `process.chdir()` is unavailable in threads [VPOOL]; `node:ffi` in `win32-processes.test.ts` is untested in a worker. Vitest has open Windows bugs at suite scale [V10812] |
| 5 | `node --run <script>` instead of `npm run`, and `node <npm-cli.js>` instead of `npm` through `cmd.exe` | Config (contributor habit) and code (`scripts/pack.ts`, `contract` and `build` scripts) | Skips npm's own Node start and its `cmd.exe` shell [NCLI, NCP] | `--run` runs no `pre`/`post` scripts and has no `--workspaces` [NCLI] |
| 6 | Defender: keep the repo, `TEMP`, the npm cache and any compile cache on a trusted Dev Drive (performance mode) | Config (map's machine rungs) | Defers scans of files opened there [PERFMODE] | It does not touch `node.exe`, `git.exe` or `bash.exe` themselves, which stay on C: [DEVDRV] |
| 7 | Wait for Node's delay-loaded DLLs [N67098] and a libuv lazy console watcher [UV5389] | Upstream | About 2.6 ms per `node` start on a fast machine [N67098] | Not in any v26 release yet; small |

Ruled out or not worth it:

- **Startup snapshots** (`--build-snapshot`) load one entry point and "can load built-in modules, but not additional user-land modules": you bundle first [NCLI]. That doesn't fit running TypeScript from source under `--conditions=x4-modkit-source`.
- **`--disable-warning`** only stops warnings from being printed [NCLI]. It isn't a start-time lever.
- **`maxWorkers` / `fileParallelism` on 12 threads.** The default in run mode is all available parallelism minus one, so 11 workers [VMAXW]. More won't help. Fewer may help only if the machine thrashes, which the baseline shows. The runner project's `fileParallelism: false` on Windows is for correctness (the X4* probe), not speed [REPO].
- **Vitest's own compile cache.** Vitest 5 turns the compile cache on for `forks` workers only on Linux, and only when a project has at least 10× as many files as `maxWorkers` [V12135]. This repo's 83 files with 11 workers wouldn't qualify, and Windows was left out because of [N66584].

## Node-level levers

### Module compile cache

- `NODE_COMPILE_CACHE=dir`, or `module.enableCompileCache()`, caches V8 code for CommonJS, ES modules **and TypeScript modules** on disk. "This may slow down the first load of a module graph, but subsequent loads of the same module graph may get a significant speedup." Stable since v25.4.0. [NMOD, NCLI]
- For TypeScript the cache also holds the type-stripped output, so a warm load skips stripping. The PR measured about 65% faster loading of a stripped-types fixture. [N56629]
- Default directory: `NODE_COMPILE_CACHE` if set, else `os.tmpdir()/node-compile-cache`. Entries are written only "when the Node.js instance is about to exit", or on `module.flushCompileCache()`. [NMOD]
- Inheritance: setting `process.env.NODE_COMPILE_CACHE` is how the docs say to pass it to workers. For child processes, the variable has to be in the child's environment [NMOD]. **This repo's `baseEnv()` (`packages/runner/test/helpers.ts`) and `runnerCli()` (`contract/tests/helpers.ts`) build the child's environment from a keep-list that leaves it out** [REPO].
- Caveats: the cache is per Node version. It is turned off when `NODE_V8_COVERAGE` or `--experimental-test-coverage` collects coverage. `NODE_DISABLE_COMPILE_CACHE=1` turns it off [NMOD]. v26.8.0 added `NODE_COMPILE_CACHE_READONLY` [NMOD].
- **Windows caveat, the important one.** The cache writes one file per module. On Windows each small-file open goes through the kernel and the filter drivers such as Defender, and that can outweigh the saving. npm 11 already calls `enableCompileCache()`, and a warm `npx --no-install tsc --version` measured 554 ms with the cache against 535 ms without it, with the cache in `%TEMP%` on NTFS. On a Dev Drive it was 520 ms against 537 ms [N66584]. A packed one-file layout (`NODE_COMPILE_CACHE_PACKED=1`) took the same command to about 457 ms, but it is a draft PR in no release [N67707].
- **Vitest and the cache.** Since #10742, Vitest passes a user's `NODE_COMPILE_CACHE` to its workers and flushes it when a fork worker shuts down cleanly. Before that, fork workers were killed with SIGTERM and never wrote their entries [V10742]. The docs list it as a knob: "set `NODE_COMPILE_CACHE` to a directory to reuse compiled bytecode across runs" [VPERF].

So `NODE_COMPILE_CACHE` is a config lever worth one rung on the ladder, with the cache directory on the Dev Drive. On Windows it may come out neutral or slower; [N66584] says that's possible. Its biggest payoff here, the runner CLI children, needs the `baseEnv` code change before it can reach them.

### Other Node levers

- **`node --run`** runs a `package.json` script "intentionally more limited, in order to focus on top performance". It runs no `pre`/`post` scripts and sets no package-manager variables [NCLI]. It saves npm's own Node start. A contributor can use `node --run typecheck` and `node --run lint` today. `test` works too (`vitest`). `build` uses `--workspaces`, so it doesn't.
- **Delay-loaded DLLs** in Node's Windows build: `node -e 0` went from 40.5 to 38.0 ms on an i9-14900K, with 35 DLLs loaded at startup down to 26. Merged to `main`; not in v26.15.1 [N67098]. libuv's lazy console resize watcher (no `user32.dll` when stdout is a pipe) is still open [UV5389]. Both are upstream: nothing to do but upgrade.

## Vitest levers

- **Pool.** The default is `forks`: "Similar as `threads` pool but uses `child_process` instead of `worker_threads`." `threads` "can be faster", but "when using threads you are unable to use process related APIs such as `process.chdir()`", and native addons can segfault. `vmThreads`/`vmForks` run each file in a VM context, with `instanceof` pitfalls across realms; "the VM module is unstable when running ESM code" [VPOOL, VPERF]. No test here calls `process.chdir()` [REPO]. `threads` is a candidate per project. Try it on the projects that spawn children (runner, scripts) last: their cost is in the children, not the worker.
- **Isolation.** `isolate: false` (or `--no-isolate`) reuses a worker across files; it "speeds up tests" when files don't rely on side effects, and can be set per project. It can't be turned off for `vmThreads` [VPERF]. The `install` project already uses it [REPO].
- **`fileParallelism`.** Turning it off can "improve startup time" for some projects [VPERF]. Here it is already off for the runner on Windows, for correctness [REPO].
- **`maxWorkers`.** The default in run mode is "all available parallelism minus one core" (11 on 12 threads); in watch mode, half. A percentage like `'50%'` works [VMAXW].
- **`fsModuleCache`** is on by default and kept in `node_modules/.vitest-fs-cache` [VPERF]. Parallel `vitest` runs clearing an outdated cache can fail on Windows with `ENOTEMPTY` [V11901]. Don't run two suites at once in one checkout while that is open.
- **Known Windows issues.** At suite scale on Windows, whole runs intermittently fail with "Vitest failed to find the runner", possibly tied to a lowercase drive letter in `process.cwd()` [V10812]. Vitest has no Windows-specific performance advice [VPERF, VPOOL]. Nothing found in Node 26 is a Windows start-time regression.

## Spawning

- **`spawn`/`execFile` vs a shell.** `execFile` and `spawn` start the executable directly; `exec`, and `shell: true`, start `process.env.ComSpec` (`cmd.exe`) first, which is one more process. `execFile` is "slightly more efficient than `exec()`" [NCP].
- **`spawnSync` vs `spawn`.** The process cost is the same. The sync form blocks the event loop "until the spawned process either exits or is terminated", and the docs warn the sync methods "can have significant impact on performance due to stalling the event loop" [NCP]. In a test that's only a cost when the file could overlap its own children, e.g. by running independent setup `git` calls concurrently.
- **`.cmd` shims.** `npm` and `npx` on Windows are `.cmd` files, which "are not executable on their own without a terminal" and need `cmd.exe` [NCP]. Since CVE-2024-27980, `spawn` of a `.bat`/`.cmd` without `shell` fails with `EINVAL` [CVE], hence `shell: process.platform === "win32"` in `scripts/pack.ts` [REPO]. `shell: true` with arguments is deprecated (DEP0190) [NCP]. So `npm pack` there costs `cmd.exe` + npm's Node. Spawning `process.execPath` with npm's CLI script skips `cmd.exe`, the shell deprecation and the `.cmd` lookup. npm sets `npm_execpath` to that script when it runs a script, but under `node --run` or a bare `vitest` it isn't set, so the code would have to find it.
- **In-process instead of a process.** The runner's `cli.ts` exports `main(argv, io)` [REPO]. A test that calls it in-process skips the Node start and the module loads (the modules are already loaded in the worker). It gives up what a child gives: a bare environment, its own `cwd`, exit codes and signal handling. `catchInterrupts` traps SIGINT and SIGTERM, and `process.exit` would end the worker. So a few end-to-end tests should keep the real process; the packed-bin smoke tests must.
- **Git Bash.** Git for Windows' `bash.exe` runs on the MSYS2 runtime, which "is in fact based on Cygwin" [MSYS]. Cygwin's `fork` is "a non-copy-on-write implementation": it starts a suspended Win32 process and copies the parent's data, BSS, stack and heap into it, and "will almost certainly always be inefficient under Win32". Spawn-style calls "are much more efficient" [CYG]. Every `$(...)`, pipeline stage and external command (`timeout`, `tr`) in the hook and in `merge-into-integration.sh` pays that, on top of the `git.exe` it runs.

## What Windows adds per process

- **Defender real-time protection** scans files when they are opened, executables included. Performance mode changes "open now, scan now" to "open now, scan later", **only on a trusted Dev Drive** [PERFMODE]. Microsoft says developer tools "should be stored on your C: drive and not in a Dev Drive" [DEVDRV]. So the images of `node.exe`, `git.exe`, `bash.exe` and their DLLs keep synchronous scanning. What the Dev Drive defers is the repo's `.ts` files, `node_modules`, the npm cache, `TEMP` and a compile cache on it.
- **Exclusions.** A process exclusion makes Defender "skip the files that the process opens", not the executable itself: "To exclude the process's executable file itself, add a separate file and folder exclusion for it." Excluding an executable file stops scans of that file, not of what it opens. Even with an exclusion, Defender still does "a minimal evaluation" to see whether it applies [EXCL]. Process exclusions also switch off network protection and ASR rules for that process [EXCL]. That is a security cost to weigh for `node.exe`, which runs arbitrary npm code.
- **Other filter drivers.** On a Dev Drive, Filter Manager attaches only antivirus filters by default; others (e.g. `bindFlt`, Process Monitor's `ProcMon##`, WPR's `FileInfo`) need `fsutil devdrv setfiltersallowed`. `fltmc filters` lists what is attached [DEVDRV]. Process Monitor's own filter is one of them, so it adds cost while it records.

### How to measure each

- **Defender's share:** `New-MpPerformanceRecording -RecordTo <file.etl>` (admin PowerShell), run the workload, press Enter. Then `Get-MpPerformanceReport -Path <file.etl> -TopProcesses 10 -TopFiles 20 -TopExtensions 10`, with `-TopScans` for single scans. The report includes a `SkipReason` column. The recorder runs on WPR; if WPR is already recording, `wpr -cancel -instancename MSFT_MpPerformanceRecording` [MPPERF]. This is the map's Defender-recording ticket.
- **Process creation and image loads in general:** WPR, e.g. `wpr -start GeneralProfile -start CPU -filemode`, run the workload, then `wpr -stop out.etl`, and open it in WPA [WPR]. Process lifetimes, image loads and the CPU of `MsMpEng.exe` show there.
- **File-level detail:** Process Monitor with a filter on `node.exe`/`bash.exe`. Its own filter driver attaches, so use it to see what happens, not to time it [DEVDRV].
- **Start time alone:** time `node -e 0`, `node --conditions=x4-modkit-source packages/runner/src/bin.ts --help` (with and without a warm `NODE_COMPILE_CACHE`), `bash.exe -c :` and `git --version`, 10 runs each, as the map's bench script does. The gap between `node -e 0` and `bin.ts --help` is module loading, which the compile cache and the Dev Drive act on. `node -e 0` itself is process creation plus image scanning, which only Defender settings and upstream Node change.

## What this means for the map

- **Per-process cost that no setting removes:** the image-load and process-creation part of each start (`node -e 0`, `bash.exe -c :`, `git --version`). Dev Drive performance mode doesn't cover executables on C:. Only exclusions (a security trade) or upstream changes ([N67098], [UV5389]) shrink it. The module-loading part, the larger share of a runner CLI start, is where the config levers act.
- **Code changes for `/to-spec`**, in the order above:
  1. Runner tests call `main()` in-process, keeping a few real-process tests. This changes the documented test seam, so it's a design decision.
  2. `baseEnv()`/`runnerCli()` pass `NODE_COMPILE_CACHE` (and `NODE_DISABLE_COMPILE_CACHE`) through.
  3. Fewer forks in the SessionStart hook and `merge-into-integration.sh`, or a Node port of the hook. The map's "one `for-each-ref` instead of a call per worktree" is one instance.
  4. Per-project Vitest `pool`/`isolate` settings, measured per project.
  5. `scripts/pack.ts` and the packed-bin tests spawn npm's CLI script with `process.execPath` instead of `npm`/`npx` through `cmd.exe`, and the `contract` script avoids nested `npm run`.
- **Config for the contributor docs:** `NODE_COMPILE_CACHE` on the Dev Drive (only if the ladder shows it helps), `node --run` for the scripts it can run, and Dev Drive placement of the repo, `TEMP` and the npm cache.
