"""Checks that one person or bot cannot flood the site, while normal use is never stopped."""
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
import json
from contextlib import closing
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
from threading import Thread
import unittest
from unittest import mock

import governance
import identity
import people
import server
import speed_limits
import sync_data


class SpeedLimitTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.row_factory = sqlite3.Row
        self.db.executescript(speed_limits.SCHEMA)

    def test_a_limit_counts_each_person_alone_and_ends_by_itself(self):
        limits = (speed_limits.Limit(2, 60), speed_limits.Limit(3, 600))
        speed_limits.count_action(self.db, "wave:sam", limits, "Too fast", 1000)
        speed_limits.count_action(self.db, "wave:sam", limits, "Too fast", 1001)
        with self.assertRaises(speed_limits.ApiError) as stopped:
            speed_limits.count_action(self.db, "wave:sam", limits, "Too fast", 1002)
        self.assertEqual((stopped.exception.status, str(stopped.exception)), (429, "Too fast"))
        speed_limits.count_action(self.db, "wave:alex", limits, "Too fast", 1002)
        speed_limits.count_action(self.db, "wave:sam", limits, "Too fast", 1060)
        with self.assertRaises(speed_limits.ApiError):  # The longer limit still counts.
            speed_limits.count_action(self.db, "wave:sam", limits, "Too fast", 1200)

    def test_old_counts_are_removed(self):
        speed_limits.count_action(self.db, "wave:sam", (speed_limits.Limit(2, 60),), "Too fast", 1000)
        speed_limits.count_action(self.db, "wave:alex", (speed_limits.Limit(2, 60),), "Too fast", 2000)
        self.assertEqual([row["bucket"] for row in self.db.execute("SELECT bucket FROM action_counts")], ["wave:alex:60"])

    def test_every_limited_address_is_real(self):
        source = Path(server.__file__).read_text(encoding="utf-8")
        source += (Path(server.ROOT) / "api/index.py").read_text(encoding="utf-8")
        for route in speed_limits.GROUP_BY_ROUTE.keys() | speed_limits.NOT_COUNTED:
            self.assertTrue(route in server.POST_ROUTES or f'"{route}"' in source, route)

    def test_a_school_can_start_together_but_a_bot_cannot_make_endless_guests(self):
        guests = speed_limits.NewGuests()
        for _ in range(speed_limits.NEW_GUESTS.maximum):
            guests.count("school", 1000)
        with self.assertRaises(speed_limits.ApiError):
            guests.count("school", 1001)
        guests.count("home", 1001)
        guests.count("school", 1000 + speed_limits.NEW_GUESTS.seconds)
        self.assertEqual(guests.counts, {"school": 1})


class LiveServerTests(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "rooms.sqlite3"
        with closing(server.connect(self.path)) as db, db:
            db.executescript(server.SCHEMA + people.SCHEMA + identity.SCHEMA + governance.SCHEMA + sync_data.SCHEMA)
        self.site = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        self.site.database = self.path
        Thread(target=self.site.serve_forever, daemon=True).start()
        self.addCleanup(self.site.server_close)
        self.addCleanup(self.site.shutdown)
        quiet = mock.patch.object(server.Handler, "log_message")
        quiet.start()
        self.addCleanup(quiet.stop)
        fresh = mock.patch.object(server, "new_guests", speed_limits.NewGuests())
        fresh.start()
        self.addCleanup(fresh.stop)

    def send(self, path, data, cookie=""):
        with closing(HTTPConnection("127.0.0.1", self.site.server_port)) as connection:
            connection.request("POST", path, json.dumps(data), {"Content-Type": "application/json", "Cookie": cookie})
            answer = connection.getresponse()
            answer.read()
            return answer.status, (answer.getheader("Set-Cookie") or "").split(";")[0]

    def test_a_clicking_bot_is_stopped_and_other_people_are_not(self):
        (_, bot), (_, person) = self.send("/api/session", {}), self.send("/api/session", {})
        answers = [self.send("/api/name", {"name": f"Bot {number}"}, bot)[0] for number in range(61)]
        self.assertEqual((answers[:60], answers[60]), ([200] * 60, 429))
        self.assertEqual(self.send("/api/name", {"name": "Sam"}, person)[0], 200)
        self.assertEqual(self.send("/api/account/logout", {}, bot)[0], 200)

    def test_mistakes_do_not_use_up_the_limit(self):
        _, person = self.send("/api/session", {})
        for _ in range(3):
            self.assertEqual(self.send("/api/name", {"name": ""}, person)[0], 400)
        with closing(server.connect(self.path)) as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM action_counts").fetchone()[0], 0)


if __name__ == "__main__":
    unittest.main()
