## Bench: 276-3a-strip → 276-3b-pass

Mean ± sample SD. A change smaller than the two SDs added together is marked within noise.

| Workflow | Before (s) | After (s) | Change |
|---|---:|---:|---:|
| npm test | 120.3 ± 0.271 | 110.3 ± 0.094 | -8% |

**Before**

- **Run:** 276-3a-strip, 2026-12-20T20:54:08.1396208-07:00, windows 26H2 build 26300.10251
- **Clone:** `X:\workspace\x4-modkit-bench\.claude\worktrees\bench-276` at `e5b0871` on `bench-276`, 12 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone X:\ (ReFS), TEMP X:\ (ReFS), npm cache X:\ (ReFS), compile cache X:\ (ReFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

**After**

- **Run:** 276-3b-pass, 2026-12-20T21:00:14.9368505-07:00, windows 26H2 build 26300.10251
- **Clone:** `X:\workspace\x4-modkit-bench\.claude\worktrees\bench-276` at `4b9a587` on `bench-276-pass`, 12 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone X:\ (ReFS), TEMP X:\ (ReFS), npm cache X:\ (ReFS), compile cache X:\ (ReFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

### The 10 slowest test files

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 36.4 | |
| `scripts/test/session-start-sync.test.ts` | 32.0 | |
| `packages/runner/test/run.test.ts` | 19.3 | |
| `scripts/test/release.test.ts` | 12.8 | |
| `packages/mcp/test/packed-bin.test.ts` | 12.2 | |
| `packages/runner/test/game-lock.test.ts` | 11.5 | |
| `packages/runner/test/manual.test.ts` | 10.8 | |
| `packages/runner/test/tests-xml.test.ts` | 9.16 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.19 | |
| `packages/mcp/test/cache.test.ts` | 6.23 | |

<details><summary>All 83 test files</summary>

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 36.4 | |
| `scripts/test/session-start-sync.test.ts` | 32.0 | |
| `packages/runner/test/run.test.ts` | 19.3 | |
| `scripts/test/release.test.ts` | 12.8 | |
| `packages/mcp/test/packed-bin.test.ts` | 12.2 | |
| `packages/runner/test/game-lock.test.ts` | 11.5 | |
| `packages/runner/test/manual.test.ts` | 10.8 | |
| `packages/runner/test/tests-xml.test.ts` | 9.16 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.19 | |
| `packages/mcp/test/cache.test.ts` | 6.23 | |
| `packages/runner/test/deploy.test.ts` | 5.94 | |
| `packages/mcp/test/get-merged-file-tool.test.ts` | 5.80 | |
| `scripts/test/run-evals.test.ts` | 5.41 | |
| `scripts/test/publish.test.ts` | 4.61 | |
| `packages/mcp/test/check-references-tool.test.ts` | 4.04 | |
| `packages/mcp/test/read-log-tool.test.ts` | 4.04 | |
| `contract/tests/mcp.test.ts` | 3.93 | |
| `packages/runner/test/packed-bin.test.ts` | 3.85 | |
| `packages/mcp/test/stack-tool.test.ts` | 3.77 | |
| `packages/core/test/check-patches.test.ts` | 3.69 | |
| `packages/mcp/test/config-tool.test.ts` | 2.96 | |
| `packages/mcp/test/find-id-tool.test.ts` | 2.70 | |
| `packages/mcp/test/schema-tool.test.ts` | 2.67 | |
| `packages/runner/test/preflight.test.ts` | 2.66 | |
| `packages/mcp/test/check-layer-files-tool.test.ts` | 2.48 | |
| `scripts/test/plugin-lint.test.ts` | 1.80 | |
| `packages/mcp/test/list-files-tool.test.ts` | 1.58 | |
| `contract/tests/runner.test.ts` | 1.36 | |
| `packages/runner/test/tests-xsd.test.ts` | 1.08 | |
| `scripts/test/demo-gif.test.ts` | 1.05 | |
| `packages/core/test/harvest.test.ts` | 0.993 | |
| `packages/core/test/merge-layers.test.ts` | 0.933 | |
| `packages/core/test/merged-file.test.ts` | 0.901 | |
| `packages/core/test/check-layer-files.test.ts` | 0.857 | |
| `scripts/test/line-endings.test.ts` | 0.821 | |
| `scripts/test/lockfiles.test.ts` | 0.499 | |
| `packages/core/test/check-references.test.ts` | 0.455 | |
| `scripts/test/plugin-snapshot.test.ts` | 0.446 | |
| `packages/runner/test/real-game/fixture.test.ts` | 0.438 | |
| `packages/core/test/malformed-files.test.ts` | 0.405 | |
| `packages/mcp/test/server.test.ts` | 0.393 | |
| `packages/core/test/schema.test.ts` | 0.383 | |
| `packages/core/test/stack.test.ts` | 0.340 | |
| `packages/core/test/id-index.test.ts` | 0.328 | |
| `packages/core/test/config.test.ts` | 0.319 | |
| `packages/core/test/xpath-fast-path.test.ts` | 0.301 | |
| `packages/core/test/check-log.test.ts` | 0.277 | |
| `packages/core/test/diff-lint.test.ts` | 0.276 | |
| `scripts/test/pass-bar.test.ts` | 0.254 | |
| `packages/core/test/text-references.test.ts` | 0.227 | |
| `packages/core/test/fingerprint.test.ts` | 0.227 | |
| `packages/core/test/merged-text.test.ts` | 0.218 | |
| `packages/core/test/install-log.test.ts` | 0.117 | |
| `packages/core/test/merge-order.test.ts` | 0.104 | |
| `packages/core/test/sources.test.ts` | 0.100 | |
| `packages/core/test/judge-game-tests.test.ts` | 0.081 | |
| `packages/core/test/judge-log.test.ts` | 0.080 | |
| `contract/tests/core.test.ts` | 0.072 | |
| `packages/core/test/allowlist.test.ts` | 0.070 | |
| `packages/core/test/check-game-tests.test.ts` | 0.055 | |
| `packages/core/test/read-log.test.ts` | 0.045 | |
| `scripts/test/evals-workflow.test.ts` | 0.027 | |
| `scripts/test/classify.test.ts` | 0.025 | |
| `packages/core/test/coverage.test.ts` | 0.022 | |
| `packages/core/test/published-schemas.test.ts` | 0.019 | |
| `packages/core/test/testing.test.ts` | 0.019 | |
| `scripts/test/gate.test.ts` | 0.017 | |
| `packages/core/test/judge-outcomes.test.ts` | 0.014 | |
| `scripts/test/eval-mock-tools.test.ts` | 0.014 | |
| `packages/core/test/judge-references.test.ts` | 0.008 | |
| `packages/core/test/paths.test.ts` | 0.007 | |
| `packages/core/test/zod.test.ts` | 0.006 | |
| `scripts/test/changelog.test.ts` | 0.006 | |
| `packages/runner/test/win32-processes.test.ts` | 0.006 | |
| `packages/runner/test/harness.test.ts` | 0.006 | |
| `scripts/test/demo-render.test.ts` | 0.005 | |
| `scripts/test/demo-record.test.ts` | 0.005 | |
| `packages/mcp/test/manifests.test.ts` | 0.004 | |
| `packages/runner/test/published-schemas.test.ts` | 0.003 | |
| `packages/core/test/runtime-dependencies.test.ts` | 0.003 | |
| `packages/runner/test/process.test.ts` | 0.002 | |
| `scripts/test/eval-workspace.test.ts` | 0.000 | |
| `packages/runner/test/windows-stubs.test.ts` | 0.000 | |

</details>
