# Upcoming section: design

**Why:** dated tasks should stay visible in the cmux sidebar after Claude is closed, and any Claude session should be able to change them.

**Size:** small change.

## What it does

- An Upcoming section below Agents, sorted by date. Each row shows a dot, the date (`Mon 7 Dec`) and the task.
- A task turns orange on its day and red when late.
- Tasks are added, removed and marked done by asking Claude in any session. Done removes a task; a monthly task moves to the next month instead.
- Clicking a task opens the Claude session it is linked to: its tab if open, otherwise the session resumes in a new tab. Tasks link to the session they were added from.
- A task can have a description, hidden until its arrow is clicked, so titles stay short.

## Constraints

- This repo is public. Real tasks never go in it, including in tests, docs and examples.
- cmux sidebars have no filesystem or network access, so the data has to be inside the installed sidebar file.

## Approaches

1. **Private file plus a script that copies it into the installed sidebar (picked).** Survives restarts and reinstalls and keeps the data out of the repo. Costs one small script.
2. cmux's built-in checklist. No dates, and it belongs to a single workspace.
3. Tasks typed into the sidebar source. They could be published, and reinstalling would overwrite them.

## Parts

- `~/.config/cmux/upcoming.json`: the tasks, and the only source of truth. Location approved by the user.
- `skills/upcoming/` (installed to `~/.claude/skills/upcoming/`): `SKILL.md` and `upcoming.py` with `list`, `add`, `edit`, `rm`, `done`, `link` and `sync`. Every change rewrites one marked data line in the installed sidebar.
- `sidebars/herdr-style.js`: the section, with an empty data line in the repo copy.
- `install.sh`: installs the skill and runs `sync` after copying the sidebar, so tasks survive a reinstall.

## Not included

- Notifications.
- Editing tasks from the sidebar itself.
- Syncing between machines. The user may later host a server on a VPS for this; a single JSON file keeps that open.

## Left to the builder

Colors (reuse the existing palette), file format details and script internals.
