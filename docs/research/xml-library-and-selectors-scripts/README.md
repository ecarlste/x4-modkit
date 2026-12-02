# Survey and benchmark scripts

These are throwaway scripts behind [xml-library-and-selectors.md](../xml-library-and-selectors.md), kept for the prototype ticket [XPath evaluation strategy for the merge engine](https://github.com/ecarlste/x4-modkit/issues/15). They read X4 8.00 and SWI 0.91hf1 from hard-coded local paths (`/mnt/e/x4-dev/reference/...`) and use node_modules from the sibling repos. No game files are included here.

- `survey.mjs` → `mods.json`, `out.json`: counts of diff ops, attributes and selector features in Egosoft DLCs, SWI and the four mods.
- `sim.mjs` → `sim.out`: rebuilds each file SWI patches (base, DLC diffs, SWI) and runs every SWI op through npm `xpath`, recording timings and match counts.
- `bench.mjs`, `bench2.mjs`, `fastorder.mjs`, `prof.mjs`: select timings on `wares.xml`, the indexed document-order experiment, and profiling.
- `dtd.mjs`, `dtd2.mjs`: how xmldom, saxes and fast-xml-parser handle `diff.xsd`'s internal DTD entities, and the hand-written entity expansion.
