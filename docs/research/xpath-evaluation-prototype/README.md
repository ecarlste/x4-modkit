# PROTOTYPE: XPath evaluation strategy (throwaway)

Answers [XPath evaluation strategy for the merge engine](https://github.com/ecarlste/x4-modkit/issues/15). This lives on the `prototype/xpath-evaluation` branch only and is never merged.

`merge.mjs` merges every file an X4 8.00 DLC diff or a SWI 0.91hf1 diff touches (594 files, 4982 ops) using one of four engines, and prints timings, op-outcome counts, and hashes of the merged docs and outcomes. It reads hard-coded local reference paths and borrows `@xmldom/xmldom` + `xpath` from `x4-swi-bounty-hunter/node_modules`. No game files are included.

```bash
node merge.mjs BA --log /tmp/BA.tsv   # engines: base | A | B | BA
```

Op semantics: an op applies only if `sel` matches exactly one node. A text-only element `replace` and an unknown `pos` are skipped, as observed in-game in #14.

## Results (Node 26.13, WSL2, files preloaded into memory)

| engine | total | parse | select | apply | correct |
|---|---|---|---|---|---|
| base: npm xpath, full order reindex when dirty (#3 approach) | 129.4 s | 4.5 s | 121.3 s | 2.9 s | **no**, 1 op wrong |
| A: npm xpath, incremental gap labels | 45.4 s | 5.3 s | 36.5 s | 2.8 s | yes |
| B: fast path + base fallback | 12.7 s | 5.2 s | 4.3 s | 2.5 s | no (inherits base's bug) |
| **BA: fast path + A fallback** | **11.9 s** | 5.3 s | 3.5 s | 2.5 s | yes |

- BA: 4638 of 5018 selects (93%) take the fast path, 1.2 s in total (about 0.25 ms each). The 380 fallbacks cost 2.3 s (about 6 ms each).
- Per-file merge time under BA: p50 6 ms, p90 16 ms, p99 414 ms. Slowest: `libraries/wares.xml` 1.5 s, `md/x4ep1_war_subscriptions.xml` 1.3 s, `material_library.xml` 0.8 s.
- All four engines produce identical merged docs. Op outcomes match between A and BA. base and B differ on one op.
- `or.='…'` rewrite needed: 1 expression.

## The bug in the base approach

xmldom's `importNode` leaves an imported **attribute's** `ownerDocument` pointing at the source (diff) document. An order index that is rebuilt per `this.ownerDocument` then reindexes the wrong document, sees `undefined === undefined`, reports the two nodes as equal, and npm xpath's dedupe merges two distinct nodes into one. Concrete case: `ego_dlc_mini_01` adds a second `set_value name="$shipfaction"` to `Test_Squadron`. `ego_dlc_terran`'s `replace …/set_value[@name='$shipfaction']/@exact` therefore matches 2 nodes and the game skips it, but base reports 1 match and applies it. The incremental labels key attributes off `ownerElement` and are immune.

## Fast-path grammar (B)

`('/'|'//') step (('/') step)* ('/@name' | '/text()')?`, where step = `name|*` with predicates `[@a]`, `[@a='v']`, `[n]`, joined by `and`. `//` is allowed only as the first step and without positional predicates. Leading `//name` uses a tag index that insert hooks keep current, with removed nodes filtered when read. Most common fallback shapes: mid-path `//` (`/mdscript/cues//cue[…]/…`), `not(…)`, `comment()`, `or`, `[.='…']`.

## Incremental labels (A)

Each non-attribute node gets a float label. Attributes sort as `(owner label, 1, attribute index)`. An unlabelled node is labelled lazily together with its whole run of unlabelled siblings, spaced evenly between the nearest labelled nodes before and after it. A full relabel happens on first use per document or when a gap gets too small: 82 relabels under BA.
