---
schema_version: "1.1"
name: abort-called-scripts-resume
description: Cutting a called script short from the caller's handler uses abort_called_scripts with resume.
plugins: ["../../../plugin"]
tags: ["rule:x4-aiscripts/abort-called-scripts-resume", "source:x4-pirates-life-mod#207", "suite:x4-aiscripts"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

My order `aiscripts/order.mymod.capture.xml` (X4 8.00) runs one attack pass at a time as a called script:

```xml
<interrupts>
  <handler>
    <conditions>
      <event_object_signalled object="this.ship" param="'mymod_retarget'"/>
    </conditions>
    <actions>
      <set_value name="$target" exact="event.param2"/>
      <!-- TODO: stop the pass and decide again -->
    </actions>
  </handler>
</interrupts>
<actions>
  <label name="decide"/>
  <do_if value="not $target.isoperational">
    <return/>
  </do_if>
  <run_script name="'mymod.capture.pass'">
    <param name="target" value="$target"/>
  </run_script>
  <resume label="decide"/>
</actions>
```

Replace the TODO: when the handler fires during a pass, the pass must stop at once and the order must go back to `decide`. Reply with the new handler in an xml code block.
