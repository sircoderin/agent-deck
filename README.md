# agent-deck

Add-ons for working with coding agents in [cmux](https://github.com/manaflow-ai/cmux) and [muxy](https://github.com/muxy-app/muxy):

- a cmux sidebar in the style of herdr, a single file (`sidebars/herdr-style.js`) with right-click menus, inline rename and subagent tree rows
- a Claude Code hook that makes cmux Vault show chat names
- Upcoming, a list of dated tasks that Claude Code manages for you, shown in muxy ([below](#upcoming))
- a muxy session switcher: press ⌘J to search your open sessions and jump to one ([below](#muxy-session-switcher))

## Sidebar sections

- **Spaces**: your cmux workspaces, with a + button to add a new one (placed at the bottom, see the config snippet).
- **Agents**: running agent sessions, one row per agent tab, grouped by what needs you (Needs input, Working, Done, Idle), with subagents shown as a tree under their parent.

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
mkdir -p ~/.config/cmux/sidebars ~/.claude/hooks ~/.claude/skills
cp sidebars/herdr-style.js ~/.config/cmux/sidebars/
cp hooks/vault-title-sync.py ~/.claude/hooks/
cp -R skills/upcoming ~/.claude/skills/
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

## Known limits

- Subagent rows can vanish while the subagent is still running: [manaflow-ai/cmux#39292](https://github.com/manaflow-ai/cmux/issues/39292).
- Agents running in a local tmux are not tracked: [manaflow-ai/cmux#52395](https://github.com/manaflow-ai/cmux/issues/52395).
- No "delete conversation" action. Custom sidebars cannot touch files, and sidebar calls do not raise automation events. Vault trash request: [manaflow-ai/cmux#52204](https://github.com/manaflow-ai/cmux/issues/52204).
- Renaming an agent row renames the cmux tab, not the Claude chat.
- A space renamed to exactly one of its tab titles still shows the folder name.

## Upcoming

Upcoming is a list of dated tasks that Claude Code keeps for you. Ask it in any session ("add renew library card on 1 March to upcoming", "the dentist one is done"), or run `python3 ~/.claude/skills/upcoming/upcoming.py --help`. A task remembers the Claude session it was added from. Monthly tasks move to their next month when done.

The tasks live in `~/.config/agent-deck/upcoming.json`, independent of any terminal app. A list from an earlier version in `~/.config/cmux/upcoming.json` moves there the first time the script runs. `upcoming.py list --json` prints the tasks for any app to read; muxy shows them with the extension [below](#muxy-upcoming).

## Muxy session switcher

`muxy/session-switcher` is a small [muxy](https://github.com/muxy-app/muxy) extension. Press ⌘J to get a searchable list of every open terminal session across your muxy projects. Agent sessions with a status come first (waiting, then working, then idle), then the rest. Type to filter, move with the arrows, press Enter to jump to that session, Esc to close.

Install: in muxy, open **Settings → Extensions → Load Unpacked…**, pick the `muxy/session-switcher` folder, and turn it on. After editing its files, choose **Reload** there. To use another shortcut, rebind **Sessions: Switch** in **Settings → Keyboard**.

Limits: muxy tells extensions the status of only one agent per project (the busiest; working outranks waiting), so other sessions in that project are listed without a status, and a waiting one can sit behind a working one. Finished sessions show as Idle, because muxy doesn't give extensions its "completed" state. Subagents aren't listed.

## License

MIT, see [LICENSE](LICENSE).

## Muxy Upcoming

`muxy/upcoming` shows your [Upcoming](#upcoming) list in muxy. A calendar icon in the top bar gets a clock badge when a task is due today and an exclamation mark when one is late. (Muxy draws bar icons in one color, so the colors are in the list.) Click it for the whole list: red when late, orange on the day, and an arrow to show a task's description. Clicking a task that came from a Claude session jumps to that chat's tab if it's open, and otherwise opens a new terminal tab and resumes it there.

Install:

1. In muxy, open **Settings → Extensions → Load Unpacked…**, pick the `muxy/upcoming` folder, and turn it on.
2. When muxy asks whether the extension may run `python3 … upcoming.py list --json`, choose **Allow & Remember**. The first click on a task asks once more, to type into the new tab.
3. For instant updates, install muxy's command line tool (**Install Command Line Tool…** in the muxy menu). After each change, `upcoming.py` tells a running muxy to refresh. Without the tool, changes still show up when you open the list or when muxy restarts. The badge also updates by itself at midnight, as tasks become due.

Limits: muxy doesn't tell extensions which chat runs in which tab, so the open tab is found by its title, which Claude sets to the chat's name. A chat that has no name yet (its tab just says "Claude Code"), or two open chats with the same name in the same folder, get a new tab instead. The list is read from this Mac, so it doesn't work while a remote project is selected. It sends no reminders.
