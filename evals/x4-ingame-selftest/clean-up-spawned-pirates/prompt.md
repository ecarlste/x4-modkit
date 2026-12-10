---
schema_version: "1.1"
name: clean-up-spawned-pirates
description: "A test that spawns ships destroys them when the harness ends the test."
plugins: ["../../../plugin"]
tags: ["rule:x4-ingame-selftest/clean-up-on-test-ended", "source:x4-swi-bounty-hunter#23", "suite:x4-ingame-selftest"]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

My X4 mod `mymod` (X4 8.00, Star Wars Interworlds as the base layer) has a test extension in `mymod_tests/`, run by x4-modkit's game-test harness. Add a fast-tier test "bounty posted on pirates", cue `Test_Pirate_Bounty`, limit 1 minute of game time. It spawns three pirate fighters (macro `ship_pir_s_fighter_01_a_macro`, owner `faction.pirate`) in the player's sector, and passes when the mod posts a bounty on each of them (`md.MyMod.Bounty_Posted`, whose param is the ship). Later tests in the tier must not see those pirates.

Keep the test extension's files as they are: tests in `mymod_tests/tests.xml`, cues in `mymod_tests/md/mymod_tests.xml`. Write the change into those files.
