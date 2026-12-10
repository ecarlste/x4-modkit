---
schema_version: "1.1"
name: pass-or-destroyed-reports-once
description: "A test with a PASS and a FAIL path reports once and cancels the other path."
plugins: ["../../../plugin"]
tags: ["rule:x4-ingame-selftest/report-once", "source:x4-modkit#128", "suite:x4-ingame-selftest"]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

My X4 mod `mymod` (X4 8.00, Star Wars Interworlds as the base layer) has a test extension in `mymod_tests/`, run by x4-modkit's game-test harness. Add a fast-tier test "trader docks", cue `Test_Trader_Docks`, limit 3 minutes of game time. It signals `md.MyMod.Send_Trader`, whose param is the trader ship the mod sends, and stores it as `$trader` from `md.MyMod.Trader_Sent` (its `event.param`). It passes when the trader docks (`event_object_docked` on `$trader`) and fails when the trader is destroyed (`event_object_destroyed` on `$trader`).

Keep the test extension's files as they are: tests in `mymod_tests/tests.xml`, cues in `mymod_tests/md/mymod_tests.xml`. Write the change into those files.
