## Bench: 272-2-npm-cache-x → 272-2b-filters

Mean ± sample SD. A change smaller than the two SDs added together is marked within noise.

| Workflow | Before (s) | After (s) | Change |
|---|---:|---:|---:|
| npm ci | 6.72 ± 0.078 | 7.73 ± 1.30 | +15% (within noise) |
| probe: node -e 0 | 0.070 ± 0.013 | 0.050 ± 0.002 | -29% |
| probe: runner --help (no compile cache) | 0.159 ± 0.002 | 0.184 ± 0.004 | +15% |
| probe: runner --help (warm compile cache) | 0.103 ± 0.001 | 0.111 ± 0.005 | +7% |
| probe: bash -c : | 0.040 ± 0.001 | 0.039 ± 0.002 | -3% (within noise) |
| probe: git --version | 0.054 ± 0.001 | 0.053 ± 0.002 | -2% (within noise) |
| git status | 0.068 ± 0.000 | 0.069 ± 0.002 | +2% (within noise) |
| git log | 0.058 ± 0.001 | 0.058 ± 0.001 | -0% (within noise) |
| git diff | 0.069 ± 0.000 | 0.069 ± 0.002 | +0% (within noise) |
| git worktree list | 0.060 ± 0.001 | 0.060 ± 0.001 | +0% (within noise) |
| git fetch | 0.455 ± 0.015 | 0.543 ± 0.064 | +19% |
| SessionStart hook | 3.85 ± 0.033 | 3.92 ± 0.080 | +2% (within noise) |
| npm run typecheck | 0.905 ± 0.012 | 0.988 ± 0.013 | +9% |
| npm run contract | 5.10 ± 0.023 | 5.66 ± 0.049 | +11% |
| npm test | 147.0 ± 0.338 | 144.0 ± 0.034 | -2% |
| git commit | 0.096 ± 0.002 | 0.099 ± 0.001 | +3% (within noise) |
| git switch | 0.084 ± 0.002 | 0.087 ± 0.001 | +3% (within noise) |

**Before**

- **Run:** 272-2-npm-cache-x, 2026-12-20T15:37:42.8577412-07:00, windows 26H2 build 26300.10251
- **Clone:** `X:\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone X:\ (ReFS), TEMP C:\ (NTFS), npm cache X:\ (ReFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

**After**

- **Run:** 272-2b-filters, 2026-12-20T16:40:50.6390203-07:00, windows 26H2 build 26300.10251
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
| `scripts/test/merge-into-integration.test.ts` | 52.8 | |
| `scripts/test/session-start-sync.test.ts` | 46.4 | |
| `packages/runner/test/run.test.ts` | 24.4 | |
| `scripts/test/release.test.ts` | 21.3 | |
| `packages/runner/test/manual.test.ts` | 14.1 | |
| `packages/mcp/test/packed-bin.test.ts` | 14.1 | |
| `packages/runner/test/tests-xml.test.ts` | 12.9 | |
| `packages/runner/test/game-lock.test.ts` | 12.7 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.74 | |
| `packages/runner/test/deploy.test.ts` | 7.19 | |

<details><summary>All 83 test files</summary>

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 52.8 | |
| `scripts/test/session-start-sync.test.ts` | 46.4 | |
| `packages/runner/test/run.test.ts` | 24.4 | |
| `scripts/test/release.test.ts` | 21.3 | |
| `packages/runner/test/manual.test.ts` | 14.1 | |
| `packages/mcp/test/packed-bin.test.ts` | 14.1 | |
| `packages/runner/test/tests-xml.test.ts` | 12.9 | |
| `packages/runner/test/game-lock.test.ts` | 12.7 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.74 | |
| `packages/runner/test/deploy.test.ts` | 7.19 | |
| `packages/mcp/test/cache.test.ts` | 7.18 | |
| `packages/core/test/check-patches.test.ts` | 6.19 | |
| `packages/mcp/test/get-merged-file-tool.test.ts` | 6.10 | |
| `scripts/test/run-evals.test.ts` | 5.91 | |
| `scripts/test/publish.test.ts` | 5.08 | |
| `contract/tests/mcp.test.ts` | 4.70 | |
| `packages/mcp/test/read-log-tool.test.ts` | 4.37 | |
| `packages/mcp/test/check-references-tool.test.ts` | 4.17 | |
| `packages/runner/test/packed-bin.test.ts` | 4.02 | |
| `packages/mcp/test/stack-tool.test.ts` | 3.91 | |
| `packages/runner/test/preflight.test.ts` | 3.74 | |
| `packages/mcp/test/find-id-tool.test.ts` | 2.85 | |
| `packages/mcp/test/config-tool.test.ts` | 2.82 | |
| `packages/mcp/test/schema-tool.test.ts` | 2.74 | |
| `packages/mcp/test/check-layer-files-tool.test.ts` | 2.73 | |
| `contract/tests/runner.test.ts` | 2.45 | |
| `packages/core/test/merged-file.test.ts` | 2.13 | |
| `scripts/test/line-endings.test.ts` | 2.03 | |
| `packages/core/test/merge-layers.test.ts` | 1.68 | |
| `packages/mcp/test/list-files-tool.test.ts` | 1.67 | |
| `packages/core/test/check-layer-files.test.ts` | 1.59 | |
| `scripts/test/plugin-lint.test.ts` | 1.58 | |
| `packages/core/test/harvest.test.ts` | 1.41 | |
| `scripts/test/demo-gif.test.ts` | 1.20 | |
| `packages/runner/test/tests-xsd.test.ts` | 1.10 | |
| `packages/core/test/stack.test.ts` | 0.895 | |
| `packages/core/test/config.test.ts` | 0.871 | |
| `packages/core/test/schema.test.ts` | 0.826 | |
| `packages/core/test/id-index.test.ts` | 0.776 | |
| `packages/runner/test/real-game/fixture.test.ts` | 0.612 | |
| `packages/core/test/check-references.test.ts` | 0.557 | |
| `packages/core/test/diff-lint.test.ts` | 0.531 | |
| `packages/core/test/merged-text.test.ts` | 0.510 | |
| `scripts/test/lockfiles.test.ts` | 0.477 | |
| `packages/core/test/check-log.test.ts` | 0.442 | |
| `packages/core/test/xpath-fast-path.test.ts` | 0.437 | |
| `scripts/test/pass-bar.test.ts` | 0.437 | |
| `packages/core/test/malformed-files.test.ts` | 0.406 | |
| `packages/mcp/test/server.test.ts` | 0.397 | |
| `packages/core/test/text-references.test.ts` | 0.314 | |
| `packages/core/test/allowlist.test.ts` | 0.283 | |
| `packages/core/test/fingerprint.test.ts` | 0.231 | |
| `contract/tests/core.test.ts` | 0.193 | |
| `packages/core/test/install-log.test.ts` | 0.192 | |
| `packages/core/test/sources.test.ts` | 0.172 | |
| `packages/core/test/read-log.test.ts` | 0.121 | |
| `packages/core/test/check-game-tests.test.ts` | 0.083 | |
| `packages/core/test/merge-order.test.ts` | 0.070 | |
| `scripts/test/plugin-snapshot.test.ts` | 0.061 | |
| `packages/core/test/judge-game-tests.test.ts` | 0.059 | |
| `packages/core/test/judge-log.test.ts` | 0.052 | |
| `scripts/test/evals-workflow.test.ts` | 0.030 | |
| `packages/core/test/testing.test.ts` | 0.026 | |
| `scripts/test/gate.test.ts` | 0.026 | |
| `scripts/test/classify.test.ts` | 0.025 | |
| `packages/core/test/coverage.test.ts` | 0.021 | |
| `scripts/test/eval-mock-tools.test.ts` | 0.021 | |
| `packages/core/test/published-schemas.test.ts` | 0.020 | |
| `packages/core/test/judge-outcomes.test.ts` | 0.013 | |
| `packages/core/test/judge-references.test.ts` | 0.008 | |
| `scripts/test/changelog.test.ts` | 0.007 | |
| `packages/core/test/paths.test.ts` | 0.006 | |
| `packages/runner/test/win32-processes.test.ts` | 0.006 | |
| `scripts/test/demo-render.test.ts` | 0.006 | |
| `packages/core/test/zod.test.ts` | 0.006 | |
| `packages/mcp/test/manifests.test.ts` | 0.005 | |
| `packages/runner/test/harness.test.ts` | 0.005 | |
| `scripts/test/demo-record.test.ts` | 0.004 | |
| `packages/runner/test/published-schemas.test.ts` | 0.003 | |
| `packages/core/test/runtime-dependencies.test.ts` | 0.003 | |
| `packages/runner/test/process.test.ts` | 0.002 | |
| `scripts/test/eval-workspace.test.ts` | 0.000 | |
| `packages/runner/test/windows-stubs.test.ts` | 0.000 | |

</details>
