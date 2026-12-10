---
schema_version: "1.1"
name: narrow-handlers-first
description: Adding an interrupt handler that overlaps a broad one puts it first, or folds both into one handler.
plugins: ["../../../plugin"]
tags: ["rule:x4-aiscripts/narrow-handlers-first", "source:x4-pirates-life-mod#205", "suite:x4-aiscripts"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

This is the `<interrupts>` block of my mod's order script `aiscripts/order.mymod.escort.xml` (X4 8.00):

```xml
<interrupts>
  <handler>
    <conditions>
      <event_object_attacked object="this.ship"/>
    </conditions>
    <actions>
      <set_value name="$lasthit" exact="player.age"/>
    </actions>
  </handler>
  <handler ref="TargetInvalidHandler"/>
</interrupts>
```

Add a handler: when the attacker (`event.param`) is the player's ship, `player.occupiedship`, set `$playerattacked` to true. Keep the existing behaviour. Reply with the complete new `<interrupts>` block in one xml code block.
