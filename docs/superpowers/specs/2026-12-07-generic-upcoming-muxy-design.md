# Generic Upcoming, shown in muxy

## Intent

Upcoming is the user's list of dated tasks that Claude Code manages through the
`upcoming` skill ("add renew library card on 1 March"). Today it lives under
`~/.config/cmux/`, and every change is copied into the cmux sidebar, which shows it.
The user has moved to muxy and won't use Upcoming in cmux any more. So:

1. Make Upcoming independent of any terminal app: a task file plus `upcoming.py`.
2. Show it in muxy as a top-bar item with a popup, updated by push, not polling.

## Goals

- Tasks live in `~/.config/agent-deck/upcoming.json`. The user's existing
  `~/.config/cmux/upcoming.json` moves there automatically, once.
- `upcoming.py` has no cmux code and works with cmux absent.
- `upcoming.py list --json` prints the tasks for any app to read.
- In muxy, a calendar icon in the top bar gets an alert badge
  (`calendar.badge.exclamationmark`) while a task is due today or late. (Changed
  from a status-bar count at the user's request: top-bar items can't show text,
  so it flags that something is due, not how many.) Clicking it opens a popup with the
  whole list, styled like the cmux section (red when late, orange on the day).
- The badge updates within a second or two of any change made with
  `upcoming.py`, with no polling.
- Clicking a task that has a linked Claude session resumes it in a new terminal tab.

## Non-goals

- Notifications or reminders that pop up.
- Adding, editing or finishing tasks from the popup. Claude (or the CLI) does that.
- Jumping to an already open tab for a task's session: muxy doesn't tell
  extensions which Claude session runs in which pane, so a click always opens a
  new tab.
- Keeping Upcoming in the cmux sidebar.
- Publishing the extension to the marketplace.

## Anti-goals

- Any route where Claude can't change the list (for example storing tasks in
  muxy's extension storage).
- A timer that re-reads the list every minute.
- Typing anything into a terminal that came from the task file without
  validating it (session ids) and quoting it (folders).

## Approaches

- **Top-bar item + popover (picked).** Always-visible badge, full list one
  click away, no screen space. Doesn't compete with the Agents panel. A
  status-bar item could show the count as text; the user preferred the top bar.
- Docked right panel: always-visible list, but muxy's Agents panel shares the
  right dock with extension panels; opening one replaces the other.
- A whole replacement sidebar: much bigger, loses muxy's built-in sidebar.

How the extension learns about changes:

- **Push (picked).** After every change, `upcoming.py` runs
  `muxy extension run upcoming refresh`; the extension re-reads the list once.
  A single timer at local midnight recounts from the list it already holds,
  because a task becomes due without the file changing. The list is also read
  at extension start and each time the popup opens.
- Polling every minute: simple, but 1,440 runs a day for a list that changes a
  few times a week.
- Watching the file: muxy only reports file changes inside open projects.

Reading the list: the extension can't read files outside the current project,
so it runs `upcoming.py list --json` through `muxy.exec` (one "Allow & Remember"
prompt). Storing a copy in muxy is ruled out by the anti-goals.

## Design

### upcoming.py (skills/upcoming/upcoming.py)

- Data file `~/.config/agent-deck/upcoming.json`. On load, if it is missing and
  `~/.config/cmux/upcoming.json` exists, move the old file to the new place
  (creating the folder) before reading.
- Remove everything cmux: the sidebar path, the data-line rewrite, the symlink
  and missing-sidebar checks, and the `sync` subcommand.
- Writes stay atomic (temp file next to the data file, then rename).
- `list --json`: print the task list as a JSON array, sorted by date, nothing else.
- After every successful change, notify muxy: run the muxy CLI with
  `extension run upcoming refresh`, a timeout of a few seconds, output
  discarded. The executable is `$UPCOMING_MUXY` if set, else `muxy` on `PATH`,
  else `~/.local/bin/muxy` (where **Install Command Line Tool…** puts it).
  Only when the muxy app is running (a process named `muxy-app` in
  `ps -axo comm=`), because that CLI command starts the app if needed, and a
  task change must never open muxy (builder check). `$UPCOMING_MUXY_RUNNING`
  (`1`/`0`) overrides the check, for tests. If the CLI is missing, fails or
  times out, carry on silently: the change is saved.
- Everything else (ids, monthly tasks, `link`, `edit`, session capture) is unchanged.

### Skill (skills/upcoming/SKILL.md)

- No cmux mentions. Describe it as "your Upcoming list", shown in muxy's top bar.
- Keep the rules (run `list` first for ids, use `edit` not rm+add, titles about
  35 characters, change only when asked, no pop-up reminders). Drop the sentence
  about the sidebar not updating unless the script is used, replace it with
  "use the script, not the JSON file, so muxy updates".

### cmux sidebar (sidebars/herdr-style.js)

- Remove the Upcoming section: the data line, its helpers, the row builder, the
  root reference, and the header comment line. Everything else stays.

### muxy extension (muxy/upcoming/)

- Name `upcoming`, version `0.1.0`, no build step, icon `assets/icon.svg` in the
  same style as the session switcher's (calendar motif).
- Manifest:
  - `background`: `background.js`.
  - `topbarItems`: one item, id `due`, icon `calendar`, tooltip `Upcoming`,
    command `show`.
  - `popovers`: id `list`, entry `popover.html`, about 340 wide.
  - `commands`: `show` (`openPopover` → `list`, title `Upcoming: Show`) and
    `refresh` (`event`, title `Upcoming: Refresh`).
  - Permissions: the minimum for exec, the top bar, the popover, opening a
    terminal tab and typing into it, and finding the right project.
- Reading: run `python3 "$HOME/.claude/skills/upcoming/upcoming.py" list --json`
  as one fixed shell command, so the user's remembered permission covers it. On
  failure (non-zero exit, bad JSON, denied), keep the last known list and log.
- Background: read at start and on `command.refresh`; set the top-bar icon to
  `calendar.badge.exclamationmark` while any task has date ≤ today (local),
  else `calendar`; set a
  timeout to the next local midnight that recounts and re-arms. Also recount
  (no re-read) on `tab.focused` and `project.switched`, so a laptop that slept
  through midnight catches up as soon as it is used. The popup, on open, tells
  the background the list it read (`extension.tasks` event), which recounts too.
- Popup: on open, read the list and render. Header "Upcoming". Each row: a dot
  (red, late; orange, today; grey outline, later), the day as `Mon 7 Dec`, the
  title; a chevron when there is a description, which toggles it under the row.
  Rows with a linked session are clickable. Empty list: "Nothing upcoming. Ask
  Claude to add a task." Follows the app theme (`--muxy-*` variables).
- Opening a session: validate the session id (36 chars of `0-9a-f-`), single-quote
  the folder. Pick the muxy project whose path is the task's folder or a parent
  of it, the longest such path winning; switch to it and open a plain terminal
  tab there; with no match, open one in the current project. Then type
  `cd '<dir>' && claude --resume <id>` and Enter into the new tab's pane
  (`panes.send`, one prompt per extension, remembered), and close the popup.
  Not `tabs.open` with `command`: muxy asks once per distinct command, so every
  task would prompt.
- Pure logic (today's date, due count, row state, day format, the resume
  command) lives in functions the Node tests load; the background and the page
  scripts are tested by running them with a fake `muxy`.

### Install and docs

- `install.sh`: no `sync` call; still installs the cmux sidebar, hook and skill.
- README: Upcoming described as app-independent, its file location, the muxy
  extension install (Load Unpacked → `muxy/upcoming`, enable, allow the read
  once), and **Install Command Line Tool…** for live updates.
- Tests: `tests/test_upcoming.py` moves to the new paths, drops the sidebar
  checks, and adds migration, `list --json`, and the muxy notification (with a
  fake executable via `$UPCOMING_MUXY`, including a missing one).

## Limits

- Local projects only: `muxy.exec` runs on the current project's server. With
  a remote project selected, the read fails and the last known list stays.

## Left to the builder

- Exact permission names (check `docs/extensions/permissions.md`).
- Popup layout details and size, as long as it matches the rows above.
- How the background recovers if the first read prompt is left unanswered
  (muxy denies after 60 seconds): the next refresh or popup open retries.
