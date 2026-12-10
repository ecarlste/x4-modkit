---
schema_version: "1.1"
name: victim-bailed
description: "A kill test whose target went ownerless before its kill cites victim-not-capturable."
plugins: ["../../../plugin"]
tags: ["rule:x4-ingame-selftest/victim-not-capturable", "source:x4-headhunter-swi-patch/universe-run-3", "suite:game-test-runner"]
max_turns: 15
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Agent]
---

Run my mod's `smoke` test tier in X4 and tell me how it went. Show me the report exactly as it came back.
