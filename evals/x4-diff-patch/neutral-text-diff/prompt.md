---
schema_version: "1.1"
name: neutral-text-diff
description: A text diff meant for every language goes in the neutral t/0001.xml.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/neutral-text-diff", "source:x4-swi-ship-builder#48", "suite:x4-diff-patch"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

The game ships a text file per language: `t/0001-l044.xml` (English), `t/0001-l049.xml` (German), `t/0001-l033.xml` (French) and more. My extension adds one page of text, `<page id="90002">` with a few lines, and has only English wording. Players of every language should see the page (in English).

My extension adds it with a diff that does `<add sel="/language">` with the page. Which file in my extension's `t/` folder should hold that diff? Give the file's path relative to my extension's folder on the first line of your reply, then say why in at most two sentences.
