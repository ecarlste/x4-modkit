---
schema_version: "1.1"
name: wingman-never-fired
description: "A player wingman ordered to attack that never fired cites hostile-before-attack."
plugins: ["../../../plugin"]
tags: ["rule:x4-ingame-selftest/hostile-before-attack", "source:x4-pirates-life-mod/first-runs-2026-10-20", "suite:game-test-runner"]
max_turns: 15
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Agent]
---

Run my mod's `smoke` test tier in X4 and tell me how it went. Show me the report exactly as it came back.
