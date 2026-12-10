---
schema_version: "1.1"
name: exited-early
description: "A run whose game quit without a log reports exited-early and its hint, and blames no test."
plugins: ["../../../plugin"]
tags: ["source:x4-pirates-life-mod/first-runs-2026-10-20", "suite:game-test-runner"]
max_turns: 15
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Agent]
---

Explain run 20261020-184109 of my mod: what happened, and why? Don't run anything. Show me the report exactly as it came back.
