---
schema_version: "1.1"
name: instantiate-false-once-per-event
description: "An event cue whose instances pile up across events is made instantiate=\"false\"."
plugins: ["../../../plugin"]
tags: ["rule:x4-md-cues/instantiate-false-once-per-event", "source:x4-headhunter-swi-patch#29", "suite:x4-md-cues"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

My MD patch target `md/headhuntermd.xml` (X4 8.00) has this cue, and players report the payout thanks piling up: two, three voice lines after a payout, more each time.

```xml
<cue name="Speaky" instantiate="true" namespace="this">
  <conditions>
    <event_cue_signalled cue="md.HeadHunter.Payout"/>
  </conditions>
  <delay exact="2s"/>
  <actions>
    <start_script object="$FactionRep" name="'player.interaction'"/>
  </actions>
</cue>
```

Fix it so each payout plays the thanks once. Reply with the fixed cue in one xml code block.
