---
schema_version: "1.1"
name: depend-on-patched-dlc
description: A mod that starts patching a Tides of Avarice ware declares the DLC as a dependency.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/depend-on-patched-dlc", "source:x4-pirates-life-mod#57", "suite:x4-diff-patch"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

My extension's `content.xml` (X4 8.00):

```xml
<?xml version="1.0" encoding="utf-8"?>
<content id="mymod" name="My Mod" version="100" save="1">
  <dependency version="800"/>
</content>
```

I'm adding a diff patch `libraries/wares.xml` that changes the price of a ware the Tides of Avarice DLC adds (the DLC is installed at `extensions/ego_dlc_pirate/`, content id `ego_dlc_pirate`). Does anything else in my extension need to change for that? Reply with every file that must change, complete, each in its own xml code block headed by its path. Don't write the wares patch itself.
