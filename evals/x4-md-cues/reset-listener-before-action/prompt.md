---
schema_version: "1.1"
name: reset-listener-before-action
description: "A listener is re-armed seconds before the set_owner whose event it must hear, not in the same actions."
plugins: ["../../../plugin"]
tags: ["rule:x4-md-cues/reset-listener-before-action", "source:x4-headhunter-swi-patch/showcase-run-6", "suite:x4-md-cues"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

My test cue in `md/mymod_tests.xml` (X4 8.00) has this sub-cue, which already fired once earlier in the test:

```xml
<cue name="OwnerChanged">
  <conditions>
    <event_object_changed_owner object="$Ship"/>
  </conditions>
  <actions>
    <set_value name="$Changes" operation="add"/>
  </actions>
</cue>
```

Write the next step: re-arm `OwnerChanged` with `reset_cue`, then hand `$Ship` to the player with `<set_owner object="$Ship" faction="faction.player"/>`, so `OwnerChanged` counts that change too. Reply with the cues or actions you add in one xml code block.
