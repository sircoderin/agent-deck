import json
import os
import subprocess
import sys
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent.parent / "skills" / "upcoming" / "upcoming.py"
EMPTY = "// top\nconst UPCOMING = []; // upcoming:data\n// bottom\n"


class UpcomingTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        self.data = self.home / ".config/cmux/upcoming.json"
        self.sidebar = self.home / ".config/cmux/sidebars/herdr-style.js"
        self.sidebar.parent.mkdir(parents=True)
        self.sidebar.write_text(EMPTY)

    def run_cli(self, *args, ok=True):
        env = {**os.environ, "HOME": str(self.home)}
        r = subprocess.run([sys.executable, str(SCRIPT), *args], env=env, capture_output=True, text=True)
        self.assertEqual(r.returncode == 0, ok, r.stdout + r.stderr)
        return r.stdout + r.stderr

    def tasks(self):
        return json.loads(self.data.read_text())

    def shown(self):
        line = self.sidebar.read_text().splitlines()[1]
        return json.loads(line[len("const UPCOMING = "):-len("; // upcoming:data")])

    def test_add_sorts_by_date_and_updates_sidebar(self):
        self.run_cli("add", "2099-02-01", "Second")
        self.run_cli("add", "2099-01-01", "First")
        self.assertEqual([t["title"] for t in self.tasks()], ["First", "Second"])
        self.assertEqual(self.shown(), self.tasks())
        lines = self.sidebar.read_text().splitlines()
        self.assertEqual((lines[0], lines[2], len(lines)), ("// top", "// bottom", 3))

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
        self.assertEqual(self.shown(), [])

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
        self.run_cli("sync")
        self.assertEqual(self.shown()[0]["title"], title)

    def test_broken_data_file_is_left_alone(self):
        self.data.write_text("[oops")
        self.run_cli("add", "2099-01-01", "A", ok=False)
        self.assertEqual(self.data.read_text(), "[oops")

    def test_symlinked_sidebar_is_refused(self):
        repo_copy = self.home / "repo.js"
        repo_copy.write_text(EMPTY)
        self.sidebar.unlink()
        os.symlink(repo_copy, self.sidebar)
        self.run_cli("add", "2099-01-01", "Private", ok=False)
        self.assertEqual(repo_copy.read_text(), EMPTY)

    def test_sync_restores_tasks_after_reinstall(self):
        self.run_cli("add", "2099-01-01", "A")
        self.sidebar.write_text(EMPTY)
        self.run_cli("sync")
        self.assertEqual(self.shown(), self.tasks())


if __name__ == "__main__":
    unittest.main()
