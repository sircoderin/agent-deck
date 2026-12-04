// herdr-style: a calm sidebar modelled on Herdr's left rail.
//   Spaces  - one row per workspace: colored letter badge, name, git branch.
//   Agents  - every coding-agent session, grouped by what needs you:
//             Needs input -> Working -> Done (unseen) -> Idle.
//   Upcoming - dated tasks (hidden when there are none).
// Rows are tappable (select workspace / focus the agent's terminal) and the
// workspace list is drag-reorderable. Neutral gray washes (#7f7f7f..) are used
// for highlights so it reads the same on light and dark themes.
//   cmux sidebar open herdr-style

// --- palette ------------------------------------------------------------------
const BADGES = ["#1FA89A", "#EE7138", "#3B82F6", "#8B5CF6", "#D6457B", "#4CA84C", "#C9962B", "#5B6FD6"];
const SELECTED_WASH = "#7f7f7f3d";
const HOVER_WASH = "#7f7f7f24";

// Agent groups, in display order. `row` is the tint behind a row (null = none).
const GROUPS = [
  { id: "needs", label: "Needs input", color: "#FF5A36", row: "#FF5A3614", rowHover: "#FF5A3626" },
  { id: "working", label: "Working", color: "#D9962B", row: null, rowHover: HOVER_WASH },
  { id: "done", label: "Done", color: "#3B82F6", row: null, rowHover: HOVER_WASH },
  { id: "idle", label: "Idle", color: "#8e8e93", row: null, rowHover: HOVER_WASH },
];
const GROUP_BY_ID = Object.fromEntries(GROUPS.map((g) => [g.id, g]));

// Custom sidebars can only draw SF Symbols (no image files or cmux's AgentIcons),
// so each agent gets the closest symbol in its brand color.
const KIND_ICON = {
  claude: { symbol: "asterisk", color: "#D97757" },
  codex: { symbol: "hexagon", color: "#10A37F" },
  gemini: { symbol: "sparkle", color: "#4285F4" },
  antigravity: { symbol: "arrow.up.circle", color: "#4285F4" },
  agy: { symbol: "arrow.up.circle", color: "#4285F4" },
  opencode: { symbol: "curlybraces", color: "primary" },
  cursor: { symbol: "cursorarrow", color: "primary" },
  copilot: { symbol: "airplane", color: "primary" },
  amp: { symbol: "bolt", color: "#F34E3F" },
  grok: { symbol: "slash.circle", color: "primary" },
  pi: { symbol: "p.circle", color: "primary" },
  kimi: { symbol: "moon", color: "primary" },
  kiro: { symbol: "k.circle", color: "#9046FF" },
  factory: { symbol: "building.2", color: "primary" },
  qoder: { symbol: "q.circle", color: "primary" },
  rovodev: { symbol: "r.circle", color: "#0C66E4" },
  codebuddy: { symbol: "person.2", color: "primary" },
  hermes: { symbol: "h.circle", color: "primary" },
  ollama: { symbol: "pawprint", color: "primary" },
};
const iconFor = (kind) => {
  const k = String(kind ?? "").toLowerCase().replace(/[^a-z]/g, "");
  return KIND_ICON[k] ?? Object.entries(KIND_ICON).find(([id]) => k.startsWith(id))?.[1];
};

const MAX_AGENT_ROWS = 30;
const MAX_CHILD_ROWS = 6;

// cmux only passes a subagent's description, not its type, so the type travels as a
// description prefix ("explorer: map auth flow"). Known types get a colored chip.
const AGENT_TYPES = {
  explorer: "#0A84FF", explore: "#0A84FF", oracle: "#AF52DE", fixer: "#34C759",
  designer: "#FF2D55", plan: "#FF9F0A", "general-purpose": "#8E8E93", general: "#8E8E93",
  "web-fetch": "#5AC8FA", "claude-code-guide": "#D97757", claude: "#D97757",
};
function splitType(label) {
  const m = /^([a-z][a-z-]{1,24})\s*[:·]\s+(.+)$/i.exec(label);
  const t = m && m[1].toLowerCase();
  return t && AGENT_TYPES[t] ? { type: t, label: m[2] } : { type: null, label };
}

// Subagents (Claude Task/Agent runs, Codex subagents) under their parent agent.
// Shows exactly the children cmux reports as running (finished ones can't be opened).
// No guessing: cmux sometimes leaves a finished Claude background subagent "running"
// (manaflow-ai/cmux#39292), and those stay listed rather than risk hiding a
// long-running background agent that is really still working.
function subagentsOf(a) {
  const kids = (a.children ?? []).filter((c) => c.running);
  kids.sort((x, y) => (x.startedEpoch ?? 0) - (y.startedEpoch ?? 0));
  return kids;
}

// --- helpers --------------------------------------------------------------------
const epoch = () => data.clock()?.epoch ?? 0;

function hash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return h;
}

// Stable per workspace: the workspace's own color if it has one, else a
// palette pick derived from its id.
const badgeColor = (w) => w?.color || BADGES[hash(String(w?.id ?? "")) % BADGES.length];

// cmux reports the same `title` for a custom name and for an auto title (the
// focused terminal's title: "user@host:/tmp", ".../Documents/Workspace/andr...").
// There is no flag for which one it is, so treat a title as automatic when it
// matches a tab title or looks like a prompt / path, and fall back to the
// directory's basename ("android", "tmp"). Anything else is a custom name.
function displayName(w) {
  const title = String(w?.title ?? "").trim();
  const auto =
    !title ||
    (w?.tabs ?? []).some((t) => t.title === title) ||
    /^[\w.-]+@[\w.-]+[: ]/.test(title) ||
    /[\/\\]/.test(title) ||
    title.startsWith("~") ||
    title.startsWith("…") ||
    title.startsWith("...");
  if (!auto) return title;
  const parts = String(w?.directory ?? "").split("/").filter((p) => p.length > 0);
  return parts.length ? parts[parts.length - 1] : title || (w?.directory ? "/" : "untitled");
}

const badgeLetter = (w) => {
  const first = Array.from(displayName(w).replace(/^[^\p{L}\p{N}]+/u, ""))[0];
  return first ? first.toUpperCase() : "·";
};

// Herdr-style compact ages: <1m, 5m, 2h, 3d.
function fmtAge(secs) {
  const s = Math.max(0, Math.floor(secs));
  if (s < 60) return "<1m";
  const m = Math.floor(s / 60);
  if (m < 60) return m + "m";
  const h = Math.floor(m / 60);
  if (h < 24) return h + "h";
  return Math.floor(h / 24) + "d";
}

const oneLine = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

// Claude names the chat in its terminal title ("✳ Fix Tailscale DNS"), like Herdr's
// row titles. Strip the leading status glyph; fall back to the first prompt when the
// title is still generic (Claude's default name, a path, or user@host).
function chatTitle(tab, a, w) {
  const t = oneLine(tab?.title).replace(/^[^\p{L}\p{N}\[("'“]+/u, "").trim();
  const generic =
    !t || /^claude( code)?$/i.test(t) || t.includes("/") || t.startsWith("~") ||
    /^[\w.-]+@[\w.-]+[: ]/.test(t);
  if (!generic) return t;
  const prompt = oneLine(a.title || tab?.latestPrompt || ""); // not w.latestPrompt: that is another tab's message
  return prompt.startsWith("<") ? "" : prompt; // markup (agent reports, pasted blocks) -> agent name
}

// The terminal tab hosting an agent (carries hasUnread / focused).
function tabOf(w, a) {
  return (w.tabs ?? []).find((t) => (a.surfaceId && t.surfaceId === a.surfaceId) || (a.panelId && t.id === a.panelId));
}

function groupOf(w, a) {
  if (a.status === "needs_input") return "needs";
  if (a.status === "working") return "working";
  if (a.status === "idle") return tabOf(w, a)?.hasUnread ? "done" : "idle";
  return null; // ended (or unknown): hidden
}

function selectWorkspace(id) {
  cmux("workspace.select", { workspace_id: id });
}

// surface.focus switches workspace and tab in one step (no select-then-focus flicker).
function focusAgent(e) {
  if (e.surfaceId) cmux("surface.focus", { surface_id: e.surfaceId });
  else cmux("workspace.select", { workspace_id: e.wsId });
}

// --- agent right-click menu + inline rename / close confirm ------------------------
// Acts on the agent's terminal tab. surface.close refuses (confirmation_required) to
// close a tab with a live process unless forced, and cmux never closes a space's last
// tab, so Close asks in the row first and closes the whole space for a lone tab.
const [agentEdit, setAgentEdit] = signal(null);

function tabAct(x, action, extra) {
  cmux("tab.action", { workspace_id: x.wsId, surface_id: x.surfaceId, action, ...(extra ?? {}) });
}

function closeAgent(x) {
  if (x.onlyTab) cmux("workspace.close", { workspace_id: x.wsId });
  else cmux("surface.close", { workspace_id: x.wsId, surface_id: x.surfaceId, force: true });
  setAgentEdit(null);
}

function agentMenu(e) {
  const edit = (mode) => () => e().surfaceId && setAgentEdit({ surfaceId: e().surfaceId, mode });
  return [
    Button("Rename", edit("rename")),
    Button(() => (e()?.pinned ? "Unpin" : "Pin"), () => tabAct(e(), e().pinned ? "unpin" : "pin")),
    Button(() => (e()?.unread ? "Mark as Read" : "Mark as Unread"), () =>
      tabAct(e(), e().unread ? "mark_read" : "mark_unread")),
    Button("Move to New Space", () => tabAct(e(), "move_to_new_workspace")),
    Divider(),
    Button(() => (e()?.onlyTab ? "Close Space" : "Close"), edit("close")).destructive(),
  ];
}

function agentEditRow(e) {
  return HStack({ spacing: 8 }, [
    TextField(() => e().title || e().agentName, {
      placeholder: "Tab name",
      onSubmit: (t) => {
        const title = (t ?? "").trim();
        if (title) tabAct(e(), "rename", { title });
        else tabAct(e(), "clear_name");
        setAgentEdit(null);
      },
      onCancel: () => setAgentEdit(null),
    }).font(12),
  ])
    .paddingHorizontal(8)
    .paddingVertical(5)
    .cornerRadius(8)
    .background(SELECTED_WASH)
    .frame({ maxWidth: "infinity" });
}

function agentCloseRow(e) {
  const pill = (label, color, wash, fn) =>
    Text(label).font(11).weight("medium").color(color)
      .paddingHorizontal(8).paddingVertical(2)
      .cornerRadius(6).background(wash).hoverBackground(HOVER_WASH)
      .cursor("pointer").onTap(fn);
  return HStack({ spacing: 6 }, [
    Text(() => (e().onlyTab ? "Close space " : "Close ") + "“" + (e().title || e().agentName) + "”?")
      .font(12).lineLimit(1).truncation("tail")
      .frame({ maxWidth: "infinity", alignment: "leading" }),
    pill("Cancel", "secondary", "#7f7f7f1f", () => setAgentEdit(null)),
    pill("Close", "white", "#FF3B30", () => closeAgent(e())),
  ])
    .paddingHorizontal(8)
    .paddingVertical(5)
    .cornerRadius(8)
    .background("#FF3B301a")
    .frame({ maxWidth: "infinity" });
}

// --- agents data ------------------------------------------------------------------
// One flat list: group headers + agent rows. The group is part of each row key,
// so a row's template (and its status glyph) is stable for its whole life; an
// agent that changes state simply moves to its new group.
const agentEntries = computed(() => {
  const buckets = { needs: [], working: [], done: [], idle: [] };
  const editing = agentEdit(); // { surfaceId, mode: "rename" | "close" } or null
  for (const w of data.workspaces() ?? []) {
    for (const a of w.agents ?? []) {
      const g = groupOf(w, a);
      if (!g) continue;
      const tab = tabOf(w, a);
      // Editing changes the key, so the row remounts as a text field / confirm strip.
      const mode = editing && a.surfaceId && editing.surfaceId === a.surfaceId ? editing.mode : null;
      buckets[g].push({
        key: "a:" + g + ":" + w.id + ":" + a.id + (mode ? ":" + mode : ""),
        kind: mode ?? "agent",
        pinned: !!tab?.pinned,
        unread: !!tab?.hasUnread,
        onlyTab: (w.tabs ?? []).length <= 1,
        group: g,
        wsId: w.id,
        wsTitle: displayName(w),
        agentName: a.name || a.kind || "agent",
        agentKind: a.kind,
        title: chatTitle(tab, a, w),
        surfaceId: a.surfaceId,
        status: a.status,
        since: a.sinceEpoch,
        last: a.lastActivityAt,
        active: !!(w.selected && tab?.focused),
        children: subagentsOf(a),
        runningChildren: subagentsOf(a).length,
      });
    }
  }
  // Within each group, most recent activity first (cmux lists agents per workspace,
  // so without this the order just follows the Spaces order).
  for (const g of Object.keys(buckets)) buckets[g].sort((x, y) => (y.last ?? 0) - (x.last ?? 0));
  const out = [];
  let budget = MAX_AGENT_ROWS;
  for (const g of GROUPS) {
    const rows = buckets[g.id];
    if (rows.length === 0 || budget <= 0) continue;
    out.push({ key: "h:" + g.id, kind: "header", group: g.id, count: rows.length });
    for (const r of rows.slice(0, budget)) {
      out.push(r);
      const shown = r.children.slice(0, MAX_CHILD_ROWS);
      shown.forEach((c, i) =>
        out.push({
          key: r.key + ":c:" + c.id,
          kind: "child",
          wsId: r.wsId,
          surfaceId: r.surfaceId,
          ...splitType(oneLine(c.label) || "subagent"),
          running: !!c.running,
          started: c.startedEpoch,
          ended: c.endedEpoch,
          last: i === shown.length - 1 && r.children.length <= MAX_CHILD_ROWS,
        })
      );
      if (r.children.length > MAX_CHILD_ROWS)
        out.push({ key: r.key + ":more", kind: "more", count: r.children.length - MAX_CHILD_ROWS, wsId: r.wsId, surfaceId: r.surfaceId });
    }
    budget -= rows.length;
  }
  return out;
});

// --- header (shared by all sections) ----------------------------------------------
function sectionHeader(title, trailing) {
  return HStack({ spacing: 6 }, [
    Text(title).font(11).weight("medium").color("tertiary"),
    Spacer(),
    ...(trailing ? [trailing] : []),
  ]).paddingHorizontal(10).paddingTop(4).paddingBottom(2);
}

const addButton = Image("plus")
  .font(11).weight("medium").color("secondary")
  .padding(4)
  .cornerRadius(6)
  .hoverBackground("#7f7f7f33")
  .cursor("pointer")
  .onTap(() => cmux("workspace.create", {}));

// --- workspace rows ----------------------------------------------------------------
// The ⌘-digit that selects this workspace, mirroring cmux's WorkspaceShortcutMapper:
// ⌘1–⌘8 by position, ⌘9 always the last workspace. Always shown, faintly: custom
// sidebars can't see whether ⌘ is held yet (manaflow-ai/cmux#41741).
function shortcutHint(w) {
  const all = data.workspaces() ?? [];
  const i = all.findIndex((x) => x.id === w?.id);
  if (i < 0) return "";
  for (let d = 1; d <= 9; d++) {
    const target = d === 9 ? all.length - 1 : d - 1;
    if (target === i && target < all.length) return "⌘" + d;
  }
  return "";
}

// --- workspace right-click menu + inline rename (ported from cmux's Workspaces template) ---
// Double-click a row or choose Rename to edit in place. Editing changes the row's key,
// so the list remounts it as a text field; Return renames, Escape cancels, and an
// empty name clears the custom name (cmux falls back to its automatic title).
const [editingId, setEditingId] = signal(null);

function workspaceMenu(w) {
  const act = (action) => () => cmux("workspace.action", { action, workspace_id: w().id });
  return [
    Button("Rename", () => setEditingId(w().id)),
    Button(() => (w()?.pinned ? "Unpin" : "Pin"), () =>
      cmux("workspace.action", { action: w()?.pinned ? "unpin" : "pin", workspace_id: w().id })),
    Button(() => (w()?.unread > 0 ? "Mark as Read" : "Mark as Unread"), () =>
      cmux("workspace.action", { action: w()?.unread > 0 ? "mark_read" : "mark_unread", workspace_id: w().id })),
    Divider(),
    Menu("Move", [
      Button("Move Up", act("move_up")),
      Button("Move Down", act("move_down")),
      Button("Move to Top", act("move_top")),
    ]),
    Divider(),
    Button("Close Others", act("close_others")).destructive(),
    Button("Close", () => cmux("workspace.close", { workspace_id: w().id })).destructive(),
  ];
}

function workspaceEditRow(w) {
  return HStack({ spacing: 8 }, [
    TextField(() => displayName(w()), {
      placeholder: "Space name",
      onSubmit: (t) => {
        const title = (t ?? "").trim();
        if (title) cmux("workspace.action", { action: "rename", workspace_id: w().id, title });
        else cmux("workspace.action", { action: "clear_name", workspace_id: w().id });
        setEditingId(null);
      },
      onCancel: () => setEditingId(null),
    }).font(13),
  ])
    .paddingHorizontal(8)
    .paddingVertical(5)
    .cornerRadius(8)
    .background(SELECTED_WASH)
    .frame({ maxWidth: "infinity" });
}

function workspaceRow(w) {
  const selected = () => !!w()?.selected;
  return HStack({ spacing: 8 }, [
    // Badge: a sized rounded-square SHAPE with the letter centered on top. A
    // background on the Text itself only hugs the glyph (renders as a sliver).
    ZStack({}, [
      RoundedRectangle({ cornerRadius: 5 })
        .fill(() => badgeColor(w()))
        .frame({ width: 18, height: 18 }),
      Text(() => badgeLetter(w())).font(10).weight("bold").color("white"),
    ]).frame({ width: 18, height: 18 }),
    Text(() => displayName(w()))
      .font(13).lineLimit(1).truncation("tail")
      .layoutPriority(2)
      .color(() => (selected() ? "primary" : "secondary")),
    Spacer({ minLength: 4 }),
    // Dirty working tree: a small amber dot ahead of the branch name.
    // (cmux reports branch + dirty only, not ahead/behind counts.)
    Circle({ size: 5 }).fill(() => (w()?.branch && w()?.dirty ? "#D9962B" : "clear")),
    Text(() => w()?.branch ?? "")
      .font(10).color("tertiary").lineLimit(1).truncation("middle")
      .frame({ maxWidth: 84 }),
    Text(() => shortcutHint(w()))
      .font(10).color("quaternary").monospaced().lineLimit(1),
  ])
    .paddingHorizontal(8)
    .paddingVertical(5)
    .cornerRadius(8)
    .background(() => (selected() ? SELECTED_WASH : null))
    .hoverBackground(() => (selected() ? SELECTED_WASH : HOVER_WASH))
    .frame({ maxWidth: "infinity" })
    .onTap(() => selectWorkspace(w()?.id))
    .onDoubleTap(() => setEditingId(w()?.id))
    .contextMenu(workspaceMenu(w));
}

// --- agent rows --------------------------------------------------------------------
function statusGlyph(group) {
  let glyph;
  if (group === "needs") {
    glyph = Image("exclamationmark.circle.fill").font(12).color(GROUP_BY_ID.needs.color);
  } else if (group === "working") {
    glyph = Image("circle.dashed").font(11).weight("semibold").color(GROUP_BY_ID.working.color).rotation(() => epoch() * 90);
  } else if (group === "done") {
    glyph = Circle({ size: 7 }).fill(GROUP_BY_ID.done.color);
  } else {
    glyph = Circle({ size: 7 }).fill("clear").stroke("#8e8e9399").strokeWidth(1.2);
  }
  return ZStack({}, [glyph]).frame({ width: 14, height: 14 });
}

function agentRow(e) {
  const entry = e(); // group, kind, and key are stable per row template
  const g = GROUP_BY_ID[entry.group];
  const icon = iconFor(entry.agentKind) ?? { symbol: "terminal", color: "secondary" };
  const idle = entry.group === "idle";
  return HStack({ spacing: 7 }, [
    ZStack({}, [Image(icon.symbol).font(11).color(icon.color).opacity(idle ? 0.55 : 1)])
      .frame({ width: 16, height: 16 }),
    // Two lines so the chat name gets the full row width: chat name, then workspace.
    VStack({ alignment: "leading", spacing: 1 }, [
      Text(() => e().title || e().agentName)
        .font(12).weight(entry.group === "needs" ? "semibold" : "medium")
        .lineLimit(1).truncation("tail")
        .color(idle ? "secondary" : "primary"),
      Text(() => {
        const x = e();
        const n = x.runningChildren;
        return n ? x.wsTitle + " · " + n + (n === 1 ? " subagent" : " subagents") : x.wsTitle;
      })
        .font(10.5).lineLimit(1).truncation("tail")
        .color("tertiary"),
    ]).frame({ maxWidth: "infinity", alignment: "leading" }),
    Text(() => {
      const x = e();
      const live = x.status === "working" || x.status === "needs_input";
      const t = live ? x.since ?? x.last : x.last;
      return t ? fmtAge(epoch() - t) : "";
    })
      .font(10).color("tertiary").lineLimit(1).fixedSize(),
    statusGlyph(entry.group),
  ])
    .paddingHorizontal(8)
    .paddingVertical(5)
    .cornerRadius(8)
    .background(() => (e().active ? SELECTED_WASH : g.row))
    .hoverBackground(() => (e().active ? SELECTED_WASH : g.rowHover))
    .frame({ maxWidth: "infinity" })
    .onTap(() => focusAgent(e()))
    .onDoubleTap(() => e().surfaceId && setAgentEdit({ surfaceId: e().surfaceId, mode: "rename" }))
    .contextMenu(agentMenu(e));
}

// Indented tree row for one subagent: connector, label, elapsed, state glyph.
function childRow(e) {
  return HStack({ spacing: 6 }, [
    Text(() => (e().last ? "└" : "├")).font(11).color("quaternary").monospaced()
      .frame({ width: 10 }),
    ...(e().type
      ? [Text(e().type)
          .font(9).weight("semibold").color(AGENT_TYPES[e().type])
          .paddingHorizontal(4).paddingVertical(1)
          .background(AGENT_TYPES[e().type] + "22").cornerRadius(4)
          .lineLimit(1).fixedSize()]
      : []),
    Text(() => e().label)
      .font(11).lineLimit(1).truncation("tail")
      .color(() => (e().running ? "secondary" : "tertiary")),
    Spacer({ minLength: 4 }),
    Text(() => {
      const x = e();
      const end = x.running ? epoch() : x.ended ?? epoch();
      return x.started ? fmtAge(end - x.started) : "";
    }).font(10).color("tertiary").lineLimit(1).fixedSize(),
    ZStack({}, [
      Image(() => (e().running ? "circle.dashed" : "checkmark"))
        .font(9).weight("semibold")
        .color(() => (e().running ? GROUP_BY_ID.working.color : "tertiary"))
        .rotation(() => (e().running ? epoch() * 90 : 0)),
    ]).frame({ width: 14, height: 14 }),
  ])
    .paddingLeading(22).paddingTrailing(8).paddingVertical(2)
    .cornerRadius(6)
    .hoverBackground(HOVER_WASH)
    .frame({ maxWidth: "infinity" })
    .onTap(() => focusAgent(e()));
}

function moreRow(e) {
  return Text(() => "└ +" + e().count + " more")
    .font(10).color("tertiary")
    .paddingLeading(22).paddingVertical(1)
    .frame({ maxWidth: "infinity", alignment: "leading" })
    .onTap(() => focusAgent(e()));
}

function groupHeader(e) {
  const g = GROUP_BY_ID[e().group];
  return HStack({ spacing: 5 }, [
    Text(g.label).font(10).weight("semibold").color(g.color),
    Text(() => String(e().count)).font(10).color("tertiary"),
    Spacer(),
  ]).paddingHorizontal(10).paddingTop(8).paddingBottom(1);
}

// --- upcoming ------------------------------------------------------------------------
// Sidebars can't read files, so skills/upcoming/upcoming.py rewrites the next line in the
// INSTALLED copy, sorted by date. It stays empty in the repo: the tasks are private.
const UPCOMING = []; // upcoming:data

const isoDay = (d) =>
  d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const today = computed(() => isoDay(new Date(epoch() * 1000)));

// "2027-03-01" -> "Mon 1 Mar"
function fmtDay(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(y, m - 1, d).getDay()];
  return weekday + " " + d + " " + ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1];
}

// A task can carry the Claude session it came from. Go to that session's tab if it is
// open, else resume it in a new tab.
function openTaskSession(t) {
  for (const w of data.workspaces() ?? [])
    for (const a of w.agents ?? [])
      if (a.status !== "ended" && a.surfaceId && a.id === t.session)
        return focusAgent({ surfaceId: a.surfaceId, wsId: w.id });
  cmux("surface.create", {
    workspace_id: data.selectedId(),
    working_directory: t.dir,
    initial_input: "claude --resume " + t.session + "\r",
    focus: true,
  });
}

const [openTask, setOpenTask] = signal(null); // id of the task showing its description

function upcomingRow(t) {
  // Orange on the day, red when late.
  const due = (later) => () => (t.date < today() ? "#FF3B30" : t.date === today() ? "#FF9F0A" : later);
  const main = HStack({ spacing: 7 }, [
    ZStack({}, [Circle({ size: 7 }).fill("clear").stroke(due("#8e8e9399")).strokeWidth(1.2)])
      .frame({ width: 14, height: 14 }),
    Text(fmtDay(t.date)).font(11).color(due("tertiary")).lineLimit(1)
      .frame({ minWidth: 70, maxWidth: 70, alignment: "leading" }),
    Text(t.title).font(12).color(due("secondary")).lineLimit(3).truncation("tail")
      .frame({ maxWidth: "infinity", alignment: "leading" }),
  ]).frame({ maxWidth: "infinity" });
  if (t.session) main.cursor("pointer").onTap(() => openTaskSession(t));
  const isOpen = () => openTask() === t.id;
  const row = VStack({ alignment: "leading", spacing: 2 }, [
    HStack({ spacing: 4 }, [
      main,
      ...(t.description
        ? [Image("chevron.right").font(9).weight("semibold").color("tertiary")
            .rotation(() => (isOpen() ? 90 : 0))
            .padding(4).cornerRadius(6).hoverBackground("#7f7f7f33").cursor("pointer")
            .onTap(() => setOpenTask(isOpen() ? null : t.id))]
        : []),
    ]),
    ForEach({ items: () => (isOpen() ? [t] : []), key: (x) => String(x.id) }, () =>
      Text(t.description).font(11).color("tertiary").paddingLeading(21)
        .frame({ maxWidth: "infinity", alignment: "leading" })),
  ]).paddingHorizontal(8).paddingVertical(3).cornerRadius(8).frame({ maxWidth: "infinity" });
  return t.session || t.description ? row.hoverBackground(HOVER_WASH) : row;
}

// --- root ---------------------------------------------------------------------------
sidebar(() =>
  VStack({ spacing: 2 }, [
    sectionHeader("Spaces", addButton),
    Reorderable(
      {
        items: () => (editingId(), data.workspaces() ?? []),
        key: (w) => w.id + (editingId() === w.id ? ":edit" : ""),
        spacing: 2,
        // `index` is the final zero-based position, which is what
        // workspace.reorder expects.
        onMove: (id, index) => cmux("workspace.reorder", { workspace_id: String(id).replace(/:edit$/, ""), index }),
      },
      (w) => (editingId() === w()?.id ? workspaceEditRow(w) : workspaceRow(w))
    ),

    Spacer({ minLength: 20 }),

    sectionHeader("Agents"),
    ForEach(
      { items: agentEntries, key: (x) => x.key },
      (e) => {
        const k = e().kind;
        return k === "header" ? groupHeader(e) : k === "child" ? childRow(e) : k === "more" ? moreRow(e)
          : k === "rename" ? agentEditRow(e) : k === "close" ? agentCloseRow(e) : agentRow(e);
      }
    ),
    Text(() => (agentEntries().length === 0 ? "No agents running" : ""))
      .font(11).color("tertiary").paddingHorizontal(10).paddingVertical(2),

    ...(UPCOMING.length ? [Spacer({ minLength: 20 }), sectionHeader("Upcoming"), ...UPCOMING.map(upcomingRow)] : []),
  ]).paddingHorizontal(6).paddingVertical(4),
  { surface: "glass" }
)
