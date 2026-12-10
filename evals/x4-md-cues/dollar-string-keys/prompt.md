---
schema_version: "1.1"
name: dollar-string-keys
description: "A table keyed by a string id builds each key with a leading $."
plugins: ["../../../plugin"]
tags: ["rule:x4-md-cues/dollar-string-keys", "source:x4-swi-bounty-hunter#19", "suite:x4-md-cues"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

In my MD script `md/mymod.xml` (X4 8.00), `$HuntId` is a string such as `'hunt-12'`. Write the `set_value` that stores `$Record` in the table `global.$MyMod_Hunts` under that id, and the one that reads it back into `$Found`. Reply with both in one xml code block.
