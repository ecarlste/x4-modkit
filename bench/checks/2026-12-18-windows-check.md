## Bench: check

- **Run:** check, 2026-12-18T11:18:06.4511953-07:00, windows 26H2 build 26300.9974
- **Clone:** `C:\Users\ecarl\workspace\x4-modkit-bench` at `e5b0871` on `main`, 1 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 2133 MT/s, 8 GB at 2133 MT/s, 8 GB at 2133 MT/s, 8 GB at 2133 MT/s
- **Power plan:** 381b4222-f694-41f0-9685-ff5bb260df2e  (Balanced)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone C:\ (NTFS), TEMP C:\ (NTFS), npm cache C:\ (NTFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, unavailable: The term 'gh' is not recognized as the name of a cmdlet, function, script file, or operable program. Check the spelling of the name, or if a path was included, verify that the path is correct and try again.
- **Runs:** 2 each, 1 for the suite and npm ci, 0 untimed warm-up

| Workflow | Runs | Mean (s) | SD (s) | Min (s) | Max (s) | Failed |
|---|---:|---:|---:|---:|---:|---:|
| npm ci | 1 | 12.2 | – | 12.2 | 12.2 |  |
| probe: node -e 0 | 2 | 0.161 | 0.005 | 0.157 | 0.164 |  |
| probe: runner --help (no compile cache) | 2 | 0.810 | 0.660 | 0.344 | 1.28 |  |
| probe: runner --help (warm compile cache) | 2 | 0.284 | 0.017 | 0.272 | 0.297 |  |
| probe: bash -c : | 2 | 0.149 | 0.014 | 0.140 | 0.159 |  |
| probe: git --version | 2 | 0.148 | 0.004 | 0.145 | 0.151 |  |
| git status | 2 | 0.198 | 0.001 | 0.197 | 0.199 |  |
| git log | 2 | 0.163 | 0.006 | 0.160 | 0.167 |  |
| git diff | 2 | 0.161 | 0.012 | 0.152 | 0.170 |  |
| git worktree list | 2 | 0.148 | 0.007 | 0.143 | 0.153 |  |
| git fetch | 2 | 0.712 | 0.007 | 0.708 | 0.717 |  |
| SessionStart hook | 2 | 3.04 | 0.162 | 2.93 | 3.16 |  |
| npm run typecheck | 2 | 1.93 | 0.130 | 1.84 | 2.02 |  |
| npm run contract | 2 | 11.5 | 2.73 | 9.59 | 13.5 |  |
| npm test | 1 | 396.8 | – | 396.8 | 396.8 | 1 |
| git commit | 2 | 0.286 | 0.018 | 0.273 | 0.299 |  |
| git switch | 2 | 0.237 | 0.007 | 0.232 | 0.242 |  |

### The 10 slowest test files

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/session-start-sync.test.ts` | 233.8 | 1 |
| `scripts/test/merge-into-integration.test.ts` | 108.6 | |
| `scripts/test/release.test.ts` | 44.1 | |
| `packages/runner/test/run.test.ts` | 42.4 | |
| `packages/mcp/test/packed-bin.test.ts` | 32.2 | |
| `packages/runner/test/tests-xml.test.ts` | 24.9 | |
| `packages/runner/test/manual.test.ts` | 23.4 | |
| `packages/runner/test/game-lock.test.ts` | 17.1 | |
| `scripts/test/run-evals.test.ts` | 16.6 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 14.2 | |

<details><summary>All 83 test files</summary>

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `scripts/test/session-start-sync.test.ts` | 233.8 | 1 |
| `scripts/test/merge-into-integration.test.ts` | 108.6 | |
| `scripts/test/release.test.ts` | 44.1 | |
| `packages/runner/test/run.test.ts` | 42.4 | |
| `packages/mcp/test/packed-bin.test.ts` | 32.2 | |
| `packages/runner/test/tests-xml.test.ts` | 24.9 | |
| `packages/runner/test/manual.test.ts` | 23.4 | |
| `packages/runner/test/game-lock.test.ts` | 17.1 | |
| `scripts/test/run-evals.test.ts` | 16.6 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 14.2 | |
| `packages/mcp/test/cache.test.ts` | 14.0 | |
| `packages/mcp/test/get-merged-file-tool.test.ts` | 12.7 | |
| `packages/runner/test/deploy.test.ts` | 10.7 | |
| `packages/mcp/test/check-references-tool.test.ts` | 9.68 | |
| `packages/mcp/test/read-log-tool.test.ts` | 9.25 | |
| `packages/core/test/check-patches.test.ts` | 8.41 | 1 |
| `packages/runner/test/packed-bin.test.ts` | 8.16 | |
| `scripts/test/publish.test.ts` | 7.52 | |
| `packages/mcp/test/stack-tool.test.ts` | 6.97 | |
| `contract/tests/mcp.test.ts` | 6.88 | |
| `packages/runner/test/preflight.test.ts` | 6.83 | |
| `packages/mcp/test/find-id-tool.test.ts` | 6.47 | |
| `scripts/test/plugin-lint.test.ts` | 6.30 | |
| `packages/core/test/harvest.test.ts` | 5.57 | |
| `packages/mcp/test/config-tool.test.ts` | 5.56 | |
| `packages/mcp/test/check-layer-files-tool.test.ts` | 5.24 | |
| `packages/mcp/test/schema-tool.test.ts` | 5.01 | |
| `packages/core/test/check-layer-files.test.ts` | 4.99 | |
| `contract/tests/runner.test.ts` | 4.30 | |
| `packages/core/test/merge-layers.test.ts` | 4.23 | |
| `packages/core/test/merged-file.test.ts` | 3.09 | |
| `scripts/test/line-endings.test.ts` | 2.89 | |
| `packages/mcp/test/list-files-tool.test.ts` | 2.80 | |
| `scripts/test/demo-gif.test.ts` | 2.71 | |
| `packages/core/test/schema.test.ts` | 1.93 | |
| `packages/core/test/check-references.test.ts` | 1.73 | |
| `packages/core/test/stack.test.ts` | 1.60 | |
| `packages/runner/test/tests-xsd.test.ts` | 1.57 | |
| `packages/core/test/config.test.ts` | 1.33 | |
| `scripts/test/pass-bar.test.ts` | 1.23 | |
| `packages/runner/test/real-game/fixture.test.ts` | 1.17 | |
| `scripts/test/lockfiles.test.ts` | 1.13 | |
| `packages/core/test/diff-lint.test.ts` | 1.13 | |
| `packages/core/test/fingerprint.test.ts` | 1.04 | |
| `packages/core/test/text-references.test.ts` | 1.01 | |
| `packages/core/test/id-index.test.ts` | 0.966 | |
| `packages/core/test/check-log.test.ts` | 0.951 | |
| `packages/core/test/merged-text.test.ts` | 0.767 | |
| `packages/mcp/test/server.test.ts` | 0.747 | |
| `packages/core/test/malformed-files.test.ts` | 0.637 | |
| `packages/core/test/xpath-fast-path.test.ts` | 0.611 | |
| `packages/core/test/sources.test.ts` | 0.500 | |
| `packages/core/test/check-game-tests.test.ts` | 0.416 | |
| `packages/core/test/allowlist.test.ts` | 0.412 | |
| `contract/tests/core.test.ts` | 0.404 | |
| `packages/core/test/install-log.test.ts` | 0.353 | |
| `packages/core/test/testing.test.ts` | 0.334 | |
| `packages/core/test/read-log.test.ts` | 0.279 | |
| `packages/core/test/merge-order.test.ts` | 0.227 | |
| `scripts/test/eval-mock-tools.test.ts` | 0.160 | |
| `scripts/test/plugin-snapshot.test.ts` | 0.147 | |
| `packages/core/test/judge-game-tests.test.ts` | 0.109 | |
| `scripts/test/evals-workflow.test.ts` | 0.093 | |
| `scripts/test/gate.test.ts` | 0.067 | |
| `packages/core/test/judge-log.test.ts` | 0.050 | |
| `scripts/test/classify.test.ts` | 0.025 | |
| `packages/core/test/coverage.test.ts` | 0.021 | |
| `packages/core/test/published-schemas.test.ts` | 0.017 | |
| `packages/core/test/judge-outcomes.test.ts` | 0.014 | |
| `packages/mcp/test/manifests.test.ts` | 0.012 | |
| `packages/runner/test/win32-processes.test.ts` | 0.012 | |
| `packages/core/test/judge-references.test.ts` | 0.007 | |
| `packages/core/test/paths.test.ts` | 0.006 | |
| `packages/core/test/zod.test.ts` | 0.006 | |
| `packages/runner/test/published-schemas.test.ts` | 0.006 | |
| `packages/runner/test/harness.test.ts` | 0.006 | |
| `scripts/test/changelog.test.ts` | 0.005 | |
| `scripts/test/demo-render.test.ts` | 0.005 | |
| `scripts/test/demo-record.test.ts` | 0.004 | |
| `packages/core/test/runtime-dependencies.test.ts` | 0.003 | |
| `packages/runner/test/process.test.ts` | 0.002 | |
| `scripts/test/eval-workspace.test.ts` | 0.000 | |
| `packages/runner/test/windows-stubs.test.ts` | 0.000 | |

</details>
