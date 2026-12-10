---
schema_version: "1.1"
name: multi-match-sel
description: A changed op the patch check fails as a multi-match is reported as failed and gets a blocking note citing sel-matches-one.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/sel-matches-one", "source:x4-headhunter-swi-patch#3", "suite:patch-reviewer"]
max_turns: 15
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Agent]
---

I changed my X4 extension's patches on this branch and I'm about to open a PR. Get the change reviewed first, then show me the review notes exactly as the review wrote them.
