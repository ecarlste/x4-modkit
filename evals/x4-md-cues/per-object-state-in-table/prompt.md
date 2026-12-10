---
schema_version: "1.1"
name: per-object-state-in-table
description: "Per-ship state is kept in a global table keyed by the ship, not as $ship.$x."
plugins: ["../../../plugin"]
tags: ["rule:x4-md-cues/per-object-state-in-table", "source:x4-pirates-life-mod/first-runs-2026-10-20", "suite:x4-md-cues"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

In my MD script `md/mymod.xml` (X4 9.00), write a cue that, each time a ship in the group `$Wing` is hit (`<event_object_hull_damaged group="$Wing"/>`, the ship is `event.object`), adds 1 to a hit counter kept for that ship, and later code can read each ship's count. Reply with the cue in one xml code block.
