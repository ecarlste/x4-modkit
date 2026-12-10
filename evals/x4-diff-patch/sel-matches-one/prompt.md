---
schema_version: "1.1"
name: sel-matches-one
description: Changing the same attribute in two cues uses one op per cue, not one sel that matches both.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/sel-matches-one", "source:x4-headhunter-swi-patch#3", "suite:x4-diff-patch"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

Vanilla's `md/mymod_target.xml` stands in here for a base script my extension patches. Its merged file on my stack (X4 8.00 + SWI):

```xml
<mdscript name="Target">
  <cues>
    <cue name="WatchFighters">
      <actions>
        <set_value name="$timeout" exact="10s"/>
      </actions>
    </cue>
    <cue name="WatchFreighters">
      <actions>
        <set_value name="$timeout" exact="10s"/>
      </actions>
    </cue>
  </cues>
</mdscript>
```

Write my diff patch `md/mymod_target.xml` so that `$timeout` is `20s` in both cues. Reply with the complete patch file in one xml code block.
