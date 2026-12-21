## Bench: 274-0-control

- **Run:** 274-0-control, 2026-12-20T20:22:08.0006562-07:00, windows 26H2 build 26300.10251
- **Clone:** `X:\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone X:\ (ReFS), TEMP X:\ (ReFS), npm cache X:\ (ReFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

| Workflow | Runs | Mean (s) | SD (s) | Min (s) | Max (s) | Failed |
|---|---:|---:|---:|---:|---:|---:|
| git status | 10 | 0.069 | 0.001 | 0.068 | 0.070 |  |
| git log | 10 | 0.059 | 0.001 | 0.058 | 0.060 |  |
| git diff | 10 | 0.069 | 0.002 | 0.068 | 0.073 |  |
| git worktree list | 10 | 0.060 | 0.001 | 0.059 | 0.063 |  |
| git fetch | 10 | 0.465 | 0.047 | 0.426 | 0.592 |  |
