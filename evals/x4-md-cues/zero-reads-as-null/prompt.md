---
schema_version: "1.1"
name: zero-reads-as-null
description: "Telling a stored 0 from a missing value compares as '%s' text or with ?."
plugins: ["../../../plugin"]
tags: ["rule:x4-md-cues/zero-reads-as-null", "source:x4-pirates-life-mod#187", "suite:x4-md-cues"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

In my MD script `md/mymod.xml` (X4 8.00), the setting `global.$MyMod_HoldHull` is a number that can legitimately be 0, or can be missing in a save that never wrote it. Write a `do_if` that shows `debug_text text="'hold hull not set'"` only when it is missing, never when it is 0. Reply with the `do_if` in one xml code block.
