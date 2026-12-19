## Bench: 271-3-pbo

- **Run:** 271-3-pbo, 2026-12-19T12:47:07.6809362-07:00, windows 26H2 build 26300.10251
- **Clone:** `E:\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone E:\ (NTFS), TEMP C:\ (NTFS), npm cache C:\ (NTFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

| Workflow | Runs | Mean (s) | SD (s) | Min (s) | Max (s) | Failed |
|---|---:|---:|---:|---:|---:|---:|
| npm ci | 2 | 7.47 | 0.170 | 7.35 | 7.59 |  |
| probe: node -e 0 | 10 | 0.060 | 0.004 | 0.053 | 0.068 |  |
| probe: runner --help (no compile cache) | 10 | 0.158 | 0.003 | 0.155 | 0.168 |  |
| probe: runner --help (warm compile cache) | 10 | 0.104 | 0.003 | 0.100 | 0.111 |  |
| probe: bash -c : | 10 | 0.039 | 0.001 | 0.037 | 0.041 |  |
| probe: git --version | 10 | 0.054 | 0.002 | 0.051 | 0.059 |  |
| git status | 10 | 0.069 | 0.001 | 0.068 | 0.070 |  |
| git log | 10 | 0.057 | 0.001 | 0.056 | 0.059 |  |
| git diff | 10 | 0.067 | 0.001 | 0.066 | 0.068 |  |
| git worktree list | 10 | 0.058 | 0.000 | 0.058 | 0.059 |  |
| git fetch | 10 | 0.454 | 0.047 | 0.418 | 0.583 |  |
| SessionStart hook | 10 | 3.43 | 0.041 | 3.38 | 3.51 |  |
| npm run typecheck | 10 | 0.889 | 0.021 | 0.859 | 0.940 |  |
| npm run contract | 10 | 5.06 | 0.047 | 5.00 | 5.14 |  |
| npm test | 2 | 137.1 | 1.23 | 136.2 | 138.0 |  |
| git commit | 10 | 0.103 | 0.002 | 0.102 | 0.107 |  |
| git switch | 10 | 0.089 | 0.002 | 0.086 | 0.093 |  |

### The 10 slowest test files

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 49.0 | |
| `scripts/test/session-start-sync.test.ts` | 42.9 | |
| `packages/runner/test/run.test.ts` | 23.4 | |
| `scripts/test/release.test.ts` | 19.4 | |
| `packages/runner/test/manual.test.ts` | 13.4 | |
| `packages/mcp/test/packed-bin.test.ts` | 12.9 | |
| `packages/runner/test/game-lock.test.ts` | 12.5 | |
| `packages/runner/test/tests-xml.test.ts` | 12.3 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.25 | |
| `packages/runner/test/deploy.test.ts` | 6.95 | |

<details><summary>All 83 test files</summary>

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 49.0 | |
| `scripts/test/session-start-sync.test.ts` | 42.9 | |
| `packages/runner/test/run.test.ts` | 23.4 | |
| `scripts/test/release.test.ts` | 19.4 | |
| `packages/runner/test/manual.test.ts` | 13.4 | |
| `packages/mcp/test/packed-bin.test.ts` | 12.9 | |
| `packages/runner/test/game-lock.test.ts` | 12.5 | |
| `packages/runner/test/tests-xml.test.ts` | 12.3 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.25 | |
| `packages/runner/test/deploy.test.ts` | 6.95 | |
| `packages/mcp/test/cache.test.ts` | 6.37 | |
| `packages/mcp/test/get-merged-file-tool.test.ts` | 5.66 | |
| `packages/core/test/check-patches.test.ts` | 5.22 | |
| `scripts/test/run-evals.test.ts` | 5.08 | |
| `packages/runner/test/packed-bin.test.ts` | 4.53 | |
| `contract/tests/mcp.test.ts` | 4.48 | |
| `scripts/test/publish.test.ts` | 4.35 | |
| `packages/mcp/test/check-references-tool.test.ts` | 3.97 | |
| `packages/mcp/test/read-log-tool.test.ts` | 3.96 | |
| `packages/runner/test/preflight.test.ts` | 3.62 | |
| `packages/mcp/test/stack-tool.test.ts` | 3.59 | |
| `packages/mcp/test/config-tool.test.ts` | 2.62 | |
| `packages/mcp/test/find-id-tool.test.ts` | 2.58 | |
| `packages/mcp/test/check-layer-files-tool.test.ts` | 2.53 | |
| `packages/mcp/test/schema-tool.test.ts` | 2.52 | |
| `contract/tests/runner.test.ts` | 2.15 | |
| `packages/core/test/harvest.test.ts` | 1.81 | |
| `scripts/test/line-endings.test.ts` | 1.77 | |
| `packages/mcp/test/list-files-tool.test.ts` | 1.46 | |
| `packages/core/test/check-layer-files.test.ts` | 1.43 | |
| `packages/core/test/merged-file.test.ts` | 1.35 | |
| `packages/core/test/merge-layers.test.ts` | 1.25 | |
| `scripts/test/plugin-lint.test.ts` | 1.25 | |
| `packages/runner/test/tests-xsd.test.ts` | 1.11 | |
| `scripts/test/demo-gif.test.ts` | 1.01 | |
| `packages/core/test/config.test.ts` | 0.936 | |
| `packages/core/test/schema.test.ts` | 0.721 | |
| `packages/core/test/stack.test.ts` | 0.633 | |
| `packages/runner/test/real-game/fixture.test.ts` | 0.568 | |
| `packages/core/test/malformed-files.test.ts` | 0.528 | |
| `packages/core/test/id-index.test.ts` | 0.505 | |
| `packages/core/test/check-references.test.ts` | 0.491 | |
| `packages/core/test/diff-lint.test.ts` | 0.431 | |
| `packages/core/test/merged-text.test.ts` | 0.428 | |
| `packages/mcp/test/server.test.ts` | 0.420 | |
| `scripts/test/lockfiles.test.ts` | 0.392 | |
| `scripts/test/pass-bar.test.ts` | 0.392 | |
| `packages/core/test/xpath-fast-path.test.ts` | 0.375 | |
| `packages/core/test/check-log.test.ts` | 0.355 | |
| `packages/core/test/fingerprint.test.ts` | 0.301 | |
| `packages/core/test/allowlist.test.ts` | 0.280 | |
| `packages/core/test/text-references.test.ts` | 0.258 | |
| `packages/core/test/install-log.test.ts` | 0.184 | |
| `packages/core/test/sources.test.ts` | 0.169 | |
| `contract/tests/core.test.ts` | 0.109 | |
| `packages/core/test/read-log.test.ts` | 0.109 | |
| `packages/core/test/check-game-tests.test.ts` | 0.095 | |
| `packages/core/test/merge-order.test.ts` | 0.065 | |
| `packages/core/test/judge-log.test.ts` | 0.053 | |
| `packages/core/test/judge-game-tests.test.ts` | 0.052 | |
| `scripts/test/plugin-snapshot.test.ts` | 0.045 | |
| `packages/core/test/testing.test.ts` | 0.035 | |
| `scripts/test/evals-workflow.test.ts` | 0.032 | |
| `scripts/test/classify.test.ts` | 0.024 | |
| `packages/core/test/coverage.test.ts` | 0.023 | |
| `scripts/test/gate.test.ts` | 0.020 | |
| `scripts/test/eval-mock-tools.test.ts` | 0.016 | |
| `packages/core/test/published-schemas.test.ts` | 0.014 | |
| `packages/core/test/judge-outcomes.test.ts` | 0.012 | |
| `packages/core/test/judge-references.test.ts` | 0.007 | |
| `packages/core/test/paths.test.ts` | 0.006 | |
| `packages/core/test/zod.test.ts` | 0.006 | |
| `packages/runner/test/win32-processes.test.ts` | 0.006 | |
| `scripts/test/changelog.test.ts` | 0.005 | |
| `packages/runner/test/harness.test.ts` | 0.005 | |
| `scripts/test/demo-render.test.ts` | 0.005 | |
| `packages/mcp/test/manifests.test.ts` | 0.004 | |
| `scripts/test/demo-record.test.ts` | 0.004 | |
| `packages/runner/test/published-schemas.test.ts` | 0.003 | |
| `packages/core/test/runtime-dependencies.test.ts` | 0.003 | |
| `packages/runner/test/process.test.ts` | 0.002 | |
| `scripts/test/eval-workspace.test.ts` | 0.000 | |
| `packages/runner/test/windows-stubs.test.ts` | 0.000 | |

</details>
