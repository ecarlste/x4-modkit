# x4-modkit

Shared tooling for building and checking X4: Foundations mods that sit on top of the base game, its DLC, and total conversions such as SWI.

## Language

**Install**:
The game folder on disk: the base game's catalogs, plus every DLC and mod under its `extensions/` folder. It is the source core reads every layer from.
_Avoid_: Game dir, install dir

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

**Provenance**:
The layer, and the source within it, that last created or changed an element of a merged file.
_Avoid_: Origin, blame, source (a source is a catalog or loose folder inside a layer)

**Op outcome**:
What happened to one diff op during a merge: applied, or skipped and why.
_Avoid_: Patch result, failure (when the game merely skips the op)

**Allowlist**:
A mod's list of op outcomes and debug-log lines that it accepts and that don't count against it, each with a reason.
_Avoid_: Known-harmless, KNOWN, exceptions, ignore list

**Allowlist entry**:
One item on an allowlist: what it matches, why it is accepted, and optionally the issue that will remove it.
_Avoid_: Known issue, exception

**Judged layer**:
A layer whose unflagged op outcomes count against a check. Outcomes in other layers are reported but never fail it.
_Avoid_: Target layer, checked layer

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
The surface of x4-modkit and its MCP server that consumers depend on and that a minor or patch release never breaks.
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
