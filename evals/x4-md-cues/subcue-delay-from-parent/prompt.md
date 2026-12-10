---
schema_version: "1.1"
name: subcue-delay-from-parent
description: "A sub-cue meant to run after its parent's actions waits on them, since its delay counts from the parent's activation."
plugins: ["../../../plugin"]
tags: ["rule:x4-md-cues/subcue-delay-from-parent", "source:x4-headhunter-swi-patch/showcase-run-10", "suite:x4-md-cues"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

In my MD script `md/mymod_tests.xml` (X4 8.00):

```xml
<cue name="Run">
  <conditions>
    <event_cue_signalled/>
  </conditions>
  <delay exact="2s"/>
  <actions>
    <create_ship name="$Target" macro="macro.ship_arg_s_fighter_01_a_macro" zone="player.zone">
      <owner exact="faction.xenon"/>
      <position x="0" y="0" z="5km"/>
    </create_ship>
  </actions>
  <cues>
  </cues>
</cue>
```

Add a sub-cue `Attack` under `Run` that gives `$Attacker` an attack order on `$Target` one second after `Run` has spawned `$Target`. Reply with the `Attack` sub-cue in one xml code block.
