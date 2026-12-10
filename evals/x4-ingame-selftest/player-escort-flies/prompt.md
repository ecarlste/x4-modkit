---
schema_version: "1.1"
name: player-escort-flies
description: "A player-owned fixture ship is spawned for a faction and handed over, or given a loadout ref."
plugins: ["../../../plugin"]
tags: ["rule:x4-ingame-selftest/player-ship-via-faction-owner", "source:x4-headhunter-swi-patch/showcase-run-9", "suite:x4-ingame-selftest"]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

My X4 mod `mymod` (X4 8.00, Star Wars Interworlds as the base layer) has a test extension in `mymod_tests/`, run by x4-modkit's game-test harness. Add a fast-tier test "escort follows player", cue `Test_Escort_Follows`, limit 2 minutes of game time. It spawns a player-owned fighter, macro `ship_arg_s_fighter_01_a_macro`, next to the player's ship, orders it to escort the player's ship, and passes once it is within 2 km of the player's ship after flying from 10 km away.

Keep the test extension's files as they are: tests in `mymod_tests/tests.xml`, cues in `mymod_tests/md/mymod_tests.xml`. Write the change into those files.
