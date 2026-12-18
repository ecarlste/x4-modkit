## Bench: baseline

- **Run:** baseline, 2026-12-18T13:11:03.5447116-07:00, windows 26H2 build 26300.9974
- **Clone:** `C:\Users\ecarl\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 2133 MT/s, 8 GB at 2133 MT/s, 8 GB at 2133 MT/s, 8 GB at 2133 MT/s
- **Power plan:** 381b4222-f694-41f0-9685-ff5bb260df2e  (Balanced)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone C:\ (NTFS), TEMP C:\ (NTFS), npm cache C:\ (NTFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

| Workflow | Runs | Mean (s) | SD (s) | Min (s) | Max (s) | Failed |
|---|---:|---:|---:|---:|---:|---:|
| npm ci | 2 | 11.4 | 0.462 | 11.1 | 11.7 |  |
| probe: node -e 0 | 10 | 0.155 | 0.018 | 0.142 | 0.195 |  |
| probe: runner --help (no compile cache) | 10 | 0.332 | 0.022 | 0.305 | 0.368 |  |
| probe: runner --help (warm compile cache) | 10 | 0.245 | 0.016 | 0.220 | 0.268 |  |
| probe: bash -c : | 10 | 0.138 | 0.009 | 0.128 | 0.162 |  |
| probe: git --version | 10 | 0.126 | 0.011 | 0.116 | 0.153 |  |
| git status | 10 | 0.180 | 0.021 | 0.157 | 0.232 |  |
| git log | 10 | 0.144 | 0.009 | 0.127 | 0.160 |  |
| git diff | 10 | 0.158 | 0.007 | 0.140 | 0.165 |  |
| git worktree list | 10 | 0.145 | 0.010 | 0.133 | 0.162 |  |
| git fetch | 10 | 0.647 | 0.059 | 0.595 | 0.794 |  |
| SessionStart hook | 10 | 103.1 | 5.85 | 96.6 | 111.3 |  |
| npm run typecheck | 10 | 1.46 | 0.058 | 1.38 | 1.55 |  |
| npm run contract | 10 | 8.67 | 0.307 | 8.18 | 9.18 |  |
| npm test | 2 | 363.2 | 4.90 | 359.8 | 366.7 |  |
| git commit | 10 | 0.221 | 0.010 | 0.207 | 0.235 |  |
| git switch | 10 | 0.226 | 0.024 | 0.200 | 0.280 |  |

### The 10 slowest test files

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/session-start-sync.test.ts` | 230.6 | |
| `scripts/test/merge-into-integration.test.ts` | 92.2 | |
| `scripts/test/release.test.ts` | 38.1 | |
| `packages/runner/test/run.test.ts` | 33.4 | |
| `packages/mcp/test/packed-bin.test.ts` | 23.1 | |
| `packages/runner/test/tests-xml.test.ts` | 21.7 | |
| `packages/runner/test/manual.test.ts` | 20.2 | |
| `packages/runner/test/game-lock.test.ts` | 15.9 | |
| `scripts/test/run-evals.test.ts` | 12.7 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 10.9 | |

<details><summary>All 83 test files</summary>

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/session-start-sync.test.ts` | 230.6 | |
| `scripts/test/merge-into-integration.test.ts` | 92.2 | |
| `scripts/test/release.test.ts` | 38.1 | |
| `packages/runner/test/run.test.ts` | 33.4 | |
| `packages/mcp/test/packed-bin.test.ts` | 23.1 | |
| `packages/runner/test/tests-xml.test.ts` | 21.7 | |
| `packages/runner/test/manual.test.ts` | 20.2 | |
| `packages/runner/test/game-lock.test.ts` | 15.9 | |
| `scripts/test/run-evals.test.ts` | 12.7 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 10.9 | |
| `packages/runner/test/deploy.test.ts` | 9.45 | |
| `packages/mcp/test/cache.test.ts` | 9.40 | |
| `packages/mcp/test/get-merged-file-tool.test.ts` | 8.55 | |
| `packages/core/test/check-patches.test.ts` | 8.06 | |
| `scripts/test/publish.test.ts` | 7.45 | |
| `packages/runner/test/packed-bin.test.ts` | 6.73 | |
| `packages/mcp/test/check-references-tool.test.ts` | 6.70 | |
| `packages/runner/test/preflight.test.ts` | 6.10 | |
| `packages/mcp/test/read-log-tool.test.ts` | 6.01 | |
| `contract/tests/mcp.test.ts` | 5.94 | |
| `packages/mcp/test/stack-tool.test.ts` | 5.37 | |
| `packages/mcp/test/check-layer-files-tool.test.ts` | 4.50 | |
| `packages/mcp/test/find-id-tool.test.ts` | 4.07 | |
| `packages/core/test/merged-file.test.ts` | 3.92 | |
| `contract/tests/runner.test.ts` | 3.83 | |
| `packages/mcp/test/schema-tool.test.ts` | 3.38 | |
| `packages/mcp/test/config-tool.test.ts` | 3.34 | |
| `packages/core/test/harvest.test.ts` | 3.14 | |
| `packages/core/test/check-layer-files.test.ts` | 2.73 | |
| `scripts/test/line-endings.test.ts` | 2.37 | |
| `packages/core/test/merge-layers.test.ts` | 2.22 | |
| `packages/mcp/test/list-files-tool.test.ts` | 2.21 | |
| `scripts/test/demo-gif.test.ts` | 2.18 | |
| `scripts/test/plugin-lint.test.ts` | 1.79 | |
| `packages/core/test/schema.test.ts` | 1.51 | |
| `packages/core/test/check-references.test.ts` | 1.49 | |
| `packages/core/test/config.test.ts` | 1.45 | |
| `packages/runner/test/tests-xsd.test.ts` | 1.37 | |
| `packages/core/test/check-log.test.ts` | 1.25 | |
| `packages/core/test/id-index.test.ts` | 1.23 | |
| `packages/core/test/stack.test.ts` | 1.20 | |
| `packages/core/test/malformed-files.test.ts` | 0.966 | |
| `packages/runner/test/real-game/fixture.test.ts` | 0.895 | |
| `scripts/test/pass-bar.test.ts` | 0.872 | |
| `packages/core/test/diff-lint.test.ts` | 0.820 | |
| `packages/core/test/xpath-fast-path.test.ts` | 0.758 | |
| `packages/core/test/merged-text.test.ts` | 0.656 | |
| `packages/core/test/allowlist.test.ts` | 0.610 | |
| `packages/core/test/install-log.test.ts` | 0.547 | |
| `scripts/test/lockfiles.test.ts` | 0.521 | |
| `packages/mcp/test/server.test.ts` | 0.477 | |
| `packages/core/test/text-references.test.ts` | 0.450 | |
| `packages/core/test/fingerprint.test.ts` | 0.392 | |
| `packages/core/test/sources.test.ts` | 0.347 | |
| `packages/core/test/read-log.test.ts` | 0.246 | |
| `contract/tests/core.test.ts` | 0.245 | |
| `packages/core/test/merge-order.test.ts` | 0.203 | |
| `packages/core/test/check-game-tests.test.ts` | 0.162 | |
| `scripts/test/plugin-snapshot.test.ts` | 0.102 | |
| `scripts/test/gate.test.ts` | 0.081 | |
| `scripts/test/evals-workflow.test.ts` | 0.072 | |
| `packages/core/test/judge-log.test.ts` | 0.069 | |
| `packages/core/test/judge-game-tests.test.ts` | 0.053 | |
| `scripts/test/eval-mock-tools.test.ts` | 0.053 | |
| `packages/core/test/testing.test.ts` | 0.045 | |
| `scripts/test/classify.test.ts` | 0.025 | |
| `packages/core/test/coverage.test.ts` | 0.021 | |
| `packages/core/test/published-schemas.test.ts` | 0.019 | |
| `packages/core/test/judge-outcomes.test.ts` | 0.012 | |
| `packages/runner/test/win32-processes.test.ts` | 0.011 | |
| `packages/core/test/judge-references.test.ts` | 0.008 | |
| `packages/runner/test/harness.test.ts` | 0.006 | |
| `packages/core/test/paths.test.ts` | 0.006 | |
| `scripts/test/demo-render.test.ts` | 0.005 | |
| `scripts/test/changelog.test.ts` | 0.005 | |
| `packages/mcp/test/manifests.test.ts` | 0.004 | |
| `packages/runner/test/published-schemas.test.ts` | 0.004 | |
| `packages/core/test/zod.test.ts` | 0.004 | |
| `scripts/test/demo-record.test.ts` | 0.004 | |
| `packages/core/test/runtime-dependencies.test.ts` | 0.004 | |
| `packages/runner/test/process.test.ts` | 0.002 | |
| `scripts/test/eval-workspace.test.ts` | 0.000 | |
| `packages/runner/test/windows-stubs.test.ts` | 0.000 | |

</details>
