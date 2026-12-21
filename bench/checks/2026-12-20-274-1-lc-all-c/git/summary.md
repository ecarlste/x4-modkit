## Bench: 274-1-lc-all-c

- **Run:** 274-1-lc-all-c, 2026-12-20T19:55:41.3187198-07:00, windows 26H2 build 26300.10251
- **Clone:** `X:\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone X:\ (ReFS), TEMP X:\ (ReFS), npm cache X:\ (ReFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

| Workflow | Runs | Mean (s) | SD (s) | Min (s) | Max (s) | Failed |
|---|---:|---:|---:|---:|---:|---:|
| git status | 10 | 0.045 | 0.000 | 0.044 | 0.045 |  |
| git log | 10 | 0.035 | 0.001 | 0.034 | 0.038 |  |
| git diff | 10 | 0.044 | 0.000 | 0.044 | 0.045 |  |
| git worktree list | 10 | 0.035 | 0.001 | 0.035 | 0.037 |  |
| git fetch | 10 | 0.361 | 0.015 | 0.336 | 0.376 |  |
