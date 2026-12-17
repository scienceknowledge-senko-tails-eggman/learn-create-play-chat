"""GitHub device-code sign-in gives the desktop app a normal app session.

The desktop app cannot finish some GitHub sign-in options (like Google) inside its own
window, so it signs in with a device code in the real browser instead.
"""
from contextlib import closing
from io import BytesIO
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest import mock

import server
from server import Handler, connect


def make_database(folder):
    path = Path(folder) / "rooms.sqlite3"
    with closing(connect(path)) as db, db:
        db.executescript(server.SCHEMA + server.practice.SCHEMA + server.study.SCHEMA + server.people.SCHEMA
                         + server.identity.SCHEMA + server.feedback.SCHEMA + server.governance.SCHEMA
                         + server.homepage_layouts.SCHEMA + server.uploads.SCHEMA + server.discussion.SCHEMA
                         + server.themes.SCHEMA + server.sync_data.SCHEMA)
        db.execute("INSERT INTO sessions VALUES (?, ?)", ("guest-1", "Guest 1"))
    return path


def finish_device_sign_in(path, *, app):
    handler = Handler.__new__(Handler)
    handler.server = SimpleNamespace(database=path)
    handler.request_version = "HTTP/1.1"
    handler.headers = {}
    handler.wfile = BytesIO()
    handler.log_request = lambda *args: None
    tokens = []
    real_connect = server.identity.connect_github

    def remember_token(*args, **kwargs):
        token = real_connect(*args, **kwargs)
        tokens.append(token)
        return token

    with mock.patch.object(server.identity, "device_poll", return_value=({"code": "device"}, 5)), \
            mock.patch.object(server.identity, "device_subject", return_value=("114259095", None)), \
            mock.patch.object(server.identity, "read_challenge", return_value="{}"), \
            mock.patch.object(server.identity, "connect_github", side_effect=remember_token):
        handler.device_poll("guest-1", "state", app=app)
    body = json.loads(handler.wfile.getvalue().split(b"\r\n\r\n", 1)[1])
    return body, tokens[0]


class AppDeviceSignInTest(unittest.TestCase):
    def test_desktop_app_gets_an_app_session(self):
        with TemporaryDirectory() as folder:
            body, token = finish_device_sign_in(make_database(folder), app=True)
        self.assertEqual(body, {"pending": False})
        self.assertTrue(token.startswith("a_"))

    def test_terminal_still_gets_a_terminal_session(self):
        with TemporaryDirectory() as folder:
            _, token = finish_device_sign_in(make_database(folder), app=False)
        self.assertTrue(token.startswith("c_"))


if __name__ == "__main__":
    unittest.main()
