## Bench: 276-0-before → 276-1-compile-cache

Mean ± sample SD. A change smaller than the two SDs added together is marked within noise.

| Workflow | Before (s) | After (s) | Change |
|---|---:|---:|---:|
| npm test | 121.7 ± 2.05 | 120.1 ± 0.158 | -1% (within noise) |

**Before**

- **Run:** 276-0-before, 2026-12-20T20:31:39.4001365-07:00, windows 26H2 build 26300.10251
- **Clone:** `X:\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone X:\ (ReFS), TEMP X:\ (ReFS), npm cache X:\ (ReFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

**After**

- **Run:** 276-1-compile-cache, 2026-12-20T20:39:09.2201440-07:00, windows 26H2 build 26300.10251
- **Clone:** `X:\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone X:\ (ReFS), TEMP X:\ (ReFS), npm cache X:\ (ReFS), compile cache X:\ (ReFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

### The 10 slowest test files

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 36.1 | |
| `scripts/test/session-start-sync.test.ts` | 31.2 | |
| `packages/runner/test/run.test.ts` | 21.9 | |
| `scripts/test/release.test.ts` | 13.1 | |
| `packages/runner/test/game-lock.test.ts` | 12.5 | |
| `packages/runner/test/manual.test.ts` | 12.4 | |
| `packages/mcp/test/packed-bin.test.ts` | 12.4 | |
| `packages/runner/test/tests-xml.test.ts` | 12.1 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.44 | |
| `packages/runner/test/deploy.test.ts` | 6.68 | |

<details><summary>All 83 test files</summary>

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 36.1 | |
| `scripts/test/session-start-sync.test.ts` | 31.2 | |
| `packages/runner/test/run.test.ts` | 21.9 | |
| `scripts/test/release.test.ts` | 13.1 | |
| `packages/runner/test/game-lock.test.ts` | 12.5 | |
| `packages/runner/test/manual.test.ts` | 12.4 | |
| `packages/mcp/test/packed-bin.test.ts` | 12.4 | |
| `packages/runner/test/tests-xml.test.ts` | 12.1 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.44 | |
| `packages/runner/test/deploy.test.ts` | 6.68 | |
| `packages/mcp/test/cache.test.ts` | 6.36 | |
| `packages/mcp/test/get-merged-file-tool.test.ts` | 5.78 | |
| `scripts/test/run-evals.test.ts` | 5.29 | |
| `scripts/test/publish.test.ts` | 4.65 | |
| `packages/core/test/check-patches.test.ts` | 4.07 | |
| `packages/mcp/test/read-log-tool.test.ts` | 4.00 | |
| `packages/mcp/test/check-references-tool.test.ts` | 3.94 | |
| `packages/runner/test/packed-bin.test.ts` | 3.91 | |
| `contract/tests/mcp.test.ts` | 3.91 | |
| `packages/mcp/test/stack-tool.test.ts` | 3.74 | |
| `packages/runner/test/preflight.test.ts` | 3.57 | |
| `packages/mcp/test/find-id-tool.test.ts` | 2.85 | |
| `packages/mcp/test/config-tool.test.ts` | 2.76 | |
| `packages/mcp/test/schema-tool.test.ts` | 2.66 | |
| `packages/mcp/test/check-layer-files-tool.test.ts` | 2.65 | |
| `contract/tests/runner.test.ts` | 2.10 | |
| `packages/mcp/test/list-files-tool.test.ts` | 1.61 | |
| `scripts/test/plugin-lint.test.ts` | 1.35 | |
| `packages/core/test/merged-file.test.ts` | 1.10 | |
| `packages/runner/test/tests-xsd.test.ts` | 1.08 | |
| `scripts/test/demo-gif.test.ts` | 1.04 | |
| `packages/core/test/check-layer-files.test.ts` | 1.01 | |
| `packages/core/test/harvest.test.ts` | 0.964 | |
| `scripts/test/line-endings.test.ts` | 0.780 | |
| `packages/core/test/merge-layers.test.ts` | 0.774 | |
| `packages/core/test/schema.test.ts` | 0.677 | |
| `packages/runner/test/real-game/fixture.test.ts` | 0.496 | |
| `packages/core/test/id-index.test.ts` | 0.495 | |
| `packages/core/test/check-log.test.ts` | 0.481 | |
| `packages/core/test/config.test.ts` | 0.428 | |
| `packages/core/test/stack.test.ts` | 0.422 | |
| `packages/mcp/test/server.test.ts` | 0.415 | |
| `scripts/test/lockfiles.test.ts` | 0.407 | |
| `packages/core/test/diff-lint.test.ts` | 0.390 | |
| `packages/core/test/xpath-fast-path.test.ts` | 0.338 | |
| `packages/core/test/malformed-files.test.ts` | 0.322 | |
| `scripts/test/pass-bar.test.ts` | 0.295 | |
| `packages/core/test/check-references.test.ts` | 0.284 | |
| `packages/core/test/merged-text.test.ts` | 0.250 | |
| `packages/core/test/text-references.test.ts` | 0.188 | |
| `packages/core/test/install-log.test.ts` | 0.182 | |
| `packages/core/test/fingerprint.test.ts` | 0.175 | |
| `packages/core/test/check-game-tests.test.ts` | 0.097 | |
| `packages/core/test/allowlist.test.ts` | 0.095 | |
| `packages/core/test/sources.test.ts` | 0.088 | |
| `packages/core/test/merge-order.test.ts` | 0.083 | |
| `packages/core/test/judge-log.test.ts` | 0.067 | |
| `contract/tests/core.test.ts` | 0.063 | |
| `packages/core/test/read-log.test.ts` | 0.055 | |
| `packages/core/test/judge-game-tests.test.ts` | 0.054 | |
| `scripts/test/plugin-snapshot.test.ts` | 0.040 | |
| `scripts/test/evals-workflow.test.ts` | 0.029 | |
| `scripts/test/gate.test.ts` | 0.028 | |
| `packages/core/test/testing.test.ts` | 0.027 | |
| `scripts/test/classify.test.ts` | 0.026 | |
| `packages/core/test/published-schemas.test.ts` | 0.022 | |
| `packages/core/test/coverage.test.ts` | 0.022 | |
| `scripts/test/eval-mock-tools.test.ts` | 0.016 | |
| `packages/core/test/judge-outcomes.test.ts` | 0.015 | |
| `packages/core/test/judge-references.test.ts` | 0.008 | |
| `packages/core/test/paths.test.ts` | 0.007 | |
| `scripts/test/demo-record.test.ts` | 0.006 | |
| `packages/core/test/zod.test.ts` | 0.006 | |
| `scripts/test/changelog.test.ts` | 0.006 | |
| `packages/runner/test/win32-processes.test.ts` | 0.006 | |
| `scripts/test/demo-render.test.ts` | 0.006 | |
| `packages/mcp/test/manifests.test.ts` | 0.006 | |
| `packages/runner/test/harness.test.ts` | 0.005 | |
| `packages/runner/test/published-schemas.test.ts` | 0.003 | |
| `packages/core/test/runtime-dependencies.test.ts` | 0.003 | |
| `packages/runner/test/process.test.ts` | 0.002 | |
| `scripts/test/eval-workspace.test.ts` | 0.000 | |
| `packages/runner/test/windows-stubs.test.ts` | 0.000 | |

</details>
