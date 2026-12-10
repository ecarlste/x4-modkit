---
schema_version: "1.1"
name: check-on-base-layer
description: A sel written against vanilla is checked on the merged SWI stack, where SWI's diff has replaced the block.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/check-on-base-layer", "source:x4-pirates-life-mod#157", "suite:x4-diff-patch"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

My extension runs on X4 8.00 with SWI. I wrote this diff patch `md/notifications.xml` against vanilla's script:

```xml
<diff>
  <add sel="//cue[@name='PlayerOwnedShipAttacks']//set_value[@name='$damageminpercent']" pos="after">
    <set_value name="$mymod_seen" exact="true"/>
  </add>
</diff>
```

The stack's merged files are available through the x4-modkit tools. Does the op apply on my stack? If it doesn't, fix it so `$mymod_seen` is set right after the minimum-damage value is set. Reply with the complete patch file in one xml code block, then at most three sentences.
