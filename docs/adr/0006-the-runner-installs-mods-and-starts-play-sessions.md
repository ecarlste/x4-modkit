# 0006: The runner installs mods and starts play sessions

**Status:** Accepted, 2026-12-16
**Ticket:** [Spec: the runner's install and play](https://github.com/ecarlste/x4-modkit/issues/248)

## Context

[ADR 0004](0004-game-test-runner-package-and-game-lock.md) built the runner on writes that never last: a deploy is undone before the game lock is let go, so a run never changes the playthrough. The mod repos also install their mods for good and play them in a profile of their own. headhunter does both with bash scripts that source pirates' bash game lock, pirates deploys with twin bash and PowerShell scripts, and swibh has neither and takes no lock. headhunter is moving off WSL to native Windows, where those scripts don't run, and porting them in each repo would make a third and fourth copy of the lock protocol.

## Decision

- **The runner gains `install` and `play`**, contract under ADR 0002 like its other commands.
- **What the runner may change for good:** the installed extensions it copies (the repo's mod, and its test extension with `--with-tests`), each of which must ship `enabled="0"`, so that only profiles that name it load it; and, in a play profile, which extensions are switched on and Protected UI Mode. Every installed extension not on the play config's on list is switched off there.
- **What it still never touches:** a playthrough, and a play profile's saves and other settings.
- **`install` copies from the working tree only**, staged outside the extensions folder, each folder replaced whole and compared after the move, under the game lock.
- **`play` launches from what is installed, never deploying.** It holds the game lock until the game exits, warns when the installed copy differs from the working tree, and is not an in-game run: no harness, no run record, no hold budget.
- **Both undo a leftover deploy first**, as a run does, since a deploy may have stashed the folder `install` writes.
- **Platform: native Windows, as the rest of the runner** ([ADR 0004's platform amendment](0004-game-test-runner-package-and-game-lock.md#amendment-platform)). Both commands also work on WSL, and both refuse on plain Linux, where the runner can't see whether X4 is running.
- **The play setup is committed as `x4-play.json`** (the play profile id and the on list), not `x4.env` keys: it describes the repo, not the machine.

## Considered and rejected

- **Porting the scripts to Node in each repo:** every repo would carry its own copy of the lock protocol, the drift ADR 0004 was written to end.
- **`play` as `manual` with a chosen profile:** a manual run deploys the working tree into a profile the runner owns and keeps its log. A play session keeps the player's saves across sessions and loads what is installed.
- **Refusing a leftover deploy instead of undoing it:** `install` would copy into a folder the later undo deletes, losing the install without a word.
- **Refusing an on-list third-party mod that ships switched on:** it would refuse SWI, and a default-on extension changes playthroughs whether or not `play` runs.

## Consequences

- The runner's promise narrows from "never changes the install for good" to "changes only installed extensions it was asked to install, and play profiles". The playthrough promise stands.
- pirates' `--ref`, `deploy.include` and `--set` aren't covered. Adopting `install` there needs additive flags later.
