# Ladder rung: Node compile cache on the Dev Drive (#276)

One boot (High performance, Armoury Crate stopped except fan control, Steam, SteelSeries GG and Firefox closed), `LANG=C.UTF-8`, the bench clone `X:\workspace\x4-modkit-bench` at `e5b0871` with its 10 worktrees, on the earlier rungs' setup (clone, npm cache and `TEMP` on `X:`, the clone's Defender exclusion). Node v26.15.1, npm 11.21.3. Groups `probes`, `npm-ci`, `typecheck`, `contract`, `test`; `-SlowRuns 2`, 10 runs for the rest. The cache was `X:\packages\node-compile-cache`, emptied before step 1; it held 1,602 files (9.1 MB) after it.

| Step | `NODE_COMPILE_CACHE` | Suite (s) | `npm ci` (s) | typecheck (s) | contract (s) | `runner --help` |
|---|---|---:|---:|---:|---:|---:|
| 0 | unset | 121.7 | 2.22 | 0.884 | 4.57 | 162 ms cold / 109 ms warm |
| 1 | `X:\packages\node-compile-cache` | 120.1 | 2.30 | 0.885 | 4.41 | — |
| 2 (control) | unset | 119.5 | 5.48* | 1.03† | 4.88† | 161 / 106 |

\* One run at 8.6 s, npm's bulk audit request (#272); the other 2.32 s. † The control's first 4–6 runs were slow and the rest matched step 0; noise, not the cache.

Steps 3a–3c ran only the suite, in a throwaway worktree of the bench clone (12 worktrees), all with the cache set:

| Step | Runner test helpers | Suite (s) |
|---|---|---:|
| 3a | strip `NODE_COMPILE_CACHE` (as on `main`) | 120.3 |
| 3b | pass it through (`3b-passthrough.diff`) | **110.3** |
| 3c (control) | strip it | 120.3 |

Per-file, the passthrough's 10 s sits in the runner files: `tests-xml` −3.1 s, `run` −2.7 s, `manual` −1.6 s, `game-lock` −1.1 s, `preflight` −0.9 s, `contract/tests/runner` −0.8 s, `deploy` −0.8 s (sum of file deltas 8.6 s).

Results: `2026-12-20-276-*`, with `compare.md` beside each compared group.
