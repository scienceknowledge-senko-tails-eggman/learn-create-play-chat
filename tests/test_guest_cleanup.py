"""Old data goes away by itself, but nothing that a person made is ever removed."""
import sqlite3
import unittest

import guest_cleanup
import sync_data
from test_schema_version import load_vercel_db

NOW = 1_800_000_000
OLD = NOW - guest_cleanup.GUEST_LIFETIME - 1
# Columns with these names hold a person's private session id.
PERSON_COLUMNS = {"user", "owner", "author", "host", "visitor", "voter", "supporter", "steward", "approver",
                  "first_user", "second_user"}


class GuestCleanupTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        self.db.executescript(load_vercel_db().APP_SCHEMA)
        self.db.execute("PRAGMA foreign_keys = ON")

    def tearDown(self):
        self.db.close()

    def add_guest(self, user, created):
        self.db.execute("INSERT INTO sessions VALUES (?, ?)", (user, "Guest"))
        guest_cleanup.remember_guest(self.db, user, created)

    def guests(self):
        return {row["id"] for row in self.db.execute("SELECT id FROM sessions")}

    def test_only_old_guests_without_any_work_are_removed(self):
        for user, created in (("unused", OLD), ("recent", NOW), ("writer", OLD), ("member", OLD)):
            self.add_guest(user, created)
        self.db.execute("INSERT INTO message_profiles VALUES (1, 'writer')")
        self.db.execute("INSERT INTO accounts (user, handle) VALUES ('member', 'member')")
        self.db.execute("INSERT INTO lesson_progress VALUES ('unused', 'stars', 'video')")
        guest_cleanup.remove_old_guests(self.db, NOW)
        self.assertEqual(self.guests(), {"recent", "writer", "member"})
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM lesson_progress").fetchone()[0], 0)
        waiting = [row["user"] for row in self.db.execute("SELECT user FROM guest_sessions")]
        self.assertEqual(waiting, ["recent"])

    def test_guests_from_before_this_change_get_their_full_time(self):
        self.db.execute("INSERT INTO sessions VALUES ('earlier', 'Guest')")
        guest_cleanup.migrate(self.db)
        guest_cleanup.remove_old_guests(self.db, NOW - 365 * 86400)
        self.assertEqual(self.guests(), {"earlier"})

    def test_every_table_about_a_person_is_known_to_the_cleanup(self):
        known = {*guest_cleanup.WORK_THAT_KEEPS_A_GUEST, *guest_cleanup.REMOVED_WITH_A_GUEST, ("guest_sessions", "user")}
        tables = [row["name"] for row in self.db.execute("SELECT name FROM sqlite_master WHERE type = 'table'")]
        found = {(table, column["name"]) for table in tables
                 for column in self.db.execute(f"PRAGMA table_info({table})") if column["name"] in PERSON_COLUMNS}
        # The writer's name on a message is only a label. message_profiles knows the person.
        self.assertEqual(found - known - {("messages", "author")}, set(),
                         "Add the new table to one of the two lists in community/guest_cleanup.py")
        self.assertEqual({table for table, column in known} - set(tables), set())

    def test_only_the_newest_offline_receipts_are_kept(self):
        def save(number, user="sam"):
            operation = f"{number:08x}-0000-0000-0000-000000000000"
            return sync_data.run(self.db, user, "/api/study/update", lambda *_: {"number": number}, {}, operation, None)

        save(1, "other")
        for number in range(sync_data.KEPT_RECEIPTS + 5):
            save(number)
        kept = {row["user"]: row["amount"] for row in self.db.execute(
            "SELECT user, COUNT(*) AS amount FROM offline_receipts GROUP BY user")}
        self.assertEqual(kept, {"sam": sync_data.KEPT_RECEIPTS, "other": 1})
        # Sending the newest edit again still gives the first answer.
        newest = f"{sync_data.KEPT_RECEIPTS + 4:08x}-0000-0000-0000-000000000000"
        again = sync_data.run(self.db, "sam", "/api/study/update", lambda *_: self.fail("saved twice"), {}, newest, None)
        self.assertEqual(again, {"number": sync_data.KEPT_RECEIPTS + 4})


if __name__ == "__main__":
    unittest.main()
