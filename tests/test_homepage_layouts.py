import sqlite3
import tempfile
import unittest
from pathlib import Path

import homepage_layouts
import people
import server


class HomepageLayoutTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp.name) / "test.sqlite3"
        self.db = sqlite3.connect(self.db_path)
        self.db.row_factory = sqlite3.Row
        self.db.executescript(server.SCHEMA + people.SCHEMA + homepage_layouts.SCHEMA)
        self.db.execute("INSERT INTO sessions VALUES ('u1', 'Alex')")
        self.db.execute("INSERT INTO accounts (user, handle) VALUES ('u1', 'alex')")
        self.db.execute("INSERT INTO sessions VALUES ('u2', 'Sam')")
        self.db.commit()

    def tearDown(self):
        self.db.close()
        self.tmp.cleanup()

    def test_save_invite_and_live_sync_visibility(self):
        saved = homepage_layouts.save(self.db, "u1", {
            "name": "Games & Chat Party",
            "visibility": "invite",
            "config": {
                "headline": "Game Night",
                "heroStyle": "compact",
                "sections": ["hero", "destinations", "governance"],
                "hiddenSections": ["subjects", "ideas"],
                "shortcuts": ["games", "chat", "music"],
                "filterNavigation": True,
                "accent": "#2f65b8",
            },
        })["layout"]
        self.assertEqual(saved["ownerLabel"], "@alex")
        self.assertTrue(saved["invite"])
        self.assertEqual(saved["config"]["shortcuts"], ["games", "chat", "music"])
        self.assertTrue(saved["config"]["filterNavigation"])

        # Another person cannot read an invite layout without the invite token.
        with self.assertRaises(homepage_layouts.ApiError) as caught:
            homepage_layouts.get_layout(self.db, "u2", {"id": saved["id"]})
        self.assertEqual(caught.exception.status, 404)

        # With the invite token, they can sync live with it.
        fetched = homepage_layouts.get_layout(self.db, "u2", {"id": saved["id"], "invite": saved["invite"]})["layout"]
        self.assertEqual(fetched["name"], "Games & Chat Party")
        self.assertEqual(fetched["invite"], saved["invite"])

        # Updating the layout updates what synced followers fetch.
        homepage_layouts.save(self.db, "u1", {
            "id": saved["id"],
            "name": "Games & Chat Party v2",
            "visibility": "public",
            "config": {
                "headline": "Game Night Updated",
                "heroStyle": "minimal",
                "sections": ["hero", "destinations"],
                "hiddenSections": ["subjects"],
                "shortcuts": ["games", "commons"],
                "filterNavigation": False,
            },
        })
        gallery = homepage_layouts.gallery(self.db, "u2", {})["layouts"]
        self.assertEqual(len(gallery), 1)
        self.assertEqual(gallery[0]["name"], "Games & Chat Party v2")
        self.assertEqual(gallery[0]["config"]["shortcuts"], ["games", "commons"])

    def test_invalid_config_is_rejected(self):
        with self.assertRaises(homepage_layouts.ApiError):
            homepage_layouts.validate_config({"heroStyle": "invalid"})
        with self.assertRaises(homepage_layouts.ApiError):
            homepage_layouts.validate_config({"accent": "javascript:alert(1)"})


if __name__ == "__main__":
    unittest.main()
