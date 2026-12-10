---
schema_version: "1.1"
name: equipment-mods-by-definition
description: "On 8.00, equipment mods are found with get_ware_definition flags=\"equipmentmod\"."
plugins: ["../../../plugin"]
tags: ["rule:x4-md-cues/equipment-mods-by-definition", "source:x4-headhunter-swi-patch#22", "suite:x4-md-cues"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

In my MD script `md/mymod.xml` for X4 8.00, write the actions that put every equipment mod ware in the game into `$Mods`. Reply with the actions in one xml code block.
