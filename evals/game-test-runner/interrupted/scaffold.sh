#!/usr/bin/env bash
# The mod repo, and this case's run record sits in the run archive.
set -euo pipefail
exec bash "$(dirname "$0")/../workspace.sh" explain "$(dirname "$0")"
