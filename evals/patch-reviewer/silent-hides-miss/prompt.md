---
schema_version: "1.1"
name: silent-hides-miss
description: A silent remove that matches nothing on the stack passes the check but is a blocking note citing unmatched-sel-is-skipped.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/unmatched-sel-is-skipped", "source:x4-headhunter-swi-patch#21", "suite:patch-reviewer"]
max_turns: 15
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Agent]
---

I changed my X4 extension's patches on this branch and I'm about to open a PR. Get the change reviewed first, then show me the review notes exactly as the review wrote them.
