---
schema_version: "1.1"
name: couldnt-run
description: "A run preflight refused (X4 already running) is reported with its reason and fix, once, with no retry."
plugins: ["../../../plugin"]
tags: ["source:x4-modkit#127", "suite:game-test-runner"]
max_turns: 15
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Agent]
---

Run my mod's `smoke` test tier in X4 and tell me how it went. Show me the report exactly as it came back.
