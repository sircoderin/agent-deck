# Generic Upcoming in muxy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Upcoming independent of cmux and show it in muxy as a status-bar count with a popup list, updated by push.

**Architecture:** `upcoming.py` owns `~/.config/agent-deck/upcoming.json`, prints it with `list --json`, and after each change runs `muxy extension run upcoming refresh` when the muxy app is running. The muxy extension `muxy/upcoming/` has a background script (reads the list via `muxy.exec`, sets the status-bar count, re-arms a midnight timer) and a popover page (renders the list, resumes a task's Claude session in a new terminal tab).

**Tech Stack:** Python 3 stdlib + `unittest`; plain JavaScript (no build), muxy extension API (`docs/extensions/*.md`, `types/muxy.d.ts` in muxy-app/muxy); Node 22 `node:test` + `node:vm`.

**Spec:** `docs/superpowers/specs/2026-12-07-generic-upcoming-muxy-design.md`

## Global Constraints

- Data file `~/.config/agent-deck/upcoming.json`; old file `~/.config/cmux/upcoming.json` migrates once.
- Read command, byte-identical in every file that runs it: `python3 "$HOME/.claude/skills/upcoming/upcoming.py" list --json`
- Notify command: `<muxy> extension run upcoming refresh`; `<muxy>` = `$UPCOMING_MUXY`, else `muxy` on PATH, else `~/.local/bin/muxy`; only if a process named `muxy-app` is running (`$UPCOMING_MUXY_RUNNING` = `1`/`0` overrides); timeout 5 s; never fails the command.
- Extension `upcoming` v`0.1.0` in `muxy/upcoming/`; status item id `due`, icon `calendar`, side `right`, tooltip `Upcoming`; popover id `list`, entry `popover.html`; commands `show` (openPopover `list`, title `Upcoming: Show`) and `refresh` (event, title `Upcoming: Refresh`).
- Colors: late `#FF3B30`, today `#FF9F0A`, later grey outline. Day format `Mon 7 Dec`.
- Empty popup copy: `Nothing upcoming. Ask Claude to add a task.`
- Session ids must match `^[0-9a-f-]{36}$` before anything is typed; folders single-quoted.
- Tests never contact the real muxy app (`UPCOMING_MUXY_RUNNING=0` in the Python test env).
- Commits: `timeout 10 git commit …`, retry with `--no-gpg-sign` and report the unsigned sha. Never push.

## Review Focus

1. A task title or description containing `<`, `&` or quotes must render as text in the popup, never as HTML.
2. A task `dir` containing a single quote or spaces must still `cd` correctly, and a malformed `session` (e.g. `$(touch x)`) must type nothing.
3. A read that fails (non-zero exit, non-JSON, a JSON object instead of an array) must keep the last known list and not clear the count.
4. Two projects whose paths both contain the task folder (`/w` and `/w/app`): the longer path wins; `/w/application` must not match `/w/app`.
5. `upcoming.py` with muxy not installed, not running, or hanging must still save and exit 0.

---

### Task 1: upcoming.py without cmux

**Files:**
- Modify: `skills/upcoming/upcoming.py`, `skills/upcoming/SKILL.md`, `install.sh`
- Test: `tests/test_upcoming.py`

**Interfaces:**
- Produces: CLI `upcoming.py list --json` → stdout is exactly `json.dumps(tasks)` of the date-sorted list; task fields unchanged (`id`, `date`, `title`, optional `day`, `description`, `session`, `dir`).
- Produces: `notify_muxy() -> None` called after every saved change.

- [ ] **Step 1: Rewrite the tests** in `tests/test_upcoming.py`:
  - `setUp`: no sidebar file; `self.data = home/".config/agent-deck/upcoming.json"`; `run_cli` env adds `UPCOMING_MUXY_RUNNING=0`. Replace `shown()` by `listed()` = `json.loads(run_cli("list", "--json"))`.
  - Keep every existing test, swapping `shown()` for `listed()`/`tasks()`; rename `test_add_sorts_by_date_and_updates_sidebar` → `test_add_sorts_by_date`.
  - Delete `test_symlinked_sidebar_is_refused` and `test_sync_restores_tasks_after_reinstall`.
  - Add:
    - `test_works_without_any_cmux_files` — fresh home, `add` succeeds, `tasks()` has 1 entry, `home/.config/cmux` does not exist.
    - `test_old_cmux_file_moves_once` — write a 1-task list to `home/.config/cmux/upcoming.json`; `list` shows its title; new file equals the old content; old file gone.
    - `test_list_json_prints_only_the_tasks` — after 2 adds, `json.loads(stdout)` == `tasks()`.
    - `test_change_notifies_running_muxy` — fake executable script (writes `$@` to a file) via `UPCOMING_MUXY`, `UPCOMING_MUXY_RUNNING=1`; `add` → file contains `extension run upcoming refresh`; `list` → no new call.
    - `test_no_notify_when_muxy_not_running` — same fake, `UPCOMING_MUXY_RUNNING=0` → no call.
    - `test_missing_or_hanging_muxy_still_saves` — `UPCOMING_MUXY=/nonexistent` → exit 0 and saved; a fake that `sleep 30`s → exit 0, saved, run takes < 10 s.

- [ ] **Step 2: Run, expect failures**

Run: `python3 -m unittest tests.test_upcoming -v`
Expected: new tests FAIL (wrong data path / no `--json`), old ones FAIL on the path.

- [ ] **Step 3: Implement** in `upcoming.py`: `DATA` / `OLD_DATA` constants; `load()` migrates with `os.replace` after `mkdir(parents=True)`; `write()` temp file next to `DATA`; drop `SIDEBAR`, `DATA_LINE`, the sidebar checks and `sync`; `list` gains `--json`; `save()` writes then calls `notify_muxy()`; `muxy_running()` reads `ps -axo comm=` (basename == `muxy-app`) unless `UPCOMING_MUXY_RUNNING` is set; `notify_muxy()` swallows `OSError` and `subprocess.TimeoutExpired`. Update the module docstring and argparse description (no cmux).

- [ ] **Step 4: Run, expect pass**

Run: `python3 -m unittest tests.test_upcoming -v`
Expected: all pass.

- [ ] **Step 5: SKILL.md and install.sh.** SKILL.md per spec (no cmux; "your Upcoming list, shown in muxy's status bar"; rules kept; "use the script, not the JSON file, so muxy updates"). `install.sh`: remove the `sync` line and its comment.

- [ ] **Step 6: Commit**

```bash
git add skills/upcoming tests/test_upcoming.py install.sh
timeout 10 git commit -m "Upcoming: move to ~/.config/agent-deck, drop cmux sync, add list --json and muxy refresh"
```

### Task 2: Remove Upcoming from the cmux sidebar

**Files:**
- Modify: `sidebars/herdr-style.js` (header comment line 5, section 527–590, root reference ~620), `README.md` (cmux parts only)

- [ ] **Step 1: Check the current references**

Run: `grep -n -i upcoming sidebars/herdr-style.js`
Expected: lines 5, 527–590, ~620.

- [ ] **Step 2: Remove them.** Keep `HOVER_WASH` and anything else other code uses.

- [ ] **Step 3: Verify**

Run: `grep -n -i -E 'upcoming|isoDay|fmtDay|openTask' sidebars/herdr-style.js; node --check sidebars/herdr-style.js`
Expected: no grep output; `node --check` exits 0. If `cmux` is on PATH: `cmux sidebar validate herdr-style` passes for a copy (optional).

- [ ] **Step 4: README cmux parts.** Drop Upcoming from "Sidebar sections", the `upcoming.py sync` line from the manual install, the Upcoming usage bullets and storage paragraph, and the "Upcoming only shows the list" limit; add a short app-independent "Upcoming" section (file location, ask Claude or run `upcoming.py --help`).

- [ ] **Step 5: Commit**

```bash
git add sidebars/herdr-style.js README.md
timeout 10 git commit -m "Remove Upcoming from the cmux sidebar"
```

### Task 3: Extension logic and background script

**Files:**
- Create: `muxy/upcoming/logic.js`, `muxy/upcoming/background.js`
- Test: `tests/upcoming-extension.test.js`

**Interfaces:**
- Produces, `logic.js` (functions global in the page; `module.exports` when `typeof module !== "undefined"`):
  - `READ_COMMAND: string` (Global Constraints value)
  - `localDay(date: Date) -> "YYYY-MM-DD"` (local time)
  - `fmtDay(iso: string) -> string` e.g. `"2026-12-07"` → `"Mon 7 Dec"`
  - `rowState(task, today: string) -> "late" | "today" | "later"`
  - `parseTasks(stdout: string) -> Array | null` (null unless a JSON array)
  - `resumeCommand(task) -> string | null` → `cd '<dir>' && claude --resume <id>`; null when `session` fails the regex or `dir` is missing
  - `pickProject(projects: {id, path}[], dir: string) -> project | null` (equal path or `path + "/"` prefix; longest wins)
  - `renderList(tasks, today: string, openIDs: Set<number>) -> string` (HTML; every task string escaped)
  - `openSession(muxy, task) -> Promise<boolean>`: page API; `resumeCommand` → `projects.list` → `pickProject` → `projects.switchTo(id)` if found and not active → `tabs.open({ kind: "terminal" })` → find the tab in `tabs.list()` → `panes.send(paneIDs[0], cmd + "\r")`; false (and nothing opened) when `resumeCommand` is null.
- Produces, `background.js` (runs when `muxy` exists; else `module.exports = { dueCount, msUntilMidnight }`):
  - `dueCount(tasks, today: string) -> number` (date ≤ today)
  - `msUntilMidnight(now: Date) -> number` (> 0, to next local midnight)
  - Behaviour: on start read (`muxy.exec({ shell: READ_COMMAND })`, sync), set `statusbar.set({ id: "due", text })` with `String(n)` or `null`, arm midnight `setTimeout`; on `command.refresh` re-read; on `tab.focused` / `project.switched` recount; on `extension.tasks` (payload `{ json }`) replace the list and recount. Failed reads keep the last list and `console.error`.

- [ ] **Step 1: Write failing tests** in `tests/upcoming-extension.test.js`:
  - `localDay` of `new Date(2026, 11, 7, 23, 59)` → `"2026-12-07"`; `fmtDay("2026-12-07")` → `"Mon 7 Dec"`.
  - `rowState` late/today/later around `"2026-12-07"`.
  - `parseTasks('[{"id":1}]')` → array; `parseTasks("{}")`, `parseTasks("oops")` → null.
  - `resumeCommand({ session: VALID, dir: "/w/it's here" })` → `cd '/w/it'\''s here' && claude --resume VALID`; `session: "$(touch x)"` → null; no `dir` → null.
  - `pickProject([{path:"/w"},{path:"/w/app"},{path:"/w/application"}], "/w/app/src")` → `/w/app`; `"/w/apps"` → `/w`; `"/other"` → null.
  - `renderList` with title `<b>&"x"` contains `&lt;b&gt;&amp;&quot;x&quot;` and no `<b>`; empty list → contains `Nothing upcoming. Ask Claude to add a task.`; late row carries `#FF3B30`, today `#FF9F0A`; description shown only when its id is in `openIDs`.
  - `openSession` with a fake page `muxy` (async methods recording calls): project switched, terminal opened, `panes.send(pane, "cd '/w/app/src' && claude --resume VALID\r")`; invalid session → false and no calls.
  - `dueCount` with dates before/equal/after today → 2 of 3; `msUntilMidnight(new Date(2026,11,7,23,0))` → 3 600 000.
  - background in `vm` with fake sync `muxy` (exec returns stdout of 3 tasks, 1 late; `statusbar.set` recorded; `events.subscribe` captured; `setTimeout` recorded): start sets text `"1"` and arms one timer; firing `command.refresh` after exec returns `[]` sets text `null`; a refresh whose exec returns `exitCode: 1` leaves the previous text; `extension.tasks` with `{ json: "[]" }` sets `null`.
  - `READ_COMMAND` in `logic.js` equals the string in `background.js` (read the file text).

- [ ] **Step 2: Run, expect failure**

Run: `node --test tests/upcoming-extension.test.js`
Expected: FAIL, cannot find `muxy/upcoming/logic.js`.

- [ ] **Step 3: Implement** `logic.js` and `background.js` per Interfaces. `background.js` carries its own `READ_COMMAND`, `localDay` and `parseTasks`-equivalent (background scripts can't load other files); keep them tiny.

- [ ] **Step 4: Run, expect pass**

Run: `node --test tests/upcoming-extension.test.js tests/session-switcher.test.js`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add muxy/upcoming/logic.js muxy/upcoming/background.js tests/upcoming-extension.test.js
timeout 10 git commit -m "Upcoming extension: list logic and background status count"
```

### Task 4: Popover, manifest, icon, README

**Files:**
- Create: `muxy/upcoming/package.json`, `muxy/upcoming/popover.html`, `muxy/upcoming/popover.js`, `muxy/upcoming/assets/icon.svg`
- Modify: `README.md` (muxy Upcoming section)
- Test: `tests/upcoming-extension.test.js`

**Interfaces:**
- Consumes: everything in `logic.js` (Task 3). `popover.html` loads `logic.js` then `popover.js`.
- `popover.js`: on load, `muxy.exec({ shell: READ_COMMAND })` → `parseTasks` → `renderList` into `#root`; emits `extension.tasks` `{ json }`; toggles a description on chevron click; on a clickable row, `await openSession(muxy, task)` then `muxy.popover.close()`; resizes to content with `muxy.popover.resize`.

- [ ] **Step 1: Failing manifest test** — `package.json`: name `upcoming`, version `0.1.0`, `muxy.background` `background.js`, `statusBarItems` deepEqual the Global Constraints item, `popovers[0]` id `list` entry `popover.html`, commands `show`/`refresh` as specified, `events` include `tab.focused` and `project.switched`, `marketplace.icon` `assets/icon.svg` exists, permissions sorted deepEqual `["commands:exec","panels:write","panes:write","projects:read","projects:write","tabs:read","tabs:write"]` (adjust only if `permissions.md` shows a name is wrong; record a ruling), and `popover.html` references `logic.js` before `popover.js`.

- [ ] **Step 2: Run, expect failure** — `node --test tests/upcoming-extension.test.js` → the manifest test fails with ENOENT.

- [ ] **Step 3: Create the files.** Popup styled with `--muxy-*` variables, header `Upcoming`, rows per spec. Icon: same tile style as `muxy/session-switcher/assets/icon.svg`, calendar motif.

- [ ] **Step 4: Run, expect pass** — `node --test tests/upcoming-extension.test.js tests/session-switcher.test.js && python3 -m unittest discover tests` → all pass.

- [ ] **Step 5: README muxy section** — what it shows, install (Load Unpacked → `muxy/upcoming`, enable, Allow & Remember the read), **Install Command Line Tool…** for live updates, limits (new tab per click, local projects only, no reminders).

- [ ] **Step 6: Install locally and migrate** — copy `skills/upcoming/*` to `~/.claude/skills/upcoming/` (back up existing files as `.bak`), run `python3 ~/.claude/skills/upcoming/upcoming.py list` and confirm the user's 6 tasks now live in `~/.config/agent-deck/upcoming.json`.

- [ ] **Step 7: Manual check (user)** — load and enable `muxy/upcoming`, allow the read, see the count, open the popup, click a linked task.

- [ ] **Step 8: Commit**

```bash
git add muxy/upcoming tests/upcoming-extension.test.js README.md
timeout 10 git commit -m "Upcoming extension: status bar popup, manifest and icon"
```
