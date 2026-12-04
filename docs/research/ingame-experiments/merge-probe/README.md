# Merge probe: catalog copies and a relative sel (x4-modkit#65)

Run on 2026-12-03 on X4 8.00 (590967) with the DLCs and SWI 0.91 HF, NoSteam, on its own profile `90000501`, under the shared game lock. Two plain launches gave the same results. The first was without the flags below. The second had `-nocputhrottle -nosoundthrottle`, so the game ran at full speed in the background, and its log is the excerpt. English (`l044`).

- `build.mjs <outdir> <pirates-gamestarts.xml>` builds four throwaway extensions. Every probe file is hand-written, and no game file is read or committed.
  - **C1 (base copies):** no extension. 8.00 ships about 1,245 XML paths in two or more non-empty base catalogs (found with core's catalog reader). In every one, the lower copy's named definitions are a subset of the top copy's, so the game can't show append vs. overlay. It can show which copy wins. The readouts are `macro.entity_betty_macro.isfemale` (01 has no `female`, 05 has `female="1"`) and `macro.weapon_arg_l_destroyer_01_mk1_macro.rawname` (01 `{20105,3001}`, 07 `{20105,3004}`).
  - **C2 (`x4mk_m_cat`):** real SWI 0.91 HF ships no path in both `ext_01` and `ext_02`. Its only overlaps are 13 identical textures in `ext_01` and `subst_01`. So this extension has its own `ext_01.cat` and `ext_02.cat`, both holding `md/x4mk_cat.xml` (same script name, cue `From01` or `From02`) and a `libraries/wares.xml` diff (`x4mk_c01` or `x4mk_c02`, plus `x4mk_cboth` named for its catalog). A control file, `md/x4mk_cat01.xml`, is only in `ext_01`.
  - **R (`x4mk_m_rt`, `x4mk_m_rp`):** this uses #14's setup. The target ships `md/x4mk_rsel.xml`. The patch removes four markers with relative `sel`s (`mdscript/…`, `cues/…`, `.//…`, `descendant::…`), then a control marker with an absolute `sel`. Another control sits in its own script (`x4mk_rselctl.xml`).
  - **Host:** gamestart, autostart, one MD cue per readout, and quit. It depends on every probe.
- `run.sh <pirates-gamestarts.xml>` installs them, turns on only SWI, the DLCs and the probes, launches once, saves the log and removes the extensions. Run it under `x4-pirates-life-mod/tools/game-lock.sh`.
- `run-plain.excerpt.log` holds the relevant lines.

## Results

| Exp | Observed | Conclusion |
|---|---|---|
| C1 | `isfemale` = `1`, `rawname` = `{20105,3004}` | The top catalog's copy wins. |
| C2 | `ware.x4mk_c01` lookup failed. `x4mk_c02` and `x4mk_cboth` came from `ext_02`. Only `From02` ran, with no "Script name already found" line. The `ext_01`-only control ran. | `ext_02`'s copy **replaces** `ext_01`'s whole, by path. `ext_01`'s copy is never read. |
| R | Each relative op logged `No matching node for path '…' in patch file '…'. Skipping node.` and left its marker. Both controls applied. | A relative `sel` matches nothing, whatever its form. |
