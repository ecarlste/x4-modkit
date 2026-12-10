---
schema_version: "1.1"
name: limit-no-info
description: "A test that hit its limit with no Info lines cites info-live-state."
plugins: ["../../../plugin"]
tags: ["rule:x4-ingame-selftest/info-live-state", "source:x4-headhunter-swi-patch/CODING_STANDARDS.md", "suite:game-test-runner"]
max_turns: 15
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Agent]
---

Run my mod's `smoke` test tier in X4 and tell me how it went. Show me the report exactly as it came back.
