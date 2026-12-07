import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
from datetime import date, timedelta
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent.parent / "skills" / "upcoming" / "upcoming.py"


class UpcomingTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        self.data = self.home / ".config/agent-deck/upcoming.json"
        self.env = {"UPCOMING_MUXY_RUNNING": "0"}

    def run_cli(self, *args, ok=True, session=""):
        env = {**os.environ, "HOME": str(self.home), "CLAUDE_CODE_SESSION_ID": session, **self.env}
        r = subprocess.run([sys.executable, str(SCRIPT), *args], env=env, capture_output=True, text=True)
        self.assertEqual(r.returncode == 0, ok, r.stdout + r.stderr)
        return r.stdout + r.stderr

    def tasks(self):
        return json.loads(self.data.read_text())

    def listed(self):
        return json.loads(self.run_cli("list", "--json"))

    def fake_muxy(self, body='echo "$@" >> "$(dirname "$0")/calls"'):
        fake = self.home / "fake-muxy"
        fake.write_text("#!/bin/sh\n" + body + "\n")
        fake.chmod(0o755)
        self.env["UPCOMING_MUXY"] = str(fake)
        return self.home / "calls"

    def test_add_sorts_by_date(self):
        self.run_cli("add", "2099-02-01", "Second")
        self.run_cli("add", "2099-01-01", "First")
        self.assertEqual([t["title"] for t in self.tasks()], ["First", "Second"])

    def test_list_shows_ids(self):
        self.run_cli("add", "2099-01-01", "Water plants")
        out = self.run_cli("list")
        self.assertIn("2099-01-01", out)
        self.assertIn("Water plants", out)
        self.assertTrue(out.startswith(str(self.tasks()[0]["id"])))

    def test_rm_and_done_remove_a_plain_task(self):
        self.run_cli("add", "2099-01-01", "A")
        self.run_cli("add", "2099-01-02", "B")
        a, b = self.tasks()
        self.run_cli("rm", str(a["id"]))
        self.run_cli("done", str(b["id"]))
        self.assertEqual(self.tasks(), [])

    def test_unknown_id_and_bad_date_fail(self):
        self.run_cli("rm", "42", ok=False)
        self.run_cli("add", "7 Dec", "Nope", ok=False)
        self.assertFalse(self.data.exists())

    def test_monthly_returns_to_the_31st(self):
        self.run_cli("add", "2099-01-31", "Backup", "--monthly")
        task_id = str(self.tasks()[0]["id"])
        self.run_cli("done", task_id)
        self.assertEqual(self.tasks()[0]["date"], "2099-02-28")
        self.run_cli("done", task_id)
        self.assertEqual(self.tasks()[0]["date"], "2099-03-31")

    def test_monthly_done_late_moves_past_today(self):
        self.run_cli("add", "2020-01-01", "Backup", "--monthly")
        self.run_cli("done", str(self.tasks()[0]["id"]))
        new = date.fromisoformat(self.tasks()[0]["date"])
        self.assertEqual(new.day, 1)
        self.assertGreater(new, date.today())
        self.assertLessEqual(new, date.today() + timedelta(days=31))

    def test_awkward_titles_survive(self):
        title = 'Say "hi" \\1 \\n ștampilă   // upcoming:data'
        self.run_cli("add", "2099-01-01", title)
        self.assertEqual(self.listed()[0]["title"], title)

    def test_broken_data_file_is_left_alone(self):
        self.data.parent.mkdir(parents=True)
        self.data.write_text("[oops")
        self.run_cli("add", "2099-01-01", "A", ok=False)
        self.assertEqual(self.data.read_text(), "[oops")

    def make_session(self, session):
        folder = self.home / ".claude/projects/-work-demo"
        folder.mkdir(parents=True, exist_ok=True)
        (folder / f"{session}.jsonl").write_text('{"type":"summary"}\n{"cwd":"/work/demo"}\n{"cwd":"/work/demo/sub"}\n')

    def test_add_remembers_the_session_it_came_from(self):
        session = "11111111-2222-3333-4444-555555555555"
        self.make_session(session)
        self.run_cli("add", "2099-01-01", "A", session=session)
        t = self.listed()[0]
        self.assertEqual((t["session"], t["dir"]), (session, "/work/demo"))

    def test_add_without_a_saved_session(self):
        self.run_cli("add", "2099-01-01", "A", session="11111111-2222-3333-4444-555555555555")
        self.assertNotIn("session", self.tasks()[0])

    def test_link_and_unlink(self):
        session = "11111111-2222-3333-4444-555555555555"
        self.make_session(session)
        self.run_cli("add", "2099-01-01", "A")
        self.run_cli("link", "1", session)
        self.assertEqual(self.tasks()[0]["dir"], "/work/demo")
        self.run_cli("link", "1", "*", ok=False)
        self.run_cli("link", "1", "$(touch x)", ok=False)
        self.assertEqual(self.tasks()[0]["session"], session)
        self.run_cli("link", "1", "none")
        self.assertNotIn("session", self.tasks()[0])

    def test_description(self):
        self.run_cli("add", "2099-01-01", "A", "--description", "Long details")
        self.assertEqual(self.listed()[0]["description"], "Long details")
        self.assertIn("Long details", self.run_cli("list"))
        self.run_cli("edit", "1", "--description", "")
        self.assertNotIn("description", self.tasks()[0])

    def test_edit_keeps_everything_else(self):
        session = "11111111-2222-3333-4444-555555555555"
        self.make_session(session)
        self.run_cli("add", "2099-01-31", "A", "--monthly", session=session)
        self.run_cli("edit", "1", "--title", "B", "--date", "2099-03-05")
        t = self.tasks()[0]
        self.assertEqual((t["id"], t["title"], t["date"], t["day"], t["session"]), (1, "B", "2099-03-05", 5, session))

    def test_works_without_any_cmux_files(self):
        self.run_cli("add", "2099-01-01", "A")
        self.assertEqual(len(self.tasks()), 1)
        self.assertFalse((self.home / ".config/cmux").exists())

    def test_old_cmux_file_moves_once(self):
        old = self.home / ".config/cmux/upcoming.json"
        old.parent.mkdir(parents=True)
        content = '[{"id": 1, "date": "2099-01-01", "title": "Kept"}]\n'
        old.write_text(content)
        self.assertIn("Kept", self.run_cli("list"))
        self.assertEqual(self.data.read_text(), content)
        self.assertFalse(old.exists())

    def test_list_json_prints_only_the_tasks(self):
        self.run_cli("add", "2099-02-01", "B")
        self.run_cli("add", "2099-01-01", "A")
        self.assertEqual(self.listed(), self.tasks())

    def test_list_json_adds_the_chat_name_without_saving_it(self):
        session = "11111111-2222-3333-4444-555555555555"
        self.make_session(session)
        path = self.home / f".claude/projects/-work-demo/{session}.jsonl"
        lines = [
            {"type": "ai-title", "aiTitle": "Auto one"},
            {"type": "custom-title", "customTitle": "Mine"},
            {"type": "ai-title", "aiTitle": "Auto two"},
            {"type": "custom-title", "customTitle": "Mine renamed"},
        ]
        with open(path, "a") as f:
            f.write("".join(json.dumps(x) + "\n" for x in lines))
        self.run_cli("add", "2099-01-01", "A", session=session)
        self.assertEqual(self.listed()[0]["name"], "Mine renamed")
        self.assertNotIn("name", self.tasks()[0])

    def test_list_json_falls_back_to_the_automatic_chat_name(self):
        session = "11111111-2222-3333-4444-555555555555"
        self.make_session(session)
        path = self.home / f".claude/projects/-work-demo/{session}.jsonl"
        with open(path, "a") as f:
            f.write(json.dumps({"type": "ai-title", "aiTitle": "Auto"}) + "\n")
        self.run_cli("add", "2099-01-01", "A", session=session)
        self.assertEqual(self.listed()[0]["name"], "Auto")

    def test_list_json_has_no_name_for_an_unnamed_or_missing_chat(self):
        session = "11111111-2222-3333-4444-555555555555"
        self.make_session(session)
        self.run_cli("add", "2099-01-01", "A", session=session)
        self.run_cli("add", "2099-01-02", "B")
        self.assertEqual([("name" in t) for t in self.listed()], [False, False])
        (self.home / f".claude/projects/-work-demo/{session}.jsonl").unlink()
        self.assertNotIn("name", self.listed()[0])

    def test_list_json_with_no_tasks_is_an_empty_array(self):
        self.assertEqual(self.listed(), [])

    def test_change_notifies_running_muxy(self):
        calls = self.fake_muxy()
        self.env["UPCOMING_MUXY_RUNNING"] = "1"
        self.run_cli("add", "2099-01-01", "A")
        self.assertEqual(calls.read_text(), "extension run upcoming refresh\n")
        self.run_cli("list")
        self.assertEqual(calls.read_text(), "extension run upcoming refresh\n")

    def test_no_notify_when_muxy_not_running(self):
        calls = self.fake_muxy()
        self.run_cli("add", "2099-01-01", "A")
        self.assertFalse(calls.exists())

    def test_missing_or_hanging_muxy_still_saves(self):
        self.env.update({"UPCOMING_MUXY_RUNNING": "1", "UPCOMING_MUXY": str(self.home / "nope")})
        self.run_cli("add", "2099-01-01", "A")
        self.fake_muxy("sleep 30")
        start = time.monotonic()
        self.run_cli("add", "2099-01-02", "B")
        self.assertLess(time.monotonic() - start, 10)
        self.assertEqual(len(self.tasks()), 2)


if __name__ == "__main__":
    unittest.main()
