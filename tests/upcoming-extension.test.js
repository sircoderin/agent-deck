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

function fakePageMuxy({ projects, panes = [] }) {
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
    panes: { send: rec("panes.send"), list: rec("panes.list", panes), focus: rec("panes.focus") },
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
  const reads = ["projects.list", "tabs.list", "panes.list"];
  assert.deepEqual(muxy.calls.filter((c) => !reads.includes(c[0])), [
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

test("badgeIcon: late beats today, today beats nothing", () => {
  const late = { date: "2026-12-01" };
  const today = { date: TODAY };
  const later = { date: "2026-12-08" };
  assert.equal(background.badgeIcon([later, today, late], TODAY), "calendar.badge.exclamationmark");
  assert.equal(background.badgeIcon([today, later], TODAY), "calendar.badge.clock");
  assert.equal(background.badgeIcon([later], TODAY), "calendar");
  assert.equal(background.badgeIcon([], TODAY), "calendar");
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
  const stored = [];
  const muxy = {
    exec: (options) => {
      execs.push(options);
      const next = stdouts.shift();
      if (next instanceof Error) throw next;
      return typeof next === "object" ? next : { stdout: next, stderr: "", exitCode: 0 };
    },
    topbar: { set: (item) => texts.push({ ...item }) },
    events: { subscribe: (name, handler) => (handlers[name] = handler) },
    storage: { set: (key, value) => stored.push([key, JSON.parse(JSON.stringify(value))]) },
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
  return { texts, handlers, timers, execs, stored };
}

const DUE = { id: "due", icon: "calendar.badge.exclamationmark" };
const CLEAR = { id: "due", icon: "calendar" };

const three = JSON.stringify([
  { id: 1, date: "2026-12-01", title: "Late" },
  { id: 2, date: "2026-12-09", title: "Soon" },
  { id: 3, date: "2026-12-20", title: "Later" },
]);

test("background badges the icon when something is due and arms one midnight timer", () => {
  const bg = runBackground([three]);
  assert.deepEqual(bg.texts.at(-1), DUE);
  assert.equal(bg.timers.length, 1);
  assert.equal(bg.timers[0].ms, 12 * 3600000);
  assert.equal(bg.execs[0].shell, logic.READ_COMMAND);
});

test("background re-reads on refresh and clears the badge when nothing is due", () => {
  const bg = runBackground([three, "[]"]);
  bg.handlers["command.refresh"]({});
  assert.deepEqual(bg.texts.at(-1), CLEAR);
});

test("background keeps the last list when a read fails", () => {
  const bg = runBackground([three, { stdout: "", stderr: "denied", exitCode: 1 }, "not json", "{}"]);
  bg.handlers["command.refresh"]({});
  bg.handlers["command.refresh"]({});
  bg.handlers["command.refresh"]({});
  assert.deepEqual(bg.texts.at(-1), DUE);
});

test("background takes the popup's list and recounts on focus events without reading", () => {
  const bg = runBackground([three]);
  bg.handlers["extension.tasks"]({ json: "[]" });
  assert.deepEqual(bg.texts.at(-1), CLEAR);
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

test("manifest declares the top-bar item, popover, commands, events, icon and permissions", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
  const m = manifest.muxy;
  assert.equal(manifest.name, "upcoming");
  assert.equal(manifest.version, "0.1.0");
  assert.equal(m.background, "background.js");
  assert.deepEqual(m.topbarItems, [{ id: "due", icon: "calendar", tooltip: "Upcoming", command: "show" }]);
  assert.equal(m.statusBarItems, undefined);
  assert.equal(m.popovers[0].id, "list");
  assert.equal(m.popovers[0].entry, "popover.html");
  assert.deepEqual(m.commands, [
    { id: "show", title: "Upcoming: Show", action: { kind: "openPopover", popover: "list" } },
    { id: "refresh", title: "Upcoming: Refresh" },
  ]);
  assert.ok(m.events.includes("tab.focused") && m.events.includes("project.switched"));
  assert.equal(m.marketplace.icon, "assets/icon.svg");
  assert.match(fs.readFileSync(path.join(dir, "assets/icon.svg"), "utf8"), /^<svg[^>]*viewBox="0 0 256 256"/);
  assert.deepEqual([...m.permissions].sort(), [
    "commands:exec",
    "panels:write",
    "panes:read",
    "panes:write",
    "projects:read",
    "projects:write",
    "storage:read",
    "storage:write",
    "tabs:read",
    "tabs:write",
  ]);
  assert.equal(m.popovers[0].height, 160);
  assert.deepEqual(m.events, ["tab.focused", "project.switched"]);
  const html = fs.readFileSync(path.join(dir, "popover.html"), "utf8");
  const logicAt = html.indexOf('src="logic.js"');
  const popoverAt = html.indexOf('src="popover.js"');
  assert.ok(logicAt > -1 && popoverAt > logicAt);
});

async function runPopover(stdout, { sendError, cached, holdExec } = {}) {
  const context = vm.createContext({ console: { error: () => {} }, JSON, Date, Math, Set, Number, String });
  const root = { innerHTML: "", scrollHeight: 100, listener: null, addEventListener: (_, fn) => (root.listener = fn) };
  const calls = [];
  const subscriptions = {};
  let releaseExec = null;
  context.document = { getElementById: () => root };
  context.muxy = {
    exec: () => {
      const result = { stdout, stderr: "", exitCode: 0 };
      if (!holdExec) return Promise.resolve(result);
      return new Promise((resolve) => (releaseExec = () => resolve(result)));
    },
    storage: { get: async (key) => (key === "tasks" ? cached : null) },
    events: {
      emit: async (name, payload) => calls.push(["emit", name, payload.json]),
      subscribe: (name, fn) => (subscriptions[name] = fn),
    },
    popover: { resize: (w, h) => calls.push(["resize", w, h]), close: async () => calls.push(["close"]) },
    projects: { list: async () => [{ id: "app", path: "/w/app", isActive: true }], switchTo: async () => {} },
    tabs: { open: async () => "t", list: async () => [{ id: "t", paneIDs: ["p"] }] },
    panes: {
      list: async () => [],
      send: async (pane, text) => {
        if (sendError) throw new Error(sendError);
        calls.push(["send", pane, text]);
      },
    },
  };
  for (const file of ["logic.js", "popover.js"]) {
    vm.runInContext(fs.readFileSync(path.join(dir, file), "utf8"), context);
  }
  await new Promise((resolve) => setImmediate(resolve));
  const click = async (selector, value) => {
    const target = { closest: (s) => (s === selector ? { dataset: { [selector.slice(6, -1)]: String(value) } } : null) };
    await root.listener({ target });
  };
  return { root, calls, click, subscriptions, release: async () => { releaseExec(); await new Promise((r) => setImmediate(r)); } };
}

test("popup renders the list, shares it with the background, and opens a session on click", async () => {
  const list = JSON.stringify([
    { id: 4, date: "2099-01-01", title: "Linked", session: VALID, dir: "/w/app", description: "More" },
  ]);
  const page = await runPopover(list);
  assert.ok(page.root.innerHTML.includes("Linked"));
  assert.ok(page.calls.some((c) => c[0] === "emit" && c[1] === "extension.tasks" && c[2] === list));
  assert.ok(page.calls.some((c) => c[0] === "resize" && c[1] === 340));
  await page.click("[data-toggle]", 4);
  assert.ok(page.root.innerHTML.includes("More"));
  await page.click("[data-open]", 4);
  assert.ok(page.calls.some((c) => c[0] === "send" && c[1] === "p" && c[2] === `cd '/w/app' && claude --resume ${VALID}\r`));
  assert.equal(page.calls.at(-1)[0], "close");
});

test("popup shows an error when the list can't be read", async () => {
  const page = await runPopover("not json");
  assert.ok(page.root.innerHTML.includes("Couldn't read your Upcoming list"));
  assert.ok(!page.calls.some((c) => c[0] === "emit"));
});

test("openSession waits for a new terminal that isn't ready yet", async () => {
  const muxy = fakePageMuxy({ projects: [{ id: "app", path: "/w/app", isActive: true }] });
  let attempts = 0;
  muxy.panes.send = async (pane, text) => {
    attempts += 1;
    if (attempts < 3) throw new Error(`pane surface not ready ${pane} (waited 0.0s)`);
    muxy.calls.push(["panes.send", pane, text]);
  };
  const waits = [];
  const ok = await logic.openSession(muxy, { session: VALID, dir: "/w/app" }, async (ms) => waits.push(ms));
  assert.equal(ok, true);
  assert.equal(attempts, 3);
  assert.deepEqual(waits, [100, 100]);
});

test("openSession gives up after about five seconds of a terminal that never gets ready", async () => {
  const muxy = fakePageMuxy({ projects: [] });
  muxy.panes.send = async () => {
    throw new Error("pane surface not ready p (waited 0.0s)");
  };
  let waited = 0;
  const ok = await logic.openSession(muxy, { session: VALID, dir: "/w" }, async (ms) => (waited += ms));
  assert.equal(ok, false);
  assert.ok(waited >= 4900 && waited <= 5100, String(waited));
});

test("openSession passes other errors on", async () => {
  const muxy = fakePageMuxy({ projects: [] });
  muxy.panes.send = async () => {
    throw new Error("permission denied (panes:write)");
  };
  await assert.rejects(logic.openSession(muxy, { session: VALID, dir: "/w" }, async () => {}), /permission denied/);
});

test("popup says so when a session can't be opened, and stays open", async () => {
  const list = JSON.stringify([{ id: 4, date: "2099-01-01", title: "Linked", session: VALID, dir: "/w/app" }]);
  const page = await runPopover(list, { sendError: "permission denied (panes:write)" });
  await page.click("[data-open]", 4);
  assert.ok(page.root.innerHTML.includes("Couldn't open that session"));
  assert.ok(page.root.innerHTML.includes("Linked"));
  assert.ok(!page.calls.some((c) => c[0] === "close"));
});

test("background retries a startup read that found the server disconnected, once, on the next tab focus", () => {
  const bg = runBackground([new Error("server is disconnected"), three]);
  assert.deepEqual(bg.texts.at(-1), CLEAR);
  bg.handlers["tab.focused"]({});
  assert.deepEqual(bg.texts.at(-1), DUE);
  bg.handlers["tab.focused"]({});
  assert.equal(bg.execs.length, 2);
});

test("background does not retry a startup read that was denied", () => {
  const bg = runBackground([new Error("permission denied (commands:exec)")]);
  bg.handlers["tab.focused"]({});
  bg.handlers["project.switched"]({});
  assert.equal(bg.execs.length, 1);
});

test("background keeps a copy of the list for the popup", () => {
  const bg = runBackground([three, { stdout: "", stderr: "x", exitCode: 1 }]);
  assert.deepEqual(bg.stored.at(-1), ["tasks", JSON.parse(three)]);
  bg.handlers["command.refresh"]({});
  assert.equal(bg.stored.length, 1);
  bg.handlers["extension.tasks"]({ json: "[]" });
  assert.deepEqual(bg.stored.at(-1), ["tasks", []]);
});

test("popup draws and sizes from the saved copy before the fresh read finishes", async () => {
  const fresh = JSON.stringify([{ id: 1, date: "2099-01-01", title: "Fresh" }]);
  const page = await runPopover(fresh, { cached: [{ id: 1, date: "2099-01-01", title: "Saved" }], holdExec: true });
  assert.ok(page.root.innerHTML.includes("Saved"));
  assert.ok(page.calls.some((c) => c[0] === "resize"));
  await page.release();
  assert.ok(page.root.innerHTML.includes("Fresh"));
});

test("popup does not redraw when the fresh read matches the saved copy", async () => {
  const list = [{ id: 1, date: "2099-01-01", title: "Same" }];
  const page = await runPopover(JSON.stringify(list), { cached: list, holdExec: true });
  const resizes = () => page.calls.filter((c) => c[0] === "resize").length;
  const before = resizes();
  await page.release();
  assert.equal(resizes(), before);
});

const pane = (id, title, workingDirectory) => ({ id, title, workingDirectory });

test("findOpenPane matches the chat name after Claude's status symbol", () => {
  const panes = [pane("a", "✳ Other", "/w/app"), pane("b", "⠂ Fix login", "/w/app"), pane("c", "zsh", "/w/app")];
  assert.equal(logic.findOpenPane(panes, { name: "Fix login", dir: "/w/app" }).id, "b");
  assert.equal(logic.findOpenPane([pane("b", "Fix login", "/x")], { name: "Fix login", dir: "/w/app" }).id, "b");
});

test("findOpenPane uses the folder to tell same-named chats apart, and gives up if it still can't", () => {
  const two = [pane("a", "✳ Same", "/w/one"), pane("b", "✳ Same", "/w/two")];
  assert.equal(logic.findOpenPane(two, { name: "Same", dir: "/w/two" }).id, "b");
  assert.equal(logic.findOpenPane(two, { name: "Same", dir: "/w/three" }), null);
  assert.equal(logic.findOpenPane([...two, pane("c", "Same", "/w/two")], { name: "Same", dir: "/w/two" }), null);
});

test("findOpenPane needs a name and an exact title", () => {
  const panes = [pane("a", "✳ Fix login page", "/w/app"), pane("b", "Claude Code", "/w/app")];
  assert.equal(logic.findOpenPane(panes, { dir: "/w/app" }), null);
  assert.equal(logic.findOpenPane(panes, { name: "Fix login", dir: "/w/app" }), null);
});

test("openSession jumps to the chat's open pane instead of opening a tab", async () => {
  const muxy = fakePageMuxy({ projects: [], panes: [pane("p7", "✳ Fix login", "/w/app")] });
  const ok = await logic.openSession(muxy, { session: VALID, dir: "/w/app", name: "Fix login" }, async () => {});
  assert.equal(ok, true);
  assert.deepEqual(muxy.calls.map((c) => c[0]), ["panes.list", "panes.focus"]);
  assert.equal(muxy.calls[1][1], "p7");
});

test("openSession opens a tab when the chat isn't open", async () => {
  const muxy = fakePageMuxy({ projects: [], panes: [pane("p7", "✳ Something else", "/w/app")] });
  await logic.openSession(muxy, { session: VALID, dir: "/w/app", name: "Fix login" }, async () => {});
  assert.ok(muxy.calls.some((c) => c[0] === "tabs.open"));
  assert.ok(!muxy.calls.some((c) => c[0] === "panes.focus"));
});

test("background shows a clock badge when the only due task is today's", () => {
  const today = JSON.stringify([
    { id: 1, date: "2026-12-07", title: "Today" },
    { id: 2, date: "2026-12-20", title: "Later" },
  ]);
  const bg = runBackground([today]);
  assert.deepEqual(bg.texts.at(-1), { id: "due", icon: "calendar.badge.clock" });
  bg.handlers["extension.tasks"]({ json: JSON.stringify([...JSON.parse(today), { id: 3, date: "2026-12-01", title: "Late" }]) });
  assert.deepEqual(bg.texts.at(-1), DUE);
});
