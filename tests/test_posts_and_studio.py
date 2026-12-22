"""Learn and Create: check post kinds, filters, covers and the AI scene plan on the server."""
import base64
import json
import sqlite3
import unittest

from api_validation import ApiError
import media_studio
import uploads

# The first bytes of a WebP picture are enough for the type check.
COVER = {"name": "cover.webp", "content": base64.b64encode(b"RIFF\x00\x00\x00\x00WEBPVP8 ").decode()}


class PostTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.row_factory = sqlite3.Row
        self.db.execute("CREATE TABLE sessions (id TEXT PRIMARY KEY, name TEXT)")
        self.db.execute("INSERT INTO sessions VALUES ('maker', 'Mia')")
        self.db.execute("CREATE TABLE connected_accounts (user TEXT, provider TEXT)")
        self.db.executescript(uploads.SCHEMA)

    def save(self, kind, subject, files=(), content="Hello"):
        data = {"kind": kind, "subject": subject, "topic": kind + " post", "content": content, "public": True, "files": list(files)}
        data = uploads.prepare(data)
        return uploads.save_entry(self.db, "maker", data)["entry"]

    def shown(self, **filters):
        entries = uploads.list_entries(self.db, "visitor", {"scope": "public", **filters})["entries"]
        return {entry["kind"]: entry for entry in entries}

    def test_every_kind_can_be_saved_and_several_shown_together(self):
        for kind in uploads.KINDS:
            self.save(kind, "Science")
        self.assertEqual(set(self.shown()), set(uploads.KINDS))
        self.assertEqual(set(self.shown(kind="game,music")), {"game", "music"})
        with self.assertRaises(ApiError):
            self.shown(kind="game,unknown")
        with self.assertRaises(ApiError):
            self.save("unknown", "Science")

    def test_subject_filter_and_cover(self):
        self.save("game", "Science", [COVER])
        self.save("book", "Science fiction")
        science = self.shown(subject="science")
        self.assertEqual(set(science), {"game"})
        self.assertTrue(science["game"]["cover"])
        self.assertIsNone(self.shown()["book"]["cover"])

    def vote_to_delete(self, user, post):
        return uploads.react(self.db, user, {"id": post, "kind": "votes", "active": True})

    def test_guests_cannot_vote_to_delete_but_github_accounts_can(self):
        post = self.save("game", "Science")["id"]
        with self.assertRaises(ApiError) as refused:
            self.vote_to_delete("guest", post)
        self.assertEqual(refused.exception.status, 403)
        for number in range(uploads.DELETE_VOTES):
            self.assertIn("game", self.shown())
            self.db.execute("INSERT INTO connected_accounts VALUES (?, 'github')", (f"member{number}",))
            self.vote_to_delete(f"member{number}", post)
        self.assertNotIn("game", self.shown())

    def test_long_posts_fit_and_too_long_posts_are_refused(self):
        self.save("article", "", content="a" * uploads.MAX_CONTENT)
        with self.assertRaises(ApiError):
            self.save("article", "", content="a" * (uploads.MAX_CONTENT + 1))


class ScenePlanTests(unittest.TestCase):
    PLAN = {"title": "Go", "style": "pixel", "world": "robotics", "sparkles": "none", "music": "happy",
            "things": [{"thing": "rocket", "colour": "red", "x": 9, "y": 0.5, "size": 0.5, "move": "float"}]}

    def test_plan_is_read_from_the_reply_and_kept_in_range(self):
        plan = media_studio.checked_plan("Here it is: " + json.dumps(self.PLAN))
        self.assertEqual(plan["things"][0]["x"], 1)
        self.assertEqual(plan["things"][0]["colour"], "#6d5bff")

    def test_unknown_names_are_refused(self):
        for change in ({"style": "secret"}, {"things": [{"thing": "script"}]}, {"title": 4}):
            with self.assertRaises((ValueError, AttributeError, TypeError)):
                media_studio.checked_plan(json.dumps(self.PLAN | change))
        with self.assertRaises(ApiError):
            media_studio.suggest("maker", {"instruction": "A scene", "provider": "unknown"})


if __name__ == "__main__":
    unittest.main()
