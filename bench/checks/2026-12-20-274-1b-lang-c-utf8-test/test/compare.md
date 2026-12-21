## Bench: 274-0-before-test → 274-1b-lang-c-utf8-test

Mean ± sample SD. A change smaller than the two SDs added together is marked within noise.

| Workflow | Before (s) | After (s) | Change |
|---|---:|---:|---:|
| npm test | 130.5 ± 0.612 | 120.1 ± 0.418 | -8% |

**Before**

- **Run:** 274-0-before-test, 2026-12-20T19:58:41.2690667-07:00, windows 26H2 build 26300.10251
- **Clone:** `X:\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone X:\ (ReFS), TEMP X:\ (ReFS), npm cache X:\ (ReFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

**After**

- **Run:** 274-1b-lang-c-utf8-test, 2026-12-20T20:05:23.6460615-07:00, windows 26H2 build 26300.10251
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
| `scripts/test/merge-into-integration.test.ts` | 35.9 | |
| `scripts/test/session-start-sync.test.ts` | 31.7 | |
| `packages/runner/test/run.test.ts` | 21.6 | |
| `scripts/test/release.test.ts` | 12.6 | |
| `packages/runner/test/game-lock.test.ts` | 12.5 | |
| `packages/runner/test/manual.test.ts` | 12.5 | |
| `packages/mcp/test/packed-bin.test.ts` | 12.5 | |
| `packages/runner/test/tests-xml.test.ts` | 12.4 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.22 | |
| `packages/runner/test/deploy.test.ts` | 6.67 | |

<details><summary>All 83 test files</summary>

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 35.9 | |
| `scripts/test/session-start-sync.test.ts` | 31.7 | |
| `packages/runner/test/run.test.ts` | 21.6 | |
| `scripts/test/release.test.ts` | 12.6 | |
| `packages/runner/test/game-lock.test.ts` | 12.5 | |
| `packages/runner/test/manual.test.ts` | 12.5 | |
| `packages/mcp/test/packed-bin.test.ts` | 12.5 | |
| `packages/runner/test/tests-xml.test.ts` | 12.4 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.22 | |
| `packages/runner/test/deploy.test.ts` | 6.67 | |
| `packages/mcp/test/cache.test.ts` | 6.42 | |
| `packages/mcp/test/get-merged-file-tool.test.ts` | 6.14 | |
| `scripts/test/run-evals.test.ts` | 5.24 | |
| `scripts/test/publish.test.ts` | 4.63 | |
| `packages/core/test/check-patches.test.ts` | 4.22 | |
| `packages/mcp/test/read-log-tool.test.ts` | 4.08 | |
| `packages/mcp/test/check-references-tool.test.ts` | 3.89 | |
| `contract/tests/mcp.test.ts` | 3.88 | |
| `packages/runner/test/packed-bin.test.ts` | 3.74 | |
| `packages/mcp/test/stack-tool.test.ts` | 3.72 | |
| `packages/runner/test/preflight.test.ts` | 3.55 | |
| `packages/mcp/test/find-id-tool.test.ts` | 2.72 | |
| `packages/mcp/test/check-layer-files-tool.test.ts` | 2.64 | |
| `packages/mcp/test/config-tool.test.ts` | 2.62 | |
| `packages/mcp/test/schema-tool.test.ts` | 2.62 | |
| `contract/tests/runner.test.ts` | 2.06 | |
| `packages/mcp/test/list-files-tool.test.ts` | 1.88 | |
| `packages/core/test/harvest.test.ts` | 1.41 | |
| `packages/runner/test/tests-xsd.test.ts` | 1.11 | |
| `scripts/test/plugin-lint.test.ts` | 1.06 | |
| `packages/core/test/check-layer-files.test.ts` | 1.04 | |
| `scripts/test/demo-gif.test.ts` | 0.986 | |
| `packages/core/test/merged-file.test.ts` | 0.874 | |
| `packages/core/test/merge-layers.test.ts` | 0.782 | |
| `scripts/test/line-endings.test.ts` | 0.773 | |
| `packages/core/test/schema.test.ts` | 0.574 | |
| `packages/core/test/diff-lint.test.ts` | 0.553 | |
| `packages/core/test/check-references.test.ts` | 0.509 | |
| `packages/runner/test/real-game/fixture.test.ts` | 0.494 | |
| `packages/core/test/merged-text.test.ts` | 0.447 | |
| `packages/mcp/test/server.test.ts` | 0.441 | |
| `packages/core/test/xpath-fast-path.test.ts` | 0.401 | |
| `scripts/test/pass-bar.test.ts` | 0.388 | |
| `packages/core/test/stack.test.ts` | 0.366 | |
| `scripts/test/lockfiles.test.ts` | 0.365 | |
| `packages/core/test/config.test.ts` | 0.324 | |
| `packages/core/test/malformed-files.test.ts` | 0.288 | |
| `packages/core/test/id-index.test.ts` | 0.234 | |
| `packages/core/test/check-log.test.ts` | 0.202 | |
| `packages/core/test/text-references.test.ts` | 0.189 | |
| `packages/core/test/sources.test.ts` | 0.113 | |
| `packages/core/test/fingerprint.test.ts` | 0.111 | |
| `packages/core/test/install-log.test.ts` | 0.091 | |
| `packages/core/test/allowlist.test.ts` | 0.080 | |
| `packages/core/test/check-game-tests.test.ts` | 0.069 | |
| `packages/core/test/judge-game-tests.test.ts` | 0.062 | |
| `contract/tests/core.test.ts` | 0.061 | |
| `packages/core/test/merge-order.test.ts` | 0.059 | |
| `packages/core/test/judge-log.test.ts` | 0.056 | |
| `scripts/test/plugin-snapshot.test.ts` | 0.051 | |
| `packages/core/test/read-log.test.ts` | 0.041 | |
| `scripts/test/evals-workflow.test.ts` | 0.037 | |
| `scripts/test/classify.test.ts` | 0.026 | |
| `scripts/test/gate.test.ts` | 0.022 | |
| `packages/core/test/coverage.test.ts` | 0.022 | |
| `packages/core/test/testing.test.ts` | 0.021 | |
| `scripts/test/eval-mock-tools.test.ts` | 0.021 | |
| `packages/core/test/judge-outcomes.test.ts` | 0.016 | |
| `packages/core/test/published-schemas.test.ts` | 0.015 | |
| `packages/core/test/zod.test.ts` | 0.009 | |
| `packages/core/test/judge-references.test.ts` | 0.008 | |
| `scripts/test/demo-render.test.ts` | 0.007 | |
| `packages/core/test/paths.test.ts` | 0.006 | |
| `packages/runner/test/win32-processes.test.ts` | 0.006 | |
| `packages/mcp/test/manifests.test.ts` | 0.006 | |
| `scripts/test/changelog.test.ts` | 0.005 | |
| `scripts/test/demo-record.test.ts` | 0.005 | |
| `packages/runner/test/published-schemas.test.ts` | 0.005 | |
| `packages/runner/test/harness.test.ts` | 0.005 | |
| `packages/core/test/runtime-dependencies.test.ts` | 0.003 | |
| `packages/runner/test/process.test.ts` | 0.002 | |
| `scripts/test/eval-workspace.test.ts` | 0.000 | |
| `packages/runner/test/windows-stubs.test.ts` | 0.000 | |

</details>
