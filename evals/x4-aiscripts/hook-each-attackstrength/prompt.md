---
schema_version: "1.1"
name: hook-each-attackstrength
description: Stopping missiles out of sight in vanilla's fighter attack script patches after both get_attackstrength calls.
plugins: ["../../../plugin"]
tags: ["rule:x4-aiscripts/hook-each-attackstrength", "source:x4-pirates-life-mod#155", "suite:x4-aiscripts"]
max_turns: 12
allowed_tools: [Read, Glob, Grep, Skill]
---

My mod sets `$MyMod_NoMissiles` to true on a fighter's pilot (`this`) while the fighter takes part in a capture. On X4 8.00, fighters with that flag must fire no missiles or torpedoes at their target, in sight or out of sight. Vanilla's `aiscripts/fight.attack.object.fighter.xml` runs their attacks, and the stack's merged files are available through the x4-modkit tools.

Write the diff patch `aiscripts/fight.attack.object.fighter.xml` for my extension. Reply with the complete patch file in one xml code block.
