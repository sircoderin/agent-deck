// Shared by popover.js (loaded first by popover.html) and the Node tests.

const READ_COMMAND = 'python3 "$HOME/.claude/skills/upcoming/upcoming.py" list --json';
const SESSION_ID = /^[0-9a-f-]{36}$/;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const COLORS = { late: "#FF3B30", today: "#FF9F0A" };

function localDay(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function fmtDay(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return `${WEEKDAYS[new Date(y, m - 1, d).getDay()]} ${d} ${MONTHS[m - 1]}`;
}

function rowState(task, today) {
  if (task.date < today) return "late";
  return task.date === today ? "today" : "later";
}

function parseTasks(stdout) {
  try {
    const value = JSON.parse(stdout);
    return Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

function shellQuote(text) {
  return `'${text.replace(/'/g, `'\\''`)}'`;
}

function resumeCommand(task) {
  if (!SESSION_ID.test(task.session || "") || !task.dir) return null;
  return `cd ${shellQuote(task.dir)} && claude --resume ${task.session}`;
}

function pickProject(projects, dir) {
  let best = null;
  for (const p of projects) {
    const root = (p.path || "").replace(/\/+$/, "");
    if (!root || (dir !== root && !dir.startsWith(root + "/"))) continue;
    if (!best || root.length > best.root.length) best = { project: p, root };
  }
  return best ? best.project : null;
}

function escapeHTML(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderRow(task, today, open) {
  const state = rowState(task, today);
  const color = COLORS[state];
  const dot = color
    ? `<span class="dot" style="background:${color};border-color:${color}"></span>`
    : `<span class="dot"></span>`;
  const tint = color ? ` style="color:${color}"` : "";
  const chevron = task.description
    ? `<button class="chevron${open ? " open" : ""}" data-toggle="${task.id}" title="Details">›</button>`
    : "";
  const description = task.description && open ? `<div class="description">${escapeHTML(task.description)}</div>` : "";
  const linked = resumeCommand(task) ? ` linked" data-open="${task.id}` : "";
  return (
    `<div class="row ${state}${linked}">` +
    `<div class="line">${dot}<span class="day"${tint}>${fmtDay(task.date)}</span>` +
    `<span class="title"${tint}>${escapeHTML(task.title)}</span>${chevron}</div>` +
    `${description}</div>`
  );
}

function renderList(tasks, today, openIDs) {
  if (!tasks.length) return `<div class="empty">Nothing upcoming. Ask Claude to add a task.</div>`;
  return tasks.map((t) => renderRow(t, today, openIDs.has(t.id))).join("");
}

// Claude names its terminal after the chat, behind a status symbol ("✳ Fix login").
// Same rule as the session switcher.
function cleanTitle(title) {
  return (title || "").trim().replace(/^[^\p{L}\p{N}\s]+\s+/u, "").trim();
}

// The open pane running the task's chat, or null when none or more than one could be.
function findOpenPane(panes, task) {
  if (!task.name) return null;
  const named = panes.filter((p) => cleanTitle(p.title) === task.name);
  if (named.length === 1) return named[0];
  const dir = (task.dir || "").replace(/\/+$/, "");
  const here = named.filter((p) => (p.workingDirectory || "").replace(/\/+$/, "") === dir);
  return here.length === 1 ? here[0] : null;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// A new terminal tab attaches a moment after tabs.open returns, and panes.send
// fails with "pane surface not ready" until it has.
async function sendWhenReady(muxy, paneID, text, wait) {
  for (let waited = 0; ; waited += 100) {
    try {
      await muxy.panes.send(paneID, text);
      return true;
    } catch (error) {
      if (!String(error && error.message).includes("not ready")) throw error;
      if (waited >= 5000) return false;
      await wait(100);
    }
  }
}

async function openSession(muxy, task, wait = sleep) {
  const command = resumeCommand(task);
  if (!command) return false;
  const open = findOpenPane(await muxy.panes.list(), task);
  if (open) {
    await muxy.panes.focus(open.id);
    return true;
  }
  const project = pickProject(await muxy.projects.list(), task.dir);
  if (project && !project.isActive) await muxy.projects.switchTo(project.id);
  const tabID = await muxy.tabs.open({ kind: "terminal" });
  const tab = (await muxy.tabs.list()).find((t) => t.id === tabID);
  const paneID = tab && tab.paneIDs && tab.paneIDs[0];
  if (!paneID) return false;
  return sendWhenReady(muxy, paneID, command + "\r", wait);
}

if (typeof module !== "undefined") {
  module.exports = {
    READ_COMMAND,
    localDay,
    fmtDay,
    rowState,
    parseTasks,
    resumeCommand,
    pickProject,
    findOpenPane,
    renderList,
    openSession,
  };
}
