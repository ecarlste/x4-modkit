---
name: x4-ingame-selftest
description: X4 Foundations game tests run by x4-modkit's harness extension. Use when writing, reviewing or debugging a mod's test extension, its tests.xml (test ids, tiers, speed, limits, params) or the MD test cues it declares (Report, Info, Ready and Test_Ended with md.X4Modkit_Harness, fixture ships, kills, captures and claims, asserting on text the player reads), or when judging what a game test proves.
---

# X4 game tests

How to write a game test that x4-modkit's harness extension runs: one entry in the test extension's `tests.xml`, backed by an MD cue that builds its fixtures, asserts and reports. The harness has no tool description of its own, so its interface is taught here. The cue and expression rules of `/x4-modkit:x4-md-cues` hold for every test cue too.

The harness (extension `x4modkit_harness`, MD script `X4Modkit_Harness`) owns everything around a test: it waits for the test extension's `Ready`, starts each test in turn by signalling the entry's `cue` with `event.param` set to the entry's table (`$id` plus its params), owns its limit, toggles SETA by its `speed`, keeps the player alive, signals `Test_Ended` (`table[$id, $result, $reason]`) when the test ends, and quits the game after the last one. A test does only its own part:

- report its one result with `<signal_cue_instantly cue="md.X4Modkit_Harness.Report" param="table[$result = 'PASS', $detail = '…']"/>` (`$result` is `'PASS'`, `'FAIL'` or `'SKIP'`; anything else counts as FAIL);
- log progress with `<signal_cue_instantly cue="md.X4Modkit_Harness.Info" param="'…'"/>`, its text as the param;
- read the run's parameters from `md.X4Modkit_Harness.Run`: `$tier`, `$timing`, `$selection` and `$marker`.

The fixture rules were seen on X4 8.00 with Star Wars Interworlds (SWI) as the base layer unless a rule names another version. They hold for any base layer.

## Procedure

1. State the claim the test proves and what a FAIL looks like, before writing it.
2. Add the test's entry to `tests.xml`: its id, cue, tiers, `speed`, a `<limit>` for each timing scale its tiers use, and its params.
3. Write its `instantiate="true"` cue, started by `event_cue_signalled` and reading its entry from `event.param`.
4. Build its fixtures by the fixture rules below.
5. Assert against the literal text the player reads, or against state, and report once.
6. Call `Info` at each phase.
7. Clean up its fixtures on `Test_Ended`.
8. Check it offline: run `check_references` on the stack with the test extension in it, and validate `tests.xml` against the runner's XSD (`x4-mod-runner/schemas/tests.xsd`; `x4-mod-runner preflight` also refuses what the schema can't express).
9. Prove it: see the test FAIL on a build without the fix before trusting its PASS.
10. Judge an outcome that can vary from run to run by its rate over many runs, not by one run.

## Rules

### Harness

- `declare-in-tests-xml`: Declare every test as a `<test id cue tiers speed>` entry in `tests.xml`, with a `<limit timing value>` for each timing scale its tiers run at and a `<param>` for each value its cue reads: the runner reads only `tests.xml`, so a cue with no entry never runs, and a test with no limit for its tier's timing logs `SKIP: no limit for timing <t>`.
- `instantiate-test-cue`: Make each test cue `instantiate="true"`, started by `event_cue_signalled` and reading `$id` and its params from `event.param`: several entries can share one cue with different params, and the harness never resets a test cue, so a plain cue runs once and stays done.
- `signal-ready`: Signal `md.X4Modkit_Harness.Ready` from the test extension once the mod's own state exists (its setup cue has run, its globals are set): the harness starts no test before `Ready`, and without it logs `run info: not ready after <limit>`.
- `report-once`: Report exactly one result per test, then cancel the test's other cues that could report: a second `Report`, or one after the test has ended, is logged as `run info: late report …` and not counted, so a later FAIL never replaces an earlier PASS.
- `info-live-state`: At each phase, call `Info` with the phase and each needed ship's live state: whether it `isoperational`, its hull, its current order and its distance to where it should be: when a limit passes, these lines are all that says where the test stalled.
- `fail-fast-missing-fixture`: Report `FAIL`, with the reason, as soon as a ship the test still needs is destroyed or gone, from an `event_object_destroyed` cue or an `isoperational` check: otherwise the test waits out its whole limit and logs only `FAIL: limit <x> passed`.
- `clean-up-on-test-ended`: On `md.X4Modkit_Harness.Test_Ended` for the test's own `$id`, destroy the ships it spawned, undo what it changed (relations, globals) and cancel its own instance: one test's leftovers (an engagement still open, a hostile ship) otherwise bleed into the next test.
- `never-toggle-seta`: Never toggle SETA (`set_timewarp_factor` or anything else) in a test; give a combat test `speed="realtime"` in `tests.xml` instead: under SETA a fight lands about a third of its damage (32 % against 97-100 %), and the harness alone owns time warp and switches it by each test's `speed`.
- `no-own-limit-or-quit`: Never write a timeout cue, a `delay` that reports a FAIL, or `quit_to_desktop` in a test; set the test's `<limit>` in `tests.xml`: the harness owns each test's limit in game time at the tier's timing scale, and the run's end.

### Fixtures

- `credited-kill-strike`: End a kill that must be credited to a killer with that killer's own strike, `apply_attackstrength` with the killer as attacker, never `destroy_object`: a `destroy_object` kill has no hit, so the killer reads null and nothing is credited.
- `player-ship-via-faction-owner`: Make a player-owned fixture ship by spawning it as another faction's ship and then `set_owner` to `faction.player`, or give it a `<loadout ref>`: under SWI a ship spawned player-owned with a `<level>` loadout gets no engines, and never moves.
- `fixed-loadout`: Give every combat fixture a fixed `<loadout ref="…">`, never a `<level>` loadout: a level rolls different weapons each run, so the fight differs from run to run.
- `victim-not-capturable`: Make a ship whose kill is the point uncapturable with `set_object_capturable` set to false: its pilot can bail on the lethal strike, the kill becomes a capture and the ship is left ownerless.
- `min-hull-on-fixtures`: Give each of the test's own ships that a later phase needs a hull floor with `set_object_min_hull`, lifted only for the strike that should kill it: a stray hit otherwise destroys it before its phase (the harness keeps only the player alive).
- `hostile-before-attack`: Make the target hostile to the player's faction (a relation change) before ordering a player-owned ship to attack it: player-owned ships won't fire on a target that isn't hostile to the player.
- `claim-needs-marine`: Put a marine aboard the player's ship (`<person role="marine">` in its crew) before a test claims an abandoned ship: without one the claim silently becomes ignore.

### Assertions

- `assert-literal-text`: Compare text the player reads against the literal expected string written out in the test, never against the same `readtext` lookup or variable the mod's code builds it from: a mangled or missing text then still equals itself and passes.

### Proving a test

- `seen-to-fail` (ungraded): Before trusting a test that proves a fix, run it on a build without the fix and see it FAIL: a test that can't fail proves nothing.
- `no-test-bleed` (ungraded): Start each test from clean state, waiting for or setting it up rather than inheriting the last test's: an engagement still open, cleanup still running, or a repeat starting from the previous run's state changes what the test sees.
- `rates-not-single-runs` (ungraded): Judge an outcome that varies between runs (a fight, a bail, AI choices) by its rate over many runs with its setup named, and split what must always hold from what only usually happens: ten runs are noisy, and one run proves neither.
