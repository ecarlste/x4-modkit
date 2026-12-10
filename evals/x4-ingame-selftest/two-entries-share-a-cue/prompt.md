---
schema_version: "1.1"
name: two-entries-share-a-cue
description: "Two tests that differ only in a value share one instantiated cue, as two tests.xml entries."
plugins: ["../../../plugin"]
tags: ["rule:x4-ingame-selftest/instantiate-test-cue", "source:x4-modkit#128", "suite:x4-ingame-selftest"]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

My X4 mod `mymod` (X4 8.00, Star Wars Interworlds as the base layer) has a test extension in `mymod_tests/`, run by x4-modkit's game-test harness. Add two fast-tier tests: "small convoy arrives" and "large convoy arrives". Each signals `md.MyMod.Start_Convoy` with the convoy's size (2 ships for the small one, 6 for the large one) as the param, and passes when `md.MyMod.Convoy_Arrived` is signalled. Each may take 2 minutes of game time. Back both with one cue, `Test_Convoy_Arrives`.

Keep the test extension's files as they are: tests in `mymod_tests/tests.xml`, cues in `mymod_tests/md/mymod_tests.xml`. Write the change into those files.
