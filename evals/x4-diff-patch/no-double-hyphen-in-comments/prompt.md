---
schema_version: "1.1"
name: no-double-hyphen-in-comments
description: A comment naming a double-dash command-line flag keeps -- out of the comment.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/no-double-hyphen-in-comments", "source:x4-pirates-life-mod#23", "suite:x4-diff-patch"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

Write my extension's `md/mymod_config.xml` (X4 8.00): an `mdscript` named `MyModConfig` with one cue, `Init`, that runs once at game start (`event_cue_signalled` on `md.Setup.Start`) and sets `global.$MyModDebug` to false.

Put an XML comment above the cue telling whoever edits the file that our build script turns debugging on when it runs with its `--debug` option, and that the value here must stay false. Reply with the complete file in one xml code block.
