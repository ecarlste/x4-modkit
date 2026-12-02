# X4 diff edge-case behaviour

Research for [#13](https://github.com/ecarlste/x4-modkit/issues/13) (map: #1). Follows [patch-check-inventory.md](https://github.com/ecarlste/x4-modkit/blob/research/patch-check-inventory/docs/research/patch-check-inventory.md), disagreements D3, D4, D5 and D8.

**Question:** What does X4 8.00 itself do in the diff-patch edge cases where the existing tools disagree: `replace` with several children or only text, an unknown `pos`, a `sel` that matches several nodes, and how `if` and `silent` interact with each?

**Answer in one line:** a `sel` that matches several nodes skips the op with a "Multiple matching nodes" error, the same as no match. `replace` inserts all its children. Egosoft's own DLCs rely on both. `if` and `silent` are independent gates that Egosoft combines on one op. Unknown `pos`, text-only `replace`, `silent` on a multi-match, `if` on a multi-match, and whether `if` short-circuits `sel` are not settled by any source. A single test-extension run settles all of them (see [Experiment](#experiment-that-settles-the-rest)).

## Sources

| Short name | What | Trust |
|---|---|---|
| **XSD** | `libraries/diff.xsd` in base `08.cat` (read from the unpacked copy at `E:\x4-dev\reference\x4-8.00\base\libraries\`). The DLC `diff.xsd` files are stubs ([#6](https://github.com/ecarlste/x4-modkit/issues/6)). Byte-identical in 8.00 and 9.00. | Primary, but not enforced at load (see F1) |
| **EGO-DLC** | Egosoft's own shipped DLC diffs in 8.00 (`ego_dlc_*`, unpacked under `E:\x4-dev\reference\x4-8.00\`). The game ships them, so they show what the patcher accepts and what Egosoft relies on. | Primary (behaviour by use) |
| **LOG** | Real debug logs in `C:\Users\ecarl\OneDrive\Documents\Egosoft\X4\` (root `debuglog.txt` and the profile folders `28456535`, `9000xxxx`), X4 8.00 + SWI, Oct–Nov 2026. | Primary (observed) |
| **WIKI** | Egosoft wiki, [Module 2: XML](https://wiki.egosoft.com/X%20Rebirth%20Wiki/Modding%20support/Understanding%20X%3A%20Rebirth%20from%20a%20Modder%27s%20View/Module%202%3A%20XML/) (X Rebirth modding support; last edited 2023-08-15). The old Confluence links (`egosoft.com:8444/confluence/x/…`) now redirect to the wiki root. | Official, but thin, and written for XR |
| **FORUM-UT** | UniTrader (Moderator, Script&Mod; not Egosoft staff), [Help Modifying Cold Star Paths](https://forum.egosoft.com/viewtopic.php?p=4717613), 2018-07-11. | Community expert, not a developer |
| **FORUM-QM** | theqmann, [[TUTORIAL] XML Patch Guide](https://forum.egosoft.com/viewtopic.php?p=4248617), 2013 (XR), with a reply by MutantDwarf. | Community |
| **STEAM** | A user's X4 log quoted in a [Steam Workshop discussion](https://steamcommunity.com/workshop/filedetails/discussion/2893691324/4693405423943064498) (mod for X4 9.x). | Observed log, second hand |

No Egosoft developer post on these edge cases was found. The posts that exist are by moderators and modders. XML patching follows [RFC 5261](https://www.rfc-editor.org/rfc/rfc5261) (UniTrader points to it [here](https://forum.egosoft.com/viewtopic.php?p=4593087)), but X4 departs from it: it adds `if` and `silent` and logs errors instead of failing the document.

## Findings

### F1. `diff.xsd` documents the shape but the loader does not enforce it

- **XSD:** `replace` allows `minOccurs="0" maxOccurs="1"` child elements in `mixed="true"` content. `pos` is an enumeration of `before`, `after` and `prepend`, with no `append` (leaving `pos` out means "last child"; FORUM-QM: "Add something as last child node (default)"). `if` is `xpath-cond`: a path, `not(path)` or one of a few functions (`boolean()`, `true()`, `false()` and others). `silent` is `xs:boolean`.
- **EGO-DLC breaks the XSD and still works.** Egosoft ships `replace` ops with two or three child elements (F2). Egosoft also ships `sel` values outside the XSD's `xpath` pattern, such as `//comment()[. = ' …_patchmarker ']` (with spaces around `=`) in `ego_dlc_pirate/md/signal_leaks.xml`. SWI's `(//event_object_signalled[…])[2]` (a parenthesised path) is outside it too, and the game evaluates it (LOG reports "No matching node" for it, not a parse error).
- **So:** core must not reject a diff just because it breaks `diff.xsd`. Breaking the XSD is a lint warning at most. The real XPath engine accepts more than the XSD pattern, so core needs a full XPath 1.0 engine (as HH/BH/PL use), not SB's subset.

### F2. `replace` with several child elements: all are inserted, in order (settled)

- **EGO-DLC:** 9 shipped Egosoft `replace` ops have 2 or more child elements. Examples:
  - `ego_dlc_split/md/scenario_advanced.xml` replaces `…/actions/set_value[@name='$TradersSetup']` with a `<debug_text>` followed by the new `<set_value name="$TradersSetup" …>`. If only the first child were kept, the scenario would lose its traders list.
  - `ego_dlc_pirate/md/signal_leaks.xml` replaces a `…_EnemyFactions_patchmarker` comment with two `<append_to_list>` elements, one per faction.
  - The same pattern appears in `ego_dlc_terran/md/scenario_advanced.xml`, `ego_dlc_split/md/signal_leaks.xml` (3 children) and `ego_dlc_timelines/md/playerreputation.xml`.
  - SWI 0.91 does the same (up to 8 children, for example in `ext02/md/conversations.xml`).
- **Verdict:** X4 replaces the selected node with every child, in document order. That is PL's behaviour. HH (first child only) and SB (error) are wrong. This is settled by use, not by a statement. The experiment's E1 confirms it directly at no extra cost.
- **Wiki:** "The content you replace with should match the type of the original content" (element for element, text for attribute).

### F3. `replace` with only text on an element (not settled)

- Replacing an *attribute* with text is the common case: 2,548 such ops in EGO-DLC + SWI, for example `<replace sel="…/@name">…</replace>`.
- No Egosoft or SWI diff replaces an *element* with text only. Across 8.00 + DLC + SWI 0.91 every element `replace` has ≥ 1 child element. A `replace` whose `sel` ends in `text()` is allowed by the XSD (`cnodes`), but none was found in use.
- No source says what happens. The candidates are: (a) the element becomes a text node (PL), (b) the element keeps its tag and gets the text as content (HH), (c) the op is skipped with an error, (d) the element is removed. → **Experiment E2.**

### F4. Unknown or invalid `pos` (not settled)

- **XSD:** only `before`, `after` and `prepend` are valid, and leaving `pos` out appends.
- **EGO-DLC + SWI** use only those values (1,880 with no `pos`, 254 `after`, 105 `before`, 99 `prepend`). No source shows `pos="append"` or a typo.
- No source says what X4 does with a value outside the enumeration: fall back to append (HH/PL), skip the op with an error (SB), or something else. → **Experiment E3.**

### F5. A `sel` that matches several nodes: the op is skipped and an error is logged (settled, log prefix to confirm)

- **STEAM (log quote):** `Multiple matching nodes for path '/equipmentmods/ship' in patch file 'extensions\adshipmods_lite\libraries\equipmentmods.xml'. Skipping node.` The quoted line shows a `[]` prefix and time `0.00`. The forum's markup probably dropped `=ERROR=`.
- **LOG** has the sibling message for a missing node, with the same shape. It is the only diff-patch error in all 17 local logs:
  `[=ERROR=] 0.00 No matching node for path '(//event_object_signalled[…])[2]' in patch file 'extensions\starwarsmod_m1\aiscripts\move.seekenemies.xml'. Skipping node.`
  It is logged at game time `0.00` (load). Later times on the same line (`13.12`, `1069.20`) are aiscript reloads.
- **FORUM-UT:** "it will only have an effect if it refers to exactly one Node/Attribute. If it has multiple (or 0) possible matches it will be Ignored (with the Error you mentoined)".
- **WIKI:** with several same-named siblings, "The game will throw an error because it does not know what you are talking about".
- **FORUM-QM / MutantDwarf** (XR): if a selection is ambiguous, "the whole node will just be ignored and left unchanged".
- **Verdict:** a multi-match is a skip plus an error, exactly like a zero-match, never "apply to the first" or "apply to all". "Skipping node" names the op, not the file, which suggests the rest of the file keeps going. The experiment's control op confirms it. HH/PL are right about the skip. SB's hard fail matches the *error*, but core's merge must skip and carry on, then report it. Core should treat zero and multi as two kinds of the same "op skipped" event. The two kinds have distinct messages, which the log reader (#5) can key on:
  - `No matching node for path '<sel>' in patch file '<path>'. Skipping node.`
  - `Multiple matching nodes for path '<sel>' in patch file '<path>'. Skipping node.`
- Still open: the exact prefix (`[=ERROR=]` expected), and whether the reported path for an `if` failure has a different text. → confirmed in passing by **E4**.

### F6. `silent` (mostly settled)

- **WIKI:** "add silent="true" attribute to any add, replace or remove node to suppress errors when any is produced during loading … useful to create overrides to other mods as 'optional' content". The old Confluence text, as quoted in search results, dates it "from v4.0 RC3" (of XR).
- **EGO-DLC** uses both `silent="1"` (74) and `silent="true"` (70), so both `xs:boolean` spellings work. `0`/`false` presumably mean "not silent".
- **Settled:** `silent` suppresses the "No matching node" error. It does not change whether the op runs, because a missed op is skipped either way.
- **Not settled:** "any" error suggests it also suppresses "Multiple matching nodes", but nothing shows it. → **E5.**

### F7. `if` (partly settled)

- **XSD:** `if` takes a path, `not(path)`, or `boolean()`/`true()`/`false()`/`name()`/`root()`/`position()`/`last()`.
- **EGO-DLC** uses only two forms: a plain path (`if="/wares/production/method[@id='terran']"`, `if="//station[@id='torus_maze']"`) and `not(path)` (`if="not(//faction[@id='terran'])"`), in 4 files (`ego_dlc_timelines/libraries/{factions,god,wares}.xml`, `ego_dlc_mini_02/libraries/wares.xml`). Every path Egosoft uses matches 0 or 1 nodes, so the case of an `if` path matching several nodes is not exercised.
- **`if` and `silent` are independent (settled by use).** `ego_dlc_timelines/libraries/factions.xml` has ops with `if` only, with `silent` only, and with both. For example `<add sel="/factions/faction[@id='court']/relations" if="not(//faction[@id='terran'])" silent="1">`, where `if` gates on Terran being absent and `silent` covers the `court` faction (Split DLC) possibly being absent. So a false `if` and a missing `sel` are separate outcomes. `if` does not make a miss silent, and `silent` does not stand in for `if`.
- **`if` is probably evaluated on the document as patched so far.** In the same file Egosoft puts the `<add sel="/factions" if="not(//faction[@id='terran'])">` that *adds* Terran *after* all the other ops guarded by the same condition. That order matters only if each `if` sees the results of earlier ops, which matches core applying ops in order (D6). It is consistent with sequential evaluation, but does not prove it. → **E10.**
- **Not settled:**
  - Truthiness of a path that matches several nodes. XPath 1.0 would say true, while HH's strict lint requires exactly one. → **E7.**
  - Whether a false `if` skips evaluating `sel`, so that a false `if` plus a missing `sel` logs nothing. → **E8.**
  - What an `if` outside the XSD forms does (for example `count(…) > 1`). → **E9** (optional).

### Summary per case

| Case | Status | X4 behaviour |
|---|---|---|
| `replace` with several child elements | **Settled** (F2) | All children replace the node, in order. Confirmed in passing by E1. |
| `replace` with only text, on an element | **Experiment E2** | Unknown |
| Unknown or invalid `pos` | **Experiment E3** | Unknown |
| `sel` matches several nodes | **Settled** (F5) | Op skipped, `Multiple matching nodes … Skipping node.` error. The prefix, and that the file continues, are confirmed in passing by E4 and the control op. |
| `silent` on a zero-match | **Settled** (F6, WIKI) | No error, op skipped |
| `silent` on a multi-match | **Experiment E5** | Probably no error (WIKI says "any"), op skipped |
| `if` and `silent` combined | **Settled** (F7, EGO-DLC) | Independent gates |
| `if` whose path matches several nodes | **Experiment E7** | Probably true (XPath) |
| `if` false and `sel` missing: is an error logged? | **Experiment E8** | Probably not |
| `if` sees earlier ops in the same file | **Experiment E10** | Probably yes |
| XSD violations (multi-child, out-of-pattern `sel`) | **Settled** (F1) | Accepted, since the XSD isn't enforced at load |

## Experiment that settles the rest

One launch, no gameplay: load any save on the test profile (for example pirates' `90000301`) with the repo's usual `-debug all -logfile debuglog.txt`. Two throwaway extensions live outside this repo. Only their shape is given here.

**Extension `x4mk_difftarget`** (no dependencies) ships one full MD script, `md/x4mk_difftarget.xml`. Each marker action prints its own name, so the log shows which ones survived patching and in what order. Each marker is tagged with `comment` (MD allows `comment` on any action):

```xml
<mdscript name="X4MK_DiffTarget" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="md.xsd">
  <cues>
    <cue name="Run">
      <conditions><check_any><event_game_started/><event_game_loaded/></check_any></conditions>
      <actions>
        <debug_text text="'x4mk begin'" comment="begin"/>
        <debug_text text="'x4mk r1'" comment="r1"/>   <!-- E1 -->
        <debug_text text="'x4mk r2'" comment="r2"/>   <!-- E2 -->
        <debug_text text="'x4mk p1'" comment="p1"/>   <!-- E3a -->
        <debug_text text="'x4mk p2'" comment="p2"/>   <!-- E3b -->
        <debug_text text="'x4mk m4'" comment="m4"/>   <!-- E4: two nodes -->
        <debug_text text="'x4mk m4'" comment="m4"/>
        <debug_text text="'x4mk m5'" comment="m5"/>   <!-- E5: two nodes -->
        <debug_text text="'x4mk m5'" comment="m5"/>
        <debug_text text="'x4mk i7'" comment="i7"/>   <!-- E7 -->
        <debug_text text="'x4mk i10'" comment="i10"/> <!-- E10 -->
        <debug_text text="'x4mk ctl'" comment="ctl"/> <!-- control -->
        <debug_text text="'x4mk end'" comment="end"/>
      </actions>
    </cue>
  </cues>
</mdscript>
```

**Extension `x4mk_diffpatch`** (`content.xml` *requires* `x4mk_difftarget`, so it loads after it) ships one diff, `extensions/x4mk_difftarget/md/x4mk_difftarget.xml`:

```xml
<diff>
  <!-- E1: replace an element with two elements -->
  <replace sel="//debug_text[@comment='r1']"><debug_text text="'x4mk E1 a'"/><debug_text text="'x4mk E1 b'"/></replace>
  <!-- E2: replace an element with text only -->
  <replace sel="//debug_text[@comment='r2']">x4mk E2 text</replace>
  <!-- E3: unknown pos, and the common misspelling -->
  <add sel="//debug_text[@comment='p1']" pos="bogus"><debug_text text="'x4mk E3a'"/></add>
  <add sel="//debug_text[@comment='p2']" pos="append"><debug_text text="'x4mk E3b'"/></add>
  <!-- E4: multi-match, not silent -->
  <remove sel="//debug_text[@comment='m4']"/>
  <!-- E5: multi-match, silent -->
  <remove sel="//debug_text[@comment='m5']" silent="true"/>
  <!-- E7: if whose path matches two nodes (m4 is still two: E4 was skipped) -->
  <remove sel="//debug_text[@comment='i7']" if="//debug_text[@comment='m4']"/>
  <!-- E8: if false, sel missing, not silent -->
  <remove sel="//debug_text[@comment='e8-missing']" if="//debug_text[@comment='e8-also-missing']"/>
  <!-- E9 (optional): if outside the XSD forms -->
  <remove sel="//debug_text[@comment='e9-missing']" if="count(//debug_text[@comment='m4']) = 2"/>
  <!-- E10: if sees an earlier op's result -->
  <add sel="//debug_text[@comment='end']" pos="after"><debug_text text="'x4mk s10'" comment="s10"/></add>
  <remove sel="//debug_text[@comment='i10']" if="//debug_text[@comment='s10']"/>
  <!-- control: last op, must apply if the file kept going -->
  <remove sel="//debug_text[@comment='ctl']"/>
</diff>
```

**Reading the result.** Patch errors appear at time `0.00` near the top. The `x4mk …` lines appear once the cue runs. Grep the log for `x4mk` and for `in patch file 'extensions\x4mk_diffpatch`.

| Exp | Log evidence → conclusion |
|---|---|
| Control | `x4mk ctl` **absent** → the file kept going after every earlier op. If it is present, some op aborted the rest of the file, and that is itself a finding: bisect. |
| E1 | `x4mk E1 a` then `x4mk E1 b`, no `x4mk r1` → all children, in order (expected). Only `a` → first child only. Neither, plus an error → rejected. |
| E2 | `x4mk r2` printed plus an error line → skipped. No `r2` and no error → the node became text (MD ignores text). An MD load error about `debug_text` content → the element kept its tag with the text inside. |
| E3a / E3b | The new line **before** `p1` → `before`. **After** it → `after`. No line, but an MD error about a child of `debug_text` → appended as a child (the default). No line plus a patch error → skipped. Quote any error text verbatim. |
| E4 | Both `x4mk m4` lines printed, plus `[=ERROR=] … Multiple matching nodes for path '//debug_text[@comment='m4']' …. Skipping node.` → confirms F5 and the prefix. |
| E5 | Both `x4mk m5` lines printed and **no** error line for `m5` → `silent` covers multi-match. An error line → it covers zero-match only. |
| E7 | `x4mk i7` **absent** → an `if` path matching 2 nodes is true. Present (with no error) → `if` needs exactly one. |
| E8 | No error line naming `e8-missing` → a false `if` skips `sel`. An error line → `sel` is evaluated anyway. |
| E9 | No error and no line → the expression was accepted and evaluated. An error about the condition → only the XSD forms work. Quote it. |
| E10 | `x4mk i10` **absent** and `x4mk s10` printed after `end` → `if` sees the document as patched so far. `i10` present → `if` is evaluated on the pre-patch document. |

Write the exact error lines into core's known-message table (#5), and update the table above.

## Consequences for core (for #8)

- **Apply engine:** full XPath 1.0. An op skips when `sel` matches 0 or several nodes, and each skip is recorded with its kind (`no-match` / `multi-match`) and whether `silent` hid it in game. A multi-child `replace` inserts all children in order. Breaking the XSD is a lint warning, not an apply error.
- **Simulation and lint stay separate** (as D3 asked). Simulation answers "what X4 does": the op is skipped, logging an error unless `silent`. Lint answers "is this what you meant": for example a strict-one-match `if`, an unknown `pos`, or a `silent` op that never matches in any tested stack.
- **Until E2, E3, E7, E8 and E10 report:** core should *refuse to guess* on text-only element `replace` and unknown `pos` (report "unmodelled", like SB). It should treat an `if` path as XPath truthiness on the document patched so far, and flag that as provisional.
