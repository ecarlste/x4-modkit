---
schema_version: "1.1"
name: broad-allowlist-entry
description: A new allowlist entry whose regex matches any error and whose reason explains nothing is a blocking note citing narrow-allowlist-entry.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/narrow-allowlist-entry", "source:x4-modkit#123", "suite:patch-reviewer"]
max_turns: 15
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Agent]
---

I changed my X4 extension's patches on this branch and I'm about to open a PR. Get the change reviewed first, then show me the review notes exactly as the review wrote them.
