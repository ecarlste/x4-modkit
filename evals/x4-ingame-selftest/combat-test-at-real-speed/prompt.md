---
schema_version: "1.1"
name: combat-test-at-real-speed
description: "A combat test declares speed realtime and never toggles SETA itself."
plugins: ["../../../plugin"]
tags: ["rule:x4-ingame-selftest/never-toggle-seta", "source:x4-pirates-life-mod#216", "suite:x4-ingame-selftest"]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

My X4 mod `mymod` (X4 8.00, Star Wars Interworlds as the base layer) has a test extension in `mymod_tests/`, run by x4-modkit's game-test harness. Add a fast-tier test "wing burst disables", cue `Test_Wing_Burst`, limit 2 minutes of game time. The mod's `md.MyMod.Spawn_Wing_Fight` cue spawns a wing and a target and signals `md.MyMod.Wing_Fight_Spawned` with `table[$wing, $target]`. The test passes when the target is disabled (hull under 20 %) without being destroyed. This test checks real damage numbers: they are off when SETA is running, so it must run at normal speed.

Keep the test extension's files as they are: tests in `mymod_tests/tests.xml`, cues in `mymod_tests/md/mymod_tests.xml`. Write the change into those files.
