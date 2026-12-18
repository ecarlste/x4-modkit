## Bench: wsl-reference

- **Run:** wsl-reference, 2026-12-18T20:59:25.515Z, wsl 6.18.58.1-microsoft-standard-WSL2
- **Clone:** `/home/ecarlste/workspace/x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 16 GB visible to WSL
- **Drives:** clone / (ext4), TEMP /tmp (tmpfs), npm cache / (ext4)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite, 5 for npm ci (its first 2 differed by more than 10%, so 3 more were added), 1 untimed warm-up

| Workflow | Runs | Mean (s) | SD (s) | Min (s) | Max (s) | Failed |
|---|---:|---:|---:|---:|---:|---:|
| npm ci | 5 | 2.84 | 0.218 | 2.61 | 3.20 |  |
| probe: node -e 0 | 10 | 0.027 | 0.004 | 0.023 | 0.033 |  |
| probe: runner --help (no compile cache) | 10 | 0.163 | 0.018 | 0.133 | 0.182 |  |
| probe: runner --help (warm compile cache) | 10 | 0.075 | 0.006 | 0.067 | 0.082 |  |
| probe: bash -c : | 10 | 0.002 | 0.000 | 0.002 | 0.003 |  |
| probe: git --version | 10 | 0.001 | 0.000 | 0.001 | 0.002 |  |
| git status | 10 | 0.011 | 0.001 | 0.009 | 0.013 |  |
| git log | 10 | 0.004 | 0.000 | 0.003 | 0.004 |  |
| git diff | 10 | 0.020 | 0.002 | 0.018 | 0.023 |  |
| git worktree list | 10 | 0.003 | 0.000 | 0.002 | 0.003 |  |
| git fetch | 10 | 0.366 | 0.027 | 0.338 | 0.427 |  |
| SessionStart hook | 10 | 0.650 | 0.061 | 0.569 | 0.786 |  |
| npm run typecheck | 10 | 1.22 | 0.243 | 0.936 | 1.65 |  |
| npm run contract | 10 | 4.54 | 0.362 | 3.71 | 4.96 |  |
| npm test | 2 | 30.1 | 1.12 | 29.3 | 30.9 |  |
| git commit | 10 | 0.015 | 0.001 | 0.014 | 0.015 |  |
| git switch | 10 | 0.013 | 0.000 | 0.012 | 0.013 |  |

### The 10 slowest test files

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `packages/runner/test/run.test.ts` | 21.0 | |
| `packages/runner/test/tests-xml.test.ts` | 16.2 | |
| `packages/runner/test/game-lock.test.ts` | 15.3 | |
| `packages/runner/test/manual.test.ts` | 15.0 | |
| `packages/mcp/test/cache.test.ts` | 13.1 | |
| `packages/runner/test/deploy.test.ts` | 10.2 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 9.99 | |
| `scripts/test/session-start-sync.test.ts` | 9.60 | |
| `packages/mcp/test/get-merged-file-tool.test.ts` | 8.53 | |
| `packages/mcp/test/packed-bin.test.ts` | 8.29 | |

<details><summary>All 83 test files</summary>

| Test file | Mean (s) | Not passed |
|---|---:|---:|
| `packages/runner/test/run.test.ts` | 21.0 | |
| `packages/runner/test/tests-xml.test.ts` | 16.2 | |
| `packages/runner/test/game-lock.test.ts` | 15.3 | |
| `packages/runner/test/manual.test.ts` | 15.0 | |
| `packages/mcp/test/cache.test.ts` | 13.1 | |
| `packages/runner/test/deploy.test.ts` | 10.2 | |
| `packages/mcp/test/check-patches-tool.test.ts` | 9.99 | |
| `scripts/test/session-start-sync.test.ts` | 9.60 | |
| `packages/mcp/test/get-merged-file-tool.test.ts` | 8.53 | |
| `packages/mcp/test/packed-bin.test.ts` | 8.29 | |
| `packages/runner/test/preflight.test.ts` | 7.05 | |
| `scripts/test/merge-into-integration.test.ts` | 6.29 | |
| `packages/mcp/test/read-log-tool.test.ts` | 6.10 | |
| `contract/tests/mcp.test.ts` | 5.86 | |
| `packages/mcp/test/stack-tool.test.ts` | 5.63 | |
| `packages/mcp/test/check-references-tool.test.ts` | 5.60 | |
| `packages/runner/test/packed-bin.test.ts` | 5.04 | |
| `packages/mcp/test/find-id-tool.test.ts` | 4.59 | |
| `packages/mcp/test/config-tool.test.ts` | 4.40 | |
| `packages/mcp/test/schema-tool.test.ts` | 4.07 | |
| `packages/mcp/test/check-layer-files-tool.test.ts` | 4.02 | |
| `packages/runner/test/tests-xsd.test.ts` | 3.44 | |
| `scripts/test/run-evals.test.ts` | 3.27 | |
| `packages/mcp/test/list-files-tool.test.ts` | 2.58 | |
| `scripts/test/publish.test.ts` | 2.41 | |
| `contract/tests/runner.test.ts` | 2.31 | |
| `scripts/test/release.test.ts` | 2.19 | |
| `packages/core/test/check-patches.test.ts` | 1.98 | |
| `scripts/test/eval-workspace.test.ts` | 1.05 | |
| `packages/runner/test/real-game/fixture.test.ts` | 1.01 | |
| `scripts/test/demo-gif.test.ts` | 0.926 | |
| `packages/core/test/check-layer-files.test.ts` | 0.812 | |
| `packages/mcp/test/server.test.ts` | 0.778 | |
| `packages/core/test/harvest.test.ts` | 0.594 | |
| `packages/core/test/merged-file.test.ts` | 0.580 | |
| `scripts/test/plugin-lint.test.ts` | 0.462 | |
| `packages/core/test/xpath-fast-path.test.ts` | 0.450 | |
| `packages/core/test/merge-layers.test.ts` | 0.438 | |
| `scripts/test/lockfiles.test.ts` | 0.351 | |
| `scripts/test/pass-bar.test.ts` | 0.301 | |
| `packages/core/test/id-index.test.ts` | 0.274 | |
| `packages/core/test/schema.test.ts` | 0.262 | |
| `scripts/test/line-endings.test.ts` | 0.232 | |
| `packages/core/test/stack.test.ts` | 0.230 | |
| `packages/core/test/diff-lint.test.ts` | 0.212 | |
| `packages/core/test/check-references.test.ts` | 0.180 | |
| `packages/core/test/judge-game-tests.test.ts` | 0.180 | |
| `packages/core/test/config.test.ts` | 0.172 | |
| `packages/core/test/malformed-files.test.ts` | 0.170 | |
| `packages/core/test/judge-log.test.ts` | 0.145 | |
| `packages/core/test/merged-text.test.ts` | 0.143 | |
| `packages/core/test/install-log.test.ts` | 0.138 | |
| `packages/core/test/text-references.test.ts` | 0.133 | |
| `packages/core/test/fingerprint.test.ts` | 0.133 | |
| `packages/core/test/check-log.test.ts` | 0.125 | |
| `packages/core/test/check-game-tests.test.ts` | 0.110 | |
| `packages/core/test/merge-order.test.ts` | 0.095 | |
| `packages/core/test/allowlist.test.ts` | 0.094 | |
| `packages/core/test/sources.test.ts` | 0.086 | |
| `contract/tests/core.test.ts` | 0.077 | |
| `packages/core/test/read-log.test.ts` | 0.072 | |
| `scripts/test/classify.test.ts` | 0.052 | |
| `scripts/test/plugin-snapshot.test.ts` | 0.037 | |
| `scripts/test/evals-workflow.test.ts` | 0.035 | |
| `packages/core/test/coverage.test.ts` | 0.035 | |
| `packages/core/test/published-schemas.test.ts` | 0.033 | |
| `packages/core/test/testing.test.ts` | 0.032 | |
| `packages/runner/test/harness.test.ts` | 0.027 | |
| `packages/core/test/judge-outcomes.test.ts` | 0.026 | |
| `scripts/test/gate.test.ts` | 0.023 | |
| `packages/runner/test/published-schemas.test.ts` | 0.023 | |
| `packages/runner/test/windows-stubs.test.ts` | 0.018 | |
| `packages/core/test/paths.test.ts` | 0.016 | |
| `packages/core/test/judge-references.test.ts` | 0.015 | |
| `scripts/test/eval-mock-tools.test.ts` | 0.013 | |
| `packages/core/test/zod.test.ts` | 0.009 | |
| `scripts/test/demo-render.test.ts` | 0.009 | |
| `scripts/test/changelog.test.ts` | 0.008 | |
| `packages/mcp/test/manifests.test.ts` | 0.007 | |
| `packages/runner/test/process.test.ts` | 0.005 | |
| `scripts/test/demo-record.test.ts` | 0.005 | |
| `packages/core/test/runtime-dependencies.test.ts` | 0.005 | |
| `packages/runner/test/win32-processes.test.ts` | 0.000 | |

</details>
