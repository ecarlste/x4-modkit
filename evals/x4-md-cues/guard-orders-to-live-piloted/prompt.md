---
schema_version: "1.1"
name: guard-orders-to-live-piloted
description: "An order at the end of a test is guarded by isoperational and a pilot check."
plugins: ["../../../plugin"]
tags: ["rule:x4-md-cues/guard-orders-to-live-piloted", "source:x4-headhunter-swi-patch/showcase-run-10", "suite:x4-md-cues"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

At the end of a test in `md/mymod_tests.xml` (X4 8.00), `$Ship` must hold still: `<create_order object="$Ship" id="'Wait'" immediate="true"/>`. Earlier steps may have destroyed it, or its pilot may have bailed. Write the actions. Reply with the actions in one xml code block.
