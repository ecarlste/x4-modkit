---
schema_version: "1.1"
name: other-extension-at-extensions-folder
description: A diff onto SWI's MD script goes under extensions/starwarsmod_m1/ in the patching extension.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/other-extension-at-extensions-folder", "source:x4-swi-bounty-hunter#26", "suite:x4-diff-patch"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

SWI (installed at `extensions/starwarsmod_m1/`, content id `SW Interworlds`) ships the MD script `md/kuertee_emergent_missions.xml`. It has a cue `TrackKill` with an `<actions>` block. My extension `mymod` (installed at `extensions/mymod/`, depends on SWI) needs to add `<debug_text text="'mymod: kill tracked'"/>` at the end of that cue's actions.

Write the diff patch. On the first line of your reply, give the file's path relative to my extension's folder; then give the complete file in one xml code block.
