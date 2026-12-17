# Spec: the runner's `install` and `play`, on native Windows

Vocabulary follows `GLOSSARY.md`. Decisions follow [ADR 0002](../adr/0002-versioning-and-contract.md) (its play config amendment), [ADR 0004](../adr/0004-game-test-runner-package-and-game-lock.md) (its platform amendment), [ADR 0005](../adr/0005-finding-the-mod-and-its-test-extension.md) and [ADR 0006](../adr/0006-the-runner-installs-mods-and-starts-play-sessions.md). It answers the upstream half of [headhunter's spec for moving off WSL](https://github.com/ecarlste/x4-headhunter-swi-patch/issues/104), whose adopt ticket ([x4-headhunter-swi-patch#105](https://github.com/ecarlste/x4-headhunter-swi-patch/issues/105)) waits on this release.

## Problem Statement

A mod developer installs their mod into the install for good and plays it in a profile of their own, alongside the extensions it needs. Today each mod repo does that its own way. headhunter uses bash scripts with WSL paths that source A Pirate's Life's bash game lock. pirates uses twin bash and PowerShell deploy scripts. swibh has nothing and takes no lock. headhunter is moving off WSL to native Windows, where its bash scripts don't run. Porting them in each repo would make more copies of the game lock protocol, the drift ADR 0004 was written to end.

## Solution

The runner gains two commands that every mod repo can use on native Windows, the runner's one supported platform. They also work on WSL, as the rest of the runner does today, but WSL isn't a target. Plain Linux stays refused.

- `x4-mod-runner install` copies the repo's mod (and, with `--with-tests`, its test extension) from the working tree into the install as installed extensions, safely and under the game lock.
- `x4-mod-runner play` starts a play session: it switches on, in the repo's play profile, exactly the extensions its committed `x4-play.json` lists plus the repo's own mod (and the test extension with `--with-tests`), and launches the game from what is installed, holding the game lock until the game exits.

Both ship together in one minor release, 1.5.0.

## User Stories

1. As a mod developer on native Windows, I want `install` and `play` built and proven there, with my Windows defaults, so that the runner's one supported platform is the one I use.
2. As a mod developer on WSL, I want the runner to keep working as it does today, so that I can move off WSL when I choose and not before.
3. As a mod developer on plain Linux, I want `install` and `play` refused with a message that names native Windows first, so that the runner never writes to an install it can't check is in use.
4. As a reader of the runner's docs, I want native Windows named as the one supported platform and WSL as working but not a target, so that "supported" promises only what the Windows CI job proves.
5. As a mod developer, I want `install` to copy my mod from the working tree into the install's extensions folder, so that I can play what I just changed.
6. As a mod developer, I want `install --with-tests` to copy my test extension too, so that a play session can switch it on.
7. As a mod developer, I want `install` without `--with-tests` to leave my test extension out, so that a player-facing install never carries test code.
8. As a mod developer, I want `install` to find my mod and test extension the way core's discovery does, so that I configure nothing new.
9. As a mod developer, I want each installed folder replaced whole, so that files I removed from the repo are gone from the install.
10. As a mod developer, I want the copy staged outside the extensions folder and moved in only when complete, so that a failed copy never leaves a half folder the game would load.
11. As a mod developer, I want the installed folders compared with the working tree after the move, so that a bad copy is caught at once.
12. As a mod developer, I want `install` to refuse a mod or test extension whose `content.xml` doesn't ship `enabled="0"`, so that an installed extension never loads in my playthrough.
13. As a mod developer, I want `install` to refuse while X4 is running, so that a game I started by hand never sees a half-replaced mod.
14. As a mod developer, I want `install` to take the game lock and wait its turn, so that it never writes under a running in-game run.
15. As a mod developer, I want `install` to undo a leftover deploy before it copies, so that the deploy's later undo can't delete my fresh install and restore a stale one.
16. As a mod developer, I want `install` to end by naming the commit it installed, and whether there were uncommitted changes, so that I know what the install holds.
17. As a mod developer, I want `install` to leave every other extension in the install alone, so that it touches only what it was asked to install.
18. As a mod developer, I want my play setup committed in `x4-play.json`, so that the repo, not a script, says which profile I play in and which extensions are on.
19. As a mod developer, I want `x4-play.json` to name extensions by content id, so that a renamed folder doesn't break it.
20. As a mod developer, I want my own mod always on in a play session without listing it, so that the file holds only what I add to it.
21. As a mod developer, I want every installed extension that isn't on the list switched off in the play profile, so that a new mod in the shared folder neither loads nor blocks me.
22. As a mod developer, I want `play --with-tests` to switch my test extension on, so that I can use its in-game helpers when I ask and not otherwise.
23. As a mod developer, I want `play` to set Protected UI Mode off in the play profile before launch, so that my mod's Lua loads.
24. As a mod developer, I want `play` to keep my play profile's saves and every other setting, so that a play session never costs me progress.
25. As a mod developer, I want `play` to launch from what is installed without deploying, so that I play the exact copy I installed.
26. As a mod developer, I want `play` to hold the game lock until the game exits, so that no in-game run launches over my play session.
27. As a mod developer, I want `play` to warn, without refusing, when the installed mod or test extension differs from my working tree, so that I know to run `install` but can still play.
28. As a mod developer, I want `play` to refuse when `x4-play.json` is missing or invalid, naming the file and its fields, so that I know what to write.
29. As a mod developer, I want `play` to refuse when the play profile has no `config.xml`, telling me to start the game once with that profile and quit, so that a mistyped profile id doesn't make a junk profile.
30. As a mod developer, I want `play` to refuse when the play profile's own extensions folder isn't empty, so that no mod loads from outside the shared folder.
31. As a mod developer, I want `play` to refuse when an extension it would switch on isn't installed, naming `install` for my own, so that I don't start a game that can't load my mod.
32. As a mod developer, I want `play` to refuse while X4 is running, so that two games never share an install.
33. As a mod developer, I want `play` to refuse a play profile id equal to the test profile id, so that a test run never plays over my saves.
34. As a mod developer, I want the play profile id required to be digits, so that the game never falls back to my playthrough's root profile.
35. As a mod developer, I want every refusal shown at once, so that I fix them in one pass.
36. As a mod developer, I want `play` to undo a leftover deploy first, as a run does, so that my play session never loads a dead run's deploy.
37. As a mod developer, I want `play` to exit 0 when the game exits and print the game's own exit code, so that the runner's exit codes keep their meaning.
38. As a mod developer, I want a first Ctrl-C to leave the game running, keep the game lock and say it is waiting for the game, so that a stray keypress doesn't lose unsaved progress.
39. As a mod developer, I want a second Ctrl-C to kill the game and let the lock go, so that I can still stop a hung game.
40. As a mod developer, I want no hold-budget warning from a play session, so that a long evening's play isn't reported as a problem.
41. As a mod developer, I want a play session to keep no run record, so that the run archive holds in-game runs only.
42. As a mod repo maintainer, I want `install`, `play`, their flags and `x4-play.json`'s format to be contract, so that a minor release never breaks my npm scripts.
43. As a mod repo maintainer, I want `x4-play.json` to have a published JSON Schema, so that my repo can check the file offline.
44. As a mod repo maintainer, I want headhunter's, swibh's and pirates' play and install needs all served by these two commands, so that no repo keeps its own copy of the game lock.
45. As a headhunter maintainer, I want the release to say what changed from my spec (`--with-tests` for `--checks`, the test extension only on request, no third-party `enabled="0"` refusal, a leftover deploy undone, exit 0, no native Linux), so that the adopt ticket follows it.
46. As the game-test runner subagent, I want `run` and `manual` unchanged, so that nothing I call shifts under me.

## Implementation Decisions

- **Release.** Both commands ship as one 1.5.0 of the lockstep packages. Every change is additive to the contract: two new commands and their flags in the CLI snapshot, and the `x4-play.json` JSON Schema beside the allowlist's. Two tickets land on one integration branch: `install` first (the tracer bullet, which creates the branch), then `play`. Neither waits on [the measurement of x4-modkit's own development off WSL](https://github.com/ecarlste/x4-modkit/issues/254): both work on native Windows and, through interop, on WSL.
- **Platform** (ADR 0004's platform amendment).
  - Native Windows is the one supported platform. CI keeps both its `windows-latest` and `ubuntu-latest` jobs, and the runner's support claim rests on the Windows job; the Ubuntu job still runs core, mcp and the runner's fake-game tests.
  - WSL keeps working as it does today, and its tests stay, but it isn't a target. It isn't deprecated in 1.5.0: whether it is waits on [the measurement](https://github.com/ecarlste/x4-modkit/issues/254).
  - Plain Linux stays refused. `install` and `play` both refuse there through the process seam, as `run` does: on plain POSIX a Windows `X4_EXE` gets no launch side, and the runner has no probe for a real running X4 there, so it can't check whether the game is in use. A non-Windows executable (the fake game) still gets the POSIX side, so the tests run on CI's Ubuntu job.
  - Every runner message that names the supported platforms names native Windows first. Today's "(the runner supports Windows and WSL)" becomes "(the runner supports native Windows, and also runs on WSL)".
- **`install [--with-tests]`.**
  - Sources: the mod and, with `--with-tests`, the test extension, as core finds them (ADR 0005), from the working tree only. No git ref, include list or settings overrides.
  - Refusals, all collected: no `X4_PATH` or no extensions folder in it; a source `content.xml` missing, or not shipping `enabled="0"` (or `false`; a missing attribute counts as on); X4 running; on plain POSIX, a Windows `X4_EXE`.
  - Under the game lock (its `what` names the install and the mod id): undo a leftover deploy, then per extension stage the copy outside the extensions folder, replace the target folder whole, and compare the target with the source file by file. A mismatch fails the command.
  - Output ends with the commit installed and "plus uncommitted changes" when the working tree is dirty. Text only.
- **`x4-play.json`.** At the repo root, found as `x4-allowlist.json` is. Shape:

  ```json
  { "profile": "90000401", "on": ["SW Interworlds", "ws_2992233767", "ws_2042901274"] }
  ```

  `profile` is a string of digits. `on` is a list of content ids. The repo's own mod is implied and isn't listed. It is contract (ADR 0002, item 4), with a published JSON Schema.
- **`play [--with-tests]`.**
  - Refusals, all collected and shown at once: (1) no `x4-play.json`, or one its schema rejects; (2) the play profile has no `config.xml`; (3) the play profile's own extensions folder isn't empty; (4) an id on the on list, the repo's mod or (with `--with-tests`) its test extension isn't installed, naming `install` for the repo's own; (5) X4 running; (6) the settings refusals (no `X4_PATH`, no exe, and on plain POSIX a Windows exe); (7) the play profile id equals `X4_TEST_PROFILE_ID`.
  - Under the game lock (its `what` names play and the profile id): undo a leftover deploy; warn when the installed mod (and, with `--with-tests`, the installed test extension) differs from the working tree; rewrite the play profile's `content.xml` whole, every installed extension listed, on if it is on the list, the repo's mod or the requested test extension, and off otherwise; force `uisafemode` false in `config.xml`, keeping every other setting; launch with the runner's launch args and the play profile id, from the install folder; wait for the game to exit.
  - No deploy, no harness, no run record, no log check, no hold-budget warning.
  - Exit: 0 once the game exits, printing the game's exit code; the runner's usual codes for refusals.
  - Interrupts: the first SIGINT or SIGTERM prints that it is waiting for the game and keeps both; a second kills the game, lets the lock go and re-raises the signal.
- **Shared pieces.** `play` reuses the test profile's `content.xml` and `uisafemode` writing, generalised from a stack to an on list; `install`'s file compare also gives `play` its drift warning. Where `install` and `play` sit beside the deploy and profile modules is the tickets' design call.
- **Domain.** GLOSSARY gains Play profile, Play session and Installed extension, narrows Playthrough, and widens Leftover deploy to any runner command that takes the lock. ADR 0006 records what the runner may now change for good.

## Testing Decisions

- A good test drives the CLI the way a mod repo does and checks what a user sees: exit code, stdout and stderr, and what lands on disk (the install's extensions folder, the play profile's `content.xml` and `config.xml`, the game lock). Not how a command is put together.
- **One seam: the runner's CLI** through the test helpers' `runner` and `startRunner`, from a `repo()` folder with a fake install and the fake game, as the preflight, manual-run and deploy tests do.
  - Platform: on plain POSIX only (CI's `ubuntu-latest` job runs it; Windows and WSL skip it), `install` and `play` with a Windows executable as `X4_EXE` are refused with the message naming native Windows first. Everything else runs on every platform.
  - `install`: fresh install, whole replace with removed files gone, other extensions untouched, `--with-tests` and without, a source without `enabled="0"`, X4 running, a leftover deploy undone first, waiting for and releasing the lock, the closing commit line.
  - `play`: each refusal, and all of them at once; the exact `content.xml` with and without `--with-tests`; `uisafemode` replaced and inserted with other settings kept; the launch args and folder from the fake game's `started` snapshot; the lock held while the game runs; the drift warning; exit 0 printing the game's code; first and second Ctrl-C.
- **The contract gate:** the CLI snapshot and the `x4-play.json` schema are refreshed with `npm run contract:update`, and the published-schemas test fails on a stale schema.
- **Prior art:** headhunter's play and install script tests (`tools/play/play.test.mjs`, `tools/install/install.test.mjs` in x4-headhunter-swi-patch) are ported as harvested cases, titled `x4-headhunter-swi-patch#<n>: …`. Where the runner differs on purpose (an unlisted extension switched off rather than refused, a leftover deploy undone, no third-party `enabled="0"` check, exit 0, `--with-tests`), the ported case asserts the runner's behaviour and says why in its comment.
- **Not covered offline:** a real X4 install and play session; in-game sign-off stays on native Windows.

## Out of Scope

- pirates' `--ref`, `deploy.include` and `--set` for `install`; a later additive change if pirates adopts it.
- Moving swibh or pirates onto `install` and `play`, or retiring pirates' bash and PowerShell game lock.
- `--json` output for `install` and `play`.
- A run record, log check or hold budget for play sessions.
- Changing where core looks for the per-user `x4.env`.
- Native Linux: the `X4` binary and `~/.config/EgoSoft/X4` as defaults, a real POSIX launch side and a probe for a running X4. It waits for a later spec, once native Windows is solid ([#250](https://github.com/ecarlste/x4-modkit/issues/250) holds the earlier design).
- Deprecating or removing WSL, which waits on [the measurement of x4-modkit's own development off WSL](https://github.com/ecarlste/x4-modkit/issues/254).
- Changing `run`, `manual`, `attach`, `clean`, `lock` or `preflight` beyond the platform message.

## Further Notes

- Interface changes from headhunter's spec, for its adopt ticket: `--checks` is `--with-tests`, on `play` and `install`; `install` takes the test extension only with `--with-tests`; `play` doesn't refuse a third-party mod that ships switched on; a leftover deploy is undone, not refused; `play` exits 0 and prints the game's code. `x4-play.json` keeps its name. The runner's native Linux defaults are deferred to a later spec, and `install` and `play` refuse on plain Linux.
- headhunter's play.sh guards against a leftover `swibh_tests` folder. Under the lenient on list it is simply switched off in the play profile.
