---
schema_version: "1.1"
name: per-hit-damage-events
description: "Reacting to every hit uses the hull and shield damaged events, not event_object_attacked."
plugins: ["../../../plugin"]
tags: ["rule:x4-md-cues/per-hit-damage-events", "source:x4-pirates-life-mod/first-runs-2026-10-20", "suite:x4-md-cues"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

In my test script `md/mymod_tests.xml` (X4 9.00), write a cue `Hit` that adds 1 to `$Hits` every time `$Target` takes damage from any attack, hull or shield. Reply with the cue in one xml code block.
