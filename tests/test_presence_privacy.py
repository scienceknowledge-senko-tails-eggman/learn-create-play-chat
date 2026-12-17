"""Tests for live online visitor identification and privacy modes (anonymous, guest, GitHub account)."""
import sqlite3
import unittest

import people
import server


class PresencePrivacyTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        for script in (server.SCHEMA, people.SCHEMA):
            self.db.executescript(script)
        self.db.execute("INSERT INTO sessions VALUES ('guest_user', 'Sunny Guest')")
        self.db.execute("INSERT INTO sessions VALUES ('gh_user', 'Sayed')")
        self.db.execute("INSERT INTO sessions VALUES ('hidden_user', 'Quiet Member')")
        self.db.execute(
            "INSERT INTO accounts (user, handle, logo, presence, discoverable, allow_dm) "
            "VALUES ('gh_user', 'sayed', '🌱', 'online', 1, 1)"
        )
        self.db.execute(
            "INSERT INTO connected_accounts (provider, subject, user) VALUES ('github', '12345', 'gh_user')"
        )
        self.db.execute(
            "INSERT INTO accounts (user, handle, logo, presence, discoverable, allow_dm) "
            "VALUES ('hidden_user', 'quietone', '🌙', 'hidden', 0, 0)"
        )

    def tearDown(self):
        self.db.close()

    def test_visitors_respect_anonymous_guest_and_github_modes(self):
        people.ping(self.db, "guest_user", {"section": "home"})
        people.ping(self.db, "hidden_user", {"section": "sessions"})
        result = people.ping(self.db, "gh_user", {"section": "sessions"})

        by_section_kind = {(visitor["section"], visitor["kind"]): visitor for visitor in result["visitors"]}
        self.assertEqual(result["total"], 3)
        self.assertIn(("sessions", "github"), by_section_kind)
        self.assertEqual(by_section_kind[("sessions", "github")]["handle"], "sayed")
        self.assertEqual(by_section_kind[("sessions", "github")]["label"], "Sayed")

        # Hidden account defaults to strict anonymous with zero handle/name leak.
        anon = by_section_kind[("sessions", "anonymous")]
        self.assertEqual(anon["label"], "Anonymous")
        self.assertNotIn("handle", anon)
        self.assertNotIn("device", anon)

        # Guest shows guest display name without handle.
        guest = by_section_kind[("home", "guest")]
        self.assertEqual(guest["label"], "Sunny Guest")
        self.assertNotIn("handle", guest)

    def test_explicit_privacy_mode_overrides_identity_live(self):
        people.ping(self.db, "gh_user", {
            "section": "home",
            "privacyMode": "anonymous",
            "device": {"visible": True, "os": "macos", "arch": "apple-silicon", "browser": "brave"},
        })
        anonymous_result = people.ping(self.db, "guest_user", {"section": "home", "privacyMode": "guest"})
        gh_entry = [visitor for visitor in anonymous_result["visitors"] if not visitor["isYou"]][0]
        self.assertEqual(gh_entry["kind"], "anonymous")
        self.assertEqual(gh_entry["label"], "Anonymous")
        self.assertNotIn("handle", gh_entry)
        self.assertNotIn("device", gh_entry)

        # GitHub user switches to guest mode -> hides @handle and GitHub badge.
        people.ping(self.db, "gh_user", {"section": "home", "privacyMode": "guest"})
        guest_result = people.ping(self.db, "guest_user", {"section": "home"})
        gh_as_guest = [visitor for visitor in guest_result["visitors"] if not visitor["isYou"]][0]
        self.assertEqual(gh_as_guest["kind"], "guest")
        self.assertEqual(gh_as_guest["label"], "Sayed")
        self.assertNotIn("handle", gh_as_guest)

        # Guest trying to choose 'account' falls back safely to 'guest'.
        fallback_result = people.ping(self.db, "guest_user", {"section": "home", "privacyMode": "account"})
        me = [visitor for visitor in fallback_result["visitors"] if visitor["isYou"]][0]
        self.assertEqual(me["kind"], "guest")

    def test_leave_immediately_removes_visitor_from_online_roster(self):
        self.assertLessEqual(people.PRESENT, 60)
        people.ping(self.db, "guest_user", {"section": "home"})
        before = people.ping(self.db, "gh_user", {"section": "home"})
        self.assertEqual(before["total"], 2)

        left = people.ping(self.db, "guest_user", {"section": "home", "leave": True})
        self.assertTrue(left.get("left"))

        after = people.ping(self.db, "gh_user", {"section": "home"})
        self.assertEqual(after["total"], 1)
        self.assertEqual(len(after["visitors"]), 1)
        self.assertEqual(after["visitors"][0]["handle"], "sayed")


if __name__ == "__main__":
    unittest.main()
