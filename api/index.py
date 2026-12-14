"""Same-origin Vercel entry point for the community API."""
from contextlib import closing, contextmanager
from email.message import Message
from http import HTTPStatus
from io import BytesIO
import logging
import os
from pathlib import Path
import re
import shutil
import sys
import time
from urllib.parse import parse_qsl, urlencode, urlsplit

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "community"))

from api_validation import ApiError
import hosted_voice
import server
from vercel_db import Database


MAX_UPLOAD = 3 * 1024 * 1024
database = Database()
feedback = server.feedback.Feedback(None, connection=database.connect)
governance = server.governance.Governance(None, connection=database.connect)
CLOUD_ROUTES = {
    **{path: action for path, action in server.POST_ROUTES.items() if not path.startswith("/api/voice/")},
    "/api/voice/token": hosted_voice.token,
    "/api/activity/create": hosted_voice.create_activity,
    "/api/activity/join": hosted_voice.join_activity,
}


def request_path(environ):
    path = environ.get("PATH_INFO", "")
    query = environ.get("QUERY_STRING", "")
    if path == "/api/index":
        params = parse_qsl(query, max_num_fields=64)
        route = next((value for key, value in params if key == "__route"), "")
        if re.fullmatch(r"[a-z]+(?:/[a-zA-Z0-9_-]+)*", route):
            path = "/api/" + route
            query = urlencode([(key, value) for key, value in params if key not in {"__route", "route"}])
    return path + ("?" + query if query else "")


class HostedRequest(server.Handler):
    def __init__(self, environ):
        self.command = environ["REQUEST_METHOD"]
        self.path = request_path(environ)
        self.headers = Message()
        for key, value in environ.items():
            if key.startswith("HTTP_"):
                self.headers[key[5:].replace("_", "-")] = value
        for key in ("CONTENT_TYPE", "CONTENT_LENGTH"):
            if environ.get(key):
                self.headers[key.replace("_", "-")] = environ[key]
        if not self.headers.get("X-Forwarded-Proto") and (os.getenv("VERCEL") or environ.get("wsgi.url_scheme") == "https"):
            self.headers["X-Forwarded-Proto"] = "https"
        self.rfile = environ["wsgi.input"]
        self.wfile = BytesIO()
        self.status = 500
        self.response_headers = []

    def send_response(self, code, message=None):
        self.status = code

    def send_header(self, keyword, value):
        self.response_headers.append((keyword, value))

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Permissions-Policy", "microphone=(self), camera=(self)")

    def log_error(self, message, *args):
        logging.warning("%s", message)

    def connect(self):
        return database.connect()

    def feedback_service(self):
        return feedback

    def governance_service(self):
        return governance

    def json_body_limit(self, large_request):
        return 4 * (MAX_UPLOAD // 3) + 65536 if large_request else super().json_body_limit(False)

    def render_media(self, data):
        ffmpeg = shutil.which("ffmpeg")
        ffprobe = shutil.which("ffprobe")
        if not ffmpeg or not ffprobe:
            raise ApiError(422, "Media editing runs directly in your browser on the hosted site. Reload the page to use the browser media engine.")
        return server.media_studio.render(data, max_file=4_000_000, max_source=MAX_UPLOAD,
                                         binaries=(ffmpeg, ffprobe))

    def api(self, url, routes, data):
        if self.command == "POST":
            routes = CLOUD_ROUTES
            if url.path == "/api/uploads/save" and sum(len(content) for _, content in data["files"]) > MAX_UPLOAD:
                self.json_response(413, {"error": "New attachments can total up to 3 MiB per save."})
                return
        return super().api(url, routes, data)

    @contextmanager
    def reply_slot(self, user, provider):
        if provider == "local":
            self.reserve_ai(user)
        with super().reply_slot(user, provider):
            yield

    def reserve_ai(self, user):
        if not server.helper_ai.hosted_model_available():
            raise ApiError(503, "Choose a local AI app or connect your own API key.")
        now = int(time.time())
        minute, day = now // 60, now // 86400
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            db.execute("DELETE FROM hosted_ai_limits WHERE expires <= ?", (now,))
            for key, maximum, expires in (
                (f"guest:{user}:{minute}", 2, (minute + 1) * 60),
                (f"global:{day}", 100, (day + 1) * 86400),
            ):
                result = db.execute(
                    "INSERT INTO hosted_ai_limits VALUES (?, 1, ?) "
                    "ON CONFLICT (bucket) DO UPDATE SET used = used + 1 WHERE used < ?",
                    (key, expires, maximum),
                )
                if not result.rowcount:
                    raise ApiError(429, "The hosted AI limit was reached. Try again later.")

    def studio_suggestion(self, user, data):
        if data.get("provider", "local") == "local":
            self.reserve_ai(user)
        return super().studio_suggestion(user, data)

    def dispatch(self):
        if not urlsplit(self.path).path.startswith("/api/"):
            self.json_response(404, {"error": "This action is unavailable."})
        elif self.command == "GET":
            if urlsplit(self.path).path == "/api/ai/options":
                self.json_response(200, {"siteModel": bool(server.helper_ai.hosted_model_available())})
            else:
                self.do_GET()
        elif self.command == "POST":
            origin = self.headers.get("Origin")
            scheme = self.headers.get("X-Forwarded-Proto", "http").split(",")[0].strip()
            if origin and origin != f"{scheme}://{self.headers.get('Host')}":
                self.json_response(403, {"error": "That request is unavailable."})
                return
            self.do_POST()
        else:
            self.json_response(405, {"error": "This method is unavailable."})


def app(environ, start_response):
    try:
        handler = HostedRequest(environ)
        handler.dispatch()
    except ValueError:
        start_response("400 Bad Request", [("Content-Type", "application/json"), ("Cache-Control", "no-store")])
        return [b'{"error":"Invalid request."}']
    start_response(f"{handler.status} {HTTPStatus(handler.status).phrase}", handler.response_headers)
    return [handler.wfile.getvalue()]
