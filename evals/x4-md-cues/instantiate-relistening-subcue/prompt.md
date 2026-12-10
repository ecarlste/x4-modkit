---
schema_version: "1.1"
name: instantiate-relistening-subcue
description: "A sub-cue of an instantiated cue that hears two kills is itself instantiate=\"true\"."
plugins: ["../../../plugin"]
tags: ["rule:x4-md-cues/instantiate-relistening-subcue", "source:x4-headhunter-swi-patch/showcase-run-10", "suite:x4-md-cues"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

My test cue in `md/mymod_tests.xml` (X4 8.00) is `<cue name="Test_TwoKills" instantiate="true">`. It spawns two ships, `$A` and `$B`, and the player kills them one after the other. Add a sub-cue `Died` under it that hears each of the two `event_object_destroyed` events (one per ship) and adds 1 to `$Kills` each time, re-arming itself with `reset_cue` after the first. Reply with the sub-cue in one xml code block.
