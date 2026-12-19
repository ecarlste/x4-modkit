## Bench: 271-2-docp

- **Run:** 271-2-docp, 2026-12-18T23:41:20.0582916-07:00, windows 26H2 build 26300.10251
- **Clone:** `E:\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone E:\ (NTFS), TEMP C:\ (NTFS), npm cache C:\ (NTFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

| Workflow | Runs | Mean (s) | SD (s) | Min (s) | Max (s) | Failed |
|---|---:|---:|---:|---:|---:|---:|
| npm ci | 2 | 8.00 | 0.063 | 7.96 | 8.04 |  |
| probe: node -e 0 | 10 | 0.048 | 0.001 | 0.047 | 0.051 |  |
| probe: runner --help (no compile cache) | 10 | 0.158 | 0.003 | 0.155 | 0.164 |  |
| probe: runner --help (warm compile cache) | 10 | 0.099 | 0.001 | 0.098 | 0.102 |  |
| probe: bash -c : | 10 | 0.040 | 0.005 | 0.037 | 0.050 |  |
| probe: git --version | 10 | 0.052 | 0.000 | 0.051 | 0.053 |  |
| git status | 10 | 0.070 | 0.000 | 0.069 | 0.071 |  |
| git log | 10 | 0.058 | 0.001 | 0.057 | 0.059 |  |
| git diff | 10 | 0.068 | 0.000 | 0.068 | 0.069 |  |
| git worktree list | 10 | 0.061 | 0.001 | 0.060 | 0.064 |  |
| git fetch | 10 | 0.393 | 0.010 | 0.377 | 0.408 |  |
| SessionStart hook | 10 | 3.52 | 0.042 | 3.45 | 3.59 |  |
| npm run typecheck | 10 | 0.898 | 0.013 | 0.879 | 0.920 |  |
| npm run contract | 10 | 5.08 | 0.022 | 5.05 | 5.12 |  |
| npm test | 2 | 139.8 | 0.836 | 139.2 | 140.4 |  |
| git commit | 10 | 0.102 | 0.001 | 0.100 | 0.105 |  |
| git switch | 10 | 0.089 | 0.002 | 0.086 | 0.092 |  |

### The 10 slowest test files

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 50.8 | |
| `scripts/test/session-start-sync.test.ts` | 44.4 | |
| `packages/runner/test/run.test.ts` | 23.4 | |
| `scripts/test/release.test.ts` | 20.9 | |
| `packages/mcp/test/packed-bin.test.ts` | 13.9 | |
| `packages/runner/test/manual.test.ts` | 13.5 | |
| `packages/runner/test/game-lock.test.ts` | 12.6 | |
| `packages/runner/test/tests-xml.test.ts` | 12.4 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.85 | |
| `packages/runner/test/deploy.test.ts` | 6.97 | |

<details><summary>All 83 test files</summary>

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/merge-into-integration.test.ts` | 50.8 | |
| `scripts/test/session-start-sync.test.ts` | 44.4 | |
| `packages/runner/test/run.test.ts` | 23.4 | |
| `scripts/test/release.test.ts` | 20.9 | |
| `packages/mcp/test/packed-bin.test.ts` | 13.9 | |
| `packages/runner/test/manual.test.ts` | 13.5 | |
| `packages/runner/test/game-lock.test.ts` | 12.6 | |
| `packages/runner/test/tests-xml.test.ts` | 12.4 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 7.85 | |
| `packages/runner/test/deploy.test.ts` | 6.97 | |
| `packages/mcp/test/cache.test.ts` | 6.21 | |
| `packages/core/test/check-patches.test.ts` | 6.11 | |
| `packages/mcp/test/get-merged-file-tool.test.ts` | 5.69 | |
| `scripts/test/run-evals.test.ts` | 5.29 | |
| `scripts/test/publish.test.ts` | 4.75 | |
| `packages/runner/test/packed-bin.test.ts` | 4.70 | |
| `contract/tests/mcp.test.ts` | 4.41 | |
| `packages/mcp/test/check-references-tool.test.ts` | 4.10 | |
| `packages/mcp/test/read-log-tool.test.ts` | 3.98 | |
| `packages/mcp/test/stack-tool.test.ts` | 3.76 | |
| `packages/runner/test/preflight.test.ts` | 3.59 | |
| `packages/mcp/test/find-id-tool.test.ts` | 2.77 | |
| `packages/mcp/test/config-tool.test.ts` | 2.65 | |
| `packages/mcp/test/check-layer-files-tool.test.ts` | 2.62 | |
| `packages/mcp/test/schema-tool.test.ts` | 2.55 | |
| `contract/tests/runner.test.ts` | 2.12 | |
| `scripts/test/line-endings.test.ts` | 2.12 | |
| `packages/core/test/harvest.test.ts` | 1.90 | |
| `packages/core/test/merge-layers.test.ts` | 1.69 | |
| `packages/core/test/check-layer-files.test.ts` | 1.63 | |
| `packages/mcp/test/list-files-tool.test.ts` | 1.59 | |
| `packages/core/test/merged-file.test.ts` | 1.56 | |
| `scripts/test/plugin-lint.test.ts` | 1.32 | |
| `packages/runner/test/tests-xsd.test.ts` | 1.12 | |
| `scripts/test/demo-gif.test.ts` | 1.02 | |
| `packages/core/test/schema.test.ts` | 0.870 | |
| `packages/core/test/config.test.ts` | 0.868 | |
| `packages/core/test/stack.test.ts` | 0.818 | |
| `packages/core/test/check-references.test.ts` | 0.580 | |
| `packages/runner/test/real-game/fixture.test.ts` | 0.577 | |
| `scripts/test/lockfiles.test.ts` | 0.519 | |
| `packages/core/test/check-log.test.ts` | 0.517 | |
| `packages/core/test/diff-lint.test.ts` | 0.517 | |
| `packages/core/test/merged-text.test.ts` | 0.471 | |
| `packages/core/test/id-index.test.ts` | 0.435 | |
| `packages/mcp/test/server.test.ts` | 0.434 | |
| `packages/core/test/xpath-fast-path.test.ts` | 0.413 | |
| `scripts/test/pass-bar.test.ts` | 0.407 | |
| `packages/core/test/malformed-files.test.ts` | 0.395 | |
| `packages/core/test/text-references.test.ts` | 0.369 | |
| `packages/core/test/allowlist.test.ts` | 0.274 | |
| `packages/core/test/fingerprint.test.ts` | 0.244 | |
| `packages/core/test/sources.test.ts` | 0.198 | |
| `packages/core/test/install-log.test.ts` | 0.187 | |
| `contract/tests/core.test.ts` | 0.128 | |
| `packages/core/test/check-game-tests.test.ts` | 0.100 | |
| `packages/core/test/read-log.test.ts` | 0.094 | |
| `packages/core/test/merge-order.test.ts` | 0.078 | |
| `packages/core/test/judge-game-tests.test.ts` | 0.065 | |
| `scripts/test/plugin-snapshot.test.ts` | 0.054 | |
| `packages/core/test/judge-log.test.ts` | 0.053 | |
| `packages/core/test/testing.test.ts` | 0.047 | |
| `packages/core/test/coverage.test.ts` | 0.032 | |
| `scripts/test/gate.test.ts` | 0.027 | |
| `scripts/test/evals-workflow.test.ts` | 0.027 | |
| `scripts/test/classify.test.ts` | 0.027 | |
| `packages/core/test/published-schemas.test.ts` | 0.017 | |
| `packages/core/test/judge-outcomes.test.ts` | 0.017 | |
| `scripts/test/eval-mock-tools.test.ts` | 0.012 | |
| `packages/core/test/judge-references.test.ts` | 0.007 | |
| `scripts/test/demo-render.test.ts` | 0.006 | |
| `packages/core/test/paths.test.ts` | 0.006 | |
| `packages/runner/test/win32-processes.test.ts` | 0.006 | |
| `scripts/test/changelog.test.ts` | 0.005 | |
| `packages/core/test/zod.test.ts` | 0.005 | |
| `packages/runner/test/harness.test.ts` | 0.005 | |
| `packages/mcp/test/manifests.test.ts` | 0.004 | |
| `scripts/test/demo-record.test.ts` | 0.004 | |
| `packages/runner/test/published-schemas.test.ts` | 0.003 | |
| `packages/core/test/runtime-dependencies.test.ts` | 0.003 | |
| `packages/runner/test/process.test.ts` | 0.002 | |
| `scripts/test/eval-workspace.test.ts` | 0.000 | |
| `packages/runner/test/windows-stubs.test.ts` | 0.000 | |

</details>
