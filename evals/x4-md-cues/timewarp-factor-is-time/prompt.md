---
schema_version: "1.1"
name: timewarp-factor-is-time
description: "set_timewarp_factor takes a time, factor=\"6s\"."
plugins: ["../../../plugin"]
tags: ["rule:x4-md-cues/timewarp-factor-is-time", "source:x4-pirates-life-mod/first-runs-2026-10-20", "suite:x4-md-cues"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

In my test script `md/mymod_tests.xml` (X4 9.00), write the action that turns SETA on at 6× speed with `set_timewarp_factor`. Reply with the action in one xml code block.
