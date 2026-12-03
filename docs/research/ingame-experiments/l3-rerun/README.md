# Re-run of L3: does a non-diff md/aiscripts file replace the base script? (x4-modkit#24)

Run 2026-12-02 on X4 8.00 (590967) + DLCs + SWI 0.90, NoSteam, own profile `90000501`, under the shared game lock, one plain launch.

- `build.mjs <outdir> <pirates-gamestarts.xml>` builds six throwaway extensions: a host (gamestart, autostart, one checker MD script per cue lookup, the A0 control aiscript, the orders, quit) and one extension per case: M1 (loose `md/plot.xml`, same script name), M1p (packed `md/gs_tutorial.xml`, same name), M2 (new path, base name `GS_Fight`), M3 (base path `md/gs_discover.xml`, new name), A1 (loose `aiscripts/move.race.xml`, same name and order id).
- `run.sh <pirates-gamestarts.xml>` installs them, launches once, saves the log and removes the extensions. The gamestart comes from x4-pirates-life-mod `tests/game/apirateslife_tests/libraries/gamestarts.xml`.
- `run-plain.excerpt.log` has the relevant lines.

The results are in the resolution comment on the issue.
