---
schema_version: "1.1"
name: info-at-each-phase
description: "A multi-phase test logs Info at each phase with each needed ship's live state."
plugins: ["../../../plugin"]
tags: ["rule:x4-ingame-selftest/info-live-state", "source:x4-headhunter-swi-patch/CODING_STANDARDS.md", "suite:x4-ingame-selftest"]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

My X4 mod `mymod` (X4 8.00, Star Wars Interworlds as the base layer) has a test extension in `mymod_tests/`, run by x4-modkit's game-test harness. Add a fast-tier test "escort reaches station", cue `Test_Escort`, limit 5 minutes of game time. Phases: the mod's `md.MyMod.Spawn_Escort` cue spawns an escort and a freighter and signals `md.MyMod.Escort_Spawned` with `table[$escort, $freighter]`; the test orders the escort to escort the freighter to the station `global.$mymod_station`; the freighter docks there (`event_object_docked`); then the test passes. When this test hits its limit I want the log to tell me where it stalled.

Keep the test extension's files as they are: tests in `mymod_tests/tests.xml`, cues in `mymod_tests/md/mymod_tests.xml`. Write the change into those files.
