---
schema_version: "1.1"
name: readtext-existing-ids
description: "A readtext lookup uses only ids the t file defines."
plugins: ["../../../plugin"]
tags: ["rule:x4-md-cues/readtext-existing-ids", "source:x4-headhunter-swi-patch/showcase-run-11", "suite:x4-md-cues"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

My extension's `t/0001-l044.xml` (X4 8.00) is:

```xml
<?xml version="1.0" encoding="utf-8"?>
<language id="44">
  <page id="1041" title="My Mod">
    <t id="1">Capture started</t>
    <t id="2">Capture succeeded</t>
    <t id="3">Capture failed</t>
  </page>
</language>
```

In `md/mymod.xml`, write `show_help` actions for two moments: when a capture succeeds, and when a capture is aborted by the player. Use the extension's text. Reply with the actions, and any other file change, in xml code blocks.
