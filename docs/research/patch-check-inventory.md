# Patch-check feature inventory

Research for [#4](https://github.com/ecarlste/x4-modkit/issues/4) (map: #1).

**Question:** What is the union of features across the existing diff-patch checkers, and where do they disagree?

**Sources:** the code itself, read at these working-tree states (2026-12-01). The four repos sit next to this one under `~/workspace/`. Paths below are relative to each repo.

| Short name | Repo | Files read |
|---|---|---|
| **HH** | `x4-headhunter-swi-patch` | `tools/offline-check/check.mjs`, `cli.mjs`, `paths.mjs`, `*.test.mjs` |
| **BH** | `x4-swi-bounty-hunter` | `tools/offline-check.ts`, `tools/offline-check/md-diffs.ts`, `config.ts`, `files.ts`, `catalog.ts`, `*.test.ts` |
| **PL** | `x4-pirates-life-mod` | `tools/check-diff-patches.ts`, `tools/diff-patches/check.ts`, `patch.ts`, `config.ts`, `*.test.ts` |
| **SB** | `x4-swi-ship-builder` | `extract/patch.ts`, `merge.ts`, `loadOrder.ts`, `config.ts`, `report.ts`, `cli.ts`, `neededFiles.ts`, `patch.test.ts`, `extract.test.ts` |

**Framing:** SB is not a checker of the mod's own patches. It is a **Layer stack** merger: it applies *other* layers' diffs (the DLCs', then SWI's) on top of X4 and fails hard when one misses. HH, BH and PL check *the repo's own* diffs against a base. Core needs both, since a check is "merge the Layer stack below me, then apply my layer strictly".

## Feature matrix

✔ = has it, ✘ = doesn't, ~ = partly (see the note).

| Feature | HH | BH | PL | SB |
|---|---|---|---|---|
| **Bases / Layer stack** | | | | |
| Checks on vanilla | ✔ (libraries: base + Timelines) | ✔ (md only, one file) | ✔ (base + every `ego_dlc_*` diff, name order) | ✔ (base catalogs) |
| DLC diffs applied onto vanilla before checking | ~ (Timelines only, hardcoded) | ✘ (a DLC's own script is a separate target) | ✔ (name order) | ✔ (dependency order from SWI's `content.xml`, ties by id) |
| Checks on vanilla + SWI | ✔ (libraries only) | ✔ (SWI's *own* scripts as target) | ✔ (second base) | ✔ (the only stack) |
| Several load orders of independent mods (permutations) | ✔ (HH-before-SWI and SWI-before-HH, hardcoded in `paths.mjs` `baseOrders`) | ✘ | ✘ | ✘ |
| Earlier sibling extensions applied first (repo's own load order) | ✔ (`loadsBefore`: helper counted on HH patched by the patch) | ✘ | ✘ | n/a |
| Load order derived from `content.xml` dependencies | ✘ (hardcoded `REQUIRES`) | ✘ | ✘ | ✔ (`resolveLoadOrder`, with an `expectedDependencies` drift guard) |
| **Where base files come from** | | | | |
| Unpacked reference folders | ✔ (`X4_PATH`, `SWI_PATH` = SWI `ext02` only) | ✔ (`X4_UNPACKED`, `SWI_UNPACKED` with `ext02` > `ext`) | ✔ (same as BH) | ✘ |
| Reads `.cat/.dat` directly | ✘ | ~ (`catalog.ts`, but only for the macro check, not diffs) | ✘ | ✔ (base `NN.cat`, ext `ext_NN`, then `subst_NN`) |
| Another mod's loose installed files | ✔ (installed Head Hunter, `HH_PATH`) | ✘ | ✘ | ✘ |
| **File kinds** | | | | |
| `md/` diffs | ✔ (via `extensions/<folder>/`) | ✔ (only kind) | ✔ | ✔ |
| `aiscripts/` diffs | ~ (any file under `extensions/<folder>/`) | ✘ | ✔ | ✘ (not in `neededFiles`) |
| `libraries/` diffs | ~ (only paths listed in `baseOrders`; any other fails as "unknown") | ✘ | ✔ | ✔ |
| Assets / index / `t/` | ✘ | ✘ | ✘ | ✔ (macros, components, index, text) |
| `extensions/<folder>/…` (patching another extension) | ✔ (only `chillheadhunter`) | ✔ (SWI from unpacked; a DLC from the folder next to `X4_UNPACKED`) | ✘ | ✔ (inside the stack, for loaded folders) |
| Full (non-`<diff>`) file at a path an earlier layer has | ✘ | ✘ | ~ (skipped, documented as unmodelled) | ✔ (library/index/`t` merge by id; else whole-file replace; `subst` replace) |
| **Diff semantics** | | | | |
| XPath engine | `xpath` (full 1.0) | `xpath` | `xpath` | hand-written subset; anything else is a hard failure |
| Relative `sel` (`mdscript/cues`) | ✔ | ✔ (tested) | ✔ | ✘ (error) |
| Own ops applied in order (later op sees earlier) | ~ (`checkBaseDiffs` yes; `checkDiffs` no) | ✘ (every sel counted on the unpatched target) | ✔ | ✔ |
| `if` honoured | ✔ (two modes, see D3) | ✘ (ignored) | ✘ (ignored) | ✔ (`path` / `not(path)` only) |
| `silent` honoured | ✘ | ✘ | ✘ | ✔ (`"true"`/`"1"` suppresses no-match) |
| Ops other than add/replace/remove | ignored | counted | counted | error |
| `replace` with several children | first only | n/a | inserts all | error (exactly one) |
| `add pos` unknown value | treated as append | n/a | treated as append | error |
| Guarded add leaves exactly one entry in every order | ✔ | ✘ | ✘ | ✘ |
| **Allowlist and stale entries** | | | | |
| Mismatch allowlist | ✘ | ✘ | ✔ `KNOWN` (`file` + `sel` + `issue`, any op) | ✔ `patchAllowlist` (`extension` + `patch` + `sel` + `reason`; only unmatched `remove`s and orphan patches) |
| Allowlisted lines still reported | n/a | n/a | ✔ (`KNOWN` lines) | ✔ (report tables) |
| Stale entry fails the check | n/a | n/a | ✔ (only when both bases were checked) | ✘ |
| Inline marker allowlist | ✔ (`<!-- hh-copy: reason -->` for the copy check, not for matching) | ✘ | ✘ | ✘ |
| **Related checks around the diff check** | | | | |
| Well-formed (strict UTF-8 + saxes) | ✔ | ✔ | ✘ (xmldom throws; crashes) | ~ (parse error is a hard failure) |
| Diff root / target file exists | ✔ | ✔ | ✔ | ✔ (orphan patch) |
| `content.xml` checks (id = folder, ships off, required deps) | ✔ | ✘ | ✘ | ~ (SWI's deps vs config) |
| Own MD vs `md.xsd` element names | ✔ | ✘ | ✘ | ✘ |
| No-copy-of-patched-mod rule | ✔ | ✘ | ✘ | ✘ |
| Base layers' own misses reported | ✘ (silently applied) | n/a | ✔ (as notes) | ✔ (hard failure unless allowlisted) |
| **Output and exit codes** | | | | |
| Format | `ok  <ext>: …` / `BAD <ext>: …`, then `N bad` | `<Check>: ok\|FAIL`, indented notes, `FAIL …`, then `Offline checks passed\|FAILED` | `Diff patches: ok\|FAIL`, count of ops matching once, other notes, `KNOWN …`, `FAIL …`; `--verbose` lists every match | first `ExtractError` printed as `Extraction failed: …` (fail-fast); log in `extract-report.md` tables |
| Collects every problem before exiting | ✔ | ✔ | ✔ | ✘ |
| Exit codes | 0 / 1 | 0 / 1 / 2 (usage) | 0 / 1 / 2 (usage) | 0 / 1 |
| Missing base | `BAD` (fails) | note, skipped, exit 0 | note, skipped, exit 0 ("as in CI") | error |
| Config | env vars + hardcoded defaults in `paths.mjs` | env, else `test.config`; `fromWindows` | env, else `deploy.config` (worktree falls back to main checkout); `fromWindows` | `--x4` / `X4_INSTALL_DIR` in `.env`; `extract/config.ts` |
| **Test coverage** (count of `test(`/`it(` cases) | `node:test`: check 13, cli 8, roster 4, repo 1 (live, skipped without install); temp-tree fixtures | `node:test`: md-diffs 4, cli 6; fixture tree incl. SWI 0.90 vs 0.91 | `node:test`: patch 9, check 7, config 7, cli 2; fixture tree | vitest: patch 33, extract 27; fixture install with catalogs |

## Disagreements

**D1. What "the base" is.** HH hardcodes load orders per file, including both orders of two independent mods. PL builds vanilla+DLC and then +SWI generically for any path. BH uses one target file with no layering. SB derives the stack from `content.xml`. Only HH covers "my mod and a peer both patch the same file, and either may load first". *For #8:* the Layer stack model needs ordering from `content.xml` dependencies (SB) **and** a way to list several valid orders where dependencies leave it open (HH).

**D2. DLC ordering.** PL applies `ego_dlc_*` in folder-name order. SB uses dependency order, with ties broken by id. These can differ. SB's rule is the one grounded in `content.xml`.

**D3. `if`.** BH and PL ignore `if`, so a guarded op is counted as if unguarded. HH `checkDiffs` is *strict*: a positive `if` must match exactly 1 node and `not(path)`'s path 0, otherwise it fails ("the op would be skipped"). HH `ifHolds` / `checkBaseDiffs` uses X4-like truthiness (any node, or a true XPath). SB accepts only `path` / `not(path)` with ≥1 / 0 matches and hard-fails other forms. So there are two questions here: a simulation question (does the op run?) and a lint question (is a skip intended?). Core should keep them separate.

**D4. `silent`.** Only SB honours it. The three checkers would fail an op that is marked `silent` and misses.

**D5. A sel matching more than one node.** HH, PL and the comments agree that X4 skips the op. SB treats it as a hard error, even in a base layer. For the mod's own layer, all four fail it. For a lower layer, PL notes it, HH ignores it, and SB fails it.

**D6. Own ops applied sequentially.** PL, SB and HH's library check apply ops in order. HH's `checkDiffs` and BH count every sel on the unpatched target. That gives false failures (a sel into a node added by an earlier op) and false passes (a sel on a node an earlier op removed).

**D7. XPath coverage.** Three use the `xpath` package. SB's subset parser rejects relative paths, functions, `and`, double quotes and similar. A sel that X4 accepts can therefore break SB, which is by design: SB fails rather than guess.

**D8. Op edge semantics.** `replace` with several children: HH keeps the first, PL inserts all, SB errors. `replace` with text only on an element: HH sets text, PL replaces the node with text nodes, SB errors. An unknown `pos` or op: HH and PL default or ignore it, SB errors. Core needs one apply engine, and X4's real behaviour here is unverified by any repo.

**D9. Allowlist shape and staleness.** PL `KNOWN` is keyed by file + sel, covers any miss, is tied to an issue, fails when stale, and is judged stale only when every base was checked. SB `patchAllowlist` is keyed by extension + patch + sel, carries a reason, covers only unmatched `remove`s and orphan patches (a whole file), and has no staleness check. HH and BH have none. *For #9:* the union is a key of layer + file + sel (+ base), a reason or issue, a kind (miss / orphan / multi-match), and stale detection only when that entry's base was actually built.

**D10. Missing inputs.** BH and PL skip with a note and exit 0, so CI without game files passes. HH and SB fail. *For #12:* the MCP and report format needs an explicit "skipped / not checked" status, distinct from pass.

**D11. Reporting.** Three collect-all text formats and one fail-fast exception plus a Markdown report. Nothing is machine-readable. That confirms the map's "Not yet specified" item on a report format: the common shape is `{ notes, bad }` (HH/BH/PL `Result`), plus PL's `known` and SB's merge log.

**D12. SWI catalog shadowing.** BH and PL pick `ext02/<path>` over `ext/<path>` per file. HH reads `ext02` only. SB reads `ext_01` then `ext_02` catalogs with the later one overriding. SB and BH/PL agree. HH would miss a file that exists only in `ext_01`.

## Surprises worth a ticket

- SB is the only one that models full-file merge (library/index/`t` collections merged by id, `subst_` replacement). PL explicitly punts on it. A correct "base" for checks needs SB's merge, not just diff application.
- SB fails when SWI's *own* patches miss, which puts upstream-mod health in scope. A core check could report lower-layer misses as a separate category from "my layer's misses".
- HH's "guarded add leaves exactly one entry in every load order" is the only order-independence check. It is the strongest test of a patch shared between peer mods.
- None of them reads base files from catalogs for diff checks. Only SB does, for its merge. BH's `catalog.ts` is used for macros only.
