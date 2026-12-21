## Bench: 276-2-control → 280-dev

Mean ± sample SD. A change smaller than the two SDs added together is marked within noise.

| Workflow | Before (s) | After (s) | Change |
|---|---:|---:|---:|
| npm test | 119.5 ± 0.397 | 119.4 ± 0.679 | -0% (within noise) |

**Before**

- **Run:** 276-2-control, 2026-12-20T20:47:20.8374313-07:00, windows 26H2 build 26300.10251
- **Clone:** `X:\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone X:\ (ReFS), TEMP X:\ (ReFS), npm cache X:\ (ReFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

**After**

- **Run:** 280-dev, 2026-12-21T08:47:58.5572518-07:00, windows 26H2 build 26300.10251
- **Clone:** `X:\workspace\x4-modkit` at `71f405f` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone X:\ (ReFS), TEMP X:\ (ReFS), npm cache X:\ (ReFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

### The 10 slowest test files

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 36.2 | |
| `scripts/test/session-start-sync.test.ts` | 31.5 | |
| `packages/runner/test/run.test.ts` | 21.5 | |
| `scripts/test/release.test.ts` | 12.7 | |
| `packages/mcp/test/packed-bin.test.ts` | 12.6 | |
| `packages/runner/test/game-lock.test.ts` | 12.5 | |
| `packages/runner/test/manual.test.ts` | 12.3 | |
| `packages/runner/test/tests-xml.test.ts` | 12.1 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.38 | |
| `packages/runner/test/deploy.test.ts` | 6.57 | |

<details><summary>All 83 test files</summary>

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 36.2 | |
| `scripts/test/session-start-sync.test.ts` | 31.5 | |
| `packages/runner/test/run.test.ts` | 21.5 | |
| `scripts/test/release.test.ts` | 12.7 | |
| `packages/mcp/test/packed-bin.test.ts` | 12.6 | |
| `packages/runner/test/game-lock.test.ts` | 12.5 | |
| `packages/runner/test/manual.test.ts` | 12.3 | |
| `packages/runner/test/tests-xml.test.ts` | 12.1 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.38 | |
| `packages/runner/test/deploy.test.ts` | 6.57 | |
| `packages/mcp/test/cache.test.ts` | 6.36 | |
| `packages/mcp/test/get-merged-file-tool.test.ts` | 5.68 | |
| `scripts/test/run-evals.test.ts` | 5.13 | |
| `scripts/test/publish.test.ts` | 4.61 | |
| `packages/core/test/check-patches.test.ts` | 4.50 | |
| `packages/mcp/test/read-log-tool.test.ts` | 4.02 | |
| `packages/mcp/test/check-references-tool.test.ts` | 3.92 | |
| `contract/tests/mcp.test.ts` | 3.83 | |
| `packages/runner/test/packed-bin.test.ts` | 3.69 | |
| `packages/mcp/test/stack-tool.test.ts` | 3.63 | |
| `packages/runner/test/preflight.test.ts` | 3.52 | |
| `packages/mcp/test/config-tool.test.ts` | 2.81 | |
| `packages/mcp/test/find-id-tool.test.ts` | 2.67 | |
| `packages/mcp/test/check-layer-files-tool.test.ts` | 2.61 | |
| `packages/mcp/test/schema-tool.test.ts` | 2.60 | |
| `contract/tests/runner.test.ts` | 2.05 | |
| `packages/core/test/harvest.test.ts` | 1.53 | |
| `packages/core/test/merged-file.test.ts` | 1.51 | |
| `packages/mcp/test/list-files-tool.test.ts` | 1.48 | |
| `packages/core/test/check-layer-files.test.ts` | 1.31 | |
| `packages/runner/test/tests-xsd.test.ts` | 1.12 | |
| `scripts/test/demo-gif.test.ts` | 1.08 | |
| `packages/core/test/merge-layers.test.ts` | 0.951 | |
| `scripts/test/line-endings.test.ts` | 0.829 | |
| `scripts/test/plugin-lint.test.ts` | 0.775 | |
| `packages/core/test/schema.test.ts` | 0.642 | |
| `packages/runner/test/real-game/fixture.test.ts` | 0.484 | |
| `scripts/test/pass-bar.test.ts` | 0.445 | |
| `packages/mcp/test/server.test.ts` | 0.427 | |
| `packages/core/test/check-references.test.ts` | 0.427 | |
| `packages/core/test/id-index.test.ts` | 0.395 | |
| `packages/core/test/xpath-fast-path.test.ts` | 0.392 | |
| `scripts/test/lockfiles.test.ts` | 0.388 | |
| `packages/core/test/stack.test.ts` | 0.352 | |
| `packages/core/test/malformed-files.test.ts` | 0.347 | |
| `packages/core/test/config.test.ts` | 0.299 | |
| `packages/core/test/fingerprint.test.ts` | 0.296 | |
| `packages/core/test/merged-text.test.ts` | 0.289 | |
| `packages/core/test/diff-lint.test.ts` | 0.289 | |
| `packages/core/test/text-references.test.ts` | 0.230 | |
| `packages/core/test/check-log.test.ts` | 0.184 | |
| `packages/core/test/sources.test.ts` | 0.179 | |
| `packages/core/test/install-log.test.ts` | 0.124 | |
| `scripts/test/evals-workflow.test.ts` | 0.068 | |
| `contract/tests/core.test.ts` | 0.068 | |
| `packages/core/test/allowlist.test.ts` | 0.064 | |
| `packages/core/test/check-game-tests.test.ts` | 0.060 | |
| `packages/core/test/judge-game-tests.test.ts` | 0.059 | |
| `packages/core/test/merge-order.test.ts` | 0.058 | |
| `packages/core/test/judge-log.test.ts` | 0.049 | |
| `scripts/test/plugin-snapshot.test.ts` | 0.043 | |
| `packages/core/test/read-log.test.ts` | 0.034 | |
| `packages/core/test/testing.test.ts` | 0.026 | |
| `scripts/test/classify.test.ts` | 0.025 | |
| `packages/core/test/coverage.test.ts` | 0.021 | |
| `packages/core/test/published-schemas.test.ts` | 0.020 | |
| `scripts/test/eval-mock-tools.test.ts` | 0.017 | |
| `scripts/test/gate.test.ts` | 0.016 | |
| `packages/core/test/judge-outcomes.test.ts` | 0.015 | |
| `packages/core/test/judge-references.test.ts` | 0.007 | |
| `packages/core/test/zod.test.ts` | 0.006 | |
| `packages/core/test/paths.test.ts` | 0.006 | |
| `packages/runner/test/win32-processes.test.ts` | 0.006 | |
| `scripts/test/demo-render.test.ts` | 0.006 | |
| `scripts/test/changelog.test.ts` | 0.006 | |
| `packages/mcp/test/manifests.test.ts` | 0.005 | |
| `packages/runner/test/harness.test.ts` | 0.005 | |
| `scripts/test/demo-record.test.ts` | 0.004 | |
| `packages/runner/test/published-schemas.test.ts` | 0.003 | |
| `packages/core/test/runtime-dependencies.test.ts` | 0.003 | |
| `packages/runner/test/process.test.ts` | 0.002 | |
| `scripts/test/eval-workspace.test.ts` | 0.000 | |
| `packages/runner/test/windows-stubs.test.ts` | 0.000 | |

</details>
