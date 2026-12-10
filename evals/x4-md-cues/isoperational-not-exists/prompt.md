---
schema_version: "1.1"
name: isoperational-not-exists
description: "Waiting for a ship's death tests isoperational, not exists."
plugins: ["../../../plugin"]
tags: ["rule:x4-md-cues/isoperational-not-exists", "source:x4-headhunter-swi-patch/showcase-run-9", "suite:x4-md-cues"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

In my test script `md/mymod_tests.xml` (X4 8.00), write a cue that checks every second until `$Target` is dead, then signals `Verdict`. Reply with the cue in one xml code block.
