# agent-deck

- After changing a muxy extension under `muxy/<name>/`, run `~/.local/bin/muxy extension reload <name>`. Permissions and the manifest (`package.json`) load only on reload; without it new code gets "permission denied". Check `muxy extension status <name> --json` for `load_errors`; logs: `muxy extension logs <name>`.
