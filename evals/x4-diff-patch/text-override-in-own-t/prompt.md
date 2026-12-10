---
schema_version: "1.1"
name: text-override-in-own-t
description: Fixing Head Hunter's text from a patch extension gives the line again in the patch's own t/ file.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/text-override-in-own-t", "source:x4-headhunter-swi-patch#42", "suite:x4-diff-patch"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

Head Hunter (installed at `extensions/chillheadhunter/`, content id `HeadHunter`) ships `t/0001-l044.xml` with this English line:

```xml
<page id="8008574" title="Head Hunter" descr="" voice="no">
  <t id="112">Bounty payed</t>
</page>
```

My patch extension `hh_swi_patch` (installed at `extensions/hh_swi_patch/`, depends on `HeadHunter`) should make the game show "Bounty paid" instead. Write the file. On the first line of your reply, give its path relative to my extension's folder; then give the complete file in one xml code block.
