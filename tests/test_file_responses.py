"""Run with PYTHONPATH=community python3 -m unittest discover -s tests."""
from http.client import HTTPResponse
from io import BytesIO
import unittest

from server import Handler


class FileResponseTests(unittest.TestCase):
    def response(self, content, name, byte_range=None, **options):
        handler = Handler.__new__(Handler)
        handler.request_version = "HTTP/1.1"
        handler.headers = {"Range": byte_range}
        handler.wfile = BytesIO()
        handler.log_request = lambda *args: None
        handler.send_file(content, name, **options)
        handler.wfile.seek(0)
        handler.makefile = lambda mode: handler.wfile
        response = HTTPResponse(handler)
        response.begin()
        return response

    def test_attachment_is_opaque(self):
        data = b"<p>example</p>"
        response = self.response(data, "my page.html")
        self.assertEqual(response.getheader("Content-Type"), "application/octet-stream")
        self.assertIn("attachment;", response.getheader("Content-Disposition"))
        self.assertIn("my%20page.html", response.getheader("Content-Disposition"))
        self.assertEqual(response.getheader("X-Content-Type-Options"), "nosniff")
        self.assertIn("sandbox", response.getheader("Content-Security-Policy"))
        self.assertEqual(response.read(), data)

    def test_attachment_name_stays_on_one_header_line(self):
        response = self.response(b"data", "café\r\nX-Test: one\nfile.txt")
        self.assertIsNone(response.getheader("X-Test"))
        self.assertTrue(response.getheader("Content-Disposition").endswith(
            "caf%C3%A9X-Test%3A%20onefile.txt"))
        self.assertEqual(response.read(), b"data")

    def test_invalid_media_is_never_sent(self):
        response = self.response(b"invalid media", "photo.jpg", preview=True)
        self.assertEqual(response.status, 404)
        self.assertNotIn(b"invalid media", response.read())

    def test_only_the_visitors_own_browser_keeps_media(self):
        media = self.response(b"OggS0123456789", "sample.ogg", preview=True)
        self.assertEqual(media.getheader("Cache-Control"), "private, max-age=86400")
        self.assertEqual(media.getheader("Vary"), "Cookie")
        # Downloads are counted, so they always ask the server.
        self.assertEqual(self.response(b"data", "notes.txt").getheader("Cache-Control"), "no-store")

    def test_preview_ranges(self):
        data = b"OggS0123456789"
        response = self.response(data, "sample.ogg", "bytes=4-7", preview=True)
        self.assertEqual(response.status, 206)
        self.assertEqual(response.getheader("Content-Type"), "audio/ogg")
        self.assertEqual(response.getheader("Content-Range"), "bytes 4-7/14")
        self.assertEqual(response.read(), b"0123")
        self.assertEqual(self.response(data, "sample.ogg", "bytes=14-", preview=True).status, 416)
