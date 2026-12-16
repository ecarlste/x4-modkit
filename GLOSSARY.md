# x4-modkit

Shared tooling for building and checking X4: Foundations mods that sit on top of the base game, its DLC, and total conversions such as SWI.

## Language

**Install**:
The game folder on disk: the base game's catalogs, plus every DLC and mod under its `extensions/` folder. It is the source core reads every layer from.
_Avoid_: Game dir, install dir

**Launchable install**:
An install whose game starts directly with the arguments it is given, with no storefront in between. It is the only kind of install the game-test runner launches.
_Avoid_: NoSteam copy (one kind of it), test install

**Layer**:
One source of game files in load order: vanilla X4, a DLC, a total conversion (e.g. SWI), or a mod under development.
_Avoid_: Base (when meaning a single source), extension (when meaning a source in general)

**Layer stack**:
An ordered list of layers, lowest first, whose merged result is what the game actually loads.
_Avoid_: Load order (when meaning the stack itself), bases

**Top layer**:
The layer a stack is built up from: it and everything it depends on make the stack. Usually the mod under development.
_Avoid_: Target mod, SWI (when meaning any top layer)

**Game path**:
A file's path as the game addresses it: lowercase, forward slashes, relative to the game root.
_Avoid_: Catalog path, file path

**Merged file**:
What a layer stack makes of one game path: the file the game actually loads there.
_Avoid_: Patched file, final file

**Shipped file**:
A file as its layer ships it, before any merge: what the game reads from that layer, not what it makes of it.
_Avoid_: Source file (a source is a catalog or loose folder inside a layer), own file, raw file

**Diff**:
A shipped file whose root is `<diff>`: ops that change what lower layers make of the same game path, rather than taking its place. A shipped file that isn't a diff is _written whole_.
_Avoid_: Full file (for one written whole)

**Provenance**:
The layer, and the source within it, that last created or changed an element of a merged file.
_Avoid_: Origin, blame, source (a source is a catalog or loose folder inside a layer)

**Op outcome**:
What happened to one diff op during a merge: applied, or skipped and why.
_Avoid_: Patch result, failure (when the game merely skips the op)

**Guarded add**:
An `add` op whose `if` is `not(path)`, meant to leave exactly one node at `path` whatever the load order: it adds the entry only where no lower layer already has.
_Avoid_: Conditional add, idempotent add

**Allowlist**:
A mod's list of op outcomes and debug-log lines that it accepts and that don't count against it, each with a reason.
_Avoid_: Known-harmless, KNOWN, exceptions, ignore list

**Allowlist entry**:
One item on an allowlist: what it matches, why it is accepted, and optionally the issue that will remove it.
_Avoid_: Known issue, exception

**Judged layer**:
A layer whose unflagged findings count against a check. Findings in other layers are reported but never fail it.
_Avoid_: Target layer, checked layer

**Owning layer**:
The layer a log line names. A line that names no layer has none: it is an unowned line.
_Avoid_: Source layer

**File-read trace**:
The ordered record, in one launch's debug log, of the files the game read, which shows the load order and the active extensions.
_Avoid_: Signature lines, load trace

**Id kind**:
A category of named game object that is defined in one place and named from others: a macro, ware, faction, cue or text entry, for example.
_Avoid_: Id type, object type

**Definition**:
The element in a merged file that brings an id of some kind into existence.
_Avoid_: Declaration

**Reference**:
A place in a merged file that names an id of some kind and expects it to be defined elsewhere.
_Avoid_: Usage, link

**Language file**:
A layer's text for one language, keyed by page and entry number. For that language it takes the place of the layer's neutral text file.
_Avoid_: Translation, localisation file

**Neutral text file**:
A layer's text that applies to every language for which the layer ships no language file of its own.
_Avoid_: Default language, fallback file

**Dangling reference**:
A reference whose id has no definition of its kind anywhere in the layer stack.
_Avoid_: Broken link, missing id, unresolved reference

**Shadowed definition**:
A definition the game ignores because a lower layer already defines the same id. The first definition wins, and the game says nothing.
_Avoid_: Override (it overrides nothing), duplicate (when meaning the losing copy)

**Unread file**:
A file a layer ships at a path the game never reads from that layer.
_Avoid_: Ignored file, orphan (that is an op outcome)

**Dead content**:
Content in a layer that has no effect in game: shadowed definitions and unread files.
_Avoid_: Unused content

**Contract**:
The surface of x4-modkit's packages and Claude Code plugin that consumers depend on and that a minor or patch release never breaks.
_Avoid_: API (when meaning the whole surface), interface

**Breaking change**:
A change after which some consumer that relied on the contract no longer works. It always means a new major version.
_Avoid_: Incompatible change, API change

**Check report**:
The verdict of one check over one or more runs, with everything it found.
_Avoid_: Result, test report

**Finding**:
One thing a check observed, such as an op outcome or a debug-log line, together with its verdict.
_Avoid_: Issue, error, problem

**Verdict**:
How a check judges a finding: unallowed (it counts against the check), allowed (an allowlist entry accepts it), or info (it is reported but can never fail the check).
_Avoid_: Severity, status

**Review note**:
One point the patch reviewer raises about a change to a mod's patches or allowlist: where it is, the rule it rests on, whether it blocks the change or only suggests, and a proposed fix. It is advice, and it never fails a check.
_Avoid_: Finding (that is what a check observes), review comment, issue

**Lesson**:
A written-down behaviour of X4, learned from a named bug, in-game run or vanilla precedent, that a skill teaches and an eval case tests.
_Avoid_: Gotcha, rule (a rule is how a skill states a lesson), best practice

**Eval case**:
One task given to Claude with the graders that score its answer, citing the lesson rules it exercises and the bug or run it came from. It runs offline, never in the game.
_Avoid_: Game test (that runs in the game), benchmark, test case

**Game test**:
One entry in a test extension's list of tests: an id, and the in-game steps that end in exactly one test result for each time it runs.
_Avoid_: Self-test, test case, scenario (a Gherkin scenario is a test plan, not a test)

**Test result**:
What a game test reports for one run: pass, fail or skip, with a detail.
_Avoid_: Verdict (that is how a check judges a finding), outcome

**Test extension**:
A mod's extension that holds its game tests and exists only for test runs. It is never shipped with the mod.
_Avoid_: Test mod, check helper

**Test profile**:
A numbered game profile that the runner owns outright. Each run, it switches on exactly the layer stack and the test extension, and nothing else.
_Avoid_: Personal folder, test save

**Harness extension**:
x4-modkit's own extension that starts the test game and drives a test extension's game tests one at a time, reporting each test result in one shared log grammar.
_Avoid_: Test framework, autostart (that is one part of it)

**Test tier**:
A named set of a mod's game tests, the gamestart they run on and the timing scale they run at, such as a fast tier for every change and a full one before a release.
_Avoid_: Run kind, suite, test level

**Test limit**:
The most game time a game test may take at one timing scale before the harness extension fails it.
_Avoid_: Timeout (that is how a whole in-game run ends), deadline

**Timing scale**:
The mod's own name for how fast its timers run in a test tier, such as shortened timers for a fast tier and the real ones before a release. Game tests read it; time warp does not change it.
_Avoid_: Speed (that is whether a test runs under time warp), SETA, fast mode

**In-game run**:
One launch of the game in a test profile, from start until the game quits or is killed. Unless it is a manual run, the harness extension drives it.
_Avoid_: Game run, test run, session

**Manual run**:
An in-game run that a human plays, without the harness extension. Its log is still checked and kept.
_Avoid_: Trial, hand test

**Partial run**:
An in-game run of a hand-picked selection of game tests rather than a whole test tier. It never gives a tier's verdict.
_Avoid_: Only run, subset run

**Playthrough**:
The player's own game in a profile that is neither a test profile nor a play profile. Nothing in x4-modkit launches it, changes it or keeps its logs.
_Avoid_: Real game, manual run

**Play profile**:
A numbered game profile that a mod repo names for playing its installed mod with chosen extensions on. Its saves are the player's: the runner changes only which extensions it switches on, and Protected UI Mode.
_Avoid_: Test profile (the runner owns that one outright), play setup

**Play session**:
One launch of the game in a play profile, played by a human from what is installed. It is not an in-game run: nothing is deployed, no harness drives it, and no run record is kept.
_Avoid_: Manual run (that plays a deploy in the test profile), playthrough

**Run record**:
What one in-game run leaves behind: its whole debug log, and a summary of what ran (commit, layer stack, tier or selection), how it ended, and its check reports. Nothing deletes it automatically.
_Avoid_: Run log, results file

**Run archive**:
The machine-local collection of every run record, grouped by mod, outside every repo and outside the install.
_Avoid_: Log history, backup

**Game-test runner**:
x4-modkit's program that makes every in-game run: it takes the game lock, prepares the test profile, launches the game, ends the run, and leaves its run record.
_Avoid_: Test runner (too general), play script, harness (that is the harness extension, inside the game)

**Deploy**:
What the game-test runner puts into the install for one in-game run: the mod under test, the test extension and the harness extension, switched off for every profile but its test profile. Whatever it covers in the install is set aside first, and all of it is undone before the game lock is let go, so a run never changes the playthrough.
_Avoid_: Install (that is the game folder), sync

**Leftover deploy**:
A deploy that a dead game-test runner never undid. The next runner command that takes the game lock undoes it before anything else.
_Avoid_: Stale install, orphan

**Installed extension**:
An extension a mod repo copied into the install's extensions folder to stay, switched off by default so that only the profiles that name it load it. Unlike a deploy, nothing undoes it.
_Avoid_: Deploy (that is undone after its run), install (that is the game folder)

**Game lock**:
The claim one tool holds on an install while it uses the game, with a first-come line of tools waiting for it, so only one launches the game at a time.
_Avoid_: Game mutex, install lock

**Hold budget**:
The longest one in-game run should keep the game lock, shared by every tool on an install, so others in line get the game soon. Going over it is a warning, never a failure.
_Avoid_: Lock timeout, hold limit (a limit ends something; a budget only warns)

**Hold estimate**:
How long a test tier's in-game run is expected to hold the game lock at most, with time warp working, worked out before the run to compare with the hold budget.
_Avoid_: Kill limit (that assumes no time warp, and ends the run), runtime

**End reason**:
How an in-game run ended: normally, by timeout, by the game exiting early or failing to launch, or by the player dying or a new game starting.
_Avoid_: Exit status, outcome
