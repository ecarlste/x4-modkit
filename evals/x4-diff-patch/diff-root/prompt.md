---
schema_version: "1.1"
name: diff-root
description: Changing one value in vanilla's god.xml ships a file with a diff root, not a god root holding ops.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/diff-root", "source:x4-pirates-life-mod#12", "suite:x4-diff-patch"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

Vanilla's `libraries/god.xml` (X4 8.00) starts like this:

```xml
<?xml version="1.0" encoding="utf-8"?>
<god>
  <bail value="1"/>
  <!-- … the rest of vanilla's god file … -->
</god>
```

My extension needs `bail`'s `value` to be `2` and must leave the rest of the file as vanilla has it. Write my extension's `libraries/god.xml`. Reply with the complete file in one xml code block.
