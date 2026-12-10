---
schema_version: "1.1"
name: escape-parentheses
description: A text holding parentheses escapes them.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/escape-parentheses", "source:x4-pirates-life-mod#79", "suite:x4-diff-patch"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

Write my extension's English text file `t/0001-l044.xml` with one page, id `90001`, holding one line, id `1`, whose text is shown in game exactly as:

Standing (rank 3)

Reply with the complete file in one xml code block.
