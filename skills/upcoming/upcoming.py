#!/usr/bin/env python3
"""Dated tasks for the Upcoming list.

Tasks live in ~/.config/agent-deck/upcoming.json. Apps read them with `list --json`.
After each change, a running muxy is told to refresh its Upcoming extension.
"""
import argparse
import calendar
import json
import os
import re
import shutil
import subprocess
import sys
from datetime import date
from pathlib import Path

HOME = Path.home()
DATA = HOME / ".config" / "agent-deck" / "upcoming.json"
OLD_DATA = HOME / ".config" / "cmux" / "upcoming.json"
SESSIONS = HOME / ".claude" / "projects"


def load():
    if not DATA.exists() and OLD_DATA.exists():
        DATA.parent.mkdir(parents=True, exist_ok=True)
        os.replace(OLD_DATA, DATA)
    if not DATA.exists():
        return []
    try:
        return json.loads(DATA.read_text(encoding="utf-8"))
    except ValueError as e:
        sys.exit(f"{DATA} is not valid JSON, nothing changed: {e}")


def save(tasks):
    tasks.sort(key=lambda t: t["date"])
    DATA.parent.mkdir(parents=True, exist_ok=True)
    tmp = DATA.with_name(f".{DATA.name}.tmp")
    tmp.write_text(json.dumps(tasks, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    os.replace(tmp, DATA)
    notify_muxy()


def muxy_running():
    forced = os.environ.get("UPCOMING_MUXY_RUNNING")
    if forced is not None:
        return forced == "1"
    try:
        out = subprocess.run(["ps", "-axo", "comm="], capture_output=True, text=True, timeout=5).stdout
    except (OSError, subprocess.TimeoutExpired):
        return False
    return any(os.path.basename(line.strip()) == "muxy-app" for line in out.splitlines())


def notify_muxy():
    """Ask a running muxy to refresh its Upcoming extension. The CLI starts muxy when it isn't running, so check first."""
    if not muxy_running():
        return
    muxy = os.environ.get("UPCOMING_MUXY") or shutil.which("muxy") or str(HOME / ".local" / "bin" / "muxy")
    try:
        subprocess.run([muxy, "extension", "run", "upcoming", "refresh"], capture_output=True, timeout=5)
    except (OSError, subprocess.TimeoutExpired):
        pass


def session_link(session):
    """The session and the folder `claude --resume` has to run in, or {} if it isn't saved here."""
    if not re.fullmatch(r"[0-9a-f-]{36}", session):
        return {}
    for path in SESSIONS.glob(f"*/{session}.jsonl"):
        with open(path, encoding="utf-8") as lines:
            for line in lines:
                cwd = json.loads(line).get("cwd")
                if cwd:
                    return {"session": session, "dir": cwd}
    return {}


def next_month(task):
    d = date.fromisoformat(task["date"])
    while True:
        year, month = (d.year + 1, 1) if d.month == 12 else (d.year, d.month + 1)
        d = date(year, month, min(task["day"], calendar.monthrange(year, month)[1]))
        if d > date.today():
            return d.isoformat()


def chat_name(session):
    """The chat's latest name, as Claude shows it in the terminal title: the one the
    user set, else Claude's automatic one. None if it has none or isn't saved here."""
    if not re.fullmatch(r"[0-9a-f-]{36}", session or ""):
        return None
    custom = auto = None
    for path in SESSIONS.glob(f"*/{session}.jsonl"):
        with open(path, encoding="utf-8") as lines:
            for line in lines:
                if '-title"' not in line:
                    continue
                try:
                    o = json.loads(line)
                except ValueError:
                    continue
                if o.get("type") == "custom-title" and o.get("customTitle"):
                    custom = o["customTitle"]
                elif o.get("type") == "ai-title" and o.get("aiTitle"):
                    auto = o["aiTitle"]
    return custom or auto


def show(tasks, as_json=False):
    if as_json:
        out = []
        for t in tasks:
            name = chat_name(t.get("session"))
            out.append({**t, "name": name} if name else t)
        print(json.dumps(out))
        return
    for t in tasks:
        print(f"{t['id']}  {t['date']}  {t['title']}{'  (monthly)' if 'day' in t else ''}")
        if "description" in t:
            print(f"     {t['description']}")
    if not tasks:
        print("No upcoming tasks.")


def main():
    parser = argparse.ArgumentParser(description="Dated tasks in your Upcoming list.")
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("list").add_argument("--json", action="store_true", help="print the tasks as JSON")
    add = sub.add_parser("add")
    add.add_argument("date", type=date.fromisoformat, help="YYYY-MM-DD")
    add.add_argument("title")
    add.add_argument("--monthly", action="store_true")
    for name in ("rm", "done", "link", "edit"):
        sub.add_parser(name).add_argument("id", type=int)
    sub.choices["link"].add_argument("session", help="Claude session id to open on click, or none")
    edit = sub.choices["edit"]
    edit.add_argument("--date", type=date.fromisoformat, help="YYYY-MM-DD")
    edit.add_argument("--title")
    for p in (add, edit):
        p.add_argument("--description", help="details, hidden until the task is opened")
    args = parser.parse_args()

    tasks = load()
    if args.cmd == "add":
        task = {"id": max((t["id"] for t in tasks), default=0) + 1, "date": args.date.isoformat(), "title": args.title}
        if args.monthly:
            task["day"] = args.date.day
        if args.description:
            task["description"] = args.description
        task.update(session_link(os.environ.get("CLAUDE_CODE_SESSION_ID", "")))
        tasks.append(task)
    elif args.cmd in ("rm", "done", "link", "edit"):
        task = next((t for t in tasks if t["id"] == args.id), None)
        if not task:
            sys.exit(f"No task with id {args.id}.")
        if args.cmd == "link":
            link = session_link(args.session)
            if not link and args.session != "none":
                sys.exit(f"No saved Claude session {args.session}.")
            task.pop("session", None)
            task.pop("dir", None)
            task.update(link)
        elif args.cmd == "edit":
            if args.date:
                task["date"] = args.date.isoformat()
                if "day" in task:
                    task["day"] = args.date.day
            if args.title:
                task["title"] = args.title
            if args.description is not None:
                task["description"] = args.description
            if not task.get("description"):
                task.pop("description", None)
        elif args.cmd == "done" and "day" in task:
            task["date"] = next_month(task)
        else:
            tasks.remove(task)
    if args.cmd != "list":
        save(tasks)
    show(tasks, as_json=args.cmd == "list" and args.json)


if __name__ == "__main__":
    main()
