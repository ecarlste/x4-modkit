---
schema_version: "1.1"
name: isunit-not-typename
description: "Drones are skipped with isunit, not a display-name compare."
plugins: ["../../../plugin"]
tags: ["rule:x4-md-cues/isunit-not-typename", "source:x4-headhunter-swi-patch#26", "suite:x4-md-cues"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

In my MD script `md/mymod.xml` (X4 8.00), this loop counts the ships near the player:

```xml
<do_for_each name="$Ship" in="$Nearby">
  <set_value name="$Count" operation="add"/>
</do_for_each>
```

Change it so drones are not counted. Reply with the new loop in one xml code block.
