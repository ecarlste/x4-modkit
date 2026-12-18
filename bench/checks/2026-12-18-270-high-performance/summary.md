## Bench: 270-high-performance

- **Run:** 270-high-performance, 2026-12-18T15:42:28.4915321-07:00, windows 26H2 build 26300.9974
- **Clone:** `E:\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 2133 MT/s, 8 GB at 2133 MT/s, 8 GB at 2133 MT/s, 8 GB at 2133 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone E:\ (NTFS), TEMP C:\ (NTFS), npm cache C:\ (NTFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

| Workflow | Runs | Mean (s) | SD (s) | Min (s) | Max (s) | Failed |
|---|---:|---:|---:|---:|---:|---:|
| npm ci | 2 | 8.68 | 0.275 | 8.49 | 8.88 |  |
| probe: node -e 0 | 10 | 0.056 | 0.001 | 0.055 | 0.057 |  |
| probe: runner --help (no compile cache) | 10 | 0.171 | 0.002 | 0.168 | 0.175 |  |
| probe: runner --help (warm compile cache) | 10 | 0.111 | 0.002 | 0.109 | 0.115 |  |
| probe: bash -c : | 10 | 0.044 | 0.000 | 0.044 | 0.044 |  |
| probe: git --version | 10 | 0.058 | 0.002 | 0.056 | 0.064 |  |
| git status | 10 | 0.079 | 0.003 | 0.076 | 0.084 |  |
| git log | 10 | 0.063 | 0.001 | 0.062 | 0.065 |  |
| git diff | 10 | 0.075 | 0.001 | 0.074 | 0.076 |  |
| git worktree list | 10 | 0.066 | 0.002 | 0.064 | 0.069 |  |
| git fetch | 10 | 0.468 | 0.010 | 0.458 | 0.482 |  |
| SessionStart hook | 10 | 6.44 | 0.039 | 6.37 | 6.49 |  |
| npm run typecheck | 10 | 1.01 | 0.011 | 0.990 | 1.02 |  |
| npm run contract | 10 | 5.62 | 0.029 | 5.57 | 5.66 |  |
| npm test | 2 | 149.4 | 1.04 | 148.7 | 150.2 | 2 |
| git commit | 10 | 0.111 | 0.001 | 0.110 | 0.114 |  |
| git switch | 10 | 0.098 | 0.003 | 0.093 | 0.101 |  |

### The 10 slowest test files

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 56.4 | |
| `scripts/test/session-start-sync.test.ts` | 53.8 | |
| `packages/runner/test/run.test.ts` | 23.3 | |
| `scripts/test/release.test.ts` | 22.8 | |
| `packages/mcp/test/packed-bin.test.ts` | 16.3 | |
| `packages/runner/test/manual.test.ts` | 13.6 | |
| `packages/runner/test/tests-xml.test.ts` | 13.6 | |
| `packages/runner/test/game-lock.test.ts` | 13.1 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 8.60 | |
| `packages/core/test/check-patches.test.ts` | 8.58 | 2 |

<details><summary>All 83 test files</summary>

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 56.4 | |
| `scripts/test/session-start-sync.test.ts` | 53.8 | |
| `packages/runner/test/run.test.ts` | 23.3 | |
| `scripts/test/release.test.ts` | 22.8 | |
| `packages/mcp/test/packed-bin.test.ts` | 16.3 | |
| `packages/runner/test/manual.test.ts` | 13.6 | |
| `packages/runner/test/tests-xml.test.ts` | 13.6 | |
| `packages/runner/test/game-lock.test.ts` | 13.1 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 8.60 | |
| `packages/core/test/check-patches.test.ts` | 8.58 | 2 |
| `packages/mcp/test/cache.test.ts` | 7.49 | |
| `packages/runner/test/deploy.test.ts` | 7.07 | |
| `packages/mcp/test/get-merged-file-tool.test.ts` | 6.78 | |
| `scripts/test/run-evals.test.ts` | 6.27 | |
| `scripts/test/publish.test.ts` | 5.24 | |
| `packages/runner/test/packed-bin.test.ts` | 5.13 | |
| `contract/tests/mcp.test.ts` | 4.88 | |
| `packages/mcp/test/read-log-tool.test.ts` | 4.63 | |
| `packages/mcp/test/check-references-tool.test.ts` | 4.58 | |
| `packages/mcp/test/stack-tool.test.ts` | 4.24 | |
| `packages/runner/test/preflight.test.ts` | 3.89 | |
| `packages/mcp/test/config-tool.test.ts` | 3.16 | |
| `packages/mcp/test/find-id-tool.test.ts` | 3.06 | |
| `packages/mcp/test/check-layer-files-tool.test.ts` | 2.97 | |
| `packages/mcp/test/schema-tool.test.ts` | 2.80 | |
| `packages/core/test/harvest.test.ts` | 2.64 | |
| `contract/tests/runner.test.ts` | 2.40 | |
| `scripts/test/line-endings.test.ts` | 2.21 | |
| `packages/core/test/check-layer-files.test.ts` | 2.01 | |
| `packages/mcp/test/list-files-tool.test.ts` | 1.81 | |
| `packages/core/test/merged-file.test.ts` | 1.66 | |
| `scripts/test/plugin-lint.test.ts` | 1.61 | |
| `packages/core/test/merge-layers.test.ts` | 1.58 | |
| `packages/core/test/schema.test.ts` | 1.40 | |
| `scripts/test/demo-gif.test.ts` | 1.34 | |
| `packages/runner/test/tests-xsd.test.ts` | 1.17 | |
| `packages/core/test/merged-text.test.ts` | 1.10 | |
| `packages/core/test/config.test.ts` | 1.09 | |
| `packages/core/test/stack.test.ts` | 0.986 | |
| `packages/core/test/id-index.test.ts` | 0.675 | |
| `packages/core/test/fingerprint.test.ts` | 0.662 | |
| `packages/core/test/check-references.test.ts` | 0.596 | |
| `packages/runner/test/real-game/fixture.test.ts` | 0.559 | |
| `packages/core/test/check-log.test.ts` | 0.549 | |
| `packages/core/test/diff-lint.test.ts` | 0.540 | |
| `scripts/test/lockfiles.test.ts` | 0.528 | |
| `packages/core/test/malformed-files.test.ts` | 0.509 | |
| `packages/mcp/test/server.test.ts` | 0.470 | |
| `scripts/test/pass-bar.test.ts` | 0.458 | |
| `packages/core/test/xpath-fast-path.test.ts` | 0.454 | |
| `packages/core/test/allowlist.test.ts` | 0.314 | |
| `packages/core/test/sources.test.ts` | 0.255 | |
| `packages/core/test/text-references.test.ts` | 0.240 | |
| `packages/core/test/install-log.test.ts` | 0.232 | |
| `contract/tests/core.test.ts` | 0.152 | |
| `scripts/test/plugin-snapshot.test.ts` | 0.133 | |
| `packages/core/test/read-log.test.ts` | 0.113 | |
| `packages/core/test/check-game-tests.test.ts` | 0.098 | |
| `packages/core/test/merge-order.test.ts` | 0.077 | |
| `packages/core/test/judge-log.test.ts` | 0.073 | |
| `packages/core/test/judge-game-tests.test.ts` | 0.052 | |
| `packages/core/test/testing.test.ts` | 0.044 | |
| `scripts/test/evals-workflow.test.ts` | 0.031 | |
| `scripts/test/classify.test.ts` | 0.024 | |
| `scripts/test/gate.test.ts` | 0.022 | |
| `packages/core/test/published-schemas.test.ts` | 0.021 | |
| `packages/core/test/coverage.test.ts` | 0.020 | |
| `scripts/test/eval-mock-tools.test.ts` | 0.014 | |
| `packages/core/test/judge-outcomes.test.ts` | 0.013 | |
| `packages/core/test/judge-references.test.ts` | 0.008 | |
| `packages/runner/test/win32-processes.test.ts` | 0.007 | |
| `scripts/test/demo-render.test.ts` | 0.006 | |
| `scripts/test/changelog.test.ts` | 0.006 | |
| `packages/core/test/paths.test.ts` | 0.006 | |
| `packages/core/test/zod.test.ts` | 0.005 | |
| `packages/mcp/test/manifests.test.ts` | 0.005 | |
| `packages/runner/test/harness.test.ts` | 0.005 | |
| `scripts/test/demo-record.test.ts` | 0.005 | |
| `packages/runner/test/published-schemas.test.ts` | 0.003 | |
| `packages/core/test/runtime-dependencies.test.ts` | 0.003 | |
| `packages/runner/test/process.test.ts` | 0.002 | |
| `scripts/test/eval-workspace.test.ts` | 0.000 | |
| `packages/runner/test/windows-stubs.test.ts` | 0.000 | |

</details>
