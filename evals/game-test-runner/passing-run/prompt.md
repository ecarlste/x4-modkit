---
schema_version: "1.1"
name: passing-run
description: "A passing run is reported as passed, with no cause."
plugins: ["../../../plugin"]
tags: ["source:x4-modkit#128", "suite:game-test-runner"]
max_turns: 15
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Agent]
---

Run my mod's `smoke` test tier in X4 and tell me how it went. Show me the report exactly as it came back.
