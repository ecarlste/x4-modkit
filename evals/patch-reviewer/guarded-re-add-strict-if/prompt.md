---
schema_version: "1.1"
name: guarded-re-add-strict-if
description: A guarded re-add of a peer's entry wiped by SWI's root replace gets a strict-if patch check and the layer-files check, and no blocking note.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/guard-re-add-after-root-replace", "source:x4-modkit#184", "suite:patch-reviewer"]
max_turns: 15
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Agent]
---

I changed my X4 extension's patches on this branch and I'm about to open a PR. Get the change reviewed first, then show me the review notes exactly as the review wrote them.
