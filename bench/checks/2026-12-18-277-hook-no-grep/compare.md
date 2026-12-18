## Bench: ticket-277-as-is → ticket-277-no-grep

Mean ± sample SD. A change smaller than the two SDs added together is marked within noise.

| Workflow | Before (s) | After (s) | Change |
|---|---:|---:|---:|
| SessionStart hook | 10.8 ± 0.200 | 6.11 ± 0.198 | -43% |

**Before**

- **Run:** ticket-277-as-is, 2026-12-18T14:16:01.1689322-07:00, windows 26H2 build 26300.9974
- **Clone:** `C:\Users\ecarl\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 2133 MT/s, 8 GB at 2133 MT/s, 8 GB at 2133 MT/s, 8 GB at 2133 MT/s
- **Power plan:** 381b4222-f694-41f0-9685-ff5bb260df2e  (Balanced)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone C:\ (NTFS), TEMP C:\ (NTFS), npm cache C:\ (NTFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 5 for the suite and npm ci, 1 untimed warm-up

**After**

- **Run:** ticket-277-no-grep, 2026-12-18T14:18:04.0366718-07:00, windows 26H2 build 26300.9974
- **Clone:** `C:\Users\ecarl\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 2133 MT/s, 8 GB at 2133 MT/s, 8 GB at 2133 MT/s, 8 GB at 2133 MT/s
- **Power plan:** 381b4222-f694-41f0-9685-ff5bb260df2e  (Balanced)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone C:\ (NTFS), TEMP C:\ (NTFS), npm cache C:\ (NTFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 5 for the suite and npm ci, 1 untimed warm-up
