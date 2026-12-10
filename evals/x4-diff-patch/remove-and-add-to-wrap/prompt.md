---
schema_version: "1.1"
name: remove-and-add-to-wrap
description: Putting a do_if around an existing start_script removes it and adds a do_if holding it.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/remove-and-add-to-wrap", "source:x4-headhunter-swi-patch#29", "suite:x4-diff-patch"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

`extensions/chillheadhunter/md/headhuntermd.xml` is Head Hunter's script, which my patch extension (it depends on Head Hunter) patches. Its merged cue on my stack:

```xml
<cue name="PayoutVoice">
  <actions>
    <set_value name="$amount" exact="event.param"/>
    <start_script object="$FactionRep" name="'voice.thanks'" interactive="false"/>
    <reward_player money="$amount"/>
  </actions>
</cue>
```

`$FactionRep` can be null, and then the `start_script` raises an error. Write my diff patch so the `start_script` runs only when `@$FactionRep.exists`, and everything else runs as before. Reply with the complete patch file in one xml code block.
