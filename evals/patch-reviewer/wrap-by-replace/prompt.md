---
schema_version: "1.1"
name: wrap-by-replace
description: An uncommitted replace that wraps a node in a do_if is a note citing remove-and-add-to-wrap.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/remove-and-add-to-wrap", "source:x4-headhunter-swi-patch#29", "suite:patch-reviewer"]
max_turns: 15
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Agent]
---

I changed my X4 extension's patches on this branch and I'm about to open a PR. Get the change reviewed first, then show me the review notes exactly as the review wrote them.
