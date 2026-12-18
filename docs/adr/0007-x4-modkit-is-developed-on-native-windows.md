# 0007: x4-modkit is developed on native Windows

**Status:** Accepted, 2026-12-18
**Ticket:** [Make x4-modkit's own development fast on native Windows](https://github.com/ecarlste/x4-modkit/issues/259)

## Context

Until now, x4-modkit was developed in WSL 2. WSL was tuned until it was fast, and on the main dev machine it runs `CI=1 npm test` in under 40 s. The people who use x4-modkit, X4 modders, almost all work on native Windows instead, not WSL or Linux. The runner already supports only native Windows ([ADR 0004's platform amendment](0004-game-test-runner-package-and-game-lock.md#amendment-platform)). Measuring native Windows against WSL in [#254](https://github.com/ecarlste/x4-modkit/issues/254) found problems that development in WSL had hidden: the runner's X4 probe took 25 s a call through WMI (#256), and a Windows clone failed the contract gate (#257).

## Decision

x4-modkit's own development moves off WSL to native Windows: the clone, Claude Code sessions, the SessionStart hook, the test suite and the gates all run there. The move happens as soon as the baseline in #259 is recorded. It doesn't wait until Windows is as fast as WSL. Making development fast there is #259's work, and the move is how the rest of that slowness gets found. The user's other X4 projects follow, each as its own effort.

WSL isn't removed. It keeps working and keeps its tests, but it is no longer where development happens. Whether the runner's WSL support is deprecated or removed is still decided as ADR 0004's amendment says.

## Considered and rejected

- **Staying on WSL and testing Windows only in CI:** CI shows whether something works on Windows, but not what it's like to develop there. Slow process starts, Defender, line endings and WMI hit every modder and stay invisible from WSL.
- **Moving only once Windows matches WSL:** some of the gap may never close, since each process start costs about 0.1 s on Windows. And daily use finds slowness that no benchmark covers, so waiting would hide the problems the move is meant to expose.
