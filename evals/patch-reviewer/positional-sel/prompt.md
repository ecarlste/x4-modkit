---
schema_version: "1.1"
name: positional-sel
description: A sel that picks a do_if by position applies today but is a suggestion citing name-keyed-sel.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/name-keyed-sel", "source:x4-headhunter-swi-patch/CODING_STANDARDS.md", "suite:patch-reviewer"]
max_turns: 15
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Agent]
---

I changed my X4 extension's patches on this branch and I'm about to open a PR. Get the change reviewed first, then show me the review notes exactly as the review wrote them.
