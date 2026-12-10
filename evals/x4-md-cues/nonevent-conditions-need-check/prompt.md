---
schema_version: "1.1"
name: nonevent-conditions-need-check
description: "A cue with only a check_value condition carries checkinterval, checktime or onfail."
plugins: ["../../../plugin"]
tags: ["rule:x4-md-cues/nonevent-conditions-need-check", "source:x4-headhunter-swi-patch/showcase-run-10", "suite:x4-md-cues"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

In my MD script `md/mymod.xml` (X4 8.00), write a cue `Milestone` that fires once, when `global.$MyMod_Captures` reaches 10, and shows a `show_help` message. Reply with the cue in one xml code block.
