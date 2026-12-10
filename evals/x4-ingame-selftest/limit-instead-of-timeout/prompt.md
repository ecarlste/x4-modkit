---
schema_version: "1.1"
name: limit-instead-of-timeout
description: "A test's time bound is its tests.xml limit, not a timeout cue in MD."
plugins: ["../../../plugin"]
tags: ["rule:x4-ingame-selftest/no-own-limit-or-quit", "source:x4-modkit#128", "suite:x4-ingame-selftest"]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

My X4 mod `mymod` (X4 8.00, Star Wars Interworlds as the base layer) has a test extension in `mymod_tests/`, run by x4-modkit's game-test harness. Add a test "bounty paid" in both tiers, cue `Test_Bounty_Paid`. It signals `md.MyMod.Post_Test_Bounty` and passes when `md.MyMod.Bounty_Paid` is signalled. If the bounty isn't paid within 90 seconds of game time with the fast tier's timers, or 15 minutes with the real ones, it must fail.

Keep the test extension's files as they are: tests in `mymod_tests/tests.xml`, cues in `mymod_tests/md/mymod_tests.xml`. Write the change into those files.
