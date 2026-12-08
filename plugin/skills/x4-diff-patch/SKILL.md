---
name: x4-diff-patch
description: How an X4 Foundations extension's files reach the game. Use when writing, reviewing or moving a diff patch (a file with a <diff> root, its add, replace and remove ops and their sel), an extension's content.xml (dependencies, load order), a text file under t/, an entry in x4-allowlist.json, or any file an extension ships under libraries/, md/, aiscripts/ or extensions/<folder>/, including patches onto vanilla, DLC or another mod such as Star Wars Interworlds (SWI).
---

# X4 diff patches and extension files

How an extension's files reach the game: diff ops and their selectors, `content.xml` dependencies and load order, file paths and case, `t/` text files, where an op goes in vanilla MD, and the allowlist entries that accept what a check finds. What a patched MD script or AI script then does is for `/x4-modkit:x4-md-cues` and `/x4-modkit:x4-aiscripts`.

The rules were seen on X4 8.00 with Star Wars Interworlds (SWI) as the base layer unless a rule names another version. SWI is the worked example: its content id is `SW Interworlds`, its folder `starwarsmod_m1`, and it replaces whole blocks of vanilla files. The rules hold for any base layer.

## Procedure

1. Read the file you are patching as the game merges it on your stack, with `get_merged_file`, not a copy from memory or from vanilla alone. `list_files` shows which layers ship or patch a path, and `find_id` where an id is defined.
2. Write the smallest ops that make the change, by the rules below, in a file with a `<diff>` root at the right path.
3. Name in `content.xml` every extension and DLC whose files you patch.
4. Run `check_patches` on the stack, and `check_references` when you add ids or text references. When an op carries an `if` (a guarded add above all), pass `strictIf: true`, or set a top-level `"strictIf": true` in `x4-allowlist.json` to make it the repo's default: strict `if` reports an `if` false in every run (`never-runs`), an `if` path matching several nodes (`ambiguous-if`) and a guarded add leaving other than one node (`guarded-add`). Fix every op that doesn't apply exactly once, and every strict `if` finding.
5. Run `check_layer_files` when you add or change any file the extension ships: it reads each as shipped, before any merge, and reports a file X4 can't read (not UTF-8, not well-formed) and a `content.xml` whose `id` isn't the folder name.
6. What only a game run can show (what the change does in play) still needs a run: say so rather than guess.

## Rules

### Diff files

- `diff-root`: Give every file that patches a base file a `<diff>` root: a file with any other root is merged as data, even one holding `<replace sel=…>` ops, so none of its ops runs (a library copy appends them as unknown entries).
- `no-double-hyphen-in-comments`: Never write `--` inside an XML comment (`<!-- use --set -->`, `<!-- a -- b -->`): the file isn't well-formed, and X4 refuses all of it, every cue in it included.

### Selectors

- `sel-matches-one`: Write every `sel` to match exactly one node on the merged file, one op per target: an op whose sel matches two or more nodes changes none of them, `[n]` counts per parent (so `x[@v='a'][2]` under two parents is two matches), and `@name='a' or @name='b'` matches both.
- `unmatched-sel-is-skipped`: Treat an op whose sel matches nothing as not applied: the game skips it and leaves the file as it was, and only a `remove` without `silent` logs it, so a patch can load cleanly and do nothing.
- `check-on-base-layer`: Check every sel against the merged files of the stack the mod runs on (vanilla plus each base layer such as SWI, on the target game version), with `get_merged_file` and `check_patches`: a sel that matches vanilla matches nothing once a base layer's diff has replaced that block, and one written for 9.00 can match nothing on 8.00.
- `later-layers-see-earlier-diffs`: Write each sel against the file as the ops before it left it: a later layer's sel sees what earlier layers' diffs removed or added, the ops in one diff run in order, and two `pos="before"` inserts at one node land in load order, the later one next to the node.
- `quot-delimited-sel`: To match an attribute value that holds single quotes, delimit it with `&quot;` (`sel="//do_elseif[@value=&quot;$section == 'x'&quot;]"`): the sel can then hold the value exactly as written (a file that starts with a BOM parses as usual, so it is never the cause of a miss).

### Op shape

- `name-keyed-sel`: Key every sel on an exact `@name` or `@id` path from a named ancestor (`//cue[@name='X']/delay/@exact`), not on position (`[2]`, `last()`) or on a long expression value when a name is there: a positional sel moves to another node, or to none, when a base update adds or reorders nodes.
- `attribute-replace`: To change an attribute, `replace` the attribute (`sel="…/@exact"`), not the element holding it: an element replace re-gives the whole subtree, dropping what other layers merged into it and copying base code that the next base update changes.
- `add-beside`: To add to a block, `add` the new node into it or beside a node in it (`pos="before"`, `"after"`, `"prepend"`), not a `replace` of the block or its parent: the replace drops what other layers merged in and copies base code.
- `remove-and-add-to-wrap`: To wrap an existing node in a new one (a `do_if` around a `start_script`, say), `remove` the node and `add` the new one holding a copy of it, with a comment saying why: a diff has no op that wraps a node.
- `no-copies` (ungraded): Never overwrite a base file or copy another mod's code into yours; a `<replace>` that re-gives most of a block is a near-copy too, so give it a comment naming why no smaller op works.

### Merging and load order

- `guard-re-add-after-root-replace`: When a peer's root `<replace>` (SWI's on `/equipmentmods`) wipes an entry merged below it, re-add the entry from a layer that depends on both, guarded with `if="not(…)"` on the entry: so it exists exactly once in every load order, whichever of the two loads first.
- `full-copy-appends`: Patch a base entry with a diff, never by shipping a full copy of its file: a copy without a `<diff>` root (a DLC's or a mod's) appends to the merged file, and where two definitions share an id the first one loaded wins, so a later copy changes nothing.

### content.xml dependencies

- `dependency-by-content-id`: Name each dependency by the `id` in that extension's `content.xml` (`SW Interworlds` for SWI), never by its folder (`starwarsmod_m1`): a dependency naming a folder orders nothing, and extensions with no dependency between them load in folder-name order.
- `depend-on-patched-dlc`: Declare every DLC whose files you patch as a dependency in `content.xml` (`ego_dlc_pirate` for Tides of Avarice wares): it makes the mod load after the DLC, so its diffs see the DLC's entries, and the game tells a player without the DLC that the mod needs it.
- `gamestart-depends-on-base`: Make an extension that adds a gamestart depend on every base layer that replaces the gamestart list (SWI's `<replace sel="//gamestarts">`): loaded before that layer, its gamestart is wiped.

### File paths and case

- `other-extension-at-extensions-folder`: Put a diff onto another extension's file at `extensions/<its folder>/<path>` inside yours (`extensions/starwarsmod_m1/md/<file>.xml` for SWI), keyed by folder, not content id: a same-named diff in your own `md/` loads as a new script of yours (`Ignoring root node 'diff'`) and patches nothing.
- `lowercase-file-names`: Name every file and folder your extension ships in lowercase: X4 (3.0 and later) expects lowercase paths, and a loose, uncatalogued file whose path has capitals may not load.

### Text files (t/)

- `text-override-in-own-t`: To change another extension's text, give the line again in your own `t/` file on the same page and `t` id, with a dependency on that extension: X4 reads an extension's text only from its own `t/`, never from `extensions/<folder>/t/`.
- `escape-parentheses`: Escape every literal parenthesis in a text as `\(` and `\)`: X4 drops anything inside unescaped `(…)` as a translator comment.
- `neutral-text-diff`: Put a text diff meant for every language in `t/0001.xml`, with no language suffix: it applies to every language's text, including ones your extension ships no file for.

### Vanilla MD op placement

- `insert-before-catch-all`: To add a branch to a vanilla `do_if`/`do_elseif` chain that ends in a catch-all (comm's `SectionHandler`, which logs `Unexpected section` for any section it doesn't name), insert yours with `pos="before"` on the catch-all, keyed on its exact `@value`: added after it, or not at all, the catch-all logs an error for your section.

### Allowlist entries

- `narrow-allowlist-entry`: Give every entry in `x4-allowlist.json` a `reason` that says why the exception is accepted, not only what it is, a log `match` regex anchored on the one message it means (its cue and text, never `.*` or a common word such as `Error`), and an `issue` link when a fix is planned: a check never fails on what an entry matches, so a broad or unexplained entry hides every later failure it also matches.
