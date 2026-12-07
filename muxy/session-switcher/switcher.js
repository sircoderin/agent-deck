const AGENT_NAMES = {
  antigravity: "Antigravity",
  claude: "Claude Code",
  codex: "Codex",
  cursor: "Cursor",
  droid: "Droid",
  copilot: "Copilot",
  grok: "Grok",
  hermes: "Hermes",
  kiro: "Kiro",
  omp: "Oh My Pi",
  opencode: "OpenCode",
  other: "Agent",
  pi: "Pi",
  xal: "Xal",
};

const STATUS_RANK = { waiting: 0, working: 1, idle: 2 };

function capitalize(text) {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

function folderName(path) {
  return (path || "").replace(/\/+$/, "").split("/").pop();
}

function compareText(a, b) {
  return a.localeCompare(b, undefined, { sensitivity: "base" });
}

function cleanTitle(title) {
  return (title || "").trim().replace(/^[^\p{L}\p{N}\s]+\s+/u, "").trim();
}

function buildRows(agents, panes, projects) {
  const projectByID = new Map(projects.map((p) => [p.id, p]));
  const paneIDs = new Set(panes.map((p) => p.id));
  const agentByPane = new Map();
  for (const a of agents) {
    if (!agentByPane.has(a.paneID)) agentByPane.set(a.paneID, a);
  }

  function makeRow(id, pane, a) {
    const projectName = projectByID.get(a?.projectID ?? pane?.projectID)?.name || "";
    const agentName = a ? AGENT_NAMES[a.providerID] || a.providerID : "";
    const place = pane ? folderName(pane.workingDirectory) : projectName;
    const title = cleanTitle(pane?.title) || [agentName, place].filter(Boolean).join(" · ");
    const subtitle = [a && capitalize(a.status), projectName, agentName, pane?.isFocused && "current"]
      .filter(Boolean)
      .join(" · ");
    const rank = a ? (STATUS_RANK[a.status] ?? 3) : 4;
    return { row: { id, title, subtitle }, rank, projectName };
  }

  const rows = panes.map((pane) => makeRow(pane.id, pane, agentByPane.get(pane.id)));
  for (const [paneID, a] of agentByPane) {
    if (!paneIDs.has(paneID)) rows.push(makeRow(paneID, null, a));
  }

  rows.sort(
    (x, y) =>
      x.rank - y.rank ||
      compareText(x.projectName, y.projectName) ||
      compareText(x.row.title, y.row.title),
  );
  return rows.map((r) => r.row);
}

function main() {
  muxy.modal.open({
    items: buildRows(muxy.agents.list(), muxy.panes.list(), muxy.projects.list()),
    placeholder: "Search sessions…",
    emptyLabel: "No open sessions",
    noMatchLabel: "No session matches",
    onSelect: (item) => {
      if (item) muxy.agents.focus(item.id);
    },
  });
}

if (typeof muxy === "undefined") {
  module.exports = { buildRows };
} else {
  main();
}
