## Bench: 0-before → 1-clone

Mean ± sample SD. A change smaller than the two SDs added together is marked within noise.

| Workflow | Before (s) | After (s) | Change |
|---|---:|---:|---:|
| npm test | 130.6 ± 1.10 | 129.4 ± 0.240 | -1% (within noise) |

**Before**

- **Run:** 0-before, 2026-12-20T18:41:20.8823715-07:00, windows 26H2 build 26300.10251
- **Clone:** `X:\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone X:\ (ReFS), TEMP X:\ (ReFS), npm cache X:\ (ReFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

**After**

- **Run:** 1-clone, 2026-12-20T18:48:41.3269394-07:00, windows 26H2 build 26300.10251
- **Clone:** `X:\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone X:\ (ReFS), TEMP X:\ (ReFS), npm cache X:\ (ReFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

### The 10 slowest test files

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 45.7 | |
| `scripts/test/session-start-sync.test.ts` | 42.1 | |
| `packages/runner/test/run.test.ts` | 21.7 | |
| `scripts/test/release.test.ts` | 18.7 | |
| `packages/runner/test/manual.test.ts` | 12.7 | |
| `packages/runner/test/game-lock.test.ts` | 12.5 | |
| `packages/runner/test/tests-xml.test.ts` | 12.1 | |
| `packages/mcp/test/packed-bin.test.ts` | 12.0 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.15 | |
| `packages/runner/test/deploy.test.ts` | 6.64 | |

<details><summary>All 83 test files</summary>

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 45.7 | |
| `scripts/test/session-start-sync.test.ts` | 42.1 | |
| `packages/runner/test/run.test.ts` | 21.7 | |
| `scripts/test/release.test.ts` | 18.7 | |
| `packages/runner/test/manual.test.ts` | 12.7 | |
| `packages/runner/test/game-lock.test.ts` | 12.5 | |
| `packages/runner/test/tests-xml.test.ts` | 12.1 | |
| `packages/mcp/test/packed-bin.test.ts` | 12.0 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.15 | |
| `packages/runner/test/deploy.test.ts` | 6.64 | |
| `packages/mcp/test/cache.test.ts` | 6.23 | |
| `packages/mcp/test/get-merged-file-tool.test.ts` | 5.70 | |
| `scripts/test/run-evals.test.ts` | 4.94 | |
| `scripts/test/publish.test.ts` | 4.51 | |
| `packages/mcp/test/read-log-tool.test.ts` | 3.96 | |
| `packages/core/test/check-patches.test.ts` | 3.87 | |
| `contract/tests/mcp.test.ts` | 3.87 | |
| `packages/mcp/test/check-references-tool.test.ts` | 3.82 | |
| `packages/runner/test/packed-bin.test.ts` | 3.73 | |
| `packages/mcp/test/stack-tool.test.ts` | 3.63 | |
| `packages/runner/test/preflight.test.ts` | 3.54 | |
| `packages/mcp/test/find-id-tool.test.ts` | 2.83 | |
| `packages/mcp/test/config-tool.test.ts` | 2.64 | |
| `packages/mcp/test/schema-tool.test.ts` | 2.61 | |
| `packages/mcp/test/check-layer-files-tool.test.ts` | 2.51 | |
| `contract/tests/runner.test.ts` | 2.03 | |
| `packages/mcp/test/list-files-tool.test.ts` | 1.51 | |
| `packages/core/test/harvest.test.ts` | 1.14 | |
| `packages/runner/test/tests-xsd.test.ts` | 1.10 | |
| `scripts/test/line-endings.test.ts` | 1.09 | |
| `scripts/test/plugin-lint.test.ts` | 1.08 | |
| `scripts/test/demo-gif.test.ts` | 1.08 | |
| `packages/core/test/merged-file.test.ts` | 0.944 | |
| `packages/core/test/check-layer-files.test.ts` | 0.889 | |
| `packages/core/test/merge-layers.test.ts` | 0.858 | |
| `packages/core/test/config.test.ts` | 0.530 | |
| `packages/runner/test/real-game/fixture.test.ts` | 0.504 | |
| `packages/core/test/xpath-fast-path.test.ts` | 0.433 | |
| `packages/mcp/test/server.test.ts` | 0.427 | |
| `scripts/test/pass-bar.test.ts` | 0.412 | |
| `packages/core/test/schema.test.ts` | 0.390 | |
| `packages/core/test/stack.test.ts` | 0.372 | |
| `packages/core/test/malformed-files.test.ts` | 0.358 | |
| `scripts/test/lockfiles.test.ts` | 0.347 | |
| `packages/core/test/check-log.test.ts` | 0.340 | |
| `packages/core/test/id-index.test.ts` | 0.337 | |
| `packages/core/test/text-references.test.ts` | 0.326 | |
| `packages/core/test/merged-text.test.ts` | 0.313 | |
| `packages/core/test/check-references.test.ts` | 0.298 | |
| `packages/core/test/diff-lint.test.ts` | 0.297 | |
| `packages/core/test/fingerprint.test.ts` | 0.129 | |
| `packages/core/test/install-log.test.ts` | 0.107 | |
| `packages/core/test/allowlist.test.ts` | 0.097 | |
| `packages/core/test/sources.test.ts` | 0.091 | |
| `packages/core/test/check-game-tests.test.ts` | 0.083 | |
| `contract/tests/core.test.ts` | 0.081 | |
| `packages/core/test/merge-order.test.ts` | 0.075 | |
| `scripts/test/plugin-snapshot.test.ts` | 0.066 | |
| `packages/core/test/judge-game-tests.test.ts` | 0.056 | |
| `packages/core/test/judge-log.test.ts` | 0.052 | |
| `packages/core/test/read-log.test.ts` | 0.048 | |
| `scripts/test/gate.test.ts` | 0.026 | |
| `scripts/test/evals-workflow.test.ts` | 0.026 | |
| `scripts/test/classify.test.ts` | 0.025 | |
| `packages/core/test/coverage.test.ts` | 0.021 | |
| `packages/core/test/testing.test.ts` | 0.021 | |
| `packages/core/test/published-schemas.test.ts` | 0.018 | |
| `packages/core/test/judge-outcomes.test.ts` | 0.013 | |
| `scripts/test/eval-mock-tools.test.ts` | 0.011 | |
| `packages/core/test/judge-references.test.ts` | 0.008 | |
| `packages/core/test/zod.test.ts` | 0.008 | |
| `packages/core/test/paths.test.ts` | 0.006 | |
| `scripts/test/demo-render.test.ts` | 0.006 | |
| `packages/runner/test/win32-processes.test.ts` | 0.006 | |
| `scripts/test/changelog.test.ts` | 0.006 | |
| `packages/runner/test/harness.test.ts` | 0.005 | |
| `scripts/test/demo-record.test.ts` | 0.005 | |
| `packages/mcp/test/manifests.test.ts` | 0.004 | |
| `packages/runner/test/published-schemas.test.ts` | 0.003 | |
| `packages/core/test/runtime-dependencies.test.ts` | 0.003 | |
| `packages/runner/test/process.test.ts` | 0.002 | |
| `scripts/test/eval-workspace.test.ts` | 0.000 | |
| `packages/runner/test/windows-stubs.test.ts` | 0.000 | |

</details>
