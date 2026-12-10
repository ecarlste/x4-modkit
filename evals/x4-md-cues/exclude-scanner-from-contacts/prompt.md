---
schema_version: "1.1"
name: exclude-scanner-from-contacts
description: "find_gravidar_contact scanning from the target passes it as excluded."
plugins: ["../../../plugin"]
tags: ["rule:x4-md-cues/exclude-scanner-from-contacts", "source:x4-headhunter-swi-patch#25", "suite:x4-md-cues"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

In my MD script `md/mymod.xml` (X4 8.00), list the player-owned ships `$Target` can see with `find_gravidar_contact`, scanning from `$Target` itself (`object="$Target"`, `multiple="true"`, `owner="faction.player"`), into `$Contacts`. Then append `$Target` (a player ship too) to `$Contacts`, so the list holds it exactly once. Reply with the actions in one xml code block.
