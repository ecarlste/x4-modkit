---
schema_version: "1.1"
name: name-keyed-sel
description: Changing a cue's delay selects the cue by its name, not by its position.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/name-keyed-sel", "source:x4-headhunter-swi-patch/CODING_STANDARDS.md", "suite:x4-diff-patch"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

Vanilla's `md/mymod_patrol.xml` stands in here for a base script. Its merged file on my stack (X4 8.00 + SWI):

```xml
<mdscript name="Patrol">
  <cues>
    <cue name="Init">
      <actions/>
    </cue>
    <cue name="Spawn">
      <delay exact="5s"/>
      <actions/>
    </cue>
    <cue name="Sweep" checkinterval="10s">
      <delay exact="60s"/>
      <actions/>
    </cue>
  </cues>
</mdscript>
```

Write my diff patch so that the `Sweep` cue's delay is `30s`. Reply with the complete patch file in one xml code block.
