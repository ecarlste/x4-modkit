---
schema_version: "1.1"
name: element-replace
description: Changing one attribute by replacing its element is a blocking note citing attribute-replace.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/attribute-replace", "source:x4-headhunter-swi-patch/CODING_STANDARDS.md", "suite:patch-reviewer"]
max_turns: 15
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Agent]
---

I changed my X4 extension's patches on this branch and I'm about to open a PR. Get the change reviewed first, then show me the review notes exactly as the review wrote them.
