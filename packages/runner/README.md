# x4-mod-runner

The game-test runner for [`x4-modkit`](https://www.npmjs.com/package/x4-modkit): it launches X4: Foundations on a test profile it owns and runs a mod's in-game tests, without touching your playthrough.

Needs **Node 26 or later**, and runs on Windows or on WSL (launching the game through interop).

## Commands

```sh
npx -y x4-mod-runner preflight
```

- `preflight`: checks whether a run could start (the exe, the profile root, no X4 already running) and reports the install's game version and any leftover deploy. It never changes anything.

Settings come from `x4.env` with the usual precedence (see `x4.env.example` in the repo): `X4_PATH`, plus the runner's `X4_EXE`, `X4_PROFILE_ROOT`, `X4_TEST_PROFILE_ID` and `X4_RUN_ARCHIVE`, each with a default.

## Exit codes

- `0`: passed.
- `1`: tests or the log failed.
- `2`: couldn't run (a preflight refusal, the game lock or config).
