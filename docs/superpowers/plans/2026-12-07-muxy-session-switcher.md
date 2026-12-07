# Muxy Session Switcher Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ⌘J in muxy opens muxy's built-in picker listing every open agent session; Enter jumps to it.

**Architecture:** An unpacked muxy extension (`muxy/session-switcher/`): a manifest with one `runScript` command, and one script. The script holds a pure `buildRows(agents, panes, projects)` that Node tests, plus a `main()` that runs only inside muxy (where the global `muxy` exists), calls the APIs synchronously (scripts get sync calls) and opens `muxy.modal.open` with `onSelect`.

**Tech Stack:** Plain JavaScript (no build, no dependencies), muxy extension API (`docs/extensions/types/muxy.d.ts` in muxy-app/muxy), Node 22 `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-07-muxy-session-switcher-design.md`

## Global Constraints

- Extension name `session-switcher`, version `0.1.0`, folder `muxy/session-switcher/`, no `dist/`, no build step.
- Command id `switch`, title `Sessions: Switch`, action `{ "kind": "runScript", "script": "switcher.js" }`, `defaultShortcut` `cmd+j`.
- Permissions exactly: `agents:read`, `agents:write`, `panes:read`, `projects:read`, `commands:run-script`.
- Picker copy: placeholder `Search sessions…`, `emptyLabel` `No open agent sessions`, `noMatchLabel` `No session matches`.
- No shell commands (`exec`), no storage, no network.
- Commits: `timeout 10 git commit …`; on failure or timeout retry with `--no-gpg-sign` and report the unsigned sha to the user. Never push.

## Review Focus

1. An agent whose pane is missing from `panes.list()` (hidden, detached, remote) should still get a row, titled with the agent name and project, and still be focusable.
2. The same pane reported twice by `agents.list()` (it is per worktree) should give one row.
3. A blank or whitespace-only pane title should fall back to `<agent> · <folder>`, never an empty row.
4. An unknown `providerID` or `status` should show as given and sort after idle, not throw.
5. An agent whose project is missing from `projects.list()` should drop the project segment from the subtitle instead of printing `undefined`.

---

### Task 1: Row builder

**Files:**
- Create: `muxy/session-switcher/switcher.js`
- Test: `tests/session-switcher.test.js`

**Interfaces:**
- Produces: `buildRows(agents, panes, projects) -> Array<{ id: string, title: string, subtitle: string }>`
  - `agents`: `{ projectID, worktreeID, paneID, providerID, status }[]` (shape of `muxy.agents.list()`)
  - `panes`: `{ id, title, workingDirectory, isFocused, tabID, projectID, worktreeID, isZoomed }[]`
  - `projects`: `{ id, name, path, … }[]`
  - `id` of each row is the agent's `paneID`.
- Exported for Node via `module.exports = { buildRows }` only when `typeof muxy === "undefined"`; inside muxy the file calls `main()` instead (Task 2).

Rules (from the spec):
- title: trimmed pane title; if blank or no pane, `<agent name> · <basename of workingDirectory>`; with no pane at all, `<agent name> · <project name>` (or just `<agent name>`).
- subtitle: `<Status> · <project name> · <agent name>`, plus ` · current` when the pane `isFocused`. Status is capitalised (`Waiting`, `Working`, `Idle`; unknown values capitalised as given). Missing project drops that segment.
- agent name: map muxy's provider ids to display names (`claude` → `Claude Code`, `codex` → `Codex`, `opencode` → `OpenCode`, `cursor` → `Cursor`, `github-copilot` → `Copilot`, others from muxy's detection manifest names as you see fit); unknown ids show as given.
- order: status rank waiting < working < idle < anything else; then project name, then title, both case-insensitive `localeCompare`.
- one row per `paneID` (first occurrence wins).

- [ ] **Step 1: Write the failing tests** in `tests/session-switcher.test.js` (`node:test`, `node:assert/strict`, `require("../muxy/session-switcher/switcher.js")`):

```js
const projects = [{ id: "p1", name: "web-app" }, { id: "p2", name: "api" }];
const panes = [
  { id: "a", title: "Fix login", workingDirectory: "/x/web-app", isFocused: true, projectID: "p1" },
  { id: "b", title: "Write docs", workingDirectory: "/x/api", isFocused: false, projectID: "p2" },
  { id: "c", title: "   ", workingDirectory: "/x/api/sub", isFocused: false, projectID: "p2" },
];
const agent = (paneID, projectID, status, providerID = "claude") =>
  ({ paneID, projectID, worktreeID: projectID, providerID, status });

test("orders waiting, working, idle, then by project and title", ...)
// buildRows([agent("a","p1","idle"), agent("b","p2","working"), agent("c","p2","waiting")], panes, projects)
//   .map(r => r.id) deepEqual ["c", "b", "a"]

test("subtitle shows status, project, agent and marks the current pane", ...)
// row a: { id: "a", title: "Fix login", subtitle: "Idle · web-app · Claude Code · current" }

test("blank pane title falls back to agent and folder", ...)
// row c title === "Claude Code · sub"

test("agent without a pane still gets a row", ...)
// buildRows([agent("zz","p2","waiting")], panes, projects)
//   deepEqual [{ id: "zz", title: "Claude Code · api", subtitle: "Waiting · api · Claude Code" }]

test("same pane reported twice gives one row", ...)
// buildRows([agent("a","p1","idle"), agent("a","p1","idle")], panes, projects).length === 1

test("unknown provider and status show as given and sort last", ...)
// buildRows([agent("b","p2","paused","newbot"), agent("a","p1","idle")], panes, projects)
//   ids ["a", "b"]; row b subtitle "Paused · api · newbot"

test("missing project drops the project segment", ...)
// buildRows([agent("b","gone","working")], panes, []) row subtitle "Working · Claude Code"

test("no agents gives no rows", ...)
// buildRows([], panes, projects) deepEqual []
```

- [ ] **Step 2: Run to verify they fail**

Run: `node --test tests/session-switcher.test.js`
Expected: FAIL, `Cannot find module '../muxy/session-switcher/switcher.js'`.

- [ ] **Step 3: Implement `buildRows` in `muxy/session-switcher/switcher.js`** per the rules above, with the `typeof muxy` guard at the bottom (`main` may be a stub that Task 2 fills).

- [ ] **Step 4: Run to verify they pass**

Run: `node --test tests/session-switcher.test.js`
Expected: all 8 tests pass. Also `python3 -m unittest discover tests` still passes.

- [ ] **Step 5: Commit**

```bash
git add muxy/session-switcher/switcher.js tests/session-switcher.test.js
timeout 10 git commit -m "Add row builder for the muxy session switcher"
```

### Task 2: Manifest, picker wiring, README

**Files:**
- Create: `muxy/session-switcher/package.json`
- Modify: `muxy/session-switcher/switcher.js` (`main()`)
- Modify: `README.md` (new "Muxy session switcher" section after "Known limits")
- Test: `tests/session-switcher.test.js` (manifest test)

**Interfaces:**
- Consumes: `buildRows` from Task 1.
- `main()`: `muxy.modal.open({ items: buildRows(muxy.agents.list(), muxy.panes.list(), muxy.projects.list()), placeholder, emptyLabel, noMatchLabel, onSelect: item => item && muxy.agents.focus(item.id) })`. In scripts these calls are synchronous and `modal.open` returns immediately.

- [ ] **Step 1: Write the failing manifest test** in `tests/session-switcher.test.js`:

```js
test("manifest declares the switch command and only the needed permissions", ...)
// JSON.parse(package.json): name "session-switcher", version "0.1.0";
// muxy.permissions sorted deepEqual ["agents:read","agents:write","commands:run-script","panes:read","projects:read"];
// muxy.commands deepEqual [{ id: "switch", title: "Sessions: Switch",
//   action: { kind: "runScript", script: "switcher.js" }, defaultShortcut: "cmd+j" }];
// fs.existsSync(muxy/session-switcher/switcher.js)
```

- [ ] **Step 2: Run to verify it fails**

Run: `node --test tests/session-switcher.test.js`
Expected: the manifest test fails (`ENOENT … package.json`); the 8 row tests still pass.

- [ ] **Step 3: Create `package.json`** with the Global Constraints values and `muxy.description` `Search open agent sessions and jump to one`. **Fill in `main()`** as in Interfaces.

- [ ] **Step 4: Run to verify it passes**

Run: `node --test tests/session-switcher.test.js`
Expected: 9 tests pass.

- [ ] **Step 5: README section.** Say what it does (⌘J, type, arrows, Enter), how to install (Settings → Extensions → Load Unpacked… → `muxy/session-switcher`, enable it, Reload after edits), how to rebind (Settings → Keyboard), and its limit (finished sessions show as Idle; subagents not listed).

- [ ] **Step 6: Manual check in muxy (the user does this).** Load Unpacked, enable, press ⌘J with at least two agent sessions open in different projects. Expected: the picker lists them waiting-first with the subtitles above; typing filters; Enter focuses the pane, including one in another project. If an agent shows a raw provider id, add it to the name map.

- [ ] **Step 7: Commit**

```bash
git add muxy/session-switcher/package.json muxy/session-switcher/switcher.js tests/session-switcher.test.js README.md
timeout 10 git commit -m "Add muxy session switcher extension (cmd+J)"
```
