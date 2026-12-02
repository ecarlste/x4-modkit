# XML library and selector subset (#3)

Question: which XML/XPath stack should core use, and which `sel` forms and diff ops must it support?

Research date: 2026-12-01. Sources: Egosoft's `diff.xsd` from the unpacked X4 8.00 install, X4's own debug logs from the test profiles, the diffs Egosoft ships in the 8.00 DLCs, SWI 0.91hf1's diffs, the four mod repos' code and diffs, and probes run from a scratch folder against the installed npm packages (`@xmldom/xmldom` 0.9.12, `xpath` 0.0.36, `saxes` 6.0.0, `fast-xml-parser` 5.11.2, Node 26.13.0). No game files are copied here. Quotes are short snippets.

## Answer

- **X4 evaluates `sel` and `if` as XPath 1.0 that goes well beyond `diff.xsd`'s grammar.** Treat `diff.xsd` as Egosoft's documented subset, not as the limit of what the game runs. Egosoft's own DLC diffs break the grammar 30 times, and SWI's break it 22 times. X4 runs those ops and logs only real misses (see [What X4 actually evaluates](#what-x4-actually-evaluates)). The npm `xpath` engine agrees with X4's log on every off-grammar SWI sel.
- **Recommended stack: saxes, with a full XPath 1.0 engine and fast document order.**
  - saxes is the only strict tokenizer. Use it to gate well-formedness and to supply line and column positions.
  - For the tree and XPath there are two options:
    - (a) `@xmldom/xmldom` + `xpath`, with xmldom's `compareDocumentPosition` swapped for an indexed one. The stock version is 80 to 100 times too slow on large libraries.
    - (b) Core's own tree, built from saxes events, with a hand-written evaluator. That evaluator covers every form below and keeps ship-builder's id index.
  - Either way, comments and text nodes must stay in the tree, because Egosoft's own diffs select `comment()`. That rules out ship-builder's `fast-xml-parser` tree as it is used today.
- **Do not use fast-xml-parser.** Its validator accepts two roots, bare `&` and `<` in attributes, undefined entities and unbound prefixes (bounty-hunter `research/xml-parsers-for-typescript.md`). Its parsed nodes carry no source positions. The shipped config drops comments and whitespace text.
- **Ops core must support:** `add` (append, plus `pos` = `before`/`after`/`prepend`, and `type="@name"`), `replace` (element, attribute and text) and `remove` (element and attribute), with `if` and `silent`. All of these appear in Egosoft's own data.
- **None of the three parsers expands `diff.xsd`'s nested internal-DTD entities** (see [Internal DTD entities](#internal-dtd-entities-diffxsd)). To validate against the grammar, core must expand the entities itself, about 15 lines of code. Use grammar conformance only as a lint warning, because X4 accepts more than the grammar allows.

## Egosoft's `diff.xsd`

`libraries/diff.xsd` in the base game (identical in 8.00 and 9.00). Each DLC's `libraries/diff.xsd` and `md/diff.xsd` is only an `<xs:include schemaLocation="../../../libraries/diff.xsd" />`.

- Root `<diff>`: a sequence of `add` / `replace` / `remove`.
- `add`: `sel` (type `xpath-add`, required), `pos` (enum `before | after | prepend`), `type` (pattern `@qname` or `namespace::ncname`), `if` (`xpath-cond`), `silent` (`xs:boolean`). Mixed content, any number of children.
- `replace`: `sel` (`xpath`), `if`, `silent`. Mixed content, at most **one** child element.
- `remove`: `sel` (`xpath`), `if`, `silent`. No content.
- The path grammar comes from internal-DTD entities (RFC 5261's grammar).
  - A step is `(qname|*)` followed by any number of predicates, each `[@a='v']`, `[@a="v"]`, `[qname='v']`, `[.='v']` or `[n]`.
  - Then at most one function predicate from `not(qname)`, `boolean(qname)`, `true()`, `false()`, `name()`, `root(...)`, `position()`, `last()`.
  - Steps are separated by `/` or `//`.
  - The last step may also be `text()[n]`, `comment()[n]`, `processing-instruction()[n]`, `@qname` or `namespace::ncname`.
  - An `id('x')` start is allowed.
  - `xpath-add` cannot end in `@attr`.
  - `xpath-cond` (for `if`) is a path, `not(path)` or one of the functions.
- What the grammar does **not** allow: `and`, `or`, `contains()`, `count()`, other axes (`following-sibling::`), parenthesized `(...)[n]`, unquoted numbers in comparisons, `[@a]` existence tests, predicates on `comment()` beyond `[n]`, and predicates on attribute steps.

## What X4 actually evaluates

X4 logs patch misses in `debuglog.txt` as `No matching node for path '<sel>' in patch file '<file>'. Skipping node.` The test profiles (90000201, 90000301, 90000401) run X4 8.00 + DLC + SWI with `-debug all`. Across all their logs, the only patch error comes from a single SWI op:

```
No matching node for path '(//event_object_signalled[@object="this.sector"][@param="'police'"][@check="false"])[2]' in patch file 'extensions\starwarsmod_m1\aiscripts\move.seekenemies.xml'. Skipping node.
```

That line shows two things:

- X4 parses a parenthesized filter expression with a position (`(...)[2]`), which `diff.xsd` does not allow, and evaluates it with XPath semantics. The `[1]` sibling op in the same file is not logged, so it matched.
- None of SWI's other off-grammar ops is logged, so X4 accepted them all:
  - `contains(@value, '…')`
  - `contains(...) and contains(...)`
  - `following-sibling::do_else`
  - `[not(slot/@tags='turret small')]`
  - double-quoted literals that contain single quotes
- Egosoft's own DLC `md/scenario_combat.xml` has `… or.='scenario_combat_bor_destroyer'` (no space before `.`). It loads with no error logged. The npm `xpath` parser rejects that string ("XPath parse error"). It is the only real sel in the whole survey that `xpath` can't parse.

On zero or several matches:

- **Zero matches:** X4 logs the error above and skips the op. `silent` is meant to suppress that log line (community references only; no Egosoft doc found, and not verified here). The headhunter, bounty-hunter and pirates checkers all treat zero matches as "skipped, as X4 skips it".
- **More than one match:** RFC 5261 requires the selector to locate a single node. The 2013 community guide (X Rebirth, theqmann) says an ambiguous patch "will just be ignored". Pirates' `patch.ts` says X4 "skips an op whose sel matches nothing or more than one node". No X4 log evidence was found for the multi-match case. **This is unverified for 8.00 and worth an in-game probe before the spec relies on it.**
- **`[n]` semantics:** XPath, not ElementTree. In `a[@x='y'][2]`, the `[2]` is the 2nd *match* within each parent. Bounty-hunter's research found the old Python check miscounting this, and the `(…)[2]` log line above is consistent with it.

### Egosoft's diff.xsd is not a validator Egosoft runs

The 30 Egosoft DLC sels that fail the grammar fall into these groups:

- 13 × `//comment()[. = ' …_patchmarker ']`, in the DLCs' `md/signal_leaks.xml`
- `//loadout/@ref[.='a' or .='b' …]` and `//page/@exact[.='10107']`, which are predicates on attribute steps, with `or`
- `do_all[@exact=4]`, an unquoted number

## Selector survey

These counts come from a probe script run over each source's XML files that have a `<diff>` root. "Off-grammar" means the sel fails `diff.xsd`'s pattern; the probe translates `\i`/`\c` to ASCII name classes and anchors the pattern.

| source | diff files | add / replace / remove | `pos` (after / before / prepend) | `type="@…"` | `if` | `silent` | off-grammar sels |
|---|---|---|---|---|---|---|---|
| Egosoft 8.00 DLCs (7 folders) | 158 | 1404 / 217 / 20 | 73 / 13 / 8 | 29 | 67 | 123 (`1`: 74, `true`: 49) | 30 |
| SWI 0.91hf1 (`ext`, `ext02`, `starwarsmod_m1`) | 556 | 1020 / 3016 / 2032 | 159 / 80 / 90 | 95 | 0 | 15 (`true`) | 22 |
| headhunter (`patch/`, `checks/`) | 8 | 18 / 20 / 6 | 7 / 5 / 1 | 1 | 1 | 1 (`1`) | 1 |
| bounty-hunter (`extension/`, `tests/game/`) | 5 | 9 / 0 / 0 | 0 / 4 / 2 | 0 | 0 | 0 | 0 |
| pirates (`aiscripts/`, `md/`, `libraries/`, `tests/game/`) | 9 | 17 / 2 / 0 | 5 / 8 / 0 | 0 | 0 | 0 | 2 |
| better-piracy-reborn 14.10 (third-party, for reference) | 5 | 5 / 3 / 5 | 1 / 0 / 0 | 1 | 0 | 0 | 1 |

Selector features by source:

- **Egosoft DLCs:**
  - Absolute `/…` sels (1432) and leading `//` (209); `//` mid-path (152).
  - `[@a='v']` (1436), final `/@attr` (148), double-quoted literals (44), `[.='v']` (29), `not()` (18), `comment()` (13), `[n]` (9), `or` (8), chained predicates (8).
  - `if` forms: absolute path (e.g. `/wares/production/method[@id='closedloop']`), `not(//faction[@id='terran'])`, and relative paths (19).
  - Text content: 16 add/replace ops whose content is text only.
  - Three `replace` ops hold more than one child element, which `diff.xsd` forbids (`maxOccurs="1"`).
- **SWI:**
  - Leading `//` (2384) and `/` (3673); `[@a='v']` (5254); final `/@attr` (2270); double-quoted literals (481); chained predicates (178); mid `//` (118); `[n]` (49).
  - `contains()` (7), `comment()[n]` (7), parenthesized `(…)[n]` (11), `count()` (3), `following-sibling::` (2), `not()` (2), `and` (1), `or` (1).
  - Nine `replace` ops hold more than one child element.
  - Two `add`s carry a stray `append` attribute, and X4 logs no error for them.
- **headhunter:**
  - Leading `//` (41), `[@a='v']`, final `/@attr` (18), double-quoted literals (4).
  - One `[@trueowner]` existence predicate (off-grammar).
  - `if="not(//radarrange[@ware='…'])"` with `silent="1"`.
- **bounty-hunter:**
  - Only `add` ops, all absolute `/mdscript/cues/cue[@name='…']/…`, one `[n]` after a predicate (`do_if[@value='…'][2]`), and one `//loadouts`.
  - Its test fixtures (`tools/offline-check/fixtures/`) also hold deliberately malformed sels (`[@name='Second'` without the closing bracket, and `count(//x)`) to exercise the checker.
- **pirates:**
  - Leading `//` (13), mid `//` (9), `[@a='v']`, final `/@attr` (2).
  - `and`: `//get_attackstrength[@object='$locship' and missileresult]` (off-grammar).

### The forms core must support

The union of everything above that X4 accepts:

1. **Location paths:**
   - absolute `/a/b` and `//a`, with `//` mid-path
   - `*`
   - a final `@attr`
   - `comment()`, `text()` and `comment()[n]` steps
   - the `following-sibling::` axis (and so, sensibly, the other XPath axes)
2. **Predicates:**
   - `[n]` with XPath meaning
   - `[@a='v']` and `[@a="v"]`
   - `[@a]` and `[child]` existence tests
   - `[child='v']`, `[child/@a='v']` and `[.='v']`, the last also on attribute and comment steps
   - `and`, `or`, `not(...)`, chained `[…][…]`, unquoted numeric comparison `[@exact=4]`
3. **Functions:** `contains()`, `count()`, `not()`. `diff.xsd` also names `boolean()`, `true()`, `false()`, `name()`, `position()`, `last()` and `id()`; none was seen in use, but a real XPath engine gets them for free.
4. **Filter expressions:** `(path)[n]`.
5. **Lexing:** a tokenizer that accepts `or.=`, which X4 does.
6. **`if`:**
   - a path, true when it selects at least one node; headhunter's `ifHolds` reads it this way
   - `not(path)`
   - relative paths, which Egosoft uses 19 times. **What X4 evaluates a relative `if` against is not established here**; the checkers evaluate against the document.

### What each existing engine supports

| engine | parser | sel/if evaluation | ops and attributes | zero / many matches |
|---|---|---|---|---|
| ship-builder `extract/patch.ts` + `xml.ts` | `fast-xml-parser` (`XMLValidator` + `preserveOrder` parse). Comments dropped; whitespace-only text dropped | Hand-written. Absolute `/` and `//` paths, final `@attr`, `[@a='v']` (single quotes only), `[n]`, `or`, `not(child)` / `not(child/@a='v')`, `[child]`. `if` = path or `not(path)`. Everything else is a hard "unsupported selector" error: double quotes, `and`, functions, `*`, `text()`/`comment()`, unions, relative paths. Has an id index for `[@id='x']` | add (append, `pos`, `type="@name"`), replace (element, attribute), remove; `if`; `silent` (`true`/`1`). Replace with more than one element is a hard error | zero: hard error unless `silent` or allowlisted remove; many: hard error |
| headhunter `tools/offline-check/check.mjs` | saxes gate, then xmldom (throw on any error) | `xpath` (full XPath 1.0). `if` evaluated with `ifHolds` (node-set non-empty, or truthy) | add (`pos`, `type`), replace (attribute, element, text), remove; `if` honoured. `silent` ignored | exactly 1 applies; anything else skipped (and reported) |
| bounty-hunter `tools/offline-check/md-diffs.ts` | saxes gate (`well-formed.ts`), then xmldom | `xpath`; counts only, never applies ops | none applied; `if` and `silent` ignored | reports count ≠ 1 |
| pirates `tools/diff-patches/patch.ts` | xmldom (throw on any error); no saxes gate in this path | `xpath` | add (`pos`, `type`), replace (attribute, text, element; inserts every child element), remove. `if` and `silent` ignored | exactly 1 applies; anything else skipped |

Ship-builder's subset works only because it reads ship and equipment libraries. Run over SWI's diffs as a whole, it would hard-fail on 481 double-quoted sels, `contains()`, `and`, `comment()[n]` and `(…)[n]`. Run over Egosoft's DLC `md/` diffs, it would hard-fail on `comment()` and `[.='v']` on attributes.

## Library comparison

### Well-formedness: does the library reject what X4 rejects?

From bounty-hunter's `research/xml-parsers-for-typescript.md` (expat as ground truth, 48 cases):

- **saxes** (`xmlns: true`, throw on `error`), after `TextDecoder('utf-8', { fatal: true })`, matched expat on every case. The one exception is internal-DTD entities, which saxes rejects (see below).
- **xmldom**, even when it throws on every level, accepts bare `&` in text and attributes, `&#0;`, lone surrogates, `]]>`, raw control characters and duplicate namespaced attributes.
- **fast-xml-parser's `XMLValidator`** accepts two roots, `<` and `&` in attributes, undefined entities, unbound prefixes, `--` in comments, a DOCTYPE after the root, and a misplaced `<?xml?>`. It is not usable as a gate.
- **BOM:** xmldom 0.9.12 throws "xml declaration which is only at the start of the document" when a string read with `readFileSync(…, 'utf8')` keeps the BOM. Some SWI files have one. Either strip `^﻿` or decode with `TextDecoder`, which strips it.

### Source positions for error messages

- **saxes:** `parser.line` and `parser.column` at every event, and errors are prefixed `line:col:`.
- **xmldom 0.9:** every node carries `lineNumber` and `columnNumber`. A probe found `<ware>` in `wares.xml` at line 16041, column 3.
- **fast-xml-parser:** only `XMLValidator` errors have `line`; parsed nodes have no positions. Ship-builder's errors name the file and sel only.

### Speed on large files

Best of 3, X4 8.00 base files on `/mnt/e`, Node 26:

| file | size / elements | saxes (events only) | xmldom parse | fxp validate + parse | `xpath` `/root/child[@id='x']` |
|---|---|---|---|---|---|
| `t/0001-l044.xml` | 6.1 MB / 71.6k | 61 ms | 364 ms | 77 + 267 ms | 61 ms; `//*[@id='x']` **20 s** |
| `libraries/material_library.xml` | 2.4 MB / 27.6k | 32 ms | 167 ms | 50 + 108 ms | 19 ms |
| `libraries/sound_library.xml` | 1.1 MB / 16.7k | 15 ms | 97 ms | 24 + 56 ms | `//sound[@id='x']` **2965 ms** |
| `libraries/wares.xml` | 0.8 MB / 12.3k, 2743 `<ware>` | 10 ms | 61 ms | 20 + 41 ms | **618 to 737 ms** per select |

- **Stock `xpath` on xmldom is unusable for library merges.** A CPU profile puts about 95% of the time in xmldom's `compareDocumentPosition` (`lib/dom.js:1594`). `xpath` calls it to sort node sets into document order (`nodeOrder`, `xpath.js:3134`).
  - On `wares.xml`, 20 id selects took 12.6 s.
  - Ship-builder's indexed evaluator applied 200 `[@id='x']/@id` replaces to the same file in 59 ms (about 0.3 ms/op).
- **The fix is cheap.** Replace `compareDocumentPosition` with an index from a single tree walk, rebuilt lazily after a mutation.
  - The same `wares.xml` select dropped from 678 ms to **8 ms**, `//ware[@id='x']` to 45 ms, and 200 `[n]/@id` selects to 346 ms (about 1.7 ms each).
  - That is still about 5 times slower than ship-builder's id index, but it keeps full XPath.
- Parsing cost is similar across the libraries. saxes alone is 5 to 6 times faster than xmldom, since it builds no DOM.

### Cross-check: `xpath` against X4's own log (SWI 0.91hf1 on 8.00 + DLC)

A probe rebuilt each file SWI patches. It took the base file, applied each `ego_dlc_*` diff in name order, then applied SWI's diff (`ext02/` when it has the file, else `ext/`, as pirates' check does). Every SWI op's `sel` was counted with `xpath`, using the indexed document order above.

- 4764 ops were evaluated, in files with a target. 366 SWI diff files had no base or DLC target, because they patch SWI's own or other mods' files.
- **3267 matched exactly once. No op matched several nodes. No sel failed to parse.**
- **Every off-grammar SWI sel matched exactly once, except `(//event_object_signalled…)[2]`, which matched 0.** That is the same op, and the only op, X4 logs as "No matching node". So for every off-grammar form in SWI, `xpath`'s reading agrees with the game: `contains()`, `and`, `following-sibling::`, `(…)[1]`, `count()`, `comment()[n]` and double-quoted literals.
- 18 more ops matched 0 in the probe but are not in X4's log:
  - `constructionplans.xml` `…_equipmentdock` `@name` replaces
  - `drops.xml` `erlking_blueprint_0n` removes
  - `region_definitions.xml` `region_c503s01_*` replaces
  - five `wares.xml` `*_gen_m_*` removes
  
  All are plain `[@id='…']`/`[@name='…']` forms, so these misses come from the probe's load-order model, not from XPath semantics. The probe doesn't merge SWI's or the DLCs' non-diff library files, and it applies DLCs by name rather than by dependency. This is #8's territory (Layer stack model).
- **SWI replaces whole root elements**, in 10 ops such as `<replace sel="/god">`, `//ships` and `//mdscript` in `md/khaak_activity.xml`. Core must support replacing the document element. xmldom refuses `insertBefore` at document level while the old root is still attached, so the probe's naive apply failed there. Ship-builder's `patch.ts` handles it.
- **Cost:** with the index rebuilt after every op, select time was 140 s over 4764 ops (about 29 ms/op), dominated by re-walking large files after each mutation. Parsing took 3.5 s. A merge engine needs incremental order maintenance, or an evaluator that only sorts when a step can reorder (option b). A whole-tree re-index per op is too slow for SWI-scale patch sets.

## Internal DTD entities (`diff.xsd`)

`diff.xsd` defines its XPath grammar as nested internal-DTD entities: `&path;` refers to `&step;`, `&step;` refers to `&qname;`, and so on. Bounty-hunter loads it in .NET only with `DtdProcessing.Parse`. Probe results, first on `<!DOCTYPE r [<!ENTITY a "X"><!ENTITY b "&a;Y">]><r v="&b;">&b;</r>` and then on the real `diff.xsd`:

| library | single-level `<!ENTITY a "X">` | nested entity (`&b;` → `&a;Y`) | real `diff.xsd` `<xs:pattern value="&path;"/>` |
|---|---|---|---|
| `@xmldom/xmldom` 0.9.12 | not expanded: `onError` "entity not found:&a;", and the text stays `&a;` | not expanded | `value` is the literal `&path;`, with an error. The raw subset is available as `doc.doctype.internalSubset` |
| `saxes` 6.0.0 | rejected: "undefined entity" (saxes doesn't read the internal subset) | rejected | rejected at 32:31, "undefined entity" |
| `fast-xml-parser` 5.11.2 | **expanded** (`processEntities`, on by default), in text and attributes, including with ship-builder's `preserveOrder` options | not expanded: `&b;` is left literal | `value` is the literal `&path;`, and `XMLValidator` still says valid |

None of the three can load `diff.xsd` with its patterns intact. If core wants grammar conformance as a lint, it should:

1. read the DOCTYPE internal subset as text (xmldom exposes it, or slice it from the raw file),
2. parse each `<!ENTITY name "value">`,
3. substitute to a fixpoint,
4. translate XSD-regex `\i`/`\c` into JS classes and anchor the pattern.

This fits in about 15 lines; the survey probe did exactly this. Because X4 accepts much more than the grammar, the result should be a warning ("outside Egosoft's documented subset"), never an error.

## Recommendation for core

1. **Tokenizer and gate:** `TextDecoder('utf-8', { fatal: true })`, then saxes (`xmlns: true`, throw on `error`). Positions come from saxes.
2. **Tree:** keep elements, attributes, text (including whitespace, so a written-out patched file round-trips), comments and processing instructions, each with its source line and column. Either:
   - build core's own small tree from saxes events, or
   - use xmldom fed from the same string after saxes passes. It already stores `lineNumber`/`columnNumber`.
3. **XPath:** full XPath 1.0 semantics, because X4 accepts it and both SWI and Egosoft use it. The choice between options (a) and (b) is for #8 / the spec, and a prototype could settle it:
   - **(a)** `xpath` 0.0.36 over xmldom, with indexed document order (verified above: about 80 times faster per select, full grammar, and it agrees with X4's log on every SWI op). It still needs incremental order upkeep under mutation. Add a pre-lex shim for X4-tolerated lexemes like `or.=`, or accept that one Egosoft sel as a known parse miss.
   - **(b)** A hand-written evaluator over core's own tree that keeps ship-builder's id index. It covers the "forms core must support" list and falls back to an "unsupported selector" error. Faster, and no dependency on `xpath`'s typings (which pull lib.dom into the program), but more code to keep correct.
4. **Op semantics:**
   - Support `replace` of the document element: SWI does it 10 times.
   - Apply ops in order.
   - Exactly one match applies. Zero matches skips and reports, unless `silent` (`true`/`1`). Many matches skips and reports (to be confirmed in game).
   - `if` false skips.
   - `replace` with several children: X4's behaviour is unverified. Egosoft ships 3 such ops and SWI ships 9.
   - Make the strict policy (hard fail versus report) a caller option. Ship-builder wants hard failures, and the checkers want reports.
5. **Drop fast-xml-parser** from core. Ship-builder's `toJson` view can be produced from core's tree.
