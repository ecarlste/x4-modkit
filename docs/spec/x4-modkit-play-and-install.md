# Spec: the runner's `install` and `play`, and native Linux defaults

Vocabulary follows `GLOSSARY.md`. Decisions follow [ADR 0002](../adr/0002-versioning-and-contract.md) (its play config amendment), [ADR 0004](../adr/0004-game-test-runner-package-and-game-lock.md) (its native Linux amendment), [ADR 0005](../adr/0005-finding-the-mod-and-its-test-extension.md) and [ADR 0006](../adr/0006-the-runner-installs-mods-and-starts-play-sessions.md). It answers the upstream half of [headhunter's native Windows and Linux spec](https://github.com/ecarlste/x4-headhunter-swi-patch/issues/104), whose adopt ticket ([x4-headhunter-swi-patch#105](https://github.com/ecarlste/x4-headhunter-swi-patch/issues/105)) waits on this release.

## Problem Statement

A mod developer installs their mod into the install for good and plays it in a profile of their own, alongside the extensions it needs. Today each mod repo does that its own way. headhunter uses bash scripts with WSL paths that source A Pirate's Life's bash game lock. pirates uses twin bash and PowerShell deploy scripts. swibh has nothing and takes no lock. headhunter is moving to native Windows and Linux, where its bash scripts don't run. Porting them in each repo would make more copies of the game lock protocol, the drift ADR 0004 was written to end.

The runner also refuses plain Linux outright. On native Linux it knows neither the `X4` binary nor the profile root, so it refuses unless every path is overridden, and it never launches a real X4 there.

## Solution

The runner gains two commands that every mod repo can use on Windows, native Linux and WSL.

- `x4-mod-runner install` copies the repo's mod (and, with `--with-tests`, its test extension) from the working tree into the install as installed extensions, safely and under the game lock.
- `x4-mod-runner play` starts a play session: it switches on, in the repo's play profile, exactly the extensions its committed `x4-play.json` lists plus the repo's own mod (and the test extension with `--with-tests`), and launches the game from what is installed, holding the game lock until the game exits.

On native Linux the runner works with no overrides: it defaults to the install's `X4` binary and to `~/.config/EgoSoft/X4`, and launches and detects a real X4 there. All three ship together in one minor release, 1.5.0.

## User Stories

1. As a mod developer on native Linux, I want the runner to find the install's `X4` binary without setting `X4_EXE`, so that a Linux setup needs only `X4_PATH`.
2. As a mod developer on native Linux, I want the runner to default the profile root to `~/.config/EgoSoft/X4`, so that preflight doesn't refuse for want of `X4_PROFILE_ROOT`.
3. As a mod developer on native Linux, I want the runner to launch a real X4, so that in-game runs and play sessions work there at all.
4. As a mod developer on native Linux, I want preflight and every launching command to see an X4 that is already running, so that two games never start on one install.
5. As a mod developer on native Linux, I want a Windows executable in `X4_EXE` still refused with today's message, so that a copied Windows setting fails clearly.
6. As a mod developer on Windows or WSL, I want my defaults unchanged, so that the Linux work breaks nothing I rely on.
7. As a reader of the runner's docs, I want native Linux called supported but unproven until someone runs it, so that "supported" doesn't promise more than CI proves.
8. As a mod developer, I want `install` to copy my mod from the working tree into the install's extensions folder, so that I can play what I just changed.
9. As a mod developer, I want `install --with-tests` to copy my test extension too, so that a play session can switch it on.
10. As a mod developer, I want `install` without `--with-tests` to leave my test extension out, so that a player-facing install never carries test code.
11. As a mod developer, I want `install` to find my mod and test extension the way core's discovery does, so that I configure nothing new.
12. As a mod developer, I want each installed folder replaced whole, so that files I removed from the repo are gone from the install.
13. As a mod developer, I want the copy staged outside the extensions folder and moved in only when complete, so that a failed copy never leaves a half folder the game would load.
14. As a mod developer, I want the installed folders compared with the working tree after the move, so that a bad copy is caught at once.
15. As a mod developer, I want `install` to refuse a mod or test extension whose `content.xml` doesn't ship `enabled="0"`, so that an installed extension never loads in my playthrough.
16. As a mod developer, I want `install` to refuse while X4 is running, so that a game I started by hand never sees a half-replaced mod.
17. As a mod developer, I want `install` to take the game lock and wait its turn, so that it never writes under a running in-game run.
18. As a mod developer, I want `install` to undo a leftover deploy before it copies, so that the deploy's later undo can't delete my fresh install and restore a stale one.
19. As a mod developer, I want `install` to end by naming the commit it installed, and whether there were uncommitted changes, so that I know what the install holds.
20. As a mod developer, I want `install` to leave every other extension in the install alone, so that it touches only what it was asked to install.
21. As a mod developer, I want my play setup committed in `x4-play.json`, so that the repo, not a script, says which profile I play in and which extensions are on.
22. As a mod developer, I want `x4-play.json` to name extensions by content id, so that a renamed folder doesn't break it.
23. As a mod developer, I want my own mod always on in a play session without listing it, so that the file holds only what I add to it.
24. As a mod developer, I want every installed extension that isn't on the list switched off in the play profile, so that a new mod in the shared folder neither loads nor blocks me.
25. As a mod developer, I want `play --with-tests` to switch my test extension on, so that I can use its in-game helpers when I ask and not otherwise.
26. As a mod developer, I want `play` to set Protected UI Mode off in the play profile before launch, so that my mod's Lua loads.
27. As a mod developer, I want `play` to keep my play profile's saves and every other setting, so that a play session never costs me progress.
28. As a mod developer, I want `play` to launch from what is installed without deploying, so that I play the exact copy I installed.
29. As a mod developer, I want `play` to hold the game lock until the game exits, so that no in-game run launches over my play session.
30. As a mod developer, I want `play` to warn, without refusing, when the installed mod or test extension differs from my working tree, so that I know to run `install` but can still play.
31. As a mod developer, I want `play` to refuse when `x4-play.json` is missing or invalid, naming the file and its fields, so that I know what to write.
32. As a mod developer, I want `play` to refuse when the play profile has no `config.xml`, telling me to start the game once with that profile and quit, so that a mistyped profile id doesn't make a junk profile.
33. As a mod developer, I want `play` to refuse when the play profile's own extensions folder isn't empty, so that no mod loads from outside the shared folder.
34. As a mod developer, I want `play` to refuse when an extension it would switch on isn't installed, naming `install` for my own, so that I don't start a game that can't load my mod.
35. As a mod developer, I want `play` to refuse while X4 is running, so that two games never share an install.
36. As a mod developer, I want `play` to refuse a play profile id equal to the test profile id, so that a test run never plays over my saves.
37. As a mod developer, I want the play profile id required to be digits, so that the game never falls back to my playthrough's root profile.
38. As a mod developer, I want every refusal shown at once, so that I fix them in one pass.
39. As a mod developer, I want `play` to undo a leftover deploy first, as a run does, so that my play session never loads a dead run's deploy.
40. As a mod developer, I want `play` to exit 0 when the game exits and print the game's own exit code, so that the runner's exit codes keep their meaning.
41. As a mod developer, I want a first Ctrl-C to leave the game running, keep the game lock and say it is waiting for the game, so that a stray keypress doesn't lose unsaved progress.
42. As a mod developer, I want a second Ctrl-C to kill the game and let the lock go, so that I can still stop a hung game.
43. As a mod developer, I want no hold-budget warning from a play session, so that a long evening's play isn't reported as a problem.
44. As a mod developer, I want a play session to keep no run record, so that the run archive holds in-game runs only.
45. As a mod repo maintainer, I want `install`, `play`, their flags and `x4-play.json`'s format to be contract, so that a minor release never breaks my npm scripts.
46. As a mod repo maintainer, I want `x4-play.json` to have a published JSON Schema, so that my repo can check the file offline.
47. As a mod repo maintainer, I want headhunter's, swibh's and pirates' play and install needs all served by these two commands, so that no repo keeps its own copy of the game lock.
48. As a headhunter maintainer, I want the release to say what changed from my spec (`--with-tests` for `--checks`, the test extension only on request, no third-party `enabled="0"` refusal, a leftover deploy undone, exit 0), so that the adopt ticket follows it.
49. As the game-test runner subagent, I want `run` and `manual` unchanged, so that nothing I call shifts under me.

## Implementation Decisions

- **Release.** The three pieces ship as one 1.5.0 of the lockstep packages. Every change is additive to the contract: two new commands and their flags in the CLI snapshot, and the `x4-play.json` JSON Schema beside the allowlist's. Three tickets land on one integration branch: native Linux defaults first (the tracer bullet), then `install`, then `play`.
- **Native Linux defaults.** On a plain POSIX host, `X4_EXE` defaults to `X4` in the install and `X4_PROFILE_ROOT` to `$HOME/.config/EgoSoft/X4`, with no XDG lookup. Windows and WSL defaults are unchanged.
- **The process seam on Linux.** A non-Windows executable runs on the POSIX side, which becomes a real launch side, not only the fake game's. On plain POSIX the probe for a running X4 looks for processes of the install's own binary. A Windows executable stays refused on plain POSIX.
- **`install [--with-tests]`.**
  - Sources: the mod and, with `--with-tests`, the test extension, as core finds them (ADR 0005), from the working tree only. No git ref, include list or settings overrides.
  - Refusals, all collected: no `X4_PATH` or no extensions folder in it; a source `content.xml` missing, or not shipping `enabled="0"` (or `false`; a missing attribute counts as on); X4 running.
  - Under the game lock (its `what` names the install and the mod id): undo a leftover deploy, then per extension stage the copy outside the extensions folder, replace the target folder whole, and compare the target with the source file by file. A mismatch fails the command.
  - Output ends with the commit installed and "plus uncommitted changes" when the working tree is dirty. Text only.
- **`x4-play.json`.** At the repo root, found as `x4-allowlist.json` is. Shape:

  ```json
  { "profile": "90000401", "on": ["SW Interworlds", "ws_2992233767", "ws_2042901274"] }
  ```

  `profile` is a string of digits. `on` is a list of content ids. The repo's own mod is implied and isn't listed. It is contract (ADR 0002, item 4), with a published JSON Schema.
- **`play [--with-tests]`.**
  - Refusals, all collected and shown at once: (1) no `x4-play.json`, or one its schema rejects; (2) the play profile has no `config.xml`; (3) the play profile's own extensions folder isn't empty; (4) an id on the on list, the repo's mod or (with `--with-tests`) its test extension isn't installed, naming `install` for the repo's own; (5) X4 running; (6) the settings refusals (no `X4_PATH`, no exe); (7) the play profile id equals `X4_TEST_PROFILE_ID`.
  - Under the game lock (its `what` names play and the profile id): undo a leftover deploy; warn when the installed mod (and, with `--with-tests`, the installed test extension) differs from the working tree; rewrite the play profile's `content.xml` whole, every installed extension listed, on if it is on the list, the repo's mod or the requested test extension, and off otherwise; force `uisafemode` false in `config.xml`, keeping every other setting; launch with the runner's launch args and the play profile id, from the install folder; wait for the game to exit.
  - No deploy, no harness, no run record, no log check, no hold-budget warning.
  - Exit: 0 once the game exits, printing the game's exit code; the runner's usual codes for refusals.
  - Interrupts: the first SIGINT or SIGTERM prints that it is waiting for the game and keeps both; a second kills the game, lets the lock go and re-raises the signal.
- **Shared pieces.** `play` reuses the test profile's `content.xml` and `uisafemode` writing, generalised from a stack to an on list; `install`'s file compare also gives `play` its drift warning. Where `install` and `play` sit beside the deploy and profile modules is the tickets' design call.
- **Domain.** GLOSSARY gains Play profile, Play session and Installed extension, narrows Playthrough, and widens Leftover deploy to any runner command that takes the lock. ADR 0006 records what the runner may now change for good.

## Testing Decisions

- A good test drives the CLI the way a mod repo does and checks what a user sees: exit code, stdout and stderr, and what lands on disk (the install's extensions folder, the play profile's `content.xml` and `config.xml`, the game lock). Not how a command is put together.
- **One seam: the runner's CLI** through the test helpers' `runner` and `startRunner`, from a `repo()` folder with a fake install and the fake game, as the preflight, manual-run and deploy tests do.
  - Native Linux defaults: preflight's printed `X4_EXE` and profile root with the fake game named `X4` and `HOME` inside the test folder, on plain POSIX only (CI's `ubuntu-latest` job runs them; WSL skips them); a running `X4` found through `startGame`.
  - `install`: fresh install, whole replace with removed files gone, other extensions untouched, `--with-tests` and without, a source without `enabled="0"`, X4 running, a leftover deploy undone first, waiting for and releasing the lock, the closing commit line.
  - `play`: each refusal, and all of them at once; the exact `content.xml` with and without `--with-tests`; `uisafemode` replaced and inserted with other settings kept; the launch args and folder from the fake game's `started` snapshot; the lock held while the game runs; the drift warning; exit 0 printing the game's code; first and second Ctrl-C.
- **The contract gate:** the CLI snapshot and the `x4-play.json` schema are refreshed with `npm run contract:update`, and the published-schemas test fails on a stale schema.
- **Prior art:** headhunter's play and install script tests (`tools/play/play.test.mjs`, `tools/install/install.test.mjs` in x4-headhunter-swi-patch) are ported as harvested cases, titled `x4-headhunter-swi-patch#<n>: …`. Where the runner differs on purpose (an unlisted extension switched off rather than refused, a leftover deploy undone, no third-party `enabled="0"` check, exit 0, `--with-tests`), the ported case asserts the runner's behaviour and says why in its comment.
- **Not covered offline:** a real X4 launching on Linux, which stays unproven until someone runs one.

## Out of Scope

- pirates' `--ref`, `deploy.include` and `--set` for `install`; a later additive change if pirates adopts it.
- Moving swibh or pirates onto `install` and `play`, or retiring pirates' bash and PowerShell game lock.
- `--json` output for `install` and `play`.
- A run record, log check or hold budget for play sessions.
- Changing where core looks for the per-user `x4.env`.
- Proving in-game runs or play sessions on native Linux; in-game sign-off stays on Windows.
- Changing `run`, `manual`, `attach`, `clean`, `lock` or `preflight` beyond the Linux defaults.

## Further Notes

- Interface changes from headhunter's spec, for its adopt ticket: `--checks` is `--with-tests`, on `play` and `install`; `install` takes the test extension only with `--with-tests`; `play` doesn't refuse a third-party mod that ships switched on; a leftover deploy is undone, not refused; `play` exits 0 and prints the game's code. `x4-play.json` keeps its name.
- headhunter's play.sh guards against a leftover `swibh_tests` folder. Under the lenient on list it is simply switched off in the play profile.
