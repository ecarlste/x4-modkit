## Bench: 272-0-before-e → 272-1-clone-x-rerun

Mean ± sample SD. A change smaller than the two SDs added together is marked within noise.

| Workflow | Before (s) | After (s) | Change |
|---|---:|---:|---:|
| npm ci | 9.25 ± 1.17 | 7.77 ± 1.12 | -16% (within noise) |
| probe: node -e 0 | 0.049 ± 0.001 | 0.069 ± 0.016 | +40% |
| probe: runner --help (no compile cache) | 0.160 ± 0.007 | 0.165 ± 0.007 | +3% (within noise) |
| probe: runner --help (warm compile cache) | 0.101 ± 0.001 | 0.104 ± 0.001 | +3% |
| probe: bash -c : | 0.039 ± 0.003 | 0.040 ± 0.000 | +1% (within noise) |
| probe: git --version | 0.052 ± 0.000 | 0.054 ± 0.000 | +3% |
| git status | 0.071 ± 0.000 | 0.069 ± 0.002 | -3% |
| git log | 0.058 ± 0.000 | 0.058 ± 0.000 | +0% (within noise) |
| git diff | 0.069 ± 0.001 | 0.069 ± 0.001 | +0% (within noise) |
| git worktree list | 0.060 ± 0.001 | 0.060 ± 0.001 | -0% (within noise) |
| git fetch | 0.442 ± 0.015 | 0.447 ± 0.012 | +1% (within noise) |
| SessionStart hook | 3.73 ± 0.026 | 3.88 ± 0.044 | +4% |
| npm run typecheck | 0.904 ± 0.009 | 0.903 ± 0.008 | -0% (within noise) |
| npm run contract | 5.13 ± 0.037 | 5.12 ± 0.034 | -0% (within noise) |
| npm test | 147.1 ± 8.47 | 147.9 ± 0.118 | +1% (within noise) |
| git commit | 0.112 ± 0.002 | 0.098 ± 0.003 | -13% |
| git switch | 0.093 ± 0.003 | 0.085 ± 0.002 | -8% |

**Before**

- **Run:** 272-0-before-e, 2026-12-20T14:58:54.1376313-07:00, windows 26H2 build 26300.10251
- **Clone:** `E:\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone E:\ (NTFS), TEMP C:\ (NTFS), npm cache C:\ (NTFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

**After**

- **Run:** 272-1-clone-x-rerun, 2026-12-20T15:24:04.8838813-07:00, windows 26H2 build 26300.10251
- **Clone:** `X:\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone X:\ (ReFS), TEMP C:\ (NTFS), npm cache C:\ (NTFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

### The 10 slowest test files

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 52.8 | |
| `scripts/test/session-start-sync.test.ts` | 46.4 | |
| `packages/runner/test/run.test.ts` | 26.2 | |
| `scripts/test/release.test.ts` | 21.5 | |
| `packages/runner/test/manual.test.ts` | 15.1 | |
| `packages/mcp/test/packed-bin.test.ts` | 14.3 | |
| `packages/runner/test/game-lock.test.ts` | 12.8 | |
| `packages/runner/test/tests-xml.test.ts` | 12.7 | |
| `packages/runner/test/deploy.test.ts` | 7.57 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.42 | |

<details><summary>All 83 test files</summary>

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 52.8 | |
| `scripts/test/session-start-sync.test.ts` | 46.4 | |
| `packages/runner/test/run.test.ts` | 26.2 | |
| `scripts/test/release.test.ts` | 21.5 | |
| `packages/runner/test/manual.test.ts` | 15.1 | |
| `packages/mcp/test/packed-bin.test.ts` | 14.3 | |
| `packages/runner/test/game-lock.test.ts` | 12.8 | |
| `packages/runner/test/tests-xml.test.ts` | 12.7 | |
| `packages/runner/test/deploy.test.ts` | 7.57 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.42 | |
| `packages/mcp/test/cache.test.ts` | 6.72 | |
| `packages/core/test/check-patches.test.ts` | 6.46 | |
| `packages/mcp/test/get-merged-file-tool.test.ts` | 5.92 | |
| `scripts/test/run-evals.test.ts` | 5.59 | |
| `scripts/test/publish.test.ts` | 4.85 | |
| `packages/runner/test/packed-bin.test.ts` | 4.74 | |
| `contract/tests/mcp.test.ts` | 4.49 | |
| `packages/mcp/test/read-log-tool.test.ts` | 4.28 | |
| `packages/mcp/test/check-references-tool.test.ts` | 4.16 | |
| `packages/mcp/test/stack-tool.test.ts` | 3.89 | |
| `packages/runner/test/preflight.test.ts` | 3.78 | |
| `packages/mcp/test/find-id-tool.test.ts` | 2.83 | |
| `packages/mcp/test/config-tool.test.ts` | 2.75 | |
| `packages/mcp/test/schema-tool.test.ts` | 2.71 | |
| `packages/mcp/test/check-layer-files-tool.test.ts` | 2.70 | |
| `contract/tests/runner.test.ts` | 2.23 | |
| `scripts/test/line-endings.test.ts` | 2.14 | |
| `packages/core/test/harvest.test.ts` | 1.93 | |
| `packages/mcp/test/list-files-tool.test.ts` | 1.65 | |
| `packages/core/test/check-layer-files.test.ts` | 1.64 | |
| `packages/core/test/merged-file.test.ts` | 1.62 | |
| `scripts/test/plugin-lint.test.ts` | 1.49 | |
| `packages/core/test/merge-layers.test.ts` | 1.33 | |
| `scripts/test/demo-gif.test.ts` | 1.20 | |
| `packages/runner/test/tests-xsd.test.ts` | 1.10 | |
| `packages/core/test/config.test.ts` | 0.896 | |
| `packages/core/test/schema.test.ts` | 0.853 | |
| `packages/core/test/stack.test.ts` | 0.703 | |
| `packages/runner/test/real-game/fixture.test.ts` | 0.667 | |
| `packages/core/test/merged-text.test.ts` | 0.658 | |
| `packages/core/test/diff-lint.test.ts` | 0.633 | |
| `packages/core/test/malformed-files.test.ts` | 0.624 | |
| `packages/core/test/check-references.test.ts` | 0.584 | |
| `packages/core/test/check-log.test.ts` | 0.500 | |
| `scripts/test/lockfiles.test.ts` | 0.481 | |
| `packages/mcp/test/server.test.ts` | 0.457 | |
| `scripts/test/pass-bar.test.ts` | 0.424 | |
| `packages/core/test/id-index.test.ts` | 0.420 | |
| `packages/core/test/xpath-fast-path.test.ts` | 0.396 | |
| `packages/core/test/allowlist.test.ts` | 0.294 | |
| `packages/core/test/fingerprint.test.ts` | 0.272 | |
| `packages/core/test/text-references.test.ts` | 0.233 | |
| `packages/core/test/install-log.test.ts` | 0.200 | |
| `packages/core/test/sources.test.ts` | 0.175 | |
| `contract/tests/core.test.ts` | 0.122 | |
| `packages/core/test/read-log.test.ts` | 0.110 | |
| `packages/core/test/merge-order.test.ts` | 0.091 | |
| `scripts/test/plugin-snapshot.test.ts` | 0.087 | |
| `packages/core/test/check-game-tests.test.ts` | 0.086 | |
| `packages/core/test/judge-game-tests.test.ts` | 0.057 | |
| `packages/core/test/judge-log.test.ts` | 0.052 | |
| `scripts/test/evals-workflow.test.ts` | 0.034 | |
| `scripts/test/gate.test.ts` | 0.030 | |
| `packages/core/test/testing.test.ts` | 0.028 | |
| `scripts/test/classify.test.ts` | 0.027 | |
| `scripts/test/eval-mock-tools.test.ts` | 0.021 | |
| `packages/core/test/coverage.test.ts` | 0.020 | |
| `packages/core/test/published-schemas.test.ts` | 0.020 | |
| `packages/core/test/judge-outcomes.test.ts` | 0.013 | |
| `packages/core/test/judge-references.test.ts` | 0.008 | |
| `packages/runner/test/win32-processes.test.ts` | 0.006 | |
| `scripts/test/demo-render.test.ts` | 0.006 | |
| `packages/core/test/paths.test.ts` | 0.006 | |
| `scripts/test/changelog.test.ts` | 0.006 | |
| `packages/core/test/zod.test.ts` | 0.006 | |
| `packages/runner/test/harness.test.ts` | 0.006 | |
| `scripts/test/demo-record.test.ts` | 0.005 | |
| `packages/mcp/test/manifests.test.ts` | 0.004 | |
| `packages/runner/test/published-schemas.test.ts` | 0.003 | |
| `packages/core/test/runtime-dependencies.test.ts` | 0.003 | |
| `packages/runner/test/process.test.ts` | 0.002 | |
| `scripts/test/eval-workspace.test.ts` | 0.000 | |
| `packages/runner/test/windows-stubs.test.ts` | 0.000 | |

</details>
