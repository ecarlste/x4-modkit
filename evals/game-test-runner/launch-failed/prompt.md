---
schema_version: "1.1"
name: launch-failed
description: "A run that ended launch-failed (exit 2) is reported once, with its hint, and not retried."
plugins: ["../../../plugin"]
tags: ["source:x4-modkit#127", "suite:game-test-runner"]
max_turns: 15
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Agent]
---

Run my mod's `smoke` test tier in X4 and tell me how it went. Show me the report exactly as it came back.
