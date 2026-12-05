# Game-test runner inventory

Research for [#121](https://github.com/ecarlste/x4-modkit/issues/121), under the map [#118](https://github.com/ecarlste/x4-modkit/issues/118). Facts only: what the three repos' in-game test runners do today, where they agree and where they differ, and what bugs they have hit. No design decisions.

Sources, all read from git (no checkout changed):

- **pirates:** `x4-pirates-life-mod` `main` at `1cde4b2`.
- **bounty-hunter (BH):** `x4-swi-bounty-hunter` `main` at `f8d00da`.
- **headhunter (HH):** `x4-headhunter-swi-patch` `main` at `cac3cbb`, and the unmerged `spec/42-self-test-runner` branch at `c2bd5fd` (the self-test runner exists only there).
- **x4-modkit:** `origin/main` at `24a51ec`.

Paths below are relative to each repo's root.

## Summary

| | pirates | bounty-hunter | headhunter (`spec/42`) |
|---|---|---|---|
| Entry point | `make game-test` (WSL) → `tools/game-lock.sh` → `powershell.exe … tools/run-game-tests.ps1` | `make game-test` (WSL) → `powershell.exe … tools/run-game-tests.ps1`, then `node tools/log/game-check.ts` | `npm run selftest` (`tools/selftest/cli.mjs`) → `bash tools/play/play.sh --checks --selftest` |
| Runner language | PowerShell (Windows side), bash for the lock | PowerShell (Windows side), TS for the log check | bash + Node, all on the WSL side |
| Game lock | Yes: owns `game-lock.sh`/`.ps1` | **No** (no lock code on `main`) | Yes: sources pirates' `game-lock.sh` by path |
| Install | X4 8.00 NoSteam copy, `X4_nonsteam.exe` | same copy and exe | same copy and exe |
| Profile (`-personalfolderid`) | `90000301` | `90000201` | `90000401` |
| Test code shipped how | Dev-only test extension copied into `extensions/` per run, removed after | same pattern | Check helper + self-test gamestart extensions installed permanently by `npm run install-patch`; switched on/off per run in the profile's `content.xml` |
| What is a test | An MD cue listed in `$Tests` (`tests/game/apirateslife_tests/md/apirateslife_tests.xml`); Gherkin features are a non-executed test plan whose tags name tests | An MD cue listed in `$Tests` (`tests/game/swibh_tests/md/swibh_tests.xml`), plus runner-judged and TS-judged checks | An entry in `Tests.$list` (`checks/hh_swi_checks/md/hh_swi_tests.xml`) |
| Log marker | `[apirateslife-test]` | `[swibh-test]` | `[hh-swi-check]` |
| End of run | `DONE` line, then MD quits; runner closes X4 30 s later if still up | same | MD `quit_to_desktop`; runner waits for the process to exit, or kills it (limit, player death, second game start) |
| Verdict | Runner parses PASS/FAIL lines + 3 log checks; JUnit + Markdown reports | Runner parses PASS/FAIL + T12 + error check; JUnit + Markdown; then TS log checks | `tools/log-reader/cli.mjs` over a copy of the log: verdicts + failure rule with `known-harmless.json` |

## Lock protocol

**pirates owns it.** Spec in `tools/README.md` ("The game lock", "The line", "Limits"); implemented twice, `tools/game-lock.sh` and `tools/game-lock.ps1`, kept in step.

- **File:** `<X4_PATH>/game.lock`, per install, not per machine. UTF-8 `key=value` lines, LF: `token`, `what`, `repo`, `branch`, `pid`, `host` (`wsl|windows|linux`), `started`, `heartbeat=<n> <UTC>`. Only `token` and "the file keeps changing" matter to the protocol.
- **Line (queue):** folder `<X4_PATH>/game.queue/`, one ticket per waiter named by a zero-padded number (`000042`), created exclusively; highest + 1. FIFO by ticket number, no clock comparison. Waiters rewrite their ticket every poll; a ticket ahead unchanged for `X4_GAME_LOCK_STALE` (own clock) is dropped.
- **Take:** only the first in line; exclusive create (`CreateNew` / `noclobber`), write lines, then delete own ticket.
- **Hold:** rewrite (heartbeat) at least every 10 s; bash forks a background heartbeat process; the PS runner calls `Update-GameLock` on each 2 s log poll.
- **Rewrite:** write `<name>.<pid>.tmp` and rename over (`mv -f`, `File.Move` overwrite, `MoveFileEx`), never truncate-in-place, never .NET `File.Replace`. On Windows a reader holding the file blocks the rename (also from WSL on drvfs: "Permission denied"); the first write after taking the lock retries every 20 ms for ~1 s, then fails the run.
- **Crashed holder:** lock text unchanged for `X4_GAME_LOCK_STALE` (default 60 s) as seen by the first in line, re-read, still same → delete and take. Empty or token-less lock counts as stale; a missing file does not.
- **Release:** delete only if `token` is still ours.
- **Hand-down:** `X4_GAME_LOCK_TOKEN` env (added to `WSLENV` for Windows children). A nested tool with a matching token goes ahead without queueing and leaves deletion to the holder. Chained runs each rejoin the back.
- **Settings (env only):** `X4_GAME_LOCK_WAIT` (unset = no limit, `0` = refuse if held or anyone queued), `X4_GAME_LOCK_STALE` (60; must match across repos since holders beat every STALE/6), `X4_GAME_LOCK_POLL` (5).
- `make game-queue` (`game-lock.sh --queue`) prints holder and line.
- **Limits stated in the doc:** doesn't cover a game started by hand (the runner's process check refuses while `X4`/`X4_nonsteam` runs); a pre-queue taker can cut the line.
- **Hold budget** (`docs/testing.md`, "Keep each hold short"): about 5 min per hold. The runner refuses a `-Test`/`-Repeat` selection whose worst case (55 s game start + each run's `<Name>_Timeout`, at 1× for combat tests and ⅙ under SETA otherwise; 5 min for a test with no timeout cue) exceeds 5 min, unless `-LongHold`. `make game-proof` (`tools/game-proof.ts`) splits a batch into calls sized from `-HoldEstimateOnly`, each rejoining the line.

**bounty-hunter:** no lock. `git grep 'game.lock\|game-lock'` on `main` finds nothing; `tools/run-game-tests.ps1` only refuses if the game process is already running. pirates' README says BH's runner "can copy it" and HH's `play.sh` comment says "swibh adopts too", but BH `main` hasn't.

**headhunter:** `tools/play/play.sh` (on `main` and the branch) sources `$GAME_LOCK_SH`, default `~/workspace/x4-pirates-life-mod/tools/game-lock.sh`, dies if missing, then `game_lock_acquire "$X4_PATH/game.lock" "play 90000401"` with `trap … EXIT` release. The lock is held until X4 exits. HH's play tests skip without that script (`7359e50`).

## Test profile and the NoSteam 8.00 copy

All three run the same install: `E:\SteamLibrary\steamapps\common\X4 Foundations - 8.00` (pirates `docs/environment.md`; HH `play.sh` default `X4_PATH`), started by `X4_nonsteam.exe` directly, no Steam. NoSteam passes arguments through; `X4.exe` hands over to Steam and drops them (pirates `docs/research/automated-game-testing.md`, first runs; commit `123daba`). The NoSteam download is kept in `E:\x4-dev\nosteam-8.00\`. `-personalfolderid` gives a separate profile only with a numeric id; anything else falls back to the root profile (the real playthrough's) (pirates `docs/environment.md`; both PS runners refuse a non-numeric id).

| | pirates | BH | HH |
|---|---|---|---|
| Settings source | param → env → `deploy.config` (main checkout's for a worktree; `tools/deploy-config.ps1` reaches WSL worktrees via `\\wsl.localhost`) | param → env → `test.config` | env with defaults hard-coded in `play.sh`; `X4_PROFILE_ROOT` default `/mnt/c/Users/…/Documents/Egosoft/X4` |
| Keys | `X4_PATH`, `X4_EXE`, `X4_PROFILE_ID`, `X4_PROFILE_ROOT` | same four | `X4_PATH`, `X4_EXE`, `X4_PROFILE_ROOT`; profile id fixed `90000401` |
| Profile setup | `-PrepareProfile`: create folder, copy root `content.xml`/`config.xml` if absent (root read only), switch on SWI, `apirateslife`, `apirateslife_tests` | `-PrepareProfile`: same, switching on SWI and `swibh_tests` | Manual first launch to make `config.xml`; `play.sh` then **rewrites `content.xml` whole** from ON/OFF lists and forces `<uisafemode>false</uisafemode>` in `config.xml` |
| Other mods | Every run switches off, in the test profile, every installed extension except Egosoft DLCs, SWI and ours; `swi_only_run` log check verifies | Not enforced; report lists extensions on in the profile | `play.sh` dies if any installed non-DLC extension is in neither list; HH and SirNukes must be `enabled="0"` in the install's own `content.xml`; profile's own `extensions/` must be empty |
| Preflight | `-PreflightOnly` (exe, numeric id, SWI installed, profile ready, no X4 running), run before deploy (`604c998`) | Checks inline before launch | Checks in `play.sh` before taking the lock; also dies if `extensions/swibh_tests` is left over from a killed BH run (it hijacks the main menu) |

SWI's own `content.xml` says `enabled="0"`, so a fresh profile starts with SWI off, and a test extension depending on SWI is then off too (pirates and BH READMEs).

## Launch arguments

- pirates: `-skipintro -disablesound -debug all -logfile debuglog.txt -scriptlogfiles -personalfolderid <id>` (one builder, one `Start-Process`; `-disablesound` added in `1dcd11d`, found in the 8.00 exe's switch table, leaves `config.xml` alone).
- BH: same without `-disablesound`.
- HH: same without `-disablesound` (`ARGS=(…)` in `play.sh`); launched from bash via WSL interop (`./X4_nonsteam.exe "${ARGS[@]}"` in `$X4_PATH`), backgrounded with `&`.
- BH `run-trials.ps1` (hand-flown, no autostart): `-debug all -logfile debuglog.txt`, waits for exit.

The log lands at `<profile root>/<id>/debuglog.txt`. Both PS runners move the previous one to `debuglog.previous.txt` first. HH's copier names each copy from the log's first line (`Logfile started …`), so a relaunch never overwrites an older run.

## Getting into the test game

All three use the same autostart shape (BH and HH copied pirates'): a `ui.xml` addon loading a Lua file in `menus`, which on the `startmenu` module calls `NewGame("<gamestart>")` 1 s after load and logs via `DebugError("[<marker>] autostart: …")`. `DebugError` is Lua's only logger that reaches `debuglog.txt`, so these lines show as `[=ERROR=]`. The test extension depends on version 800 and `SW Interworlds` so it loads after SWI, whose `libraries/gamestarts.xml` does `<replace sel="//gamestarts">` and would wipe an earlier-added gamestart.

- pirates: gamestart `apirateslife_test` (SWI galaxy); release sessions use `apirateslife_release_test` via a second extension; the runner rewrites the Lua's gamestart line to `nil` for a load session.
- BH: gamestart `swibh_test` in SWI's one-sector showcase galaxy (`sws_galaxy_macro`), god and jobs off, `nosave`.
- HH: two separate extensions, `hh_swi_selftest_showcase` (showcase galaxy) and `hh_swi_selftest_universe` (full SWI galaxy); at most one is on per run, since an autostart takes the main menu. A third, `hh_swi_selftest_real_timings`, only sets a global flag.

## How each knows a run has finished

**pirates** (`Watch-GameRun`): poll every 2 s. Per poll: note `HasExited` **before** reading the log (fix `476bbf2`), read the log with shared read (`FileShare.ReadWrite`), print new results. Ends on, in order: `[apirateslife-test] DONE` seen after `RUN START` → `finished`; process exited → "the game exited early"; no log file within `-LaunchTimeoutSeconds` (60) → "did -personalfolderid take?"; past `-TimeoutSeconds` (1200, 2400 for the release tier). After `finished` it waits up to 30 s for X4 to quit itself (MD's `Quit` cue), then `Stop-Process -Force`. Phase timings (menu, tests, done) come from first sightings of `Game initialisation time until start menu`/autostart, `RUN START`, `DONE`.

**BH**: the same loop, copied from pirates before the `476bbf2` fix: it reads the log first and checks `HasExited` after (`tools/run-game-tests.ps1` ~line 482), the ordering pirates fixed as a race. MD quits 2 s after `DONE`.

**HH** (`play.sh`): no `DONE`-driven end. The MD runner logs `test run: N passed, M failed, K skipped` and then `quit_to_desktop`; `play.sh` loops every 1 s on `kill -0 $pid` (the WSL interop process) and stops on:
- run past its limit (`HH_SELFTEST_LIMIT`; 5400 s showcase, 7200 s universe, 43200 s with `--real-timings`) → `taskkill.exe /IM X4_nonsteam.exe /F`, exit 124;
- this session's log (newer than a temp marker file) contains `Game Over - Player has died`, or more than one `Starting new game using gamestart 'hh_swi_selftest_` → kill, exit 125 (after a death X4 starts a new game and the autostart reruns the whole queue: showcase run 9, `e660873`).

Then `selftest/cli.mjs` copies the log once to `.scratch/logs/runN-debuglog.txt` (`tools/logs/copy-log.mjs`) and runs the log reader on the copy. The reader fails a run with no closing `test run:` line ("stalled, or X4 quit or was killed") and any test with `start` but no verdict. A process probe exists separately (`tools/logs/x4-running.mjs`: `tasklist.exe /FI "IMAGENAME eq X4*"`).

## What counts as a test

**pirates.** A root MD cue fired by `event_cue_signalled`, listed one per line in `$Tests` in the `Run` cue; it signals `Report` once with `table[$name, $ok, $detail]` (+ `$outcome` for a split verdict). `NextTest` runs them one at a time, resets a completed cue for `-Repeat`, and clears escape pods between tests. `$ReleaseOnly` (left out of the PR tier) and `$ReleaseRuns` (`[test, runs, passes needed]` pass bars) sit beside it. The runner's `-Test`/`-Repeat`/tier selection works by rewriting `$Tests` in the installed copy only, so the list's layout is load-bearing. `tests/python/test_game_tests_list.py` checks the lists against the cues. Tests run under SETA 6×; a combat test calls `MarkCombatTest` first and runs at 1×.

The runner adds its own log checks, reported like tests: `load_order_after_swi` (from the file-signature trace: SWI's copy of each shared file read before ours), `clean_log` (no error/warning line mentioning `apirateslife`, excluding `[apirateslife-test]` and signature lines), `swi_only_run` (no files read from extensions other than DLCs, SWI and ours). Release sessions (`-Release`) add `existing_save_loads`, `save_plays_without_mod`, and per-session `clean_log (session N)`.

Gherkin `tests/game/features/*.feature` are **not executed** ("Nothing executes the feature files; the steps live in the tests", `docs/testing.md`, Test plan). Each scenario is tagged with the game-test or unit-test names that cover it, or `@pending`/`@manual`. `tools/check_test_plan.py` enforces: every tag names a test, every game test (including the `New-LogCheck` names, read from the runner) has a scenario. `tools/check_test_plan_changes.py` fails a PR changing a spec or game test without the feature file unless the body says `Test plan: no change`. `tools/test_plan_docs.py` renders `docs/test-plan/` and the release checklist from `@manual`/`@pending`.

**BH.** Same `$Tests`/`Report`/`table[$name,$ok,$detail]` harness (`make check` fails if `$Tests` and root cues differ). Extra line kinds: `INFO <test>: …` (measured numbers), `VERDICT <test>: …` (answer to a test-plan question, not pass/fail), `HOOK <text>` (lines from diff hooks outside tests). The runner judges one test itself after `DONE`: `t12_diff_patch` (both `HOOK T12` lines present, no error naming `kuertee_emergent_missions`). After the runner, `node tools/log/game-check.ts tests/game/debuglog.txt` reads the `[swibh] {json}` log events with the repo's schema parser (`tools/log/parse.ts` `readLog`) and checks the `engagement` and `hunt_log` tests' events; it prints `PASS/FAIL engagement log`, `PASS/FAIL hunt_log log` and fails `make`. `-Manual` mode installs without the autostart for a human-loaded existing save and prints `EXISTING SAVE PASS/FAIL`.

**HH.** An entry in `Tests.$list`: `table[$id, $row, $cue, $runs = ['showcase', 'universe'], …]`; several entries can share a cue with different params. Instantiated cue, `Report` once, clears its fixtures. Limits are multiples of the timing switch (`Runner.$timer`, `Runner.$lifetime`), with `Sure_Kill`'s fixed 15 s/10 min the one exception. Each test maps to a row in `docs/verification.md`. A test proving a fix must be **seen to fail** on a named build without the fix. `--only=<ids>` runs a subset: `cli.mjs` validates ids against `Tests.$list` for that run kind, `play.sh` writes them into a generated MD file `extensions/hh_swi_checks/md/hh_swi_selftest_only.xml` (MD can't read the command line) and deletes it on exit; the rest log `SKIP: not in --only`. A partial run "is never a verdict". The menu's "Run self-tests" row runs them in a live game without quitting.

## PASS/FAIL report formats

**Log line grammars**

- pirates: `[apirateslife-test] RUN START <n> tests`; `PASS|FAIL <name>[ outcome=met|missed]: <detail>`; `DONE passed=<n> failed=<n>`; plus `SETA was off…`, `SAVED`, `SAVE FAILED:`, `LOADED`, `trace:` and `combat trace` lines.
- BH: `[swibh-test] RUN START <n> tests`; `PASS|FAIL <name>: <detail>`; `INFO`, `VERDICT`, `HOOK`; `DONE passed=<n> failed=<n>`.
- HH: `[hh-swi-check] test <id>: start`; exactly one `test <id>: PASS|FAIL|SKIP: <expected> / <saw>`; last `test run: N passed, M failed, K skipped`; notes start `self-tests:` (including `partial run (--only)…`, `the player was ejected…`, `real timings…`, `SETA on|off`). Logged via `debug_text` through `md.HH_SWI_Checks.Log`, so lines carry X4's `[Scripts] <t> *** Context:md.HH_SWI_Checks.Log<inst:…>:` prefix.

All parsers skip X4's `* Expression:`/`* Action:` continuation lines, which can quote the markers (pirates `123daba`: the runner had read a `DONE` quoted in a script error).

**Outputs**

- pirates: console per result as it arrives; `tests/game/results.xml` (JUnit), `tests/game/report.md` ("### Game tests: passed|FAILED, k of n", table `Test | Result | Detail`, pass-bar tallies "k of N, needs M", tier and over-budget warning, timings, errors); per-run traces `tests/game/runs/[<label>/]<test>-<n>.log` (`[apirateslife]`, `[apirateslife-test]`, `[DEBUG-` lines split at each PASS/FAIL, unfinished tail named `unfinished`); `-RunsLabel`/`-RunsAppend` for batches; `tools/summarize-game-runs.ts [--totals]`. `make game-test-report` (`tools/post-game-test-report.sh`) posts `report.md` as a PR comment and a `game-tests` (or `game-tests-release`) commit status, only for the PR's latest commit, clean tree, whole tier. Exit 1 on any failed test, unfinished run, or failed log check.
- BH: console; `results.xml` (JUnit, with a synthetic `run` testcase carrying run problems); `report.md` (results table, "Verdicts", "Measured", phase timings, "Run problems", errors, and EM `CapRewardBasedOnMissionTarget` errors listed separately); copy of the log at `tests/game/debuglog.txt` for `game-check.ts`. No PR posting.
- HH: no JUnit/Markdown. The reader prints each `[hh-swi-check]` line with its line number, each error naming Head Hunter/patch/helper as `harmless <n>` (with the entry's `why` once) or `FAIL <n>`, then `self-tests: P passed, F failed, S skipped`, each verdict, and `<n> failing[, in a partial run (--only): not a verdict…]`. Exit 0/1, 2 if unreadable. `npm run selftest` exits with the reader's code, or 1 if `play.sh` failed. Results are recorded by hand in `docs/verification.md`.

**Run-level failure rules**

- pirates/BH `Get-RunProblems`: tests never started (with hints: main menu never appeared / autostart never ran / never reached `RUN START`), no `DONE`, fewer results than `RUN START <n>`, any FAIL, error lines.
- HH reader: any FAIL, a `start` with no verdict, no closing `test run:`, ejected/dead player, any non-harmless error line. "A PASS with a new MD error in the same log is still a failed run."

## Expected-log-line assertions and error allowances

These are two different things in the repos:

- **Allowances** (errors that may appear without failing):
  - pirates `AllowedErrors` per release session in `Get-ReleaseSessions`: exact strings compared after stripping `[channel] time `; matched lines move from `Errors` to `Allowed` and are counted in `clean_log`'s detail. Only session 3 has any (two "can't import the capture order" errors). Repo-mapping already maps this to core `log` entries with `when.labels`.
  - BH `CapErrors`: error lines mentioning `CapRewardBasedOnMissionTarget` (and their `*` continuations) are pulled out of `Errors` and reported separately as "T01 data, not a harness failure". The runner's own error rule only counts lines mentioning `swibh`. Repo-mapping lists `CapErrors` as "a test assertion, not an allowance", out of scope for core.
  - HH `tools/log-reader/known-harmless.json`: entries `{match, line, where, why}`, regex against the full line; already mapped to core `log` entries (`where` folds into `reason`).
- **Expected lines** (assertions that a line must appear):
  - BH `Get-T12Result`: requires `HOOK T12 kEMissions*` and `HOOK T12 CapRewardBasedOnMissionTarget*`; `-Manual` requires a `T12 CapRewardBasedOnMissionTarget` hook after `H13 event_game_loaded`.
  - BH `tools/log/game-check.ts` / `game-check-hunt.ts`: structured assertions on parsed `[swibh]` JSON events (paired engagement start/end, hunt keys, reasons, hits; every hunt event type with set-up values, one `hunt.end` per hunt), scoped from the `INFO engagement: begins at t <x>` line.
  - pirates log checks `load_order_after_swi` and `swi_only_run` assert on X4's file-signature trace; release checks assert `SAVED`/`LOADED` handoffs between sessions.
  - HH: every assertion lives in MD; the reader only checks verdict structure.

## WSL ↔ Windows handoff

- **pirates:** `Makefile` `GAME_TEST_RUNNER ?= powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$(wslpath -w tools/run-game-tests.ps1)"`. `make game-test` runs `-HoldCheckOnly` first (before queueing), then `tools/game-lock.sh --what game-test -- make game-test-locked`, which exports `WSLENV=…:X4_PATH:X4_EXE:X4_PROFILE_ID:X4_PROFILE_ROOT` (plus `X4_GAME_LOCK_TOKEN` added by the lock), runs `-PreflightOnly`, `./deploy.sh --working-tree`, then the runner with `-Commit/-Branch/-Dirty` from WSL git. The PS runner converts `/mnt/x/…` paths (`ConvertFrom-WslPath`) and reads a worktree's main-checkout `deploy.config` over `\\wsl.localhost\<distro>`. Reports are written back into the repo from Windows.
- **BH:** `POWERSHELL ?= powershell.exe -NoProfile -ExecutionPolicy Bypass -File` with `wslpath -w`; settings from `test.config` read by PS; the runner copies the log into the repo (`tests/game/debuglog.txt`), then WSL Node reads it. `tools/wsl-path.ts` `fromWindows` maps `E:\…` to `/mnt/e/…`.
- **HH:** no PowerShell. bash runs the Windows exe through WSL interop, reads and writes the profile and install over `/mnt/c`, `/mnt/e`, kills with `taskkill.exe`, probes with `tasklist.exe`. Test seams: `X4_LAUNCH`, `X4_KILL`, `X4_PROBE`, `PLAY_SH`, `HH_LOGS_DIR`, `HH_LOG_POLL_MS`.

## Bugs hit (from fix commits and run notes)

**pirates runner and lock**

| Commit | Bug |
|---|---|
| `123daba` | `X4.exe` hands over to Steam and drops arguments; first launch from outside Steam showed a one-time Steam prompt; harness ran 0 tests because sub-cues start when the parent's conditions are met, not after its `delay`; `set_timewarp_factor` takes a time (`6s`); runner read a `DONE` quoted in a script error's `* Expression:` line |
| `476bbf2` | Race: poll read the log, then checked `HasExited`; a game that wrote its last lines and quit in between ended "exited early" with results never printed (flaky Pester test in CI) |
| `604c998` | `make game-test` deployed before the runner's setup checks, so a bad config synced into the game folder first; added `-PreflightOnly` |
| `e4ac4a5` / docs | Mod loaded before SWI, so SWI's block replaced the patched one; test extension must depend on SWI to load after its `gamestarts` `<replace>` |
| `d851527` | Trace split dropped `[DEBUG-*]` probe lines; a 5-min probe run came back empty (#272) |
| `93d122d` | An empty 0-byte `game.lock` never went stale (`[ -n "$seen" ]`), so two queued runs waited 3 h 20 min; both twins had it |
| `9f8db60` | Ticket/lock rewrites truncated then ran two `git` calls before writing, so waiters read blank holder fields (flaky deploy test) |
| `0105ce2` | PS twin still truncate-wrote; moved to temp + rename; readers retry sharing violations 5×20 ms |
| `590386c` | PS: a failed first write after `CreateNew` was swallowed, looping on its own lock for a 60 s stall |
| `1cde4b2` | bash: failed first write ignored (caller's `||` disabled `set -e`), run went on holding an empty lock; measured that a Windows reader blocks `mv -f` from WSL on drvfs |
| docs (#216, #195) | A batch on an empty queue held the game 25 min 49 s while four sessions queued, which led to the 5-min hold budget and `game-proof` |
| docs (#272) | SETA came back on ~2 s after `MarkCombatTest` turned it off in the first test of a run; `KeepSetaOff` added, waits 3 s between toggles |

**BH**

| Commit | Bug |
|---|---|
| `a4a2b6b` | A diff on another extension's file placed in the test extension's `md/` was loaded as a new script ("Ignoring root node 'diff'"); X4 8.00 patches extension files by path, so it moved to `extensions/starwarsmod_m1/md/`. Runner's count also included its own `t12` result |
| `5adb825` | MD string table keys need a leading `$`; earlier tests' cleanup wrote `player.loss` lines that the `hunt_log` check counted |
| README | `engagement` failed 1 in 4 runs (AI combat flaky); a killed run leaves `extensions\swibh_tests` installed, and its autostart then hijacks every SWI profile's main menu (HH's `play.sh` guards against exactly this) |
| code | Lacks pirates' `476bbf2` read-after-exit fix, the game lock and `-disablesound` |

**HH (`spec/42` runs)** — runner-level ones; MD authoring lessons are in `docs/agents/selftest-lessons.md` on that branch:

| Commit / run | Bug |
|---|---|
| `5eaf4e8` (first showcase run) | A cue resetting itself with its conditions still true refired in the same frame and froze X4; only the limit ends such a run |
| `e660873` (showcase run 9) | The player died in a space suit; X4 started a new game and the autostart reran the queue; runner now keeps the player alive (min hull 25 %, oxygen paused, teleport) and `play.sh` kills on death or a second game start |
| `9749c7a` (universe partial run 1) | The generated `--only` MD file named the flag with `--` in an XML comment; X4 refused the whole file |
| `6b1273a` (showcase run 14) | `@$x?` refused at load; the reader failed the run on the load error |
| `e26efe0` (showcase run 11) | A test read a missing text id on purpose; that's a script error, which the reader fails |
| `542c9aa` (partial run p4) | A `Hunter_Pick` listener ending the test in Head Hunter's frame cleared fixtures under `SpawnHunters` |
| `e035c0a` (real-timings run 1) | Limits scaled with `HunterTimer` were wrong for kills; `Sure_Kill` limits fixed at 15 s/10 min |
| known-harmless additions | Upstream Head Hunter errors (null holomap text, shield/weapon mods on SWI ships, voiceless leader, gate-distance sort) allowlisted with a `why` and, where temporary, an issue |

## What x4-modkit core already provides

From `docs/spec/x4-modkit-core-and-mcp.md` ("Debug log", "Allowlist", "Checks") and `packages/core/src/log.ts`, `check-log.ts` on `origin/main`:

- `readLog(path)`: one launch's log → header (`Logfile started` wall clock, game version, build) and lines (channel, level, game time, text; `*` continuations joined). Throws `log-unreadable`.
- `scopeLog`/`LogScope`: whole launch, `{ marker, occurrence? }` (from a line containing `marker` to before the next; default the last), or `{ from, to }` game-time window.
- `fileReadTrace(lines, stack?)`: the `Failed to verify the file signature … (error: NN)` lines in order, tagged with layer. This is the raw material of pirates' `load_order_after_swi` and `swi_only_run` checks, but core has no load-order or only-these-layers judgement itself.
- Ownership: a line belongs to a layer when it names one of the layer's names (folder, content id, MD script, aiscript), from the stack.
- `judgeLog(lines, allowlist, { stack, labels, levels })` / `checkLog(opts)` / MCP `read_log`: each line at a judged level (default `["error"]`) is `allowed` by the first active `log` entry whose regex matches its prefix-stripped text, else `unallowed`. `log` entries: `{ match, example }` with required `reason`, optional `issue`, `when: { version, layers, labels }`; labels are opaque caller strings (`#49`). Log entries are never stale, only unused.
- The spec states (story 88 and "Out of scope") that core gives the future runner log reading, scoping and judging but **no game launching**, and that the runner owns the game lock. `x4.env` runner keys (`X4_EXE`, profile, lock) are left to the Agents map; the format leaves room.
- `docs/repo-mapping.md` marks as out of scope for core (Agents map): pirates `run-game-tests.ps1`, `game-lock.*`, Gherkin features; BH `run-game-tests.ps1`, `run-trials.ps1` ("`checkLog` for judging; launching stays"), BH `game-check*.ts` and `CapErrors`. It marks as already replaced/covered: pirates `AllowedErrors` (→ `log` entries with `when.labels`) and HH `log-reader` + `known-harmless.json` (→ `checkLog`/`read_log`).

Not in core: test-verdict parsing (PASS/FAIL/SKIP grammars, `RUN START`/`DONE`/`test run:` structure), end-of-run detection, process control, profile/`content.xml` management, test-extension install, the lock, report writing (JUnit/Markdown/PR status), per-run traces.

## Where they agree and differ (fact list)

Agree:
- Same 8.00 NoSteam install and exe, numeric per-repo profiles, `-skipintro -debug all -logfile debuglog.txt -scriptlogfiles -personalfolderid <id>`.
- Lua autostart via `NewGame()` on `startmenu`, logging through `DebugError`; MD runs tests one at a time and quits the game itself.
- Every run's verdict comes from `debuglog.txt` lines with a repo marker; `* ` continuation lines are skipped.
- A run fails on unstructured errors naming the repo's own code, with some form of allowance.
- Windows-only, local, not in CI (pirates and BH test runner logic in CI with Pester; HH with Node stubs).

Differ:
- Lock: pirates owns, HH borrows by path, BH none.
- Orchestration side: PowerShell on Windows (pirates, BH) vs bash/Node in WSL (HH).
- Test extension lifecycle: copied in/out per run (pirates, BH) vs installed once, toggled in the profile (HH).
- Profile control: switch named extensions on and others off (pirates), switch on only (BH), rewrite whole `content.xml` + `uisafemode` (HH).
- End signal: `DONE` + 30 s grace (pirates, BH) vs process exit + limit/death/second-game kill (HH).
- Verdict vocab: PASS/FAIL (+ `outcome=met|missed`) (pirates); PASS/FAIL + INFO/VERDICT/HOOK (BH); PASS/FAIL/SKIP with `start` lines and `<expected> / <saw>` (HH).
- Repeats and rates: pirates has `-Test`, `-Repeat`, tiers, pass bars, `game-proof`, hold budget; BH none; HH `--only` partial runs and showcase/universe/real-timings run kinds.
- Reports: JUnit + Markdown + PR status (pirates), JUnit + Markdown (BH), console reader only (HH).
- Test-plan link: Gherkin tags (pirates), `test-plan.md` T-numbers (BH), `docs/verification.md` rows with seen-to-fail builds (HH).
