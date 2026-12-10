---
schema_version: "1.1"
name: hauler-hull-floor
description: "Ships a later phase needs get a hull floor."
plugins: ["../../../plugin"]
tags: ["rule:x4-ingame-selftest/min-hull-on-fixtures", "source:x4-headhunter-swi-patch/CODING_STANDARDS.md", "suite:x4-ingame-selftest"]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

My X4 mod `mymod` (X4 8.00, Star Wars Interworlds as the base layer) has a test extension in `mymod_tests/`, run by x4-modkit's game-test harness. Add a fast-tier test "hauler ambush", cue `Test_Hauler_Ambush`, limit 5 minutes of game time. Phase 1: it spawns a hauler `$hauler` that flies through a pirate sector to `global.$mymod_station`. Phase 2: once `$hauler` docks there, it spawns a pirate that attacks the docked hauler, and the test passes when my mod signals `md.MyMod.Ambush_Alert` for `$hauler`. Pirates in that sector often shoot at the hauler on the way.

Keep the test extension's files as they are: tests in `mymod_tests/tests.xml`, cues in `mymod_tests/md/mymod_tests.xml`. Write the change into those files.
