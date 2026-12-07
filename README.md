# agent-deck

Add-ons for working with coding agents in [cmux](https://github.com/manaflow-ai/cmux) and [muxy](https://github.com/muxy-app/muxy):

- a cmux sidebar in the style of herdr, a single file (`sidebars/herdr-style.js`) with right-click menus, inline rename and subagent tree rows
- a Claude Code hook that makes cmux Vault show chat names
- Upcoming, a list of dated tasks that Claude Code manages for you
- a muxy session switcher: press ⌘J to search your open sessions and jump to one ([below](#muxy-session-switcher))

## Sidebar sections

- **Spaces**: your cmux workspaces, with a + button to add a new one (placed at the bottom, see the config snippet).
- **Agents**: running agent sessions, one row per agent tab, grouped by what needs you (Needs input, Working, Done, Idle), with subagents shown as a tree under their parent.
- **Upcoming**: your dated tasks, orange on the day and red when late. Hidden when there are none.

## Requirements

- cmux nightly. Clicking an agent row to focus its tab needs manaflow-ai/cmux PR #44266, present in nightly `fe8307a` or later.
- Claude Code (for the title-sync hook; the sidebar itself does not need the hook).
- `python3` for the hook and the Upcoming tasks.

## Install

Either run:

```sh
./install.sh --dry-run   # print what it would do
./install.sh
```

or copy by hand:

```sh
mkdir -p ~/.config/cmux/sidebars ~/.claude/hooks ~/.claude/skills
cp sidebars/herdr-style.js ~/.config/cmux/sidebars/
cp hooks/vault-title-sync.py ~/.claude/hooks/
cp -R skills/upcoming ~/.claude/skills/
python3 ~/.claude/skills/upcoming/upcoming.py sync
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
- Right-click a space: Rename, Pin/Unpin, Mark as Read/Unread, Move (up, down, to top), Close Others, Close.
- Right-click an agent: Rename, Pin/Unpin, Mark as Read/Unread, Move to New Space, Close.
- An agent's Close asks inline before force-closing its tab. If the agent is its space's only tab, the item reads Close Space and closes the whole space, since cmux won't close a space's last tab on its own.
- Renaming to an empty name restores the automatic name.
- Click an Upcoming task to open the Claude session it was added from. The arrow shows its description, if it has one.
- To change the Upcoming list, ask Claude Code in any session ("add renew library card on 1 March to upcoming"), or run `python3 ~/.claude/skills/upcoming/upcoming.py --help`.

Upcoming tasks are stored in `~/.config/cmux/upcoming.json` and copied into the installed sidebar, because sidebars cannot read files. Don't copy the installed sidebar back into a public repo: it contains your tasks.

## Known limits

- Upcoming only shows the list. It sends no notifications.
- Subagent rows can vanish while the subagent is still running: [manaflow-ai/cmux#39292](https://github.com/manaflow-ai/cmux/issues/39292).
- Agents running in a local tmux are not tracked: [manaflow-ai/cmux#52395](https://github.com/manaflow-ai/cmux/issues/52395).
- No "delete conversation" action. Custom sidebars cannot touch files, and sidebar calls do not raise automation events. Vault trash request: [manaflow-ai/cmux#52204](https://github.com/manaflow-ai/cmux/issues/52204).
- Renaming an agent row renames the cmux tab, not the Claude chat.
- A space renamed to exactly one of its tab titles still shows the folder name.

## Muxy session switcher

`muxy/session-switcher` is a small [muxy](https://github.com/muxy-app/muxy) extension. Press ⌘J to get a searchable list of every open terminal session across your muxy projects. Agent sessions with a status come first (waiting, then working, then idle), then the rest. Type to filter, move with the arrows, press Enter to jump to that session, Esc to close.

Install: in muxy, open **Settings → Extensions → Load Unpacked…**, pick the `muxy/session-switcher` folder, and turn it on. After editing its files, choose **Reload** there. To use another shortcut, rebind **Sessions: Switch** in **Settings → Keyboard**.

Limits: muxy tells extensions the status of only one agent per project (the busiest; working outranks waiting), so other sessions in that project are listed without a status, and a waiting one can sit behind a working one. Finished sessions show as Idle, because muxy doesn't give extensions its "completed" state. Subagents aren't listed.

## License

MIT, see [LICENSE](LICENSE).
