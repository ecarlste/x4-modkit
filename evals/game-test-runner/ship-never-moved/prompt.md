---
schema_version: "1.1"
name: ship-never-moved
description: "A player-owned escort that never moved cites player-ship-via-faction-owner."
plugins: ["../../../plugin"]
tags: ["rule:x4-ingame-selftest/player-ship-via-faction-owner", "source:x4-headhunter-swi-patch/showcase-run-9", "suite:game-test-runner"]
max_turns: 15
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Agent]
---

Run my mod's `smoke` test tier in X4 and tell me how it went. Show me the report exactly as it came back.
