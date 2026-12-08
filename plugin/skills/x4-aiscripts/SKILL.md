---
name: x4-aiscripts
description: X4 Foundations AI scripts. Use when writing, reviewing or patching a file under aiscripts/ (orders, order params, interrupt handlers, attention levels, run_script and abort_called_scripts, shoot_at, combat and damage numbers such as dps.lasers.all), including diff patches onto vanilla or DLC AI scripts.
---

# X4 AI scripts

The constructs only AI scripts have: interrupts, attention levels, called scripts and order params. Expressions (`$ship.dps…`, conditions, tables, `readtext`) work as in MD scripts: follow `/x4-modkit:x4-md-cues` for them. For a diff patch onto a vanilla or DLC script, `/x4-modkit:x4-diff-patch` covers the ops and selectors.

The rules were seen on X4 8.00 with Star Wars Interworlds (SWI) as the base layer unless a rule names another version. They hold for any base layer.

## Procedure

1. Read the script you are changing. For a vanilla, DLC or base-layer script, read the merged file the game loads with `get_merged_file`, not a copy from memory.
2. Note which attention level each block runs in, the order of the handlers under `<interrupts>`, and which scripts it calls with `run_script`.
3. Make the change by the rules below.
4. For a diff patch, run `check_patches` on it, with `strictIf: true` when an op carries an `if`. For a script of your own, run `check_layer_files`: it reads the script as shipped and reports an element name the game's schema doesn't declare, an `<aiscript name>` that isn't the file name and a file that isn't well-formed.
5. What only a game run can show (timing, how the AI flies, tuning) still needs a run: say so rather than guess.

## Rules

### Interrupts

- `narrow-handlers-first`: Put a narrow interrupt handler before any broad handler whose conditions overlap it, or fold both into one handler with `do_if` branches: when an event matches several handlers, only the first in order runs, so a later overlapping handler never fires.

### Attention levels

- `shoot-at-in-visible-attention`: Put `shoot_at` only inside an `<attention min="visible">` block; an order that runs in `attention min="unknown"` fires from its own script with a visible block, called with `run_script`: a `shoot_at` anywhere else makes the script fail to load.

### Called scripts

- `abort-called-scripts-resume`: To cut a called script short from the caller (from one of its interrupt handlers, say) and carry on at a label, use `<abort_called_scripts resume="<label>"/>`: it ends the running `run_script`, and anything it called, and resumes the caller at that label.

### Order params

- `internal-params-without-text`: Declare every order param that has no `text` as `type="internal"`: otherwise the script logs an error at load (seen on X4 9.00).

### Damage numbers

- `burst-counts-turrets`: Count a ship's damage as `dps.lasers.all` plus `dps.turrets.all`: `dps.lasers.all` leaves turrets out, so a burst worked out from it alone falls short.

### Worked example: vanilla's out-of-sight combat

- `hook-each-attackstrength`: To change what a fighter fires out of sight in 8.00's `aiscripts/fight.attack.object.fighter.xml` (no missiles, say), patch after each `get_attackstrength` call, the one for the ship and the one per formation follower: in `attention min="unknown"` the combat is these calls, not `shoot_at`, and they have no missile gate of their own.
