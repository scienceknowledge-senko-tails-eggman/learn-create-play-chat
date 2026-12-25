"""Chat room directory tests for site, Discord and Telegram hosts."""
import sqlite3
import unittest

from github_people import link_github
import governance
import hosted_voice
import people
import server


class RoomHostTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.row_factory = sqlite3.Row
        self.db.executescript(server.SCHEMA + people.SCHEMA + governance.SCHEMA)
        self.db.execute("INSERT INTO sessions VALUES ('guest','Guest')")
        for index in range(10):
            user = f"member{index}"
            self.db.execute("INSERT INTO sessions VALUES (?,?)", (user, user))
            self.db.execute("INSERT INTO accounts (user, handle) VALUES (?,?)", (user, user))

    def create(self, provider, link, kind="voice", user="member0"):
        return server.public_room(self.db, user, {
            "kind": kind, "name": "Study", "provider": provider, "link": link,
        })["room"]

    def test_rooms_coexist_without_creating_local_calls_or_chats(self):
        first = self.create("discord", "https://discord.gg/example")
        second = self.create("telegram", "https://t.me/call/example")
        third = self.create("telegram", "https://t.me/+example", "shared")
        local = self.create("site", "")
        rooms = server.list_rooms(self.db, "guest")
        self.assertEqual([room["provider"] for room in rooms], ["discord", "telegram", "telegram", None])
        for identifier in (first, second, third):
            for action in (server.read_messages, server.post_message, server.voice_join, hosted_voice.token):
                with self.assertRaises(server.ApiError):
                    action(self.db, "guest", {"room": identifier, "message": "Hello"})
        self.assertEqual(server.read_messages(self.db, "guest", {"room": local})["messages"], [])

    def test_only_matching_public_link_formats(self):
        for provider, link in (("discord", "https://discord.com/channels/123/456"),
                               ("telegram", "https://t.me/study_group?videochat=demo")):
            self.create(provider, link)
        for link in ("https://discord.gg.example.org/demo", "https://discord.gg@evil.example/demo",
                     "javascript:bad", "https://t.me/+sample", "https://discord.com/login"):
            with self.assertRaises(server.ApiError):
                self.create("discord", link)
        with self.assertRaises(server.ApiError):
            self.create("telegram", "https://t.me/call/example", "shared")
        with self.assertRaises(server.ApiError):
            self.create("discord", "https://discord.gg/demo", user="guest")

    def test_directory_hide_duplicate_and_community_removal(self):
        link = "https://discord.com/invite/example"
        room = self.create("discord", link)
        with self.assertRaises(server.ApiError):
            self.create("discord", link + "/")
        server.hide_room(self.db, "guest", {"room": room, "hidden": True})
        self.assertTrue(server.list_rooms(self.db, "guest")[0]["hidden"])
        self.assertFalse(server.list_rooms(self.db, "member0")[0]["hidden"])
        with self.assertRaises(server.ApiError) as refused:
            server.delete_room(self.db, "member0", {"room": room})  # Not signed in with GitHub
        self.assertEqual(refused.exception.status, 403)
        for index in range(10):
            link_github(self.db, f"member{index}")
            result = server.delete_room(self.db, f"member{index}", {"room": room})
        self.assertTrue(result["deleted"])
        self.assertEqual(server.list_rooms(self.db, "guest"), [])
        self.assertNotEqual(self.create("discord", link), room)
