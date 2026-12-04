#!/usr/bin/env bash
set -euo pipefail

DRY=0
[[ "${1:-}" == "--dry-run" ]] && DRY=1

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TS="$(date +%Y%m%d-%H%M%S)"

run() { if ((DRY)); then echo "[dry-run] $*"; else "$@"; fi; }

install_file() {
  local src="$1" dest_dir="$2" name
  name="$(basename "$src")"
  run mkdir -p "$dest_dir"
  if [[ -e "$dest_dir/$name" ]]; then
    run cp -p "$dest_dir/$name" "$dest_dir/$name.$TS.bak"
  fi
  run cp "$src" "$dest_dir/$name"
}

install_file "$HERE/sidebars/herdr-style.js" "$HOME/.config/cmux/sidebars"
install_file "$HERE/hooks/vault-title-sync.py" "$HOME/.claude/hooks"
install_file "$HERE/skills/upcoming/SKILL.md" "$HOME/.claude/skills/upcoming"
install_file "$HERE/skills/upcoming/upcoming.py" "$HOME/.claude/skills/upcoming"

# The fresh sidebar copy has no tasks in it; put them back.
run python3 "$HOME/.claude/skills/upcoming/upcoming.py" sync

if command -v cmux >/dev/null 2>&1; then
  run cmux sidebar validate herdr-style
  run cmux sidebar reload herdr-style
else
  echo "cmux not found on PATH; skipping validate/reload."
fi

cat <<MSG

Not edited automatically. Merge these by hand:
  $HERE/cmux/cmux.json.snippet.jsonc  -> ~/.config/cmux/cmux.json (then: cmux reload-config)
  $HERE/hooks/settings.snippet.json   -> ~/.claude/settings.json
Then select the sidebar: cmux sidebar open herdr-style
MSG
