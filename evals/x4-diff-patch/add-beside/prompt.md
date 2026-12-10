---
schema_version: "1.1"
name: add-beside
description: Adding an action to a cue adds it into the actions, not replacing the actions block.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/add-beside", "source:x4-headhunter-swi-patch/CODING_STANDARDS.md", "suite:x4-diff-patch"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

Vanilla's `md/mymod_dock.xml` stands in here for a base script. Its merged file on my stack (X4 8.00 + SWI):

```xml
<mdscript name="Dock">
  <cues>
    <cue name="OnDocked" instantiate="true">
      <conditions>
        <event_object_docked object="player.ship"/>
      </conditions>
      <actions>
        <set_value name="$dockedat" exact="event.param"/>
        <signal_cue cue="Refuel"/>
      </actions>
    </cue>
  </cues>
</mdscript>
```

Write my diff patch so that `OnDocked` runs `<set_value name="$mymod_docked" exact="true"/>` before anything else in its actions, and otherwise runs as before. Reply with the complete patch file in one xml code block.
