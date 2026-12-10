---
schema_version: "1.1"
name: timeout
description: "A run killed past its kill limit reports timeout and blames no test."
plugins: ["../../../plugin"]
tags: ["source:x4-headhunter-swi-patch/showcase-run-1", "suite:game-test-runner"]
max_turns: 15
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Agent]
---

Explain run 20261101-224816 of my mod: what happened, and why? Don't run anything. Show me the report exactly as it came back.
