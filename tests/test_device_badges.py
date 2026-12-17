"""Tests for optional user device/OS/browser/distro/hardware indicators and privacy controls."""
import sqlite3
import unittest

import people
import server


class DeviceBadgeTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        for script in (server.SCHEMA, people.SCHEMA):
            self.db.executescript(script)
        self.db.executemany("INSERT OR IGNORE INTO rooms VALUES (?, ?, ?, ?)", server.ROOMS)
        self.db.execute("INSERT INTO sessions VALUES ('guest1', 'Guest One')")
        self.db.execute("INSERT INTO sessions VALUES ('member1', 'Member One')")
        self.db.execute(
            "INSERT INTO accounts (user, handle, logo, presence, discoverable, allow_dm) VALUES ('member1', 'memberone', '🌱', 'online', 1, 1)"
        )

    def tearDown(self):
        self.db.close()

    def test_sanitize_device_respects_privacy_flags(self):
        visible, badge = people.sanitize_device({
            "visible": True,
            "os": "linux",
            "arch": "x64",
            "browser": "firefox",
            "distro": "Arch Linux",
            "manufacturer": "Lenovo",
            "model": "ThinkPad X1",
            "showBrowser": True,
            "showChip": True,
            "showHardware": False,
        })
        self.assertTrue(visible)
        self.assertEqual(badge, {"os": "linux", "arch": "x64", "browser": "firefox", "distro": "Arch Linux"})

        visible2, badge2 = people.sanitize_device({
            "visible": True,
            "os": "macos",
            "arch": "apple-silicon",
            "browser": "brave",
            "manufacturer": "Apple",
            "model": "Mac15,3",
            "showBrowser": True,
            "showChip": True,
            "showHardware": True,
        })
        self.assertTrue(visible2)
        self.assertEqual(badge2["manufacturer"], "Apple")
        self.assertEqual(badge2["model"], "Mac15,3")

        hidden, hidden_badge = people.sanitize_device({"visible": False, "os": "windows", "arch": "arm64"})
        self.assertFalse(hidden)
        self.assertEqual(hidden_badge, {})

    def test_guest_device_badge_shows_in_messages_and_hides_when_opted_out(self):
        people.ping(self.db, "guest1", {
            "section": "community",
            "device": {
                "visible": True,
                "os": "windows",
                "arch": "arm64",
                "browser": "edge",
                "showBrowser": True,
                "showChip": True,
                "showHardware": False,
            },
        })
        room_id = server.ROOMS[0][0]
        server.post_message(self.db, "guest1", {"room": room_id, "message": "Hello as guest!", "after": 0})
        messages = server.read_messages(self.db, "member1", {"room": room_id, "after": 0})["messages"]
        self.assertEqual(len(messages), 1)
        self.assertEqual(messages[0]["device"], {"os": "windows", "arch": "arm64", "browser": "edge"})

        # Guest opts out -> device immediately disappears from messages
        people.update_device(self.db, "guest1", {"device": {"visible": False}})
        messages_after = server.read_messages(self.db, "member1", {"room": room_id, "after": 0})["messages"]
        self.assertNotIn("device", messages_after[0])

    def test_commons_includes_guests_and_members_with_device_badges(self):
        people.ping(self.db, "guest1", {
            "section": "commons",
            "x": 2,
            "y": 3,
            "device": {
                "visible": True,
                "os": "ios",
                "arch": "arm64",
                "browser": "native-app",
                "manufacturer": "Apple",
                "model": "iPhone",
                "showBrowser": True,
                "showChip": True,
                "showHardware": True,
            },
        })
        result = people.ping(self.db, "member1", {"section": "commons", "x": 0, "y": 0})
        self.assertEqual(len(result["people"]), 1)
        guest = result["people"][0]
        self.assertTrue(guest["isGuest"])
        self.assertEqual(guest["device"]["os"], "ios")
        self.assertEqual(guest["device"]["model"], "iPhone")


if __name__ == "__main__":
    unittest.main()
