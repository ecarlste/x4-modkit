# Rule-5 scan: non-diff files at an existing path in the tested stack

Question: [#28](https://github.com/ecarlste/x4-modkit/issues/28). Which non-diff files in X4 8.00 + DLC + SWI sit at a game path that a lower layer already has? Rule 5 of [#8](https://github.com/ecarlste/x4-modkit/issues/8) says such a file "replaces it whole".

Source: the installed game's own catalogs (primary source), read by [`scan.mjs`](scan.mjs). Run it with `node scan.mjs "<install dir>" > report.json`. It reads the install without changing it and writes no game content. This note quotes only paths and root element names.

## Method

- **Layers, bottom to top:** base `01..09.cat`, then `ego_dlc_split`, `ego_dlc_terran`, `ego_dlc_pirate`, `ego_dlc_boron`, `ego_dlc_timelines`, `ego_dlc_mini_01`, `ego_dlc_mini_02`, `starwarsmod_m1` (id `SW Interworlds`). The order comes from the `<dependency id=…>` entries in each `content.xml`, with folder name breaking ties. The scan ignores every other extension.
- **Within a layer:** loose files sit under `ext_NN.cat`, and a later NN wins over an earlier one. It skips `*_sig.cat` and `subst_*.cat` (rule 6). It also skips loose files at the extension root (`content.xml`, SWI's `ui.xml`), because they are extension metadata, not game paths.
- **Targets:** a path `extensions/<folder>/<rel>` targets that extension's `<rel>`. Its lower stack is that extension's own copy, plus everything below it at `<rel>`, plus earlier patches of the same target.
- **Matching:** paths are compared case-insensitively. A file counts as a diff when its root element (after the XML declaration and comments) is `<diff>`.

## Non-diff XML files at an existing lower path

| Top folder | Count | Known rule? | Root matches every lower non-empty file | Layers |
|---|---|---|---|---|
| `libraries/` | 129 | yes (first definition wins) | 129 / 129 | every DLC (11–22 each), SWI 2 |
| `index/` | 14 | yes | 14 / 14 (`index`) | each DLC: `index/components.xml`, `index/macros.xml` |
| **`assets/`** | **23** | **no** | 19 / 19 non-empty; the other 4 lie over 0-byte base stubs | split 1, terran 5, pirate 1, timelines 3, SWI 13 |
| **`ui/`** | **1** | **no** | 1 / 1 (`addon`) | SWI 1 (loose file) |
| `md/`, `aiscripts/`, `t/` | 0 | yes | n/a | none: every collision in these folders is a `<diff>` |

Examples outside the known folders:

- `assets/environments/cluster/macros/cluster_sm3_background_macro.xml` (root `macros`). split, terran, pirate and timelines each ship a whole file, so the files stack four deep over base.
- `assets/props/engines/macros/engine_gen_s_racer_01_mk1_video_macro.xml` (and `mk2`) in timelines, over base, root `macros`.
- `assets/structures/connectionmodules/macros/struct_arg_*_macro.xml` (11 files), plus `assets/interiors/rooms/room_gen_bar_01.xml` (`components`) and its macro, in SWI over base.
- `assets/units/size_{m,s}/…transdrone_container_02…` (4 files) in terran. Base lists these paths with **size 0**, so terran fills an empty stub and nothing real is being replaced.
- `ui/addons/ego_targetmonitor/ui.xml` in SWI, as a loose file over base, root `addon`.

In all 19 non-empty `assets/` cases, the upper file defines the same `macro`/`component` `name` as the file below. If the game appended instead of replacing, it would therefore see a **duplicate definition**, not new content.

## Diff collisions (for context)

These are `<diff>` files at an existing path, and rule 2 covers them: `assets` 276, `md` 230, `libraries` 163, `aiscripts` 33, `maps` 11, `cutscenes` 6, `t` 4, `index` 2.

## Non-XML collisions (not judged)

`assets` 549, `libraries` 35, `md` 11, `cutscenes` 7, `music` 1. The `libraries`/`md` hits are mostly `.xsd`/`.xsl`/`.dtd`/`.css` schema and tooling files, plus a few extensionless SWI files.

## Conclusion

Rule 5 is exercised outside the known folders in **`assets/`** (19 real overrides, from DLCs and SWI, all same root and same macro/component name) and in **`ui/addons/<addon>/ui.xml`** (1, SWI). The in-game probe [#29](https://github.com/ecarlste/x4-modkit/issues/29) needs to run. It should probe:

1. `assets/` macro files: replace, or append with first-definition-wins? Example: a single-macro file whose changed property shows in game or in the log.
2. `ui/addons/<addon>/ui.xml`.
3. A control folder whose outcome shows in the log.

The `index/` hits are the DLCs' own index files and are already a known rule. The scan found no other top folder with non-diff XML collisions.
