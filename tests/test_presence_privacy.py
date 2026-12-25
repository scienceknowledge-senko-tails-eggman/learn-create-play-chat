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

    def test_same_account_has_one_row_and_each_device_keeps_its_own_page(self):
        self.db.execute("INSERT INTO connected_accounts VALUES ('github', 'another', 'gh_user')")
        phone = {"_presence_session": "phone", "visit": 100, "section": "games", "privacyMode": "auto",
                 "device": {"os": "android", "browser": "native-app"}}
        laptop = {"_presence_session": "laptop", "visit": 200, "section": "home", "privacyMode": "account",
                  "device": {"os": "linux", "browser": "firefox"}}
        people.ping(self.db, "gh_user", phone)
        people.ping(self.db, "gh_user", laptop)
        result = people.ping(self.db, "gh_user", {"_presence_session": "phone", "visit": 100, "section": "games"})
        self.assertEqual(result["total"], 1)
        self.assertEqual(result["sections"], {"games": 1, "home": 1})
        self.assertEqual(len(result["visitors"]), 1)
        locations = result["visitors"][0]["locations"]
        self.assertEqual([(item["section"], item["device"]["os"], item["isYou"]) for item in locations],
                         [("games", "android", True), ("home", "linux", False)])
        same = people.ping(self.db, "gh_user", {**laptop, "section": "games"})
        self.assertEqual(same["sections"], {"games": 1})
        people.end_presence_session(self.db, "gh_user", "laptop")
        remaining = people.ping(self.db, "guest_user", {"section": "home"})
        self.assertEqual(remaining["total"], 2)
        self.assertEqual(remaining["visitors"][1]["locations"], [dict(locations[0], isYou=False)])

    def test_old_page_cannot_replace_new_page_or_bring_back_a_closed_tab(self):
        first = {"section": "home", "visit": 10, "revision": 1, "privacyMode": "guest"}
        second = {"section": "games", "visit": 20, "revision": 2, "privacyMode": "anonymous"}
        people.ping(self.db, "guest_user", first)
        people.ping(self.db, "guest_user", second)
        for stale in (first, {**second, "revision": 1, "section": "home", "privacyMode": "guest"}):
            result = people.ping(self.db, "guest_user", stale)
            self.assertEqual(result["sections"], {"games": 1})
            self.assertEqual(result["viewer"]["kind"], "anonymous")
        self.assertFalse(people.ping(self.db, "guest_user", {**first, "leave": True})["left"])
        self.assertTrue(people.ping(self.db, "guest_user", {**second, "leave": True})["left"])
        self.assertEqual(people.ping(self.db, "guest_user", second)["total"], 0)
        self.assertEqual(people.ping(self.db, "guest_user", {**first, "visit": 30})["total"], 1)

    def test_private_devices_are_never_linked_to_public_locations(self):
        public = {"section": "home", "_presence_session": "public", "device": {"os": "windows"}}
        people.ping(self.db, "gh_user", public)
        people.ping(self.db, "gh_user", {"section": "commons", "x": 1, "y": 2, "_presence_session": "private",
                                       "privacyMode": "anonymous", "device": {"os": "ios"}})
        result = people.ping(self.db, "guest_user", {"section": "commons", "x": 2, "y": 1})
        self.assertEqual(result["people"], [])
        entries = {entry["kind"]: entry for entry in result["visitors"]}
        self.assertEqual(entries["anonymous"]["locations"], [{"section": "commons", "isYou": False}])
        self.assertEqual(len(entries["github"]["locations"]), 1)
        self.assertEqual(entries["github"]["device"]["os"], "windows")
        self.assertNotIn("session_key", str(result))
        self.assertEqual(people.ping(self.db, "hidden_user", {"section": "home"})["viewer"]["kind"], "anonymous")

    def seen_by_others(self):
        """What a guest learns about @sayed from search and from an old message."""
        found = people.search(self.db, "guest_user", {"q": "sayed"})["people"][0]
        message = server.read_messages(self.db, "guest_user", {"room": "general"})["messages"][0]
        return (found["status"], found.get("device")), (message["presence"], message.get("device"))

    def test_private_choices_also_hide_the_account_in_search_and_messages(self):
        self.db.executemany("INSERT INTO rooms VALUES (?, ?, ?, ?)", server.ROOMS)
        server.add_message(self.db, "general", "Sayed", "Hello", "person", "gh_user")
        page = {"section": "home", "device": {"os": "macos"}}
        online, offline = ("online", {"os": "macos"}), ("offline", None)
        for mode, expected in (("account", online), ("anonymous", offline), ("account", online), ("guest", offline)):
            people.ping(self.db, "gh_user", {**page, "privacyMode": mode})
            self.assertEqual(self.seen_by_others(), (expected, expected), mode)
        # Changing the device settings while private must not show the device again.
        people.update_device(self.db, "gh_user", {"device": {"os": "macos"}})
        self.assertEqual(self.seen_by_others(), (offline, offline))
        # Another device that is shown publicly keeps the account online.
        people.ping(self.db, "gh_user", {"_presence_session": "phone", "section": "home", "privacyMode": "account",
                                         "device": {"os": "ios"}})
        people.ping(self.db, "gh_user", {**page, "privacyMode": "anonymous"})
        self.assertEqual(self.seen_by_others()[0], ("online", {"os": "ios"}))

    def test_a_short_check_in_keeps_the_privacy_choice_with_one_write(self):
        first = {"section": "home", "visit": 7, "revision": 1, "privacyMode": "anonymous", "device": {"os": "ios"}}
        people.ping(self.db, "gh_user", first)
        questions = []
        self.db.set_trace_callback(questions.append)
        result = people.ping(self.db, "gh_user", {"section": "games", "visit": 7, "revision": 2})
        self.db.set_trace_callback(None)
        self.assertEqual((result["viewer"]["kind"], result["sections"]), ("anonymous", {"games": 1}))
        table_questions = [question for question in questions if "presence_sessions" in question]
        self.assertEqual(len(table_questions), 2, "one update and one list of visitors")

    def test_late_guest_ping_cannot_reappear_after_sign_in(self):
        guest = {"section": "account", "visit": 10, "revision": 1, "privacyMode": "guest"}
        people.ping(self.db, "guest_user", guest)
        people.end_presence_session(self.db, "guest_user", "guest_user")
        people.ping(self.db, "gh_user", {"section": "home", "privacyMode": "account"})
        result = people.ping(self.db, "guest_user", {**guest, "revision": 2})
        self.assertEqual(result["total"], 1)
        self.assertEqual(result["visitors"][0]["kind"], "github")

    def test_new_session_needs_fresh_privacy_before_becoming_visible(self):
        result = people.ping(self.db, "gh_user", {"visit": 123, "section": "home"})
        self.assertTrue(result["needsDetails"])
        self.assertEqual(result["total"], 0)

    def test_request_uses_cookie_and_logout_only_removes_that_device(self):
        from pathlib import Path
        from tempfile import TemporaryDirectory
        from types import SimpleNamespace

        with TemporaryDirectory() as folder:
            path = Path(folder) / "presence.db"
            first = people.session_token(self.db, "gh_user")
            second = people.session_token(self.db, "gh_user")
            self.db.commit()
            backup = sqlite3.connect(path)
            self.db.backup(backup)
            backup.close()

            def post(cookie, route, payload):
                handler = server.Handler.__new__(server.Handler)
                handler.server = SimpleNamespace(database=path)
                handler.command = "POST"
                handler.headers = {"Cookie": f"{server.COOKIE}={cookie}"}
                responses = []
                handler.json_response = lambda status, body, token=None: responses.append((status, body))
                handler.api(SimpleNamespace(path=route), server.POST_ROUTES, payload)
                status, response = responses[0]
                self.assertEqual(status, 200)
                return response

            post(first, "/api/presence", {"section": "home", "_presence_session": "fake"})
            roster = post(second, "/api/presence", {"section": "games", "_presence_session": "fake"})
            self.assertEqual(roster["sections"], {"home": 1, "games": 1})
            self.assertNotIn(people.digest(first), str(roster))
            post(first, "/api/account/logout", {})
            remaining = post(second, "/api/presence", {"section": "games"})
            self.assertEqual(remaining["sections"], {"games": 1})

    def test_pages_check_in_twice_before_the_server_forgets_them(self):
        import re
        from pathlib import Path

        chat = Path(__file__).resolve().parent.parent / "pillars/chat"
        source = (chat / "presence.js").read_text()
        every, recent = (int(re.search(rf"{name} = (\d+)", source).group(1))
                         for name in ("CHECK_IN_EVERY_MS", "RECENT_CHECK_IN_MS"))
        # A check-in can be skipped when another one was just sent, so the longest gap is both added together.
        self.assertLess(every + recent, people.PRESENT * 1000)
        self.assertLess(every * 2, people.PRESENT * 1000)

    def test_a_repeated_leave_message_keeps_the_device_away(self):
        phone = {"_presence_session": "phone", "section": "home", "visit": 5, "privacyMode": "account"}
        people.ping(self.db, "gh_user", {**phone, "revision": 1})
        for revision in (2, 3):
            people.ping(self.db, "gh_user", {**phone, "leave": True, "revision": revision})
        # A check-in that was still travelling when the phone closed must not bring it back.
        people.ping(self.db, "gh_user", {**phone, "revision": 1})
        self.assertEqual(people.ping(self.db, "guest_user", {"section": "home"})["total"], 1)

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
