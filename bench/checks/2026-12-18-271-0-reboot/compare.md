## Bench: 270-high-performance → 271-0-reboot

Mean ± sample SD. A change smaller than the two SDs added together is marked within noise.

| Workflow | Before (s) | After (s) | Change |
|---|---:|---:|---:|
| npm ci | 8.68 ± 0.275 | 8.23 ± 0.084 | -5% |
| probe: node -e 0 | 0.056 ± 0.001 | 0.051 ± 0.001 | -9% |
| probe: runner --help (no compile cache) | 0.171 ± 0.002 | 0.165 ± 0.002 | -4% |
| probe: runner --help (warm compile cache) | 0.111 ± 0.002 | 0.104 ± 0.002 | -7% |
| probe: bash -c : | 0.044 ± 0.000 | 0.038 ± 0.000 | -13% |
| probe: git --version | 0.058 ± 0.002 | 0.052 ± 0.001 | -10% |
| git status | 0.079 ± 0.003 | 0.070 ± 0.001 | -11% |
| git log | 0.063 ± 0.001 | 0.058 ± 0.001 | -9% |
| git diff | 0.075 ± 0.001 | 0.069 ± 0.001 | -8% |
| git worktree list | 0.066 ± 0.002 | 0.059 ± 0.000 | -11% |
| git fetch | 0.468 ± 0.010 | 0.517 ± 0.109 | +10% (within noise) |
| SessionStart hook | 6.44 ± 0.039 | 3.74 ± 0.122 | -42% |
| npm run typecheck | 1.01 ± 0.011 | 0.944 ± 0.008 | -6% |
| npm run contract | 5.62 ± 0.029 | 5.32 ± 0.052 | -5% |
| npm test | 149.4 ± 1.04 (2 failed) | 147.9 ± 1.70 | -1% (within noise) |
| git commit | 0.111 ± 0.001 | 0.108 ± 0.006 | -3% (within noise) |
| git switch | 0.098 ± 0.003 | 0.091 ± 0.003 | -7% |

**Before**

- **Run:** 270-high-performance, 2026-12-18T15:42:28.4915321-07:00, windows 26H2 build 26300.9974
- **Clone:** `E:\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 2133 MT/s, 8 GB at 2133 MT/s, 8 GB at 2133 MT/s, 8 GB at 2133 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone E:\ (NTFS), TEMP C:\ (NTFS), npm cache C:\ (NTFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

**After**

- **Run:** 271-0-reboot, 2026-12-18T20:29:09.5782180-07:00, windows 26H2 build 26300.10251
- **Clone:** `E:\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 2133 MT/s, 8 GB at 2133 MT/s, 8 GB at 2133 MT/s, 8 GB at 2133 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone E:\ (NTFS), TEMP C:\ (NTFS), npm cache C:\ (NTFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

### The 10 slowest test files

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 52.2 | |
| `scripts/test/session-start-sync.test.ts` | 45.8 | |
| `packages/runner/test/run.test.ts` | 26.3 | |
| `scripts/test/release.test.ts` | 20.8 | |
| `packages/runner/test/manual.test.ts` | 15.0 | |
| `packages/mcp/test/packed-bin.test.ts` | 14.4 | |
| `packages/runner/test/game-lock.test.ts` | 12.7 | |
| `packages/runner/test/tests-xml.test.ts` | 12.6 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 8.74 | |
| `packages/runner/test/deploy.test.ts` | 7.93 | |

<details><summary>All 83 test files</summary>

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 52.2 | |
| `scripts/test/session-start-sync.test.ts` | 45.8 | |
| `packages/runner/test/run.test.ts` | 26.3 | |
| `scripts/test/release.test.ts` | 20.8 | |
| `packages/runner/test/manual.test.ts` | 15.0 | |
| `packages/mcp/test/packed-bin.test.ts` | 14.4 | |
| `packages/runner/test/game-lock.test.ts` | 12.7 | |
| `packages/runner/test/tests-xml.test.ts` | 12.6 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 8.74 | |
| `packages/runner/test/deploy.test.ts` | 7.93 | |
| `packages/mcp/test/cache.test.ts` | 7.07 | |
| `packages/core/test/check-patches.test.ts` | 6.47 | |
| `packages/mcp/test/get-merged-file-tool.test.ts` | 6.09 | |
| `scripts/test/run-evals.test.ts` | 5.65 | |
| `scripts/test/publish.test.ts` | 4.89 | |
| `packages/runner/test/packed-bin.test.ts` | 4.87 | |
| `contract/tests/mcp.test.ts` | 4.77 | |
| `packages/mcp/test/check-references-tool.test.ts` | 4.55 | |
| `packages/mcp/test/read-log-tool.test.ts` | 4.36 | |
| `packages/mcp/test/stack-tool.test.ts` | 4.15 | |
| `packages/runner/test/preflight.test.ts` | 3.78 | |
| `packages/mcp/test/find-id-tool.test.ts` | 2.97 | |
| `packages/mcp/test/config-tool.test.ts` | 2.92 | |
| `packages/mcp/test/check-layer-files-tool.test.ts` | 2.86 | |
| `packages/mcp/test/schema-tool.test.ts` | 2.76 | |
| `contract/tests/runner.test.ts` | 2.29 | |
| `scripts/test/line-endings.test.ts` | 1.96 | |
| `packages/core/test/harvest.test.ts` | 1.95 | |
| `packages/core/test/check-layer-files.test.ts` | 1.77 | |
| `packages/mcp/test/list-files-tool.test.ts` | 1.70 | |
| `packages/core/test/merged-file.test.ts` | 1.52 | |
| `scripts/test/plugin-lint.test.ts` | 1.42 | |
| `scripts/test/demo-gif.test.ts` | 1.13 | |
| `packages/runner/test/tests-xsd.test.ts` | 1.12 | |
| `packages/core/test/merge-layers.test.ts` | 1.09 | |
| `packages/core/test/config.test.ts` | 0.951 | |
| `packages/core/test/stack.test.ts` | 0.766 | |
| `packages/core/test/diff-lint.test.ts` | 0.665 | |
| `packages/runner/test/real-game/fixture.test.ts` | 0.664 | |
| `packages/core/test/schema.test.ts` | 0.649 | |
| `packages/core/test/check-log.test.ts` | 0.575 | |
| `packages/core/test/check-references.test.ts` | 0.570 | |
| `scripts/test/lockfiles.test.ts` | 0.527 | |
| `packages/core/test/id-index.test.ts` | 0.523 | |
| `packages/mcp/test/server.test.ts` | 0.470 | |
| `packages/core/test/malformed-files.test.ts` | 0.469 | |
| `packages/core/test/merged-text.test.ts` | 0.408 | |
| `packages/core/test/xpath-fast-path.test.ts` | 0.391 | |
| `scripts/test/pass-bar.test.ts` | 0.376 | |
| `packages/core/test/allowlist.test.ts` | 0.314 | |
| `packages/core/test/fingerprint.test.ts` | 0.289 | |
| `packages/core/test/install-log.test.ts` | 0.286 | |
| `packages/core/test/text-references.test.ts` | 0.270 | |
| `packages/core/test/sources.test.ts` | 0.176 | |
| `contract/tests/core.test.ts` | 0.134 | |
| `packages/core/test/read-log.test.ts` | 0.117 | |
| `packages/core/test/check-game-tests.test.ts` | 0.093 | |
| `scripts/test/plugin-snapshot.test.ts` | 0.089 | |
| `packages/core/test/merge-order.test.ts` | 0.083 | |
| `packages/core/test/judge-game-tests.test.ts` | 0.056 | |
| `packages/core/test/judge-log.test.ts` | 0.050 | |
| `packages/core/test/testing.test.ts` | 0.040 | |
| `scripts/test/evals-workflow.test.ts` | 0.035 | |
| `scripts/test/gate.test.ts` | 0.034 | |
| `scripts/test/classify.test.ts` | 0.027 | |
| `packages/core/test/coverage.test.ts` | 0.023 | |
| `packages/core/test/published-schemas.test.ts` | 0.017 | |
| `packages/core/test/judge-outcomes.test.ts` | 0.014 | |
| `scripts/test/eval-mock-tools.test.ts` | 0.012 | |
| `packages/core/test/zod.test.ts` | 0.008 | |
| `packages/core/test/judge-references.test.ts` | 0.007 | |
| `packages/core/test/paths.test.ts` | 0.007 | |
| `packages/runner/test/win32-processes.test.ts` | 0.006 | |
| `scripts/test/changelog.test.ts` | 0.006 | |
| `scripts/test/demo-render.test.ts` | 0.005 | |
| `packages/mcp/test/manifests.test.ts` | 0.005 | |
| `packages/runner/test/harness.test.ts` | 0.005 | |
| `scripts/test/demo-record.test.ts` | 0.004 | |
| `packages/runner/test/published-schemas.test.ts` | 0.003 | |
| `packages/core/test/runtime-dependencies.test.ts` | 0.003 | |
| `packages/runner/test/process.test.ts` | 0.002 | |
| `scripts/test/eval-workspace.test.ts` | 0.000 | |
| `packages/runner/test/windows-stubs.test.ts` | 0.000 | |

</details>
