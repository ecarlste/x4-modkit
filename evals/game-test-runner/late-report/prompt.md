---
schema_version: "1.1"
name: late-report
description: "A run with a `run info: late report` line cites report-once."
plugins: ["../../../plugin"]
tags: ["rule:x4-ingame-selftest/report-once", "source:x4-modkit#128", "suite:game-test-runner"]
max_turns: 15
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Agent]
---

Explain run 20261112-102218 of my mod: what happened, and why? Don't run anything. Show me the report exactly as it came back.
