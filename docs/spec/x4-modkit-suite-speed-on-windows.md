# Spec: suite speed on Windows

Vocabulary follows `GLOSSARY.md`. Decisions follow [ADR 0007](../adr/0007-x4-modkit-is-developed-on-native-windows.md). Every decision below comes from a closed ticket on the map [Make x4-modkit's own development fast on native Windows](https://github.com/ecarlste/x4-modkit/issues/259): the five steps and their order from [Which code changes the map hands to /to-spec, and in what order](https://github.com/ecarlste/x4-modkit/issues/281), and step 4 in full from [How runner tests call main(argv, io) in-process](https://github.com/ecarlste/x4-modkit/issues/282).

## Problem Statement

x4-modkit is developed on native Windows now (ADR 0007), because the modding community works there. A contributor who runs `CI=1 npm test` on a well set-up Windows machine (a Dev Drive, one Defender exclusion, `LANG=C.UTF-8`: `docs/windows-setup.md`) waits about 119 s. The same suite in WSL on the same machine takes 30 s. The suite is already under CI's `windows-latest` bar (167 s), but moving off WSL shouldn't make development slower, and the suite is the workflow with the widest gap.

The gap has three causes, measured on the map:

- **The runner project's files run one at a time on Windows**, 73.8 s of the 119.4 s. The probe for a running X4 sees every `X4*` process on Windows, so one file's running fake game would refuse another file's preflight, and the whole project was made serial to avoid that. Only six of its thirteen files ever name a fake game `X4*`.
- **The runner's tests start the CLI as a Node process about 117 times**, at about 100–160 ms each on Windows, and the bare environment they give it drops any `NODE_COMPILE_CACHE`, so every start compiles the runner's sources again.
- **Git for Windows sets up translations at every start**, about 25 ms per git process, unless the locale is `C`. The scripts tests start about 3,000 git processes. A contributor who hasn't set `LANG=C.UTF-8` pays that in full.

## Solution

Five changes to the suite's config and test helpers, plus one prefactor of the runner's source that changes nothing for users. They land in order, and each is measured on top of the ones before it. One that isn't faster is reverted, not kept. The suite stays green on CI's Windows and Linux jobs throughout, and neither gets slower.

1. The runner's tests split into two projects: the six files that name a fake game `X4*` keep running one at a time on Windows, and the other seven run in parallel. (Superseded by [#296](https://github.com/ecarlste/x4-modkit/issues/296): every runner test file runs in parallel.)
2. The helpers that start the CLI give it a compile cache: the contributor's `NODE_COMPILE_CACHE` when set, else a folder the suite owns.
3. The suite sets `LC_ALL=C` for every process it starts, so git skips its translation setup whatever the contributor's environment.
4. The runner's tests call `main(argv, io)` in-process instead of starting a Node process, except for the few that need a real one.
5. Vitest's `pool` and `isolate` are tried per project, and kept only where faster and green over repeated runs.

## User Stories

1. As a contributor on native Windows, I want `CI=1 npm test` to take as little longer than it would in WSL as the code allows, so that moving off WSL doesn't slow me down.
2. As a contributor on native Windows, I want the speed-up without any machine setup beyond `docs/windows-setup.md`, so that I don't need to know which variables help the suite.
3. As a contributor who hasn't set `LANG=C.UTF-8`, I want the suite's git to skip its translation setup anyway, so that I get the gain the documented setup gives.
4. As a contributor who has set `NODE_COMPILE_CACHE`, I want the runner's tests to use my cache, so that the cache I chose is the one that warms.
5. As a contributor who hasn't set `NODE_COMPILE_CACHE`, I want the runner's tests to keep a cache of their own between runs, so that later runs start faster with nothing to configure.
6. As a contributor, I want the suite's own compile cache inside the repo's dependency folder, so that a fresh `npm ci` or deleting `node_modules` clears it.
7. As a contributor on native Windows, I want the runner's tests that never start a fake game `X4*` to run in parallel, so that they don't wait on each other.
8. As a contributor on native Windows, I want the runner's tests that do start a fake game `X4*` to keep running one at a time, so that one file's running fake X4 never refuses another file's preflight. (Superseded by [#296](https://github.com/ecarlste/x4-modkit/issues/296): each test sees only its own fake game.)
9. As a contributor, I want the fake game built once per suite run, however many projects use it, so that splitting the runner's tests adds no build.
10. As a contributor, I want most runner tests to call the CLI's `main` in-process, so that they don't each pay a Node start.
11. As a contributor, I want an in-process runner test to see exactly what a spawned CLI would: the same bare environment, the same `cwd`, and the same stdout, stderr and exit code, so that the tests still prove what a user gets.
12. As a contributor, I want an in-process runner test never to read my real environment, so that its default profile root is the test's temp home and never my own Documents folder, where my playthrough profiles live.
13. As a contributor on WSL, I want an in-process runner test still to reach the failing stubs of the Windows commands and never the real `tasklist.exe` through interop, so that a test doesn't take seconds a call again (#197).
14. As a contributor, I want an in-process runner test's git to run in the test's environment, not with my global git config, so that my config can't change a result.
15. As a contributor, I want the tests that interrupt, kill or race the runner to keep starting a real process, so that a re-raised signal never kills the test worker and two runs really overlap.
16. As a contributor, I want at least one test to start the real bin and check its exit code and output, so that the bin's own wiring stays proven.
17. As a contributor, I want the packed-tarball tests to keep running the packed bin as a process, so that what npm installs stays proven.
18. As a maintainer, I want the contract tests to keep running the CLI as a process, so that the replay against a release tag keeps testing the shipped bin's contract.
19. As a maintainer, I want a test that fails when the runner's source reads `process.env` or `process.cwd()` anywhere but its bin, so that a later change can't quietly bring back a leak that in-process tests wouldn't notice.
20. As a mod developer using x4-mod-runner, I want the runner to behave exactly as before, so that a change made for the suite's speed never reaches me.
21. As a maintainer, I want each step measured on top of the ones before it, with both numbers on its ticket, so that every kept change has earned its place.
22. As a maintainer, I want a step that isn't faster reverted rather than kept, so that the suite's config carries nothing for nothing.
23. As a maintainer, I want CI's `windows-latest` and Linux jobs green and no slower after each step, so that speeding up Windows locally costs nothing elsewhere.
24. As a maintainer, I want Vitest's `pool` and `isolate` settings changed only where the suite stays green over repeated runs, so that a speed-up never brings state leaking between files.
25. As a contributor reading `docs/agents/codebase.md`, I want the Runner CLI test seam to say which tests run in-process and which keep a process, so that I write a new test the fast way by default.
26. As a contributor reading `vitest.config.ts`, I want each project's comment to say why it runs its files the way it does, so that nobody makes the runner's `X4*` files parallel again on Windows.

## Implementation Decisions

### Order and measuring

- The steps land in the order above. Each is measured on top of the ones before it with the bench kit on the throwaway `bench/windows-dev` branch, under the map's measuring rules (the Measuring note on [Make x4-modkit's own development fast on native Windows](https://github.com/ecarlste/x4-modkit/issues/259)): the bench clone on the Dev Drive, a warm-up and 2 timed suite runs (3 more if they differ by over 10% or end differently), High performance, Armoury Crate stopped. Each step's ticket records the before and after numbers, with per-file times.
- A step that isn't faster is reverted. Step 5 is also reverted for any project where the suite isn't green over repeated runs.
- The measuring needs the dev machine and the user present (admin steps through UAC), so each measured ticket is worked with the user, not unattended.

### Step 1: runner files in parallel on Windows

- **Superseded by [#296](https://github.com/ecarlste/x4-modkit/issues/296):** a test-only setting narrows the runner's probe to a test's own fake install, so the two projects below are one again, and all its files run in parallel. The rest of this step is as it was first built.
- Expected, not measured: on Windows the runner project's 73.8 s in a row, against WSL's 30.1 s for the whole suite.
- The runner project splits in two. One holds the six files that start a fake game named `X4*` (`deploy`, `game-lock`, `packed-bin`, `preflight`, `process`, `tests-xml`) and keeps today's rule: its files run one at a time on Windows, in parallel elsewhere. The other holds the remaining seven and runs its files in parallel everywhere. Both keep the runner's include and exclude rules otherwise (no `*.real-game.test.ts`).
- The fake game stays built once per suite run, shared by both projects, not once per project.
- Which project a file belongs to is decided by whether it names a fake game `X4*`. The config comment says so, so a new file that starts one goes in the serial project.
- Test config, easy to reverse: no ADR.

### Step 2: compile-cache passthrough

- Measured before step 1: 120.3 → 110.3 s (−8.3%), with a warm cache on the Dev Drive. Not yet measured: a cold cache, a cache off a Dev Drive, and the gain on top of step 1.
- The runner test helpers' bare environment and the contract tests' runner helper both pass `NODE_COMPILE_CACHE` through when the suite's environment has it. When it doesn't, they set it to a folder the suite owns under `node_modules/.cache/`, which persists between runs and goes with `node_modules`.
- The contributor docs keep not recommending the variable ([Ladder rung: Node compile cache on the Dev Drive](https://github.com/ecarlste/x4-modkit/issues/276)): this makes it unnecessary for the suite.

### Step 3: locale in the tests

- Measured for `LANG=C.UTF-8` on [Ladder rung: Git for Windows settings](https://github.com/ecarlste/x4-modkit/issues/274): 130.5 → 120.1 s, mostly in `merge-into-integration`, `session-start-sync` and `release`. `LC_ALL=C` cuts each git call a little more than `LANG=C.UTF-8`.
- The root Vitest config sets `LC_ALL=C` in every test worker's environment, so every process a test starts with the inherited environment gets it. The bare environments the runner and contract helpers build carry it too.
- `LC_ALL=C` costs MSYS tools their UTF-8. A test that pipes non-ASCII text through bash would show it: a green run on CI's Windows and Linux jobs is the check.
- It reaches CI and every contributor, whether or not they've set `LANG`.

### Step 4: runner tests call `main(argv, io)` in-process

Expected: about 117 Node starts at about 100–160 ms each, fewer the compile cache of step 2 already cut.

**Prefactor: the runner reads only `io.env`.** Ready at once, blocked by nothing, and no change for users. Three places read the real environment instead of the one `main` is given:

- The Windows commands runner (`reg`, `tasklist`, `cmd`) runs them with the process's own environment, so in-process it would skip the stubs first on `PATH`.
- The Windows variable lookup, used to expand the Documents folder from the registry, reads `%USERPROFILE%` from the process. In-process, the default profile root would become the developer's real Documents folder.
- The git read runs git with the process's own environment, so in-process it would read the developer's global git config and miss step 3's locale.

Each takes the environment from its caller instead, threaded from `io.env` through settings resolution. The launch side's default of the process's environment goes too, since every caller passes one. The bin stays the only place that reads `process.env` and `process.cwd()`, and passes them in as `io` exactly as today.

**The helper.**

- `runner(args, { cwd, env, interop })` keeps its name and its result (`code`, `stdout`, `stderr`). It becomes async and calls `main` in-process, with `io.env` set to the same environment it builds today: the bare base, the test's keys, and the stubs first on `PATH` unless `interop`. It collects `io.out` and `io.err` with the trailing newline the bin adds, so output assertions don't change.
- Its call sites gain an `await`.
- A new `runnerProcess()` starts the real bin, for the bin smoke tests.
- `startRunner` is unchanged.

**What keeps a real process.**

- Every `startRunner` test: the game-lock races, and every test that interrupts or kills the runner. The runner re-raises a caught signal on its own process, which in-process would kill the test worker.
- The packed-tarball tests.
- One or two bin smoke tests through `runnerProcess()`: an exit code with newline-terminated stdout and stderr, and an unknown command's exit 2 through the bin's exit code.
- The contract tests' runner helper, which tests the shipped bin's contract and is replayed against release tags.

**What needs no change.**

- `main` and its `io` type keep their shape.
- `cwd`, stdout, stderr and the exit code already go through `io` and the return value.
- The game lock's and interrupt handling's signal and exit listeners are removed when each call finishes. A failed test's leftover lock is still cleaned up by the exit hook. Every in-process holder shares the worker's pid, which the lock only displays.
- Calls within a file run one at a time, so two in-process `main`s never overlap.

**The guard.** A test that reads the runner's source as text, in the spirit of the Windows stubs test, fails when anything but the bin reads `process.env` or `process.cwd()`. It joins the named internal exceptions in the test seams.

**No ADR.** It's easy to reverse and no surprise once the seam says so. `docs/agents/codebase.md`'s Runner CLI seam is updated in the same change: `runner()` runs `main` in-process, `startRunner`, the packed bin and the bin smoke tests are real processes, and the guard checks that the source reads only `io.env`.

### Step 5: Vitest `pool` and `isolate` per project

- Not measured. Tried last, once step 4 has removed most of the runner's process starts.
- Per project, try the pool (forks, Vitest's default, against threads) and `isolate: false`. Keep a setting only for a project where it's faster and the suite stays green over repeated runs (at least 5 in a row), because `isolate: false` can leak module state between files.
- A setting that holds on Windows but costs CI's Linux jobs time is dropped, or set per platform as step 1 does.

## Testing Decisions

- A good test here checks what a contributor or user gets, not how it's wired. Steps 1, 2, 3 and 5 change config and helpers, not behaviour: the existing suite, green on CI's Windows and Linux jobs, is their test, and the bench numbers are their proof.
- The prefactor is proven by the existing runner tests passing unchanged. It's a refactor through the Runner CLI seam they already drive. The guard test keeps it true.
- Step 4 moves the Runner CLI seam, and it's the only seam that moves. The runner tests keep their assertions on code, stdout and stderr. Only the helper underneath changes, plus `await`. Prior art: the MCP tests' in-process `connect`, which drives the server through its interface without a process.
- The bin's wiring is still covered by the smoke tests, the packed-tarball tests and the contract tests' process runs.
- Prior art for the guard: the Windows stubs test, which reads the runner's source as text against a table.
- No new test drives the compile cache, the locale or the project split: their effect is speed, which the suite can't assert without flaking. The bench is where they're checked.

## Out of Scope

- **The SessionStart hook in Node:** its own spec, from the map's code-changes ticket.
- **`npm audit` in CI, then `audit=false` locally:** its own ticket.
- **Raising the Windows test timeouts** (`session-start-sync`, `check-patches`, `cache`): dropped while the suite passes. Reopen if one starts failing.
- **Running npm through `process.execPath`, or removing nested `npm run`:** the contract gate already matches WSL.
- **Speed of x4-modkit for its users on Windows:** the next effort, [Speed for x4-modkit's users on Windows](https://github.com/ecarlste/x4-modkit/issues/258).
- **Putting the bench script in the repo:** it stays on the throwaway `bench/windows-dev` branch.
- **Changing the runner's behaviour for users:** nothing here does.

## Further Notes

- The numbers this spec starts from are the dev checkout's, at `71f405f`: suite 119.4 s (passing) against the CI bar's 167 s and WSL's 30.1 s ([Confirm the destination on the dev checkout](https://github.com/ecarlste/x4-modkit/issues/280)). Most of the remaining gap is the runner's serial files (step 1). Of the per-file time, `scripts/test` holds most of the process-start cost (+66.5 s against WSL), which step 3 trims and no step here removes.
- Never run anything against the user's own X4 playthrough profile (91000001). Step 4's prefactor is what keeps in-process tests from reaching the real Documents folder at all.
