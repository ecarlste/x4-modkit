---
schema_version: "1.1"
name: claim-test-marine
description: "A claim test puts a marine on the claiming ship."
plugins: ["../../../plugin"]
tags: ["rule:x4-ingame-selftest/claim-needs-marine", "source:x4-pirates-life-mod/first-runs-2026-10-20", "suite:x4-ingame-selftest"]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

My X4 mod `mymod` (X4 8.00, Star Wars Interworlds as the base layer) has a test extension in `mymod_tests/`, run by x4-modkit's game-test harness. Add a fast-tier test "abandoned ship claimed", cue `Test_Claim`, limit 3 minutes of game time. It spawns an ownerless fighter (owner `faction.ownerless`) and a player-owned corvette `$claimer`, orders `$claimer` to claim the fighter, and passes when the fighter's owner is `faction.player`.

Keep the test extension's files as they are: tests in `mymod_tests/tests.xml`, cues in `mymod_tests/md/mymod_tests.xml`. Write the change into those files.
