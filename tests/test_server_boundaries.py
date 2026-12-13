from contextlib import closing
from io import BytesIO
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from server import Handler, connect


class ServerBoundaryTests(unittest.TestCase):
    def test_json_preserves_text_without_literal_markup(self):
        handler = Handler.__new__(Handler)
        handler.request_version = "HTTP/1.1"
        handler.headers = {}
        handler.wfile = BytesIO()
        handler.log_request = lambda *args: None
        payload = {"text": "<tag> & café", "nested": ["</tag>", "مرحبا"]}
        handler.json_response(200, payload)
        headers, body = handler.wfile.getvalue().split(b"\r\n\r\n", 1)
        self.assertIn(b"Content-Type: application/json", headers)
        self.assertIn(b"X-Content-Type-Options: nosniff", headers)
        self.assertIn(f"Content-Length: {len(body)}".encode(), headers)
        self.assertEqual(json.loads(body), payload)
        for delimiter in b"<>&":
            self.assertNotIn(delimiter, body)

    def test_database_names_are_literal_files(self):
        with TemporaryDirectory() as folder:
            for name in ("rooms.sqlite3", "file:rooms?mode=memory"):
                path = Path(folder) / name
                with closing(connect(path)) as db:
                    self.assertTrue(path.samefile(db.execute("PRAGMA database_list").fetchone()[2]))
                    self.assertEqual(db.execute("PRAGMA foreign_keys").fetchone()[0], 1)
