const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { buildRows } = require("../muxy/session-switcher/switcher.js");

const extensionDir = path.join(__dirname, "../muxy/session-switcher");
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
const ids = (rows) => rows.map((r) => r.id);

test("orders waiting, working, idle, then by project and title", () => {
  const rows = buildRows(
    [agent("a", "p1", "idle"), agent("b", "p2", "working"), agent("c", "p2", "waiting")],
    panes,
    projects,
  );
  assert.deepEqual(ids(rows), ["c", "b", "a"]);
});

test("within a status, sorts by project name then title", () => {
  const rows = buildRows(
    [agent("a", "p1", "idle"), agent("b", "p2", "idle"), agent("c", "p2", "idle")],
    panes,
    projects,
  );
  assert.deepEqual(ids(rows), ["c", "b", "a"]);
});

test("lists panes muxy reports no agent for, after the agents", () => {
  const rows = buildRows([agent("b", "p2", "working")], panes, projects);
  assert.deepEqual(ids(rows), ["b", "c", "a"]);
});

test("a pane with no reported agent shows its project and current marker only", () => {
  const rows = buildRows([], panes, projects);
  assert.deepEqual(rows, [
    { id: "c", title: "sub", subtitle: "api" },
    { id: "b", title: "Write docs", subtitle: "api" },
    { id: "a", title: "Fix login", subtitle: "web-app · current" },
  ]);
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

test("strips a leading status glyph from the title", () => {
  const glyphPanes = [
    { id: "g1", title: "✳ Muxy app", workingDirectory: "/x", projectID: "p1" },
    { id: "g2", title: "⠂ Fix bug", workingDirectory: "/x", projectID: "p1" },
    { id: "g3", title: "~/code", workingDirectory: "/x", projectID: "p1" },
  ];
  const titles = buildRows([], glyphPanes, projects).map((r) => r.title);
  assert.deepEqual(titles.sort(), ["Fix bug", "Muxy app", "~/code"].sort());
});

test("agent without a pane still gets a row", () => {
  const [row] = buildRows([agent("zz", "p2", "waiting")], panes, projects);
  assert.deepEqual(row, {
    id: "zz",
    title: "Claude Code · api",
    subtitle: "Waiting · api · Claude Code",
  });
});

test("same pane reported twice gives one row", () => {
  const rows = buildRows([agent("a", "p1", "idle"), agent("a", "p1", "idle")], panes, projects);
  assert.equal(ids(rows).filter((id) => id === "a").length, 1);
});

test("unknown provider and status show as given and sort after idle", () => {
  const rows = buildRows(
    [agent("b", "p2", "paused", "newbot"), agent("a", "p1", "idle")],
    panes,
    projects,
  );
  assert.deepEqual(ids(rows), ["a", "b", "c"]);
  assert.equal(rows[1].subtitle, "Paused · api · newbot");
});

test("names Copilot and unrecognized agents", () => {
  const rows = buildRows(
    [agent("a", "p1", "idle", "copilot"), agent("b", "p2", "idle", "other")],
    panes,
    projects,
  );
  assert.equal(rows.find((r) => r.id === "a").subtitle, "Idle · web-app · Copilot · current");
  assert.equal(rows.find((r) => r.id === "b").subtitle, "Idle · api · Agent");
});

test("missing project drops the project segment", () => {
  const [row] = buildRows([agent("b", "gone", "working")], panes, []);
  assert.equal(row.subtitle, "Working · Claude Code");
});

test("no panes and no agents gives no rows", () => {
  assert.deepEqual(buildRows([], [], projects), []);
});

test("manifest declares the switch command and only the needed permissions", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(extensionDir, "package.json"), "utf8"));
  assert.equal(manifest.name, "session-switcher");
  assert.equal(manifest.version, "0.1.0");
  assert.deepEqual([...manifest.muxy.permissions].sort(), [
    "agents:read",
    "agents:write",
    "commands:run-script",
    "panes:read",
    "projects:read",
  ]);
  assert.deepEqual(manifest.muxy.commands, [
    {
      id: "switch",
      title: "Sessions: Switch",
      action: { kind: "runScript", script: "switcher.js" },
      defaultShortcut: "cmd+j",
    },
  ]);
  assert.ok(fs.existsSync(path.join(extensionDir, "switcher.js")));
});

test("manifest points to an icon file that exists", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(extensionDir, "package.json"), "utf8"));
  assert.equal(manifest.muxy.marketplace.icon, "assets/icon.svg");
  const svg = fs.readFileSync(path.join(extensionDir, "assets/icon.svg"), "utf8");
  assert.match(svg, /^<svg[^>]*viewBox="0 0 256 256"/);
});

test("inside muxy, opens the picker and focuses the chosen pane", () => {
  const source = fs.readFileSync(path.join(extensionDir, "switcher.js"), "utf8");
  let opened = null;
  const focused = [];
  const muxy = {
    agents: { list: () => [agent("b", "p2", "working")], focus: (id) => focused.push(id) },
    panes: { list: () => panes },
    projects: { list: () => projects },
    modal: {
      open: (options) => {
        opened = options;
        return null;
      },
    },
  };
  vm.runInNewContext(source, { muxy });
  assert.deepEqual(Array.from(opened.items, (r) => r.id), ["b", "c", "a"]);
  assert.equal(opened.placeholder, "Search sessions…");
  assert.equal(opened.emptyLabel, "No open sessions");
  assert.equal(opened.noMatchLabel, "No session matches");
  opened.onSelect(null);
  opened.onSelect(opened.items[0]);
  opened.onSelect(opened.items[2]);
  assert.deepEqual(focused, ["b", "a"]);
});
