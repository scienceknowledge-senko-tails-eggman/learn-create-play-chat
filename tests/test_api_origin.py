import importlib.util
from io import BytesIO
from pathlib import Path
import sys
import types
import unittest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

if "vercel_db" not in sys.modules and importlib.util.find_spec("libsql") is None:
    stub = types.ModuleType("vercel_db")

    class _StubDatabase:
        def connect(self):
            raise RuntimeError("stub")

    stub.Database = _StubDatabase
    sys.modules["vercel_db"] = stub

from api.index import HostedRequest


def make_post(headers):
    environ = {
        "REQUEST_METHOD": "POST",
        "PATH_INFO": "/api/session",
        "QUERY_STRING": "",
        "wsgi.input": BytesIO(b"{}"),
        "wsgi.url_scheme": "https",
        "HTTP_HOST": "learn-create-play-chat.vercel.app",
        "HTTP_X_FORWARDED_PROTO": "https",
    }
    for key, value in headers.items():
        if key.upper() in ("CONTENT_TYPE", "CONTENT_LENGTH"):
            environ[key.upper()] = value
        else:
            environ["HTTP_" + key.upper().replace("-", "_")] = value
    return HostedRequest(environ)


class HostedOriginCheckTests(unittest.TestCase):
    def test_allows_matching_origin_and_default_port(self):
        request = make_post({
            "Origin": "https://learn-create-play-chat.vercel.app:443",
            "Content-Type": "application/json",
        })
        self.assertTrue(request._is_same_origin_post())

    def test_allows_ios_wkwebview_null_origin_with_json_and_native_signal(self):
        request_with_header = make_post({
            "Origin": "null",
            "Content-Type": "application/json",
            "X-LCPC-Request": "1",
        })
        self.assertTrue(request_with_header._is_same_origin_post())

        request_from_app = make_post({
            "Origin": "null",
            "Content-Type": "application/json",
            "User-Agent": "Mozilla/5.0 LearnCreatePlayChatNative/1.1.0",
        })
        self.assertTrue(request_from_app._is_same_origin_post())

    def test_rejects_foreign_origin_and_cross_site_requests(self):
        foreign = make_post({
            "Origin": "https://evil.example",
            "Content-Type": "application/json",
            "X-LCPC-Request": "1",
        })
        self.assertFalse(foreign._is_same_origin_post())

        cross_site = make_post({
            "Origin": "null",
            "Sec-Fetch-Site": "cross-site",
            "Content-Type": "application/json",
            "X-LCPC-Request": "1",
        })
        self.assertFalse(cross_site._is_same_origin_post())

        non_json_null = make_post({
            "Origin": "null",
            "Content-Type": "application/x-www-form-urlencoded",
            "X-LCPC-Request": "1",
        })
        self.assertFalse(non_json_null._is_same_origin_post())
