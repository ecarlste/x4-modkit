---
schema_version: "1.1"
name: parenthesise-unit-lookup
description: "A property lookup on a unit value wraps the whole unit expression in parentheses."
plugins: ["../../../plugin"]
tags: ["rule:x4-md-cues/parenthesise-unit-lookup", "source:x4-headhunter-swi-patch/showcase-run-9", "suite:x4-md-cues"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

In my MD script `md/mymod.xml` (X4 8.00), `$Reward` holds a number of credits. Write a `debug_text` that prints it formatted as a Cr value (with `.formatted`). Reply with the action in one xml code block.
