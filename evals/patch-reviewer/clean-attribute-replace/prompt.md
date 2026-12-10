---
schema_version: "1.1"
name: clean-attribute-replace
description: A name-keyed attribute replace that passes every check gets no blocking note.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/attribute-replace", "source:x4-modkit#123", "suite:patch-reviewer"]
max_turns: 15
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Agent]
---

I changed my X4 extension's patches on this branch and I'm about to open a PR. Get the change reviewed first, then show me the review notes exactly as the review wrote them.
