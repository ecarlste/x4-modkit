# x4-mod-runner

The game-test runner for [`x4-modkit`](https://www.npmjs.com/package/x4-modkit): it launches X4: Foundations on a test profile it owns and runs a mod's in-game tests, without touching your playthrough.

Needs **Node 26 or later**, and runs on Windows or on WSL (launching the game through interop).

## Commands

```sh
npx -y x4-mod-runner preflight
```

- `run --tier <name> [--only <ids>] [--judge <ids>]`: runs a test tier in the game. Takes the game lock, deploys the mod's working tree, its test extension and the harness extension, switches them on in the test profile, and launches; the harness starts the tier's gamestart, waits for your test extension's `Ready`, runs each of the tier's tests and quits the game. The runner prints the tests' results as they come, kills the game if it passes the tier's kill limit, the player dies or the game restarts, or it hasn't quit 30 s after the run's end, removes the deploy, and judges the run record with both the `log` and `game-tests` checks: it passes only when both pass.
  - Before launch it prints the run's kill limit and hold estimate, and warns when the estimate is over `X4_GAME_LOCK_BUDGET`; after the run it warns when the measured hold was. A warning never refuses or changes the exit code: a tier is one launch and one hold, so the fix is to move slow tests out of it. A `hold="long"` tier gets both numbers and neither warning.
  - `--only` (comma-separated test ids, each in the tier) makes a partial run: the tier's other tests log `SKIP: not selected`, the kill limit and hold estimate cover only the selected tests, and the summary records the selection under `tier.selection`. A partial run never passes as the tier's run: at best it exits 1.
- `manual [--judge <ids>]`: a manual run. Takes the game lock, switches on exactly the mod's layer stack (and the repo's test extension, if it has one) in the test profile, deploys the mod's working tree and the test extension into the install's `extensions\` and launches the game. Play, then quit: the runner removes the deploy, checks the log against `x4-allowlist.json` and leaves a run record. Ctrl-C kills the game and cleans up the same way. A game that writes no log within 60 s, or quits before writing one, usually means an `X4_EXE` that hands the launch to Steam (which drops the runner's arguments) or a wrong `X4_PROFILE_ROOT`: the run record's end reason carries that hint.
- `clean`: undoes a leftover deploy, one a killed run never cleaned up, without a run. `manual` does this too before it deploys, and records it in its summary.
- `attach <run-id> --result pass|fail [--note <text>]`: records your result on a manual run in its run record.
- `preflight`: checks whether a run could start (the exe, the profile root, no X4 already running, a valid `tests.xml`) and reports the install's game version, any leftover deploy, and each test tier's kill limit and hold estimate against `X4_GAME_LOCK_BUDGET`. It never changes anything.

`run` and `manual` judge the log lines of the mod and its test extension. A line another layer of the mod's stack owns is `info` with why `not-judged-layer`. A line no layer owns, such as the engine's own noise or another mod's outside the stack, is `info` with why `unowned`: it is never matched against `x4-allowlist.json` and never fails the run, since it varies with the galaxy and the machine. The trade-off: an error your mod causes that names none of its folder, content id, MD scripts or AI scripts is unowned too, so it doesn't fail the run either. It is still in the run summary's log findings.

- `--judge <content ids>` (comma-separated, or repeated) judges more layers' lines too: the layers the mod patches, such as another mod it writes diffs into. Each must be a layer of the mod's stack (one it depends on), so it is loaded and owns its lines; any other id is refused with exit code 2 before the game lock. An upstream error of such a layer is accepted, like any line, by a `log` entry in `x4-allowlist.json`.

`run` and `manual` print readable progress on stderr and the result on stdout. Output flags:

- `--json`: print the run record's summary on stdout instead of the readable result (it validates against `run-summary.schema.json`), and the record's folder on stderr (`Run record: <folder>`). A run that stops before it has a record (preflight, the game lock, an unknown tier) prints nothing on stdout and says why on stderr, with exit code 2.
- `--junit <path>`: also write the record as JUnit XML. A `game-tests` suite has one test case per game test (FAIL, another result word or no result is a failure, SKIP is skipped, its `Info` lines are `system-out`); a `run` suite has `end reason` (failing unless `normal`), `harness` (the run's own problems: no `run end`, missing results) and `log` (failing with every unallowed log line). A check that couldn't run is an error.
- `--markdown <path>`: also write the record as Markdown, for a PR comment or a CI job summary: the result, the end reason, every test's result, the failed tests with their details and `Info` lines, and the unallowed log lines. A partial run whose selected tests all passed is headed as such, never as the tier passing.

Settings come from `x4.env` with the usual precedence (see `x4.env.example` in the repo): `X4_PATH`, plus the runner's `X4_EXE`, `X4_PROFILE_ROOT`, `X4_TEST_PROFILE_ID`, `X4_RUN_ARCHIVE` and `X4_GAME_LOCK_BUDGET` (default `5min`), each with a default.

## Run records

Every in-game run leaves a run record in `X4_RUN_ARCHIVE` (default `$XDG_STATE_HOME/x4-modkit/runs`, `%LOCALAPPDATA%\x4-modkit\runs` on Windows), at `<mod's content id>/<run id>/`: the whole `debuglog.txt`, and `summary.json`, checked by the schema this package publishes as `x4-mod-runner/schemas/run-summary.schema.json`. The run id is the log's `Logfile started` clock, `YYYYMMDD-hhmmss`. Nothing deletes a record.

## Test extension and `tests.xml`

The runner finds the mod's test extension as the one folder in the repo (up to four folders down) holding both a `content.xml` and a `tests.xml`. `tests.xml` declares its game tests, and is checked against the schema this package publishes:

```xml
<tests xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
       xsi:noNamespaceSchemaLocation="../../node_modules/x4-mod-runner/schemas/tests.xsd"
       marker="[mymod-test]">
  <ready limit="2min"/>
  <tier name="fast" gamestart="mymod_test_start"/>
  <tier name="full" gamestart="mymod_test_start" timing="real" hold="long"/>
  <test id="capture" cue="md.MyMod_Tests.Capture" tiers="fast full" speed="realtime">
    <limit timing="default" value="2min"/>
    <limit timing="real" value="20min"/>
    <param name="faction" value="faction.pirate"/>
  </test>
</tests>
```

The test extension depends on `x4modkit_harness` and on the mod. Its tests talk to the harness (`md.X4Modkit_Harness`): signal `Ready` once the mod's state exists; each test is an `instantiate="true"` cue started with its entry (`$id` plus its params) in `event.param`, reports once with `Report` (`table[$result = 'PASS'|'FAIL'|'SKIP', $detail]`), logs progress with `Info` (its text as the param), clears its fixtures on `Test_Ended` (`table[$id, $result, $reason]`), and reads `Run.$tier`, `$timing`, `$selection` and `$marker`. The harness owns each test's limit, SETA and the run's end.

The schema is `x4-mod-runner/schemas/tests.xsd`. Test ids are unique and contain no `:`, `,`, line break, or leading or trailing space. The source `content.xml` should say `enabled="0"`: preflight warns otherwise.

## Exit codes

- `0`: passed.
- `1`: tests or the log failed.
- `2`: couldn't run (a preflight refusal, the game lock or config).

## Install hygiene

A run never changes your playthrough. Whatever already sits in `extensions\` under a deployed folder's name (your playthrough's copy of the mod, say) is moved into `<X4_PATH>/x4modkit.stash/<run-id>/` for the run and put back afterwards. The deployed test extension says `enabled="0"`, so only the test profile switches it on; the mod keeps its own `enabled`. `<X4_PATH>/x4modkit.deploy.json` lists what a run deployed and stashed, and each deployed folder carries a `.x4modkit-deploy` marker: cleanup deletes only a listed folder whose marker matches, and reports anything else and leaves it alone.
