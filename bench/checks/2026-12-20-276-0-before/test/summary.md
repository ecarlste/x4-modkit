## Bench: 276-0-before

- **Run:** 276-0-before, 2026-12-20T20:31:39.4001365-07:00, windows 26H2 build 26300.10251
- **Clone:** `X:\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone X:\ (ReFS), TEMP X:\ (ReFS), npm cache X:\ (ReFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

| Workflow | Runs | Mean (s) | SD (s) | Min (s) | Max (s) | Failed |
|---|---:|---:|---:|---:|---:|---:|
| npm test | 2 | 121.7 | 2.05 | 120.2 | 123.1 |  |

### The 10 slowest test files

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 37.7 | |
| `scripts/test/session-start-sync.test.ts` | 33.0 | |
| `packages/runner/test/run.test.ts` | 21.8 | |
| `scripts/test/release.test.ts` | 13.3 | |
| `packages/mcp/test/packed-bin.test.ts` | 12.6 | |
| `packages/runner/test/game-lock.test.ts` | 12.5 | |
| `packages/runner/test/manual.test.ts` | 12.5 | |
| `packages/runner/test/tests-xml.test.ts` | 12.2 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.89 | |
| `packages/runner/test/deploy.test.ts` | 6.63 | |

<details><summary>All 83 test files</summary>

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 37.7 | |
| `scripts/test/session-start-sync.test.ts` | 33.0 | |
| `packages/runner/test/run.test.ts` | 21.8 | |
| `scripts/test/release.test.ts` | 13.3 | |
| `packages/mcp/test/packed-bin.test.ts` | 12.6 | |
| `packages/runner/test/game-lock.test.ts` | 12.5 | |
| `packages/runner/test/manual.test.ts` | 12.5 | |
| `packages/runner/test/tests-xml.test.ts` | 12.2 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.89 | |
| `packages/runner/test/deploy.test.ts` | 6.63 | |
| `packages/mcp/test/cache.test.ts` | 6.38 | |
| `packages/mcp/test/get-merged-file-tool.test.ts` | 5.96 | |
| `scripts/test/run-evals.test.ts` | 5.33 | |
| `scripts/test/publish.test.ts` | 4.76 | |
| `packages/mcp/test/read-log-tool.test.ts` | 4.31 | |
| `packages/core/test/check-patches.test.ts` | 4.29 | |
| `contract/tests/mcp.test.ts` | 4.20 | |
| `packages/mcp/test/check-references-tool.test.ts` | 3.88 | |
| `packages/mcp/test/stack-tool.test.ts` | 3.79 | |
| `packages/runner/test/packed-bin.test.ts` | 3.75 | |
| `packages/runner/test/preflight.test.ts` | 3.55 | |
| `packages/mcp/test/config-tool.test.ts` | 3.04 | |
| `packages/mcp/test/find-id-tool.test.ts` | 2.82 | |
| `packages/mcp/test/schema-tool.test.ts` | 2.77 | |
| `packages/mcp/test/check-layer-files-tool.test.ts` | 2.49 | |
| `contract/tests/runner.test.ts` | 2.16 | |
| `packages/mcp/test/list-files-tool.test.ts` | 1.46 | |
| `packages/core/test/harvest.test.ts` | 1.14 | |
| `packages/runner/test/tests-xsd.test.ts` | 1.10 | |
| `scripts/test/demo-gif.test.ts` | 1.03 | |
| `scripts/test/plugin-lint.test.ts` | 0.949 | |
| `packages/core/test/check-layer-files.test.ts` | 0.916 | |
| `scripts/test/line-endings.test.ts` | 0.816 | |
| `packages/core/test/merged-file.test.ts` | 0.816 | |
| `packages/core/test/merge-layers.test.ts` | 0.747 | |
| `packages/runner/test/real-game/fixture.test.ts` | 0.498 | |
| `packages/core/test/stack.test.ts` | 0.443 | |
| `scripts/test/pass-bar.test.ts` | 0.433 | |
| `packages/core/test/schema.test.ts` | 0.410 | |
| `packages/core/test/xpath-fast-path.test.ts` | 0.403 | |
| `packages/mcp/test/server.test.ts` | 0.400 | |
| `scripts/test/lockfiles.test.ts` | 0.393 | |
| `packages/core/test/malformed-files.test.ts` | 0.361 | |
| `packages/core/test/id-index.test.ts` | 0.333 | |
| `packages/core/test/check-references.test.ts` | 0.315 | |
| `packages/core/test/sources.test.ts` | 0.305 | |
| `packages/core/test/config.test.ts` | 0.300 | |
| `packages/core/test/diff-lint.test.ts` | 0.285 | |
| `packages/core/test/check-log.test.ts` | 0.269 | |
| `packages/core/test/text-references.test.ts` | 0.259 | |
| `packages/core/test/merged-text.test.ts` | 0.254 | |
| `packages/core/test/fingerprint.test.ts` | 0.123 | |
| `packages/core/test/merge-order.test.ts` | 0.113 | |
| `packages/core/test/install-log.test.ts` | 0.105 | |
| `packages/core/test/allowlist.test.ts` | 0.091 | |
| `packages/core/test/check-game-tests.test.ts` | 0.074 | |
| `contract/tests/core.test.ts` | 0.060 | |
| `packages/core/test/judge-log.test.ts` | 0.059 | |
| `scripts/test/plugin-snapshot.test.ts` | 0.059 | |
| `packages/core/test/judge-game-tests.test.ts` | 0.058 | |
| `packages/core/test/read-log.test.ts` | 0.046 | |
| `scripts/test/gate.test.ts` | 0.030 | |
| `scripts/test/evals-workflow.test.ts` | 0.029 | |
| `scripts/test/classify.test.ts` | 0.025 | |
| `packages/core/test/testing.test.ts` | 0.024 | |
| `packages/core/test/published-schemas.test.ts` | 0.022 | |
| `packages/core/test/coverage.test.ts` | 0.022 | |
| `scripts/test/eval-mock-tools.test.ts` | 0.014 | |
| `packages/core/test/judge-outcomes.test.ts` | 0.014 | |
| `packages/core/test/judge-references.test.ts` | 0.008 | |
| `packages/core/test/paths.test.ts` | 0.006 | |
| `packages/runner/test/win32-processes.test.ts` | 0.006 | |
| `scripts/test/demo-render.test.ts` | 0.006 | |
| `packages/core/test/zod.test.ts` | 0.006 | |
| `scripts/test/changelog.test.ts` | 0.006 | |
| `packages/mcp/test/manifests.test.ts` | 0.005 | |
| `scripts/test/demo-record.test.ts` | 0.005 | |
| `packages/runner/test/harness.test.ts` | 0.005 | |
| `packages/runner/test/published-schemas.test.ts` | 0.003 | |
| `packages/core/test/runtime-dependencies.test.ts` | 0.003 | |
| `packages/runner/test/process.test.ts` | 0.002 | |
| `scripts/test/eval-workspace.test.ts` | 0.000 | |
| `packages/runner/test/windows-stubs.test.ts` | 0.000 | |

</details>
