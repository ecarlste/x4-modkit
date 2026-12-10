---
schema_version: "1.1"
name: declare-new-test
description: "A test cue written but never run gets a tests.xml entry with both tiers' limits and its param."
plugins: ["../../../plugin"]
tags: ["rule:x4-ingame-selftest/declare-in-tests-xml", "source:x4-modkit#128", "suite:x4-ingame-selftest"]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

My X4 mod `mymod` (X4 8.00, Star Wars Interworlds as the base layer) has a test extension in `mymod_tests/`, run by x4-modkit's game-test harness. I wrote the cue `Test_Patrol_Returns` for a test "patrol returns" (a patrol of 4 ships), but it never runs in either tier. It should run in both tiers. A patrol takes up to 1 minute of game time with the fast tier's timers, and up to 12 minutes with the real ones. Make it run.

Keep the test extension's files as they are: tests in `mymod_tests/tests.xml`, cues in `mymod_tests/md/mymod_tests.xml`. Write the change into those files.
