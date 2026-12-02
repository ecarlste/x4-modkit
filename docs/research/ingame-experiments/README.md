# In-game diff and load-order experiments (x4-modkit#14)

Run 2026-12-02 on X4 8.00 (590967) + DLCs + SWI 0.90 (`starwarsmod_m1`), NoSteam, own profile `90000501`, under the shared game lock.

- `build.mjs` builds the nine throwaway extensions (`x4mk_*`). The gamestart is copied from x4-pirates-life-mod's game-test start, which is not in this repo, so `pirates-gamestarts.xml` has to sit next to the script.
- `run.sh` installs them, launches twice (plain, then `-prefersinglefiles`), saves each `debuglog.txt`, and removes the extensions.
- `run*.excerpt.log` contain the relevant lines from each run's log: every `x4mk` line and every patch, duplicate and MD-skip error.

The results are in the resolution comment on the issue.
