"""Serve Learn Create Play Chat and provide room, invitation, message, and voice APIs."""
import argparse
import base64
from collections import deque
from contextlib import closing
from http.cookies import CookieError, SimpleCookie
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import hashlib
import json
import re
import secrets
import sqlite3
import time
from threading import Lock
from pathlib import Path
from urllib.parse import parse_qs, quote, urlsplit

from api_validation import ApiError, text
from captions import Captions
import discussion
import feedback
import helper_ai
import media_studio
import practice
import study
import sync_data
import themes
import uploads

ROOT = Path(__file__).resolve().parents[1]
STATIC = ROOT / "prototype"
VOICE_EXPIRY = 25
AUDIO_BYTES = 3200
AUDIO_TTL = 2
COOKIE = "one_step_session"
RUNTIME = ROOT / ".community"
captions = None

SCHEMA = """
CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rooms (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, owner TEXT
);
CREATE TABLE IF NOT EXISTS members (
    room TEXT NOT NULL, user TEXT NOT NULL, after_id INTEGER NOT NULL, PRIMARY KEY (room, user)
);
CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT, room TEXT NOT NULL, author TEXT NOT NULL,
    body TEXT NOT NULL, kind TEXT NOT NULL, created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS messages_room ON messages (room, id);
CREATE TABLE IF NOT EXISTS invites (
    code TEXT PRIMARY KEY, room TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS hidden (
    user TEXT NOT NULL, room TEXT NOT NULL, PRIMARY KEY (user, room)
);
CREATE TABLE IF NOT EXISTS peers (
    id TEXT PRIMARY KEY, room TEXT NOT NULL, user TEXT NOT NULL, seen INTEGER NOT NULL
);
"""

ROOMS = [
    ("general", "General", "shared", None),
    ("learning", "Learning together", "shared", None),
    ("daily-life", "Daily life", "shared", None),
    ("study-room", "Study room", "voice", None),
    ("coffee-room", "Coffee chat", "voice", None),
]

class VoiceAudio:
    """Keep a short, bounded buffer in memory for listeners in each room."""
    def __init__(self):
        self.lock = Lock()
        self.sequence = 0
        self.frames = deque(maxlen=400)

    def push(self, room, sender, data):
        with self.lock:
            self.expire_frames()
            self.sequence += 1
            self.frames.append((self.sequence, time.monotonic(), room, sender, data))

    def expire_frames(self):
        oldest = time.monotonic() - AUDIO_TTL
        while self.frames and self.frames[0][1] < oldest:
            self.frames.popleft()

    def read(self, room, listener, after):
        with self.lock:
            self.expire_frames()
            frames = [{"id": sequence, "sender": sender, "audio": data}
                      for sequence, _, channel, sender, data in self.frames
                      if sequence > after and channel == room and sender != listener]
            return self.sequence, frames

    def discard(self, sender):
        with self.lock:
            self.frames = deque((frame for frame in self.frames if frame[3] != sender), maxlen=400)


class VoiceCameras:
    """Relay the latest frame for camera participants in the same voice room."""
    def __init__(self):
        self.version = 0
        self.feeds = {}

    def start(self, peer):
        self.feeds[peer] = (secrets.token_urlsafe(14), 0, "", time.monotonic())
        return self.feeds[peer][0]

    def update(self, peer, token, image):
        if peer not in self.feeds or self.feeds[peer][0] != token:
            return
        self.version += 1
        self.feeds[peer] = (token, self.version, image, time.monotonic())

    def read(self, peers, viewer, after):
        now = time.monotonic()
        for peer, (_, _, _, updated) in list(self.feeds.items()):
            if updated < now - 4:
                self.feeds.pop(peer, None)
        frames = [
            {**peer, "image": image if version > after else None}
            for peer in peers if peer["id"] != viewer and peer["id"] in self.feeds
            for _, version, image, _ in [self.feeds[peer["id"]]] if image
        ]
        return self.version, frames

    def stop(self, peer):
        self.feeds.pop(peer, None)


voice_audio = VoiceAudio()
voice_cameras = VoiceCameras()


def cursor(data):
    try:
        after = int(data.get("after", 0))
        if 0 <= after < 2**63:
            return after
    except (ValueError, TypeError, OverflowError):
        pass
    raise ApiError(400, "Invalid message position.")


def secret_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def connect(path):
    db = sqlite3.connect(path, timeout=8)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    return db


def room_access(db, user, room_id):
    room = db.execute("""
        SELECT rooms.*, members.after_id
        FROM rooms LEFT JOIN members ON members.room = rooms.id AND members.user = ?
        WHERE rooms.id = ? AND (rooms.kind != 'individual' OR members.user IS NOT NULL)
    """, (user, room_id)).fetchone()
    if room is None:
        raise ApiError(404, "This room is unavailable.")
    return room


def list_rooms(db, user):
    return [dict(row) for row in db.execute("""
        SELECT rooms.id, rooms.name, rooms.kind,
               rooms.owner IS ? AS owned, hidden.room IS NOT NULL AS hidden
        FROM rooms
        LEFT JOIN members ON members.room = rooms.id AND members.user = ?
        LEFT JOIN hidden ON hidden.room = rooms.id AND hidden.user = ?
        WHERE rooms.kind != 'individual' OR members.user IS NOT NULL
        ORDER BY rooms.rowid
    """, (user, user, user))]


def add_message(db, room_id, name, body, kind):
    db.execute("INSERT INTO messages (room, author, body, kind, created) VALUES (?, ?, ?, ?, ?)",
               (room_id, name, body, kind, int(time.time() * 1000)))


def read_messages(db, user, data):
    room = room_access(db, user, text(data, "room", 100))
    after = max(cursor(data), room["after_id"] or 0)
    return {"messages": [dict(row) for row in db.execute("""
        SELECT id, author, body, kind, created FROM messages
        WHERE room = ? AND id > ? ORDER BY id LIMIT 100
    """, (room["id"], after))]}


def post_message(db, user, data):
    room = room_access(db, user, text(data, "room", 100))
    body = text(data, "message", 1500)
    if data.get("helper") is not None:
        raise ApiError(400, "Reload the page to use the live AI helper.")
    name = db.execute("SELECT name FROM sessions WHERE id = ?", (user,)).fetchone()["name"]
    add_message(db, room["id"], name, body, "person")
    return read_messages(db, user, data)


def private_room(db, user, data):
    name = text(data, "name", 60)
    room_id = secrets.token_urlsafe(12)
    db.execute("INSERT INTO rooms VALUES (?, ?, 'individual', ?)", (room_id, name, user))
    db.execute("INSERT INTO members VALUES (?, ?, 0)", (room_id, user))
    return {"room": room_id}


def make_invite(db, user, data):
    room = room_access(db, user, text(data, "room", 100))
    if room["kind"] != "individual" or room["owner"] != user:
        raise ApiError(403, "Only the room owner can invite someone.")
    token = secrets.token_urlsafe(24)
    now = int(time.time())
    db.execute("DELETE FROM invites WHERE expires <= ?", (now,))
    db.execute("INSERT INTO invites VALUES (?, ?, ?)", (secret_hash(token), room["id"], now + 86400))
    return {"invite": token}


def accept_invite(db, user, data):
    code = secret_hash(text(data, "invite", 80))
    invite = db.execute("SELECT room FROM invites WHERE code = ? AND expires > ?",
                        (code, int(time.time()))).fetchone()
    if not invite:
        raise ApiError(404, "This invitation has expired or has already been used.")
    room = invite["room"]
    highwater = db.execute("SELECT COALESCE(MAX(id), 0) AS id FROM messages WHERE room = ?", (room,)).fetchone()["id"]
    joined = db.execute("INSERT OR IGNORE INTO members VALUES (?, ?, ?)", (room, user, highwater)).rowcount
    if joined:
        db.execute("DELETE FROM invites WHERE code = ?", (code,))
    return {"room": room}


def hide_room(db, user, data):
    room = room_access(db, user, text(data, "room", 100))
    if data.get("hidden") is True:
        db.execute("INSERT OR IGNORE INTO hidden VALUES (?, ?)", (user, room["id"]))
    elif data.get("hidden") is False:
        db.execute("DELETE FROM hidden WHERE user = ? AND room = ?", (user, room["id"]))
    else:
        raise ApiError(400, "Choose whether to hide or restore the room.")
    return {"rooms": list_rooms(db, user)}


def voice_join(db, user, data):
    room = room_access(db, user, text(data, "room", 100))
    if room["kind"] != "voice":
        raise ApiError(400, "Choose a voice room.")
    now = int(time.time())
    db.execute("DELETE FROM peers WHERE seen < ?", (now - VOICE_EXPIRY,))
    if db.execute("SELECT COUNT(*) FROM peers WHERE room = ?", (room["id"],)).fetchone()[0] >= 8:
        raise ApiError(409, "This voice room is full.")
    peer = secrets.token_urlsafe(12)
    db.execute("INSERT INTO peers VALUES (?, ?, ?, ?)", (peer, room["id"], user, now))
    sequence, _ = voice_audio.read(room["id"], peer, 2**63 - 1)
    caption_cursor, _, _ = captions.read(room["id"], 2**63 - 1)
    return {"peer": peer, "cursor": sequence, "captionCursor": caption_cursor,
            "captionsAvailable": captions.available}


def voice_peer(db, user, peer_id):
    row = db.execute("SELECT * FROM peers WHERE id = ? AND user = ? AND seen >= ?",
                     (peer_id, user, int(time.time()) - VOICE_EXPIRY)).fetchone()
    if not row:
        raise ApiError(404, "Your voice session ended. Join again to reconnect.")
    return row


def voice_poll(db, user, data):
    peer = voice_peer(db, user, text(data, "peer", 100))
    now = int(time.time())
    if peer["seen"] != now:
        db.execute("UPDATE peers SET seen = ? WHERE id = ?", (now, peer["id"]))
    peers = [dict(row) for row in db.execute("""
        SELECT peers.id, sessions.name FROM peers JOIN sessions ON sessions.id = peers.user
        WHERE peers.room = ? AND peers.seen >= ? ORDER BY peers.rowid
    """, (peer["room"], now - VOICE_EXPIRY))]
    sequence, frames = voice_audio.read(peer["room"], peer["id"], cursor(data))
    camera_version, camera_frames = voice_cameras.read(peers, peer["id"], cursor({"after": data.get("cameraAfter", 0)}))
    caption_cursor, lines, partial = captions.read(peer["room"], cursor({"after": data.get("captionAfter", 0)}))
    return {"peers": peers, "cursor": sequence, "frames": frames,
            "cameraCursor": camera_version, "cameras": camera_frames,
            "captionCursor": caption_cursor, "captions": lines, "partial": partial}


def voice_frame(db, user, data):
    peer = voice_peer(db, user, text(data, "peer", 100))
    audio = text(data, "audio", 4300)
    try:
        frame = base64.b64decode(audio, validate=True)
    except ValueError:
        raise ApiError(400, "Invalid audio frame.") from None
    if len(frame) != AUDIO_BYTES:
        raise ApiError(400, "Invalid audio frame length.")
    voice_audio.push(peer["room"], peer["id"], audio)
    if captions.available:
        name = db.execute("SELECT name FROM sessions WHERE id = ?", (user,)).fetchone()["name"]
        captions.submit(peer["room"], peer["id"], name, frame)
    return {}


def voice_leave(db, user, data):
    peer = text(data, "peer", 100)
    if db.execute("DELETE FROM peers WHERE id = ? AND user = ?", (peer, user)).rowcount:
        voice_audio.discard(peer)
        voice_cameras.stop(peer)
    return {}



def voice_camera(db, user, data):
    peer = voice_peer(db, user, text(data, "peer", 100))
    if data.get("enabled") is True:
        return {"camera": voice_cameras.start(peer["id"])}
    if data.get("enabled") is not False:
        raise ApiError(400, "Choose whether to turn on your camera.")
    voice_cameras.stop(peer["id"])
    return {}


def voice_photo(db, user, data):
    peer = voice_peer(db, user, text(data, "peer", 100))
    image = text(data, "image", 60000)
    try:
        decoded = base64.b64decode(image, validate=True)
    except ValueError:
        raise ApiError(400, "Invalid camera frame.") from None
    if not decoded.startswith(b"\xff\xd8") or not decoded.endswith(b"\xff\xd9"):
        raise ApiError(400, "Invalid camera frame.")
    voice_cameras.update(peer["id"], text(data, "camera", 40), image)
    return {}


def set_name(db, user, data):
    name = text(data, "name", 36)
    db.execute("UPDATE sessions SET name = ? WHERE id = ?", (name, user))
    return {"name": name}


GET_ROUTES = {
    **practice.GET_ROUTES,
    **study.GET_ROUTES,
    **uploads.GET_ROUTES,
    **discussion.GET_ROUTES,
    **themes.GET_ROUTES,
    "/api/rooms": lambda db, user, data: {"rooms": list_rooms(db, user)},
    "/api/messages": read_messages,
}
POST_ROUTES = {
    **practice.POST_ROUTES,
    **study.POST_ROUTES,
    **uploads.POST_ROUTES,
    **discussion.POST_ROUTES,
    **themes.POST_ROUTES,
    "/api/name": set_name,
    "/api/sync/progress": sync_data.progress,
    "/api/media/suggest/prepare": media_studio.prepare_suggestion,
    "/api/messages": post_message,
    "/api/individual": private_room,
    "/api/invites": make_invite,
    "/api/invites/accept": accept_invite,
    "/api/hidden": hide_room,
    "/api/voice/join": voice_join,
    "/api/voice/poll": voice_poll,
    "/api/voice/frame": voice_frame,
    "/api/voice/camera": voice_camera,
    "/api/voice/photo": voice_photo,
    "/api/voice/leave": voice_leave,
}


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(STATIC), **kwargs)

    def list_directory(self, path):
        self.send_error(404)
        return None

    def log_request(self, code="-", size="-"):
        frequent = ("/api/messages", "/api/voice/poll", "/api/voice/frame", "/api/voice/photo")
        if code != 200 or urlsplit(self.path).path not in frequent:
            super().log_request(code, size)

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Permissions-Policy", "microphone=(self), camera=(self)")
        super().end_headers()

    def connect(self):
        return connect(self.server.database)

    def feedback_service(self):
        return self.server.feedback

    def json_body_limit(self, large_request):
        return uploads.MAX_REQUEST if large_request else 65536

    def render_media(self, data):
        return media_studio.render(data)

    def reply_slot(self, user, provider):
        return helper_ai.reply_slot(user)

    def studio_suggestion(self, user, data):
        return media_studio.suggest(user, data)

    def normalize_session(self, db):
        jar = SimpleCookie()
        try:
            jar.load(self.headers.get("Cookie", ""))
        except CookieError:
            return None
        cookie = jar.get(COOKIE)
        if cookie and re.fullmatch(r"[\w-]{43}", cookie.value):
            session = db.execute("SELECT id, name FROM sessions WHERE id = ?",
                                 (secret_hash(cookie.value),)).fetchone()
            if session:
                return session
        return None

    def json_response(self, status, payload, token=None):
        content = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        ensure_secure = (self.headers.get("X-Forwarded-Proto", "").split(",")[0].strip() == "https"
                         or self.headers.get("Host", "").split(":")[0].endswith(".chatgpt.site"))
        if token:
            security = "; Secure" if ensure_secure else ""
            self.send_header("Set-Cookie", f"{COOKIE}={token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=2592000{security}")
        self.end_headers()
        self.wfile.write(content)

    def api(self, url, routes, data):
        try:
            with closing(self.connect()) as db, db:
                db.execute("BEGIN IMMEDIATE" if self.command == "POST" else "BEGIN")
                session = self.normalize_session(db)
                if url.path == "/api/session" and self.command == "POST":
                    token = None
                    if session:
                        name = session["name"]
                        user = session["id"]
                    else:
                        token = secrets.token_urlsafe(32)
                        name = "Guest " + secrets.token_hex(2).upper()
                        user = secret_hash(token)
                        db.execute("INSERT INTO sessions VALUES (?, ?)", (user, name))
                    response = {"name": name, "scope": sync_data.session_scope(user)}
                else:
                    token = None
                    if url.path not in routes:
                        raise ApiError(404, "This action is unavailable.")
                    if not session and url.path not in themes.PUBLIC_ROUTES:
                        raise ApiError(401, "Your browser session has ended. Reload to continue.")
                    response = sync_data.run(db, session["id"] if session else None, url.path, routes[url.path],
                                             data, self.headers.get("X-LCPC-Operation"), self.headers.get("X-LCPC-Scope"))
            self.json_response(200, response, token)
        except ApiError as error:
            self.json_response(error.status, {"error": str(error)})
        except sqlite3.Error:
            self.log_error("Community database operation failed")
            self.json_response(503, {"error": "Community is temporarily unavailable. Try again."})

    def helper_api(self, data):
        try:
            provider, mode, language, message = helper_ai.parse(data)
            room_id = text(data, "room", 100) if "room" in data else None
            if room_id:
                cursor(data)
            with closing(self.connect()) as db:
                session = self.normalize_session(db)
                if not session:
                    raise ApiError(401, "Your browser session has ended. Reload to continue.")
                user = session["id"]
                if room_id and room_access(db, user, room_id)["kind"] != "individual":
                    raise ApiError(400, "Use the AI helper in an individual room.")
            with self.reply_slot(user, provider):
                if provider in helper_ai.DIRECT_PROVIDERS:
                    reply = helper_ai.custom_reply(data)
                else:
                    reply = helper_ai.generate(data, provider, mode, language, message)
                if room_id:
                    with closing(self.connect()) as db, db:
                        db.execute("BEGIN IMMEDIATE")
                        room_access(db, user, room_id)
                        name = db.execute("SELECT name FROM sessions WHERE id = ?", (user,)).fetchone()["name"]
                        add_message(db, room_id, name, message, "person")
                        add_message(db, room_id, helper_ai.PROVIDERS[provider], reply, "helper")
                        response = read_messages(db, user, data)
                else:
                    response = {"reply": reply, "provider": helper_ai.PROVIDERS[provider]}
            self.json_response(200, response)
        except ApiError as error:
            self.json_response(error.status, {"error": str(error)})
        except sqlite3.Error:
            self.log_error("Helper database operation failed")
            self.json_response(503, {"error": "Community is temporarily unavailable. Try again."})

    def feedback_api(self, data):
        try:
            if self.command == "GET":
                response = self.feedback_service().list_issues(data)
            else:
                with closing(self.connect()) as db:
                    session = self.normalize_session(db)
                if not session:
                    raise ApiError(401, "Your browser session has ended. Reload to continue.")
                response = self.feedback_service().submit(session["id"], data)
            self.json_response(200, response)
        except ApiError as error:
            self.json_response(error.status, {"error": str(error)})
        except sqlite3.Error:
            self.log_error("Feedback database operation failed")
            self.json_response(503, {"error": "Feedback is temporarily unavailable. Try again."})

    def send_file(self, content, mime, name=None, *, preview=False):
        size = len(content)
        status = 200
        content_range = None
        requested = self.headers.get("Range") if preview else None
        if requested:
            match = re.fullmatch(r"bytes=([0-9]{0,12})-([0-9]{0,12})", requested)
            if match and any(match.groups()):
                low, high = match.groups()
                start = int(low) if low else max(0, size - int(high))
                end = min(int(high), size - 1) if low and high else size - 1
                if start <= end:
                    status = 206
                    content_range = f"bytes {start}-{end}/{size}"
                    content = content[start:end + 1]
            if not content_range:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{size}")
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
        self.send_response(status)
        self.send_header("Content-Type", mime)
        if name:
            self.send_header("Content-Disposition", "attachment; filename=download; filename*=UTF-8''" + quote(name, safe=""))
        if preview:
            self.send_header("Accept-Ranges", "bytes")
        if content_range:
            self.send_header("Content-Range", content_range)
        self.send_header("Content-Security-Policy", "sandbox; default-src 'none'")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        try:
            self.wfile.write(content)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def download_upload(self, file_id, *, preview=False):
        try:
            with closing(self.connect()) as db, db:
                db.execute("BEGIN" if preview else "BEGIN IMMEDIATE")
                session = self.normalize_session(db)
                if not session:
                    raise ApiError(404, "This file is unavailable.")
                file = uploads.download(db, session["id"], file_id, preview=preview)
            mime = "application/octet-stream"
            if preview:
                mime = uploads.media_type(file["name"], file["content"][:16])
                if not mime:
                    raise ApiError(404, "This file is unavailable.")
        except ApiError as error:
            self.json_response(error.status, {"error": str(error)})
            return
        except sqlite3.Error:
            self.log_error("Upload download failed")
            self.json_response(503, {"error": "This file is temporarily unavailable."})
            return
        self.send_file(file["content"], mime, None if preview else file["name"], preview=preview)

    def studio_api(self, data, *, render=False):
        try:
            with closing(self.connect()) as db:
                session = self.normalize_session(db)
                if not session:
                    raise ApiError(401, "Your browser session has ended. Reload to continue.")
            if render:
                content, mime, filename = self.render_media(data)
            else:
                result = self.studio_suggestion(session["id"], data)
        except ApiError as error:
            self.json_response(error.status, {"error": str(error)})
            return
        except (OSError, sqlite3.Error):
            self.log_error("Media Studio operation failed")
            self.json_response(503, {"error": "The media editor is temporarily unavailable."})
            return
        if render:
            self.send_file(content, mime, filename)
        else:
            self.json_response(200, result)

    def health(self):
        try:
            with closing(self.connect()) as db:
                db.execute("SELECT 1 FROM learning_entries LIMIT 1").fetchone()
        except sqlite3.Error:
            self.json_response(503, {"status": "unavailable"})
            return
        self.json_response(200, {"status": "ready"})

    def do_GET(self):
        url = urlsplit(self.path)
        if url.path == "/api/health":
            self.health()
        elif url.path == "/api/feedback":
            self.feedback_api({key: values[-1] for key, values in parse_qs(url.query).items()})
        elif url.path.startswith("/api/uploads/files/"):
            self.download_upload(url.path.removeprefix("/api/uploads/files/"))
        elif url.path.startswith("/api/uploads/media/"):
            self.download_upload(url.path.removeprefix("/api/uploads/media/"), preview=True)
        elif url.path.startswith("/api/"):
            self.api(url, GET_ROUTES, {key: values[-1] for key, values in parse_qs(url.query).items()})
        else:
            super().do_GET()

    def do_POST(self):
        if self.headers.get("Sec-Fetch-Site") == "cross-site" or self.headers.get_content_type() != "application/json":
            self.json_response(403, {"error": "That request is unavailable."})
            return
        url = urlsplit(self.path)
        saving_upload = url.path == "/api/uploads/save"
        rendering_media = url.path == "/api/media/render"
        large_request = saving_upload or rendering_media
        try:
            length = int(self.headers.get("Content-Length", "0"))
            limit = self.json_body_limit(large_request)
            if large_request and length > limit:
                self.json_response(413, {"error": "This request exceeds the upload size limit."})
                return
            if not 0 < length <= limit:
                raise ValueError
            data = json.loads(self.rfile.read(length))
            if not isinstance(data, dict):
                raise ValueError
        except (ValueError, UnicodeError):
            self.json_response(400, {"error": "Invalid request."})
            return
        if saving_upload:
            try:
                data = uploads.prepare(data)
            except ApiError as error:
                self.json_response(error.status, {"error": str(error)})
                return
        if url.path == "/api/feedback":
            self.feedback_api(data)
        elif url.path == "/api/helper":
            self.helper_api(data)
        elif rendering_media or url.path == "/api/media/suggest":
            self.studio_api(data, render=rendering_media)
        else:
            self.api(url, POST_ROUTES, data)


def main():
    global captions
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", default=3000, type=int)
    parser.add_argument("--database", default=ROOT / ".community" / "rooms.sqlite3", type=Path)
    args = parser.parse_args()
    args.database.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    with closing(connect(args.database)) as db, db:
        db.execute("PRAGMA journal_mode=WAL")
        db.executescript(SCHEMA + practice.SCHEMA + study.SCHEMA + feedback.SCHEMA + uploads.SCHEMA + discussion.SCHEMA + themes.SCHEMA + sync_data.SCHEMA)
        uploads.migrate(db)
        db.executemany("INSERT OR IGNORE INTO rooms VALUES (?, ?, ?, ?)", ROOMS)
    captions = Captions(RUNTIME)
    with ThreadingHTTPServer(("0.0.0.0", args.port), Handler) as server:
        server.database = args.database
        server.feedback = feedback.Feedback(args.database)
        server.serve_forever()


if __name__ == "__main__":
    main()
