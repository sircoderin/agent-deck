const AGENT_NAMES = {
  antigravity: "Antigravity",
  claude: "Claude Code",
  codex: "Codex",
  cursor: "Cursor",
  droid: "Droid",
  "github-copilot": "Copilot",
  grok: "Grok",
  hermes: "Hermes",
  kiro: "Kiro",
  omp: "Oh My Pi",
  opencode: "OpenCode",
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

function buildRows(agents, panes, projects) {
  const paneByID = new Map(panes.map((p) => [p.id, p]));
  const projectByID = new Map(projects.map((p) => [p.id, p]));
  const seen = new Set();
  const rows = [];

  for (const a of agents) {
    if (seen.has(a.paneID)) continue;
    seen.add(a.paneID);

    const pane = paneByID.get(a.paneID);
    const projectName = projectByID.get(a.projectID)?.name || "";
    const agentName = AGENT_NAMES[a.providerID] || a.providerID;
    const fallbackPlace = pane ? folderName(pane.workingDirectory) : projectName;
    const title =
      (pane?.title || "").trim() || [agentName, fallbackPlace].filter(Boolean).join(" · ");
    const subtitle = [capitalize(a.status), projectName, agentName, pane?.isFocused && "current"]
      .filter(Boolean)
      .join(" · ");

    rows.push({
      row: { id: a.paneID, title, subtitle },
      rank: STATUS_RANK[a.status] ?? 3,
      projectName,
    });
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
    emptyLabel: "No open agent sessions",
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
