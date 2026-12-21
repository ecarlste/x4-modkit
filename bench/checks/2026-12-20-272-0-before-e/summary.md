## Bench: 272-0-before-e

- **Run:** 272-0-before-e, 2026-12-20T14:58:54.1376313-07:00, windows 26H2 build 26300.10251
- **Clone:** `E:\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone E:\ (NTFS), TEMP C:\ (NTFS), npm cache C:\ (NTFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

| Workflow | Runs | Mean (s) | SD (s) | Min (s) | Max (s) | Failed |
|---|---:|---:|---:|---:|---:|---:|
| npm ci | 5 | 9.25 | 1.17 | 7.59 | 10.5 |  |
| probe: node -e 0 | 10 | 0.049 | 0.001 | 0.048 | 0.052 |  |
| probe: runner --help (no compile cache) | 10 | 0.160 | 0.007 | 0.156 | 0.180 |  |
| probe: runner --help (warm compile cache) | 10 | 0.101 | 0.001 | 0.099 | 0.103 |  |
| probe: bash -c : | 10 | 0.039 | 0.003 | 0.038 | 0.046 |  |
| probe: git --version | 10 | 0.052 | 0.000 | 0.052 | 0.053 |  |
| git status | 10 | 0.071 | 0.000 | 0.070 | 0.072 |  |
| git log | 10 | 0.058 | 0.000 | 0.058 | 0.059 |  |
| git diff | 10 | 0.069 | 0.001 | 0.069 | 0.070 |  |
| git worktree list | 10 | 0.060 | 0.001 | 0.059 | 0.061 |  |
| git fetch | 10 | 0.442 | 0.015 | 0.429 | 0.476 |  |
| SessionStart hook | 10 | 3.73 | 0.026 | 3.70 | 3.78 |  |
| npm run typecheck | 10 | 0.904 | 0.009 | 0.893 | 0.919 |  |
| npm run contract | 10 | 5.13 | 0.037 | 5.09 | 5.20 |  |
| npm test | 2 | 147.1 | 8.47 | 141.1 | 153.1 |  |
| git commit | 10 | 0.112 | 0.002 | 0.109 | 0.116 |  |
| git switch | 10 | 0.093 | 0.003 | 0.089 | 0.096 |  |

### The 10 slowest test files

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 54.8 | |
| `scripts/test/session-start-sync.test.ts` | 48.3 | |
| `packages/runner/test/run.test.ts` | 24.5 | |
| `scripts/test/release.test.ts` | 22.2 | |
| `packages/mcp/test/packed-bin.test.ts` | 14.4 | |
| `packages/runner/test/manual.test.ts` | 14.1 | |
| `packages/runner/test/game-lock.test.ts` | 12.7 | |
| `packages/runner/test/tests-xml.test.ts` | 12.6 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.57 | |
| `packages/runner/test/deploy.test.ts` | 7.05 | |

<details><summary>All 83 test files</summary>

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 54.8 | |
| `scripts/test/session-start-sync.test.ts` | 48.3 | |
| `packages/runner/test/run.test.ts` | 24.5 | |
| `scripts/test/release.test.ts` | 22.2 | |
| `packages/mcp/test/packed-bin.test.ts` | 14.4 | |
| `packages/runner/test/manual.test.ts` | 14.1 | |
| `packages/runner/test/game-lock.test.ts` | 12.7 | |
| `packages/runner/test/tests-xml.test.ts` | 12.6 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.57 | |
| `packages/runner/test/deploy.test.ts` | 7.05 | |
| `packages/mcp/test/cache.test.ts` | 6.54 | |
| `packages/mcp/test/get-merged-file-tool.test.ts` | 6.15 | |
| `packages/core/test/check-patches.test.ts` | 5.90 | |
| `packages/runner/test/packed-bin.test.ts` | 5.62 | |
| `scripts/test/run-evals.test.ts` | 5.32 | |
| `scripts/test/publish.test.ts` | 4.74 | |
| `contract/tests/mcp.test.ts` | 4.55 | |
| `packages/mcp/test/check-references-tool.test.ts` | 4.29 | |
| `packages/mcp/test/read-log-tool.test.ts` | 4.12 | |
| `packages/mcp/test/stack-tool.test.ts` | 3.90 | |
| `packages/runner/test/preflight.test.ts` | 3.70 | |
| `packages/mcp/test/find-id-tool.test.ts` | 2.92 | |
| `packages/mcp/test/config-tool.test.ts` | 2.88 | |
| `packages/mcp/test/schema-tool.test.ts` | 2.71 | |
| `packages/mcp/test/check-layer-files-tool.test.ts` | 2.65 | |
| `contract/tests/runner.test.ts` | 2.18 | |
| `scripts/test/line-endings.test.ts` | 2.16 | |
| `packages/core/test/merged-file.test.ts` | 2.04 | |
| `packages/core/test/check-layer-files.test.ts` | 1.78 | |
| `packages/core/test/merge-layers.test.ts` | 1.73 | |
| `packages/core/test/harvest.test.ts` | 1.64 | |
| `packages/mcp/test/list-files-tool.test.ts` | 1.56 | |
| `scripts/test/plugin-lint.test.ts` | 1.38 | |
| `packages/runner/test/tests-xsd.test.ts` | 1.12 | |
| `scripts/test/demo-gif.test.ts` | 1.08 | |
| `packages/core/test/config.test.ts` | 0.947 | |
| `packages/core/test/stack.test.ts` | 0.774 | |
| `packages/core/test/malformed-files.test.ts` | 0.660 | |
| `packages/core/test/schema.test.ts` | 0.640 | |
| `packages/core/test/merged-text.test.ts` | 0.602 | |
| `packages/runner/test/real-game/fixture.test.ts` | 0.577 | |
| `packages/core/test/check-references.test.ts` | 0.563 | |
| `scripts/test/lockfiles.test.ts` | 0.518 | |
| `packages/core/test/check-log.test.ts` | 0.485 | |
| `packages/mcp/test/server.test.ts` | 0.462 | |
| `packages/core/test/id-index.test.ts` | 0.459 | |
| `scripts/test/pass-bar.test.ts` | 0.429 | |
| `packages/core/test/diff-lint.test.ts` | 0.389 | |
| `packages/core/test/xpath-fast-path.test.ts` | 0.381 | |
| `packages/core/test/allowlist.test.ts` | 0.336 | |
| `packages/core/test/sources.test.ts` | 0.260 | |
| `packages/core/test/fingerprint.test.ts` | 0.240 | |
| `packages/core/test/text-references.test.ts` | 0.231 | |
| `packages/core/test/install-log.test.ts` | 0.186 | |
| `contract/tests/core.test.ts` | 0.150 | |
| `packages/core/test/read-log.test.ts` | 0.139 | |
| `packages/core/test/merge-order.test.ts` | 0.086 | |
| `packages/core/test/check-game-tests.test.ts` | 0.078 | |
| `scripts/test/plugin-snapshot.test.ts` | 0.073 | |
| `packages/core/test/judge-game-tests.test.ts` | 0.057 | |
| `packages/core/test/judge-log.test.ts` | 0.055 | |
| `packages/core/test/testing.test.ts` | 0.041 | |
| `scripts/test/gate.test.ts` | 0.031 | |
| `scripts/test/evals-workflow.test.ts` | 0.031 | |
| `scripts/test/classify.test.ts` | 0.025 | |
| `packages/core/test/coverage.test.ts` | 0.022 | |
| `packages/core/test/published-schemas.test.ts` | 0.019 | |
| `packages/core/test/judge-outcomes.test.ts` | 0.015 | |
| `scripts/test/eval-mock-tools.test.ts` | 0.013 | |
| `packages/core/test/paths.test.ts` | 0.009 | |
| `packages/core/test/judge-references.test.ts` | 0.008 | |
| `packages/runner/test/win32-processes.test.ts` | 0.006 | |
| `scripts/test/demo-render.test.ts` | 0.006 | |
| `packages/core/test/zod.test.ts` | 0.006 | |
| `scripts/test/changelog.test.ts` | 0.005 | |
| `packages/mcp/test/manifests.test.ts` | 0.005 | |
| `scripts/test/demo-record.test.ts` | 0.005 | |
| `packages/runner/test/harness.test.ts` | 0.005 | |
| `packages/runner/test/published-schemas.test.ts` | 0.004 | |
| `packages/core/test/runtime-dependencies.test.ts` | 0.003 | |
| `packages/runner/test/process.test.ts` | 0.002 | |
| `scripts/test/eval-workspace.test.ts` | 0.000 | |
| `packages/runner/test/windows-stubs.test.ts` | 0.000 | |

</details>
