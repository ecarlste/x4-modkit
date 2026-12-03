# Text and subfolder probe (x4-modkit#35)

Run on 2026-12-02 on X4 8.00 (590967) with the DLCs and SWI 0.91, NoSteam, on its own profile `90000501`, under the shared game lock. One plain launch, English (`l044`).

- `build.mjs <outdir> <pirates-gamestarts.xml>` builds six throwaway extensions. Every probe file is hand-written, and no game file is read or committed.
  - **Host:** gamestart, autostart, one MD cue per readout (`readtext.{p}.{t}`, `md.<Script>.<Cue>.state` or `ware.<id>.name`) and quit. It depends on SWI and every probe, so it loads last.
  - **T1:** a `t/0001-l044.xml` diff that adds a second page `1002` (base has it) with `t2` (base "Goodbye") and a new `t9901`.
  - **T2:** one `t/0001-l044.xml` diff with a page holding `t1` twice, and page `1790102` twice (`t1` in both, `t3` only in the first, `t2` only in the second).
  - **T3:** only a neutral `t/0001.xml` diff, adding page `1790201` and a duplicate page `1002` with `t20`. **T3n:** only a neutral non-diff `<language>` `t/0001.xml`.
  - **S1:** `md/x4mksub/x4mk_sub.xml`, `libraries/x4mksub/wares.xml` and `t/x4mksub/0001-l044.xml`, each next to a top-level control (`md/x4mk_subctl.xml`, `libraries/wares.xml`).
  - Real SWI readouts: `{1021,3}`, a page only SWI's neutral file has (`{101475,100}`), and two scripts that only exist in SWI's `md/temp/`.
- `run.sh <pirates-gamestarts.xml>` installs them, turns on only SWI, the DLCs and the probes, launches once, saves the log and removes the extensions. Run it under `x4-pirates-life-mod/tools/game-lock.sh`.
- `run-plain.excerpt.log` holds the relevant lines. A `Failed to verify the file signature` line marks an unsigned file the game read. A text id the game can't find prints as `=ReadText<p>-<t>=`.

The results are in the resolution comment on the issue.
