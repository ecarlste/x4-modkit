## Bench: wsl-reference → baseline

Mean ± sample SD. A change smaller than the two SDs added together is marked within noise.

| Workflow | Before (s) | After (s) | Change |
|---|---:|---:|---:|
| npm ci | 2.84 ± 0.218 | 11.4 ± 0.462 | +302% |
| probe: node -e 0 | 0.027 ± 0.004 | 0.155 ± 0.018 | +473% |
| probe: runner --help (no compile cache) | 0.163 ± 0.018 | 0.332 ± 0.022 | +104% |
| probe: runner --help (warm compile cache) | 0.075 ± 0.006 | 0.245 ± 0.016 | +226% |
| probe: bash -c : | 0.002 ± 0.000 | 0.138 ± 0.009 | +7298% |
| probe: git --version | 0.001 ± 0.000 | 0.126 ± 0.011 | +8594% |
| git status | 0.011 ± 0.001 | 0.180 ± 0.021 | +1495% |
| git log | 0.004 ± 0.000 | 0.144 ± 0.009 | +3772% |
| git diff | 0.020 ± 0.002 | 0.158 ± 0.007 | +699% |
| git worktree list | 0.003 ± 0.000 | 0.145 ± 0.010 | +5180% |
| git fetch | 0.366 ± 0.027 | 0.647 ± 0.059 | +77% |
| SessionStart hook | 0.650 ± 0.061 | 103.1 ± 5.85 | +15771% |
| npm run typecheck | 1.22 ± 0.243 | 1.46 ± 0.058 | +20% (within noise) |
| npm run contract | 4.54 ± 0.362 | 8.67 ± 0.307 | +91% |
| npm test | 30.1 ± 1.12 | 363.2 ± 4.90 | +1108% |
| git commit | 0.015 ± 0.001 | 0.221 ± 0.010 | +1410% |
| git switch | 0.013 ± 0.000 | 0.226 ± 0.024 | +1674% |

**Before**

- **Run:** wsl-reference, 2026-12-18T20:59:25.515Z, wsl 6.18.58.1-microsoft-standard-WSL2
- **Clone:** `/home/ecarlste/workspace/x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 16 GB visible to WSL
- **Drives:** clone / (ext4), TEMP /tmp (tmpfs), npm cache / (ext4)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

**After**

- **Run:** baseline, 2026-12-18T13:11:03.5447116-07:00, windows 26H2 build 26300.9974
- **Clone:** `C:\Users\ecarl\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 2133 MT/s, 8 GB at 2133 MT/s, 8 GB at 2133 MT/s, 8 GB at 2133 MT/s
- **Power plan:** 381b4222-f694-41f0-9685-ff5bb260df2e  (Balanced)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone C:\ (NTFS), TEMP C:\ (NTFS), npm cache C:\ (NTFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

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
