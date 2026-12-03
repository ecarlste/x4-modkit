# Changelog

All notable changes to `x4-modkit` and `x4-mod-mcp` are documented here. Both packages share one version.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow strict
[Semantic Versioning](https://semver.org/spec/v2.0.0.html) (see `docs/adr/0002-versioning-and-contract.md`).

## Unreleased

### Added

- npm workspace with the `x4-modkit` (core) and `x4-mod-mcp` packages, an MCP-only Claude Code plugin under
  `plugin/`, and the repo root as its plugin marketplace.
- `resolveConfig(cwd)` resolves `X4_PATH`, `X4_MOD_PATH` and `X4_LOG`, each with its source: arguments beat
  the environment, which beats the repo's `x4.env` (found walking up to the repo root). `x4.env.example`
  documents the keys.
- `requireConfigKey` throws `ModkitError` with code `config-missing-key` and details `{ key, searched }`.
- `x4-mod-mcp` stdio server that starts even with keys missing, with a read-only `config` tool that returns
  each resolved key, its source, the missing keys, the files searched and the server version.
- `resolveConfig` reads two more sources below the repo's `x4.env`: the main checkout's `x4.env` when in a
  linked worktree (found from git's `.git` file, `gitdir` and `commondir`, with no subprocess), then a
  per-user file at `$XDG_CONFIG_HOME/x4-modkit/x4.env` (default `~/.config`). New source kinds:
  `main-checkout-file` and `user-file`.
- `X4_MOD_PATH` falls back to the folder of the single `content.xml` at the repo root or one folder down
  (source kind `content-xml`). `ResolvedConfig.modCandidates` lists the files found; with several,
  `requireConfigKey` throws `ModkitError` `config-ambiguous-mod-path` with details `{ candidates }`.
- `toNativePath(path, host?)` converts Windows paths to WSL ones (respecting the automount root in
  `/etc/wsl.conf`) and WSL mount paths to Windows ones, without calling `wslpath`. `detectPathHost` and
  `currentPathHost` expose the host. `resolveConfig` runs every value through it (option `pathHost`), and
  MCP tools get `context.nativePath` for their path arguments.
- The `config` tool reports the new source kinds and `modCandidates`.
- Core reads an install through its catalogs and loose files. `resolveStack(installPath, top, opts)` returns
  vanilla as one layer with its sources in order (loose, then `NN.cat` ascending; loose on top with
  `preferLooseFiles`) and the game version from `version.dat`. `summarizeStack` gives the summary every result
  repeats. `readSourceFile` and `listSourceFiles` read and list one source; game paths are lowercase with
  forward slashes and lookups ignore case on every platform.
- Catalog lines `path size time md5` are read with cumulative offsets, and every file read is checked against
  its MD5. `_sig.cat` catalogs are ignored. New error codes: `install-missing-catalog`, `install-md5-mismatch`
  and `install-unsupported-catalog` (for `subst_v###`/`ext_v###`).
- `x4-modkit/testing` builds fake installs with real `.cat/.dat` pairs, `content.xml` and `version.dat`:
  `fakeInstall()`, `layer()`, `diff()`, `contentXml()`, plus `buildCatalog`, `writeCatalog`, `writeLayer` and
  `writeInstall`.
- `x4-mod-mcp` `stack` tool: layers, versions, sources, order, whether the order is verified, and the game
  version. Core errors come back as tool errors with `{ error: { code, message, details } }`.
- `resolveStack` builds the full stack: `top` is a layer folder (e.g. the mod repo) or content id, and the stack
  is vanilla plus every transitive `content.xml` dependency (by content id), with optional ones only when
  installed. Dependencies load first, peers by folder name; `orderVerified` is false when the order rests on
  ignoring case in folder names (inferred) or was forced. Options `extraLayers`, `disabled` and `order`. Each
  extension's sources are loose, `subst_NN`, `ext_NN`. The profile's `content.xml` is never read.
- `Layer.unread` marks, at stack time, the files the game never reads from an extension: its
  `ui/addons/<addon>/ui.xml` and any file in a subfolder of `md/`, `libraries/` or `t/`.
- `allowedOrders(stack, cap)` lists every order the dependencies allow, the game's own first, with `truncated`.
- New error codes: `stack-missing-dependency` `{ dependency, requiredBy }`, `stack-dependency-cycle`
  `{ cycle }` and `stack-invalid-order` `{ order, layers }`.
- The `stack` tool's `stack` argument takes `extraLayers`, `disabled` and `order`, and `top` defaults to
  `X4_MOD_PATH` (vanilla when unset).
- `mergedFile(stack, gamePath)` merges one game path through the stack the way the game does (rules 1 and 2:
  diffs, orphans and new files): the final tree as plain JSON (`nodes`), each element's provenance
  (`Location`: layer, source, game path, line), an `OpOutcome` for every diff op, and the non-verified rules it
  relied on. `sel`/`if` are full XPath 1.0 (npm `xpath` on an own DOM built from saxes), with the game's
  missing space in `or.='…'` inserted. Ops: `add` (append, `before`, `after`, `prepend`, `type="@x"`; any other
  `pos` is `bad-pos`), `replace` (element, attribute, text, root, multi-child; element to text only is
  `text-replace`) and `remove`. `sel` matching 0 or several nodes is `no-match`/`multi-match`; `silent` is
  recorded; a false `if` gives `if-false` without evaluating `sel`, and a relative `if` is false. A leading BOM
  is stripped and comments are kept. `mergedXml(file)` serializes the result.
- `MERGE_RULES`: the merge rule table as data, each row `verified | documented | inferred` with its evidence.
  Settled and flagged inferred: `bad-sel`/`bad-if` outcome kinds for XPath that doesn't parse (or a `sel` that
  gives no node-set or a node the op can't act on), a relative `sel` matches nothing, a root replace with
  several elements inserts them all, op content keeps text and comments, a `text()` target is replaced by the
  content, and a 0-byte file contributes nothing.
- `mergedFile` throws `install-xml-parse` `{ source, gamePath, line, column }` for a file that is not well-formed.
- `mergedText(stack, language)` resolves one language's text by merge rule 4 (verified): each layer contributes
  its `t/0001-lL.xml` if it ships one (any case, so `L007` counts), else its neutral `t/0001.xml`, diff or
  plain, and the last write of each `{page,t}` wins across layers and within one file. Returns `entries` (the
  winners, with the `<t>`'s provenance), `overwritten` (earlier writes, in write order), `outcomes` and
  non-verified `rules`. `mergedFile` of a `t/0001-lL.xml` path applies the same per-layer choice. A language
  that isn't up to 3 digits throws `ModkitError` `text-invalid-language` `{ language }`.
- `x4-mod-mcp` `get_merged_file` tool: the merged XML, op-outcome counts by layer and the non-verified rules
  relied on.
- `mergedFile(stack, gamePath, { sel })` slices the result: `nodes` are the subtrees `sel` matches in document
  order (a selected attribute gives its element), with `matched`; outcomes and rules stay those of the whole
  file. A `sel` that doesn't parse or give a node-set throws `merge-bad-sel` `{ sel }`.
- `mergedXml(file, { provenance: true })` annotates provenance inline: `xmlns:mk` (`PROVENANCE_NAMESPACE`),
  `mk:layer` and `mk:src` (`<source>/<game path>:<line>`) on each top-level element, and `mk:layer`/`mk:src`
  below only where the layer differs from the parent element's.
- `get_merged_file` takes `sel`, `provenance`, `outcomes`, `limit` (default 50) and `cursor`. The XML comes in
  pieces of about 40k characters, cut after a `>`, with `offset`, `totalLength` and `nextCursor`; `outcomes:
  true` adds the op-outcome list, paged on the same cursor. A bad cursor is error `invalid-cursor` `{ cursor }`.
- `x4-modkit/testing` `diff()` accepts any `pos` and a string `silent`, for invalid-op fixtures.
- `schema(stack, { file, path } | { file, sel })` answers what attributes (type, required, default, fixed, enum
  values, documentation) and children (with total occurrence counts) are allowed at an element, read from the
  base game layer's XSDs (`libraries/md.xsd`, `aiscripts.xsd`, `common.xsd`, `diff.xsd` and the per-library
  XSDs). It follows `xs:include`, nested and recursive named groups, attribute groups, `complexContent`
  extensions, simple types (restriction bases and unions) and documentation, and expands `diff.xsd`'s internal
  DTD entities. `file` is a kind (`md`, `aiscripts`, a library name) or a game path; a diff `sel` is answered
  at the element it selects through the target file's schema (absolute element steps; predicates ignored).
  New error codes: `install-xml-parse`, `schema-unknown-file`, `schema-missing-xsd`, `schema-unknown-path` and
  `schema-unsupported-sel` (for `//`, relative or non-name steps, until the merge engine can select them).
- `x4-mod-mcp` `schema` tool over `schema`, taking `file` and one of `path` or `sel` (no `stack` argument).
- Patch check. `loadAllowlist(path)` reads `x4-allowlist.json` (`ALLOWLIST_FILE`; a missing file is an empty
  allowlist) and lints it: schema, a non-empty `reason` on every entry, an optional `issue` URL. It throws
  `allowlist-invalid` `{ path, problems: { at, message }[] }` with every problem. The `op` matcher
  `{ layer, file, sel, outcome }` accepts every op in that diff file with the same trimmed `sel` and outcome
  (`no-match`, `multi-match`, or `orphan` without a `sel`).
- `judgeOutcomes(runs, allowlist, { judge, labels })` judges op outcomes purely into a `CheckReport`: judged
  layers default to the top layer; misses elsewhere are `info` (`why: "not-judged-layer"`), as are `if-false`
  and silent skips; `text-replace`, `bad-pos` and the other authoring errors always fail in a judged layer and
  are never allowlistable; an `op` entry that allows nothing is stale and fails the check. Findings are
  deduplicated across runs by (subject, verdict).
- `checkPatches(opts)` resolves config, the stack and the allowlist (default: `x4-allowlist.json` at the repo
  root), merges every game path a judged layer patches with a diff and judges it. Any `ModkitError` becomes
  `status: "not-checked"` with `reason: { code, details }`; `nothing-to-check` when no judged layer ships a diff.
  `formatReport(report, { color? })` renders a report as text; core sets no exit codes.
- `CheckReport`, `Finding`, `Verdict`, `EntryRef` and related types, all plain JSON. JSON Schemas generated from
  the TS types are exported (`CHECK_REPORT_SCHEMA`, `ALLOWLIST_SCHEMA`) and published as
  `x4-modkit/schemas/check-report.schema.json` and `x4-modkit/schemas/allowlist.schema.json`, with open enums
  marked `x-open-enum` (listing the values known today).
- `x4-mod-mcp` `check_patches` tool: `stack`, `judge`, `labels`, `allowlist` (made native), findings paged with
  `limit`/`cursor`/`nextCursor` (`invalid-cursor` for a bad cursor). `structuredContent` is the report and the
  text is `formatReport`; a broken install or missing key is `not-checked`, not a tool error.
- Debug log reader: `readLog(path)` parses the `Logfile started` header (`started` as a zoneless ISO time) and
  the game version and build, then each line's channel (padded `rawChannel` kept), `level` (`error`,
  `warning` for warnings carried on `[=ERROR=]`, `info`), game time and text; `*` continuation lines join their
  parent; known skip and duplicate messages are recognised as `known: { kind, … }`. An unreadable log throws
  `ModkitError` `log-unreadable` with details `{ path }`. `scopeLog(lines, scope)` takes the whole launch,
  `{ marker, occurrence? }` or `{ from?, to? }`; `fileReadTrace(lines, stack?)` lists the file signature lines
  in order with error codes raw; `logStack(stack)` collects each layer's names (folder, content id, MD script and
  aiscript names) for ownership.
- `log` allowlist matcher `{ match, example }`: a regex tested against the line without its `[channel] time `
  prefix, any severity; `example` must match when the allowlist loads. A log entry is never stale, only unused.
- `judgeLog(lines, allowlist, { stack, labels, levels })` (levels default `["error"]`) and `checkLog(opts)`,
  which reads `path` or `X4_LOG` (never guessed), scopes, tags each judged line with its layer and returns a
  `LogCheckReport` (the check report plus `log: { path, header, trace? }`); an empty scope is
  `nothing-to-check`. New finding subject kind `log`; `LOG_CHECK_REPORT_SCHEMA` is published as
  `x4-modkit/schemas/log-check-report.schema.json`.
- `x4-mod-mcp` `read_log` tool: `path` (made native), `stack`, `scope`, `labels`, `levels`, `trace`,
  `allowlist`, findings paged with `limit`/`cursor`.
