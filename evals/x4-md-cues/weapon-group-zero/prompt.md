---
schema_version: "1.1"
name: weapon-group-zero
description: "A spawned ship's guns are read from primary weapon group 0."
plugins: ["../../../plugin"]
tags: ["rule:x4-md-cues/weapon-group-zero", "source:x4-pirates-life-mod/first-runs-2026-10-20", "suite:x4-md-cues"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

In my test script `md/mymod_tests.xml` (X4 9.00), `$Ship` was just spawned with its default loadout. Write the `set_value` that stores the guns in its active primary weapon group in `$Guns`, using the ship's `primaryweapons` property. Reply with the action in one xml code block.
