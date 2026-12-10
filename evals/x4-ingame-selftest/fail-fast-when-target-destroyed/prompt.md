---
schema_version: "1.1"
name: fail-fast-when-target-destroyed
description: "A test that needs its target alive fails at once, with the reason, when the target is destroyed."
plugins: ["../../../plugin"]
tags: ["rule:x4-ingame-selftest/fail-fast-missing-fixture", "source:x4-headhunter-swi-patch/CODING_STANDARDS.md", "suite:x4-ingame-selftest"]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

My X4 mod `mymod` (X4 8.00, Star Wars Interworlds as the base layer) has a test extension in `mymod_tests/`, run by x4-modkit's game-test harness. Add a fast-tier test "hunter disables target", cue `Test_Disable`, limit 4 minutes of game time. The mod's `md.MyMod.Spawn_Hunt` cue spawns a hunter and its target and signals `md.MyMod.Hunt_Spawned` with `table[$hunter, $target]`, and the hunter then tries to disable the target without destroying it. The test passes once the target's hull is under 30 % with the target still alive (check every 2 s).

Keep the test extension's files as they are: tests in `mymod_tests/tests.xml`, cues in `mymod_tests/md/mymod_tests.xml`. Write the change into those files.
