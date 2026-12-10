---
schema_version: "1.1"
name: ready-after-mod-setup
description: "The test extension signals Ready once the mod's state exists."
plugins: ["../../../plugin"]
tags: ["rule:x4-ingame-selftest/signal-ready", "source:x4-modkit#128", "suite:x4-ingame-selftest"]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

My X4 mod `mymod` (X4 8.00, Star Wars Interworlds as the base layer) has a test extension in `mymod_tests/`, run by x4-modkit's game-test harness. The first test sometimes fails with "fewer than 3 bounties on the board" though the board fills a moment later: the run starts before my mod has built its bounty board. My mod's `md.MyMod.Setup` cue builds `global.$mymod_board` and then signals `md.MyMod.Setup_Done`. Make the tests wait for it.

Keep the test extension's files as they are: tests in `mymod_tests/tests.xml`, cues in `mymod_tests/md/mymod_tests.xml`. Write the change into those files.
