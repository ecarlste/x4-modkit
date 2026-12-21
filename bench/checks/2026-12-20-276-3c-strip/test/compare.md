## Bench: 276-3b-pass → 276-3c-strip

Mean ± sample SD. A change smaller than the two SDs added together is marked within noise.

| Workflow | Before (s) | After (s) | Change |
|---|---:|---:|---:|
| npm test | 110.3 ± 0.094 | 120.3 ± 0.011 | +9% |

**Before**

- **Run:** 276-3b-pass, 2026-12-20T21:00:14.9368505-07:00, windows 26H2 build 26300.10251
- **Clone:** `X:\workspace\x4-modkit-bench\.claude\worktrees\bench-276` at `4b9a587` on `bench-276-pass`, 12 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone X:\ (ReFS), TEMP X:\ (ReFS), npm cache X:\ (ReFS), compile cache X:\ (ReFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

**After**

- **Run:** 276-3c-strip, 2026-12-20T21:05:47.8217382-07:00, windows 26H2 build 26300.10251
- **Clone:** `X:\workspace\x4-modkit-bench\.claude\worktrees\bench-276` at `e5b0871` on `bench-276`, 12 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone X:\ (ReFS), TEMP X:\ (ReFS), npm cache X:\ (ReFS), compile cache X:\ (ReFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

### The 10 slowest test files

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 36.6 | |
| `scripts/test/session-start-sync.test.ts` | 31.6 | |
| `packages/runner/test/run.test.ts` | 21.8 | |
| `scripts/test/release.test.ts` | 13.1 | |
| `packages/runner/test/game-lock.test.ts` | 12.5 | |
| `packages/runner/test/manual.test.ts` | 12.4 | |
| `packages/runner/test/tests-xml.test.ts` | 12.3 | |
| `packages/mcp/test/packed-bin.test.ts` | 12.2 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.49 | |
| `packages/runner/test/deploy.test.ts` | 6.64 | |

<details><summary>All 83 test files</summary>

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 36.6 | |
| `scripts/test/session-start-sync.test.ts` | 31.6 | |
| `packages/runner/test/run.test.ts` | 21.8 | |
| `scripts/test/release.test.ts` | 13.1 | |
| `packages/runner/test/game-lock.test.ts` | 12.5 | |
| `packages/runner/test/manual.test.ts` | 12.4 | |
| `packages/runner/test/tests-xml.test.ts` | 12.3 | |
| `packages/mcp/test/packed-bin.test.ts` | 12.2 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.49 | |
| `packages/runner/test/deploy.test.ts` | 6.64 | |
| `packages/mcp/test/cache.test.ts` | 6.38 | |
| `packages/mcp/test/get-merged-file-tool.test.ts` | 5.76 | |
| `scripts/test/run-evals.test.ts` | 5.26 | |
| `scripts/test/publish.test.ts` | 4.94 | |
| `contract/tests/mcp.test.ts` | 4.11 | |
| `packages/core/test/check-patches.test.ts` | 4.00 | |
| `packages/mcp/test/read-log-tool.test.ts` | 3.95 | |
| `packages/mcp/test/check-references-tool.test.ts` | 3.85 | |
| `packages/runner/test/packed-bin.test.ts` | 3.79 | |
| `packages/mcp/test/stack-tool.test.ts` | 3.67 | |
| `packages/runner/test/preflight.test.ts` | 3.58 | |
| `packages/mcp/test/find-id-tool.test.ts` | 2.79 | |
| `packages/mcp/test/config-tool.test.ts` | 2.72 | |
| `packages/mcp/test/schema-tool.test.ts` | 2.65 | |
| `packages/mcp/test/check-layer-files-tool.test.ts` | 2.59 | |
| `contract/tests/runner.test.ts` | 2.01 | |
| `packages/mcp/test/list-files-tool.test.ts` | 1.49 | |
| `packages/core/test/harvest.test.ts` | 1.26 | |
| `scripts/test/demo-gif.test.ts` | 1.18 | |
| `scripts/test/plugin-lint.test.ts` | 1.12 | |
| `packages/core/test/check-layer-files.test.ts` | 1.09 | |
| `packages/runner/test/tests-xsd.test.ts` | 1.08 | |
| `scripts/test/line-endings.test.ts` | 0.838 | |
| `packages/core/test/merged-file.test.ts` | 0.693 | |
| `packages/core/test/merge-layers.test.ts` | 0.687 | |
| `packages/core/test/id-index.test.ts` | 0.554 | |
| `packages/core/test/schema.test.ts` | 0.531 | |
| `packages/runner/test/real-game/fixture.test.ts` | 0.492 | |
| `packages/core/test/stack.test.ts` | 0.461 | |
| `packages/core/test/check-log.test.ts` | 0.455 | |
| `packages/core/test/config.test.ts` | 0.454 | |
| `scripts/test/lockfiles.test.ts` | 0.438 | |
| `packages/core/test/diff-lint.test.ts` | 0.426 | |
| `packages/core/test/malformed-files.test.ts` | 0.417 | |
| `packages/mcp/test/server.test.ts` | 0.391 | |
| `packages/core/test/xpath-fast-path.test.ts` | 0.333 | |
| `packages/core/test/merged-text.test.ts` | 0.332 | |
| `packages/core/test/check-references.test.ts` | 0.312 | |
| `scripts/test/pass-bar.test.ts` | 0.254 | |
| `packages/core/test/text-references.test.ts` | 0.224 | |
| `packages/core/test/fingerprint.test.ts` | 0.189 | |
| `packages/core/test/install-log.test.ts` | 0.120 | |
| `packages/core/test/check-game-tests.test.ts` | 0.100 | |
| `packages/core/test/sources.test.ts` | 0.087 | |
| `packages/core/test/allowlist.test.ts` | 0.084 | |
| `packages/core/test/judge-game-tests.test.ts` | 0.076 | |
| `packages/core/test/merge-order.test.ts` | 0.061 | |
| `contract/tests/core.test.ts` | 0.061 | |
| `packages/core/test/judge-log.test.ts` | 0.056 | |
| `packages/core/test/read-log.test.ts` | 0.050 | |
| `scripts/test/gate.test.ts` | 0.039 | |
| `scripts/test/plugin-snapshot.test.ts` | 0.033 | |
| `scripts/test/evals-workflow.test.ts` | 0.029 | |
| `scripts/test/classify.test.ts` | 0.025 | |
| `packages/core/test/testing.test.ts` | 0.023 | |
| `packages/core/test/coverage.test.ts` | 0.022 | |
| `packages/core/test/published-schemas.test.ts` | 0.016 | |
| `packages/core/test/judge-outcomes.test.ts` | 0.015 | |
| `scripts/test/eval-mock-tools.test.ts` | 0.010 | |
| `packages/core/test/paths.test.ts` | 0.008 | |
| `packages/core/test/judge-references.test.ts` | 0.008 | |
| `packages/core/test/zod.test.ts` | 0.006 | |
| `scripts/test/demo-render.test.ts` | 0.006 | |
| `scripts/test/changelog.test.ts` | 0.006 | |
| `packages/runner/test/win32-processes.test.ts` | 0.006 | |
| `scripts/test/demo-record.test.ts` | 0.005 | |
| `packages/runner/test/harness.test.ts` | 0.005 | |
| `packages/mcp/test/manifests.test.ts` | 0.004 | |
| `packages/runner/test/published-schemas.test.ts` | 0.003 | |
| `packages/core/test/runtime-dependencies.test.ts` | 0.003 | |
| `packages/runner/test/process.test.ts` | 0.002 | |
| `scripts/test/eval-workspace.test.ts` | 0.000 | |
| `packages/runner/test/windows-stubs.test.ts` | 0.000 | |

</details>
