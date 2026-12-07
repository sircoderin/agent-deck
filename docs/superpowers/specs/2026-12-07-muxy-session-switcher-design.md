# Muxy session switcher

## Intent

Jump to any open agent session from the keyboard. Press a shortcut, type part of
its name, pick it with the arrows or Enter. Like OpenCode's session list
(`Ctrl+X L`), but across all muxy projects. Muxy's Agents panel (⌥⌘A) lists the
same sessions but has no search and needs the mouse.

## Goals

- ⌘J opens a searchable list of every open agent session (Claude Code, Codex, …)
  in every project.
- Typing filters, arrows move, Enter jumps to that session's pane, Esc closes.
- Sessions waiting for input are easy to spot.

## Non-goals

- Plain shells, browser tabs, closed sessions (⌥⌘S covers closed ones).
- Subagents, and the "Completed, not yet seen" state. The extension API reports
  only `working`, `waiting` and `idle`, so finished sessions show as Idle.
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
- The script joins `agents.list()` (pane, project, provider, status) with
  `panes.list()` (pane title = the chat name muxy shows) and `projects.list()`
  (project name), then opens the picker.
- Each row:
  - title: the pane title; if empty, the agent name and folder name.
  - subtitle: `Waiting · <project> · Claude Code` (status, project, agent).
    The pane you are in adds `· current`.
- Order: waiting, then working, then idle; inside each, by project name, then
  title. Muxy may reorder while you type.
- Picking a row calls `agents.focus(paneID)`. Esc does nothing.
- Empty list: "No open agent sessions". No match: "No session matches".
- The step that builds the rows is a plain function, unit-tested with Node
  against sample `agents`/`panes`/`projects` data.
- Install: Settings → Extensions → Load Unpacked… → this folder, then enable it.
  After edits, Reload. The README gets a short muxy section.

## Left to the builder

- Agent display names for provider IDs (unknown IDs show as given).
- How the testable function is shared between the muxy script and the Node test.
