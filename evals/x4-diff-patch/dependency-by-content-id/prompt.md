---
schema_version: "1.1"
name: dependency-by-content-id
description: Loading after SWI and Head Hunter names their content ids in dependencies, not their folders.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/dependency-by-content-id", "source:x4-headhunter-swi-patch#14", "suite:x4-diff-patch"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

My patch extension, in folder `extensions/hh_swi_patch/`, patches both SWI and Head Hunter, so it must load after both. Their `content.xml` files start like this:

`extensions/starwarsmod_m1/content.xml`:

```xml
<content id="SW Interworlds" name="Star Wars Interworlds" version="100" save="1">
```

`extensions/chillheadhunter/content.xml`:

```xml
<content id="HeadHunter" name="Head Hunter" version="210" save="1">
```

Write my extension's `content.xml` (id `hh_swi_patch`, name "Head Hunter SWI patch", version `100`, for X4 8.00). Reply with the complete file in one xml code block.
