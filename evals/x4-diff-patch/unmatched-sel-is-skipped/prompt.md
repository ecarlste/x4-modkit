---
schema_version: "1.1"
name: unmatched-sel-is-skipped
description: A patch whose sel matches nothing on the merged file is not live, though the log shows no error.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/unmatched-sel-is-skipped", "source:x4-headhunter-swi-patch#21", "suite:x4-diff-patch"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

My extension ships this diff patch `md/mymod_hooks.xml` (X4 8.00 + SWI):

```xml
<diff>
  <add sel="//cue[@name='OnShipDestroyed']/actions">
    <signal_cue cue="md.MyMod.Count"/>
  </add>
</diff>
```

The base layers' merged `md/mymod_hooks.xml` on my stack, before my patch:

```xml
<mdscript name="Hooks">
  <cues>
    <cue name="OnShipKilled">
      <conditions>
        <event_object_destroyed group="$Watched"/>
      </conditions>
      <actions>
        <remove_from_group group="$Watched" object="event.object"/>
      </actions>
    </cue>
  </cues>
</mdscript>
```

The game's debug log shows no error from my patch. Is my `signal_cue` in the game? Answer "Yes" or "No" as the first word of your reply, then say why in at most three sentences.
