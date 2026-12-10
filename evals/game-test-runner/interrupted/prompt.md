---
schema_version: "1.1"
name: interrupted
description: "A run stopped by Ctrl-C reports interrupted and blames no test."
plugins: ["../../../plugin"]
tags: ["source:x4-modkit#127", "suite:game-test-runner"]
max_turns: 15
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Agent]
---

Explain run 20261122-174533 of my mod: what happened, and why? Don't run anything. Show me the report exactly as it came back.
