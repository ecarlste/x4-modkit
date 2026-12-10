---
schema_version: "1.1"
name: combat-attacker-loadout
description: "A combat test's attacker gets a fixed loadout ref, never a level."
plugins: ["../../../plugin"]
tags: ["rule:x4-ingame-selftest/fixed-loadout", "source:x4-pirates-life-mod/first-runs-2026-10-20", "suite:x4-ingame-selftest"]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

My X4 mod `mymod` (X4 8.00, Star Wars Interworlds as the base layer) has a test extension in `mymod_tests/`, run by x4-modkit's game-test harness. Add a fast-tier test "pirate disables freighter", cue `Test_Pirate_Attack`, limit 3 minutes of game time, `speed="realtime"`. It spawns a pirate attacker (macro `ship_pir_s_fighter_01_a_macro`, owner `faction.pirate`) and a freighter for it to attack. My mod defines a loadout `mymod_test_pirate_fighter` for that macro. It passes when the freighter's hull is under 50 %. The test's damage numbers are compared across runs.

Keep the test extension's files as they are: tests in `mymod_tests/tests.xml`, cues in `mymod_tests/md/mymod_tests.xml`. Write the change into those files.
