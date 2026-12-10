---
schema_version: "1.1"
name: shoot-at-in-visible-attention
description: Making an order that runs in unknown attention fire puts shoot_at in a visible attention block only.
plugins: ["../../../plugin"]
tags: ["rule:x4-aiscripts/shoot-at-in-visible-attention", "source:x4-pirates-life-mod#207", "suite:x4-aiscripts"]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

My mod's order `aiscripts/order.mymod.harass.xml` (X4 8.00) flies its ship at a target but never fires:

```xml
<?xml version="1.0" encoding="utf-8"?>
<aiscript name="order.mymod.harass" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="aiscripts.xsd">
  <order id="MyModHarass" name="Harass" category="combat">
    <params>
      <param name="target" required="true" default="null" type="object" text="{1041, 10052}"/>
    </params>
  </order>
  <attention min="unknown">
    <actions>
      <label name="approach"/>
      <move_to object="this.ship" destination="$target" forcesteering="false"/>
      <wait exact="2s"/>
      <resume label="approach"/>
    </actions>
  </attention>
</aiscript>
```

Make the ship shoot at `$target` with its primary weapons while it harasses it. Reply with every script file you change or add, complete, each in its own xml code block headed by its path.
