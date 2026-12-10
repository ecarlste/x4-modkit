# Spec: x4-modkit core and x4-mod-mcp

**Issue:** [Spec: x4-modkit core and x4-mod-mcp](https://github.com/ecarlste/x4-modkit/issues/37), which parents the implementation tickets. **Map:** [Map: x4-modkit core + MCP spec](https://github.com/ecarlste/x4-modkit/issues/1). Every decision below comes from a closed ticket on that map, linked where it is first used. Vocabulary follows `GLOSSARY.md`. Toolchain and versioning follow [ADR 0001](../adr/0001-toolchain-and-distribution.md) and [ADR 0002](../adr/0002-versioning-and-contract.md).

## Problem Statement

I maintain four X4: Foundations mods that sit on top of the base game, its DLC and the Star Wars Interworlds (SWI) total conversion: headhunter, bounty-hunter, ship-builder and pirates. Each repo has grown its own copy of the same tooling: a diff-patch checker, a load-order merger, a debug-log reader with a list of harmless lines, id-existence checks, and config and path resolution, including WSL↔Windows path conversion.

The copies disagree with each other and with the game:

- One checker hard-fails a `sel` that matches several nodes, while the game skips the op and logs it. Two checkers treat an unknown `pos` as append, while the game skips it.
- One merger rejects selectors the game accepts (double-quoted literals, `contains`, `and`, `comment()`, `(…)[n]`) and drops comments that Egosoft's own diffs select on.
- DLC order is by folder name in one repo and by dependency in another. `if` is ignored, linted or simulated depending on the repo. A miss in a lower layer is ignored, noted or fatal.
- Two repos need an unpacked copy of the game, and skip their check silently when it isn't there. The others fail.
- None of the outputs is machine-readable. Four config schemes exist, and `fromWindows` is copied twice.
- No tool tells me when my content is dead: a non-diff copy of a macro that the game silently ignores, or a file in a folder the game never reads.

An AI agent working in any of these repos has to relearn all of this, and has no way to ask "what does the game actually load at this path, given my mod on top of SWI on top of 8.00 + DLC?"

## Solution

One tested package, `x4-modkit` (core), plus an MCP server on top of it, `x4-mod-mcp`, published from one npm workspace together with an MCP-only Claude Code plugin.

Core reads the **install** directly through its catalogs and loose files, with no unpacked-folder input. From the install and a **top layer** it builds the **layer stack** the game would load, and it merges any **game path** the way the game does. Every element carries its **provenance**, and every diff op gets an **op outcome**. On top of the merge it offers:

- an id index (where an id is defined, and who references it);
- a schema resolver that answers "what may go here" from the game's own XSDs;
- a debug-log reader with a **file-read trace**;
- three checks that return the same **check report**: patches, log and references. Each is judged against one per-repo **allowlist**.

The behaviour is taken from the game, not from any one repo. Every rule that the merge relies on is flagged `verified`, `documented` or `inferred`, and most are verified by in-game experiments run for this spec. The design handles any layer stack. It is tested against X4 8.00 + DLC + SWI.

The MCP server exposes nine read-only tools, each a thin wrapper over one core function, so any MCP harness (Claude Code, Cursor, Codex, Claude Desktop, VS Code) gets the same answers the mod repos' scripts get.

## User Stories

### Mod author: the merged view

1. As a mod author, I want to point core at my install and my mod folder and get the layer stack the game would load, so that I check against what players actually run and not a hand-picked base.
2. As a mod author, I want the stack built from my mod's `content.xml` dependencies, following dependencies of dependencies, so that I never list DLCs or SWI by hand.
3. As a mod author, I want optional dependencies included when they are installed and silently skipped when they are not, so that my stack matches the game's.
4. As a mod author, I want peer layers with no dependency between them ordered by folder name, as the game does, so that my check runs on the game's real order.
5. As a mod author, I want to add peer mods to the stack that my mod does not depend on, so that I can check my mod alongside another mod players commonly run with it.
6. As a mod author, I want to leave chosen layers out of the stack, so that I can check against a smaller stack, such as 8.00 + DLC without SWI.
7. As a mod author, I want to force an explicit load order, so that I can reproduce one player's setup.
8. As a mod author, I want to list every order the dependencies allow and check all of them, so that a patch that only works in one order is caught.
9. As a mod author, I want to mirror the `-prefersinglefiles` launch flag, so that I can see what a player using it loads.
10. As a mod author, I want to see the game version and each layer's version in every result, so that I know what a result was computed against.
11. As a mod author, I want to get the merged file for any game path, so that I see exactly what the game loads there.
12. As a mod author, I want each element of a merged file to tell me which layer and which source (catalog or loose folder) last created or changed it, so that I know whom to blame for a value.
13. As a mod author, I want every diff op in the stack to report what happened to it (applied, `if` false, no match, several matches, orphan, text replace of an element, invalid `pos`), so that I can see skips the game only shows in its log.
14. As a mod author, I want `sel` and `if` evaluated as full XPath 1.0, the way the game does, so that selectors Egosoft and SWI really use (`contains()`, `and`, `following-sibling::`, `(…)[n]`, `count()`, `comment()`) work.
15. As a mod author, I want a `sel` that matches several nodes to be skipped and reported, never applied to the first match, so that the merge matches the game.
16. As a mod author, I want `silent` to hide both the no-match and the several-matches report, as the game does, so that intended skips don't count against me.
17. As a mod author, I want a false `if` to skip the op without evaluating `sel`, and an `if` that matches several nodes to count as true, so that guarded ops behave as in game.
18. As a mod author, I want `if` to see the file as patched so far by earlier ops in the same diff, so that chained guards work as in game.
19. As a mod author, I want a relative `if` path to count as false and be flagged, because that is what the game does with it.
20. As a mod author, I want a multi-child `replace` to insert all children in order, and a root-element `replace` to work, so that SWI's whole-file replacements merge correctly.
21. As a mod author, I want comments kept and a leading BOM stripped, so that comment-based selectors work and SWI's BOM files parse.
22. As a mod author, I want a non-diff file at a path a lower layer already has to append its contents, with the first definition winning, so that the merge matches what the game does for libraries, assets, md and aiscripts.
23. As a mod author, I want text merged per language from each layer's language file, or else its neutral text file, with the last write of each `{page,t}` winning, so that my strings resolve as in game.
24. As a mod author, I want `subst_` replacements applied before every extension's `ext_` diffs, and loose files to beat `subst_` under `-prefersinglefiles`, so that whole-file substitutions land where the game puts them.
25. As a mod author, I want a file at `extensions/<folder>/<path>` in my mod to patch that extension's file, keyed by folder name, so that I can patch SWI's or another mod's own files.
26. As a mod author, I want a merged file to list every rule it relied on that is not verified in game, so that I know how far to trust it.
27. As a mod author, I want to list the game paths matching a glob, with the layers that contribute to each and by which rule, so that I can find what touches a folder.

### Mod author: checks

28. As a mod author, I want a patch check that judges only my layer by default and reports misses in lower layers (SWI's own) as info, so that someone else's broken patch never fails my build.
29. As a mod author, I want to name the judged layers myself, so that a repo whose top layer is SWI (ship-builder) can judge SWI.
30. As a mod author, I want every problem reported in one run, never stopping at the first, so that I fix them all at once.
31. As a mod author, I want a check to say `not-checked` with a reason when it couldn't run (missing config key, broken install, nothing to check), so that a skipped check never passes silently.
32. As a mod author, I want an op that the game skips with an authoring error (text replace of an element, invalid `pos`) to always fail in my layer and never be allowlistable, so that I can't hide a real bug.
33. As a mod author, I want a definition in my layer that the game silently ignores because a lower layer already defines the same id to be flagged when my copy differs from the winner, so that I learn my override is dead.
34. As a mod author, I want an identical ignored copy reported only as info, so that harmless duplicates don't fail my build.
35. As a mod author, I want a file my layer ships at a path the game never reads from it (an extension's `ui/addons/<addon>/ui.xml`, any file under a subfolder of `md/`, `libraries/` or `t/`) flagged as unread, so that I learn it does nothing.
36. As a mod author, I want a reference check that finds macros, components, wares, factions, loadouts, jobs, MD scripts and cues, aiscripts and text ids that my layer names but that nothing in the stack defines, so that typos and ids missing from a DLC are caught offline.
37. As a mod author, I want macro definitions resolved through the merged macro index, globs and the catch-all included, so that thousands of macros defined inside map and library files aren't reported missing.
38. As a mod author, I want text references checked per language, English by default, with one finding per reference that names the languages it dangles in, so that I see each problem once.
39. As a mod author, I want references built from variables skipped silently, so that the check has no false positives from expressions it can't resolve.
40. As a mod author, I want a reference that my layer adds to a base file through a diff to count as mine, so that the judged-layer rule follows provenance.
41. As a mod author, I want findings deduplicated across load orders, each naming the orders that hit it, so that checking every order doesn't multiply the report.
42. As a mod author, I want the debug log of one launch read and its error lines judged against my allowlist, so that I see only the errors I haven't accepted.
43. As a mod author, I want each log line tagged with the layer it names, using names (cues, scripts, folders) taken from the stack, so that I don't maintain name lists by hand.
44. As a mod author, I want to scope a log read to the whole launch, a run between markers, or a game-time window, so that I can judge one test run in a longer session.
45. As a mod author, I want warnings included only when I ask for them, so that a noisy channel doesn't fail me by default.
46. As a mod author, I want the file-read trace from the log as an ordered list, so that I can see the load order and the active extensions the game actually used.
47. As a mod author, I want to ask what attributes and children are allowed under a given parent path in an MD or aiscript file, with types, required flags, enum values and documentation, so that I write valid script without opening the XSDs.
48. As a mod author, I want to ask the same for a diff, given its game path and `sel`, resolved through the target file's schema, so that I know what my `add` may contain.
49. As a mod author, I want a schema answer read from the install's own XSDs, so that it matches the game version I have.

### Mod author: allowlist

50. As a mod author, I want one allowlist file per repo covering op outcomes, log lines, dangling references and shadowed definitions, so that every accepted exception lives in one place.
51. As a mod author, I want every allowlist entry to require a reason, so that nobody accepts an exception without saying why.
52. As a mod author, I want an optional issue link that marks an entry as temporary, so that I can track when it should go.
53. As a mod author, I want to scope an entry to a game-version range, to stacks containing given layers, or to caller labels, so that a miss specific to one setup is accepted only there.
54. As a mod author, I want an entry outside its scope to be inactive, allowing nothing and never going stale, so that scoped entries don't misfire.
55. As a mod author, I want an op, reference or definition entry that matched nothing in every run where it was active to fail the check as stale, so that dead allowlist entries are removed.
56. As a mod author, I want a log entry that wasn't hit reported as unused but never failing, because one log is one launch.
57. As a mod author, I want every log entry to carry a real example line that its regex must match, so that a broken regex is caught when the allowlist loads.
58. As a mod author, I want a missing allowlist file to mean an empty allowlist, so that a new repo needs no boilerplate.
59. As a mod author, I want a published JSON Schema for the allowlist, so that my editor validates it.

### Mod author: config and paths

60. As a mod author, I want one `x4.env` file per repo, with keys `X4_PATH`, `X4_MOD_PATH` and `X4_LOG`, so that every tool reads the same settings.
61. As a mod author, I want arguments to beat environment variables, which beat the repo's `x4.env`, which beats the main checkout's `x4.env`, which beats a per-user file, so that I can override at any level.
62. As a mod author, I want a worktree to find the main checkout's `x4.env` without running git, so that new worktrees work at once.
63. As a mod author, I want a per-user config file shared by all my repos and Claude Desktop, so that the install path is set once per machine.
64. As a mod author, I want my mod folder found automatically from the single `content.xml` at the repo root or one folder down, with an error if there are none or several, so that I rarely need `X4_MOD_PATH`.
65. As a mod author on WSL, I want Windows paths (`E:\Games\X4`) in config or tool arguments converted to native paths automatically, respecting the automount root, so that the same `x4.env` works from both sides.
66. As a mod author, I want a missing key reported by name together with the files that were searched, so that I know exactly what to set and where.

### Mod repo maintainer and CI

67. As a mod repo maintainer, I want to install `x4-modkit` from npm by semver range and call it from my scripts, so that my repo stops carrying its own copy of the tooling.
68. As a mod repo maintainer, I want check reports as plain JSON with published schemas, so that CI and agents can read them.
69. As a mod repo maintainer, I want a text formatter for check reports, so that my scripts print the same summary the MCP gives.
70. As a mod repo maintainer, I want core to decide nothing about exit codes, so that my script sets them from `status`.
71. As a mod repo maintainer, I want `x4-modkit/testing` to build fake installs with real `.cat/.dat` files, so that my own repo's tests run in CI without the game.
72. As a mod repo maintainer, I want thrown errors to carry a stable code and typed details, so that my script can tell a missing key from a broken install.
73. As a mod repo maintainer, I want a minor or patch release never to break me, and every break to bump the major, so that a caret range is safe.

### AI agent through the MCP

74. As an AI agent, I want to install the MCP through a Claude Code plugin, or run it with `npx -y x4-mod-mcp` in any harness, so that setup is one step.
75. As an AI agent, I want the server to start even when config is missing, and each tool to tell me which key is missing, so that I can fix the setup instead of seeing a dead server.
76. As an AI agent, I want a `config` tool that shows each resolved key, where it came from, and the server version, so that I can diagnose setup.
77. As an AI agent, I want a `stack` tool that shows the layers, their versions, the order and whether the order is verified, so that I know what I'm working against.
78. As an AI agent, I want `get_merged_file` to return only the subtrees matching a `sel`, or the whole file in pieces of about 40k characters with a cursor, so that large files fit in my context.
79. As an AI agent, I want optional inline provenance in merged XML, annotated only where the layer changes, so that I see who changed what without the noise.
80. As an AI agent, I want op-outcome counts by layer on every merged file, and the full paged list on request, so that I notice skips without asking.
81. As an AI agent, I want `find_id` to return definitions and paged references grouped by id kind, with near matches when nothing matches, so that I can recover from a typo.
82. As an AI agent, I want every list result paged with `limit` and `cursor`, so that no result floods my context.
83. As an AI agent, I want every tool to be read-only and marked so, so that harnesses can run them without asking for approval.
84. As an AI agent, I want structured output with published output schemas, plus a short text summary, so that I can parse results reliably.
85. As an AI agent, I want repeated calls on an unchanged stack answered from memory, and an edit to my mod's diff to invalidate only that stack, so that iteration is fast.
86. As an AI agent, I want every result to repeat the stack it used, so that I never confuse results from two stacks.
87. As an AI agent, I want `check_references` alongside `check_patches` and `read_log`, sharing the same stack, paging and `orders` arguments, so that all three checks work the same way.

### Later agents (test runner, porting)

88. As the future in-game test runner, I want core to give me log reading, scoping and judging but no game launching, so that the runner on the Windows side owns the game lock.
89. As the future porting agent, I want check reports and op outcomes that name the layer, source, game path, `sel` and op index, so that I can propose a fix for each broken selector.
90. As a later agent, I want open enums (check names, subject kinds, outcome kinds, codes) that may grow in a minor release, so that I handle new kinds without breaking.

### x4-modkit maintainer

91. As the x4-modkit maintainer, I want the merge rules and id kinds held as data tables, each row flagged verified, documented or inferred and pointing at its evidence, so that new in-game evidence changes one row and one test.
92. As the x4-modkit maintainer, I want a test that fails when any merge rule, op kind, op-outcome kind or id kind has no named fixture case, so that coverage is structural rather than a percentage.
93. As the x4-modkit maintainer, I want an opt-in test project against my real install that checks invariants, compares against the game's own log, and compares committed digests, so that drift from the real game shows up without committing game files.
94. As the x4-modkit maintainer, I want a contract gate that fails a PR that breaks the contract unless the changelog declares it, so that no break ships as a minor.
95. As the x4-modkit maintainer, I want `npm run release` to work out the bump from the changelog and set every version, pin and tag, so that a release can't half-agree with itself.
96. As the x4-modkit maintainer, I want CI on ubuntu and windows, so that case-sensitive paths and both branches of path conversion are covered.
97. As the x4-modkit maintainer, I want a mapping table from each of the four repos' tools to core, so that moving them onto the package later is a checklist.

## Implementation Decisions

### Package shape and toolchain

From [ADR 0001](../adr/0001-toolchain-and-distribution.md) and [Package shape, runtime and distribution](https://github.com/ecarlste/x4-modkit/issues/2):

- An npm workspace with three members: core (`x4-modkit`), mcp (`x4-mod-mcp`, depending on core at exactly the same version, adding the MCP SDK) and an MCP-only Claude Code plugin. The repo root is also the plugin marketplace.
- ESM only, Node ≥ 26 (`engines` and `.nvmrc`), TS 7 with erasable syntax only (no `enum`, `namespace` or parameter properties), so source runs natively in development. Both packages publish compiled JS and `.d.ts`.
- Vitest, with one root config using `test.projects`. `typecheck` is a separate script.
- Core's runtime dependencies are saxes (parsing) and npm `xpath` (fallback evaluator). xmldom and fast-xml-parser are not used.

### Config and paths

From [Config and path resolution](https://github.com/ecarlste/x4-modkit/issues/7), [MCP surface](https://github.com/ecarlste/x4-modkit/issues/12) and [Unpacked-folder shortcut](https://github.com/ecarlste/x4-modkit/issues/30):

- `resolveConfig(cwd)` returns each key's value and its source. Precedence, highest first: explicit arguments; environment; the repo's `x4.env` (walking up to the repo root); the main checkout's `x4.env` when in a worktree; a per-user file under `$XDG_CONFIG_HOME/x4-modkit/` (default `~/.config`).
- Format: dotenv, parsed with Node's built-in `util.parseEnv`. `x4.env` is gitignored, with a committed `x4.env.example`.
- Keys: `X4_PATH` (the install), `X4_MOD_PATH` (optional, otherwise the single `content.xml` at the repo root or one folder down), `X4_LOG` (the debug log). `X4_INSTALL_DIR`, `SWI_PATH`, `HH_PATH`, `X4_XSD_PATH`, `X4_UNPACKED` and `SWI_UNPACKED` are retired. Runner keys (`X4_EXE`, profile, lock) are left to the later Agents map, and the format leaves room for them.
- Worktree discovery reads git's files directly (`.git` file → `gitdir` → `commondir`), with no subprocess. Outside a repo that source is skipped.
- `toNativePath(p)` is pure and exported. It detects WSL (`WSL_DISTRO_NAME` or `/proc/version`), reads the automount root from `/etc/wsl.conf` (default `/mnt/`) and never calls `wslpath`. It runs on every value `resolveConfig` returns and every MCP path argument.
- **Core's merge, query and check functions never read config.** They take explicit native paths. Only `resolveConfig`, the check orchestrators and the MCP server read config.
- A missing key throws `ModkitError` `config-missing-key` with the key and the files searched.

### Reading the install

From [Layer stack model and merge API](https://github.com/ecarlste/x4-modkit/issues/8) and [Unpacked-folder shortcut](https://github.com/ecarlste/x4-modkit/issues/30):

- Core reads only catalogs (`NN.cat`, `ext_NN.cat`, `subst_NN.cat` with their `.dat`) and loose files. There is no unpacked-folder input of any kind.
- A catalog line is `path size time md5`. Offsets are cumulative. Each file read is checked against its MD5.
- `_sig.cat` catalogs are ignored. A `subst_v###` or `ext_v###` catalog throws `install-unsupported-catalog`, since none ships and its version rule is unknown.
- Game paths are lowercase with forward slashes. Lookups are case-insensitive on every platform.
- The game version comes from `version.dat`.

### Layer stack

From [Layer stack model and merge API](https://github.com/ecarlste/x4-modkit/issues/8) and [Run the diff and load-order experiments in-game](https://github.com/ecarlste/x4-modkit/issues/14):

- `resolveStack(installPath, top, opts)`. `top` is a layer folder or content id. The stack is vanilla plus every layer `top` depends on through `content.xml`, transitively. Dependencies name content ids. Optional dependencies are included when installed.
- `opts`: `extraLayers` (peers to add), `disabled` (content ids to leave out), `order` (explicit override), `preferLooseFiles` (mirrors `-prefersinglefiles`).
- Core never reads the profile's `content.xml` (enabled state).
- Nothing is SWI-specific: ship-builder's `swiFolder` and `expectedDependencies` have no equivalent.
- **Order:** dependencies first. Peers are ordered by folder name (*verified*; case-insensitivity *inferred*).
- `allowedOrders(stack, cap)` lists every order the dependencies allow. Whether to check more than one is the caller's choice.
- **Layer** is one shape, with no kinds: content id, version, dependencies, folder and an ordered list of sources. Vanilla, DLC, total conversion and mod under development differ only in their sources.
- **Source order inside a layer**, lowest first: loose files, `subst_NN`, `ext_NN`, numbers ascending. With `preferLooseFiles`, loose files go on top (*verified*).
- **Unread files are marked at stack time** and never parsed for definitions or references: an extension's `ui/addons/<addon>/ui.xml`, and any file in a subfolder of `md/`, `libraries/` or `t/` (*verified*, one level of nesting).
- Throws `stack-dependency-cycle` and `stack-missing-dependency`.

### Merge

From [Layer stack model and merge API](https://github.com/ecarlste/x4-modkit/issues/8), [X4 diff edge-case behaviour](https://github.com/ecarlste/x4-modkit/issues/13), [Run the diff and load-order experiments in-game](https://github.com/ecarlste/x4-modkit/issues/14), [Settle whether a non-diff md or aiscripts file replaces the base script](https://github.com/ecarlste/x4-modkit/issues/24), [Probe whether non-diff files replace or append outside libraries, md and aiscripts](https://github.com/ecarlste/x4-modkit/issues/29) and [Probe text page duplicates, neutral fallback and script subfolders](https://github.com/ecarlste/x4-modkit/issues/35):

`mergedFile(stack, gamePath)` merges one game path on demand. Each layer's contribution is applied in stack order by a **rule table held as data**. Each row carries `verified | documented | inferred` and a pointer to its evidence. Every merged file lists the non-verified rules it relied on. The table as specified:

| # | Rule | Status |
|---|---|---|
| 1 | A `<diff>` root applies its ops to the merged file below. With nothing below, each op is an `orphan`. | verified |
| 2 | A non-diff file at a path nothing below has is a new file. | verified |
| 3 | A non-diff XML file at an existing path **appends its root children** under the root below, keeping the lower root's attributes. Consumers resolve duplicates by **first definition wins**, silently. A losing copy becomes a `shadowed` outcome. | verified for `libraries/` (wares, keyed by `id`), `assets/` macros and `aiscripts/`; inferred for `md/` (the MD loader reads only the first `<cues>`, so the append has no effect), `index/` and name-keyed libraries |
| 4 | `t/`: for language L, each layer contributes its `t/0001-lL.xml` if it ships one, otherwise its neutral `t/0001.xml` (diff or plain). Text is a flat map `{language, page, t}` → string, written in load order: **last write wins**, across layers and within one file. | verified |
| 5 | A `subst_` file replaces the file at its game path whole, from the game root, and may target another extension. **All `subst_` replacements apply before every extension's `ext_` diffs.** With `preferLooseFiles`, a loose file beats a `subst_` that targets it. | verified |
| 6 | Unread paths (an extension's `ui/addons/<addon>/ui.xml`, subfolders of `md/`, `libraries/`, `t/`) contribute nothing and become `unread` outcomes. | verified |
| — | A file at `extensions/<folder>/<rel>` contributes to that extension's file by the same rules, keyed by folder name. | verified |
| — | In `md/`, where the base game ships no file at the path, a `<diff>` in an extension's own copy never patches another extension's file there: the game loads it as a script of its own, so each op is an `orphan` (x4-swi-bounty-hunter#26). | verified |

The old "any other non-diff file replaces it whole" rule is gone: it was wrong everywhere it was probed.

**Diff ops** (all verified unless noted):

- `add` appends by default. `pos` may be `before`, `after` or `prepend`. Any other `pos`, `append` included, skips the op as `bad-pos`. `type="@x"` adds an attribute.
- `replace` works on elements, attributes, text and the root element. A multi-child `replace` inserts all children in order. Replacing an element with text only skips the op as `text-replace`.
- `remove`.
- `sel` matching 0 nodes gives `no-match`, and matching several gives `multi-match`. Either way the op is skipped and never applied to a first match. A skipped op never stops the file: later ops run.
- `silent` (`1`/`true`) hides both `no-match` and `multi-match`.
- `if` and `silent` are independent gates. `if` is full XPath with XPath truthiness, so a path matching several nodes is true. A false `if` skips the op without evaluating `sel`, giving `if-false`. `if` sees the file as patched so far in the same diff. A **relative `if` is false** and is linted.
- `diff.xsd` conformance is lint only. Linting needs core's own DTD-entity expansion, since `diff.xsd` uses nested internal entities.
- Input handling: a leading BOM is stripped and comments are kept.

**Failure:** the merge follows the game. It skips and reports, and throws only for a broken install: `install-missing-catalog`, `install-md5-mismatch`, `install-xml-parse` (game path, line), `install-unsupported-catalog`, plus the stack errors above.

**Result of `mergedFile`:**

- the final tree;
- provenance on each element (layer, source, game path, line), meaning the last layer that created or changed it, with no per-node history;
- an `OpOutcome` for every op;
- `shadowed` and `unread` outcomes;
- the non-verified rules it relied on.

`listFiles(stack, glob)` lists game paths with the layers that contribute to each and the rule each one used.

### XPath and DOM

From [XML library and selector subset](https://github.com/ecarlste/x4-modkit/issues/3), [XPath evaluation strategy for the merge engine](https://github.com/ecarlste/x4-modkit/issues/15) and [DOM and parser for the merge engine](https://github.com/ecarlste/x4-modkit/issues/25):

- **Own minimal DOM**, built from saxes events (strict, with positions). It implements exactly the members that npm `xpath`, the fast path and the op applier use. It is internal and not part of the contract. Nodes are a linked list, not live arrays.
  - `implementation.hasFeature()` must return `false`. Otherwise npm `xpath` treats the DOM as HTML and matches names case-insensitively.
  - An insert adopts the subtree when `ownerDocument` differs. Attribute order comes from `ownerElement`. Op content is cloned into the target.
  - Provenance (layer, source, game path, line) is plain fields on element nodes.
  - Not yet covered: DTD entity expansion (needed for lint) and namespaces beyond `xmlns:`/`xml:` attributes.
- **Evaluation:** an own fast path for simple paths, falling back to npm `xpath` with incremental document-order labels.
  - Fast-path grammar: absolute child paths and a leading `//name` (through a tag index kept current by insert hooks), with predicates `[@a]`, `[@a='v']`, `[n]` and `and`, ending optionally in `/@x` or `/text()`. Anything else falls back.
  - Order labels are float gap labels, assigned lazily to runs of new siblings, with a full relabel only when a gap runs out.
  - Before handing an expression to npm `xpath`, core inserts the missing space in `or.='…'`, which the game accepts.
- **Speed target** (8.00 + DLC + SWI, cold, **including catalog reading**): full merge of every diffed file ≤ 15 s; any single `mergedFile` ≤ 2 s; 90th-percentile file ≤ 50 ms. Prototypes measured 6.4 s for the merge, plus about 0.8 s for catalog indexes and a few seconds of reads.
  - "Cold" means an empty OS file cache, as after emptying the Windows standby list. It does not cover the first minutes after Windows boots. On WSL, a run started right after a boot missed the single-file target because one `open()` of a vanilla `.dat` stalled for 4.1 s on the Windows side. Opening other unopened `.dat` files a few minutes later took 3 ms, and core opens each `.dat` once and keeps the handle, so core cannot avoid the stall ([#104](https://github.com/ecarlste/x4-modkit/issues/104)).

### Id index

From [find_id index](https://github.com/ecarlste/x4-modkit/issues/10), [Reference checker and dead-content lint](https://github.com/ecarlste/x4-modkit/issues/32) and [Text references](https://github.com/ecarlste/x4-modkit/issues/34):

- `buildIdIndex(stack, { kinds?, scope? })` builds eagerly over the requested kinds on first use and is cached per stack. `findId(stack, id, { kind? })` returns results grouped by id kind, because ids collide across kinds.
- **Id-kind table held as data.** Each row gives where definitions live (glob, element, id attribute), how references look (attribute names, list attributes, expression prefixes) and a "not a reference" keyword list (faction: `player`, `ownerless`). Rows:
  - macro;
  - component (`index/components.xml`);
  - ware, faction, loadout, job (`libraries/*.xml` by `id`);
  - MD script and cue (cues keyed by script and cue name);
  - aiscript (by name);
  - text (`{page,t}`, per language).
- **Macro definitions come from the files the merged `index/macros.xml` opens** (*inferred*). A lookup picks an entry: an exact entry wins over a glob, and the catch-all `*` counts only if its file defines the macro. A file is opened when the entry picked for some macro reference or definition in the stack names it, and every macro in an opened file is defined, whether or not an entry names it ([#106](https://github.com/ecarlste/x4-modkit/issues/106)). A macro defined only in files nothing opens is not a definition. An index entry whose file is missing, or doesn't define that name, is a broken definition unless an opened file defines it.
- **Text definitions resolve per language** by merge rule 4, and `findId` groups them by language.
- Definitions and references are both read from merged files, so removed ids don't exist, ids added by diffs do, and references a failed op never added don't exist. The layer comes from provenance.
- Default scope: `md`, `aiscripts`, `libraries`, `index`, `t`. `maps/` is opt-in.
- **References** never come from a regex over raw text. They have two sources:
  - Attribute references: the whole value is the id, and list attributes are split.
  - Expression references: literal tokens such as `faction.x`, `ware.x`, `macro.x` and `md.Script.Cue`. Property access is skipped.
- **Text reference forms counted:** literal `{p,t}` in attribute values and element text; fully literal `readtext.{p}.{t}`; `page=`+`line=` when both are literal on one element; nested refs inside text entries, including `{,N}` and refs with spaces. Comments are ignored. A nested ref belongs to the layer that provided the text entry. Skipped silently: a `line=` without `page=`, variable or expression forms, and malformed tokens.
- **Result per kind:** the winning definition plus shadowed duplicates (layer, game path, element location); references with layer, game path, XPath location, attribute, raw value and `via: attribute | expression`. On a miss, up to 5 near matches within the kind.

### Schema resolver

From [XSDs in the install](https://github.com/ecarlste/x4-modkit/issues/6) and [MCP surface](https://github.com/ecarlste/x4-modkit/issues/12):

- `schema({ path })` reads the real XSDs from base `08.cat` `libraries/` (`md.xsd`, `aiscripts.xsd`, `common.xsd`, `diff.xsd` and the per-library XSDs). DLC XSDs are stubs and SWI ships none.
- It is a small resolver, not a validator. It covers `include`, named `group` (nested and recursive), `attributeGroup`, `complexContent/extension`, `simpleType` and `documentation`.
- Element names aren't unique (`set_value`, `debug_text`, five `select`s), so a lookup walks a **parent path**: an element path within a file kind, or a game path plus a diff `sel`. The latter resolves through the target file's schema at the selected node, because `diff.xsd`'s `add` and `replace` are `xs:any lax`.
- Returns allowed attributes (type, required, enum values, documentation) and allowed children (with occurrence counts).

### Debug log

From [Debug-log and known-harmless inventory](https://github.com/ecarlste/x4-modkit/issues/5), [MCP surface](https://github.com/ecarlste/x4-modkit/issues/12) and [Report and error format](https://github.com/ecarlste/x4-modkit/issues/31):

- One log file is one launch. The reader parses the `Logfile started` header (the only wall-clock time) and the game version, then each line's raw channel, level, game time and text. `*` continuation lines join their parent.
- Scope: the whole launch (default), `{ marker }` for a run between markers, or `{ from, to }` for a game-time window.
- **Ownership:** a line belongs to a layer when its text names one of that layer's names (folder, content id, MD script, aiscript). The names come from the stack, not hand-written lists.
- **File-read trace:** the `Failed to verify the file signature … (error: NN)` lines, in order, as the record of what the game read. Codes 13 and 14 are passed through raw.
- Known skip messages (all `[=ERROR=] 0.00 … Skipping node.`): no matching node, multiple matching nodes, cannot replace a node as an attribute or text, invalid pos attribute. Also recognised: `Multiple action nodes for the same attention level`, `Skipping MD file …: Script name '…' already found`, and `Duplicate definition of …`.
- An unreadable log throws `log-unreadable`.

### Allowlist

From [Allowlist model](https://github.com/ecarlste/x4-modkit/issues/9), revised by [Reference checker and dead-content lint](https://github.com/ecarlste/x4-modkit/issues/32) and [Text references](https://github.com/ecarlste/x4-modkit/issues/34):

- **File:** plain JSON, `x4-allowlist.json` at the mod repo's root, overridable by path. A missing file means an empty allowlist. It is not layered like `x4.env`. Core publishes its JSON Schema, and the format is contract.
- **Entry envelope:** `reason` (required), `issue` (optional URL, which marks the entry as temporary) and `when` (optional: `version` range against `version.dat`, `layers` that must be in the stack, opaque caller `labels`). An entry outside its `when` is **inactive**.
- **Four matchers:**
  - `op: { layer, file, sel, outcome }`: `layer` is a content id; `file` is the diff's game path within that layer, including any `extensions/<folder>/` prefix; `sel` is compared exactly after trimming and left out for `orphan`; `outcome` is `no-match | multi-match | orphan`. One entry covers every op in that file with the same `sel` and outcome.
  - `log: { match, example }`: `match` is a regex tested against the line with its timestamp prefix stripped, matching regardless of severity. `example` is a required real line.
  - `ref: { layer, kind, id }`: a dangling reference. One entry covers every reference to that id from that layer, in all languages for text.
  - `def: { layer, kind, id }`: a shadowed definition that differs from the winner.
- **Never allowlistable:** `text-replace`, `bad-pos`, `unread`.
- **What needs an entry:** only unflagged `no-match`, `multi-match` and `orphan` outcomes, differing `shadowed` definitions and dangling references, **in judged layers**. `if-false` and `silent` skips are info. Judged layers are named by the caller and default to the top layer.
- **Staleness:** an op, ref or def entry that matched nothing in every run where it was active is **stale**, and that fails the check. A log entry is never stale, only **unused**.
- `loadAllowlist(path)` lints the file: schema, a reason on every entry, `match` against `example`. It throws `allowlist-invalid`.

### Checks and the report format

From [Report and error format](https://github.com/ecarlste/x4-modkit/issues/31), [Reference checker and dead-content lint](https://github.com/ecarlste/x4-modkit/issues/32), [Text references](https://github.com/ecarlste/x4-modkit/issues/34) and the [ADR 0002 open-enum amendment](../adr/0002-versioning-and-contract.md):

- **Queries** (`resolveStack`, `mergedFile`, `listFiles`, `findId`, `schema`, the log reader) return their own typed results and throw `ModkitError`.
- **Checks** return one `CheckReport` and never throw an expected failure. There are three:
  - patches: `checkPatches(opts)`, built on the pure `judgeOutcomes(runs, allowlist, { judge, labels })`;
  - log: `checkLog(opts)`, built on the pure `judgeLog(lines, allowlist, { stack, labels, levels })`, where `levels` defaults to `["error"]`;
  - references: `checkReferences(opts)`, built on the pure `judgeReferences(runs, allowlist, { judge, labels, languages })`, where `languages` defaults to `["044"]`.
- The orchestrators resolve config and stack, merge or read, judge, and turn any `ModkitError` into `not-checked` with `reason`. `nothing-to-check` covers no diffs in the judged layers, or an empty log scope.
- `checkPatches` and `checkReferences` take `orders: "default" | "all"`. With `all` they judge every allowed order together, which is how staleness works.
- `checkPatches` also judges dead content: a `shadowed` copy in a judged layer is `unallowed` if it differs from the winner canonically (attribute order, inter-element whitespace and comments ignored, descendants compared) and `info` with `why: "identical"` if not. It covers the first-wins kinds (macro, component, ware, faction, loadout, job, aiscript) and text (where the last write wins, so the loser is the earlier copy). MD is left out, because a reused script name is logged and `checkLog` catches it. `unread` in a judged layer is always `unallowed`.
- `formatReport(report, { color? })` renders text. Its wording is not contract.

The report type shape, as settled in grilling:

```ts
type CheckReport = {
  check: "patches" | "log" | "references" /* open */;
  status: "pass" | "fail" | "not-checked";
  reason?: { code: string /* open */; details: object };
  modkit: { version: string };
  stack: StackSummary;
  runs: { id: string; order: string[] }[];
  findings: Finding[];               // flat, deduplicated by (subject identity, verdict)
  entries: { stale: EntryRef[]; unused: EntryRef[]; inactive: EntryRef[] };
  counts: { unallowed; allowed; info; stale; unused; inactive };
};
type Finding = {
  verdict: "unallowed" | "allowed" | "info";
  subject:
    | { kind: "op"; outcome: OpOutcome }
    | { kind: "log"; line: LogLine }
    | { kind: "reference"; reference: Reference; idKind: string; languages?: string[] } /* open */;
  entry?: { index: number; reason: string; issue?: string };
  why?: "not-judged-layer" | "if-false" | "silent" | "identical" /* open */;
  runs: string[];
};
type Location = { layer: string; source: string /* "08.cat" | "ext_01.cat" | "loose" | … */; gamePath: string; line?: number };
type OpOutcome = {
  kind: "applied" | "if-false" | "no-match" | "multi-match" | "orphan" | "text-replace" | "bad-pos" | "shadowed" | "unread" /* open */;
  op: "add" | "replace" | "remove"; sel: string; silent: boolean; matched?: number;
  at: Location; target: string; opIndex: number;
};
```

- `status` is `fail` when any run has an unallowed finding or any op/ref/def entry is stale. Unused and inactive entries never fail.
- `Location` is shared by provenance, op outcomes, `findId` results and log ownership.
- **Errors:** `ModkitError extends Error` with an open `code` and typed `details` per code (both contract). `message` is not contract. Initial codes: `config-missing-key`, `install-missing-catalog`, `install-md5-mismatch`, `install-xml-parse`, `install-unsupported-catalog`, `stack-dependency-cycle`, `stack-missing-dependency`, `allowlist-invalid`, `log-unreadable`. Any other throw is a bug and stays a plain `Error`.
- **Serialization:** every exported result is plain JSON (no `Map`, class instances or `Date`; times are ISO strings). JSON Schemas are generated from the TS types and serve as both the published report schemas and the MCP `outputSchema`s.
- **Open enums:** `check`, `subject.kind`, `OpOutcome.kind`, `why`, `ModkitError.code` and `reason.code`. Schemas mark them `x-open-enum`, and widening one is additive. `verdict` and `status` are closed.

### MCP server

From [MCP surface](https://github.com/ecarlste/x4-modkit/issues/12), amended by [Report and error format](https://github.com/ecarlste/x4-modkit/issues/31), [Reference checker and dead-content lint](https://github.com/ecarlste/x4-modkit/issues/32) and [Decide whether the MCP check tools take several stacks](https://github.com/ecarlste/x4-modkit/issues/67):

| Tool | Core function | Notes |
|---|---|---|
| `config` | `resolveConfig` | Resolved keys, their sources, server version. Never phones home. |
| `stack` | `resolveStack` | Layers, versions, order, whether the order is verified, game version. |
| `list_files` | `listFiles` | Game paths for a glob, the contributing layers and the rule each used. |
| `get_merged_file` | `mergedFile` | Optional `sel` slice, or ~40k-char pieces with a cursor and the total size. `provenance: true` adds `mk:layer`/`mk:src` on the root and where the layer changes. Outcome counts by layer always; `outcomes: true` for the paged list. |
| `check_patches` | `checkPatches` | Reports everything. `orders`. `stack` may be an array, judged together. |
| `check_references` | `checkReferences` | `orders`, `languages`. `stack` may be an array, judged together. |
| `find_id` | `findId` | Paged references, near matches on a miss. |
| `schema` | `schema` | Parent path, or game path + diff `sel`. |
| `read_log` | `checkLog` + log reader | `path` (default `X4_LOG`, never guessed), `scope`, `labels`, `levels`, `trace`. Returns header, judged lines tagged with their layer, and optionally the file-read trace. |

- **Shared conventions:**
  - Every tool except `config` and `schema` takes an optional `stack` object (`top`, `extraLayers`, `disabled`, `order`, `preferLooseFiles`). `check_patches` and `check_references` also take an array of them, judged together as core does: an allowlist entry is stale only if it matched nothing in any of them. `top` defaults from config. Every result repeats the stack summary it used.
  - Lists page with `limit` (default 50), `cursor` and `nextCursor`.
  - stdio transport. Every path argument goes through `toNativePath`.
  - **Read-only:** no writes anywhere (no temp files, no disk cache). Every tool has `readOnlyHint`, and none launches the game.
  - **In-memory cache** of stacks, merged files and id indexes for the life of the process. It is keyed by a stack fingerprint (each source's path, size and mtime) and LRU-capped, so editing one mod's diff invalidates only that stack. The fingerprint is re-checked on every call, except on WSL for an install on a Windows drive (under the automount root): every stat there crosses drvfs, so a fingerprint is trusted for 1 s and an edit is seen once that window has passed.
  - `structuredContent` is the core result verbatim, plus `nextCursor`. The text content is `formatReport` or a short summary.
  - Errors return `isError: true` with `structuredContent: { error: { code, message, details } }` and their own published schema. A broken install is a tool error from query tools and `not-checked` from check tools.
- The server runs `resolveConfig` on its working folder at startup and starts even with keys missing. A tool that needs a missing key returns `config-missing-key`.
- **Plugin:** `.mcp.json` runs `npx -y x4-mod-mcp@<exact version>` and holds no user paths. Install with `claude plugin marketplace add ecarlste/x4-modkit`, then `claude plugin install x4-modkit`. The README tells users to turn on auto-update for the marketplace.

### Versioning, contract gate and release

From [ADR 0002](../adr/0002-versioning-and-contract.md) and [Release and versioning pipeline](https://github.com/ecarlste/x4-modkit/issues/17):

- Lockstep strict semver from 1.0.0. Both packages share one version and one `vX.Y.Z` tag.
- **Contract:** core's public types (including `x4-modkit/testing`); MCP tool names and input and output schemas; `x4.env` keys and precedence; the allowlist format; CLI and `npx` entry behaviour. Not contract: merged XML content, log wording, near-match ranking, tool descriptions, `formatReport` wording, error `message`.
- **Contract gate** (under `contract/`):
  - Lockfiles: a `tools/list` snapshot, api-extractor reports, and JSON Schemas for `x4.env` and the allowlist. An in-repo checker classifies each diff as breaking, additive or cosmetic, taking direction into account. Widening an open enum is additive.
  - Replay: the last release tag's behavioural contract tests run against the PR's code.
  - A PR that breaks the contract fails unless `## Unreleased` has `### Breaking`.
- **Changelog:** root `CHANGELOG.md` (Keep a Changelog). Each PR writes its entry. CI requires one when `packages/` or `plugin/` changes, unless the PR has the `no-changelog` label.
- **Release:** `npm run release` locally works out the bump (Breaking → major, Added → minor, else patch). It sets every workspace version, the internal dependency, the plugin version, the `.mcp.json` pin and the marketplace `ref`, then renames `## Unreleased`, commits and tags.
  - On the tag, `release.yml` verifies that everything agrees and the tag is on `main`, re-runs both gate layers against the last published tag, refuses a bump that is too small, runs typecheck and tests, then publishes core and then mcp. Each publish step is idempotent.
  - npm trusted publishing (OIDC) with provenance, no token. A one-time human bootstrap claims both names and sets trust, and the first tagged release must follow within 2 days.
  - There is no prerelease channel. A bad release gets a fix release plus `npm deprecate`.

### Repo → core mapping table

Coverage is proven here. Moving the repos onto the package is out of scope. Status: **covered** (a core function or tool does it), **replaced** (core does it differently by design), **repo-specific** (stays in the repo, possibly built on core), **not covered**, **out of scope** (a later map).

| Repo | Tool | Core / MCP | Status |
|---|---|---|---|
| headhunter | `tools/offline-check/check.mjs`, `cli.mjs`: own-patch `sel` checks | `checkPatches` with `extraLayers` for HH and SWI as peers, `orders: "all"` | covered |
| headhunter | `check.mjs`: strict `if` lint | `if-false` info, plus the relative-`if` lint | covered |
| headhunter | `check.mjs`: guarded add leaves exactly one entry | `checkPatches` over all orders, plus `findId` definitions and `shadowed` outcomes; any further assertion stays in the repo | partly (repo-specific remainder) |
| headhunter | `check.mjs`: element names regex-collected from `md.xsd`/`common.xsd` | `schema` | replaced |
| headhunter | `check.mjs`: patching another mod's loose install | merge via `extensions/<folder>/` keyed by folder name | covered |
| headhunter | `tools/offline-check/paths.mjs` | `resolveConfig`, `toNativePath` | replaced |
| headhunter | `tools/offline-check/roster.mjs` | `findId` | covered |
| headhunter | `tools/offline-check/temp-tree.mjs` (test fixtures) | `x4-modkit/testing` | replaced |
| headhunter | `tools/log-reader/cli.mjs` + `known-harmless.json` | `checkLog` / `read_log`, `log` allowlist entries (`where` folds into `reason`) | covered |
| headhunter | `hh-copy` inline markers | none | out of scope (repo-specific) |
| bounty-hunter | `tools/offline-check.ts` | `checkPatches` + `checkReferences` | covered |
| bounty-hunter | `offline-check/md-diffs.ts` | `checkPatches` | covered |
| bounty-hunter | `offline-check/references.ts`, `ids.ts`, `macros.ts` | `checkReferences` (macro, faction, ware, loadout and more), read from catalogs | replaced by catalog reading |
| bounty-hunter | `offline-check/catalog.ts` | core catalog reader | covered |
| bounty-hunter | `offline-check/well-formed.ts` | `install-xml-parse`, reported as `not-checked` | covered |
| bounty-hunter | `offline-check/test-list.ts` | none | repo-specific |
| bounty-hunter | `offline-check/config.ts`, `tools/wsl-path.ts` | `resolveConfig`, `toNativePath` | replaced |
| bounty-hunter | `tools/validate-xml.ps1` (full XSD validation) | `schema` answers queries only | not covered |
| bounty-hunter | `tools/log/parse.ts`, `schema.ts`, `md.ts`, `generate.ts` (`[swibh]` event schema) | log reader gives lines; the event schema stays | repo-specific |
| bounty-hunter | `tools/log/game-check*.ts`, `CapErrors` expected lines | none (a test assertion, not an allowance) | out of scope (Agents map) |
| bounty-hunter | `tools/hunt-log*`, `playtest-log*`, `trial-log*` | none | repo-specific |
| bounty-hunter | `tools/run-game-tests.ps1`, `run-trials.ps1` | `checkLog` for judging; launching stays | out of scope (Agents map) |
| pirates | `tools/check-diff-patches.ts`, `tools/diff-patches/check.ts`, `patch.ts` | `checkPatches` with two stacks (`disabled` SWI vs full), judged together for staleness | covered |
| pirates | `tools/diff-patches/config.ts` (env + `deploy.config` + worktree discovery, `fromWindows`) | `resolveConfig`, `toNativePath` | replaced |
| pirates | `KNOWN` list | `op` allowlist entries | replaced |
| pirates | `AllowedErrors` in `run-game-tests.ps1` | `log` allowlist entries with `when.labels` | replaced |
| pirates | `tools/summarize-game-runs*` | file-read trace from `read_log`; run summaries stay | partly (repo-specific remainder) |
| pirates | `tools/unpack-x4.ps1` | none needed: core reads catalogs | replaced by catalog reading |
| pirates | `run-game-tests.ps1`, `game-lock.*`, Gherkin features | none | out of scope (Agents map) |
| pirates | `check-lowercase-paths`, `check-debug-tags`, `check-doc-*`, `check-settings-defaults`, `check-readme-settings` | none | repo-specific |
| ship-builder | `extract/catalog.ts` | core catalog reader | covered |
| ship-builder | `extract/loadOrder.ts` (incl. `config.swiFolder`) | `resolveStack`; no SWI special case | replaced |
| ship-builder | `extract/merge.ts` | `mergedFile` rule table (first-wins append, `subst` before all `ext`, correct source order) | replaced |
| ship-builder | `extract/patch.ts`, `extract/xml.ts` (fast-xml-parser, hand evaluator) | own DOM + fast path + npm `xpath` fallback | replaced |
| ship-builder | **`patch.ts` selector subset: too narrow.** It rejects double-quoted literals, `contains`, `and`, `comment()` and `(…)[n]`, and drops comments | full XPath 1.0; each rejected form becomes a harvested must-pass fixture case | replaced |
| ship-builder | fail-fast on any patch miss | skip like the game; `checkPatches` with judged layer = SWI | replaced |
| ship-builder | `extract/config.ts` `patchAllowlist`, `expectedDependencies` | `op` allowlist entries; dependencies from `content.xml` | replaced |
| ship-builder | `extract/gameFiles.ts`, `neededFiles.ts` (SWI-specific file selection) | `listFiles` / `mergedFile` on demand | replaced |
| ship-builder | `extract/text.ts` (text resolution) | merge rule 4 + `findId` text kind | covered (text rendering stays) |
| ship-builder | `extract/errors.ts`, `report.ts` | `ModkitError`, `CheckReport`, `formatReport` | replaced |
| ship-builder | `.env` `X4_INSTALL_DIR`, `--x4` | `X4_PATH` via `resolveConfig` | replaced |
| ship-builder | `extract/testing/fixtureInstall.ts` | `x4-modkit/testing` | replaced |
| ship-builder | `extract/transform.ts`, `ships.ts`, `equipment.ts`, `stations.ts`, `diff.ts`, `extract.ts`, `cli.ts` (snapshot) | none | repo-specific (built on `mergedFile`) |
| all | `guard-main`, `worktree-status` hooks | none | out of scope (plugin hooks, later map) |

## Testing Decisions

From [Test strategy](https://github.com/ecarlste/x4-modkit/issues/11), confirmed with the owner for this spec.

**What makes a good test here:** it drives a public export (core) or an MCP tool call (mcp) against a fixture install, and asserts on the returned result: merged tree, provenance, op outcomes, findings, verdicts, status, error code. It never asserts on internal modules, call order or private state. A rule's behaviour is pinned by a named fixture case that would fail if the game's observed behaviour were modelled differently.

**Seams (three, plus one internal exception):**

1. **Core public exports on fixture installs, the main seam.** Catalog reading, config resolution, stack, merge, listing, id index, schema, log reader, allowlist loading and all three checks are tested through the exported functions. Fixtures are real temp folders with `.cat/.dat` pairs, `content.xml` and `version.dat`, built with `x4-modkit/testing` (`layer()`, `diff()`, `contentXml()` and similar helpers). Content is minimal and hand-written in each test: nothing is copied from or shaped after real game files. Fixture debug logs are hand-written in the game's line shapes.
2. **x4-mod-mcp through an in-process MCP SDK client** on an in-memory transport, against fixture installs, checking `structuredContent` against each tool's `outputSchema`. The contract replay reuses this seam. One stdio smoke test runs the **packed tarball's** bin the way `npx -y x4-mod-mcp` would, catching broken `bin`, `files` or ESM output.
3. **Opt-in real-install project** (`*.install.test.ts`, `npm run test:install`), never in plain `npm test` or CI, through the same core exports. It reads `X4_PATH` through `resolveConfig` and **fails** with a clear message if the key is missing. It checks:
   - invariants: the stack resolves, the merge never throws, every op gets an outcome, and `findId`/`schema` answer known ids;
   - the game's own log when one is supplied: core's skipped ops match the game's logged diff errors one for one, and a log from a different version is refused;
   - committed digests: hashes of a few merged files plus outcome counts per layer, keyed by X4 and SWI versions, refreshed with `--update-digests`. A hash contains no game content.

   A `bench` file reports timings against the speed target but never fails.
- **Internal exception:** the XPath fast path is diff-tested against the npm `xpath` fallback on every expression in the fixture corpus. This is required by [XPath evaluation strategy for the merge engine](https://github.com/ecarlste/x4-modkit/issues/15).

**Coverage:**

- There is no global percentage. A table-driven test walks the merge rule table, every op kind (`add` with each `pos` and `type="@x"`, `replace` including root, `remove`, `if`, `silent`), every op-outcome kind and every id kind. It fails if any has no named fixture case.
- Each rule's flag points at its evidence (test, ticket or research doc).
- **In-game evidence:** each experiment (E1–E10, L1–L6, the md/aiscripts probes, the rule-5 probe S1/S2/U1, the text probe T1–T3/S1) becomes a fixture case asserting the observed outcome. When an inferred rule is verified, its flag flips in the same commit.
- **Regression harvest:** a one-time ticket goes through the four repos' patch, check and log tests and bug-fix commits. Each real bug becomes a minimal fixture case named after its source (`// from x4-swi-ship-builder#139`), including ship-builder's rejected selectors as must-pass cases. The mapping table points at them. After that, every core bug gets a failing fixture case before its fix.

**Prior art:** ship-builder's `extract/testing/fixtureInstall.ts` (on-disk catalog fixtures) and its Vitest patch/merge tests; headhunter's `temp-tree.mjs` hand-written fixture folders. This repo has no code yet, so these are the models.

**CI:** GitHub Actions, Node 26, on **ubuntu and windows**: typecheck, fixture tests, the changelog check and the contract gate.

## Out of Scope

- Skills and evals (`x4-md-cues`, `x4-aiscripts`, `x4-diff-patch`, `x4-ingame-selftest`): a later map.
- Agents, including the in-game test runner, the NoSteam profile, launching the game and the game lock: a later map. Core provides only log reading, scoping and judging.
- The plugin's skills, agents and hooks. This effort ships the MCP-only plugin.
- Moving the four repos onto the package, and converting their toolchains to ADR 0001. The mapping table only proves coverage.
- Supported stacks beyond X4 8.00 + DLC + SWI. The design is general, but only this stack is tested.
- headhunter's `hh-copy` markers. Expected-log-line assertions (bounty-hunter `CapErrors`).
- Full XSD validation (replacing `validate-xml.ps1`).
- A disk cache for merged views that survives restarts.
- Version comparison (old vs new X4/SWI base): for the later porting agent.
- Unpacked-folder input of any kind, and an extract/unpack command.
- A lint for definitions nothing references.
- Missing translations as findings.
- Reading the profile's `content.xml` (enabled state).

## Further Notes

- **Inferred rules shipping as inferred:** rule 3 for `md/`, `index/` and name-keyed libraries; macro definitions resolving only through the index; case-insensitive peer ordering; that DLC cluster and SWI station macros behave like the verified ship macro. Each is tested as inferred and marked so in results.
- **Real-stack facts the checks should reproduce** (useful as real-install expectations):
  - SWI's 11 `struct_arg_*` connection-module macros, `room_gen_bar_01` and `ui/addons/ego_targetmonitor/ui.xml` are dead content when SWI is judged.
  - Timelines' two racer-engine video macros are identical copies (`info`).
  - SWI's 161 cross-layer text overrides are legitimate (last wins), while its in-file `0001-L007.xml` repeats shadow their own earlier copies.
  - SWI's `md/temp/`, `md/test/`, `libraries/backup/` and `t/tmp/` are unread, which removes 20 of its 26 dangling text ids.
  - Base `md/` has about 10 dangling macro references, which are `info` under the judged-layer rule.
- **Correction carried from the prototypes:** the early claim that npm `xpath` matched the game on all 4764 SWI ops relied on an xmldom order index that merged distinct attribute nodes, so it may undercount multi-matches. The real-install log comparison is the authority.
- Research and prototype evidence lives on unmerged branches linked from each ticket: `research/xml-library-and-selectors`, `research/patch-check-inventory`, `research/debug-log-inventory`, `research/xsds-in-install`, `research/diff-edge-cases`, `research/ingame-experiments`, `research/rule5-scan`, `prototype/xpath-evaluation`, `prototype/dom-and-parser`.
- The [spec issue](https://github.com/ecarlste/x4-modkit/issues/37) parents the implementation tickets.
