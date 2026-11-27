# cmux-herdr-sidebar

A custom [cmux](https://github.com/manaflow-ai/cmux) sidebar in the style of herdr, plus a Claude Code hook that makes cmux Vault show chat names. The sidebar is a single file (`sidebars/herdr-style.js`) with right-click menus, inline rename and subagent tree rows.

## Sidebar sections

- **Spaces**: your cmux workspaces, with a + button to add a new one (placed at the bottom, see the config snippet).
- **Agents**: running agent sessions, one row per agent tab, with subagents shown as a tree under their parent.

## Requirements

- cmux nightly. Clicking an agent row to focus its tab needs manaflow-ai/cmux PR #44266, present in nightly `fe8307a` or later.
- Claude Code (for the title-sync hook; the sidebar itself does not need the hook).
- `python3` for the hook.

## Install

Either run:

```sh
./install.sh --dry-run   # print what it would do
./install.sh
```

or copy by hand:

```sh
mkdir -p ~/.config/cmux/sidebars ~/.claude/hooks
cp sidebars/herdr-style.js ~/.config/cmux/sidebars/
cp hooks/vault-title-sync.py ~/.claude/hooks/
cmux sidebar validate herdr-style
cmux sidebar reload herdr-style
```

`install.sh` backs up existing files to `<name>.<timestamp>.bak` and never edits your config. Merge the two snippets yourself:

1. `cmux/cmux.json.snippet.jsonc` into `~/.config/cmux/cmux.json` (sets `app.newWorkspacePlacement` to `end`), then `cmux reload-config`.
2. `hooks/settings.snippet.json` into `~/.claude/settings.json`. It adds a `Stop` hook that runs `vault-title-sync.py`, which copies Claude's auto-generated `ai-title` into a `custom-title` line so Vault shows the chat name. If you already have a `Stop` array, append the inner entry to it.

Select the sidebar with `cmux sidebar open herdr-style`.

## Usage

- Click a row to focus that space or agent tab.
- Double-click a row to rename it inline.
- Right-click a space: rename, pin, mark read, move, close.
- Right-click an agent: rename, pin, mark read, move, close.
- Close asks inline for confirmation before force-closing.
- Closing a space's only tab closes the space.

## Known limits

- Subagent rows can vanish while the subagent is still running: [manaflow-ai/cmux#39292](https://github.com/manaflow-ai/cmux/issues/39292).
- Agents running in a local tmux are not tracked: [manaflow-ai/cmux#52395](https://github.com/manaflow-ai/cmux/issues/52395).
- No "delete conversation" action. Custom sidebars cannot touch files, and sidebar calls do not raise automation events. Vault trash request: [manaflow-ai/cmux#52204](https://github.com/manaflow-ai/cmux/issues/52204).
- Renaming an agent row renames the cmux tab, not the Claude chat.
- A space renamed to exactly one of its tab titles still shows the folder name.

## License

No license is set yet.
