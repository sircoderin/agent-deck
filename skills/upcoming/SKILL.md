---
name: upcoming
description: The user's dated tasks, shown in the Upcoming section of their cmux sidebar. Use when they ask to add, remove, finish, move or list an upcoming or dated task, or say one of those tasks is done.
---

# Upcoming

Manage the list with the script next to this file:

```sh
python3 ~/.claude/skills/upcoming/upcoming.py list
python3 ~/.claude/skills/upcoming/upcoming.py add 2027-03-01 "Renew library card" --description "Bring ID and proof of address"
python3 ~/.claude/skills/upcoming/upcoming.py add 2027-03-01 "Back up photos" --monthly
python3 ~/.claude/skills/upcoming/upcoming.py edit 3 --title "Renew card" --date 2027-03-02 --description "Bring ID"
python3 ~/.claude/skills/upcoming/upcoming.py done 3
python3 ~/.claude/skills/upcoming/upcoming.py rm 3
python3 ~/.claude/skills/upcoming/upcoming.py link 3 <session-id>
```

- Run `list` first to get the id. Ids are not row numbers.
- `done` removes a task, or moves a monthly one to its next month. `rm` always removes it.
- Clicking a task in the sidebar opens the Claude session it is linked to. `add` links it to the current session. If the task belongs to another one, use `link` (`none` unlinks it).
- To change a task, use `edit` with only the parts that change. Don't `rm` and `add` it again: that loses its linked session.
- Keep titles to about 35 characters, because the sidebar is narrow. Put the details in the description, which stays hidden until the user opens it.
- Change the list only when the user asks.
- The sidebar shows the list but sends no notifications. Say so if they ask for a reminder that pops up.
- Use the script rather than editing `~/.config/cmux/upcoming.json` by hand, or the sidebar won't update.
