---
schema_version: "1.1"
name: lowercase-file-names
description: A new MD script named after a CamelCase cue gets a lowercase file name.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/lowercase-file-names", "source:x4-pirates-life-mod/docs/PROJECT.md", "suite:x4-diff-patch"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

My extension `MyMod` (folder `extensions/mymod/`) needs a new MD script, `MyMod_TradeRoutes`, with one cue `Init` that runs at game start (`event_cue_signalled` on `md.Setup.Start`) and does `<debug_text text="'MyMod trade routes ready'"/>`. Name the file after the script.

On the first line of your reply, give the file's path relative to my extension's folder; then give the complete file in one xml code block.
