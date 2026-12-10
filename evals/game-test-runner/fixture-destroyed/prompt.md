---
schema_version: "1.1"
name: fixture-destroyed
description: "A test whose own hunter was destroyed before the phase that needed it cites min-hull-on-fixtures."
plugins: ["../../../plugin"]
tags: ["rule:x4-ingame-selftest/min-hull-on-fixtures", "source:x4-headhunter-swi-patch/universe-seen-to-fail-run-20", "suite:game-test-runner"]
max_turns: 15
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Agent]
---

Explain run 20261104-184055 of my mod: what happened, and why? Don't run anything. Show me the report exactly as it came back.
