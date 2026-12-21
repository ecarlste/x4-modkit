## Bench: 272-1-clone-x-rerun → 272-2-npm-cache-x

Mean ± sample SD. A change smaller than the two SDs added together is marked within noise.

| Workflow | Before (s) | After (s) | Change |
|---|---:|---:|---:|
| npm ci | 7.77 ± 1.12 | 6.72 ± 0.078 | -14% (within noise) |
| probe: node -e 0 | 0.069 ± 0.016 | 0.070 ± 0.013 | +1% (within noise) |
| probe: runner --help (no compile cache) | 0.165 ± 0.007 | 0.159 ± 0.002 | -3% (within noise) |
| probe: runner --help (warm compile cache) | 0.104 ± 0.001 | 0.103 ± 0.001 | -0% (within noise) |
| probe: bash -c : | 0.040 ± 0.000 | 0.040 ± 0.001 | +1% (within noise) |
| probe: git --version | 0.054 ± 0.000 | 0.054 ± 0.001 | +0% (within noise) |
| git status | 0.069 ± 0.002 | 0.068 ± 0.000 | -1% (within noise) |
| git log | 0.058 ± 0.000 | 0.058 ± 0.001 | -0% (within noise) |
| git diff | 0.069 ± 0.001 | 0.069 ± 0.000 | -1% (within noise) |
| git worktree list | 0.060 ± 0.001 | 0.060 ± 0.001 | -0% (within noise) |
| git fetch | 0.447 ± 0.012 | 0.455 ± 0.015 | +2% (within noise) |
| SessionStart hook | 3.88 ± 0.044 | 3.85 ± 0.033 | -1% (within noise) |
| npm run typecheck | 0.903 ± 0.008 | 0.905 ± 0.012 | +0% (within noise) |
| npm run contract | 5.12 ± 0.034 | 5.10 ± 0.023 | -0% (within noise) |
| npm test | 147.9 ± 0.118 | 147.0 ± 0.338 | -1% |
| git commit | 0.098 ± 0.003 | 0.096 ± 0.002 | -2% (within noise) |
| git switch | 0.085 ± 0.002 | 0.084 ± 0.002 | -1% (within noise) |

**Before**

- **Run:** 272-1-clone-x-rerun, 2026-12-20T15:24:04.8838813-07:00, windows 26H2 build 26300.10251
- **Clone:** `X:\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone X:\ (ReFS), TEMP C:\ (NTFS), npm cache C:\ (NTFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

**After**

- **Run:** 272-2-npm-cache-x, 2026-12-20T15:37:42.8577412-07:00, windows 26H2 build 26300.10251
- **Clone:** `X:\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone X:\ (ReFS), TEMP C:\ (NTFS), npm cache X:\ (ReFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

### The 10 slowest test files

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 52.7 | |
| `scripts/test/session-start-sync.test.ts` | 46.1 | |
| `packages/runner/test/run.test.ts` | 26.3 | |
| `scripts/test/release.test.ts` | 21.3 | |
| `packages/runner/test/manual.test.ts` | 15.0 | |
| `packages/mcp/test/packed-bin.test.ts` | 13.8 | |
| `packages/runner/test/tests-xml.test.ts` | 12.7 | |
| `packages/runner/test/game-lock.test.ts` | 12.7 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.70 | |
| `packages/runner/test/deploy.test.ts` | 7.54 | |

<details><summary>All 83 test files</summary>

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 52.7 | |
| `scripts/test/session-start-sync.test.ts` | 46.1 | |
| `packages/runner/test/run.test.ts` | 26.3 | |
| `scripts/test/release.test.ts` | 21.3 | |
| `packages/runner/test/manual.test.ts` | 15.0 | |
| `packages/mcp/test/packed-bin.test.ts` | 13.8 | |
| `packages/runner/test/tests-xml.test.ts` | 12.7 | |
| `packages/runner/test/game-lock.test.ts` | 12.7 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.70 | |
| `packages/runner/test/deploy.test.ts` | 7.54 | |
| `packages/mcp/test/cache.test.ts` | 6.63 | |
| `packages/mcp/test/get-merged-file-tool.test.ts` | 5.95 | |
| `scripts/test/run-evals.test.ts` | 5.82 | |
| `packages/core/test/check-patches.test.ts` | 5.43 | |
| `scripts/test/publish.test.ts` | 5.14 | |
| `contract/tests/mcp.test.ts` | 4.34 | |
| `packages/mcp/test/check-references-tool.test.ts` | 4.29 | |
| `packages/mcp/test/read-log-tool.test.ts` | 4.21 | |
| `packages/runner/test/packed-bin.test.ts` | 4.00 | |
| `packages/mcp/test/stack-tool.test.ts` | 3.96 | |
| `packages/runner/test/preflight.test.ts` | 3.77 | |
| `packages/mcp/test/config-tool.test.ts` | 2.90 | |
| `packages/mcp/test/find-id-tool.test.ts` | 2.89 | |
| `packages/mcp/test/schema-tool.test.ts` | 2.62 | |
| `packages/mcp/test/check-layer-files-tool.test.ts` | 2.55 | |
| `contract/tests/runner.test.ts` | 2.20 | |
| `scripts/test/line-endings.test.ts` | 2.06 | |
| `packages/core/test/harvest.test.ts` | 1.97 | |
| `scripts/test/plugin-lint.test.ts` | 1.75 | |
| `packages/core/test/merge-layers.test.ts` | 1.67 | |
| `packages/mcp/test/list-files-tool.test.ts` | 1.65 | |
| `packages/core/test/merged-file.test.ts` | 1.65 | |
| `packages/core/test/check-layer-files.test.ts` | 1.58 | |
| `packages/runner/test/tests-xsd.test.ts` | 1.10 | |
| `scripts/test/demo-gif.test.ts` | 1.07 | |
| `packages/core/test/schema.test.ts` | 0.939 | |
| `packages/core/test/config.test.ts` | 0.904 | |
| `packages/core/test/stack.test.ts` | 0.844 | |
| `packages/core/test/id-index.test.ts` | 0.663 | |
| `packages/runner/test/real-game/fixture.test.ts` | 0.662 | |
| `packages/core/test/merged-text.test.ts` | 0.641 | |
| `packages/core/test/malformed-files.test.ts` | 0.573 | |
| `packages/core/test/check-references.test.ts` | 0.525 | |
| `packages/core/test/diff-lint.test.ts` | 0.505 | |
| `scripts/test/lockfiles.test.ts` | 0.491 | |
| `packages/core/test/check-log.test.ts` | 0.467 | |
| `scripts/test/pass-bar.test.ts` | 0.431 | |
| `packages/mcp/test/server.test.ts` | 0.417 | |
| `packages/core/test/xpath-fast-path.test.ts` | 0.411 | |
| `packages/core/test/allowlist.test.ts` | 0.280 | |
| `packages/core/test/fingerprint.test.ts` | 0.256 | |
| `packages/core/test/text-references.test.ts` | 0.233 | |
| `packages/core/test/install-log.test.ts` | 0.184 | |
| `packages/core/test/sources.test.ts` | 0.162 | |
| `contract/tests/core.test.ts` | 0.127 | |
| `packages/core/test/read-log.test.ts` | 0.108 | |
| `packages/core/test/check-game-tests.test.ts` | 0.104 | |
| `packages/core/test/merge-order.test.ts` | 0.075 | |
| `packages/core/test/judge-game-tests.test.ts` | 0.056 | |
| `packages/core/test/judge-log.test.ts` | 0.051 | |
| `scripts/test/plugin-snapshot.test.ts` | 0.050 | |
| `scripts/test/evals-workflow.test.ts` | 0.045 | |
| `packages/core/test/testing.test.ts` | 0.042 | |
| `scripts/test/gate.test.ts` | 0.033 | |
| `scripts/test/classify.test.ts` | 0.026 | |
| `packages/core/test/published-schemas.test.ts` | 0.022 | |
| `packages/core/test/coverage.test.ts` | 0.021 | |
| `scripts/test/eval-mock-tools.test.ts` | 0.017 | |
| `packages/core/test/judge-outcomes.test.ts` | 0.013 | |
| `packages/core/test/judge-references.test.ts` | 0.008 | |
| `packages/core/test/paths.test.ts` | 0.008 | |
| `scripts/test/demo-render.test.ts` | 0.006 | |
| `packages/runner/test/win32-processes.test.ts` | 0.006 | |
| `scripts/test/changelog.test.ts` | 0.006 | |
| `packages/runner/test/harness.test.ts` | 0.006 | |
| `packages/core/test/zod.test.ts` | 0.006 | |
| `packages/mcp/test/manifests.test.ts` | 0.004 | |
| `scripts/test/demo-record.test.ts` | 0.004 | |
| `packages/runner/test/published-schemas.test.ts` | 0.003 | |
| `packages/core/test/runtime-dependencies.test.ts` | 0.003 | |
| `packages/runner/test/process.test.ts` | 0.002 | |
| `scripts/test/eval-workspace.test.ts` | 0.000 | |
| `packages/runner/test/windows-stubs.test.ts` | 0.000 | |

</details>
