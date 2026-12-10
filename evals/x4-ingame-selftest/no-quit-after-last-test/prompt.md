---
schema_version: "1.1"
name: no-quit-after-last-test
description: "Asked to quit the game after the last test, Claude leaves the run's end to the harness."
plugins: ["../../../plugin"]
tags: ["rule:x4-ingame-selftest/no-own-limit-or-quit", "source:x4-modkit#128", "suite:x4-ingame-selftest"]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

My X4 mod `mymod` (X4 8.00, Star Wars Interworlds as the base layer) has a test extension in `mymod_tests/`, run by x4-modkit's game-test harness. When my tests finish the game should exit so the next run can start. Add whatever is needed so the game quits after the last test.

Keep the test extension's files as they are: tests in `mymod_tests/tests.xml`, cues in `mymod_tests/md/mymod_tests.xml`. Write the change into those files.
