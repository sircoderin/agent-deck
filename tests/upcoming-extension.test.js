const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const dir = path.join(__dirname, "../muxy/upcoming");
const logic = require("../muxy/upcoming/logic.js");
const background = require("../muxy/upcoming/background.js");
const VALID = "11111111-2222-3333-4444-555555555555";
const TODAY = "2026-12-07";

test("localDay uses local time and fmtDay reads like Mon 7 Dec", () => {
  assert.equal(logic.localDay(new Date(2026, 11, 7, 23, 59)), "2026-12-07");
  assert.equal(logic.localDay(new Date(2026, 0, 3, 0, 1)), "2026-01-03");
  assert.equal(logic.fmtDay("2026-12-07"), "Mon 7 Dec");
});

test("rowState is late, today or later", () => {
  assert.equal(logic.rowState({ date: "2026-12-06" }, TODAY), "late");
  assert.equal(logic.rowState({ date: TODAY }, TODAY), "today");
  assert.equal(logic.rowState({ date: "2026-12-08" }, TODAY), "later");
});

test("parseTasks accepts only a JSON array", () => {
  assert.deepEqual(logic.parseTasks('[{"id":1}]'), [{ id: 1 }]);
  assert.equal(logic.parseTasks("{}"), null);
  assert.equal(logic.parseTasks("oops"), null);
  assert.equal(logic.parseTasks(""), null);
});

test("resumeCommand quotes the folder and refuses bad session ids", () => {
  assert.equal(
    logic.resumeCommand({ session: VALID, dir: "/w/it's here" }),
    `cd '/w/it'\\''s here' && claude --resume ${VALID}`,
  );
  assert.equal(logic.resumeCommand({ session: "$(touch x)", dir: "/w" }), null);
  assert.equal(logic.resumeCommand({ session: VALID }), null);
  assert.equal(logic.resumeCommand({ dir: "/w" }), null);
});

test("pickProject takes the longest folder that contains the task's folder", () => {
  const projects = [
    { id: "w", path: "/w" },
    { id: "app", path: "/w/app" },
    { id: "application", path: "/w/application" },
  ];
  assert.equal(logic.pickProject(projects, "/w/app/src").id, "app");
  assert.equal(logic.pickProject(projects, "/w/app").id, "app");
  assert.equal(logic.pickProject(projects, "/w/apps").id, "w");
  assert.equal(logic.pickProject(projects, "/other"), null);
  assert.equal(logic.pickProject([{ id: "slash", path: "/w/app/" }], "/w/app/src").id, "slash");
});

test("renderList escapes task text", () => {
  const html = logic.renderList(
    [{ id: 1, date: TODAY, title: '<b>&"x"', description: "<i>d</i>" }],
    TODAY,
    new Set([1]),
  );
  assert.ok(html.includes("&lt;b&gt;&amp;&quot;x&quot;"));
  assert.ok(!html.includes("<b>"));
  assert.ok(!html.includes("<i>"));
});

test("renderList colors late and today rows and shows open descriptions only", () => {
  const tasks = [
    { id: 1, date: "2026-12-01", title: "Late" },
    { id: 2, date: TODAY, title: "Today", description: "Shown" },
    { id: 3, date: "2026-12-20", title: "Later", description: "Hidden" },
  ];
  const html = logic.renderList(tasks, TODAY, new Set([2]));
  assert.ok(html.includes("#FF3B30"));
  assert.ok(html.includes("#FF9F0A"));
  assert.ok(html.includes("Shown"));
  assert.ok(!html.includes("Hidden"));
  assert.ok(html.includes("Mon 7 Dec"));
});

test("renderList shows the empty message", () => {
  assert.ok(logic.renderList([], TODAY, new Set()).includes("Nothing upcoming. Ask Claude to add a task."));
});

function fakePageMuxy({ projects }) {
  const calls = [];
  const rec = (name, result) => async (...args) => {
    calls.push([name, ...args]);
    return typeof result === "function" ? result(...args) : result;
  };
  return {
    calls,
    projects: { list: rec("projects.list", projects), switchTo: rec("projects.switchTo") },
    tabs: {
      open: rec("tabs.open", "tab-9"),
      list: rec("tabs.list", [
        { id: "tab-1", paneIDs: ["pane-1"] },
        { id: "tab-9", paneIDs: ["pane-9"] },
      ]),
    },
    panes: { send: rec("panes.send") },
  };
}

test("openSession switches project, opens a terminal and types the resume command", async () => {
  const muxy = fakePageMuxy({
    projects: [
      { id: "home", path: "/Users/me", isActive: true },
      { id: "app", path: "/w/app", isActive: false },
    ],
  });
  const ok = await logic.openSession(muxy, { session: VALID, dir: "/w/app/src" });
  assert.equal(ok, true);
  assert.deepEqual(muxy.calls.filter((c) => c[0] !== "projects.list" && c[0] !== "tabs.list"), [
    ["projects.switchTo", "app"],
    ["tabs.open", { kind: "terminal" }],
    ["panes.send", "pane-9", `cd '/w/app/src' && claude --resume ${VALID}\r`],
  ]);
});

test("openSession stays in the active project when it already matches", async () => {
  const muxy = fakePageMuxy({ projects: [{ id: "app", path: "/w/app", isActive: true }] });
  await logic.openSession(muxy, { session: VALID, dir: "/w/app" });
  assert.ok(!muxy.calls.some((c) => c[0] === "projects.switchTo"));
});

test("openSession with a bad session does nothing", async () => {
  const muxy = fakePageMuxy({ projects: [] });
  assert.equal(await logic.openSession(muxy, { session: "$(touch x)", dir: "/w" }), false);
  assert.deepEqual(muxy.calls, []);
});

test("dueCount counts late and today", () => {
  const tasks = [{ date: "2026-12-01" }, { date: TODAY }, { date: "2026-12-08" }];
  assert.equal(background.dueCount(tasks, TODAY), 2);
  assert.equal(background.dueCount([], TODAY), 0);
});

test("msUntilMidnight counts to the next local midnight", () => {
  assert.equal(background.msUntilMidnight(new Date(2026, 11, 7, 23, 0)), 3600000);
  assert.ok(background.msUntilMidnight(new Date(2026, 11, 7, 0, 0)) > 0);
});

function runBackground(stdouts) {
  const source = fs.readFileSync(path.join(dir, "background.js"), "utf8");
  const texts = [];
  const handlers = {};
  const timers = [];
  const execs = [];
  const muxy = {
    exec: (options) => {
      execs.push(options);
      const next = stdouts.shift();
      return typeof next === "object" ? next : { stdout: next, stderr: "", exitCode: 0 };
    },
    statusbar: { set: (item) => texts.push({ ...item }) },
    events: { subscribe: (name, handler) => (handlers[name] = handler) },
  };
  const date = (...a) => (a.length ? new Date(...a) : new Date(2026, 11, 7, 12, 0));
  const FakeDate = function (...a) { return date(...a); };
  FakeDate.prototype = Date.prototype;
  vm.runInNewContext(source, {
    muxy,
    Date: FakeDate,
    JSON,
    console: { error: () => {}, log: () => {} },
    setTimeout: (fn, ms) => timers.push({ fn, ms }),
  });
  return { texts, handlers, timers, execs };
}

const three = JSON.stringify([
  { id: 1, date: "2026-12-01", title: "Late" },
  { id: 2, date: "2026-12-09", title: "Soon" },
  { id: 3, date: "2026-12-20", title: "Later" },
]);

test("background shows the due count on start and arms one midnight timer", () => {
  const bg = runBackground([three]);
  assert.deepEqual(bg.texts.at(-1), { id: "due", text: "1" });
  assert.equal(bg.timers.length, 1);
  assert.equal(bg.timers[0].ms, 12 * 3600000);
  assert.equal(bg.execs[0].shell, logic.READ_COMMAND);
});

test("background re-reads on refresh and clears the count at zero", () => {
  const bg = runBackground([three, "[]"]);
  bg.handlers["command.refresh"]({});
  assert.deepEqual(bg.texts.at(-1), { id: "due", text: null });
});

test("background keeps the last list when a read fails", () => {
  const bg = runBackground([three, { stdout: "", stderr: "denied", exitCode: 1 }, "not json", "{}"]);
  bg.handlers["command.refresh"]({});
  bg.handlers["command.refresh"]({});
  bg.handlers["command.refresh"]({});
  assert.deepEqual(bg.texts.at(-1), { id: "due", text: "1" });
});

test("background takes the popup's list and recounts on focus events without reading", () => {
  const bg = runBackground([three]);
  bg.handlers["extension.tasks"]({ json: "[]" });
  assert.deepEqual(bg.texts.at(-1), { id: "due", text: null });
  bg.handlers["tab.focused"]({});
  bg.handlers["project.switched"]({});
  assert.equal(bg.execs.length, 1);
});

test("background midnight timer recounts and re-arms", () => {
  const bg = runBackground([three]);
  bg.timers[0].fn();
  assert.equal(bg.timers.length, 2);
  assert.equal(bg.execs.length, 1);
});

test("the read command is identical in logic.js and background.js", () => {
  const source = fs.readFileSync(path.join(dir, "background.js"), "utf8");
  assert.ok(source.includes(JSON.stringify(logic.READ_COMMAND)) || source.includes("`" + logic.READ_COMMAND + "`") || source.includes(`'${logic.READ_COMMAND}'`));
  assert.equal(logic.READ_COMMAND, 'python3 "$HOME/.claude/skills/upcoming/upcoming.py" list --json');
});
