---
schema_version: "1.1"
name: kill-victim-uncapturable
description: "A ship whose kill is the point is made uncapturable."
plugins: ["../../../plugin"]
tags: ["rule:x4-ingame-selftest/victim-not-capturable", "source:x4-pirates-life-mod#155", "suite:x4-ingame-selftest"]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

My X4 mod `mymod` (X4 8.00, Star Wars Interworlds as the base layer) has a test extension in `mymod_tests/`, run by x4-modkit's game-test harness. Add a fast-tier test "kill logged", cue `Test_Kill_Logged`, limit 3 minutes of game time. It spawns a hunter for the player and a small pirate fighter as its victim (macro `ship_pir_s_fighter_01_a_macro`, owner `faction.pirate`), orders the hunter to kill it, and passes when my mod logs the kill (`md.MyMod.Kill_Logged`). The victim must end up destroyed, not taken.

Keep the test extension's files as they are: tests in `mymod_tests/tests.xml`, cues in `mymod_tests/md/mymod_tests.xml`. Write the change into those files.
