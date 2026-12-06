# x4-mod-runner

The game-test runner for [`x4-modkit`](https://www.npmjs.com/package/x4-modkit): it launches X4: Foundations on a test profile it owns and runs a mod's in-game tests, without touching your playthrough.

Needs **Node 26 or later**, and runs on Windows or on WSL (launching the game through interop).

## Commands

```sh
npx -y x4-mod-runner preflight
```

- `preflight`: checks whether a run could start (the exe, the profile root, no X4 already running, a valid `tests.xml`) and reports the install's game version, any leftover deploy, and each test tier's kill limit and hold estimate against `X4_GAME_LOCK_BUDGET`. It never changes anything.

Settings come from `x4.env` with the usual precedence (see `x4.env.example` in the repo): `X4_PATH`, plus the runner's `X4_EXE`, `X4_PROFILE_ROOT`, `X4_TEST_PROFILE_ID`, `X4_RUN_ARCHIVE` and `X4_GAME_LOCK_BUDGET` (default `5min`), each with a default.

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

The schema is `x4-mod-runner/schemas/tests.xsd`. Test ids are unique and contain no `:`, `,`, line break, or leading or trailing space. The source `content.xml` should say `enabled="0"`: preflight warns otherwise.

## Exit codes

- `0`: passed.
- `1`: tests or the log failed.
- `2`: couldn't run (a preflight refusal, the game lock or config).
