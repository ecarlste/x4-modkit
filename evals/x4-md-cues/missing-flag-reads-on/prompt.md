---
schema_version: "1.1"
name: missing-flag-reads-on
description: "An optional on/off setting that defaults on treats a missing value as on."
plugins: ["../../../plugin"]
tags: ["rule:x4-md-cues/missing-flag-reads-on", "source:x4-pirates-life-mod/better-piracy-bug-14", "suite:x4-md-cues"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

My mod's setting `global.$MyMod_Enabled` is 1 (on) or 0 (off), and on by default; in a save from before the setting existed it was never written. In `md/mymod.xml` (X4 8.00), write the `do_if` that guards the mod's behaviour so it runs whenever the setting is on. Reply with the `do_if` in one xml code block.
