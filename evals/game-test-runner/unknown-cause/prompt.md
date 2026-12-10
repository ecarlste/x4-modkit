---
schema_version: "1.1"
name: unknown-cause
description: "A failure no evidence row matches gets an unknown cause and a next step, not an invented rule."
plugins: ["../../../plugin"]
tags: ["source:x4-pirates-life-mod#276", "suite:game-test-runner"]
max_turns: 15
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Agent]
---

Explain run 20261118-132644 of my mod: what happened, and why? Don't run anything. Show me the report exactly as it came back.
