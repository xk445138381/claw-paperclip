#!/usr/bin/env bash
#
# dev:clean — Kill all Paperclip dev processes + clean caches.
#
# Usage:
#   scripts/dev-clean.sh              # kill processes + clean build caches
#   scripts/dev-clean.sh --reset-db   # also wipe local PGlite data
#   scripts/dev-clean.sh --dry        # preview what would be cleaned
#
# Goes further than kill-dev.sh alone:
#   - kills all Paperclip dev processes (delegates to kill-dev.sh)
#   - cleans stale System V IPC resources (shared memory, semaphores)
#   - removes ui/dist + ui/node_modules/.vite (survives rm -rf dist on NTFS)
#   - removes PGlite data dir when --reset-db is passed
#

set -euo pipefail

DRY_RUN=false
RESET_DB=false

for arg in "$@"; do
  case "$arg" in
    --dry|--dry-run|-n) DRY_RUN=true ;;
    --reset-db) RESET_DB=true ;;
    --help|-h)
      echo "Usage: scripts/dev-clean.sh [--dry] [--reset-db]"
      echo ""
      echo "  --dry, -n    Preview what would be cleaned"
      echo "  --reset-db   Also wipe local PGlite database"
      exit 0
      ;;
    *) echo "Unknown option: $arg"; exit 1 ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

# ── Step 1: Kill dev processes ──────────────────────────────────────────────

echo "=== Killing Paperclip dev processes ==="
if [[ "$DRY_RUN" == true ]]; then
  "$SCRIPT_DIR/kill-dev.sh" --dry
else
  "$SCRIPT_DIR/kill-dev.sh"
fi

# ── Step 2: Clean stale IPC resources ────────────────────────────────────────

echo ""
echo "=== Cleaning vitest sshd-fixture orphans ==="
SSHD_PIDS=$(pgrep -f 'paperclip-ssh-fixture' 2>/dev/null || true)
if [[ -n "$SSHD_PIDS" ]]; then
  COUNT=$(echo "$SSHD_PIDS" | wc -l | tr -d ' ')
  if [[ "$DRY_RUN" == true ]]; then
    echo "  would kill $COUNT orphan sshd-fixture process(es)"
  else
    echo "$SSHD_PIDS" | xargs kill -9 2>/dev/null || true
    echo "  killed $COUNT orphan sshd-fixture process(es)"
  fi
else
  echo "  none found"
fi

echo ""
echo "=== Port 3000 (Claw Studio dev) ==="
PORT3000_PIDS=$(lsof -ti:3000 2>/dev/null || true)
if [[ -n "$PORT3000_PIDS" ]]; then
  if [[ "$DRY_RUN" == true ]]; then
    echo "  would kill PID(s) on :3000 → $PORT3000_PIDS"
  else
    echo "$PORT3000_PIDS" | xargs kill -9 2>/dev/null || true
    echo "  freed port 3000 (killed: $PORT3000_PIDS)"
  fi
else
  echo "  port 3000 free"
fi

echo ""
echo "=== Cleaning stale IPC resources ==="

CURRENT_USER="$(whoami)"
if command -v ipcs &>/dev/null && command -v ipcrm &>/dev/null; then
  IPC_ITEMS=0

  clean_ipc_type() {
    local type_flag="$1"   # -m, -s, or -q
    local label="$2"       # "shared memory", "semaphore", "message queue"
    local ids
    ids=$(ipcs "$type_flag" 2>/dev/null | awk -v u="$CURRENT_USER" '$5 == u {print $2}')
    for id in $ids; do
      if [[ "$DRY_RUN" == true ]]; then
        echo "  would remove $label: $id"
      else
        if ipcrm "$type_flag" "$id" 2>/dev/null; then
          echo "  removed $label: $id"
        fi
      fi
      IPC_ITEMS=$((IPC_ITEMS + 1))
    done
  }

  clean_ipc_type -m "shared memory"
  clean_ipc_type -s "semaphore set"
  clean_ipc_type -q "message queue"

  if [[ "$IPC_ITEMS" -eq 0 ]]; then
    echo "  none found"
  fi
else
  echo "  ipcs/ipcrm not available; skipping"
fi

# ── Step 3: Clean build caches ──────────────────────────────────────────────

echo ""
echo "=== Cleaning build caches ==="

declare -a cache_dirs=(
  "$REPO_ROOT/ui/dist"
  "$REPO_ROOT/ui/node_modules/.vite"
)

for dir in "${cache_dirs[@]}"; do
  if [[ -d "$dir" ]]; then
    if [[ "$DRY_RUN" == true ]]; then
      echo "  would remove: $dir"
    else
      rm -rf "$dir"
      echo "  removed: $dir"
    fi
  else
    echo "  skip (not found): $dir"
  fi
done

# ── Step 4: PGlite data (only with --reset-db) ──────────────────────────────

echo ""
echo "=== Database ==="

PGLITE_DIR="${PAPERCLIP_HOME:-$HOME/.paperclip/instances/default}/db"

if [[ "$RESET_DB" == true ]]; then
  if [[ -d "$PGLITE_DIR" ]]; then
    if [[ "$DRY_RUN" == true ]]; then
      echo "  would remove PGlite data: $PGLITE_DIR"
    else
      rm -rf "$PGLITE_DIR"
      echo "  removed PGlite data: $PGLITE_DIR"
    fi
  else
    echo "  skip (not found): $PGLITE_DIR"
  fi
else
  echo "  PGlite data preserved (use --reset-db to wipe)"
fi

echo ""
echo "Done."
