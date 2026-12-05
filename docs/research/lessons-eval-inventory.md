# Lessons and eval-case inventory

Research for [#122](https://github.com/ecarlste/x4-modkit/issues/122) (map [#118](https://github.com/ecarlste/x4-modkit/issues/118)). Facts only: what X4 lessons the four sibling repos have written down, which skill each belongs to, the run or bug it came from, and whether it gives a task with an objectively checkable answer. No design decisions.

## Sources read

| Repo | Commit read | Files |
| --- | --- | --- |
| `x4-headhunter-swi-patch` (HH) | `main` at `cac3cbb`; branch `spec/42-self-test-runner` at `c2bd5fd` | `docs/agents/selftest-lessons.md`, `docs/agents/selftest-implementer.md` (branch only); `CODING_STANDARDS.md` and `docs/agents/building.md` (main and branch diff); `docs/adr/0001-in-game-rows-are-self-tested.md`; patch comments in `patch/hh_swi_patch/`; commit bodies of `fbe538b`, `765e398`, `fd25c4d`, `15a6c1a`, `3680078`, `d170ed5`, `ec21e60`, `1b26049`, `19ba4d6` |
| `x4-pirates-life-mod` (PL) | `main` at `1cde4b2` | `docs/research/aiscript-gotchas.md`, `docs/research/automated-game-testing.md` ("First runs in game"), `docs/research/spike-1-bailing-boarding.md` ("Extension loading"), `CODING_STANDARDS.md`, `docs/testing.md`, `docs/PROJECT.md`, `docs/environment.md`, `docs/specs/capture-settings.md`, `docs/specs/capture-operation.md`; bodies of all 28 `fix…` commits on `main` |
| `x4-swi-bounty-hunter` (BH) | `main` at `f8d00da` | `CLAUDE.md`, `CODING_STANDARDS.md`, `HANDOFF.md`, `tests/game/README.md`, `research/combat-hooks.md`, `research/hunt-logging-hooks.md`; commit `5adb825` |
| `x4-swi-ship-builder` (SB) | `main` at `5edfb1a` | `AGENTS.md`, `CODING_STANDARDS.md`, commit subjects. Its X4 lessons are diff-merge semantics (#27, #28, #29, #48), already harvested as x4-modkit fixtures; no MD, AI-script or self-test lessons |
| `x4-modkit` | `origin/main` at `24a51ec` | `packages/core/test/harvest.test.ts` (29 fixtures from repo bugs) |

Run names (HH): "showcase run N" and "universe run N" are HH self-test runs on `spec/42-self-test-runner`; "seen-to-fail build N" is a run on a build without a fix. PL "first runs" are the 2026-10-20 runs in `automated-game-testing.md`.

## How "checkable" is graded

- **yes**: a task whose answer can be graded from the agent's output alone (XML, an expression, a short answer) by a fixed rule, without running X4. Example: "write a self-resetting cue" → the cue has a `<delay>` after `<conditions>`.
- **in-game**: the lesson is real, but only a game run shows whether an answer is right (timing, AI behaviour, tuning).
- **no**: a process or judgement rule, or the lesson is unconfirmed or specific to one mod's internals.

"Enforced" names a sibling-repo check that already catches the mistake (useful as a grader, or as a sign the lesson is mechanical).

## x4-md-cues

| # | Lesson | Source | Checkable task idea | Checkable |
| --- | --- | --- | --- | --- |
| M1 | A cue that `reset_cue`s itself while its conditions still hold refires in the same frame and freezes X4; it needs a `<delay>` after `<conditions>` | HH showcase run 1 (selftest-lessons) | "Write a cue that re-arms itself each time X happens" → `<delay>` present after `<conditions>`. Enforced: HH `tools/selftest/repo.test.mjs` | yes |
| M2 | `reset_cue` misses events raised in its own frame; reset the listener seconds before the action. `set_owner`/`eject_npcs` raise events at once, `destroy_object` a frame later | HH showcase runs 6, 19+ | "Re-arm a listener, then `set_owner` the ship it watches" → reset precedes the action by a delay, not in the same actions | yes |
| M3 | `reset_cue` on a non-instantiated sub-cue of an instantiating cue is refused; a sub-cue that listens more than once is `instantiate="true"` | HH showcase run 10 (`BK_Died`) | "Inside an instantiated test cue, add a sub-cue that hears two kills" → sub-cue has `instantiate="true"` | yes |
| M4 | A sub-cue starts when its parent's conditions are met; its `<delay>` counts from the parent's activation, not from the parent's delay or actions | HH showcase run 10 (H7); PL first runs (`Begin` fired before `Run` set `$Tests`; the warp sub-cue); PL #216 (change reverted on a wrong belief, `docs/testing.md` "Cue timing") | "Run step B 1 s after step A, where A is in the parent after a 2 s delay" → B waits on A in conditions or has the longer delay | yes |
| M5 | A cue whose conditions are all non-event needs `checkinterval`, `checktime` or `onfail` ("Found non-event condition …, event condition required!") | HH showcase run 10 (`BP_Attack`) | "Write a cue that fires once hull < 50 %" → has `checkinterval`/`checktime`/`onfail`. Enforced: HH `npm run check` | yes |
| M6 | `@` can't be combined with `?` (`@$x?` refused at load); `?` alone tolerates a missing value | HH showcase run 14; HH `ec21e60` (#25) | "Test whether `$x` is missing" → no `@…?` form. Enforced: HH `repo.test.mjs` | yes |
| M7 | A property lookup on a unit value needs parentheses: `(($p.$reward)Cr).formatted` | HH showcase run 9 | "Format a reward in Cr" → whole unit expression wrapped. Enforced: HH `npm run check` | yes |
| M8 | A wreck still `.exists`; test life and death with `isoperational` | HH showcase run 9 (row 14) | "Wait until the ship is dead" → uses `isoperational`, not `exists` | yes |
| M9 | An order to a wreck, or to a ship with no pilot, is a script error | HH showcase run 10 (`Hold_Still` on H7's wreck) | "Order the ship to hold" → guarded by `isoperational` and a pilot check | yes |
| M10 | `readtext.{page}.{id}` on a missing id is a script error ("Property lookup failed"); with a literal id it's refused at load | HH showcase runs 10, 11 | Given a `t/` file, "read text X" → id exists in it | yes |
| M11 | Every property must exist for its datatype in 8.00 `libraries/scriptproperties.xml`; an unknown one reads as null with no error (`indexof` on a string) | PL #187 (`CODING_STANDARDS.md`) | "Check that string `$s` contains Y" → no list-only property on a string; graded against `scriptproperties.xml` | yes |
| M12 | MD reads 0 as null: compare values that can be 0 as `'%s'` text, or with `?` | PL #187 (`ReleaseLeftovers`) | "Tell a stored 0 from a missing value" → `'%s'` or `?` comparison | yes |
| M13 | Script variables can't be stored on a ship (`set_value name="$ship.$x"` fails); use a global table keyed by the object | PL first runs (capture-operation tests) | "Remember a per-ship counter" → global table keyed by ship, no `$ship.$x` | yes |
| M14 | A string table key needs a leading `$`: key by `'$' + $key`, not the bare string ("Invalid table key") | BH #19 runs 1 and 3 (`research/hunt-logging-hooks.md`); BH #23 (`research/combat-hooks.md`) | "Store records keyed by hunt id" → keys built as `'$' + …` | yes |
| M15 | An MD library called with `run_actions` needs `purpose="run_actions"` | BH #23 first run (no wing ever built) | "Write a library that returns X, call it" → `purpose="run_actions"` | yes |
| M16 | Inside a cue instance its own name refers to the instance; signal the static cue as `<cue>.static` | BH #23 | "From an instantiated cue, signal the static test cue" → `.static` | yes |
| M17 | `@`-guard lookups on a just-spawned ship (e.g. `.order.id` before it has an order) | BH #23 (`KeepTurn` aborted with "Property lookup failed") | "Read a new ship's order" → `@` guard | yes |
| M18 | `set_timewarp_factor` takes a time: `factor="6s"`, not `6` | PL first runs | "Turn SETA to 6×" → `factor="6s"` | yes |
| M19 | `event_object_attacked` fires only now and then; `event_object_hull_damaged`/`_shield_damaged` fire per hit | PL first runs; PL `docs/specs/capture-operation.md`; BH #23 (`combat_signals` counts) | "React to every hit on the target" → damaged events, not `attacked` | yes |
| M20 | `ware.list` is null in X4 8.00; find equipment mods with `get_ware_definition flags="equipmentmod"` | HH `fbe538b` (H1, #22) | "List all equipment mods on 8.00" → `get_ware_definition` | yes |
| M21 | `typename == 'Drone'` compares a display name, so it works in English only; use `isunit` | HH spec #18 bug fix 5 (#26, `15a6c1a`) | "Skip drones in this loop" → `isunit`, no `typename` string compare | yes |
| M22 | A guard placed in `<conditions>` that fails waits for the next event forever; put it in the actions (`do_if`) | HH bug fix 7 (#29, comment in `headhuntermd.xml`) | "Only thank when a representative exists" → `do_if` in actions, not a condition | yes |
| M23 | An `instantiate="true"` event cue stacks instances across events (payout thanks piled up); `instantiate="false"` fires once per event | HH bug fix 7 (#29, `3680078`) | Given the Speaky shape, "make the thanks play once per payout" → instantiate false | yes |
| M24 | `find_gravidar_contact` can find its own scanning object; pass `excluded` | HH #25 (`fd25c4d`, vanilla `cinematiccamera.xml` precedent) | "Count player ships near the target, target counted once" → `excluded="$target"` | yes |
| M25 | `(age + 5s) - age` can come out a hair over 5 s when `age + 5` crosses a power of two; compare with a tolerance | PL #181 (#173) | "Wait while the cooldown is SWI's short 5 s one" → comparison with tolerance | yes |
| M26 | Settings flags read a missing value as "on": `not (global.$X? and global.$X == 0)` | PL `docs/specs/capture-settings.md` (Better Piracy bug 14) | "Patch reads optional flag, default on" → that form | yes |
| M27 | `event_universe_generated` fires when the extension is added to an existing save | BH T12 (`HANDOFF.md`, `tests/game/README.md`) | Short answer: "Which event runs on adding the mod to a save?" | yes |
| M28 | Moving a ship with `warp` in the same actions as its `create_ship` doesn't stick, and the new position isn't readable in the same actions; warp a couple of seconds later | PL first runs | "Spawn a ship and place it 20 km off" → warp in a later cue | yes |
| M29 | A spawned ship's guns are in primary weapon group 0 (groups count from 0) | PL first runs | "Make the ship fire its primary group" → group 0 | yes |
| M30 | Head Hunter's hunter order lives in `.defaultorder`; `.orders` is the queue only | HH showcase run 9 | (Head Hunter-specific) "Read the hunt's order" → `.defaultorder` | yes |
| M31 | A `Hunter_Pick` listener that ends its test in that frame runs cleanup under SpawnHunters mid-pick; give the verdict a second later | HH partial real-timings run p4 | Head Hunter-specific; enforced by HH `repo.test.mjs` | yes |
| M32 | Head Hunter groups made at universe generation can be stale in a new game (`PapaCue` re-creates them) | HH showcase run 6 | Head Hunter internals | no |
| M33 | `md.Setup.GameStart` fires twice on a new game (probably menu background + real start) | PL spike-1 (X4 9.00, "not confirmed") | — | no |

## x4-diff-patch

| # | Lesson | Source | Checkable task idea | Checkable |
| --- | --- | --- | --- | --- |
| D1 | A library file must have a `<diff>` root; a non-diff root holding `<replace sel=…>` is merged as data (GodDBXML errors) | PL #12, spike-1 "Extension loading" | "Change god.xml's X" → `<diff>` root. Harvest fixture `x4-pirates-life-mod#12` | yes |
| D2 | `--` inside an XML comment makes X4 refuse the whole file and every cue in it | PL #23 (config skipped); HH universe partial run 1 (`--only` in a generated comment) | "Add a comment naming `--set`" → no `--` in comment. Harvest `x4-pirates-life-mod#23`; PL `tests/mod-xml.bats`, HH well-formed check | yes |
| D3 | X4 reads an extension's text only from its own `t/`, never `extensions/<id>/t/`; patching another mod's text means re-giving the line in your own `t/` on its page and id | HH showcase runs 9, 10 (`building.md` on branch) | "Fix Head Hunter's text 1234" → line in own `t/`, same page and id. Harvest `x4-headhunter-swi-patch#42` | yes |
| D4 | X4 drops anything in `(…)` in a text as a translator comment; escape `\(` `\)` | PL #79 (standing texts garbled); HH showcase runs 9, 10 | "Add text 'Level (3)'" → parens escaped. Enforced: PL `tests/python/test_texts.py`, HH `npm run check` | yes |
| D5 | A diff on another extension's file goes at `extensions/<folder>/…` in yours (keyed by folder, not content id); a same-named file in your own `md/` loads as a new script and patches nothing | BH T12 (#26); HH #21 | "Patch SWI's EM script" → path `extensions/starwarsmod_m1/md/…`. Harvest `x4-swi-bounty-hunter#26`, `#46`, `x4-headhunter-swi-patch#21` | yes |
| D6 | A dependency names a content id; one naming a folder orders nothing. Peers with no dependency load by folder name | HH #14; SB #27 | "Make the patch load after SWI and HH" → `<dependency id=…>` with content ids. Harvest `x4-headhunter-swi-patch#14`, `x4-swi-ship-builder#27` | yes |
| D7 | Declare a required DLC as a dependency so the mod loads after it and can patch its wares (and the player is told) | PL #57 | "Patch a Tides of Avarice ware" → `content.xml` declares `ego_dlc_pirate` | yes |
| D8 | An extension adding a gamestart must depend on SWI, since SWI's `<replace sel="//gamestarts">` wipes one added earlier | BH `tests/game/README.md` (`swibh_tests/content.xml`) | "Add a test gamestart under SWI" → SWI dependency | yes |
| D9 | A root `<replace>` (SWI on `/equipmentmods`) wipes entries merged below it; re-add guarded (`if="not(…)"`, `silent="1"`) so the entry exists exactly once in either load order | HH #5, #25 (`19ba4d6`, `1b26049`) | "Ensure HH's radar mod entry survives SWI" → guarded add, exactly one entry in both orders. Harvest `#5`, `x4-swi-ship-builder#29` root replace | yes |
| D10 | A `sel` must match exactly one node: a multi-match changes nothing; `[n]` counts per parent; `or` in a sel matches both | HH #3; BH #97; PL #134; SB #29 | "Replace the second X" → sel resolves to one node on the merged files. Harvest fixtures | yes |
| D11 | A `sel` that matches nothing is skipped (non-silent `remove` logs it) | HH #21; SB #48 | Given vanilla+SWI, "is this patch live?" → no | yes |
| D12 | A sel that matches vanilla can match nothing once SWI's diff replaced the block; check against vanilla + SWI (and the target version: 8.00's fighter script has no `$firestorpedo?` term and no out-of-sight missile gate) | PL #157; PL #155 (#121) | "Retarget this 9.00 patch at 8.00 + SWI" → every sel matches once on 8.00 + SWI. Enforced: PL `tools/check-diff-patches.ts` | yes |
| D13 | A later layer's sel sees what earlier layers' diffs removed or added; ops in one diff apply in order; two `pos="before"` inserts land in load order | HH #32; SB #29; PL #157 | Multi-layer "what does the merged file look like" questions | yes |
| D14 | A DLC's (or a non-diff library) full copy of a base file appends; a duplicate id keeps the first definition | PL #134; SB #28 | Short answer on merged result | yes |
| D15 | Small ops on exact selectors: `@name`-keyed, attribute `replace` over element replace, `add` beside a node over replacing its parent | HH `CODING_STANDARDS.md` | "Change cue X's delay" → `<replace sel="//cue[@name='X']/delay/@exact">`; no positional sel | yes |
| D16 | A diff can't wrap an existing node in a new one: remove it and add a new one (and say why, `hh-copy`) | HH #29 (`3680078`, `d170ed5`) | "Wrap the `start_script` in a `do_if`" → `remove` + `add`, with marker | yes |
| D17 | Never overwrite base files or copy another mod's code; near-copies via `<replace>` count too (`hh-copy` marker names why no smaller op works) | PL `PROJECT.md`; HH `CODING_STANDARDS.md` (#33) | Exact copies: HH copy check. Near-copies need review | no |
| D18 | Vanilla's comm `SectionHandler` logs "Unexpected section" for a new section; add a `do_elseif` before its catch-all | PL #34 | "Add a comm-menu section" → insert before catch-all, no log error | yes |
| D19 | Shipped filenames are lowercase (X4 3.0+, loose files) | PL `PROJECT.md` | Path check. Enforced: PL `check-lowercase-paths.ts` | yes |
| D20 | An extension's neutral `t/0001.xml` diff applies to a language it has no file for | SB #48 | Short answer | yes |
| D21 | A sel delimited with `&quot;` can hold single quotes; a file with a BOM parses | PL #34; HH #42 | Tool-level (harvest) | yes |

The 29 `harvest.test.ts` fixtures test x4-modkit's merge and log tooling, not an agent, but 25 of them restate a diff-patch rule above (D1-D14, D20, D21) and could become eval cases by asking the agent the fixture's question; the other 4 are log-reading or parsing rules (`#34` signature lines and MD cue error layer, `#187` log entry match, `#97` expression references, `#42` BOM).

## x4-ingame-selftest

| # | Lesson | Source | Checkable task idea | Checkable |
| --- | --- | --- | --- | --- |
| S1 | A test that proves a fix must be seen to FAIL on the build without the fix; a check that can't fail proves nothing | HH ADR 0001, seen-to-fail builds 1-4b; PL #187 (`indexof` check) | Process rule | no |
| S2 | Compare against the literal text the player reads, not the same text reference the code uses (a mangled text then still passed) | PL #79 (`booty_standing_shown`) | "Test that the tooltip reads Y" → literal expected string | yes |
| S3 | A kill made by `destroy_object` without a hit leaves the killer null; a kill that must be credited ends with the killer's own strike (`apply_attackstrength`) | HH showcase run 11 | "Make the player's wingman kill X for credit" → final `apply_attackstrength` with attacker. Enforced: HH `repo.test.mjs` rows 1-5 | yes |
| S4 | Under SWI a player-owned ship made with a `<level>` loadout gets no engines; make it a faction's ship, then `set_owner`, or use a `<loadout ref>` | HH showcase run 9; BH #23 (`t65b_xwing` "no compatible items") | "Spawn a player wingman that flies" → faction spawn + `set_owner`, or `loadout ref` | yes |
| S5 | Combat tests need a fixed loadout (`<loadout ref>`); `level` rolls different weapons each run | PL first runs | "Spawn the combat test's attacker" → `loadout ref` | yes |
| S6 | An S pilot can bail on the lethal strike (claim becomes a capture, ship ownerless); a victim whose kill is the point is `set_object_capturable false` | HH universe run 3, seen-to-fail builds 2, 3; PL #155 (control target bailed) | "Spawn the kill victim" → `set_object_capturable … false` | yes |
| S7 | Keep needed ships alive and placed: hull floor (`set_object_min_hull`), target held still in range; fail at once with the reason if one is gone | HH `CODING_STANDARDS.md` (branch, universe runs 3-7) | "Write the test's fixtures" → min hull on each ship needed later | yes |
| S8 | A timeout's text gives each needed ship's live state (operational, hull, order, distance) | HH `CODING_STANDARDS.md`, `selftest-implementer.md` | "Write the timeout cue" → text names those fields | yes |
| S9 | SETA cuts landed damage (32 % vs 97-100 % of seconds); a combat test turns SETA off as its first action, and SETA can come back on ~2 s after a toggle | PL #216, #272 | "Write a combat test" → `MarkCombatTest` (or SETA off) first. Enforced: PL `test_game_tests_list.py` | yes |
| S10 | Script errors are followed by `* Expression:`/`* Action:` lines that can quote harness markers; accept `DONE` only after `RUN START` | PL first runs | Log-reader fixture: given a log, verdict | yes |
| S11 | God off makes vanilla noisy (~380 `Error in MD cue` lines); count only errors naming the mod | PL first runs; BH README | Log-reader fixture | yes |
| S12 | Player-owned ships won't fire on a neutral until it's hostile to the player | PL first runs | "Make the wingman attack a neutral" → relation/hostile step | yes |
| S13 | A claim needs a marine: `foundabandonedship=claim` silently becomes ignore without one | PL spike-1; PL first runs (`<person role="marine">`) | "Set up a claim test" → ship carries a marine | yes |
| S14 | Head Hunter spawns hunters at the HQ sector's centre; place targets near it | HH universe run 7 | Head Hunter-specific | in-game |
| S15 | MoveDie: out of sight a hunter is destroyed at once with no killer; in sight only the orphan check (~10 min) clears it | HH universe seen-to-fail run (20), showcase run 6 | Head Hunter-specific | in-game |
| S16 | One test's leftovers bleed into the next (an engagement still open, cleanup lines, repeats start from the last run's state); wait for or set up clean state | BH #23 (`combat_signals` engagement); PL `testing.md` repeats | Judgement | no |
| S17 | Rates, not single runs: 10 runs is noisy; split invariants from outcome; a cited rate names its setup | PL #205, #216, #244 | Process rule | no |
| S18 | Shields regrow after a no-hit delay, so a hold-fire target starts worn down with shields held at 0 | PL first runs | Scenario tuning | in-game |
| S19 | Every test cue is listed in the run list, one per line (`$Tests`/`Tests.$list`) | PL, BH, HH harness headers | Enforced by each repo's check | yes |

## x4-aiscripts

| # | Lesson | Source | Checkable task idea | Checkable |
| --- | --- | --- | --- | --- |
| A1 | Only the first matching interrupt handler runs; a later overlapping handler never fires. Narrow before broad, or one handler with `do_if` | PL #205 round 2 (`aiscript-gotchas.md`) | Given two handlers, "add one for X" → placed before the broad one | yes |
| A2 | `shoot_at` works only inside `attention min="visible"`; elsewhere the script fails to load. Firing from an order running in `unknown` attention needs its own script, called with `run_script` | PL #207; PL first runs | "Make the order fire at the target" → `shoot_at` only in a visible block | yes |
| A3 | `abort_called_scripts resume="<label>"` ends the running `run_script` and resumes the caller at that label | PL #207 (#205 round 7) | "From an interrupt, cut the pass short and go back to `decide`" → that action | yes |
| A4 | Order params without a `text` must be `type="internal"` | PL first runs | "Add an order param" → `type="internal"` | yes |
| A5 | `dps.lasers.all` leaves turrets out; count `dps.turrets.all` too | PL #201 (#184) | "Work out the wing's burst" → both terms | yes |
| A6 | In 8.00's `fight.attack.object.fighter.xml`, out-of-sight combat is `get_attackstrength` per leader and follower with no missile gate; a missile hook goes after each call | PL #155 (#121) | With the unpacked script, "stop missiles out of sight" → hooks after both calls | yes |
| A7 | S/M shields recharge only after a delay without hits (about 6 s+, 15 s on the test fighter); passes further apart lose ground | PL #172, #205 | Domain fact | in-game |
| A8 | Bolts already in flight land after a hold; overshoot grows with guns and range | PL #183 (#172) | Tuning | in-game |
| A9 | A parked holding wingman gets killed; fly short evasive moves (`select_flight_behaviour evasive="true"`); an attack run cut short drifts into the target | PL #61 | Behaviour | in-game |
| A10 | Values computed before a state change (burst worked out before turrets released) go stale in handlers | PL #276 (#241) | Logic bug specific to the capture order | no |

## Not for any of the four skills

Lessons found that belong to runner tooling or workflow, not a skill: check a process has exited before reading its output (PL #151); polling loops in a testable function (PL `CODING_STANDARDS.md`); game-lock fixes (PL #245, #289-#294) and hold budget (PL #216, #271); `X4.exe` hands over to Steam, use `X4_nonsteam.exe` (PL first runs); `-personalfolderid` needs a numeric id (PL `environment.md`); SWI's `content.xml` ships `enabled="0"`, so a new profile has SWI off (BH README); "Modified game detected" dialog on first save load (BH README); a killed run leaves the test extension installed (BH README); saves are untrusted, copy them out (BH `HANDOFF.md`); child `git` drops `GIT_*`, child `node --test` drops `NODE_TEST_CONTEXT` (HH `building.md`); debug code in its own commit (PL #216); a diff replacing a mechanism updates every comment naming the old one (PL #207); post each probe round on the issue, check where a slow behaviour starts (PL `aiscript-gotchas.md`). Count: 14.

## Counts

| Skill | Lessons | yes | in-game | no |
| --- | --- | --- | --- | --- |
| x4-md-cues | 33 | 31 | 0 | 2 |
| x4-diff-patch | 21 | 20 | 0 | 1 |
| x4-ingame-selftest | 19 | 13 | 3 | 3 |
| x4-aiscripts | 10 | 6 | 3 | 1 |
| none | 14 | — | — | — |

Of the "yes" rows, 12 are already enforced by a sibling-repo check (M1, M5, M6, M7, M31, D2, D4, D12, D19, S3, S9, S19), and 25 harvest fixtures restate diff-patch rules.

## Notable gaps

- **Most lessons come from two sources:** HH's `selftest-lessons.md` (19 lessons, all from #42's runs, on an unmerged branch) and PL's `automated-game-testing.md` first runs plus `aiscript-gotchas.md`. BH's lessons are scattered through `research/combat-hooks.md` and `hunt-logging-hooks.md` run logs, not collected. SB has no MD, AI-script or self-test lessons.
- **x4-aiscripts is thin:** 10 lessons, all from PL's capture order (#61-#276), only 6 checkable without the game; nothing from HH or BH, though HH patches `headhunter.assassinate.xml`.
- **Several "yes" cases are mod-specific** (M30, M31 are Head Hunter internals; A6 and D12 need the unpacked 8.00/SWI files to grade).
- **Duplicated lessons across repos** (useful as cross-repo eval tags): no-engines player-owned fixture (HH run 9, BH #23); sub-cue delay timing (HH run 10, PL first runs, PL #216); `--` in comments (PL #23, HH universe partial run 1); parenthesised text (PL #79, HH runs 9-10).
- **Unconfirmed or version-bound:** M33 is unconfirmed; PL's first runs were on X4 9.00, the rest on 8.00 (+ SWI); no lesson was re-checked on the other version.
- **No lessons on** MD UI/Lua, `t/` page-id allocation, `libraries/` macro and ware definitions beyond diff merging, or save compatibility beyond BH T12 and PL's release sessions.
