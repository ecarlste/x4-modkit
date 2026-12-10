---
schema_version: "1.1"
name: guard-new-ship-lookups
description: "A lookup on a just-spawned ship's order is @-guarded."
plugins: ["../../../plugin"]
tags: ["rule:x4-md-cues/guard-new-ship-lookups", "source:x4-swi-bounty-hunter#23", "suite:x4-md-cues"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

In my MD library `KeepTurn` in `md/mymod.xml` (X4 8.00), `$Enemy` is a ship spawned with `create_ship` a moment ago. Write the `set_value` that stores its current order's id in `$OrderId`, then a `do_if` that runs when that id is `'Attack'`. Reply with the actions in one xml code block.
