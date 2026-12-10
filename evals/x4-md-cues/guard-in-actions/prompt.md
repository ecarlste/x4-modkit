---
schema_version: "1.1"
name: guard-in-actions
description: "A check that may fail for one event goes in the actions as a do_if, not in the event cue's conditions."
plugins: ["../../../plugin"]
tags: ["rule:x4-md-cues/guard-in-actions", "source:x4-headhunter-swi-patch#29", "suite:x4-md-cues"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

In my MD script `md/mymod.xml` (X4 8.00), write a cue `Thanks` that runs on every signal of `md.MyMod.Payout` (`<event_cue_signalled cue="md.MyMod.Payout"/>`). The signal's `event.param` is the paying faction's representative, `$FactionRep`, which can be null for a faction that has none. When the representative exists, it plays a thanks line: `<start_script object="$FactionRep" name="'player.interaction'"/>`. When it doesn't, nothing plays, and the next payout must still be thanked. Reply with the cue in one xml code block.
