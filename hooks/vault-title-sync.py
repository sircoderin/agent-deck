"""Mirror Claude Code's auto-generated session name into a `custom-title` line.

cmux Vault (and anything else that only reads `/rename` names) labels a Claude
session with its `custom-title`, else its first prompt; it ignores Claude's own
`ai-title`. This copies the latest ai-title into a custom-title line, the same
line `/rename` writes, so Vault shows Claude's name.

It never overrides a name the user chose: if the latest custom-title is not one of
the session's ai-titles, the user renamed it, and the session is left alone.

Hook use (Stop): reads the hook JSON on stdin (transcript_path, session_id).
Backfill: python3 -I vault-title-sync.py --all [--dry-run]
Always exits 0 and prints nothing in hook mode, so it can never block a turn.
"""
import glob
import json
import os
import sys


def titles(path):
    ai_all, ai_last, custom_last = set(), None, None
    with open(path, encoding="utf-8", errors="replace") as fh:
        for line in fh:
            if '"ai-title"' not in line and '"custom-title"' not in line:
                continue
            try:
                o = json.loads(line)
            except ValueError:
                continue
            if o.get("type") == "ai-title" and o.get("aiTitle"):
                ai_last = o["aiTitle"]
                ai_all.add(ai_last)
            elif o.get("type") == "custom-title":
                custom_last = o.get("customTitle")
    return ai_all, ai_last, custom_last


def sync(path, session_id=None, dry=False):
    if not path or not os.path.isfile(path):
        return None
    ai_all, ai_last, custom_last = titles(path)
    if not ai_last or custom_last == ai_last:
        return None
    if custom_last and custom_last not in ai_all:
        return None  # user's own /rename: keep it
    sid = session_id or os.path.basename(path)[: -len(".jsonl")]
    if dry:
        return ai_last
    with open(path, "rb") as fh:
        fh.seek(0, os.SEEK_END)
        needs_nl = False
        if fh.tell():
            fh.seek(-1, os.SEEK_END)
            needs_nl = fh.read(1) != b"\n"
    line = json.dumps({"type": "custom-title", "customTitle": ai_last, "sessionId": sid},
                      ensure_ascii=False, separators=(",", ":"))
    with open(path, "a", encoding="utf-8") as fh:
        fh.write(("\n" if needs_nl else "") + line + "\n")
    return ai_last


def main():
    if "--all" in sys.argv:
        dry = "--dry-run" in sys.argv
        n = 0
        for path in glob.glob(os.path.expanduser("~/.claude/projects/*/*.jsonl")):
            t = sync(path, dry=dry)
            if t:
                n += 1
                print(("would title " if dry else "titled ") + os.path.basename(path)[:8], "->", t)
        print(n, "sessions", "to update" if dry else "updated")
        return
    try:
        data = json.load(sys.stdin)
        sync(data.get("transcript_path"), data.get("session_id"))
    except Exception:
        pass


if __name__ == "__main__":
    main()
