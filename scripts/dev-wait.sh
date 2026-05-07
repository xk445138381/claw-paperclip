#!/usr/bin/env bash
#
# dev:wait — Poll Paperclip health endpoint until ready or timeout.
#
# Usage:
#   scripts/dev-wait.sh                  # default: port 3100, 120s timeout
#   scripts/dev-wait.sh -p 3199          # custom port
#   scripts/dev-wait.sh -t 180           # custom timeout (seconds)
#   scripts/dev-wait.sh -q               # quiet (no progress dots)
#

set -euo pipefail

PORT=3100
TIMEOUT=120
QUIET=false

usage() {
  echo "Usage: scripts/dev-wait.sh [-p port] [-t timeout_sec] [-q]"
  echo ""
  echo "  -p PORT        Port to poll (default: 3100)"
  echo "  -t TIMEOUT     Timeout in seconds (default: 120)"
  echo "  -q             Quiet mode (no progress output)"
  exit 1
}

while getopts "p:t:qh" opt; do
  case "$opt" in
    p) PORT="$OPTARG" ;;
    t) TIMEOUT="$OPTARG" ;;
    q) QUIET=true ;;
    h) usage ;;
    *) usage ;;
  esac
done

BASE_URL="http://127.0.0.1:${PORT}"
ELAPSED=0
INTERVAL=2

if [[ "$QUIET" != true ]]; then
  echo "Waiting for Paperclip at ${BASE_URL}/api/health (timeout ${TIMEOUT}s)..."
fi

while (( ELAPSED < TIMEOUT )); do
  if curl -sf --max-time 3 "${BASE_URL}/api/health" > /dev/null 2>&1; then
    if [[ "$QUIET" != true ]]; then
      echo ""
      echo "Ready. (${ELAPSED}s)"
    fi
    exit 0
  fi

  if [[ "$QUIET" != true ]]; then
    printf "." >&2
  fi

  sleep "$INTERVAL"
  ELAPSED=$((ELAPSED + INTERVAL))
done

echo ""
echo "Timeout: Paperclip did not become ready within ${TIMEOUT}s on port ${PORT}."
exit 1
