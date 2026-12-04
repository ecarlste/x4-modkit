# X4 Modding Tooling: MCP, Skills & Agents Portfolio Plan

Dec 1, 2026 · @Erik

> **Brief, frozen as written.** Fed: [Map: x4-modkit core + MCP spec](https://github.com/ecarlste/x4-modkit/issues/1) → [Spec: x4-modkit core and x4-mod-mcp](https://github.com/ecarlste/x4-modkit/issues/37). Also feeds the v2 map, with [the v1 review](2026-12-04-v1-review.md).

## Summary

The portfolio pieces don't need to be invented: the building blocks already exist across four X4 repos, each built separately in each repo. Pull them into one shared package, put an MCP on top, turn the written-down lessons into skills with evals, and add agents for testing and porting.

Repos reviewed: [x4-headhunter-swi-patch](https://github.com/ecarlste/x4-headhunter-swi-patch), [x4-swi-bounty-hunter](https://github.com/ecarlste/x4-swi-bounty-hunter), [x4-swi-ship-builder](https://github.com/ecarlste/x4-swi-ship-builder), [x4-pirates-life-mod](https://github.com/ecarlste/x4-pirates-life-mod).

## What the four repos share

The same tooling has been written three or four times:

| Capability | Where it exists now |
| --- | --- |
| Diff-patch checking: each `sel` matches exactly one node, on vanilla and with SWI layered on top | headhunter `tools/offline-check/` (\~500 lines, .mjs); bounty-hunter `offline-check.ts`; pirates `check-diff-patches.ts` |
| Load-order merge and full diff patcher: subst catalogs, library merge by id, `add/replace/remove`, `if`, `silent`, allowlist | ship-builder `extract/`, about 5k lines with tests. The most complete engine. |
| Debug-log reading with a known-harmless registry | headhunter `log-reader/` + `known-harmless.json`; bounty-hunter's three `*-log.ts`; pirates `summarize-game-runs.ts` |
| In-game test runner: separate profile, NoSteam 8.00 copy, PASS/FAIL report, game lock | pirates `run-game-tests.ps1`, `game-lock`, Gherkin features; bounty-hunter `run-game-tests.ps1`; headhunter `selftest/` |
| ID existence checks: macros, wares, factions across X4, DLC and SWI | bounty-hunter `ids.ts`, `macros.ts`; headhunter `roster.mjs` |
| Path and config resolution: X4\_PATH, X4\_UNPACKED, SWI\_UNPACKED, WSL↔Windows | all three mod repos |

Knowledge that Claude relearns in every repo is also written down:

- `selftest-lessons.md`: MD cue-timing traps, each tied to the run that exposed it
- `aiscript-gotchas.md`: interrupt handlers, attention levels, shields
- The known-harmless log entries
- The selector subset the patcher supports

## Mapping to MCP, skills, agents and a plugin

### 1. Shared core package, then an MCP

Start from ship-builder's `extract/` and merge in the best of the offline checks to make `x4-modkit`. Then wrap it as `x4-mod-mcp`:

- `get_merged_file(path, layers)`: what the game actually sees for vanilla + DLC + SWI + your mod, in load order
- `check_patches(extension, bases)`: each op matches one node on each base, with KNOWN/allowlist support
- `find_id(id)`: which layer defines a macro, ware or faction, and who references it
- `schema(element, parent_path)`: allowed attributes and children from `md.xsd` and `aiscripts.xsd`
- `read_log(extension, since)`: errors after filtering through the project's known-harmless file

Treating total conversions as a layer sets this apart from the existing Nexus Claude Code toolkit. Nobody else handles "my mod on top of SWI on top of 8.00."

### 2. Skills from the lessons docs, with evals from real bugs

- `x4-md-cues`: cue timing, `reset_cue`, instantiation, check-only cues
- `x4-aiscripts`: interrupt handlers, attention levels
- `x4-diff-patch`: selector forms, `silent`, patching another mod's loose files
- `x4-ingame-selftest`: test-cue structure, and the "seen to fail on the build without the fix" rule

Every lesson already names the run that exposed it, which gives ready-made eval cases. For example: "write a self-resetting cue," then check for the `<delay>`. Measured with-skill vs without-skill results are the portfolio piece.

### 3. Agents

- **Claude Code subagents:** a game-test runner (take the lock, launch the test profile, wait, read the log, report) and a patch reviewer. The existing CLAUDE.md files already hand heavy work to subagents; this makes it formal.
- **Agent SDK porting and compatibility program:** given a mod plus a new X4 or SWI version, it diffs the bases, runs `check_patches`, and proposes fixes for broken selectors. This automates what `swi-0.91-diff.md` and the 9.x→8.00 work did by hand.

### 4. Plugin

Bundle the MCP, skills and agents, plus the existing `guard-main` and worktree-status hooks, so it installs in one step.

## Why this works on Upwork

The pitch writes itself: "I found the same infrastructure copied across four repos, pulled it into a tested package plus an MCP, and moved the repos onto it." That's consolidation, agent tooling and migration, which is what clients pay for. The X4 subject matter just makes it memorable. Moving the repos onto the shared package also proves it works on real projects.

Two things to plan for:

- **Windows vs WSL.** The game runs on Windows and development happens in WSL. Read-only MCP tools can run anywhere; game-launching tools need to run on the Windows side and respect the game lock.
- **No game or mod files committed.** Keep the rule the headhunter repo already enforces: the MCP reads everything from the install at runtime.

## First step

Start with the core package: lift `extract/` out of ship-builder and fold in headhunter's offline check. Next, write it up as a spec the wayfinder/implement workflow can split into tickets.
