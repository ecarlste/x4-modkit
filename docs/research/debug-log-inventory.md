# Debug-log and known-harmless inventory

Research for [#5](https://github.com/ecarlste/x4-modkit/issues/5), on the map [#1](https://github.com/ecarlste/x4-modkit/issues/1). It feeds #9 (allowlist model) and #12 (MCP surface).

**Question:** how do the four repos read the X4 debug log today, and what does a known-harmless entry need to say?

**Sources:** the code in the four source repos (main checkouts, 2026-12-01), plus the real `debuglog.txt` files in the X4 profiles folder those repos' configs point at (`DEFAULT_PROFILE_ROOT` in headhunter `tools/offline-check/paths.mjs`). The line shapes quoted below are anonymised, with times replaced by `T`, numbers by `N` and long paths shortened. No log content is copied in. Paths are relative to each repo.

## Short answer

- Three repos read the debug log, in three different ways. ship-builder doesn't read it at all.
  - **headhunter** has a regex filter for error lines, with a JSON known-harmless list.
  - **bounty-hunter** has a schema-checked JSON event stream (`[swibh] {json}`), and its PowerShell runner has a substring error filter.
  - **pirates** has a substring error/warning filter, an exact-text allowlist for each session, and per-test trace splitting.
- All three use the same rule for which extension a line belongs to. X4 doesn't tag lines with an extension, so a line belongs to an extension when its text **contains one of that extension's names**: the folder or content id, the MD cue namespace, the AI script name, or a log marker. Each repo keeps its own list of those names.
- All three scope a run the same way: **one log file is one launch.** The game is started with `-logfile debuglog.txt`, which X4 rewrites at each launch. The runners also move the old log aside first. Inside a launch, the run is narrowed by a marker line (`RUN START`, `engagement: begins at t …`) or by the game time stamp. Nothing scopes by wall-clock time.
- All three repos treat the `File I/O: Failed to verify the file signature … (error: N)` lines as noise, and all three drop the `* Expression:` / `* Action:` lines that follow an error.
- Only headhunter's harmless entries carry a reason. Its entry `{match, line, where, why}` is the richest model, and the one to start from for #9. pirates' entry is a bare exact string tied to one test session.

## Log line format (as seen in real logs)

From five real logs across four profiles (sizes from 76 KB to 10 MB):

- **Header:** the first line is `Logfile started, time <Day Mon DD hh:mm:ss YYYY>`, with **no channel prefix**. It is the only wall-clock time in the file. The headhunter fixtures write it as `[General] 0.00 Logfile started, …`, which doesn't match the real line. That is harmless there, since no reader looks at the header.
- **Every other line** is `[<channel>] <seconds> <text>`. `<seconds>` is a decimal game-time stamp. Channel tags are padded inside the brackets, for example `[FileIO ]` and `[Init   ]`. The channels seen are `FileIO`, `Economy_Verbose`, `Scripts`, `General`, `=ERROR=`, `Init` and `Savegame`. In the biggest log, about 90% of lines are `[FileIO ]`.
- **Continuation lines:** an MD or AI error is followed by lines starting with `* `, such as `* Expression: $X` and `* Action: <create_order>, line N`. They have no channel and no time stamp. The pirates runner and the bounty-hunter runner skip them, because they can quote the marker. headhunter prints them under a `FAIL`.
- **`debug_text` from MD:** `[Scripts] T *** Context:md.<Script>.<Cue>[<inst:hex>]: <text>`. From AI scripts it is `[Scripts] T *** aicontext<order.x.y,0xN>: <text>`.
- **Error shapes on `[=ERROR=]`:**
  - MD error: `Error in MD cue md.<Script>.<Cue>[<inst:hex>]: <message>`
  - AI script error: `Error in AI script <name> on entity 0x<hex>: <message>`
  - Patch error: `No matching node for path '<xpath>' in patch file 'extensions\<folder>\<path>'. Skipping node.`
  - Parse warning: `extensions\<folder>\md\<file>.xml(<line>): Warning while parsing expression: …`
  - Plus free-text engine messages that name no extension (`CheckGzipHeader() …`, `Ware <x> in sector <y> … integer overflow`, `WARNING: cutscene file '…' has no presentation!`).
- **Signature lines:** `[FileIO ] T File I/O: Failed to verify the file signature for file '.\<path>' (error: 14)`. There is one line for each loose file read, in read order. `error: 14` covers almost all of them (54k of 55k in one log). `error: 13` also shows up, for some base-game, `ui\addons`, DLC and SWI files. No repo tells 13 and 14 apart. Lines longer than the console width also appear cut short in the file.

## Per repo

### headhunter: `tools/log-reader/cli.mjs` + `known-harmless.json`

- **Input:** a path, or by default `<X4_PROFILE_ROOT>/90000401/debuglog.txt` (`tools/offline-check/paths.mjs`, `playLogPath`). The whole file is read and split on `\r?\n`.
- **Scope:** the whole file. `tools/play/play.sh` launches with `-debug all -logfile debuglog.txt -scriptlogfiles -personalfolderid 90000401`, so one file is one play session. Nothing narrows it further.
- **Belongs to us:** `/headhunter|hh_swi_patch|hh_swi_checks/i` anywhere in the line. That covers the upstream mod's script names (`HeadHunter*`), its folder (`chillheadhunter`), the patch and the helper (`HH_SWI_Checks`).
- **Is an error:** the line starts with `[=ERROR=]` or contains `Error in MD cue`. Signature lines are left out by that rule, not by an explicit filter (the comment says why). Warnings aren't counted.
- **Output:** each `[hh-swi-check]` marker line in order with its line number, then each error that is ours: `harmless N: …` (its `why` printed once per entry) or `FAIL N: …` followed by its `* ` lines, then `N failing`. Exit codes: 0 clean, 1 if any FAIL, 2 if the log can't be read.
- **Known-harmless entry** (6 entries today), documented in `docs/verification.md`, "Known-harmless list":
  - `match`: a JS regex tested against the error line, with `$`-anchored suffixes, optional `(<inst:[0-9a-f]+>)?`, and alternations for related messages.
  - `line`: the line as seen, written for people, including its `* Expression:` detail.
  - `where`: the file and line of the code that logs it (`md/headhuntermd.xml:420`), and which mod owns that code.
  - `why`: why it's harmless (what still happens afterwards), when and in which run it was seen, and an exit condition when it's a known bug ("Not fixed yet: #36 (take this entry out when it is)").
  - Rule in the docs: "A line joins the list only with a `why` saying why it's harmless."
  - Kinds in practice: upstream-mod bugs that the patch doesn't touch (null map label, `WatcherExpire` on a ship with no pilot); SWI data gaps (no shield recharge delay, no weapon the mod fits); and vanilla AI code run under the mod's order (`$debugchance`).

### bounty-hunter: `tools/log/*`, `tools/hunt-log/*`, `tools/run-game-tests.ps1`

- **Structured events** (`tools/log/schema.ts`, `parse.ts`, ADR 0001): the mod writes `[swibh] {"v":1,"type":…,"t":<player.age>,"hunt"?:…,"data":{…}}` through a generated MD library (`md.ts` → `extension/swibh/md/swibh_log.xml`). The parser finds the marker **anywhere** in a line, so X4's prefix doesn't matter. It validates each line against the schema for its `v`. A line that is cut short or doesn't match becomes a `LineError` with its line number, and reading goes on.
- **Reloads inside one log:** `session.start` is written at every new game and load, with a save marker. Any other event whose JSON matches an earlier line exactly is treated as a replay and dropped. A step played again after a reload gets a new `t`, so it isn't dropped, and extractors (`hunt-log/hunts.ts`) group by save marker to sort that out.
- **Scope:**
  - `tools/log/game-check.ts` narrows to one test by game time. It finds `[swibh-test] INFO engagement: begins at t <x>` and ignores engagements with `t < x`.
  - `tools/hunt-log.ts` reads a whole log. It keeps a SHA-256 of each log it has read (`data/hunts-read.txt`), so reading the same log again does nothing, and it carries open hunts over in `hunts-open.jsonl`. The comment says why: "X4 rewrites debuglog.txt at each launch".
  - `trial-log.ts` reads `[swibh-trial]` lines the same way, from a whole file.
  - `playtest-log.ts --since <game time>` reads the **save's logbook**, not the debug log.
- **Error filter** (`run-game-tests.ps1`, `Read-GameTestLog`):
  - Skip `* ` lines.
  - An error is a line that matches `(?i)swibh` and `(?i)error`, and matches neither `[swibh-test]` nor `(?i)signature`. The `signature` exclusion is the "unsigned file" filter. Warnings aren't counted.
  - Lines naming `CapRewardBasedOnMissionTarget` that match `error` (and their `* ` lines) go into a separate `CapErrors` bucket. They are "T01's data, not harness bugs": shown in the report, never failing the run.
  - `Get-T01…` also counts errors naming `kuertee_emergent_missions` as patch errors.
- **Run scope:** the runner moves the old log to `debuglog.previous.txt` before launch ("A stale log would report the previous run"), so the file holds exactly one run. It then reads markers: `RUN START <n>` … `PASS|FAIL <name>` … `DONE`, plus `INFO`, `VERDICT` and `HOOK`. Afterwards it copies the log to `tests/game/debuglog.txt`, which is gitignored.
- **Known-harmless:** there is no list. The only known-harmless handling is the `signature` exclusion and the `CapErrors` bucket, which is hard-coded.
- ADR 0002, "wall-clock stamp on log events" (accepted 2026-11-02), adds `"wall"` to the envelope. Neither `schema.ts` nor the generated `swibh_log.xml` on main has it yet, and `parseLine` would reject the field as "not in the schema".

### pirates: `tools/run-game-tests.ps1` + `tools/summarize-game-runs.ts`

- **Error filter** (`Read-GameTestLog`):
  - Skip `* ` lines.
  - An error is a line that matches `(?i)apirateslife` and `(?i)error|warning` (**warnings count here**), and matches neither `[apirateslife-test]` nor `(?i)signature`. The comment calls these "the harmless 'unsigned file' warnings every mod gets".
  - The result is a `clean_log` check reported like a test.
- **Signature lines used as data:** the same `FileIO` lines feed two more runner checks.
  - `FirstRead` records the first line number at which each `extensions\<mod or SWI folder>\<path>` was read, with `.sig` stripped. `load_order_after_swi` passes when every file both SWI and the mod provide was read from SWI first.
  - `Extensions` collects every `extensions\<folder>\` seen. A check fails when files were read from any extension other than the Egosoft DLCs, SWI and the mod.

  So the "noise" lines are the only record in the log of load order and of which extensions are active.
- **Known-harmless (allowlist)** (`Get-ReleaseSessions`, `Remove-AllowedErrors`):
  - Each release session has an `AllowedErrors` list of **exact** strings. They are compared case-sensitively to the error line after its `[channel] <time> ` prefix is stripped.
  - Example: session 3 (a save from the mod loaded without the mod) allows two `Error importing AI order …` / `Error on AI director import …` lines.
  - The reason lives only in a code comment above the list. Allowed lines move to `Allowed` and are counted in the check's detail, not dropped silently.
- **Run scope:**
  - The old log is moved to `debuglog.previous.txt` at each launch. Release sessions keep each session's log as `debuglog.release-<n>.txt`.
  - `Split-GameTestRuns` keeps only `[apirateslife]`, `[apirateslife-test]` and `[DEBUG-…]` lines after `RUN START`. It cuts them into one run per `PASS|FAIL <name>`, stops at `DONE`, and puts anything left over into an `unfinished` run. Each run goes to `tests/game/runs/<test>-<n>.log`.
- **`summarize-game-runs.ts`** (`summarize-game-runs/summary.ts`) reads those per-test traces, not the raw debug log.
  - It parses the game-time stamp with `/^\[[^\]]*\]\s+([\d.]+)\s/`.
  - It skips `[DEBUG-` probe lines.
  - It counts lines only after the operation's `[apirateslife] capture: started on …` line, or lines that are the test's own `trace:` lines. That is a second, finer scope by game time inside one run.
- `check-debug-tags.ts` is a source check that no `[DEBUG-<id>]` probe tag is left in shipped or test files. It doesn't read logs.

### ship-builder

It doesn't read the debug log. A search of the repo for `debuglog` or `logfile` finds nothing.

## Comparison

| | headhunter | bounty-hunter | pirates |
|---|---|---|---|
| Language | Node (`.mjs`) | Node (`.ts`) + PowerShell | PowerShell + Node (`.ts`) |
| What counts as "ours" | regex of mod, patch and helper names | `swibh` substring | `apirateslife` substring |
| What counts as a problem | `[=ERROR=]` or `Error in MD cue` | `error` | `error` or `warning` |
| Signature lines | not errors by definition | `-notmatch signature` | `-notmatch signature`, also read as load-order data |
| `* ` continuation lines | printed under a FAIL | skipped (cap bucket aside) | skipped |
| Run scope | the whole file (one launch) | whole file; `RUN START…DONE`; game time `t ≥ begins` | whole file; per-test split by PASS/FAIL; game time after the operation starts |
| Reload in one log | not handled | `session.start` + dropping duplicate JSON | not handled |
| Known-harmless | JSON `{match (regex), line, where, why}` | none (hard-coded cap bucket) | exact strings for each session, reason only in a comment |
| Marker convention | `[hh-swi-check] …` | `[swibh] {json}`, `[swibh-test] VERB …`, `[swibh-trial]` | `[apirateslife] …`, `[apirateslife-test] VERB …`, `[DEBUG-<id>]` |

## What a known-harmless entry needs to say

This merges what each repo needed in practice and lists the gaps that showed up.

1. **Match:** a regex against the line's text **with the `[channel] <time> ` prefix removed**. pirates already strips it; headhunter's regexes avoid it by not anchoring at `^`. A regex is needed for `<inst:hex>`, `0x<entity>` and per-spawn variety, and it should be anchored (`$`) so new text added to the same cue isn't hidden.
2. **Owner:** which layer the code that logs it belongs to (upstream mod, SWI, vanilla, ours). All of headhunter's entries are about code outside the patch, and pirates' are about the mod being missing.
3. **Where:** the source file and line that logs it.
4. **Why:** what still works afterwards. This is required; headhunter's docs make it a rule.
5. **Evidence:** when and in which run it was seen.
6. **Exit condition:** an issue link and "remove when fixed". Three of headhunter's six entries have one.
7. **Scope**, missing in headhunter: when the entry applies. pirates needs it per session ("only when a save from the mod is loaded without the mod"), so it would be a run or session tag.
8. **Kind of outcome**, not just "harmless": bounty-hunter's `CapErrors` are *expected and kept as data*, not hidden. That calls for a category (`harmless` | `expected-data`) instead of a boolean.
9. A single readable `line` example for people, and the `* ` continuation lines it comes with, since the regex only sees the head line.

## Things for core / the MCP surface

- **Parse into records, not lines:** `{lineNo, channel, t, text, continuation[]}`. The header line is the exception: it has no channel and holds the only wall-clock time.
- **Attribution needs a per-layer list of names**, because X4 doesn't tag lines. Possible names are the folder or content id, the MD script names, the AI script names, the log markers, and patch file paths (`extensions\<folder>\…`). Core could build most of that list from the layer stack itself (the MD cue names and aiscript names in each layer's files) instead of keeping a hand-written regex.
- **Keep the signature lines.** They are the only record of read order and active extensions (pirates' `load_order_after_swi`). Filter them from *errors*, but offer them as a file-read trace.
- **Scope:** a launch (the whole file, or a kept copy), then marker-delimited runs, then a game-time window. Reloads inside one launch need a session marker; only bounty-hunter has one.
- **Warnings:** the repos disagree on whether warnings count (only pirates counts them). The allowlist or report format needs a severity setting.
