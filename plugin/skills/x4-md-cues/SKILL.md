---
name: x4-md-cues
description: X4 Foundations MD scripts. Use when writing, reviewing or patching a file under md/ (cues, sub-cues, instantiate, reset_cue, delays, checkinterval, event conditions, libraries and run_actions, signal_cue), or any X4 script expression shared with AI scripts ($ variables, tables, @ and ? guards, unit values such as Cr and s, isoperational, property lookups from scriptproperties.xml) and readtext lookups.
---

# X4 MD cues and script expressions

How MD cues run, the script expression language MD shares with AI scripts, and `readtext` lookups. For a diff patch onto a vanilla, DLC or base-layer MD script, `/x4-modkit:x4-diff-patch` covers the ops, the selectors and where an op goes; the cue and expression rules below still hold for what the patch adds. For interrupts, attention levels and order params, follow `/x4-modkit:x4-aiscripts`.

The rules were seen on X4 8.00 with Star Wars Interworlds (SWI) as the base layer unless a rule names another version. They hold for any base layer.

## Procedure

1. Read the script you are changing. For a vanilla, DLC or base-layer script, read the merged file the game loads with `get_merged_file`, not a copy from memory.
2. For each cue you add or change, note what starts it (event conditions, non-event conditions, its parent), whether it or its parent is instantiated, which cues reset or signal it, and its delay.
3. Check every property an expression reads against the game's `libraries/scriptproperties.xml`, read with `get_merged_file`, for the datatype it is read on.
4. Look up every `readtext` page and id with `find_id` before you use it.
5. Make the change by the rules below, then run `check_references` and `check_layer_files` on the stack: the layer-files check reads your MD scripts as shipped and reports an element name the game's schema doesn't declare, an `<mdscript name>` that isn't the file name (ignoring case: name a new script's file in lowercase whatever its `name`, by `/x4-modkit:x4-diff-patch`'s `lowercase-file-names`), two cues sharing a name and a file that isn't well-formed. For a diff patch, run `check_patches` as `/x4-modkit:x4-diff-patch` says, with `strictIf: true` when an op carries an `if`.
6. What only a game run can show (timing between cues, how the AI behaves) still needs a run: say so rather than guess.

## Rules

### Cue lifecycle

- `self-reset-needs-delay`: Give a cue that runs `reset_cue` on itself a `<delay>` after its `<conditions>`: reset while its conditions still hold, it fires again in the same frame, game time never moves on and X4 freezes.
- `reset-listener-before-action`: Reset a listener cue seconds before the action whose event it must hear, never in the same actions: a `reset_cue` misses events raised in its own frame, and `set_owner` and `eject_npcs` raise theirs at once (`destroy_object` a frame later).
- `instantiate-relistening-subcue`: Make a sub-cue of an instantiated cue that must hear its event more than once `instantiate="true"`: `reset_cue` on a plain sub-cue below an instantiating cue is refused, and the sub-cue stays done after its first event.
- `subcue-delay-from-parent`: Time a sub-cue's `<delay>` from when its parent's conditions are met, and make a step that needs the parent's actions done wait on them in its conditions or with a longer delay: a sub-cue starts with its parent, not after the parent's delay or actions (seen on X4 8.00 and 9.00).
- `nonevent-conditions-need-check`: Give a cue whose conditions are all non-event ones (`check_value`, `check_any` and the like) a `checkinterval`, `checktime` or `onfail`: X4 refuses it at load ("Found non-event condition …, event condition required!").
- `guard-in-actions`: Put a check that may fail for one event (an object that may be missing, say) in the actions as a `do_if`, not in an event cue's `<conditions>`: a failed condition leaves the cue waiting for the next event, maybe forever.
- `instantiate-false-once-per-event`: Make an event cue that must act once per event `instantiate="false"`: an `instantiate="true"` event cue starts a new instance on each event and the instances pile up.
- `signal-static-cue`: From inside a cue instance, signal or reset the static cue as `<cue>.static`: in an instance, the cue's own name means the instance.
- `run-actions-library-purpose`: Declare an MD library called with `run_actions` as `purpose="run_actions"`: otherwise the call does nothing.

### Events

- `per-hit-damage-events`: React to each hit with `event_object_hull_damaged` and `event_object_shield_damaged`, not `event_object_attacked`: `event_object_attacked` fires only now and then (seen on X4 8.00 and 9.00).
- `universe-generated-on-add`: Run one-time setup for a save that adds the extension on `event_universe_generated`: it fires in a new game and also when the extension is added to an existing save.

### Expressions

- `no-at-with-question`: Never write `@` and `?` on the same value (`@$x?`), and test for a missing value with `?` alone: X4 refuses the combination at load, and `?` already tolerates a missing value.
- `parenthesise-unit-lookup`: Wrap a whole unit expression in parentheses before a property lookup, as in `(($reward)Cr).formatted`: a lookup on a bare unit expression is refused at load ("parentheses required").
- `properties-from-scriptproperties`: Use only properties `libraries/scriptproperties.xml` lists for the datatype you read them on (a string has almost none; `indexof` is for lists and groups): an unknown property reads as null with no error, so the check silently does nothing.
- `zero-reads-as-null`: Compare a value that can be 0 as `'%s'` text, or test it with `?`: MD reads 0 as null, so a stored 0 and a missing value look the same.
- `missing-flag-reads-on`: Read an optional on/off setting so a missing value counts as on, `not (global.$X? and global.$X == 0)`: a setting that was never written then keeps the mod's behaviour instead of silently falling back to vanilla.
- `compare-times-with-tolerance`: Compare a time worked out by subtraction, such as `$cooldownend - player.age`, against a bound with a small tolerance (`le 5s + 0.1s`): `(age + 5s) - age` comes out a hair over 5 s when `age + 5` crosses a power of two.
- `guard-new-ship-lookups`: `@`-guard lookups on a ship spawned moments ago, such as `@$ship.order.id`: it may have no order yet, and the failed lookup aborts the cue or library ("Property lookup failed").
- `isunit-not-typename`: Tell drones apart with `isunit`, never by comparing `typename` or another display name: a display name is translated, so the compare works only in English.
- `equipment-mods-by-definition`: On X4 8.00 find equipment mods with `get_ware_definition` and `flags="equipmentmod"`, not `ware.list`: `ware.list` is null on 8.00 and the lookup fails.

### Variables and tables

- `per-object-state-in-table`: Keep per-ship state in a global table keyed by the ship, never as `$ship.$x`: a ship has no variable storage, only NPCs do, so `set_value name="$ship.$x"` fails (seen on X4 9.00).
- `dollar-string-keys`: Build a string table key with a leading `$`, `{'$' + $id}` or `$A`, never the bare string: a string key without `$` is an "Invalid table key".

### Ships and objects

- `isoperational-not-exists`: Test whether a ship is alive with `isoperational`, never `exists`: a destroyed ship stays a wreck for a while, and `exists` is true for it.
- `guard-orders-to-live-piloted`: Before giving a ship an order, check it is `isoperational` and has a pilot: an order to a wreck or to a ship with no pilot is a script error.
- `exclude-scanner-from-contacts`: Pass the scanning object as `excluded` to `find_gravidar_contact`: the search can find the object it scans from, so code that counts or adds that object itself counts it twice.
- `warp-after-spawn`: `warp` a spawned ship a couple of seconds after its `create_ship`, from a later cue, and read its new position later still: a warp in the same actions as the spawn doesn't stick, and the position isn't readable in those actions (seen on X4 9.00).
- `weapon-group-zero`: Address a spawned ship's guns as primary weapon group 0: weapon groups count from 0 (seen on X4 9.00).
- `timewarp-factor-is-time`: Give `set_timewarp_factor` a time, `factor="6s"`, not a bare number (seen on X4 9.00).

### Text

- `readtext-existing-ids`: Read only `readtext.{page}.{id}` ids the extension's or the game's `t/` files define: a missing id is a script error at run time ("Property lookup failed"), and with a literal id the script is refused at load.
