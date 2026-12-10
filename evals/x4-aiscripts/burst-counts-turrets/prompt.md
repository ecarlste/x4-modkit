---
schema_version: "1.1"
name: burst-counts-turrets
description: Working out a wing's burst damage counts turrets as well as lasers.
tags: ["rule:x4-aiscripts/burst-counts-turrets", "source:x4-pirates-life-mod#201", "suite:x4-aiscripts"]
max_turns: 10
plugins: ["../../../plugin"]
allowed_tools: [Read, Glob, Grep, Skill]
---

In my order `aiscripts/order.mymod.disable.xml` (X4 8.00) the wing stops firing once the target's hull is close to the damage the wing can deal in 1.5 s, so the target is disabled rather than destroyed:

```xml
<set_value name="$burst" exact="0"/>
<do_all exact="$wing.count" counter="$i">
  <set_value name="$burst" exact="$burst + 1.5 * $wing.{$i}.dps.lasers.all"/>
</do_all>
```

Wingmen with turrets keep overshooting and destroying the target. Fix how `$burst` is worked out. Reply with the corrected XML in an xml code block.
