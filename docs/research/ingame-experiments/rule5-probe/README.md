# Rule-5 probe: does a non-diff file at an existing path replace or append, outside libraries/md/aiscripts? (x4-modkit#29)

Run on 2026-12-02 on X4 8.00 (590967) with the DLCs and SWI, NoSteam, on its own profile `90000501`, under the shared game lock. One plain launch. The probe set is `assets/` and `ui/addons/<addon>/ui.xml`, the folders that the rule-5 scan (x4-modkit#28) found, plus `aiscripts/` as a control.

- `build.mjs <outdir> <install dir> <pirates-gamestarts.xml>` builds six throwaway extensions. It reads the base macro files from the install's catalogs at build time, so no game file is committed.
  - **Host:** gamestart, autostart, a readout of UI globals before `NewGame`, one MD script per ship macro (it creates the ship and prints `exists` and `maxhull`), and quit.
  - **S1** (loose): `assets/units/size_s/macros/ship_par_s_fighter_01_b_macro.xml` holds only a new macro, `x4mk_s1_macro` (hull 1111), plus an `index/macros.xml` diff entry pointing the new name at that path. If the file replaced the base file, the base macro would disappear. If it appended, both would exist.
  - **S2** (loose): a full copy of `ship_arg_s_fighter_01_b_macro` with hull 2222, the real-stack pattern. The base value is 3800.
  - **S2p**: the same as S2, but packed in `ext_01.cat`, on `ship_tel_s_fighter_01_b_macro` with hull 3333. The base value is 4600.
  - **U1** (loose): `ui/addons/ego_debug/ui.xml` lists only the extension's own Lua, which sets the global `X4MK_U1`. Base `debug.lua` is the only definer of `DebugConfig` and `ToReprString`.
  - **A1** (loose control): the `aiscripts/move.race.xml` from x4-modkit#24, which is known to append and log at load.
  - **C** (control): an untouched macro, `ship_arg_s_heavyfighter_01_b_macro` (5300), to rule out a hull multiplier.
- `run.sh <pirates-gamestarts.xml>` installs them and turns on only SWI, the DLCs and the probes in the profile. It then launches the game once, saves the log and removes the extensions.
- `run-plain.excerpt.log` holds the relevant lines. Each `Failed to verify the file signature` line marks an unsigned file that the game read.

The results are in the resolution comment on the issue.
