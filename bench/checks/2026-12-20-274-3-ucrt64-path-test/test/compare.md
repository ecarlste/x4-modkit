## Bench: 274-1b-lang-c-utf8-test → 274-3-ucrt64-path-test

Mean ± sample SD. A change smaller than the two SDs added together is marked within noise.

| Workflow | Before (s) | After (s) | Change |
|---|---:|---:|---:|
| npm test | 120.1 ± 0.418 | 117.0 ± 2.50 | -3% |

**Before**

- **Run:** 274-1b-lang-c-utf8-test, 2026-12-20T20:05:23.6460615-07:00, windows 26H2 build 26300.10251
- **Clone:** `X:\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone X:\ (ReFS), TEMP X:\ (ReFS), npm cache X:\ (ReFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

**After**

- **Run:** 274-3-ucrt64-path-test, 2026-12-20T20:13:27.7911266-07:00, windows 26H2 build 26300.10251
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
| `scripts/test/merge-into-integration.test.ts` | 34.8 | |
| `scripts/test/session-start-sync.test.ts` | 30.4 | |
| `packages/runner/test/run.test.ts` | 21.0 | |
| `packages/mcp/test/packed-bin.test.ts` | 12.7 | |
| `packages/runner/test/game-lock.test.ts` | 12.3 | |
| `packages/runner/test/tests-xml.test.ts` | 11.8 | |
| `packages/runner/test/manual.test.ts` | 11.8 | |
| `scripts/test/release.test.ts` | 10.4 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.65 | |
| `packages/runner/test/deploy.test.ts` | 6.43 | |

<details><summary>All 83 test files</summary>

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 34.8 | |
| `scripts/test/session-start-sync.test.ts` | 30.4 | |
| `packages/runner/test/run.test.ts` | 21.0 | |
| `packages/mcp/test/packed-bin.test.ts` | 12.7 | |
| `packages/runner/test/game-lock.test.ts` | 12.3 | |
| `packages/runner/test/tests-xml.test.ts` | 11.8 | |
| `packages/runner/test/manual.test.ts` | 11.8 | |
| `scripts/test/release.test.ts` | 10.4 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.65 | |
| `packages/runner/test/deploy.test.ts` | 6.43 | |
| `packages/mcp/test/cache.test.ts` | 6.30 | |
| `packages/mcp/test/get-merged-file-tool.test.ts` | 5.82 | |
| `scripts/test/run-evals.test.ts` | 5.43 | |
| `scripts/test/publish.test.ts` | 4.86 | |
| `packages/core/test/check-patches.test.ts` | 4.77 | |
| `packages/mcp/test/stack-tool.test.ts` | 4.00 | |
| `contract/tests/mcp.test.ts` | 3.97 | |
| `packages/mcp/test/read-log-tool.test.ts` | 3.95 | |
| `packages/runner/test/packed-bin.test.ts` | 3.91 | |
| `packages/mcp/test/check-references-tool.test.ts` | 3.88 | |
| `packages/runner/test/preflight.test.ts` | 3.45 | |
| `packages/mcp/test/config-tool.test.ts` | 2.70 | |
| `packages/mcp/test/find-id-tool.test.ts` | 2.65 | |
| `packages/mcp/test/schema-tool.test.ts` | 2.61 | |
| `packages/mcp/test/check-layer-files-tool.test.ts` | 2.61 | |
| `contract/tests/runner.test.ts` | 2.14 | |
| `packages/core/test/harvest.test.ts` | 2.07 | |
| `packages/mcp/test/list-files-tool.test.ts` | 1.53 | |
| `scripts/test/plugin-lint.test.ts` | 1.41 | |
| `packages/core/test/check-layer-files.test.ts` | 1.27 | |
| `packages/runner/test/tests-xsd.test.ts` | 1.15 | |
| `packages/core/test/merge-layers.test.ts` | 1.09 | |
| `scripts/test/demo-gif.test.ts` | 1.08 | |
| `packages/core/test/merged-file.test.ts` | 1.02 | |
| `scripts/test/line-endings.test.ts` | 0.746 | |
| `packages/core/test/id-index.test.ts` | 0.608 | |
| `packages/core/test/merged-text.test.ts` | 0.504 | |
| `packages/core/test/config.test.ts` | 0.490 | |
| `packages/runner/test/real-game/fixture.test.ts` | 0.477 | |
| `scripts/test/pass-bar.test.ts` | 0.450 | |
| `packages/mcp/test/server.test.ts` | 0.436 | |
| `packages/core/test/schema.test.ts` | 0.418 | |
| `packages/core/test/xpath-fast-path.test.ts` | 0.415 | |
| `scripts/test/lockfiles.test.ts` | 0.405 | |
| `packages/core/test/stack.test.ts` | 0.363 | |
| `packages/core/test/check-log.test.ts` | 0.324 | |
| `packages/core/test/diff-lint.test.ts` | 0.271 | |
| `packages/core/test/check-references.test.ts` | 0.250 | |
| `packages/core/test/malformed-files.test.ts` | 0.230 | |
| `packages/core/test/sources.test.ts` | 0.200 | |
| `packages/core/test/allowlist.test.ts` | 0.150 | |
| `packages/core/test/fingerprint.test.ts` | 0.134 | |
| `packages/core/test/text-references.test.ts` | 0.132 | |
| `packages/core/test/install-log.test.ts` | 0.104 | |
| `contract/tests/core.test.ts` | 0.097 | |
| `packages/core/test/judge-game-tests.test.ts` | 0.071 | |
| `packages/core/test/check-game-tests.test.ts` | 0.062 | |
| `packages/core/test/judge-log.test.ts` | 0.055 | |
| `packages/core/test/merge-order.test.ts` | 0.052 | |
| `scripts/test/plugin-snapshot.test.ts` | 0.049 | |
| `packages/core/test/read-log.test.ts` | 0.037 | |
| `packages/core/test/testing.test.ts` | 0.034 | |
| `scripts/test/evals-workflow.test.ts` | 0.027 | |
| `scripts/test/classify.test.ts` | 0.025 | |
| `scripts/test/gate.test.ts` | 0.021 | |
| `packages/core/test/coverage.test.ts` | 0.020 | |
| `scripts/test/eval-mock-tools.test.ts` | 0.019 | |
| `packages/core/test/published-schemas.test.ts` | 0.018 | |
| `packages/core/test/judge-outcomes.test.ts` | 0.013 | |
| `packages/core/test/judge-references.test.ts` | 0.007 | |
| `scripts/test/changelog.test.ts` | 0.006 | |
| `packages/core/test/paths.test.ts` | 0.006 | |
| `packages/core/test/zod.test.ts` | 0.006 | |
| `packages/runner/test/win32-processes.test.ts` | 0.006 | |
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
