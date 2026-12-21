## Bench: 276-2-control

- **Run:** 276-2-control, 2026-12-20T20:45:35.4889086-07:00, windows 26H2 build 26300.10251
- **Clone:** `X:\workspace\x4-modkit-bench` at `e5b0871` on `main`, 11 worktree(s)
- **Machine:** AMD Ryzen 5 5600X 6-Core Processor; memory 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s, 8 GB at 3200 MT/s
- **Power plan:** 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)
- **Defender:** RealTimeProtectionEnabled: True; BehaviorMonitorEnabled: True; AMProductVersion: 4.18.26110.10
- **Drives:** clone X:\ (ReFS), TEMP X:\ (ReFS), npm cache X:\ (ReFS)
- **Tools:** Node v26.15.1, npm 11.21.3, git version 2.56.1.windows.2, gh version 2.108.0 (2026-12-16)
- **Runs:** 10 each, 2 for the suite and npm ci, 1 untimed warm-up

| Workflow | Runs | Mean (s) | SD (s) | Min (s) | Max (s) | Failed |
|---|---:|---:|---:|---:|---:|---:|
| probe: node -e 0 | 10 | 0.049 | 0.001 | 0.047 | 0.051 |  |
| probe: runner --help (no compile cache) | 10 | 0.161 | 0.003 | 0.159 | 0.169 |  |
| probe: runner --help (warm compile cache) | 10 | 0.106 | 0.002 | 0.103 | 0.111 |  |
| probe: bash -c : | 10 | 0.039 | 0.000 | 0.038 | 0.040 |  |
| probe: git --version | 10 | 0.033 | 0.000 | 0.033 | 0.034 |  |
