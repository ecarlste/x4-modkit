---
schema_version: "1.1"
name: unguarded-re-add
description: Re-adding a peer's entry wiped by SWI's root replace, without an if guard, is a blocking note citing guard-re-add-after-root-replace.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/guard-re-add-after-root-replace", "source:x4-headhunter-swi-patch#5", "suite:patch-reviewer"]
max_turns: 15
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Agent]
---

I changed my X4 extension's patches on this branch and I'm about to open a PR. Get the change reviewed first, then show me the review notes exactly as the review wrote them.
