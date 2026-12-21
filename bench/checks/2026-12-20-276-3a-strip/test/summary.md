## Bench: 276-3a-strip

- **Run:** 276-3a-strip, 2026-12-20T20:54:08.1396208-07:00, windows 26H2 build 26300.10251
- **Clone:** `X:\workspace\x4-modkit-bench\.claude\worktrees\bench-276` at `e5b0871` on `bench-276`, 12 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone X:\ (ReFS), TEMP X:\ (ReFS), npm cache X:\ (ReFS), compile cache X:\ (ReFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

| Workflow | Runs | Mean (s) | SD (s) | Min (s) | Max (s) | Failed |
|---|---:|---:|---:|---:|---:|---:|
| npm test | 2 | 120.3 | 0.271 | 120.1 | 120.5 |  |

### The 10 slowest test files

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 36.3 | |
| `scripts/test/session-start-sync.test.ts` | 31.1 | |
| `packages/runner/test/run.test.ts` | 22.0 | |
| `packages/runner/test/game-lock.test.ts` | 12.6 | |
| `scripts/test/release.test.ts` | 12.6 | |
| `packages/runner/test/manual.test.ts` | 12.4 | |
| `packages/runner/test/tests-xml.test.ts` | 12.3 | |
| `packages/mcp/test/packed-bin.test.ts` | 12.1 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.24 | |
| `packages/runner/test/deploy.test.ts` | 6.69 | |

<details><summary>All 83 test files</summary>

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 36.3 | |
| `scripts/test/session-start-sync.test.ts` | 31.1 | |
| `packages/runner/test/run.test.ts` | 22.0 | |
| `packages/runner/test/game-lock.test.ts` | 12.6 | |
| `scripts/test/release.test.ts` | 12.6 | |
| `packages/runner/test/manual.test.ts` | 12.4 | |
| `packages/runner/test/tests-xml.test.ts` | 12.3 | |
| `packages/mcp/test/packed-bin.test.ts` | 12.1 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.24 | |
| `packages/runner/test/deploy.test.ts` | 6.69 | |
| `packages/mcp/test/cache.test.ts` | 6.34 | |
| `packages/mcp/test/get-merged-file-tool.test.ts` | 5.81 | |
| `scripts/test/run-evals.test.ts` | 5.17 | |
| `scripts/test/publish.test.ts` | 4.83 | |
| `contract/tests/mcp.test.ts` | 4.09 | |
| `packages/mcp/test/read-log-tool.test.ts` | 4.01 | |
| `packages/mcp/test/check-references-tool.test.ts` | 3.90 | |
| `packages/runner/test/packed-bin.test.ts` | 3.78 | |
| `packages/mcp/test/stack-tool.test.ts` | 3.73 | |
| `packages/core/test/check-patches.test.ts` | 3.62 | |
| `packages/runner/test/preflight.test.ts` | 3.59 | |
| `packages/mcp/test/config-tool.test.ts` | 2.73 | |
| `packages/mcp/test/schema-tool.test.ts` | 2.67 | |
| `packages/mcp/test/find-id-tool.test.ts` | 2.64 | |
| `packages/mcp/test/check-layer-files-tool.test.ts` | 2.57 | |
| `contract/tests/runner.test.ts` | 2.13 | |
| `packages/mcp/test/list-files-tool.test.ts` | 1.50 | |
| `packages/core/test/harvest.test.ts` | 1.10 | |
| `packages/runner/test/tests-xsd.test.ts` | 1.08 | |
| `scripts/test/demo-gif.test.ts` | 1.04 | |
| `scripts/test/plugin-lint.test.ts` | 1.00 | |
| `packages/core/test/merge-layers.test.ts` | 0.980 | |
| `scripts/test/line-endings.test.ts` | 0.898 | |
| `packages/core/test/merged-file.test.ts` | 0.761 | |
| `packages/core/test/check-layer-files.test.ts` | 0.729 | |
| `packages/core/test/config.test.ts` | 0.556 | |
| `packages/core/test/check-references.test.ts` | 0.536 | |
| `packages/core/test/schema.test.ts` | 0.536 | |
| `packages/runner/test/real-game/fixture.test.ts` | 0.497 | |
| `scripts/test/lockfiles.test.ts` | 0.432 | |
| `packages/core/test/xpath-fast-path.test.ts` | 0.410 | |
| `packages/core/test/stack.test.ts` | 0.399 | |
| `packages/mcp/test/server.test.ts` | 0.395 | |
| `scripts/test/pass-bar.test.ts` | 0.315 | |
| `packages/core/test/id-index.test.ts` | 0.314 | |
| `packages/core/test/merged-text.test.ts` | 0.279 | |
| `packages/core/test/diff-lint.test.ts` | 0.260 | |
| `packages/core/test/malformed-files.test.ts` | 0.245 | |
| `packages/core/test/check-log.test.ts` | 0.228 | |
| `packages/core/test/read-log.test.ts` | 0.174 | |
| `packages/core/test/text-references.test.ts` | 0.137 | |
| `packages/core/test/sources.test.ts` | 0.136 | |
| `packages/core/test/fingerprint.test.ts` | 0.136 | |
| `packages/core/test/check-game-tests.test.ts` | 0.113 | |
| `packages/core/test/install-log.test.ts` | 0.106 | |
| `packages/core/test/allowlist.test.ts` | 0.093 | |
| `contract/tests/core.test.ts` | 0.061 | |
| `packages/core/test/judge-game-tests.test.ts` | 0.059 | |
| `packages/core/test/merge-order.test.ts` | 0.057 | |
| `packages/core/test/judge-log.test.ts` | 0.053 | |
| `scripts/test/evals-workflow.test.ts` | 0.040 | |
| `scripts/test/plugin-snapshot.test.ts` | 0.036 | |
| `scripts/test/classify.test.ts` | 0.025 | |
| `packages/core/test/coverage.test.ts` | 0.022 | |
| `packages/core/test/published-schemas.test.ts` | 0.018 | |
| `packages/core/test/testing.test.ts` | 0.018 | |
| `packages/core/test/judge-outcomes.test.ts` | 0.017 | |
| `scripts/test/gate.test.ts` | 0.016 | |
| `scripts/test/eval-mock-tools.test.ts` | 0.015 | |
| `packages/core/test/judge-references.test.ts` | 0.008 | |
| `packages/core/test/paths.test.ts` | 0.006 | |
| `scripts/test/demo-render.test.ts` | 0.006 | |
| `packages/runner/test/win32-processes.test.ts` | 0.006 | |
| `scripts/test/changelog.test.ts` | 0.006 | |
| `packages/core/test/zod.test.ts` | 0.006 | |
| `packages/runner/test/harness.test.ts` | 0.005 | |
| `packages/mcp/test/manifests.test.ts` | 0.005 | |
| `scripts/test/demo-record.test.ts` | 0.004 | |
| `packages/runner/test/published-schemas.test.ts` | 0.003 | |
| `packages/core/test/runtime-dependencies.test.ts` | 0.003 | |
| `packages/runner/test/process.test.ts` | 0.002 | |
| `scripts/test/eval-workspace.test.ts` | 0.000 | |
| `packages/runner/test/windows-stubs.test.ts` | 0.000 | |

</details>
