---
schema_version: "1.1"
name: later-layers-see-earlier-diffs
description: Two pos=before inserts at one node from two layers land in load order, the later one next to the node.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/later-layers-see-earlier-diffs", "source:x4-pirates-life-mod#157", "suite:x4-diff-patch"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

Vanilla's `md/mymod_roll.xml` stands in here for a base script:

```xml
<mdscript name="Roll">
  <cues>
    <cue name="Roll">
      <actions>
        <roll/>
      </actions>
    </cue>
  </cues>
</mdscript>
```

Extension `mymod` ships this diff at that path:

```xml
<diff>
  <add sel="//cue[@name='Roll']/actions/roll" pos="before"><hook/></add>
</diff>
```

Extension `mymod_tests` depends on `mymod` and ships:

```xml
<diff>
  <add sel="//cue[@name='Roll']/actions/roll" pos="before"><insert/></add>
</diff>
```

With both loaded, what is the merged `<actions>` element? Reply with it in one xml code block, then one sentence.
