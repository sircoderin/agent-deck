#!/usr/bin/env python3
"""Dated tasks for the Upcoming section of the herdr-style cmux sidebar.

Tasks live in ~/.config/cmux/upcoming.json. Sidebars can't read files, so every
change also rewrites the marked data line in the installed sidebar.
"""
import argparse
import calendar
import json
import os
import re
import sys
from datetime import date
from pathlib import Path

CMUX = Path.home() / ".config" / "cmux"
DATA = CMUX / "upcoming.json"
SIDEBAR = CMUX / "sidebars" / "herdr-style.js"
SESSIONS = Path.home() / ".claude" / "projects"
DATA_LINE = re.compile(r"^const UPCOMING = .*; // upcoming:data$", re.M)


def load():
    if not DATA.exists():
        return []
    try:
        return json.loads(DATA.read_text(encoding="utf-8"))
    except ValueError as e:
        sys.exit(f"{DATA} is not valid JSON, nothing changed: {e}")


def write(path, text):
    # The temp file stays out of sidebars/, where cmux treats files as sidebars.
    tmp = CMUX / f".{path.name}.tmp"
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)


def save(tasks):
    tasks.sort(key=lambda t: t["date"])
    if SIDEBAR.is_symlink():
        sys.exit(f"{SIDEBAR} is a symlink, nothing changed: tasks could end up in the public repo.")
    if not SIDEBAR.exists():
        sys.exit(f"{SIDEBAR} is missing, nothing changed: run install.sh first.")
    # json.dumps escapes everything outside ASCII, so the result is one safe line of JS.
    line = f"const UPCOMING = {json.dumps(tasks)}; // upcoming:data"
    js, found = DATA_LINE.subn(lambda _: line, SIDEBAR.read_text(encoding="utf-8"), count=1)
    if not found:
        sys.exit(f"{SIDEBAR} has no Upcoming section, nothing changed: run install.sh first.")
    write(DATA, json.dumps(tasks, indent=2, ensure_ascii=False) + "\n")
    write(SIDEBAR, js)  # cmux reloads it by itself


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


def show(tasks):
    for t in tasks:
        print(f"{t['id']}  {t['date']}  {t['title']}{'  (monthly)' if 'day' in t else ''}")
        if "description" in t:
            print(f"     {t['description']}")
    if not tasks:
        print("No upcoming tasks.")


def main():
    parser = argparse.ArgumentParser(description="Dated tasks in the cmux sidebar.")
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("list")
    sub.add_parser("sync", help="copy the tasks into the installed sidebar again")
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
        p.add_argument("--description", help="details, hidden until opened in the sidebar")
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
    show(tasks)


if __name__ == "__main__":
    main()
