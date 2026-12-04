# Upcoming Section Implementation Plan

**Goal:** show dated tasks in the cmux sidebar, managed from any Claude session.

**Architecture:** `upcoming.py` owns `~/.config/cmux/upcoming.json` and rewrites one marked line in the installed sidebar. The sidebar renders that line.

**Tech Stack:** Python 3.9+ standard library, cmux JS sidebar.

**Spec:** `docs/superpowers/specs/2026-12-04-upcoming-section-design.md`

## Global Constraints

- Public repo: no real tasks in code, tests or docs.
- The data line is `const UPCOMING = []; // upcoming:data`, and it is always `[]` in the repo.

## Review Focus

- A broken `upcoming.json`: stop with an error and leave the file alone.
- The installed sidebar is a symlink (it may point into the repo): refuse to write tasks into it.
- A monthly task on the 31st: use the last day of short months, then return to the 31st.
- A monthly task done several months late: move to the next date after today.
- Quotes, backslashes and non-English letters in a title: the sidebar stays valid.

### Task 1: The script and skill

**Files:** `skills/upcoming/upcoming.py`, `skills/upcoming/SKILL.md`, `tests/test_upcoming.py`

**Produces:** `upcoming.py list | add <YYYY-MM-DD> <title> [--monthly] | rm <id> | done <id> | sync`. Tasks are `{id, date, title}`, plus `day` (the day of the month) when monthly.

- [x] Write tests for each command and each Review Focus line; run `python3 -m unittest discover tests` and see them fail.
- [x] Write the script; see them pass.
- [x] Write the skill.

### Task 2: The sidebar section

**Files:** `sidebars/herdr-style.js`, `install.sh`, `README.md`

**Consumes:** the data line, holding tasks sorted by date.

- [x] Add the data line and the section below Agents, hidden when there are no tasks.
- [x] Install the skill from `install.sh` and run `sync` after the sidebar is copied.
- [x] Update the README.
- [x] Install, add the tasks, run `cmux sidebar validate herdr-style`, and look at the real sidebar.
