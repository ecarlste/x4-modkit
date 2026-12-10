# PROTOTYPE: one in-game launch for x4-modkit#185 and #106

Throwaway. This lives on the `prototype/ingame-185-106` branch, never on main. It reuses the method of the #14/#29 probes on `research/ingame-experiments`: diffs print the order they were applied in, and one MD script per lookup, each with controls.

- **#185:** when A lists B as an **optional** dependency, and B is installed and enabled, does X4 load A after B?
- **#106:** is a macro registered when it is in a file that some index entry names, even though no entry matching its name points at that file?

## Run

```bash
docs/research/ingame-185-106/wizard.sh
```

The wizard installs the 7 `x4mk_q_*` folders from `extensions/` into the game. It turns on only those 7 in the experiment profile `90000501`, launches `X4_nonsteam.exe` once, then copies the log and an excerpt to `results/` (gitignored) and puts the excerpt on the clipboard. Finally it removes everything again. The host autostarts the gamestart `x4mk_q_start` (the real-game fixture's empty tutorial galaxy). The probes print about 1–2 s in, and the game quits at 8 s. No game file is committed.

## #185: load order (`ORDER` lines)

Each pair has the folders `x4mk_q_oN_a` and `x4mk_q_oN_b`, with content ids equal to the folder names. Folder order puts `a` first. Where there is a dependency, `a` depends on `b`, so dependency order puts `b` first. Every probe requires the host. Each probe adds a line before its pair's anchor in the host's `md/x4mk_q_order.xml`, so the printed order is the order the diffs were applied in.

| Pair | `a`'s dependency on `b` | Expected |
|---|---|---|
| O0 | none (control) | `a` then `b`: peers load by folder name (#14 L1) |
| O1 | `optional="true"` | **the question** |
| O2 | required (control) | `b` then `a`: a dependency reorders |

Core today predicts `O1: b then a`. That was checked through core on a fake install: all 6 diffs apply.

| O0 | O1 | O2 | Answer |
|---|---|---|---|
| a, b | **b, a** | b, a | An installed optional dependency orders. **Core is right**, and headhunter's "optional doesn't fix the order" rule is stricter than needed (a note for the headhunter repo). |
| a, b | **a, b** | b, a | An optional dependency does **not** order. **Core is wrong**: open a ticket to stop ordering by optional dependencies in `defaultOrder`/`allowedOrders`. Headhunter is right. |
| anything else, or a line missing | | | The setup failed. No answer: look at the `Skipping node` / dependency lines. |

## #106: macro registration (`MACRO` lines)

The host's `index/macros.xml` copies base's shape: specific globs first, then a catch-all that names a different file.

```
x4mkq_c01_sector*  -> maps\x4mkq_universe\sectors   (like cluster_01_sector* -> sectors)
x4mkq_z01_sector*  -> maps\x4mkq_universe\extra
x4mkq_*            -> maps\x4mkq_universe\clusters  (like cluster_* -> clusters)
```

| Probe | Macro | Where it is, and which entry matches its name |
|---|---|---|
| N | `x4mkq_c01_sector001_macro` | sectors.xml, its own glob: **positive control** |
| C | `x4mkq_cluster01_macro` | clusters.xml, the catch-all: positive control |
| W | `x4mkq_c34_sector001_macro` | sectors.xml; only the catch-all matches, and it names clusters.xml: **the real `cluster_34` shape** |
| U1 | `x4mkn_sector001_macro` | sectors.xml (which N's lookup opens); no entry matches |
| U2 | `x4mkn_sector002_macro` | extra.xml, named by an entry that no lookup uses; no entry matches |
| O | `x4mkn_orphan001_macro` | orphan.xml, which no entry names (the fixture "absent from the index is not a definition") |
| X | `x4mkn_nowhere001_macro` | nowhere: **negative control** |
| R01 | base `cluster_01_sector001_macro` | real; its own glob: control |
| R34 | base `cluster_34_sector001_macro` | real; its galaxy is not loaded in this gamestart |

A probe **resolves** when its line prints a macro and `is<class>=1`, as N and R01 must. It **fails** when it looks like X: a `Property lookup failed` error, `null` or `0`, or no line after `begin`. If N doesn't resolve, or X does, the probe can't tell the two apart: **no answer**.

| W | U1 | U2 | O | Answer for #106 |
|---|---|---|---|---|
| ✓ | ✓ | ✓ | ✗ | **Hypothesis confirmed**: every macro in a file that some entry names is registered. Core resolves a macro through the set of index-named files and keeps the fixture for unnamed files. |
| ✓ | ✓ | ✓ | ✓ | Broader still: macros in any loaded file register. The fixture "absent from the index is not a definition" is wrong too. |
| ✓ | ✓ | ✗ | ✗ | Lazy: a file's macros register once some lookup opens that file. That is order-dependent, so core can't reproduce it statically. Model it as the hypothesis, marked inferred. |
| ✓ | ✗ | ✗ | ✗ | Only names that some entry matches resolve, but the game finds them in any index-named file, not only the file that entry names. |
| ✗ | ✗ | ✗ | ✗ | The index is exact, and the real `cluster_34` sectors resolve some other way (the galaxy load, say). R34 tells which. |

R34 checks the conclusion on the real install. If it resolves with no galaxy referencing it, then base `md/` references to clusters 34+ are good, which is what `facts.install.test.ts` will be tightened to.

The `Failed to verify the file signature … x4mkq_universe\…` lines show when each probe file was read. If extra.xml is read at startup, before `Starting new game`, the game loads index-named files eagerly.

## Runs

- **Run 1** (2026-12-10, X4 8.00 (590967), only the probes enabled, profile `90000501`): [`run1.excerpt.log`](run1.excerpt.log).
  - **#185 settled:** O0 printed a, b; O1 printed **b, a**; O2 printed b, a. An installed optional dependency orders the load, so core is right.
  - **#106 not settled:** the positive controls N and C failed with `Could not find file '.\maps\x4mkq_universe\…'`. An index value is a path from the game root, so a file that only an extension has must be named `extensions\<folder>\…`, as DLC entries are. R01 and R34 both resolved (`issector=1`). Base `cluster_34_sector001_macro` resolves even though this gamestart doesn't load its galaxy. Lookups are lazy: each one opens the file its entry names when the game starts, and a name no entry matches logs `Cannot find XML file component macro '…' in index 'index\macros'`.
- **Run 2:** the index values now name the extension folder.
- **Run 2** (2026-12-10, the same setup with the fixed index): [`run2.excerpt.log`](run2.excerpt.log). The controls work: N and C resolve and X fails.
  - Resolved: N, C, **W**, **U1**, R01, R34. Failed: **U2**, O, X. That is the "lazy" row.
  - The file-read trace shows that clusters.xml is read at C's lookup and sectors.xml at N's lookup. extra.xml and orphan.xml are never read.
  - U1 and W ran after N had opened sectors.xml. They resolved with no error, although no entry names U1 and W's entry names clusters.xml. U2's file was never opened, and it failed with `Cannot find XML file component macro … in index`.
  - **Answer:** a lookup first checks the macros already registered, then the index. Opening a file registers every macro in it. R34 resolved the same way: R01 ran first, and its lookup opened sectors.xml.
