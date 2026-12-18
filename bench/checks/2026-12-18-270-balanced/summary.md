## Bench: 270-balanced

- **Run:** 270-balanced, 2026-12-18T15:31:02.9278503-07:00, windows 26H2 build 26300.9974
- **Clone:** `E:\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 2133 MT/s, 8 GB at 2133 MT/s, 8 GB at 2133 MT/s, 8 GB at 2133 MT/s
- **Power plan:** 381b4222-f694-41f0-9685-ff5bb260df2e  (Balanced)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone E:\ (NTFS), TEMP C:\ (NTFS), npm cache C:\ (NTFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

| Workflow | Runs | Mean (s) | SD (s) | Min (s) | Max (s) | Failed |
|---|---:|---:|---:|---:|---:|---:|
| npm ci | 2 | 8.80 | 0.081 | 8.74 | 8.85 |  |
| probe: node -e 0 | 10 | 0.061 | 0.004 | 0.056 | 0.068 |  |
| probe: runner --help (no compile cache) | 10 | 0.181 | 0.016 | 0.170 | 0.217 |  |
| probe: runner --help (warm compile cache) | 10 | 0.112 | 0.006 | 0.107 | 0.126 |  |
| probe: bash -c : | 10 | 0.046 | 0.001 | 0.044 | 0.048 |  |
| probe: git --version | 10 | 0.059 | 0.002 | 0.057 | 0.064 |  |
| git status | 10 | 0.080 | 0.001 | 0.078 | 0.082 |  |
| git log | 10 | 0.064 | 0.002 | 0.062 | 0.069 |  |
| git diff | 10 | 0.078 | 0.005 | 0.074 | 0.090 |  |
| git worktree list | 10 | 0.069 | 0.002 | 0.067 | 0.072 |  |
| git fetch | 10 | 0.474 | 0.025 | 0.446 | 0.540 |  |
| SessionStart hook | 10 | 6.59 | 0.150 | 6.36 | 6.82 |  |
| npm run typecheck | 10 | 1.03 | 0.022 | 1.00 | 1.08 |  |
| npm run contract | 10 | 5.63 | 0.023 | 5.60 | 5.66 |  |
| npm test | 2 | 156.9 | 9.00 | 150.6 | 163.3 | 2 |
| git commit | 10 | 0.114 | 0.001 | 0.113 | 0.118 |  |
| git switch | 10 | 0.097 | 0.003 | 0.094 | 0.101 |  |

### The 10 slowest test files

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 61.5 | |
| `scripts/test/session-start-sync.test.ts` | 57.6 | |
| `packages/runner/test/run.test.ts` | 25.2 | |
| `scripts/test/release.test.ts` | 23.4 | |
| `packages/mcp/test/packed-bin.test.ts` | 15.9 | |
| `packages/runner/test/tests-xml.test.ts` | 13.7 | |
| `packages/runner/test/manual.test.ts` | 13.7 | |
| `packages/runner/test/game-lock.test.ts` | 13.1 | |
| `packages/core/test/check-patches.test.ts` | 8.89 | 2 |
| `packages/mcp/test/check-patches-tool.test.ts` | 8.51 | |

<details><summary>All 83 test files</summary>

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 61.5 | |
| `scripts/test/session-start-sync.test.ts` | 57.6 | |
| `packages/runner/test/run.test.ts` | 25.2 | |
| `scripts/test/release.test.ts` | 23.4 | |
| `packages/mcp/test/packed-bin.test.ts` | 15.9 | |
| `packages/runner/test/tests-xml.test.ts` | 13.7 | |
| `packages/runner/test/manual.test.ts` | 13.7 | |
| `packages/runner/test/game-lock.test.ts` | 13.1 | |
| `packages/core/test/check-patches.test.ts` | 8.89 | 2 |
| `packages/mcp/test/check-patches-tool.test.ts` | 8.51 | |
| `packages/mcp/test/cache.test.ts` | 7.35 | |
| `packages/runner/test/deploy.test.ts` | 7.10 | |
| `scripts/test/run-evals.test.ts` | 6.61 | |
| `packages/mcp/test/get-merged-file-tool.test.ts` | 6.59 | |
| `scripts/test/publish.test.ts` | 5.29 | |
| `packages/runner/test/packed-bin.test.ts` | 5.29 | |
| `contract/tests/mcp.test.ts` | 4.96 | |
| `packages/mcp/test/check-references-tool.test.ts` | 4.72 | |
| `packages/mcp/test/read-log-tool.test.ts` | 4.45 | |
| `packages/mcp/test/stack-tool.test.ts` | 4.28 | |
| `packages/runner/test/preflight.test.ts` | 3.91 | |
| `packages/mcp/test/find-id-tool.test.ts` | 3.09 | |
| `packages/mcp/test/check-layer-files-tool.test.ts` | 3.07 | |
| `packages/mcp/test/config-tool.test.ts` | 3.02 | |
| `packages/mcp/test/schema-tool.test.ts` | 3.01 | |
| `contract/tests/runner.test.ts` | 2.38 | |
| `packages/core/test/harvest.test.ts` | 2.25 | |
| `scripts/test/line-endings.test.ts` | 2.21 | |
| `scripts/test/plugin-lint.test.ts` | 1.93 | |
| `packages/core/test/check-layer-files.test.ts` | 1.87 | |
| `packages/core/test/merged-file.test.ts` | 1.83 | |
| `packages/mcp/test/list-files-tool.test.ts` | 1.71 | |
| `packages/core/test/merge-layers.test.ts` | 1.56 | |
| `scripts/test/demo-gif.test.ts` | 1.22 | |
| `packages/runner/test/tests-xsd.test.ts` | 1.20 | |
| `packages/core/test/config.test.ts` | 1.13 | |
| `packages/core/test/stack.test.ts` | 0.962 | |
| `packages/core/test/schema.test.ts` | 0.942 | |
| `packages/core/test/malformed-files.test.ts` | 0.818 | |
| `packages/core/test/check-references.test.ts` | 0.742 | |
| `packages/core/test/fingerprint.test.ts` | 0.676 | |
| `packages/core/test/diff-lint.test.ts` | 0.642 | |
| `packages/core/test/merged-text.test.ts` | 0.616 | |
| `scripts/test/lockfiles.test.ts` | 0.605 | |
| `packages/runner/test/real-game/fixture.test.ts` | 0.583 | |
| `packages/core/test/check-log.test.ts` | 0.570 | |
| `packages/core/test/id-index.test.ts` | 0.498 | |
| `scripts/test/pass-bar.test.ts` | 0.458 | |
| `packages/mcp/test/server.test.ts` | 0.448 | |
| `packages/core/test/xpath-fast-path.test.ts` | 0.418 | |
| `packages/core/test/allowlist.test.ts` | 0.384 | |
| `packages/core/test/install-log.test.ts` | 0.350 | |
| `packages/core/test/text-references.test.ts` | 0.204 | |
| `packages/core/test/sources.test.ts` | 0.190 | |
| `contract/tests/core.test.ts` | 0.158 | |
| `packages/core/test/read-log.test.ts` | 0.124 | |
| `packages/core/test/check-game-tests.test.ts` | 0.104 | |
| `packages/core/test/merge-order.test.ts` | 0.095 | |
| `scripts/test/plugin-snapshot.test.ts` | 0.089 | |
| `packages/core/test/judge-game-tests.test.ts` | 0.063 | |
| `scripts/test/gate.test.ts` | 0.060 | |
| `packages/core/test/testing.test.ts` | 0.058 | |
| `packages/core/test/judge-log.test.ts` | 0.054 | |
| `scripts/test/evals-workflow.test.ts` | 0.047 | |
| `packages/core/test/coverage.test.ts` | 0.040 | |
| `packages/core/test/published-schemas.test.ts` | 0.026 | |
| `scripts/test/classify.test.ts` | 0.024 | |
| `scripts/test/eval-mock-tools.test.ts` | 0.019 | |
| `packages/core/test/judge-references.test.ts` | 0.018 | |
| `packages/core/test/judge-outcomes.test.ts` | 0.012 | |
| `packages/runner/test/win32-processes.test.ts` | 0.007 | |
| `packages/core/test/paths.test.ts` | 0.006 | |
| `scripts/test/demo-render.test.ts` | 0.006 | |
| `packages/runner/test/harness.test.ts` | 0.006 | |
| `packages/core/test/zod.test.ts` | 0.006 | |
| `scripts/test/changelog.test.ts` | 0.005 | |
| `scripts/test/demo-record.test.ts` | 0.005 | |
| `packages/mcp/test/manifests.test.ts` | 0.005 | |
| `packages/runner/test/published-schemas.test.ts` | 0.003 | |
| `packages/core/test/runtime-dependencies.test.ts` | 0.003 | |
| `packages/runner/test/process.test.ts` | 0.002 | |
| `scripts/test/eval-workspace.test.ts` | 0.000 | |
| `packages/runner/test/windows-stubs.test.ts` | 0.000 | |

</details>
