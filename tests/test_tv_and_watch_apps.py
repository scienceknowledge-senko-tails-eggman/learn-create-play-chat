"""The Apple TV, Apple Watch and Wear OS apps ask the server for things that really exist."""
import re
import sqlite3
import unittest
from pathlib import Path

import people
import server

ROOT = Path(__file__).resolve().parent.parent
APPLE = ROOT / "native/ios/PipCompanion"
WEAR = ROOT / "native/android/app/src/watch/java/app/learncreateplaychat/app"
APPS = {
    "Apple": "".join((APPLE / name).read_text() for name in ("SiteClient.swift", "SiteScreens.swift")),
    "Wear OS": "".join((WEAR / name).read_text() for name in ("SiteClient.kt", "MenuActivity.kt")),
}
# These addresses are answered in server.py itself instead of the route lists.
SPECIAL_ADDRESSES = {
    "/api/session", "/api/account/logout", "/api/account/device/start", "/api/account/device/poll",
    "/api/governance", "/api/governance/vote",
}


class TvAndWatchAppTests(unittest.TestCase):
    def test_both_watch_apps_use_the_same_real_addresses(self):
        known = set(server.GET_ROUTES) | set(server.POST_ROUTES) | SPECIAL_ADDRESSES
        # An address starts with api/ and ends at the closing quote or the question mark.
        used = {name: {"/api/" + rest for rest in re.findall(r'"/?api/([a-z/]+)', source)} for name, source in APPS.items()}
        for name, addresses in used.items():
            self.assertLessEqual(addresses, known, name)
        self.assertEqual(used["Apple"], used["Wear OS"])
        server_source = (ROOT / "community/server.py").read_text()
        for address in SPECIAL_ADDRESSES:
            self.assertIn(f'"{address}"', server_source)

    def test_chat_reads_as_many_messages_as_the_server_sends(self):
        limit = server.MESSAGES_PER_PAGE
        self.assertIn(f"MESSAGES_PER_PAGE = {limit};", (ROOT / "pillars/chat/community.js").read_text())
        self.assertIn(f"messagesPerAnswer = {limit}", APPS["Apple"])
        self.assertIn(f"MESSAGES_PER_ANSWER = {limit}", APPS["Wear OS"])

    def test_check_ins_are_fast_enough_to_stay_online(self):
        apple = int(re.search(r"checkInSeconds = (\d+)", APPS["Apple"]).group(1))
        wear = int(re.search(r"CHECK_IN_MILLISECONDS = ([\d_]+)", APPS["Wear OS"]).group(1)) / 1000
        self.assertLess(max(apple, wear) * 2, people.PRESENT)

    def test_watch_apps_keep_waiting_through_short_connection_problems(self):
        # Sign-in goes on after a lost connection, and stops when the code runs out.
        self.assertIn("if (!isPassingProblem(problem)) throw problem", APPS["Wear OS"])
        self.assertIn("catch let problem as SiteError where problem.isPassing", APPS["Apple"])
        self.assertIn("catch let problem as URLError where problem.code != .cancelled", APPS["Apple"])
        for source in APPS.values():
            self.assertIn('t("That code expired. Try again.")', source)
        # Chat on Wear OS starts again when the screen turns on.
        on_start = APPS["Wear OS"].split("override fun onStart()", 1)[1].split("override fun", 1)[0]
        self.assertIn("chatRefresh?.run()", on_start)

    def test_the_android_app_survives_low_memory_and_keeps_file_names(self):
        source = (ROOT / "native/android/app/src/main/java/app/learncreateplaychat/app/MainActivity.kt").read_text()
        self.assertIn("override fun onRenderProcessGone", source)
        self.assertIn("name: link.download", source)
        # The site's security rules block fetch for files made in the page.
        self.assertIn("window.lcpcPageFiles.get($safeUrl)", source)
        self.assertIn("saveFile(name, ", source)

    def test_new_devices_have_their_own_name_in_the_roster(self):
        badge = (ROOT / "pillars/shared/device-badge.js").read_text()
        db = sqlite3.connect(":memory:")
        db.row_factory = sqlite3.Row
        for script in (server.SCHEMA, people.SCHEMA):
            db.executescript(script)
        db.execute("INSERT INTO sessions VALUES ('guest_user', 'Sunny Guest')")
        for name in ("watchos", "tvos", "wearos"):
            result = people.ping(db, "guest_user", {
                "section": "home", "visit": 1, "revision": 1, "privacyMode": "guest",
                "device": {"visible": True, "os": name, "browser": "native-app"},
            })
            self.assertEqual(result["visitors"][0]["locations"][0]["device"]["os"], name)
            self.assertIn(f"  {name}: {{ label:", badge)
        db.close()

    def test_apple_tv_falls_back_when_the_hidden_web_view_is_missing(self):
        television = (APPLE / "TelevisionSite.swift").read_text()
        self.assertTrue(television.split("*/", 1)[1].strip().startswith("#if os(tvOS)"))
        self.assertIn('NSClassFromString("WKWebView")', television)
        # The site turns on remote navigation when it sees this name (see pip-remote.js).
        self.assertIn("LCPC-TV", television)
        # Closing the app tells the site, so this TV does not stay in "Who is here now".
        self.assertIn("lcpcLeavePage", television)
        start = (APPLE / "PipCompanion.swift").read_text()
        self.assertIn("TelevisionSite.webViewClass != nil", start)
        self.assertIn("MenuScreen()", start)


if __name__ == "__main__":
    unittest.main()
