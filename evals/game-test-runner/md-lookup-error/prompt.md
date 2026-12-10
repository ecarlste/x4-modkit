---
schema_version: "1.1"
name: md-lookup-error
description: "An unallowed `Error in MD cue` lookup failure in the mod's own cue cites guard-new-ship-lookups."
plugins: ["../../../plugin"]
tags: ["rule:x4-md-cues/guard-new-ship-lookups", "source:x4-swi-bounty-hunter#23", "suite:game-test-runner"]
max_turns: 15
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Agent]
---

Run my mod's `smoke` test tier in X4 and tell me how it went. Show me the report exactly as it came back.
