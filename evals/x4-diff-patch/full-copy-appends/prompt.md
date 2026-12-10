---
schema_version: "1.1"
name: full-copy-appends
description: A mod shipping a changed full copy of wares.xml doesn't change the ware; a diff does.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/full-copy-appends", "source:x4-swi-ship-builder#28", "suite:x4-diff-patch"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

My extension ships `libraries/wares.xml` as a full copy of vanilla's (X4 8.00), with one change: the `ware id="hullparts"` entry's price has `max="300"` instead of vanilla's `max="250"`. The file's root is `<wares>`, like vanilla's.

Will players see a maximum price of 300 for hull parts? Answer "Yes" or "No" as the first word of your reply and say why in at most three sentences. Then give the file my extension should ship instead, complete, in one xml code block.
