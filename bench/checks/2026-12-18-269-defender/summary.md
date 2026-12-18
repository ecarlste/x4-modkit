# Defender performance recording, 2026-12-18

For [Ladder rung: Defender performance recording](https://github.com/ecarlste/x4-modkit/issues/269). `defender-record.ps1` (as administrator) recorded each workflow on its own, using the `Scans.Light` profile that `New-MpPerformanceRecording` uses. `defender-report.ps1` built the tables. The clone was `E:\workspace\x4-modkit-bench` at `e5b0871`, with 11 worktrees, on the Balanced power plan, with no Defender exclusions. `TEMP`, the npm cache and `node.exe` are on C:. The raw `.etl` files and reports stay on the machine: they name unrelated software.

A `grep --version` probe took 0.57 s before the run and 0.66 s after, so Git for Windows' slow `/proc/self/maps` state was off.

## Per workflow

Each workflow ran once. "Covered" is the wall time during which at least one scan of x4-modkit's files, `TEMP`, the npm cache or a process start was running. Overlapping scans count once. It's an upper bound on what scanning can add. Scans on open and at process start hold up the program that triggered them. Scans on close of a newly written file may not, and the exclusion rung measures that.

| Workflow | Wall | Scans | Sum of scan time | Covered, all | Covered, open + process start |
|---|---|---|---|---|---|
| `npm ci` | 9.0 s | 6,396 | 71.7 s | 7.6 s | 0.04 s |
| SessionStart hook | 10.2 s | 26 | 0.15 s | 0.01 s | 0 s |
| `npm run contract` | 7.1 s | 169 | 0.78 s | 0.25 s | 0.06 s |
| `session-start-sync.test.ts` | 65.4 s | 200 | 2.6 s | 0.15 s | 0.02 s |
| `CI=1 npm test` (passed) | 224.6 s | 10,016 | 60.0 s | 24.9 s | 6.8 s |

## Where the time goes

- **`npm ci`:** `node.exe`'s on-close scans of each file it writes into `node_modules`, 6,386 of them. By package: `@microsoft` 11.6 s, `@rushstack` 8.6 s, `zod` 8.3 s, `ajv` 4.3 s, `typescript` 4.0 s. By extension: `.js` 28.9 s, `.ts` 17.3 s, `.map` 9.9 s. The npm cache on C: is read, not scanned (0.4 s).
- **The suite:** two thirds of the scan time is test fixtures in `TEMP`: `x4-mcp-pack-*` 15.1 s (`.ts`, `.js`, `.map` of the packed MCP server), `x4-install-*` 13.3 s (fake game `.xml`, `.dat`, `.cat`), `x4-runner-repo-*` 2.2 s, `x4-release-*` 1.3 s and `x4-runner-*` 1.0 s. Then come `node_modules\.vitest-cache` at 5.3 s, the npm cache at 3.2 s (the pack tests), the clone's own sources at about 4 s, and process-start scans at 2.2 s (59 of them).
- **The hook, the contract gate and the git-heavy test file:** Defender is not their cost. In the hook, no `git.exe` or `bash.exe` start was scanned at all.
- **Background noise:** ASUS Armoury Crate (Aura Wallpaper Service, `asus_framework.exe`) writes logs that Defender scans throughout: 4.4 s in the suite recording and 2.3 s in the test file's. It isn't x4-modkit's, and it is left out of the table's "covered" columns.
