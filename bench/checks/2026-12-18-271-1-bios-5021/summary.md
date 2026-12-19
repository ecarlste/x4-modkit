## Bench: 271-1-bios-5021

- **Run:** 271-1-bios-5021, 2026-12-18T21:48:14.3064623-07:00, windows 26H2 build 26300.10251
- **Clone:** `E:\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 2133 MT/s, 8 GB at 2133 MT/s, 8 GB at 2133 MT/s, 8 GB at 2133 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone E:\ (NTFS), TEMP C:\ (NTFS), npm cache C:\ (NTFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

| Workflow | Runs | Mean (s) | SD (s) | Min (s) | Max (s) | Failed |
|---|---:|---:|---:|---:|---:|---:|
| npm ci | 2 | 7.41 | 0.495 | 7.05 | 7.76 |  |
| probe: node -e 0 | 10 | 0.053 | 0.007 | 0.049 | 0.072 |  |
| probe: runner --help (no compile cache) | 10 | 0.161 | 0.004 | 0.157 | 0.168 |  |
| probe: runner --help (warm compile cache) | 10 | 0.101 | 0.002 | 0.100 | 0.105 |  |
| probe: bash -c : | 10 | 0.039 | 0.002 | 0.037 | 0.043 |  |
| probe: git --version | 10 | 0.050 | 0.000 | 0.050 | 0.051 |  |
| git status | 10 | 0.068 | 0.000 | 0.068 | 0.069 |  |
| git log | 10 | 0.056 | 0.001 | 0.055 | 0.058 |  |
| git diff | 10 | 0.068 | 0.001 | 0.067 | 0.070 |  |
| git worktree list | 10 | 0.058 | 0.000 | 0.058 | 0.058 |  |
| git fetch | 10 | 0.447 | 0.019 | 0.425 | 0.494 |  |
| SessionStart hook | 10 | 3.55 | 0.042 | 3.49 | 3.62 |  |
| npm run typecheck | 10 | 0.936 | 0.011 | 0.922 | 0.956 |  |
| npm run contract | 10 | 5.20 | 0.047 | 5.15 | 5.29 |  |
| npm test | 2 | 141.9 | 2.27 | 140.3 | 143.5 |  |
| git commit | 10 | 0.106 | 0.001 | 0.105 | 0.109 |  |
| git switch | 10 | 0.090 | 0.003 | 0.087 | 0.094 |  |

### The 10 slowest test files

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 50.8 | |
| `scripts/test/session-start-sync.test.ts` | 44.8 | |
| `packages/runner/test/run.test.ts` | 23.8 | |
| `scripts/test/release.test.ts` | 20.6 | |
| `packages/mcp/test/packed-bin.test.ts` | 14.4 | |
| `packages/runner/test/manual.test.ts` | 13.8 | |
| `packages/runner/test/game-lock.test.ts` | 12.7 | |
| `packages/runner/test/tests-xml.test.ts` | 12.7 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 8.62 | |
| `packages/mcp/test/cache.test.ts` | 7.43 | |

<details><summary>All 83 test files</summary>

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 50.8 | |
| `scripts/test/session-start-sync.test.ts` | 44.8 | |
| `packages/runner/test/run.test.ts` | 23.8 | |
| `scripts/test/release.test.ts` | 20.6 | |
| `packages/mcp/test/packed-bin.test.ts` | 14.4 | |
| `packages/runner/test/manual.test.ts` | 13.8 | |
| `packages/runner/test/game-lock.test.ts` | 12.7 | |
| `packages/runner/test/tests-xml.test.ts` | 12.7 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 8.62 | |
| `packages/mcp/test/cache.test.ts` | 7.43 | |
| `packages/runner/test/deploy.test.ts` | 7.15 | |
| `packages/mcp/test/get-merged-file-tool.test.ts` | 6.39 | |
| `scripts/test/run-evals.test.ts` | 5.67 | |
| `contract/tests/mcp.test.ts` | 5.05 | |
| `packages/core/test/check-patches.test.ts` | 4.93 | |
| `packages/runner/test/packed-bin.test.ts` | 4.76 | |
| `scripts/test/publish.test.ts` | 4.72 | |
| `packages/mcp/test/read-log-tool.test.ts` | 4.57 | |
| `packages/mcp/test/check-references-tool.test.ts` | 4.49 | |
| `packages/mcp/test/stack-tool.test.ts` | 4.26 | |
| `packages/runner/test/preflight.test.ts` | 3.70 | |
| `packages/mcp/test/find-id-tool.test.ts` | 3.17 | |
| `packages/mcp/test/config-tool.test.ts` | 3.04 | |
| `packages/mcp/test/check-layer-files-tool.test.ts` | 2.90 | |
| `packages/mcp/test/schema-tool.test.ts` | 2.87 | |
| `contract/tests/runner.test.ts` | 2.39 | |
| `scripts/test/line-endings.test.ts` | 1.92 | |
| `packages/core/test/merge-layers.test.ts` | 1.74 | |
| `packages/core/test/merged-file.test.ts` | 1.70 | |
| `packages/mcp/test/list-files-tool.test.ts` | 1.69 | |
| `packages/core/test/harvest.test.ts` | 1.67 | |
| `scripts/test/plugin-lint.test.ts` | 1.54 | |
| `packages/core/test/check-layer-files.test.ts` | 1.43 | |
| `packages/runner/test/tests-xsd.test.ts` | 1.15 | |
| `scripts/test/demo-gif.test.ts` | 1.11 | |
| `packages/core/test/config.test.ts` | 0.899 | |
| `packages/core/test/stack.test.ts` | 0.888 | |
| `packages/core/test/merged-text.test.ts` | 0.753 | |
| `packages/core/test/schema.test.ts` | 0.737 | |
| `packages/core/test/diff-lint.test.ts` | 0.700 | |
| `packages/core/test/check-references.test.ts` | 0.609 | |
| `packages/runner/test/real-game/fixture.test.ts` | 0.602 | |
| `packages/core/test/id-index.test.ts` | 0.474 | |
| `packages/mcp/test/server.test.ts` | 0.464 | |
| `packages/core/test/malformed-files.test.ts` | 0.451 | |
| `scripts/test/pass-bar.test.ts` | 0.431 | |
| `scripts/test/lockfiles.test.ts` | 0.425 | |
| `packages/core/test/check-log.test.ts` | 0.395 | |
| `packages/core/test/allowlist.test.ts` | 0.394 | |
| `packages/core/test/xpath-fast-path.test.ts` | 0.375 | |
| `packages/core/test/fingerprint.test.ts` | 0.249 | |
| `packages/core/test/text-references.test.ts` | 0.221 | |
| `packages/core/test/install-log.test.ts` | 0.202 | |
| `packages/core/test/sources.test.ts` | 0.171 | |
| `contract/tests/core.test.ts` | 0.134 | |
| `packages/core/test/read-log.test.ts` | 0.104 | |
| `packages/core/test/check-game-tests.test.ts` | 0.098 | |
| `packages/core/test/merge-order.test.ts` | 0.079 | |
| `scripts/test/plugin-snapshot.test.ts` | 0.066 | |
| `packages/core/test/judge-game-tests.test.ts` | 0.064 | |
| `packages/core/test/judge-log.test.ts` | 0.055 | |
| `packages/core/test/testing.test.ts` | 0.030 | |
| `scripts/test/evals-workflow.test.ts` | 0.027 | |
| `scripts/test/classify.test.ts` | 0.025 | |
| `scripts/test/gate.test.ts` | 0.023 | |
| `packages/core/test/coverage.test.ts` | 0.022 | |
| `packages/core/test/published-schemas.test.ts` | 0.020 | |
| `packages/core/test/judge-outcomes.test.ts` | 0.014 | |
| `scripts/test/eval-mock-tools.test.ts` | 0.013 | |
| `packages/core/test/judge-references.test.ts` | 0.008 | |
| `packages/core/test/paths.test.ts` | 0.007 | |
| `packages/core/test/zod.test.ts` | 0.007 | |
| `scripts/test/demo-record.test.ts` | 0.007 | |
| `scripts/test/demo-render.test.ts` | 0.006 | |
| `packages/runner/test/win32-processes.test.ts` | 0.006 | |
| `scripts/test/changelog.test.ts` | 0.005 | |
| `packages/runner/test/harness.test.ts` | 0.005 | |
| `packages/mcp/test/manifests.test.ts` | 0.005 | |
| `packages/runner/test/published-schemas.test.ts` | 0.004 | |
| `packages/core/test/runtime-dependencies.test.ts` | 0.003 | |
| `packages/runner/test/process.test.ts` | 0.002 | |
| `scripts/test/eval-workspace.test.ts` | 0.000 | |
| `packages/runner/test/windows-stubs.test.ts` | 0.000 | |

</details>
