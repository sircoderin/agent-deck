// Badges the top-bar calendar icon: a clock when a task is due today, an
// exclamation mark when one is late. Bar icons can't be colored. Background scripts can't load other
// files, so the read command and the date helper repeat logic.js (a test checks
// the command matches: muxy remembers the permission per exact command).

const READ_COMMAND = 'python3 "$HOME/.claude/skills/upcoming/upcoming.py" list --json';

function localDay(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function badgeIcon(tasks, today) {
  if (tasks.some((t) => t.date < today)) return "calendar.badge.exclamationmark";
  if (tasks.some((t) => t.date === today)) return "calendar.badge.clock";
  return "calendar";
}

function msUntilMidnight(now) {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return next - now;
}

function main() {
  let tasks = [];
  // muxy may start this script before it has connected to its server. Then the
  // first read fails with "server is disconnected"; retry it once, on the next
  // tab focus. Never retry other failures: a denied read would ask again.
  let retryOnFocus = false;

  const keep = (value) => {
    tasks = value;
    try {
      muxy.storage.set("tasks", tasks);
    } catch (error) {
      console.error("upcoming: could not save a copy", String(error));
    }
  };

  const read = () => {
    try {
      const result = muxy.exec({ shell: READ_COMMAND });
      const value = result.exitCode === 0 ? JSON.parse(result.stdout) : null;
      if (Array.isArray(value)) keep(value);
      else console.error("upcoming: read failed", result.exitCode, result.stderr);
      return "done";
    } catch (error) {
      console.error("upcoming: read failed", String(error));
      return String(error && error.message).includes("disconnected") ? "disconnected" : "failed";
    }
  };

  const update = () => {
    muxy.topbar.set({ id: "due", icon: badgeIcon(tasks, localDay(new Date())) });
  };

  const armMidnight = () =>
    setTimeout(() => {
      update();
      armMidnight();
    }, msUntilMidnight(new Date()));

  muxy.events.subscribe("command.refresh", () => {
    read();
    update();
  });
  muxy.events.subscribe("extension.tasks", (payload) => {
    try {
      const value = JSON.parse(payload.json);
      if (Array.isArray(value)) keep(value);
    } catch {}
    update();
  });
  muxy.events.subscribe("tab.focused", () => {
    if (retryOnFocus) {
      retryOnFocus = false;
      read();
    }
    update();
  });
  muxy.events.subscribe("project.switched", update);

  retryOnFocus = read() === "disconnected";
  update();
  armMidnight();
}

if (typeof muxy === "undefined") {
  module.exports = { badgeIcon, msUntilMidnight };
} else {
  main();
}
