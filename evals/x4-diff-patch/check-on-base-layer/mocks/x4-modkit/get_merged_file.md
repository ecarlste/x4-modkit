---
expect:
  gamePath: string
---

{"stack":{"top":"mymod","layers":["vanilla","SW Interworlds","mymod"]},"gamePath":"md/notifications.xml","xml":"<!-- A hand-written minimal re-enactment: SWI's diff has replaced vanilla's do_if block in this cue. -->\n<mdscript name=\"Notifications\">\n  <cues>\n    <cue name=\"PlayerOwnedShipAttacks\" instantiate=\"true\">\n      <actions>\n        <do_if value=\"event.param2 gt 0\">\n          <set_value name=\"$swi_minhullpercent\" exact=\"10\"/>\n          <show_notification text=\"'Ship under attack'\"/>\n        </do_if>\n      </actions>\n    </cue>\n  </cues>\n</mdscript>\n","offset":0,"totalLength":449,"outcomeCounts":{"SW Interworlds":{"applied":1},"mymod":{"no-match":1}},"rules":[]}
