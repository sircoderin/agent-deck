// The Upcoming popup. logic.js is loaded first and provides the helpers.

async function startPopover(muxy, root) {
  let tasks = [];
  let failed = false;
  let notice = "";
  const open = new Set();

  const render = () => {
    const body = failed && !tasks.length
      ? `<div class="error">Couldn't read your Upcoming list. See this extension's Logs in Settings → Extensions.</div>`
      : renderList(tasks, localDay(new Date()), open);
    root.innerHTML = (notice ? `<div class="error">${notice}</div>` : "") + body;
    const height = Math.min(Math.max(root.scrollHeight + 44, 80), 600);
    if (muxy.popover && muxy.popover.resize) muxy.popover.resize(340, height);
  };

  const load = async () => {
    try {
      const result = await muxy.exec({ shell: READ_COMMAND });
      const parsed = result.exitCode === 0 ? parseTasks(result.stdout) : null;
      failed = !parsed;
      if (parsed) {
        tasks = parsed;
        muxy.events.emit("extension.tasks", { json: JSON.stringify(tasks) });
      } else {
        console.error("upcoming: read failed", result.exitCode, result.stderr);
      }
    } catch (error) {
      failed = true;
      console.error("upcoming: read failed", String(error));
    }
    render();
  };

  root.addEventListener("click", async (event) => {
    const toggle = event.target.closest("[data-toggle]");
    if (toggle) {
      const id = Number(toggle.dataset.toggle);
      if (open.has(id)) open.delete(id);
      else open.add(id);
      render();
      return;
    }
    const row = event.target.closest("[data-open]");
    const task = row && tasks.find((t) => t.id === Number(row.dataset.open));
    if (!task) return;
    try {
      if (await openSession(muxy, task)) {
        await muxy.popover.close();
        return;
      }
    } catch (error) {
      console.error("upcoming: open failed", String(error));
    }
    notice = "Couldn't open that session. See this extension's Logs in Settings → Extensions.";
    render();
  });

  await load();
}

if (typeof document !== "undefined") startPopover(muxy, document.getElementById("root"));
