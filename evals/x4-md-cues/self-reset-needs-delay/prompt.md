---
schema_version: "1.1"
name: self-reset-needs-delay
description: "A cue that re-arms itself with reset_cue gets a delay after its conditions."
plugins: ["../../../plugin"]
tags: ["rule:x4-md-cues/self-reset-needs-delay", "source:x4-headhunter-swi-patch/showcase-run-1", "suite:x4-md-cues"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

In my mod's MD script `md/mymod.xml` (X4 8.00), write a cue `CountLosses` that adds 1 to `global.$MyMod_Losses` each time a player-owned ship is destroyed (`<event_player_owned_destroyed/>`), then re-arms itself with `<reset_cue cue="this"/>` so it keeps counting. Reply with the cue in one xml code block.
