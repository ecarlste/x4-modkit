## Bench: 274-1b-lang-c-utf8 → 274-4-sha1dc-accel

Mean ± sample SD. A change smaller than the two SDs added together is marked within noise.

| Workflow | Before (s) | After (s) | Change |
|---|---:|---:|---:|
| probe: node -e 0 | 0.051 ± 0.001 | 0.051 ± 0.001 | -1% (within noise) |
| probe: runner --help (no compile cache) | 0.186 ± 0.005 | 0.167 ± 0.005 | -10% |
| probe: runner --help (warm compile cache) | 0.112 ± 0.004 | 0.108 ± 0.002 | -4% (within noise) |
| probe: bash -c : | 0.041 ± 0.001 | 0.041 ± 0.001 | +1% (within noise) |
| probe: git --version | 0.034 ± 0.000 | 0.034 ± 0.000 | -1% (within noise) |

**Before**

- **Run:** 274-1b-lang-c-utf8, 2026-12-20T19:57:02.8685384-07:00, windows 26H2 build 26300.10251
- **Clone:** `X:\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone X:\ (ReFS), TEMP X:\ (ReFS), npm cache X:\ (ReFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

**After**

- **Run:** 274-4-sha1dc-accel, 2026-12-20T20:19:45.6522407-07:00, windows 26H2 build 26300.10251
- **Clone:** `X:\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone X:\ (ReFS), TEMP X:\ (ReFS), npm cache X:\ (ReFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up
