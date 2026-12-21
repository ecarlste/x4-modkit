## Bench: 272-2b-filters → 272-3-temp-x

Mean ± sample SD. A change smaller than the two SDs added together is marked within noise.

| Workflow | Before (s) | After (s) | Change |
|---|---:|---:|---:|
| npm ci | 7.73 ± 1.30 | 10.4 ± 4.61 | +34% (within noise) |
| probe: node -e 0 | 0.050 ± 0.002 | 0.049 ± 0.001 | -2% (within noise) |
| probe: runner --help (no compile cache) | 0.184 ± 0.004 | 0.163 ± 0.002 | -11% |
| probe: runner --help (warm compile cache) | 0.111 ± 0.005 | 0.106 ± 0.001 | -4% (within noise) |
| probe: bash -c : | 0.039 ± 0.002 | 0.040 ± 0.001 | +2% (within noise) |
| probe: git --version | 0.053 ± 0.002 | 0.054 ± 0.001 | +1% (within noise) |
| git status | 0.069 ± 0.002 | 0.070 ± 0.000 | +1% (within noise) |
| git log | 0.058 ± 0.001 | 0.059 ± 0.001 | +1% (within noise) |
| git diff | 0.069 ± 0.002 | 0.069 ± 0.001 | +0% (within noise) |
| git worktree list | 0.060 ± 0.001 | 0.061 ± 0.001 | +1% (within noise) |
| git fetch | 0.543 ± 0.064 | 0.552 ± 0.063 | +2% (within noise) |
| SessionStart hook | 3.92 ± 0.080 | 3.93 ± 0.062 | +0% (within noise) |
| npm run typecheck | 0.988 ± 0.013 | 0.918 ± 0.025 | -7% |
| npm run contract | 5.66 ± 0.049 | 5.15 ± 0.021 | -9% |
| npm test | 144.0 ± 0.034 | 130.1 ± 0.047 | -10% |
| git commit | 0.099 ± 0.001 | 0.096 ± 0.003 | -2% (within noise) |
| git switch | 0.087 ± 0.001 | 0.085 ± 0.002 | -2% (within noise) |

**Before**

- **Run:** 272-2b-filters, 2026-12-20T16:40:50.6390203-07:00, windows 26H2 build 26300.10251
- **Clone:** `X:\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone X:\ (ReFS), TEMP C:\ (NTFS), npm cache X:\ (ReFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

**After**

- **Run:** 272-3-temp-x, 2026-12-20T16:52:54.0078026-07:00, windows 26H2 build 26300.10251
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
| `scripts/test/merge-into-integration.test.ts` | 47.8 | |
| `scripts/test/session-start-sync.test.ts` | 42.2 | |
| `packages/runner/test/run.test.ts` | 20.5 | |
| `scripts/test/release.test.ts` | 19.0 | |
| `packages/runner/test/game-lock.test.ts` | 12.6 | |
| `packages/mcp/test/packed-bin.test.ts` | 12.2 | |
| `packages/runner/test/tests-xml.test.ts` | 12.2 | |
| `packages/runner/test/manual.test.ts` | 12.1 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.06 | |
| `packages/runner/test/deploy.test.ts` | 6.47 | |

<details><summary>All 83 test files</summary>

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 47.8 | |
| `scripts/test/session-start-sync.test.ts` | 42.2 | |
| `packages/runner/test/run.test.ts` | 20.5 | |
| `scripts/test/release.test.ts` | 19.0 | |
| `packages/runner/test/game-lock.test.ts` | 12.6 | |
| `packages/mcp/test/packed-bin.test.ts` | 12.2 | |
| `packages/runner/test/tests-xml.test.ts` | 12.2 | |
| `packages/runner/test/manual.test.ts` | 12.1 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.06 | |
| `packages/runner/test/deploy.test.ts` | 6.47 | |
| `packages/mcp/test/cache.test.ts` | 6.40 | |
| `packages/mcp/test/get-merged-file-tool.test.ts` | 5.67 | |
| `scripts/test/run-evals.test.ts` | 5.21 | |
| `packages/core/test/check-patches.test.ts` | 4.79 | |
| `scripts/test/publish.test.ts` | 4.43 | |
| `packages/mcp/test/read-log-tool.test.ts` | 4.01 | |
| `contract/tests/mcp.test.ts` | 3.99 | |
| `packages/mcp/test/check-references-tool.test.ts` | 3.95 | |
| `packages/runner/test/packed-bin.test.ts` | 3.82 | |
| `packages/mcp/test/stack-tool.test.ts` | 3.73 | |
| `packages/runner/test/preflight.test.ts` | 3.53 | |
| `packages/mcp/test/find-id-tool.test.ts` | 2.86 | |
| `packages/mcp/test/config-tool.test.ts` | 2.69 | |
| `packages/mcp/test/schema-tool.test.ts` | 2.62 | |
| `packages/mcp/test/check-layer-files-tool.test.ts` | 2.58 | |
| `contract/tests/runner.test.ts` | 2.05 | |
| `packages/mcp/test/list-files-tool.test.ts` | 1.67 | |
| `packages/core/test/harvest.test.ts` | 1.36 | |
| `packages/core/test/merged-file.test.ts` | 1.33 | |
| `packages/core/test/check-layer-files.test.ts` | 1.33 | |
| `scripts/test/plugin-lint.test.ts` | 1.23 | |
| `scripts/test/line-endings.test.ts` | 1.12 | |
| `packages/runner/test/tests-xsd.test.ts` | 1.10 | |
| `scripts/test/demo-gif.test.ts` | 1.04 | |
| `packages/core/test/schema.test.ts` | 0.697 | |
| `packages/core/test/merge-layers.test.ts` | 0.659 | |
| `packages/runner/test/real-game/fixture.test.ts` | 0.466 | |
| `packages/core/test/xpath-fast-path.test.ts` | 0.445 | |
| `packages/mcp/test/server.test.ts` | 0.443 | |
| `scripts/test/pass-bar.test.ts` | 0.437 | |
| `packages/core/test/check-references.test.ts` | 0.435 | |
| `packages/core/test/stack.test.ts` | 0.420 | |
| `scripts/test/lockfiles.test.ts` | 0.402 | |
| `packages/core/test/config.test.ts` | 0.387 | |
| `packages/core/test/id-index.test.ts` | 0.376 | |
| `packages/core/test/diff-lint.test.ts` | 0.356 | |
| `packages/core/test/merged-text.test.ts` | 0.319 | |
| `packages/core/test/malformed-files.test.ts` | 0.291 | |
| `packages/core/test/sources.test.ts` | 0.236 | |
| `packages/core/test/check-log.test.ts` | 0.228 | |
| `packages/core/test/text-references.test.ts` | 0.165 | |
| `packages/core/test/fingerprint.test.ts` | 0.101 | |
| `packages/core/test/allowlist.test.ts` | 0.090 | |
| `packages/core/test/install-log.test.ts` | 0.080 | |
| `contract/tests/core.test.ts` | 0.074 | |
| `packages/core/test/check-game-tests.test.ts` | 0.074 | |
| `packages/core/test/merge-order.test.ts` | 0.068 | |
| `packages/core/test/judge-game-tests.test.ts` | 0.055 | |
| `packages/core/test/read-log.test.ts` | 0.054 | |
| `packages/core/test/judge-log.test.ts` | 0.054 | |
| `scripts/test/evals-workflow.test.ts` | 0.031 | |
| `scripts/test/plugin-snapshot.test.ts` | 0.027 | |
| `scripts/test/classify.test.ts` | 0.025 | |
| `scripts/test/gate.test.ts` | 0.024 | |
| `scripts/test/eval-mock-tools.test.ts` | 0.022 | |
| `packages/core/test/coverage.test.ts` | 0.022 | |
| `packages/core/test/published-schemas.test.ts` | 0.021 | |
| `packages/core/test/testing.test.ts` | 0.018 | |
| `packages/core/test/judge-outcomes.test.ts` | 0.014 | |
| `packages/core/test/judge-references.test.ts` | 0.011 | |
| `packages/core/test/paths.test.ts` | 0.006 | |
| `packages/core/test/zod.test.ts` | 0.006 | |
| `packages/runner/test/win32-processes.test.ts` | 0.006 | |
| `scripts/test/changelog.test.ts` | 0.006 | |
| `scripts/test/demo-render.test.ts` | 0.005 | |
| `packages/runner/test/harness.test.ts` | 0.005 | |
| `packages/mcp/test/manifests.test.ts` | 0.005 | |
| `scripts/test/demo-record.test.ts` | 0.004 | |
| `packages/runner/test/published-schemas.test.ts` | 0.003 | |
| `packages/core/test/runtime-dependencies.test.ts` | 0.003 | |
| `packages/runner/test/process.test.ts` | 0.002 | |
| `scripts/test/eval-workspace.test.ts` | 0.000 | |
| `packages/runner/test/windows-stubs.test.ts` | 0.000 | |

</details>
