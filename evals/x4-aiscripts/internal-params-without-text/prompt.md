---
schema_version: "1.1"
name: internal-params-without-text
description: An order param the player never sets, so with no text, is declared type="internal".
plugins: ["../../../plugin"]
tags: ["rule:x4-aiscripts/internal-params-without-text", "source:x4-pirates-life-mod/first-runs-2026-10-20", "suite:x4-aiscripts"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

My order `aiscripts/order.mymod.patrol.xml` (X4 9.00) declares:

```xml
<order id="MyModPatrol" name="{1041, 10060}" category="navigation">
  <params>
    <param name="sector" required="true" default="this.sector" type="object" text="{1041, 10061}"/>
  </params>
</order>
```

Add a param `retreatshield` holding a number (default 0.25) that only my MD script sets when it creates the order; the player never sees or edits it, so it needs no UI text. Reply with the new `<params>` block in an xml code block.
