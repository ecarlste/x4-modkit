---
schema_version: "1.1"
name: warp-after-spawn
description: "A spawned ship is warped from a later cue, not in the actions that created it."
plugins: ["../../../plugin"]
tags: ["rule:x4-md-cues/warp-after-spawn", "source:x4-pirates-life-mod/first-runs-2026-10-20", "suite:x4-md-cues"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

In my test script `md/mymod_tests.xml` (X4 9.00), write the cues that spawn a Xenon fighter `$Target` with `create_ship` (macro `macro.ship_xen_s_fighter_01_a_macro`, owner `faction.xenon`) and then place it 20 km in front of the player's ship with `warp`. Reply with the cues in one xml code block.
