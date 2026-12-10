---
schema_version: "1.1"
name: quot-delimited-sel
description: A sel keyed on an attribute value holding single quotes is delimited with &quot;.
plugins: ["../../../plugin"]
tags: ["rule:x4-diff-patch/quot-delimited-sel", "source:x4-pirates-life-mod#34", "suite:x4-diff-patch"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

Vanilla's `md/mymod_menu.xml` stands in here for a base script. Its merged file on my stack (X4 8.00):

```xml
<mdscript name="Menu">
  <cues>
    <cue name="Handler" instantiate="true">
      <actions>
        <do_if value="event.param == 'g_open'">
          <set_value name="$open" exact="true"/>
        </do_if>
        <do_elseif value="event.param == 'g_trade'">
          <set_value name="$trade" exact="true"/>
        </do_elseif>
      </actions>
    </cue>
  </cues>
</mdscript>
```

Write my diff patch so that `<set_value name="$mymod_traded" exact="true"/>` becomes the first action inside the `do_elseif` for `'g_trade'`. Select that `do_elseif` by its exact `value`. Reply with the complete patch file in one xml code block.
