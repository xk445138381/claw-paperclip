#!/usr/bin/env bash
#
# dev:nuke — Kill everything + reset DB + optional node_modules wipe.
#
# Usage:
#   scripts/dev-nuke.sh           # clean + reset DB
#   scripts/dev-nuke.sh --purge   # also remove node_modules in all workspace packages
#   scripts/dev-nuke.sh --dry     # preview
#

set -euo pipefail

DRY_RUN=false
PURGE=false

for arg in "$@"; do
  case "$arg" in
    --dry|--dry-run|-n) DRY_RUN=true ;;
    --purge) PURGE=true ;;
    --help|-h)
      echo "Usage: scripts/dev-nuke.sh [--dry] [--purge]"
      echo ""
      echo "  --dry, -n   Preview what would be nuked"
      echo "  --purge     Also remove node_modules in all workspace packages"
      exit 0
      ;;
    *) echo "Unknown option: $arg"; exit 1 ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

if [[ "$DRY_RUN" == false ]]; then
  echo "=== Nuke: kill + clean caches + reset DB ==="
  "$SCRIPT_DIR/dev-clean.sh" --reset-db
  echo ""
fi

if [[ "$PURGE" == true ]]; then
  echo "=== Purging node_modules ==="
  declare -a nm_dirs=(
    "$REPO_ROOT/node_modules"
    "$REPO_ROOT/packages"/*/node_modules
    "$REPO_ROOT/ui/node_modules"
    "$REPO_ROOT/server/node_modules"
    "$REPO_ROOT/cli/node_modules"
  )

  for dir in "${nm_dirs[@]}"; do
    if [[ -d "$dir" ]]; then
      if [[ "$DRY_RUN" == true ]]; then
        echo "  would remove: $dir"
      else
        rm -rf "$dir"
        echo "  removed: $dir"
      fi
    fi
  done

  if [[ "$DRY_RUN" == false ]]; then
    echo ""
    echo "node_modules purged. Next steps:"
    echo "  pnpm install"
    echo "  pnpm dev"
  fi
fi

echo "Done."
