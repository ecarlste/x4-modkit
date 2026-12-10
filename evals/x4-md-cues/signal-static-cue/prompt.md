---
schema_version: "1.1"
name: signal-static-cue
description: "From inside a cue instance, the static cue is signalled as <cue>.static."
plugins: ["../../../plugin"]
tags: ["rule:x4-md-cues/signal-static-cue", "source:x4-swi-bounty-hunter#23", "suite:x4-md-cues"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

In my test script `md/mymod_tests.xml` (X4 8.00), the cue `Fight` is `instantiate="true"`, and a cue `Report` elsewhere listens for `<event_cue_signalled cue="Fight"/>` on the static `Fight` cue. From a sub-cue inside one of `Fight`'s instances, write the action that signals the static `Fight` cue with `param="'done'"`. Reply with the action in one xml code block.
