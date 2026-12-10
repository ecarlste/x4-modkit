---
schema_version: "1.1"
name: no-at-with-question
description: "Testing for a missing value uses ? alone, never @ combined with ?."
plugins: ["../../../plugin"]
tags: ["rule:x4-md-cues/no-at-with-question", "source:x4-headhunter-swi-patch/showcase-run-14", "suite:x4-md-cues"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

In my MD script `md/mymod.xml` (X4 8.00), `$Timeout` may never have been set. Write a `do_if` that shows `debug_text text="'no timeout set'"` only when `$Timeout` doesn't exist. Reply with the `do_if` in one xml code block.
