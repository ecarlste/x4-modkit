## Bench: 1-clone → 2-npm-cache

Mean ± sample SD. A change smaller than the two SDs added together is marked within noise.

| Workflow | Before (s) | After (s) | Change |
|---|---:|---:|---:|
| npm test | 129.4 ± 0.240 | 129.4 ± 0.274 | -0% (within noise) |

**Before**

- **Run:** 1-clone, 2026-12-20T18:48:41.3269394-07:00, windows 26H2 build 26300.10251
- **Clone:** `X:\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone X:\ (ReFS), TEMP X:\ (ReFS), npm cache X:\ (ReFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

**After**

- **Run:** 2-npm-cache, 2026-12-20T18:55:57.2398774-07:00, windows 26H2 build 26300.10251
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
| `scripts/test/merge-into-integration.test.ts` | 45.3 | |
| `scripts/test/session-start-sync.test.ts` | 40.1 | |
| `packages/runner/test/run.test.ts` | 21.8 | |
| `scripts/test/release.test.ts` | 18.6 | |
| `packages/runner/test/game-lock.test.ts` | 12.6 | |
| `packages/runner/test/manual.test.ts` | 12.5 | |
| `packages/runner/test/tests-xml.test.ts` | 12.1 | |
| `packages/mcp/test/packed-bin.test.ts` | 11.5 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.06 | |
| `packages/runner/test/deploy.test.ts` | 6.62 | |

<details><summary>All 83 test files</summary>

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 45.3 | |
| `scripts/test/session-start-sync.test.ts` | 40.1 | |
| `packages/runner/test/run.test.ts` | 21.8 | |
| `scripts/test/release.test.ts` | 18.6 | |
| `packages/runner/test/game-lock.test.ts` | 12.6 | |
| `packages/runner/test/manual.test.ts` | 12.5 | |
| `packages/runner/test/tests-xml.test.ts` | 12.1 | |
| `packages/mcp/test/packed-bin.test.ts` | 11.5 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.06 | |
| `packages/runner/test/deploy.test.ts` | 6.62 | |
| `packages/mcp/test/cache.test.ts` | 6.39 | |
| `packages/mcp/test/get-merged-file-tool.test.ts` | 5.65 | |
| `scripts/test/run-evals.test.ts` | 4.80 | |
| `scripts/test/publish.test.ts` | 4.46 | |
| `packages/core/test/check-patches.test.ts` | 4.03 | |
| `packages/mcp/test/read-log-tool.test.ts` | 3.95 | |
| `packages/mcp/test/check-references-tool.test.ts` | 3.93 | |
| `contract/tests/mcp.test.ts` | 3.93 | |
| `packages/mcp/test/stack-tool.test.ts` | 3.72 | |
| `packages/runner/test/packed-bin.test.ts` | 3.71 | |
| `packages/runner/test/preflight.test.ts` | 3.55 | |
| `packages/mcp/test/config-tool.test.ts` | 2.75 | |
| `packages/mcp/test/find-id-tool.test.ts` | 2.71 | |
| `packages/mcp/test/schema-tool.test.ts` | 2.53 | |
| `packages/mcp/test/check-layer-files-tool.test.ts` | 2.49 | |
| `contract/tests/runner.test.ts` | 2.12 | |
| `packages/mcp/test/list-files-tool.test.ts` | 1.53 | |
| `packages/core/test/merged-file.test.ts` | 1.22 | |
| `scripts/test/plugin-lint.test.ts` | 1.18 | |
| `packages/runner/test/tests-xsd.test.ts` | 1.12 | |
| `scripts/test/line-endings.test.ts` | 1.10 | |
| `packages/core/test/harvest.test.ts` | 1.06 | |
| `packages/core/test/check-layer-files.test.ts` | 1.04 | |
| `scripts/test/demo-gif.test.ts` | 1.01 | |
| `packages/core/test/merge-layers.test.ts` | 0.795 | |
| `packages/core/test/schema.test.ts` | 0.581 | |
| `packages/runner/test/real-game/fixture.test.ts` | 0.489 | |
| `packages/core/test/check-references.test.ts` | 0.455 | |
| `packages/mcp/test/server.test.ts` | 0.443 | |
| `packages/core/test/xpath-fast-path.test.ts` | 0.410 | |
| `packages/core/test/id-index.test.ts` | 0.407 | |
| `scripts/test/lockfiles.test.ts` | 0.399 | |
| `packages/core/test/merged-text.test.ts` | 0.370 | |
| `scripts/test/pass-bar.test.ts` | 0.343 | |
| `packages/core/test/check-log.test.ts` | 0.324 | |
| `packages/core/test/fingerprint.test.ts` | 0.300 | |
| `packages/core/test/config.test.ts` | 0.296 | |
| `packages/core/test/diff-lint.test.ts` | 0.294 | |
| `packages/core/test/malformed-files.test.ts` | 0.262 | |
| `packages/core/test/stack.test.ts` | 0.257 | |
| `packages/core/test/text-references.test.ts` | 0.206 | |
| `packages/core/test/install-log.test.ts` | 0.098 | |
| `packages/core/test/allowlist.test.ts` | 0.095 | |
| `packages/core/test/sources.test.ts` | 0.095 | |
| `packages/core/test/check-game-tests.test.ts` | 0.081 | |
| `packages/core/test/read-log.test.ts` | 0.069 | |
| `contract/tests/core.test.ts` | 0.068 | |
| `packages/core/test/judge-game-tests.test.ts` | 0.057 | |
| `packages/core/test/merge-order.test.ts` | 0.054 | |
| `packages/core/test/judge-log.test.ts` | 0.052 | |
| `scripts/test/plugin-snapshot.test.ts` | 0.045 | |
| `scripts/test/evals-workflow.test.ts` | 0.029 | |
| `packages/core/test/testing.test.ts` | 0.028 | |
| `scripts/test/classify.test.ts` | 0.025 | |
| `packages/core/test/coverage.test.ts` | 0.023 | |
| `scripts/test/gate.test.ts` | 0.022 | |
| `packages/core/test/published-schemas.test.ts` | 0.020 | |
| `scripts/test/eval-mock-tools.test.ts` | 0.016 | |
| `packages/core/test/judge-outcomes.test.ts` | 0.015 | |
| `packages/core/test/judge-references.test.ts` | 0.008 | |
| `packages/core/test/paths.test.ts` | 0.008 | |
| `scripts/test/demo-render.test.ts` | 0.006 | |
| `packages/runner/test/win32-processes.test.ts` | 0.006 | |
| `scripts/test/changelog.test.ts` | 0.006 | |
| `packages/core/test/zod.test.ts` | 0.006 | |
| `packages/runner/test/harness.test.ts` | 0.005 | |
| `packages/mcp/test/manifests.test.ts` | 0.004 | |
| `scripts/test/demo-record.test.ts` | 0.004 | |
| `packages/runner/test/published-schemas.test.ts` | 0.003 | |
| `packages/core/test/runtime-dependencies.test.ts` | 0.003 | |
| `packages/runner/test/process.test.ts` | 0.002 | |
| `scripts/test/eval-workspace.test.ts` | 0.000 | |
| `packages/runner/test/windows-stubs.test.ts` | 0.000 | |

</details>
