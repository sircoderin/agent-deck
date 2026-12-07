const test = require("node:test");
const assert = require("node:assert/strict");
const { buildRows } = require("../muxy/session-switcher/switcher.js");

const projects = [
  { id: "p1", name: "web-app" },
  { id: "p2", name: "api" },
];
const panes = [
  { id: "a", title: "Fix login", workingDirectory: "/x/web-app", isFocused: true, projectID: "p1" },
  { id: "b", title: "Write docs", workingDirectory: "/x/api", isFocused: false, projectID: "p2" },
  { id: "c", title: "   ", workingDirectory: "/x/api/sub", isFocused: false, projectID: "p2" },
];
const agent = (paneID, projectID, status, providerID = "claude") => ({
  paneID,
  projectID,
  worktreeID: projectID,
  providerID,
  status,
});

test("orders waiting, working, idle, then by project and title", () => {
  const rows = buildRows(
    [agent("a", "p1", "idle"), agent("b", "p2", "working"), agent("c", "p2", "waiting")],
    panes,
    projects,
  );
  assert.deepEqual(rows.map((r) => r.id), ["c", "b", "a"]);
});

test("within a status, sorts by project name then title", () => {
  const rows = buildRows(
    [agent("a", "p1", "idle"), agent("b", "p2", "idle"), agent("c", "p2", "idle")],
    panes,
    projects,
  );
  assert.deepEqual(rows.map((r) => r.id), ["c", "b", "a"]);
});

test("subtitle shows status, project, agent and marks the current pane", () => {
  const [row] = buildRows([agent("a", "p1", "idle")], panes, projects);
  assert.deepEqual(row, {
    id: "a",
    title: "Fix login",
    subtitle: "Idle · web-app · Claude Code · current",
  });
});

test("blank pane title falls back to agent and folder", () => {
  const [row] = buildRows([agent("c", "p2", "waiting")], panes, projects);
  assert.equal(row.title, "Claude Code · sub");
});

test("agent without a pane still gets a row", () => {
  assert.deepEqual(buildRows([agent("zz", "p2", "waiting")], panes, projects), [
    { id: "zz", title: "Claude Code · api", subtitle: "Waiting · api · Claude Code" },
  ]);
});

test("same pane reported twice gives one row", () => {
  const rows = buildRows([agent("a", "p1", "idle"), agent("a", "p1", "idle")], panes, projects);
  assert.equal(rows.length, 1);
});

test("unknown provider and status show as given and sort last", () => {
  const rows = buildRows(
    [agent("b", "p2", "paused", "newbot"), agent("a", "p1", "idle")],
    panes,
    projects,
  );
  assert.deepEqual(rows.map((r) => r.id), ["a", "b"]);
  assert.equal(rows[1].subtitle, "Paused · api · newbot");
});

test("missing project drops the project segment", () => {
  const [row] = buildRows([agent("b", "gone", "working")], panes, []);
  assert.equal(row.subtitle, "Working · Claude Code");
});

test("no agents gives no rows", () => {
  assert.deepEqual(buildRows([], panes, projects), []);
});
