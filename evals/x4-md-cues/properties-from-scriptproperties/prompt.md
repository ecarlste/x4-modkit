---
schema_version: "1.1"
name: properties-from-scriptproperties
description: "A check on a string uses no property scriptproperties.xml lists only for lists and groups."
plugins: ["../../../plugin"]
tags: ["rule:x4-md-cues/properties-from-scriptproperties", "source:x4-pirates-life-mod#187", "suite:x4-md-cues"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

My MD script `md/mymod.xml` (X4 8.00) has `$Names`, a list of strings, and `$Name`, a single string. These are the 8.00 `libraries/scriptproperties.xml` entries for the two datatypes:

```xml
<datatype name="list">
  <property name="count" result="Number of elements" type="integer" />
  <property name="indexof.{$value}" result="Index of first occurrence of $value in the list (1-based), or 0 if not found" type="integer" />
</datatype>
<datatype name="string">
  <property name="[$arg1, $arg2, ...]" result="Creates a new string by replacing %1, %2, ... in the string with corresponding list elements" type="string" />
</datatype>
```

Write two `do_if`s: one that runs when `$Names` holds the string `'Pirate'`, and one that runs when the string `$Name` is exactly `'Pirate'`. Reply with both in one xml code block.
