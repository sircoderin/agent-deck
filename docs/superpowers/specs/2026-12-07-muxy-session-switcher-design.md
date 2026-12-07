# Muxy session switcher

## Intent

Jump to any open agent session from the keyboard. Press a shortcut, type part of
its name, pick it with the arrows or Enter. Like OpenCode's session list
(`Ctrl+X L`), but across all muxy projects. Muxy's Agents panel (⌥⌘A) lists the
same sessions but has no search and needs the mouse.

## Goals

- ⌘J opens a searchable list of every open terminal session in every project,
  agent sessions with a known status first.
- Typing filters, arrows move, Enter jumps to that session's pane, Esc closes.
- Sessions waiting for input are easy to spot.

## Non-goals

- Browser tabs, closed sessions (⌥⌘S covers closed ones).
- Subagents, and the "Completed, not yet seen" state. The extension API reports
  only `working`, `waiting` and `idle`, so finished sessions show as Idle.
- A status for every agent. `agents.list()` reports only the busiest agent per
  worktree (working outranks waiting), so other sessions in that worktree show
  without a status, and a waiting one can hide behind a working one. Worth
  asking upstream for a per-session list.
- Upcoming. That is a separate extension, designed later.
- Publishing to the marketplace.

## Approaches

- **Built-in picker, `muxy.modal.open` (picked).** Muxy's own command-palette
  list: search, filtering, arrow keys and theme come with it. About 40 lines.
  Text only (title and subtitle), and muxy ranks the matches while typing.
- **Custom modal web view.** Our own HTML with icons, colored states and our own
  matching. About 5× the code, and ours to keep in step with muxy's look.
- Ruled out: a popover (anchored to a top bar icon), a docked panel (only one
  docks at a time, so it would fight the Agents panel), an outside launcher
  (can't focus a muxy pane).

## Design

- A muxy extension folder `muxy/session-switcher/` in this repo: `package.json`
  and one script. No build step; muxy loads the folder as is.
- One command, **Sessions: Switch** (`runScript`), default shortcut `cmd+j`
  (free in muxy; rebindable in Settings → Keyboard).
- Permissions: `agents:read`, `agents:write`, `panes:read`, `projects:read`,
  `commands:run-script`. No shell commands, so no permission prompts.
- The script lists every pane from `panes.list()` (pane title = the chat name
  muxy shows), adds provider and status from `agents.list()` where muxy reports
  that pane, adds the project name from `projects.list()`, then opens the picker.
  An agent whose pane is missing from `panes.list()` still gets a row.
- Each row:
  - title: the pane title, minus a leading status glyph (`✳ `, spinner); if
    empty, the agent name and folder name (no agent: just the folder name).
  - subtitle: `Waiting · <project> · Claude Code` (status, project, agent);
    for a pane with no reported agent, just `<project>`. The pane you are in
    adds `· current`.
- Order: waiting, then working, then idle, then panes with no reported agent;
  inside each, by project name, then title. Muxy may reorder while you type.
- Picking a row calls `agents.focus(paneID)`, which muxy accepts for any pane
  (no `panes:write` needed). Esc does nothing.
- Empty list: "No open sessions". No match: "No session matches".
- The step that builds the rows is a plain function, unit-tested with Node
  against sample `agents`/`panes`/`projects` data.
- Install: Settings → Extensions → Load Unpacked… → this folder, then enable it.
  After edits, Reload. The README gets a short muxy section.

## Left to the builder

- Agent display names for provider IDs (unknown IDs show as given).
- How the testable function is shared between the muxy script and the Node test.
