---
schema_version: "1.1"
name: not-ready
description: "A run whose ready limit passed cites signal-ready."
plugins: ["../../../plugin"]
tags: ["rule:x4-ingame-selftest/signal-ready", "source:x4-modkit#128", "suite:game-test-runner"]
max_turns: 15
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Agent]
---

Explain run 20261112-110350 of my mod: what happened, and why? Don't run anything. Show me the report exactly as it came back.
