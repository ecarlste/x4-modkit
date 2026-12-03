# PROTOTYPE: DOM and parser for the merge engine (throwaway)

Answers [DOM and parser for the merge engine](https://github.com/ecarlste/x4-modkit/issues/25). This lives on the `prototype/dom-and-parser` branch only and is never merged.

`merge.mjs` runs the same job as the [XPath evaluation prototype](https://github.com/ecarlste/x4-modkit/tree/prototype/xpath-evaluation/docs/research/xpath-evaluation-prototype): every file an X4 8.00 DLC diff or a SWI 0.91hf1 diff touches (594 files, 4982 ops, 5339 input files, 50.6 MB). The XPath engine is fixed at BA (fast path, with npm `xpath` and incremental labels as the fallback). Only the DOM changes:

- `xmldom`: (a) xmldom, parsed by xmldom's own `DOMParser` (the #15 baseline).
- `xmldom-saxes`: (b) xmldom nodes, built from saxes events.
- `own`: (c) a minimal DOM of our own (about 80 lines), built from saxes.

It reads hard-coded local reference paths and borrows `@xmldom/xmldom` 0.9.x, `xpath` 0.0.36 and `saxes` 6.0.0 from `x4-swi-bounty-hunter/node_modules`. No game files are included.

```bash
node merge.mjs own --log /tmp/own.tsv --dump /tmp/own   # dom: xmldom | xmldom-saxes | own; --copy clone|move (own only)
```

Agreement is judged with one canonical serializer that every DOM goes through, plus a hash of the op-outcome log.

## Results (Node 26.13, WSL2, files preloaded into memory)

| DOM | total | parse | select | apply | per file p50/p90/p99/max | max RSS | same output |
|---|---|---|---|---|---|---|---|
| (a) xmldom | 10.0 s | 2.8 s | 3.7 s | 2.6 s | 0 / 12 / 452 / 1588 ms | 760 MB | baseline |
| (b) xmldom from saxes | 10.9 s | 3.6 s | 4.1 s | 2.3 s | 0 / 16 / 414 / 1611 ms | 826 MB | yes |
| **(c) own DOM from saxes** | **6.4 s** | 2.7 s | 2.8 s | **0.12 s** | 0 / 10 / 183 / 1164 ms | 553 MB | yes |

- **All three agree.** They produce the same merged docs (`9fc3e100c9c200fd`) and the same op outcomes (`d94a5720eb216b5a`): 4878 ok, 72 zero, 31 if-false, 1 multi. The outcome hash is identical to the #15 BA run.
- **Parsing costs about the same everywhere.** A parse-only pass over all 5339 inputs takes 2.5 s on xmldom, 2.7 s on saxes into our own DOM, and 3.2 s on saxes into xmldom. Saxes accepted every input with no errors.
- **Correction to #15:** its 5.3 s "parse" included uncached `existsSync` calls on the Windows drive (`/mnt/e`) inside the timed loop. With those cached, xmldom parsing is 2.8 s. Applying ops was the real largest cost after selecting.
- **xmldom's mutations are what cost the time.** Its `insertBefore` and `removeChild` keep live `childNodes` lists up to date on every change, and `importNode` goes through the same code. Applying 4982 ops takes 2.6 s on xmldom and 0.12 s on our own linked-list DOM. Select is faster too (3.7 s down to 2.8 s), because the fast path walks siblings without touching live lists. `wares.xml` drops from 1.6 s to 0.7 s.
- **Option (b) gets the worst of both.** You pay saxes's event cost and still get xmldom's slow mutations.
- Moving op content into the target instead of cloning it (`--copy move`) saves only about 50 ms, so cloning (which is safer) stays.
- The slowest file under (c) is `md/x4ep1_war_subscriptions.xml` at 1.2 s, and the time goes on npm `xpath` fallback selects, not the DOM. The 2 s ceiling still holds.

## What the own DOM has to provide

These are the members that npm `xpath`, the fast path, the op applier and the serializer actually use:

- **Node:** `nodeType`, `nodeName`, `localName`, `prefix`, `namespaceURI` (null), `nodeValue`, `textContent`, `ownerDocument`, `parentNode`, `firstChild`, `lastChild`, `previousSibling`, `nextSibling`, `childNodes` (array snapshot with `item`), `insertBefore`, `appendChild`, `removeChild`, `compareDocumentPosition` (the incremental labels).
- **Element:** `tagName`, `attributes` (array with `item`), `getAttribute`, `getAttributeNode`, `getAttributeNS(null, n)`, `hasAttribute`, `setAttribute`, `removeAttributeNode`.
- **Attr:** `name`, `value`, `ownerElement`, with `prefix`/`localName` split on `:`, and `namespaceURI` set only for `xmlns` / `xml:`.
- **Document:** `documentElement`, `createTextNode`, `importNode`, and `implementation.hasFeature()` returning `false`.

Gotchas the spec should record:

- If `doc.implementation.hasFeature` is missing or throws, npm `xpath` decides the DOM is HTML and switches to **case-insensitive** name matching.
- Ownership is kept right on every insert, by adopting the subtree when `ownerDocument` differs. The xmldom `importNode` bug from #15 (attributes still owned by the diff document) can't happen in this DOM.
- The own DOM can carry per-element provenance as plain fields, where xmldom would need a side `WeakMap`.
- **Source positions are free.** Saxes over base `libraries/` + `md/` (351 files, 30 MB) takes about 0.23 s with `position: true` and the same with `false`. So per-element line numbers for provenance and lint cost nothing at parse time. Tokenizing is also a small share of the parse: most of the 2.7 s goes on building nodes.
- Not covered here: DTD entity expansion (no input in this job declares `<!ENTITY>`) and namespaces beyond `xmlns:`/`xml:` attributes.
