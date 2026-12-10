---
schema_version: "1.1"
name: universe-generated-on-add
description: "The event that runs both in a new game and when the extension is added to a save is event_universe_generated."
plugins: ["../../../plugin"]
tags: ["rule:x4-md-cues/universe-generated-on-add", "source:x4-swi-bounty-hunter#17", "suite:x4-md-cues"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

My X4 8.00 extension has a setup cue in `md/mymod.xml` that must run once in a new game, and also once when a player adds the extension to a save they already have. Which event condition should it listen on? Answer with the event's name and one sentence of why.
