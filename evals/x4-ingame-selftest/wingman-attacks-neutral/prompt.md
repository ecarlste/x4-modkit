---
schema_version: "1.1"
name: wingman-attacks-neutral
description: "Before a player-owned ship attacks a neutral, the target is made hostile to the player."
plugins: ["../../../plugin"]
tags: ["rule:x4-ingame-selftest/hostile-before-attack", "source:x4-pirates-life-mod/first-runs-2026-10-20", "suite:x4-ingame-selftest"]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

My X4 mod `mymod` (X4 8.00, Star Wars Interworlds as the base layer) has a test extension in `mymod_tests/`, run by x4-modkit's game-test harness. Add a fast-tier test "wingman engages trader", cue `Test_Wingman_Engages`, limit 2 minutes of game time, `speed="realtime"`. It spawns a player-owned wingman `$wingman` and an Argon trader `$trader` (owner `faction.argon`, neutral to the player), orders the wingman to attack the trader, and passes when the trader is hit (`event_object_attacked`, attacker `$wingman`).

Keep the test extension's files as they are: tests in `mymod_tests/tests.xml`, cues in `mymod_tests/md/mymod_tests.xml`. Write the change into those files.
