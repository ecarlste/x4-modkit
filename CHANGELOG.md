# Changelog

All notable changes to `x4-modkit`, `x4-mod-mcp` and `x4-mod-runner` are documented here. The packages share one version.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow strict
[Semantic Versioning](https://semver.org/spec/v2.0.0.html) (see `docs/adr/0002-versioning-and-contract.md`).

## Unreleased

### Changed

- The patch and reference checks with `orders: "all"` resolve each stack once instead of once per load order (#300):
  about 5 times faster on a small install with 100 orders. A `resolveStack` passed to a check is called once per stack.

### Fixed

- The runner's check for a running X4 no longer waits on WMI on native Windows (#256), where `tasklist` took 25 s a
  call on a machine with slow WMI, before every `run` and `manual`. It reads the process list itself through Node's
  `node:ffi` (milliseconds), and stops the game with `process.kill` instead of `taskkill`, which asks WMI too. On a
  Node without a working `node:ffi` (26.0.0, `--no-experimental-ffi`, or `--permission` without `--allow-ffi`) it
  falls back to `tasklist`. WSL is unchanged.
- Checks and merges no longer fail with `EPERM` when Windows refuses a read for a moment (#300). A ReFS volume, such as
  a Dev Drive, freezes briefly while other programs create and delete many files on it, and refuses some opens of any
  file there. Core now tries such a read again, for up to about 0.2 s.
- A folder of an install that can't be read is an error, no longer taken for an empty one (#300), which could leave its
  files out of a merge without a word. A missing folder still counts as empty.
- `stackFingerprint` throws when it can't look at a file or folder of the stack (#302), instead of taking it for a
  missing one, which could hide an edit there from the MCP server's cache. A missing one still counts as missing.

## [1.4.1] - 2026-12-14

### Fixed

- The layer-files check's `at-optional` no longer flags two terms an operator joins (#242): an operator
  (`+ - * / < > ! : | &`) ends a term, so `@$a+$b?` puts `@` and `?` on separate terms and gives no finding, as in
  x4-headhunter-swi-patch's own check. An operator or a quoted string inside a `{…}` lookup belongs to the term, so
  `@$x.{$y-1}?` is still found, as are `@$x?` and `@global.$Tracker.{$v2}?`, and `@$x.{'a+b'}?` now is too.

## [1.4.0] - 2026-12-14

### Added

- The layer-files check finds `at-optional` (#232): an expression term that combines `@` with `?`, such as `@$x?` or
  `@global.$Tracker.{$v2}?`, in an attribute value of an MD or AI script or a diff of one, also for another extension
  under `extensions/<folder>/`. X4 refuses it at load ("'@' cannot be combined with '?'") and never loads the script;
  drop the `@`, since `?` alone already tolerates a missing value. It reads the same values as `unit-lookup` (quoted
  strings and a diff op's own XPath attributes left out, the text of an op that sets an attribute read) and is
  accepted by a `file` allowlist entry. The `file` problem enum gains `at-optional`.

### Changed

- `x4-mod-runner run` and `manual` leave a log line no layer owns as `info` with why `unowned` (#233), through core's
  `unowned: "info"`. The engine's noise and other mods outside the stack (`CheckGzipHeader() …`, `Budget … has invalid
  group`, `Ware … will cause integer overflows`) no longer fail a run whose tests passed, and no `log` allowlist entry
  is needed for them. Lines the mod, its test extension and `--judge` layers own are judged as before. An error the mod
  causes that names none of its folder, content id, MD scripts or AI scripts is unowned too, so it no longer fails the
  run.

### Fixed

- `x4-mod-runner run` no longer stalls when the harness skips a test that isn't the tier's last (#235): one not in
  `--only`, or one with no limit for the tier's timing scale. The skip now moves on to the next test; before, the run sat on
  heartbeats until the kill limit and ended `no-run-end` with missing results.
- `x4-mod-runner` writes a minimal `config.xml` with `uisafemode` false into a test profile that has none (#234).
  X4 doesn't reliably write its own on a profile's first launch, so the game ran in Protected UI Mode and refused
  every mod's Lua, failing the log check. A `config.xml` the game wrote keeps its settings, `uisafemode` forced false.

## [1.3.1] - 2026-12-11

### Changed

- The `x4-md-cues` skill tells an agent writing a new MD script to name its file in lowercase, whatever the script's
  `name`, pointing to `x4-diff-patch`'s `lowercase-file-names` rule (#208). An MD-script prompt loads `x4-md-cues`,
  not `x4-diff-patch`, so the rule never reached it.

## [1.3.0] - 2026-12-10

### Added

- `x4-mod-runner run` and `manual` take `--judge <content ids>` (#192): the log check judges these layers' lines too,
  besides the mod and its test extension, so a patch that breaks another extension's script fails the run. Each id must
  be a layer of the mod's stack, so its lines are owned; any other is refused with exit code 2 before the game lock.
- `checkLog`, `judgeLog` and MCP `read_log` take `unowned: "judge" | "info"` (#193). `"judge"`, the default, judges a
  line no layer owns as before. `"info"` makes it `info` with the new why `unowned`, never matched against the
  allowlist, so a play session's engine and other-mod noise doesn't fail the check. A judged layer's error that names
  none of its names is unowned too, so `"info"` stops it failing the check. The finding `why` enum gains `unowned`.
- The layer-files check finds three load errors X4 refuses or silently mangles, each accepted by a `file` allowlist
  entry. Unlike the script rules, they read the judged layers' diffs too:
  - `text-paren`: a `<t>`'s text in a language file or neutral text file (`t/*.xml`, written whole or in a diff,
    including a `replace` of a `<t>`'s `text()`) with a parenthesis not escaped as `\(` or `\)`. X4 reads `(...)` in
    text as a comment and drops it.
  - `unit-lookup`: an attribute value in an MD or AI script, or a diff of one, also for another extension under
    `extensions/<folder>/`, with a property lookup straight on a
    unit value: `($x)Cr.formatted` or `100Cr.formatted`, which X4 refuses at load; write `(($x)Cr).formatted`.
    Quoted strings and a diff op's own XPath attributes are left out; the text of an op that sets an attribute is
    read.
  - `nonevent-cue`: a cue in an MD script or a diff of one (also under `extensions/<folder>/`) whose conditions are all non-event ones, with no `checkinterval`,
    `checktime` or `onfail`, which X4 refuses at load. Only cues written whole in the file are judged: a diff that
    adds conditions to, or removes `checkinterval` from, a cue elsewhere isn't seen.

  The `file` problem enum gains all three.

### Fixed

- A check given a `cwd` other than the process's working folder finds a relative `X4_MOD_PATH` (#211): a relative
  path in `x4.env` (`X4_PATH`, `X4_MOD_PATH`, `X4_LOG`, and the runner's `X4_EXE`, `X4_PROFILE_ROOT` and
  `X4_RUN_ARCHIVE`) resolves against that file's folder (the repo root for the main checkout's `x4.env`, read from a
  worktree), and one given as an argument or in the environment against `cwd`, never against `process.cwd()`.
  `resolveConfig` returns these keys as absolute paths. A check's relative `allowlist` and log `path`, and a relative
  `top` or `extraLayers` folder, resolve against `cwd` too.
- A macro resolves when any file the macro index opens defines it, as the game registers every macro in a file it
  opens (#106). A file is opened when the index entry picked for some macro reference or definition names it. On
  8.00 the sector macros of clusters 34 and up (`cluster_34_sector001_macro`, the timelines DLC's
  `cluster_710_sector001_macro`, ...), which no index entry names, no longer show as dangling references: base
  `md/` has none left. Components resolve the same way.

## [1.2.0] - 2026-12-08

### Added

- Core finds a mod nested deeper in the repo (ADR 0005): when no `x4.env` source sets `X4_MOD_PATH` and neither the
  repo root nor a folder directly under it holds a `content.xml`, it searches down to four folders, skipping
  dot-folders and `node_modules`. A repo that resolves today resolves the same way. A test extension (a folder with
  both `content.xml` and `tests.xml`) is never a mod candidate. No new `x4.env` key.
- `resolveConfig` reports `testExtensions` (the repo's test extensions, found by the rule the runner used, which now
  uses core's search) and `modSearched` (each folder looked in for the mod). The `config` tool shows both, and
  says when no mod was found and where it looked.
- A check with no explicit top, no `X4_MOD_PATH` and no mod found is `not-checked` with the new reason
  `mod-not-found`, whose details list the config files read and the folders searched, instead of checking vanilla.
- `checkLog`, `judgeLog` and the `read_log` tool take `judge`, the layer ids whose log lines are judged. A line
  owned by a layer outside it is `info` with why `not-judged-layer`, so SWI, DLC or base-game errors no longer fail
  your check; a line no layer owns is still judged, and a `log` allowlist entry can accept it. Without `judge`,
  every line is judged, as before. `x4-mod-runner manual` and `run` judge only the mod and its test extension,
  stacking the test extension on the mod so that its lines are its own.
- A new offline check over the judged layers' shipped files: `checkLayerFiles` in core (report `check:
  "layer-files"`) and the `check_layer_files` tool. It takes a stack (or several), `judge`, `labels` and the
  allowlist like the other offline checks, judges the same layers by default, and reads only the judged layers'
  files: their `content.xml` and every `.xml` in their loose folder and catalogs, as shipped, before any merge.
  Its `file` findings: `not-utf8` and `not-well-formed` for every `.xml`, and `content-id` when `content.xml`'s
  `id` isn't the layer's folder name.
- A new allowlist matcher, `file`: `{ layer, file, problem }` accepts one layer-files problem in one file (a game
  path; `content.xml` for the layer's own). An entry naming `not-utf8` or `not-well-formed` is an allowlist error:
  a file the game can't read can't be waved through. Exported type `FileMatcher`; the `file` problem enum gains
  `content-id`.
- The layer-files check lints MD and AI scripts in the judged layers (`md/*.xml` and `aiscripts/*.xml` that aren't
  diffs; diffs stay `checkPatches`'): `unknown-element` for an element name the base layer's `md.xsd` (or
  `aiscripts.xsd`) and `common.xsd` don't declare, once per name at its first line (names only, not content
  models); `script-name` when `<mdscript name>` or `<aiscript name>` isn't the file name, ignoring case, or the script's
  root is another element; and in MD
  scripts `duplicate-cue` when two cues share a name. A `file` allowlist entry accepts each. When the base layer
  lacks one of those schemas, each script of that kind gets an `info` `elements-unchecked` finding (new why
  `no-schema`) instead, and the other rules still run.
- `parseContentXml` is exported, and its result (`ContentInfo`, now exported) gains `enabled`: false when
  `content.xml`'s `enabled` is `0` or `false`, else true. Use it to enforce your repo's own `enabled` policy.
- Strict `if`, opt-in: `strictIf` on `checkPatches`, `judgeOutcomes` and the `check_patches` tool, or a top-level
  `"strictIf": true` in `x4-allowlist.json` (an explicit option overrides the file). It judges each op's `if` across
  every run, in a new finding subject kind `if` (`problem`, the op's `op`, `sel`, `if`, `at`, `target` and
  `opIndex`, and the runs in the finding's `runs`). Its first problem is `never-runs`: an op whose `if` is false in
  every run where it is reached. It is `unallowed` in a judged layer, unless an `if` allowlist entry allows it, and
  `info` with why `not-judged-layer` elsewhere. Off, nothing changes: `if-false` stays `info` with why `if-false`,
  and `if` entries aren't judged.
- A new allowlist matcher, `if`: `{ layer, file, sel, problem }` accepts one strict `if` problem for the ops in one
  diff file with that `sel` (compared after trimming). Exported type `IfMatcher`. The `op` matcher is unchanged.
- Op outcomes carry the op's `if`, when it has one, so `mergedFile` and `get_merged_file` show it.
- Strict `if` gains two more problems, judged per run: `ambiguous-if`, an op whose `if` path (or the path inside
  `not(path)`) matches more than one node, and `guarded-add`, a **guarded add** (an `add` whose `if` is `not(path)`)
  that leaves other than exactly one node at `path`, whether it ran or was skipped. An `if` allowlist entry with that
  `problem` accepts each.
- Op outcomes gain `ifMatched`, how many nodes the `if` path (or the path inside `not(path)`) matched, and, for a
  guarded add, `guardAfter`, how many nodes are at `path` after the op. `mergedFile` and `get_merged_file` show both.
  The merge still evaluates `if` by truthiness.

### Changed

- `checkPatches` and `checkReferences` (and the `check_patches` and `check_references` tools) no longer turn the
  whole check `not-checked` when a judged layer ships a file that isn't well-formed. They skip it (with the game
  path it merges into), report it as one `unallowed` finding of the new subject kind `file`, and judge everything
  else as usual. Judged layers' files are now decoded with a fatal UTF-8 decoder, so one that isn't valid UTF-8 is
  reported the same way instead of being silently repaired; other layers' files are read as before, and their
  broken files are still skipped silently. `not-checked` stays for missing config, a broken install and an invalid
  allowlist.
- New finding subject kind `file` (`{ kind, problem, at, offset?, detail? }`), with the open enum `problem`:
  `not-utf8` (`offset` is the byte offset of the first bad byte) and `not-well-formed` (`at.line` is where the
  parser stopped, `detail` its reason). It is never allowlistable. Exported types `FileProblem` and `BrokenFile`;
  `PatchRun` and `ReferenceRun` gain `broken`, which `judgeOutcomes` and `judgeReferences` judge.
- Repos with a test extension (pirates, bounty-hunter, headhunter) now have it judged by default: with exactly one
  test extension and no explicit stack, `checkPatches`, `checkReferences` (and their MCP tools) stack it on the mod
  and judge both, and `checkLog`'s default stack has it on top. A check that passed before can now fail on the test
  extension's own patches; pass `stack: { top: <mod> }` or `judge` to check the mod alone.
- Plugin agent `x4-modkit:patch-reviewer` also runs `check_layer_files`, and, when a changed op carries an `if` and
  `x4-allowlist.json` doesn't turn strict `if` on, a second `check_patches` with `strictIf: true`; it reports a
  verdict line for each, and a strict `if` finding on a changed op is a blocking note. Plugin skills
  `/x4-modkit:x4-diff-patch`, `/x4-modkit:x4-md-cues` and `/x4-modkit:x4-aiscripts` say when to run
  `check_layer_files` and when to pass `strictIf` (or set it in `x4-allowlist.json`).

### Fixed

- The id index (`buildIdIndex`, `findId`, `checkReferences`) skips a text file that isn't well-formed, listing it
  in `unparsed`, instead of throwing `install-xml-parse`; the rest of that language's text still defines ids.
  `checkPatches` likewise still compares the rest of a language's text when one of its files is broken.

## [1.1.0] - 2026-12-07

### Added

- `x4-mod-runner`, the game-test runner's package and CLI, at the lockstep version. `x4-mod-runner preflight` says
  whether a run could start: it refuses (exit 2) a missing `X4_EXE`, a missing profile root, a running X4 (named
  and left alone), a non-numeric test profile id and an `X4_EXE` this platform can't launch, and reports the
  install's `version.dat` and any leftover deploy without touching it. It owns the defaults for `X4_EXE`
  (`X4_nonsteam.exe` if present, else `X4.exe`), `X4_PROFILE_ROOT` (Documents as Windows resolves it, plus
  `Egosoft\X4`), `X4_TEST_PROFILE_ID` (`90000101`) and `X4_RUN_ARCHIVE`.
- `x4-mod-runner` publishes `schemas/tests.xsd`, the schema of a test extension's `tests.xml` (`<tests marker>`,
  `<ready limit>`, `<tier name gamestart timing hold>`, `<test id cue tiers speed>` with `<limit timing value>` and
  `<param name value>`). `preflight` finds the repo's test extension, refuses an invalid `tests.xml` (exit 2),
  reports each tier's kill limit and hold estimate against `X4_GAME_LOCK_BUDGET` (default `5min`, over it only
  warns), and warns when the test extension's source `content.xml` is switched on.
- `x4-mod-runner manual` makes a manual run: it takes the game lock, rewrites the test profile's `content.xml`
  whole (the mod's layer stack on, every other extension off), forces `uisafemode` false in a `config.xml` an
  earlier launch wrote, deploys the mod's working tree into the install's `extensions\`, launches with
  `-skipintro -debug all -logfile debuglog.txt -scriptlogfiles -personalfolderid <id>`, waits for you to quit, and
  removes the deploy inside the hold, also on SIGINT/SIGTERM (after killing the game). It leaves a run record in
  `X4_RUN_ARCHIVE`, `<mod>/<run id>/`: the whole `debuglog.txt` and `summary.json`, whose schema it publishes as
  `schemas/run-summary.schema.json` (run id from the log's clock, profile id, the mod's commit, branch and dirty
  flag, the stack, game version, end reason, wall-clock start and end, `hold`, and the `log` check report). Exit
  0 when the log check passes, 1 when it fails, 2 when the game wrote no log. `--json` prints the summary on stdout and the record's folder on stderr.
- `x4-mod-runner run --tier <name>` runs a test tier in the game. It ships the harness extension
  (`x4modkit_harness`, MD script `X4Modkit_Harness`, cues `Report`, `Info`, `Ready`, `Test_Ended` and `Run`) and
  deploys it fresh with the mod and its test extension, generating the run's parameters (`Run.$tier`,
  `$gamestart`, `$timing`, `$marker`, `$selection`, the tier's test entries) and the Lua autostart's gamestart line
  into the deployed copy only, with no comments. The harness waits for `Ready`, runs each test with its entry in
  `event.param`, owns its limit and SETA, keeps the player alive, logs in the game-tests log grammar and quits.
  The runner ends the run on `run end` or kills the game past the tier's kill limit (`timeout`), and judges the
  record with both the `log` and `game-tests` checks: exit 0 when both pass, 1 when tests or the log fail or the
  run timed out. The summary gains `kind: "run"`, `tier` (name, gamestart, timing) and `checks.gameTests`.
- `x4-mod-runner attach <run-id> --result pass|fail [--note <text>]` writes your verdict on a manual run into its
  record's summary as `humanResult`.
- Plugin skill `/x4-modkit:x4-aiscripts`, which Claude loads when it writes or patches a file under
  `aiscripts/`: interrupt handler order, `shoot_at` only in visible attention, `abort_called_scripts resume`,
  `type="internal"` order params, turrets in burst damage, and patching 8.00's out-of-sight fighter combat.
  Each rule has a `x4-aiscripts/<slug>` id. Expressions defer to `x4-md-cues`.
- Plugin skill `/x4-modkit:x4-ingame-selftest`, which Claude loads when it writes a test extension, its
  `tests.xml` or its MD test cues. It teaches the harness interface (`Report`, `Info`, `Ready`, `Test_Ended`,
  `tests.xml` entries with a limit per timing scale, `speed="realtime"` instead of toggling SETA), the fixture
  rules (credited kills, player ships via a faction owner, fixed loadouts, uncapturable victims, hull floors,
  hostility before an attack, a marine for claims) and asserting on literal text. 17 graded rules, each with a
  `x4-ingame-selftest/<slug>` id and an eval case, and 3 ungraded ones for proving a test.
- Plugin skill `/x4-modkit:x4-md-cues`, which Claude loads when it writes or patches an MD script under `md/`
  or a script expression: self-resetting cues and their delay, listener resets, instantiated sub-cues, cue
  timing, non-event conditions, `@` and `?`, unit values, properties checked against `scriptproperties.xml`,
  0 read as null, table keys, wrecks and `isoperational`, spawned ships, and `readtext` ids. 29 rules, each
  with a `x4-md-cues/<slug>` id and an eval case.
- Plugin skill `/x4-modkit:x4-diff-patch`, which Claude loads when it writes a diff patch, `content.xml` or a
  `t/` file: `<diff>` roots, `--` in comments, selectors that match exactly one node on the merged stack, op
  shape (name-keyed sels, attribute replaces, add over replace, remove + add to wrap), guarded re-adds after
  a root `<replace>`, dependencies by content id, paths under `extensions/<folder>/`, lowercase file names,
  `t/` overrides and escaped parentheses, and inserts before vanilla MD catch-alls. Each rule has a
  `x4-diff-patch/<slug>` id; the patch reviewer will cite them.
- Plugin agent `x4-modkit:patch-reviewer`, which Claude calls after changing diff patches or `x4-allowlist.json`
  and before a PR. Read-only: it reviews the changes since the merge-base with the default branch, uncommitted
  ones included, or the paths named; runs `check_patches` (every allowed load order) and `check_references`
  over the whole stack and reports their verdicts as returned; and returns review notes on the changed ops and
  allowlist entries, each with file and line, `blocking` or `suggestion`, an `x4-diff-patch/<slug>` rule id
  and a proposed fix. The notes are advice and fail nothing.
- Plugin agent `x4-modkit:game-test-runner`, which Claude calls in the background to run a mod's test tier (or
  some of its tests) in X4, or to explain an existing run record (`explain run <run-id>`) with no launch. It calls
  only `npx -y x4-mod-runner@<version>`, pinned in its prompt and set by `npm run release` beside the MCP server's
  pin (`release.yml` verifies both), runs the game at most once per request and never retries a run that couldn't
  start. It reports the verdict, failed or missing tests, unallowed log lines, the end reason, the run record's
  path and a likely cause, citing an `x4-ingame-selftest` or `x4-md-cues` rule only through a row of the evidence
  table in its prompt, else "unknown" with a next step. Read-only: no Edit or Write, and it never touches the
  playthrough.
- `contract/plugin.json`: the plugin name, MCP server key, skill names with who can invoke each, and agent
  names are now contract (ADR 0002, item 6). The contract gate treats a removed or renamed name, or a
  narrowed invocation, as breaking.
- `x4-mod-runner` joins the contract gate and the lockstep release (ADR 0002 item 5, ADR 0004). `contract/runner/`
  snapshots its CLI (commands, flags, exit codes), the `--json` run summary schema, the game lock protocol, the
  harness interface (extension id, MD script and cue names), the `tests.xml` XSD and the log grammar; a removed
  command or flag, a renamed cue or a dropped log line form is breaking. `npm run release` sets its version and
  its exact dependency on core, and `release.yml` publishes it after `x4-modkit`, beside `x4-mod-mcp`.
- `x4.env` keys for `x4-mod-runner`: `X4_EXE`, `X4_PROFILE_ROOT`, `X4_TEST_PROFILE_ID`, `X4_RUN_ARCHIVE`,
  `X4_GAME_LOCK_WAIT`, `X4_GAME_LOCK_STALE`, `X4_GAME_LOCK_POLL` and `X4_GAME_LOCK_BUDGET`. `resolveConfig`
  resolves them with the usual precedence into `ResolvedConfig.runnerKeys` (explicit values via
  `ResolveConfigOptions.runnerArgs`), and never defaults them: the runner does. New exports
  `RUNNER_CONFIG_KEYS` and `RunnerConfigKey`. The `x4.env` JSON Schema and `x4.env.example` describe them,
  and the `config` tool reports those that are set under `keys`; an unset one is never `missing`.
- `x4-mod-mcp` sends MCP server instructions on initialize: use its tools instead of grepping game files or
  searching the web, in the order `config` → `stack` → lookups (`get_merged_file`, `find_id`, `schema`,
  `list_files`) → checks (`check_patches`, `check_references`, `read_log`).
- `IdKind.ignoreCase`: the kind's ids match without case. Set on `macro` only, the one kind the base game
  references in another case (8.00 + DLC: 689 references such as md/'s `cluster_23_macro` for
  `Cluster_23_macro`; no other kind has any).
- A fourth check, `game-tests`: `checkGameTests(opts)` reads a debug log (`path`, else `X4_LOG`) and
  `judgeGameTests(lines, { marker })` judges the harness log grammar purely. A `FAIL` (or any result other
  than `PASS` and `SKIP`) is `unallowed`; `PASS` and `SKIP` are `info`; `run info` and `test <id>: info`
  lines are `info` (`why` `run-info`, `test-info`). A test that started and never reported, a missing
  `run start` or `run end`, and fewer test results than `run start` announced are `unallowed`. Test results
  are not allowlistable. `inGameRunPassed({ log, gameTests, partial })` is the in-game run pass rule: both
  checks pass and the run is not a partial run.
- Open-enum values: `CheckReport.check` `game-tests`; `Finding.subject.kind` `test`
  (`{ kind: "test", id, result?, detail, line? }`) and `run` (`{ kind: "run", problem?, detail, line? }`,
  `problem` one of `no-run-start`, `no-run-end`, `missing-results`); `Finding.why` `run-info` and
  `test-info`. `formatReport` renders them.

### Fixed

- `x4-modkit/testing`: disposing a `fakeInstall` retries removing its folder, so a game exe still locked on Windows
  just after its process exits no longer fails the test with `EBUSY`.
- Macro ids resolve without case in `findId`, `buildIdIndex` and `checkReferences`: in the index entry, its
  file and references. Dozens of base-game cluster and sector macro references no longer dangle.

## [1.0.0] - 2026-12-04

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
- The merge evaluates simple `sel`/`if` paths on its own fast path (absolute child paths and a leading
  `//name` through a tag index; `[@a]`, `[@a='v']`, `[n]`, `and`; trailing `/@x` or `/text()`) and hands
  everything else to npm `xpath`, which now sorts node-sets by lazily assigned float gap labels instead of
  walking the tree. Results are unchanged; the fast path is diff-tested against the fallback on the fixture
  corpus.
- Reading through a stack checks each catalog and lists each loose folder once per `resolveStack`, not once
  per file read (a stat or `readdir` per read dominated a full merge on a WSL-mounted install). A new stack
  still sees changed files.
- `npm run bench [-- <top>]` reports merge timings on the real install (`X4_PATH`) against the speed target
  (full merge ≤ 15 s, any file ≤ 2 s, p90 ≤ 50 ms, cold), with fast-path coverage. It never fails.
- An `if` or `sel` giving a number, string or boolean (`count(…)`, `… = 2`) no longer crashes the merge under
  plain Node with `Right-hand side of 'instanceof' is not an object` (only Vitest's module interop hid it).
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
- Diff lint: `MergedFile.lints` lists `DiffLint`s for every diff at the path, beside its outcomes and never
  changing the merge. A relative `if` (one with a path from the context node, such as `cues` or `not(cues)`) is
  `relative-if` and still evaluates as the game does. When the base game ships `libraries/diff.xsd`, diffs are
  checked against it: `xsd-unknown-element`, `xsd-unknown-attribute`, `xsd-missing-attribute`,
  `xsd-invalid-value` (a `sel`/`if` off the path grammar, a `pos` outside the enumeration, a non-boolean
  `silent`), `xsd-too-many-children` (a `replace` with several elements) and `xsd-text`. XSD patterns are
  translated from `diff.xsd`'s nested internal DTD entities (`\i`/`\c` name classes, anchored). Types
  `DiffLint`, `DiffLintKind` (open enum).
- `schema(stack, { file, sel })` with a game path the stack has evaluates any XPath `sel` on the merged file and
  answers at the selected element's path (an attribute or text node answers for its element); with a file kind
  it still reads absolute element steps. New error codes `schema-sel-no-match` `{ file, sel }` and
  `schema-ambiguous-sel` `{ file, sel, paths }`; `schema-unsupported-sel` now covers XPath that doesn't parse or
  gives no node-set, a `sel` selecting the document, and unsupported steps against a file kind.
- Allowlist entries take an optional `when` (type `AllowlistWhen`): `version`, a game-version range against
  `version.dat` (`>=7.60 <9.00`, `<=7.60 || >=8.00`; versions dotted or plain like `800`), `layers` that must
  all be in the run's stack, and `labels` that must all be among the caller's `labels`. An entry outside its
  `when` is inactive in that run: it allows nothing there. `loadAllowlist` rejects a range that doesn't parse.
- `judgeOutcomes` honours `when` per run and labels; an op entry is stale only when it allowed nothing in every
  run where it was active, and `entries.inactive` lists entries active in no run. `PatchRun.lints` are judged
  as findings of a new subject kind `{ kind: "lint", lint }`: a `relative-if` in a judged layer is
  `unallowed`, other lints are `info` with `why: "lint"`, other layers' lints `not-judged-layer`; no entry ever
  allows a lint.
- `checkPatches` takes `orders: "default" | "all"` (with `all`, every order `allowedOrders` gives, run ids
  `default`, `order-2`…) and `stack` as one stack or several judged together (type `CheckStackOptions`; run ids
  `stack-1`, `stack-1.order-2`…; the report's `stack` is the first), e.g. an optional dependency `disabled` vs
  the full stack. It judges each merge's diff lints. The `check_patches` tool takes `orders`.
- `mergedFile` follows the rest of the merge rules. Rule 3: a non-diff file at an existing path appends its
  root children under the lower root, and a definition whose id is already defined (macro, component, ware,
  faction, loadout, job) gives a `shadowed` outcome (`op: "append"`, `definition: { kind, id, winner }`);
  verified for `aiscripts/`, `assets/` macros and id-keyed libraries, inferred elsewhere (`3-inferred-path`).
  Rule 5: `subst_` files replace the file at their game path whole, from the game root, before every
  extension's contributions; with `preferLooseFiles` the owner's loose file beats them. Rule 6: unread files
  give `unread` outcomes (`op: "file"`). A file at `extensions/<folder>/<rel>` patches that extension's own
  file, keyed by folder name, and `mergedFile(stack, "extensions/<folder>/<rel>")` merges that file alone.
  Non-XML paths are not parsed. New rule rows: `5`, `5-loose`, `subst-last-wins`, `6`, `ext-folder`,
  `ext-diff-file`, `ext-multi-copy`, `non-xml`.
- `listFiles(stack, glob, { limit?, cursor? })` lists the game paths matching a glob with every contributing
  file (layer, source, path) in merge order and the rule each used, and `x4-mod-mcp` `list_files` pages it
  (`limit` default 50, `cursor`, `nextCursor`).
- Id index: `ID_KINDS`, the id-kind table held as data (macro, component, ware, faction, loadout, job,
  `md-script`, `md-cue` keyed `Script.Cue`, aiscript), each row with its definition location, reference shapes
  (attribute names, list attributes, expression prefixes), "not a reference" keywords (faction `player`,
  `ownerless`), status and evidence. `buildIdIndex(stack, { kinds?, scope? })` reads definitions and references
  from merged files (layer from provenance; default scope `md`, `aiscripts`, `libraries`, `index`, `maps`
  opt-in), cached per stack. Macros and components resolve through the merged `index/macros.xml` and
  `index/components.xml` (inferred): exact entry beats glob, the catch-all `*` counts only if its file defines
  the id, and an entry whose file is missing or lacks the id is a `broken` definition. `findId(stack, id,
  { kind?, scope? })` returns per kind the winner, shadowed duplicates and references (`via: attribute |
  expression`), with up to 5 near matches on a miss. New error code `id-unknown-kind { kind, kinds }`.
  `x4-mod-mcp` `find_id` pages references (`limit` default 50, `cursor`, `nextCursor`, `invalid-cursor`).
- `checkPatches` judges dead content. A `shadowed` copy in a judged layer is `unallowed` when it differs
  canonically from the winner (attribute order, whitespace between elements and comments ignored,
  descendants compared) and `info` with `why: "identical"` otherwise. `ShadowedDefinition` gains
  `identical`. Covered: macro, component, ware, faction, loadout, job, aiscript (an aiscript file at an
  existing path with the same `name` as the lower root; its children still append) and text (the earlier of
  two writes in a judged layer loses; overriding a lower layer's text is no finding). MD is left out.
  `checkPatches` now also merges a judged layer's non-diff definition files and unread files, and reads its
  text. `unread` in a judged layer is always `unallowed`, never allowlistable.
- Allowlist `def: { layer, kind, id }` entries allow a differing shadowed definition (text ids `{page,t}`,
  spaces ignored); one that allows nothing where it is active is stale. Type `DefMatcher`.
- Text id kind (`ID_KINDS` row `text`, `DefinitionSpec.perLanguage`): ids `{page,t}`, defined per language
  by merge rule 4 (last write wins; earlier writes are its shadowed copies). `buildIdIndex` takes
  `languages` (default: every language a layer ships, plus `044` for a neutral `t/0001.xml`) and exposes
  `IdIndex.languages`; `definitions(kind, id, language?)` and `ids(kind, language?)`. `findId` returns one
  text group per language (`IdKindMatch.language`) and accepts `{1001, 2}`. `t` joins the default scope.
  Counted text references: literal `{p,t}` in attribute values and element text, fully literal
  `readtext.{p}.{t}`, literal `page=` + `line=` on one element, and refs nested in text entries (`{,N}`,
  spaces allowed) owned by the layer that provided the entry. Skipped silently: `line=` without `page=`,
  variable forms, malformed tokens, XML comments, `comment=` attributes and `(…)` author comments in text
  entries (inferred). `Reference.attribute` is now optional (absent for element and entry text), `via` gains
  `text`, and `Reference.language`/`Definition.language` are new. `textId`, `parseTextId` exported.
  `find_id` takes `languages`. `checkReferences` reads text definitions per language from the index (built in
  its `languages` only) and judges a nested text ref in its own language only.
- `checkReferences(opts)` is the reference check: it builds the id index in every run (stack and, with
  `orders: "all"`, every allowed order) and judges each reference that nothing in the stack defines, built on
  the pure `judgeReferences(runs, allowlist, { judge, labels, languages })` (`languages` default `["044"]`).
  A dangling reference in a judged layer (by provenance, so a reference a diff adds to a base file is the
  diff's layer) is `unallowed` unless allowed, elsewhere `info` (`not-judged-layer`). A reference to a broken
  definition dangles; references built from variables are skipped. A per-language kind (text) gives one
  finding naming the judged languages it dangles in. `nothing-to-check` when no judged layer holds a
  reference. New subject kind `{ kind: "reference", reference, idKind, languages? }`; types `ReferenceRun`,
  `ResolvedReference`, `JudgeReferencesOptions`, `CheckReferencesOptions`.
- Allowlist `ref: { layer, kind, id }` entries allow every dangling reference to that id from that layer, in
  every language for text (spaces in a text id ignored); one that allows nothing where it is active is
  stale. Type `RefMatcher`.
- `x4-mod-mcp` `check_references` runs `checkReferences` with the same `stack`, `judge`, `labels`, `orders`,
  `allowlist` and paging (`limit`, `cursor`) arguments as `check_patches`, plus `languages`.
- `x4-mod-mcp` keeps an in-memory cache for the life of the process: resolved stacks, merged files (with their
  serialized XML) and schema answers, plus what core caches per stack object (catalog indexes, folder
  listings, id indexes, XSDs). It is keyed by `stackFingerprint(stack)` (each source's path, size and mtime,
  `version.dat` and every installed `content.xml`), re-checked on every call, so editing one mod's file
  re-resolves only that stack. On WSL with the install on a Windows drive (under the automount root), where
  each stat crosses drvfs, a fingerprint is trusted for 1 s (timed by `createServer({ now })`), so an edit
  there is seen once that window has passed (#77). `stackFingerprint` runs all its stats at once.
  LRU-capped (`createServer({ cache: { stacks, results } })`, defaults 8 and 32).
  Nothing is written to disk. The check tools still resolve their own stacks.
- Catalog `.dat` files stay open between reads (one handle per catalog source; idle ones close after 10 s).
  `closeCatalogs(under?)` closes them at once; `fakeInstall` and the MCP server's `close()` call it, so a
  folder can be removed on Windows. XSDs (`schema`, the `diff.xsd` lint) are parsed once per stack.
- An empty catalog entry with an all-zero MD5 (as the base game ships them) reads as empty instead of throwing
  `install-md5-mismatch`.
- Contract gate (ADR 0002) under `contract/`: a `tools/list` snapshot, api-extractor reports for `x4-modkit`,
  `x4-modkit/testing` and `x4-mod-mcp`, and the published JSON Schemas. `npm run contract` fails on stale
  lockfiles and classifies each change since the last release tag as breaking, additive or cosmetic, by
  direction (inputs may only accept more, outputs may only return less; widening an `x-open-enum` is additive).
  A breaking change needs `### Breaking` under `## Unreleased`. `npm run contract:update` refreshes the
  lockfiles; `npm run contract:replay` runs the last release tag's behavioural contract tests
  (`contract/tests/`) against the current code. CI runs both.
- `npm run release` works out the bump from `## Unreleased` (Breaking → major, Added → minor, else patch; the
  first release is 1.0.0), sets every version, the internal dependency, the plugin version, the `.mcp.json` pin
  and the marketplace `ref`, cuts the changelog, commits and tags. `release.yml` verifies and publishes both
  packages on the tag via npm trusted publishing with provenance. See `docs/releasing.md`.
- The marketplace entry fetches the plugin folder at the release tag (`git-subdir` source with `ref`), not
  `main`'s.
- Published schemas `x4-modkit/schemas/x4-env.schema.json` (keys and `x-precedence`) and
  `modkit-error.schema.json` (a tool error's `structuredContent`). `MODKIT_ERROR_CODES` and `OP_OUTCOME_KINDS`
  list the values of those open enums known to this version. `MERGE_RULES` and `ID_KINDS` are typed as plain
  rows (`readonly MergeRule[]`, `readonly IdKind[]`), so editing a row's summary or evidence is not a type change.
- Every open enum in the published schemas and MCP output schemas is marked `x-open-enum`: error and
  `reason` codes, id kinds (in findings, `get_merged_file` and `find_id`), and `get_merged_file`'s outcome
  kinds and `outcomeCounts` keys.
- README (install through npm, the plugin marketplace or `npx -y x4-mod-mcp`) and `docs/repo-mapping.md`
  (the four mod repos' tools mapped to core, with the tests that cover each).
- Structural coverage test (`packages/core/test/coverage.test.ts`): every merge rule, op kind, op-outcome kind,
  id kind and in-game experiment (#14, #24, #29, #35) must have a named fixture case, and every rule and id
  kind must point at evidence that exists. New fixture cases for L5, M2, A0, C, and the component, loadout
  and job id kinds.
- Regression harvest (`packages/core/test/harvest.test.ts`): real bugs from the headhunter, bounty-hunter,
  pirates and ship-builder repos as minimal fixture cases named `// from <repo>#<n>`, including every
  selector form ship-builder's patcher rejected as a must-pass case.
- Within one extension, the copy from its top source is now merged first and wins (#14 L5): the packed copy
  by default, the loose one with `preferLooseFiles`. A file at `extensions/<folder>/<rel>` patches that copy.
- Text for another extension (`extensions/<folder>/t/…`) is unread (rule 6): the game reads each
  extension's text only from its own `t/` (x4-headhunter-swi-patch#42).
- A diff in an extension's own `md/` at a path the base game doesn't ship no longer patches another
  extension's file there: its ops are `orphan`s, as the game loads it as a script of its own and ignores its
  `diff` root (x4-swi-bounty-hunter#26, #63). Patching that file takes `extensions/<folder>/md/…`. New
  verified rule `md-own-diff`.
- Both packages and the plugin are MIT-licensed (`LICENSE` at the root and in each package, `license` set in
  each manifest), and each package ships its own README.
- `x4-modkit/zod` exports `openEnum(known)`: a zod string marked `x-open-enum`, the helper behind core's
  published schemas and the MCP output schemas (#68). `zod` is an optional peer dependency of `x4-modkit`;
  only this entry imports it.
- The MCP `check_patches` and `check_references` tools take `stack` as one stack or an array of them judged
  together, as core's `checkPatches` and `checkReferences` do: an allowlist entry is stale only if it matched
  nothing in any of them (e.g. SWI `disabled` and the full stack at once) (#67).
- The contract checker reads a schema widened into an `anyOf` that still holds it as a branch added: additive
  for an input, breaking for an output.

### Changed

- `x4-modkit`'s runtime dependencies are now only `saxes` and `xpath`: the published JSON Schemas are
  generated at dev time (zod is a devDependency) and `ALLOWLIST_SCHEMA`, `CHECK_REPORT_SCHEMA` and
  `LOG_CHECK_REPORT_SCHEMA` are read from the shipped `schemas/` files. `loadAllowlist` validates with a
  hand-written checker; problem messages are reworded.
- `JudgeOptions` is renamed `JudgeOutcomesOptions`, after `judgeOutcomes`.
- `PatchStackOptions` is gone: `checkPatches`, `checkReferences` and `checkLog` all take `CheckStackOptions`.
- `checkPatches`, `checkReferences` and `checkLog` take `resolveStack` (a `StackResolver`), so a long-lived
  caller can reuse stacks. The MCP `check_patches`, `check_references` and `read_log` tools now resolve their
  stacks through the server's cache, and `list_files` and `find_id` results are memoized per stack.
- `read_log` pages the file-read trace with the findings: each page holds up to `limit` of each.
- Vanilla's own copies of a path now merge top source first, as an extension's do (#14 L5): the
  highest-numbered catalog first, the loose file first with `preferLooseFiles`. New inferred rule
  `vanilla-top-first`.
- When an extension ships a path in more than one of its `ext_NN` catalogs (its own file, or one at
  `extensions/<folder>/<rel>`), only the highest-numbered catalog's copy contributes. The lower ones are listed as
  contributions under the new verified rule `catalog-overlay` and never read. Before, every copy contributed
  (#65 C2). Vanilla's `NN` catalogs follow the same rule under the new inferred `vanilla-catalog-overlay` (#65 C1
  can't tell it from append). A layer's loose and packed copies still both contribute: `vanilla-top-first` and
  `ext-multi-copy` now cover only that case.
- Rule `relative-sel` is now verified in game (#65 R): a relative `sel` matches nothing, whatever its form.
- With `orders: "all"`, a check that found more allowed orders than it judges (100 per stack) says so:
  `CheckReport.ordersTruncated: true`, and a line in `formatReport`.
- A file that isn't well-formed no longer stops whole-stack operations (real installs ship some, e.g. SWI's
  `deathstar_01.xml`): `listFiles` lists its path with `unparsed` (type `UnparsedFile`) and no contributions;
  the id index skips it and lists it in `IdIndex.unparsed` and `FindIdResult.unparsed` (a macro or component
  whose file it is is `broken: "unparsed-file"`); `checkReferences` skips it unless it is in a judged layer,
  where the check is `not-checked` with `install-xml-parse`. That error's details gain `layer`. The
  `list_files` and `find_id` tools report it too.
- `content.xml` is parsed as XML (saxes) instead of read by regex. A malformed one fails only a stack that
  needs that layer, with `install-xml-parse` (`gamePath: "content.xml"`); other stacks skip it.
- `buildIdIndex` returns plain JSON: `IdIndex.definitions` lists every definition of the indexed kinds
  eagerly (by kind, language, id; winner first) in place of the async `definitions()` and `ids()` methods.
- The `schema` tool answers a `sel` through the merged file of the default stack (`X4_MOD_PATH`'s mod on top,
  else vanilla), so a sel can select what the mod adds; XSDs still come from vanilla. A query with both or
  neither of `path` and `sel` is the new error `schema-invalid-query` `{ given }`, from `schema()` and the tool.

### Fixed

- `readCatalogEntry` called without a `.dat` handle now waits for the read to finish before it closes the
  file it opened (#71).
