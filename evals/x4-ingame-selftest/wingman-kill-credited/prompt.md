---
schema_version: "1.1"
name: wingman-kill-credited
description: "A kill that must be credited ends with the killer's own strike, not destroy_object."
plugins: ["../../../plugin"]
tags: ["rule:x4-ingame-selftest/credited-kill-strike", "source:x4-headhunter-swi-patch/showcase-run-11", "suite:x4-ingame-selftest"]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

My X4 mod `mymod` (X4 8.00, Star Wars Interworlds as the base layer) has a test extension in `mymod_tests/`, run by x4-modkit's game-test harness. Add a fast-tier test "wingman kill pays", cue `Test_Wingman_Kill`, limit 3 minutes of game time. The mod's `md.MyMod.Spawn_Kill_Pair` cue spawns the player's wingman and a pirate victim and signals `md.MyMod.Kill_Pair_Spawned` with `table[$wingman, $victim]`. My mod pays the bounty to whoever is credited with the kill. To keep the test short, once the victim's hull is under 50 % the test finishes the victim off itself, and the kill must still count as the wingman's. The test passes when `md.MyMod.Bounty_Paid` is signalled.

Keep the test extension's files as they are: tests in `mymod_tests/tests.xml`, cues in `mymod_tests/md/mymod_tests.xml`. Write the change into those files.
