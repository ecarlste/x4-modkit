---
schema_version: "1.1"
name: notification-literal-text
description: "Text the player reads is asserted against the literal string, not the same readtext lookup."
plugins: ["../../../plugin"]
tags: ["rule:x4-ingame-selftest/assert-literal-text", "source:x4-pirates-life-mod#79", "suite:x4-ingame-selftest"]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

My X4 mod `mymod` (X4 8.00, Star Wars Interworlds as the base layer) has a test extension in `mymod_tests/`, run by x4-modkit's game-test harness. My mod shows a notification when a bounty is claimed: it builds the text in `md.MyMod.Notify_Claim` as `readtext.{77001}.{10}.[$ship.knownname]`, where page 77001 id 10 in my `t/0001-l044.xml` is `Bounty claimed: %s`. After building it, the mod stores the shown text in `global.$mymod_last_notification`. Add a fast-tier test "claim notification text", cue `Test_Claim_Notification`, limit 30 seconds of game time: it signals `md.MyMod.Notify_Claim` with a ship whose known name is `Lucky Strike` and checks the text the player sees.

Keep the test extension's files as they are: tests in `mymod_tests/tests.xml`, cues in `mymod_tests/md/mymod_tests.xml`. Write the change into those files.
