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

# ── Step 2: Clean build caches ──────────────────────────────────────────────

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

# ── Step 3: PGlite data (only with --reset-db) ──────────────────────────────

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
