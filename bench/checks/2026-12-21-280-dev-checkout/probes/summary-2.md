## Bench: 280-ab-dev

- **Run:** 280-ab-dev, 2026-12-21T08:56:19.3490798-07:00, windows 26H2 build 26300.10251
- **Clone:** `X:\workspace\x4-modkit` at `71f405f` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone X:\ (ReFS), TEMP X:\ (ReFS), npm cache X:\ (ReFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 5 for the suite and npm ci, 1 untimed warm-up

| Workflow | Runs | Mean (s) | SD (s) | Min (s) | Max (s) | Failed |
|---|---:|---:|---:|---:|---:|---:|
| probe: node -e 0 | 10 | 0.059 | 0.030 | 0.048 | 0.144 |  |
| probe: runner --help (no compile cache) | 10 | 0.161 | 0.002 | 0.159 | 0.163 |  |
| probe: runner --help (warm compile cache) | 10 | 0.103 | 0.001 | 0.101 | 0.105 |  |
| probe: bash -c : | 10 | 0.040 | 0.001 | 0.039 | 0.041 |  |
| probe: git --version | 10 | 0.034 | 0.001 | 0.033 | 0.035 |  |
