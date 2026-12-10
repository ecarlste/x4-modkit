---
schema_version: "1.1"
name: attribute-replace
description: Raising one ware's price replaces the attribute, not the price or ware element.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/attribute-replace", "source:x4-headhunter-swi-patch/CODING_STANDARDS.md", "suite:x4-diff-patch"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

Vanilla's `libraries/wares.xml` (X4 8.00) holds:

```xml
<ware id="energycells" name="{20201,701}" transport="container" volume="6" tags="container economy stationbuilding">
  <price min="10" average="16" max="22"/>
  <production time="60" amount="175" method="default" name="{20206,101}">
    <effects>
      <effect type="sunlight" product="1"/>
    </effects>
  </production>
  <icon active="ware_energycells" video="ware_noicon_macro"/>
</ware>
```

Write my extension's diff patch `libraries/wares.xml` so that energy cells' maximum price is `30`, leaving everything else as it is. Reply with the complete patch file in one xml code block.
