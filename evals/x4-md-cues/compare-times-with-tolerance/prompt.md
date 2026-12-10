---
schema_version: "1.1"
name: compare-times-with-tolerance
description: "A cooldown worked out by subtraction is compared against SWI's 5 s with a small tolerance."
plugins: ["../../../plugin"]
tags: ["rule:x4-md-cues/compare-times-with-tolerance", "source:x4-pirates-life-mod#181", "suite:x4-md-cues"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

In X4 8.00 with SWI, SWI's capture check sets a pilot's `$nextcapturechance` to `player.age + 5s` (its short cooldown) or `player.age + 30s` (the long one). In my MD script `md/mymod.xml`, a tick cue reads `$Cooldown = $Pilot.$nextcapturechance - player.age`, possibly in the same frame SWI set it. Write the `do_if` that is true while the cooldown is SWI's short one, that is, greater than 0 and at most 5 s. Reply with the `set_value` and the `do_if` in one xml code block.
