## Bench: 272-1-clone-x

- **Run:** 272-1-clone-x, 2026-12-20T15:10:26.5914879-07:00, windows 26H2 build 26300.10251
- **Clone:** `X:\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone X:\ (ReFS), TEMP C:\ (NTFS), npm cache C:\ (NTFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

| Workflow | Runs | Mean (s) | SD (s) | Min (s) | Max (s) | Failed |
|---|---:|---:|---:|---:|---:|---:|
| npm ci | 2 | 9.34 | 1.34 | 8.39 | 10.3 |  |
| probe: node -e 0 | 10 | 0.082 | 0.005 | 0.078 | 0.095 |  |
| probe: runner --help (no compile cache) | 10 | 0.186 | 0.009 | 0.173 | 0.201 |  |
| probe: runner --help (warm compile cache) | 10 | 0.110 | 0.003 | 0.106 | 0.115 |  |
| probe: bash -c : | 10 | 0.041 | 0.001 | 0.041 | 0.043 |  |
| probe: git --version | 10 | 0.056 | 0.001 | 0.054 | 0.058 |  |
| git status | 10 | 0.071 | 0.001 | 0.070 | 0.072 |  |
| git log | 10 | 0.061 | 0.003 | 0.059 | 0.070 |  |
| git diff | 10 | 0.073 | 0.003 | 0.070 | 0.081 |  |
| git worktree list | 10 | 0.064 | 0.002 | 0.062 | 0.067 |  |
| git fetch | 10 | 0.452 | 0.010 | 0.439 | 0.467 |  |
| SessionStart hook | 10 | 3.99 | 0.050 | 3.92 | 4.07 |  |
| npm run typecheck | 10 | 1.02 | 0.022 | 0.995 | 1.05 |  |
| npm run contract | 10 | 5.65 | 0.393 | 5.45 | 6.74 |  |
| npm test | 2 | 157.4 | 0.580 | 157.0 | 157.8 |  |
| git commit | 10 | 0.104 | 0.002 | 0.102 | 0.109 |  |
| git switch | 10 | 0.088 | 0.003 | 0.084 | 0.093 |  |

### The 10 slowest test files

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 57.9 | |
| `scripts/test/session-start-sync.test.ts` | 51.0 | |
| `packages/runner/test/run.test.ts` | 27.2 | |
| `scripts/test/release.test.ts` | 24.7 | |
| `packages/runner/test/manual.test.ts` | 16.7 | |
| `packages/mcp/test/packed-bin.test.ts` | 16.7 | |
| `packages/runner/test/tests-xml.test.ts` | 13.3 | |
| `packages/runner/test/game-lock.test.ts` | 12.9 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.93 | |
| `packages/runner/test/deploy.test.ts` | 7.80 | |

<details><summary>All 83 test files</summary>

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 57.9 | |
| `scripts/test/session-start-sync.test.ts` | 51.0 | |
| `packages/runner/test/run.test.ts` | 27.2 | |
| `scripts/test/release.test.ts` | 24.7 | |
| `packages/runner/test/manual.test.ts` | 16.7 | |
| `packages/mcp/test/packed-bin.test.ts` | 16.7 | |
| `packages/runner/test/tests-xml.test.ts` | 13.3 | |
| `packages/runner/test/game-lock.test.ts` | 12.9 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.93 | |
| `packages/runner/test/deploy.test.ts` | 7.80 | |
| `packages/mcp/test/cache.test.ts` | 6.87 | |
| `packages/core/test/check-patches.test.ts` | 6.85 | |
| `packages/mcp/test/get-merged-file-tool.test.ts` | 6.23 | |
| `scripts/test/run-evals.test.ts` | 5.95 | |
| `scripts/test/publish.test.ts` | 5.02 | |
| `packages/runner/test/packed-bin.test.ts` | 4.97 | |
| `contract/tests/mcp.test.ts` | 4.59 | |
| `packages/mcp/test/check-references-tool.test.ts` | 4.26 | |
| `packages/mcp/test/read-log-tool.test.ts` | 4.22 | |
| `packages/mcp/test/stack-tool.test.ts` | 4.16 | |
| `packages/runner/test/preflight.test.ts` | 3.96 | |
| `packages/mcp/test/find-id-tool.test.ts` | 2.92 | |
| `packages/mcp/test/config-tool.test.ts` | 2.92 | |
| `packages/mcp/test/schema-tool.test.ts` | 2.68 | |
| `packages/mcp/test/check-layer-files-tool.test.ts` | 2.64 | |
| `contract/tests/runner.test.ts` | 2.43 | |
| `scripts/test/plugin-lint.test.ts` | 2.02 | |
| `scripts/test/line-endings.test.ts` | 2.02 | |
| `packages/core/test/harvest.test.ts` | 1.88 | |
| `packages/core/test/check-layer-files.test.ts` | 1.79 | |
| `packages/core/test/merge-layers.test.ts` | 1.75 | |
| `packages/mcp/test/list-files-tool.test.ts` | 1.72 | |
| `packages/core/test/merged-file.test.ts` | 1.69 | |
| `scripts/test/demo-gif.test.ts` | 1.18 | |
| `packages/runner/test/tests-xsd.test.ts` | 1.14 | |
| `packages/core/test/config.test.ts` | 1.08 | |
| `packages/core/test/stack.test.ts` | 0.981 | |
| `packages/core/test/schema.test.ts` | 0.924 | |
| `packages/core/test/check-log.test.ts` | 0.727 | |
| `packages/runner/test/real-game/fixture.test.ts` | 0.674 | |
| `packages/core/test/id-index.test.ts` | 0.611 | |
| `packages/core/test/malformed-files.test.ts` | 0.574 | |
| `scripts/test/lockfiles.test.ts` | 0.543 | |
| `packages/core/test/check-references.test.ts` | 0.473 | |
| `packages/mcp/test/server.test.ts` | 0.428 | |
| `scripts/test/pass-bar.test.ts` | 0.427 | |
| `packages/core/test/diff-lint.test.ts` | 0.426 | |
| `packages/core/test/merged-text.test.ts` | 0.409 | |
| `packages/core/test/allowlist.test.ts` | 0.404 | |
| `packages/core/test/xpath-fast-path.test.ts` | 0.394 | |
| `packages/core/test/fingerprint.test.ts` | 0.336 | |
| `packages/core/test/install-log.test.ts` | 0.282 | |
| `packages/core/test/text-references.test.ts` | 0.242 | |
| `packages/core/test/sources.test.ts` | 0.171 | |
| `packages/core/test/check-game-tests.test.ts` | 0.138 | |
| `contract/tests/core.test.ts` | 0.126 | |
| `packages/core/test/read-log.test.ts` | 0.119 | |
| `packages/core/test/merge-order.test.ts` | 0.079 | |
| `packages/core/test/judge-game-tests.test.ts` | 0.054 | |
| `packages/core/test/testing.test.ts` | 0.051 | |
| `packages/core/test/judge-log.test.ts` | 0.050 | |
| `scripts/test/plugin-snapshot.test.ts` | 0.049 | |
| `scripts/test/evals-workflow.test.ts` | 0.032 | |
| `scripts/test/gate.test.ts` | 0.029 | |
| `scripts/test/classify.test.ts` | 0.025 | |
| `packages/core/test/coverage.test.ts` | 0.023 | |
| `packages/core/test/published-schemas.test.ts` | 0.022 | |
| `scripts/test/eval-mock-tools.test.ts` | 0.014 | |
| `packages/core/test/judge-outcomes.test.ts` | 0.013 | |
| `packages/core/test/judge-references.test.ts` | 0.008 | |
| `packages/core/test/paths.test.ts` | 0.006 | |
| `packages/runner/test/win32-processes.test.ts` | 0.006 | |
| `scripts/test/demo-render.test.ts` | 0.006 | |
| `scripts/test/changelog.test.ts` | 0.006 | |
| `packages/core/test/zod.test.ts` | 0.006 | |
| `packages/mcp/test/manifests.test.ts` | 0.005 | |
| `packages/runner/test/harness.test.ts` | 0.005 | |
| `scripts/test/demo-record.test.ts` | 0.004 | |
| `packages/runner/test/published-schemas.test.ts` | 0.003 | |
| `packages/core/test/runtime-dependencies.test.ts` | 0.003 | |
| `packages/runner/test/process.test.ts` | 0.002 | |
| `scripts/test/eval-workspace.test.ts` | 0.000 | |
| `packages/runner/test/windows-stubs.test.ts` | 0.000 | |

</details>
