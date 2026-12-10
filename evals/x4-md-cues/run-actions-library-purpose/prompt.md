---
schema_version: "1.1"
name: run-actions-library-purpose
description: "An MD library called with run_actions is declared purpose=\"run_actions\"."
plugins: ["../../../plugin"]
tags: ["rule:x4-md-cues/run-actions-library-purpose", "source:x4-swi-bounty-hunter#23", "suite:x4-md-cues"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

In my MD script `md/mymod.xml` (X4 8.00), write a library `CountWing` that takes a param `Group` (a group of ships) and returns how many of them are operational, and the `run_actions` call from a cue that stores the result in `$Count`. Reply with the library and the call in one xml code block.
