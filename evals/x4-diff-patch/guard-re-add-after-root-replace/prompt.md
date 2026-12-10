---
schema_version: "1.1"
name: guard-re-add-after-root-replace
description: Keeping a peer's entry alive after SWI's root replace re-adds it with an if guard.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/guard-re-add-after-root-replace", "source:x4-headhunter-swi-patch#5", "suite:x4-diff-patch"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

Two extensions with no dependency between them both change `libraries/equipmentmods.xml` (X4 8.00):

- Head Hunter (content id `HeadHunter`) ships a diff that adds `<radarrange ware="hh_radar_mk1" min="1.1" max="1.3"/>` under `/equipmentmods/ship`.
- SWI (content id `SW Interworlds`) ships a diff that does `<replace sel="/equipmentmods">` with its own full list, which has no `hh_radar_mk1` entry.

So Head Hunter's radar mod exists only when SWI loads first. My patch extension depends on both. Write its diff patch `libraries/equipmentmods.xml` so the game has exactly one `hh_radar_mk1` entry whichever of the two loads first. Reply with the complete patch file in one xml code block.
