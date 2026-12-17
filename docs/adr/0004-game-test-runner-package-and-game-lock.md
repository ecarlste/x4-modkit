# 0004: Game-test runner package and game lock

**Status:** Accepted, 2026-12-05
**Ticket:** [Runner architecture](https://github.com/ecarlste/x4-modkit/issues/127)

## Context

The plugin's game-test runner launches X4, writes to the install and to a test profile, waits minutes for a run to end, and kills the game when it must. Everything x4-modkit ships today only reads: core reads installs, mods and logs, and every MCP tool is read-only.

Three mod repos already run game tests, each its own way ([Game-test runner inventory](https://github.com/ecarlste/x4-modkit/issues/121)). pirates owns a game lock, `<X4_PATH>/game.lock` plus a `game.queue/` line, implemented in bash and PowerShell. headhunter borrows it by path. bounty-hunter has none. Moving those repos onto x4-modkit's runner is outside this effort, so for a while their runners and x4-modkit's will share one install.

## Decision

- **The runner is a third lockstep package, `x4-mod-runner`.** It depends on `x4-modkit` at exactly its version, has its own CLI, and ships the harness extension's files. The plugin's game-test runner subagent calls it through Bash with `npx -y x4-mod-runner@<version>`, pinned like `plugin/.mcp.json`. Its CLI commands, flags, `--json` output and exit codes are contract (ADR 0002, item 5). Core stays read-only: it gives the runner log reading and judging, and never launches the game or writes to an install.
- **One Node program, no PowerShell.** It runs on WSL (launching `X4_nonsteam.exe` through interop) or on Windows natively. Paths go through `PathHost`. Plain Linux is refused for now.
- **pirates' game lock is adopted unchanged and becomes contract:** the file and line locations, the `key=value` format, tokens, heartbeat, temp-and-rename rewrites, the stale takeover, `X4_GAME_LOCK_TOKEN` hand-down, and the `X4_GAME_LOCK_WAIT`/`STALE`/`POLL` settings, which become `x4.env` keys. A run holds the lock from preflight until it has cleaned up after the game exits.

## Considered and rejected

- **Launching from core, with a core CLI:** it would break the rule that core only reads, and put process control and install writes in the library every mod repo installs for CI, where no game ever runs.
- **A second, write-capable MCP server:** a run outlasts MCP call timeouts, and plugin subagents ignore `mcpServers`, so it buys nothing over a CLI.
- **Scripts in `plugin/`:** mod repos' own pipelines could not call them, and they would sit outside the contract gate.
- **A new modkit lock:** until the repos move, pirates' and headhunter's runners would not see it, and two runners could launch the game at once on one install.
- **Keeping the PowerShell side:** two implementations of the lock had to be kept in step, and most of pirates' lock bugs were the twins drifting.

## Consequences

- Release CI publishes three packages, and bumps the version pinned in the subagent's prompt alongside `plugin/.mcp.json`.
- The lock protocol can't change without a major, and its known bugs (an empty lock never going stale, torn reads, a swallowed first write) need regression tests in the runner.
- One install runs one game at a time. Running in-game runs in parallel, across machines or hosted game instances, is a later effort; the runner's launch, kill and log-reading seams are where such a game host would plug in.

## Amendment: platform

_2026-12-17, from [Spec: the runner's install and play](https://github.com/ecarlste/x4-modkit/issues/248)._ Native Windows is the runner's one supported platform, and CI's `windows-latest` job is what that claim rests on. WSL keeps working as it does today and keeps its tests, but it isn't a target: no work is done to make something run on WSL that doesn't run on native Windows. Whether WSL is deprecated in a minor or removed in a major is decided after [x4-modkit's own development is measured off WSL](https://github.com/ecarlste/x4-modkit/issues/254). Plain Linux stays refused until a later spec takes it up, once native Windows is solid; its defaults, a real POSIX launch side and a probe for a running X4 were designed in [#250](https://github.com/ecarlste/x4-modkit/issues/250) and set aside. Every runner message that names the supported platforms names native Windows first.
