#!/usr/bin/env bash
# The mod repo, and the stand-in runner replays this case's recorded run.
set -euo pipefail
exec bash "$(dirname "$0")/../workspace.sh" run "$(dirname "$0")"
