"""
Shared Core — Community server
What it does: Serves the site, and answers requests about rooms, invites, messages and voice.
Branch: main
Connects to: api/index.py, api_validation.py, and the other files in community/
"""
import argparse
import base64
from collections import deque
from contextlib import closing
from http.cookies import CookieError, SimpleCookie
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import hashlib
import hmac
from io import BytesIO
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
import chat_bridge
import discussion
import feedback
import governance
import guest_cleanup
import helper_ai
import homepage_layouts
import media_studio
import practice
import people
import identity
import speed_limits
import study
import sync_data
import themes
import town_square
import uploads

ROOT = Path(__file__).resolve().parents[1]
STATIC_DIRS = (
    ROOT / "site" / "home",
    ROOT / "site" / "atlas",
    ROOT / "site" / "explore",
    ROOT / "site" / "workshop",
    ROOT / "site" / "games",
    ROOT / "site" / "rooms",
    ROOT / "site" / "shared",
    ROOT / "prototype",
)
STATIC = STATIC_DIRS[0]
VOICE_EXPIRY = 25
AUDIO_BYTES = 3200
AUDIO_TTL = 2
COOKIE = "one_step_session"
RUNTIME = ROOT / ".community"
new_guests = speed_limits.NewGuests()
captions = None

SCHEMA = speed_limits.SCHEMA + """
CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rooms (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, owner TEXT
);
CREATE TABLE IF NOT EXISTS room_destinations (
    room TEXT PRIMARY KEY, provider TEXT NOT NULL, link TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS members (
    room TEXT NOT NULL, user TEXT NOT NULL, after_id INTEGER NOT NULL, PRIMARY KEY (room, user)
);
CREATE INDEX IF NOT EXISTS members_user ON members (user);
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
""" + chat_bridge.SCHEMA

ROOMS = [
    ("general", "General", "shared", None),
    ("learning", "Learning together", "shared", None),
    ("daily-life", "Daily life", "shared", None),
    ("study-room", "Study room", "voice", None),
    ("coffee-room", "Coffee chat", "voice", None),
]

MESSAGES_PER_PAGE = 100
MEDIA_CACHE_SECONDS = 86400
LAST_POSSIBLE_MESSAGE = 2**63 - 1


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
        if peer not in self.feeds or not isinstance(token, str) or not hmac.compare_digest(self.feeds[peer][0], token):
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
    # Treat CLI values as local filenames, even on SQLite builds with URI support.
    filename = ":memory:" if path == ":memory:" else Path(path).absolute()
    db = sqlite3.connect(filename, timeout=8, uri=False)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    return db


def room_access(db, user, room_id):
    room = db.execute("""
        SELECT rooms.id, rooms.name, rooms.owner, destination.provider, destination.link,
               CASE WHEN dm.room IS NOT NULL THEN 'direct' ELSE rooms.kind END AS kind, members.after_id
        FROM rooms LEFT JOIN members ON members.room = rooms.id AND members.user = ?
        LEFT JOIN room_destinations destination ON destination.room = rooms.id
        LEFT JOIN direct_rooms dm ON dm.room = rooms.id
        WHERE rooms.id = ? AND (rooms.kind IN ('shared','voice') OR members.user IS NOT NULL)
    """, (user, room_id)).fetchone()
    if room is None:
        raise ApiError(404, "This room is unavailable.")
    return room


def _attach_device(row):
    item = dict(row)
    device = people.decode_device(item.pop("device_json", None))
    if device:
        item["device"] = device
    if chat_bridge.is_connected(item.get("provider"), item.get("link")):
        item["bridged"] = True
    return item


def list_rooms(db, user):
    cutoff = int(time.time()) - people.PRESENT
    return [_attach_device(row) for row in db.execute(f"""
        SELECT rooms.id, COALESCE(peer.name, rooms.name) AS name, destination.provider, destination.link,
               CASE WHEN dm.room IS NOT NULL THEN 'direct' ELSE rooms.kind END AS kind,
               profile.handle, profile.logo,
               CASE WHEN profile.presence = 'hidden' THEN NULL
                    WHEN profile.presence = 'online' AND live.seen >= ? THEN 'online'
                    WHEN profile.user IS NOT NULL THEN 'offline' END AS presence,
               CASE WHEN profile.presence='online' AND live.seen >= ? AND prefs.share_interface=1
                    THEN CASE WHEN live.section='cli' THEN 'cli' ELSE 'gui' END END AS interface,
               CASE WHEN ud.visible = 1 THEN ud.badge_json END AS device_json,
               rooms.owner IS ? AS owned, hidden.room IS NOT NULL AS hidden
        FROM rooms
        LEFT JOIN members ON members.room = rooms.id AND members.user = ?
        LEFT JOIN hidden ON hidden.room = rooms.id AND hidden.user = ?
        LEFT JOIN room_destinations destination ON destination.room = rooms.id
        LEFT JOIN direct_rooms dm ON dm.room = rooms.id
        LEFT JOIN sessions peer ON peer.id = CASE WHEN dm.first_user = members.user
             THEN dm.second_user ELSE dm.first_user END
        LEFT JOIN accounts profile ON profile.user = peer.id
        LEFT JOIN {people.PUBLIC_PRESENCE} live ON live.user = peer.id
        LEFT JOIN presence_preferences prefs ON prefs.user = peer.id
        LEFT JOIN user_devices ud ON ud.user = peer.id
        WHERE rooms.kind IN ('shared','voice') OR members.user IS NOT NULL
        ORDER BY rooms.rowid
    """, (cutoff, cutoff, user, user, user))]


def add_message(db, room_id, name, body, kind, user=None):
    result = db.execute("INSERT INTO messages (room, author, body, kind, created) VALUES (?, ?, ?, ?, ?) RETURNING id",
                        (room_id, name, body, kind, int(time.time() * 1000))).fetchone()
    if user:
        db.execute("INSERT INTO message_profiles VALUES (?,?)", (result["id"], user))


def local_room(db, user, data):
    """External rooms have no second conversation or call on this site."""
    room = room_access(db, user, text(data, "room", 100))
    if room["provider"]:
        raise ApiError(400, "Open this room on its hosting platform.")
    return room


def bridged_room(db, user, data):
    room = room_access(db, user, text(data, "room", 100))
    if not chat_bridge.is_connected(room["provider"], room["link"]):
        raise ApiError(400, "This room is not connected to Discord or Telegram.")
    return room


def read_messages(db, user, data):
    return room_messages(db, local_room(db, user, data), data)


def room_messages(db, room, data):
    """A room opens with its newest messages. "after" asks for what came since, "before" for older ones."""
    joined_after = room["after_id"] or 0
    after = max(cursor(data), joined_after)
    before = cursor({"after": data.get("before", 0)})
    cutoff = int(time.time()) - people.PRESENT
    newest_first = bool(before) or after == joined_after
    if newest_first:
        # One extra message tells us whether there are even older ones.
        limits, order, amount = "m.id > ? AND m.id < ?", "DESC", MESSAGES_PER_PAGE + 1
        positions = (joined_after, before or LAST_POSSIBLE_MESSAGE)
    else:
        limits, order, amount = "m.id > ?", "ASC", MESSAGES_PER_PAGE
        positions = (after,)
    rows = db.execute(f"""
        SELECT m.id, m.author, m.body, m.kind, m.created, a.handle, a.logo,
               CASE WHEN a.presence = 'online' AND p.seen >= ? THEN 'online'
                    WHEN a.presence = 'offline' OR a.presence = 'online' THEN 'offline' END AS presence,
               CASE WHEN ud.visible = 1 THEN ud.badge_json END AS device_json
        FROM messages m LEFT JOIN message_profiles profile ON profile.message = m.id
        LEFT JOIN accounts a ON a.user = profile.user AND a.discoverable = 1
        LEFT JOIN {people.PUBLIC_PRESENCE} p ON p.user = a.user
        LEFT JOIN user_devices ud ON ud.user = profile.user
        WHERE m.room = ? AND {limits} ORDER BY m.id {order} LIMIT ?
    """, (cutoff, room["id"], *positions, amount)).fetchall()
    if not newest_first:
        return {"messages": [_attach_device(row) for row in rows]}
    return {"messages": [_attach_device(row) for row in reversed(rows[:MESSAGES_PER_PAGE])],
            "hasEarlier": len(rows) > MESSAGES_PER_PAGE}


def post_message(db, user, data):
    room = local_room(db, user, data)
    body = text(data, "message", 1500)
    if data.get("helper") is not None:
        raise ApiError(400, "Reload the page to use the live AI helper.")
    chat_bridge.check_sending_limit(db, room["id"], user, chat_bridge.SITE_MESSAGES_PER_MINUTE)
    name = db.execute("SELECT name FROM sessions WHERE id = ?", (user,)).fetchone()["name"]
    add_message(db, room["id"], name, body, "person", user)
    return read_messages(db, user, data)


def private_room(db, user, data):
    name = text(data, "name", 60)
    room_id = secrets.token_urlsafe(12)
    db.execute("INSERT INTO rooms VALUES (?, ?, 'individual', ?)", (room_id, name, user))
    db.execute("INSERT INTO members VALUES (?, ?, 0)", (room_id, user))
    return {"room": room_id}


def room_destination(data, kind):
    provider = data.get("provider", "site")
    if provider == "site":
        return None
    link = text(data, "link", 320)
    # Discord invite codes and direct links to a specific server channel.
    discord = r"https://(?:discord\.gg/[\w-]+|discord\.com/(?:invite/[\w-]+|channels/[0-9]+/[0-9]+))/?"
    # Telegram group invites and public usernames.
    telegram = r"https://t\.me/(?:\+[\w-]+|joinchat/[\w-]+|[A-Za-z][A-Za-z0-9_]{3,31})/?"
    # Telegram group call and video chat links.
    call = r"https://t\.me/(?:call/[\w-]+|[A-Za-z][A-Za-z0-9_]{3,31}\?videochat(?:=[\w-]+)?)"
    if provider == "discord" and re.fullmatch(discord, link, re.ASCII):
        return link.rstrip("/")
    if provider == "telegram":
        if re.fullmatch(telegram, link, re.ASCII):
            return link.rstrip("/")
        if kind == "voice" and re.fullmatch(call, link, re.ASCII):
            return link
    raise ApiError(400, "Use a Discord invite or channel link, or a Telegram group or call link matching the room type.")


def public_room(db, user, data):
    if not people.profile(db, user)["account"]:
        raise ApiError(403, "Sign in to start a public room.")
    kind = data.get("kind")
    if kind not in ("shared", "voice"):
        raise ApiError(400, "Choose a public chat or voice room.")
    link = room_destination(data, kind)
    if link and db.execute("SELECT 1 FROM room_destinations WHERE link = ?", (link,)).fetchone():
        raise ApiError(409, "That room is already listed.")
    room = secrets.token_urlsafe(12)
    db.execute("INSERT INTO rooms VALUES (?,?,?,?)", (room, text(data, "name", 60), kind, user))
    if link:
        db.execute("INSERT INTO room_destinations VALUES (?,?,?)", (room, data["provider"], link))
    return {"room": room}


def delete_room(db, user, data):
    room = room_access(db, user, text(data, "room", 100))
    room_id = room["id"]
    if room["kind"] == "individual" and room["owner"] != user:
        raise ApiError(403, "Only the owner can delete this room.")
    if room["kind"] == "direct":
        raise ApiError(403, "Direct messages can be hidden.")
    if room["kind"] in ("shared", "voice"):
        if not people.profile(db, user)["account"]:
            raise ApiError(403, "Sign in to vote on a public room.")
        if data.get("remove") is True:
            db.execute("DELETE FROM room_votes WHERE room = ? AND user = ?", (room_id, user))
        else:
            # Ten votes remove a room for everyone, so this follows the same rule as Votes.
            governance.Governance(None).require_voter(db, user, int(time.time()))
            db.execute("INSERT OR IGNORE INTO room_votes VALUES (?,?)", (room_id, user))
        total = db.execute("SELECT COUNT(*) FROM room_votes WHERE room = ?", (room_id,)).fetchone()[0]
        if total < 10:
            return {"deleted": False, "votes": total, "voted": data.get("remove") is not True}
        db.execute("INSERT OR IGNORE INTO archived_rooms VALUES (?)", (room_id,))
    db.execute("DELETE FROM message_profiles WHERE message IN (SELECT id FROM messages WHERE room = ?)", (room_id,))
    for table in ("members", "invites", "hidden", "messages", "peers", "room_votes", "room_destinations",
                  "bridge_rooms", "bridge_messages"):
        db.execute(f"DELETE FROM {table} WHERE room = ?", (room_id,))
    db.execute("DELETE FROM rooms WHERE id = ?", (room_id,))
    return {"deleted": True, "rooms": list_rooms(db, user)}


def vote_status(db, user, data):
    room = room_access(db, user, text(data, "room", 100))
    if room["kind"] not in ("shared", "voice"):
        raise ApiError(404, "This room has no public vote.")
    result = db.execute("SELECT COUNT(*) AS votes, COALESCE(MAX(user = ?),0) AS voted FROM room_votes WHERE room = ?",
                        (user, room["id"])).fetchone()
    return dict(result)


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


def callable_room(db, user, data):
    """Voice rooms have calls. Connected Discord and Telegram rooms get a call on this site too."""
    room = room_access(db, user, text(data, "room", 100))
    if chat_bridge.is_connected(room["provider"], room["link"]):
        return room
    room = local_room(db, user, data)
    if room["kind"] != "voice":
        raise ApiError(400, "Choose a voice room.")
    return room


def voice_join(db, user, data):
    room = callable_room(db, user, data)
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
    peers = [_attach_device(row) for row in db.execute("""
        SELECT peers.id, sessions.name,
               CASE WHEN ud.visible = 1 THEN ud.badge_json END AS device_json
        FROM peers JOIN sessions ON sessions.id = peers.user
        LEFT JOIN user_devices ud ON ud.user = peers.user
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
    **homepage_layouts.GET_ROUTES,
    **town_square.GET_ROUTES,
    "/api/rooms": lambda db, user, data: {"rooms": list_rooms(db, user)},
    "/api/messages": read_messages,
    "/api/account/options": lambda db, user, data: identity.options(db, user),
    "/api/profile": lambda db, user, data: people.profile(db, user),
    "/api/people/search": people.search,
    "/api/rooms/votes": vote_status,
}
POST_ROUTES = {
    **practice.POST_ROUTES,
    **study.POST_ROUTES,
    **uploads.POST_ROUTES,
    **discussion.POST_ROUTES,
    **themes.POST_ROUTES,
    **homepage_layouts.POST_ROUTES,
    **town_square.POST_ROUTES,
    "/api/name": set_name,
    "/api/sync/progress": sync_data.progress,
    "/api/media/suggest/prepare": media_studio.prepare_suggestion,
    "/api/messages": post_message,
    "/api/individual": private_room,
    "/api/invites": make_invite,
    "/api/invites/accept": accept_invite,
    "/api/hidden": hide_room,
    "/api/presence": people.ping,
    "/api/device": people.update_device,
    "/api/profile/settings": people.settings,
    "/api/direct/start": people.direct,
    "/api/rooms/create": public_room,
    "/api/rooms/delete": delete_room,
    "/api/voice/join": voice_join,
    "/api/voice/poll": voice_poll,
    "/api/voice/frame": voice_frame,
    "/api/voice/camera": voice_camera,
    "/api/voice/photo": voice_photo,
    "/api/voice/leave": voice_leave,
}


# These count people, so they need to know how old a GitHub account is.
VOTER_ROUTES = frozenset({"/api/rooms/delete", "/api/square/stewards/approve"})


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(STATIC), **kwargs)

    def translate_path(self, path):
        clean = urlsplit(path).path.lstrip("/")
        if clean in ("vendor/three.module.js", "vendor/three.core.js"):
            return str(ROOT / "node_modules" / "three" / "build" / Path(clean).name)
        target_name = clean or "index.html"
        if target_name.endswith("/"):
            target_name += "index.html"
        for folder in STATIC_DIRS:
            root_path = folder.resolve()
            candidate = (root_path / target_name).resolve()
            if candidate.is_relative_to(root_path) and candidate.is_file():
                return str(candidate)
        return super().translate_path(path)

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

    def governance_service(self):
        return self.server.governance

    def network_address(self):
        return self.client_address[0]

    def json_body_limit(self, large_request):
        return uploads.MAX_REQUEST if large_request else 65536

    def reply_slot(self, user, provider):
        return helper_ai.reply_slot(user)

    def studio_suggestion(self, user, data):
        return media_studio.suggest(user, data)

    def presence_key(self):
        # Never accept the roster key from the client payload or return it to other visitors.
        cookie = SimpleCookie(self.headers.get("Cookie", ""))[COOKIE]
        return secret_hash(cookie.value)

    def normalize_session(self, db):
        jar = SimpleCookie()
        try:
            jar.load(self.headers.get("Cookie", ""))
        except CookieError:
            return None
        cookie = jar.get(COOKIE)
        if cookie and cookie.value.startswith(("a_", "c_")):
            return people.account_session(db, cookie.value)
        if cookie and re.fullmatch(r"[\w-]{43}", cookie.value):
            session = db.execute("SELECT id, name, 'gui' AS client FROM sessions WHERE id = ? AND NOT EXISTS (SELECT 1 FROM accounts WHERE user = sessions.id)",
                                 (secret_hash(cookie.value),)).fetchone()
            if session:
                return session
        return None

    def json_response(self, status, payload, token=None, cache_control="no-store"):
        # Escape markup delimiters without changing the decoded JSON values.
        content = json.dumps(payload, ensure_ascii=False).translate({
            ord("<"): r"\u003c", ord(">"): r"\u003e", ord("&"): r"\u0026",
        }).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", cache_control)
        ensure_secure = (self.headers.get("X-Forwarded-Proto", "").split(",")[0].strip() == "https"
                         or self.headers.get("Host", "").split(":")[0].endswith(".chatgpt.site"))
        if token is not None:
            security = "; Secure" if ensure_secure else ""
            age = people.LIFETIME if token else 0
            self.send_header("Set-Cookie", f"{COOKIE}={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={age}{security}")
        self.end_headers()
        self.wfile.write(content)

    def legacy_sign_in(self, db, session, account):
        if identity.github_linked(db, account):
            raise ApiError(409, "Sign in with your linked GitHub account.")
        if identity.github_credentials():
            return identity.github_start(db, session["id"], identity.base_origin(self), account), None
        return people.profile(db, account), people.session_token(db, account)

    def look_up_account_date(self):
        """Ask GitHub before the write starts, because nobody else can write while GitHub answers."""
        with closing(self.connect()) as db:
            session = self.normalize_session(db)
            if session:
                self.governance_service().account_created(db, session["id"])

    def api(self, url, routes, data):
        try:
            if self.command == "POST" and url.path in VOTER_ROUTES:
                self.look_up_account_date()
            with closing(self.connect()) as db, db:
                needs_write_lock = self.command == "POST" and url.path != "/api/session"
                db.execute("BEGIN IMMEDIATE" if needs_write_lock else "BEGIN")
                session = self.normalize_session(db)
                status = 200
                if session and needs_write_lock:
                    speed_limits.count_route(db, session["id"], url.path, int(time.time()))
                if url.path == "/api/account/login" and self.command == "POST" and session:
                    response, account, status = people.authenticate_legacy(db, data)
                    token = None
                    if account:
                        response, token = self.legacy_sign_in(db, session, account)
                elif url.path == "/api/account/provider" and self.command == "POST" and session:
                    if data.get("provider") != "github":
                        raise ApiError(404, "Sign in with GitHub.")
                    user = session["id"]
                    account = user if people.profile(db, user)["account"] else None
                    response, token = identity.github_start(db, user, identity.base_origin(self), account), None
                elif url.path == "/api/account/passkey/begin" and session and self.command == "POST":
                    response, token = identity.passkey_start(db, session["id"], identity.base_origin(self)), None
                elif url.path == "/api/account/passkey/finish" and session and self.command == "POST":
                    account = identity.passkey_account(db, session["id"], data, identity.base_origin(self))
                    response, token = self.legacy_sign_in(db, session, account)
                elif url.path == "/api/account/logout" and self.command == "POST":
                    jar = SimpleCookie(self.headers.get("Cookie", ""))
                    current = jar.get(COOKIE)
                    if current and current.value.startswith(("a_", "c_")):
                        db.execute("DELETE FROM account_sessions WHERE digest = ?", (secret_hash(current.value),))
                    response, token = {}, ""
                elif url.path == "/api/session" and self.command == "POST":
                    token = None
                    if session:
                        name = session["name"]
                        user = session["id"]
                    else:
                        new_guests.count(self.network_address(), int(time.time()))
                        token = secrets.token_urlsafe(32)
                        name = "Guest " + secrets.token_hex(2).upper()
                        user = secret_hash(token)
                        db.execute("INSERT INTO sessions VALUES (?, ?)", (user, name))
                        guest_cleanup.remember_guest(db, user, int(time.time()))
                    response = {"name": name, "scope": sync_data.session_scope(user),
                                "account": people.profile(db, user)["account"]}
                    if data.get("includeRooms"):
                        response["rooms"] = list_rooms(db, user)
                else:
                    token = None
                    if url.path not in routes:
                        raise ApiError(404, "This action is unavailable.")
                    if not session and url.path not in (themes.PUBLIC_ROUTES | homepage_layouts.PUBLIC_ROUTES | town_square.PUBLIC_ROUTES):
                        raise ApiError(401, "Your browser session has ended. Reload to continue.")
                    if url.path == "/api/presence":
                        data = {**data, "_session_interface": session["client"],
                                "_presence_session": self.presence_key()}
                    response = sync_data.run(db, session["id"] if session else None, url.path, routes[url.path],
                                             data, self.headers.get("X-LCPC-Operation"), self.headers.get("X-LCPC-Scope"))
                if session and token is not None:
                    people.end_presence_session(db, session["id"], self.presence_key())
            self.json_response(status, response, token)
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
                        add_message(db, room_id, name, message, "person", user)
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
                    profile = people.profile(db, session["id"])
                    requester_name = profile.get("handle") or profile.get("name") or "Community member"
                response = self.feedback_service().submit(
                    session["id"],
                    data,
                    requester_name=requester_name,
                    governance_service=self.governance_service(),
                )
            self.json_response(200, response)
        except ApiError as error:
            self.json_response(error.status, {"error": str(error)})
        except sqlite3.Error:
            self.log_error("Feedback database operation failed")
            self.json_response(503, {"error": "Feedback is temporarily unavailable. Try again."})

    def bridge_api(self, data):
        """Read or send messages in a room that is connected to Discord or Telegram."""
        try:
            cursor(data)
            with closing(self.connect()) as db:
                session = self.normalize_session(db)
                if not session:
                    raise ApiError(401, "Your browser session has ended. Reload to continue.")
                room = bridged_room(db, session["id"], data)
            reachable = True
            if self.command == "POST":
                chat_bridge.post_message(self.connect, room["id"], room["provider"], session["id"], data)
            elif room["provider"] == "discord":
                reachable = chat_bridge.refresh_discord(self.connect, room["id"])
            with closing(self.connect()) as db:
                response = room_messages(db, room, data)
            self.json_response(200, {**response, "reachable": reachable})
        except ApiError as error:
            self.json_response(error.status, {"error": str(error)})
        except sqlite3.Error:
            self.log_error("Chat bridge database operation failed")
            self.json_response(503, {"error": "Community is temporarily unavailable. Try again."})

    def telegram_delivery(self, data):
        try:
            chat_bridge.receive_telegram(self.connect, self.headers.get("X-Telegram-Bot-Api-Secret-Token", ""), data)
            self.json_response(200, {})
        except ApiError as error:
            self.json_response(error.status, {"error": str(error)})
        except sqlite3.Error:
            # Telegram delivers the message again later when it gets an error.
            self.log_error("Telegram delivery could not be saved")
            self.json_response(503, {"error": "Try again later."})

    def governance_api(self, path, data):
        try:
            with closing(self.connect()) as db:
                session = self.normalize_session(db)
                user = session["id"] if session else None
                service = self.governance_service()
                if self.command == "GET":
                    sync = data.get("sync", "1") != "0"
                    fresh = data.get("fresh") == "1"
                    response = service.list_proposals(db, user, sync=sync, fresh=fresh)
                    if response["waitingNote"]:
                        # The page writes this date in the person's own language.
                        response["votingOpensAt"] = service.saved_account_date(db, user) + governance.ACCOUNT_AGE_TO_VOTE
                    response["canHold"] = response["canVote"] and town_square.can_hold_votes(db, user)
                else:
                    if not user:
                        raise ApiError(401, "Your browser session has ended. Reload to continue.")
                    if path == "/api/governance/vote":
                        response = service.cast_vote(db, user, data)
                    elif path == "/api/governance/owner":
                        response = service.owner_action(db, user, data)
                    elif path == "/api/governance/hold":
                        response = service.steward_hold(db, user, data, is_steward=town_square.can_hold_votes(db, user))
                    elif path == "/api/governance/propose":
                        response = {"proposal": service.create_local_proposal(db, user, data)}
                    elif path == "/api/governance/finalize":
                        service.finalize_due(db)
                        response = service.list_proposals(db, user, sync=False)
                    else:
                        raise ApiError(404, "This governance action is unavailable.")
            self.json_response(200, response)
        except ApiError as error:
            self.json_response(error.status, {"error": str(error)})
        except sqlite3.Error:
            self.log_error("Governance database operation failed")
            self.json_response(503, {"error": "Live voting is temporarily unavailable. Try again."})

    def send_file(self, content, name, *, preview=False):
        # Only recognized media may be displayed inline. Arbitrary attachments
        # always download as opaque bytes, regardless of their extension.
        mime = "application/octet-stream"
        if preview:
            mime = uploads.media_type(name, content[:16])
            if not mime:
                self.json_response(404, {"error": "This file is unavailable."})
                return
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
        if not preview:
            name = name.replace("\r", "").replace("\n", "")
            self.send_header("Content-Disposition", "attachment; filename=download; filename*=UTF-8''" + quote(name, safe=""))
        if preview:
            self.send_header("Accept-Ranges", "bytes")
        if content_range:
            self.send_header("Content-Range", content_range)
        self.send_header("Content-Security-Policy", "sandbox; default-src 'none'")
        # A saved file never changes, so the visitor's own browser may keep pictures and videos for a day.
        # "private" keeps them out of shared caches. "Vary: Cookie" asks again after someone signs in or out.
        self.send_header("Cache-Control", f"private, max-age={MEDIA_CACHE_SECONDS}" if preview else "no-store")
        if preview:
            self.send_header("Vary", "Cookie")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        try:
            with BytesIO(content) as source:
                self.copyfile(source, self.wfile)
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
        except ApiError as error:
            self.json_response(error.status, {"error": str(error)})
            return
        except sqlite3.Error:
            self.log_error("Upload download failed")
            self.json_response(503, {"error": "This file is temporarily unavailable."})
            return
        self.send_file(file["content"], file["name"], preview=preview)

    def studio_api(self, data):
        try:
            with closing(self.connect()) as db:
                session = self.normalize_session(db)
                if not session:
                    raise ApiError(401, "Your browser session has ended. Reload to continue.")
            result = self.studio_suggestion(session["id"], data)
        except ApiError as error:
            self.json_response(error.status, {"error": str(error)})
            return
        except (OSError, sqlite3.Error):
            self.log_error("Studio suggestion failed")
            self.json_response(503, {"error": "The Studio helper is temporarily unavailable."})
            return
        self.json_response(200, result)

    def health(self):
        try:
            with closing(self.connect()) as db:
                db.execute("SELECT 1 FROM learning_entries LIMIT 1").fetchone()
        except sqlite3.Error:
            self.json_response(503, {"status": "unavailable"})
            return
        self.json_response(200, {"status": "ready"}, cache_control="public, s-maxage=30, stale-while-revalidate=60")

    def device_auth(self, path, data):
        try:
            with closing(self.connect()) as db:
                session = self.normalize_session(db)
                if not session or people.profile(db, session["id"])["account"]:
                    raise ApiError(401, "Start with a fresh terminal session.")
                user = session["id"]
            if path == "/api/account/device/start":
                self.device_start(user)
            else:
                # The desktop app uses this flow too, so GitHub sign-in happens in the real
                # browser (Google, passkeys, 2FA all work there). It gets a normal app session.
                self.device_poll(user, text(data, "state", 80), app=data.get("app") is True)
        except ApiError as error:
            self.json_response(error.status, {"error": str(error)})
        except sqlite3.Error:
            self.json_response(503, {"error": "Terminal sign-in is temporarily unavailable."})

    def device_start(self, user):
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            speed_limits.count_route(db, user, "/api/account/device/start", int(time.time()))
        code, user_code, expires, interval = identity.device_start()
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            db.execute("DELETE FROM identity_challenges WHERE user=? AND purpose='device'", (user,))
            details = {"code": code, "interval": interval, "next": int(time.time()) + interval}
            state = identity.reserve(db, user, "device", json.dumps(details), expires)
        self.json_response(200, {"state": state, "userCode": user_code, "interval": interval,
                                 "expiresIn": expires, "verificationUrl": "https://github.com/login/device"})

    def device_poll(self, user, state, app=False):
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            details, wait = identity.device_poll(db, user, state)
        if not details:
            self.json_response(200, {"pending": True, "interval": wait})
            return
        subject, status = identity.device_subject(details["code"])
        if status == "slow_down":
            wait += 5
            details["interval"] = wait
            details["next"] = int(time.time()) + wait
            with closing(self.connect()) as db, db:
                db.execute("BEGIN IMMEDIATE")
                identity.save_device_poll(db, user, state, details)
        if not subject:
            self.json_response(200, {"pending": True, "interval": wait})
            return
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            identity.read_challenge(db, user, "device", state)
            token = identity.connect_github(db, user, subject, None, cli=not app)
            # Device sign-in starts with a guest. Its user ID is already the guest cookie digest.
            people.end_presence_session(db, user, user)
        self.json_response(200, {"pending": False}, token)

    def oauth_callback(self, url):
        params = {key: values[-1] for key, values in parse_qs(url.query).items()}
        try:
            with closing(self.connect()) as db, db:
                db.execute("BEGIN IMMEDIATE")
                session = self.normalize_session(db)
                if not session:
                    raise ApiError(401, "Sign-in session expired.")
                user = session["id"]
                state = json.loads(identity.read_challenge(db, user, "github", text(params, "state", 80)))
            subject = identity.github_subject(text(params, "code", 512), state["verifier"], identity.base_origin(self))
            with closing(self.connect()) as db, db:
                db.execute("BEGIN IMMEDIATE")
                token = identity.connect_github(db, user, subject, state["account"])
                people.end_presence_session(db, user, self.presence_key())
            self.send_response(303)
            self.send_header("Location", "/account.html?connected=1")
            scheme = self.headers.get("X-Forwarded-Proto", "").split(",")[0]
            secure = "" if identity.base_origin(self).startswith("http:") and scheme != "https" else "; Secure"
            self.send_header("Set-Cookie", f"{COOKIE}={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={people.LIFETIME}{secure}")
        except (ApiError, KeyError, sqlite3.Error, ValueError) as error:
            reason = "linked" if isinstance(error, ApiError) and error.status == 409 else "github"
            self.send_response(303)
            self.send_header("Location", "/account.html?error=" + reason)
        self.send_header("Cache-Control", "no-store")
        self.end_headers()

    def do_GET(self):
        url = urlsplit(self.path)
        if url.path == "/api/health":
            self.health()
        elif url.path == identity.GITHUB_CALLBACK:
            self.oauth_callback(url)
        elif url.path == "/api/feedback":
            self.feedback_api({key: values[-1] for key, values in parse_qs(url.query).items()})
        elif url.path == "/api/governance":
            self.governance_api(url.path, {key: values[-1] for key, values in parse_qs(url.query).items()})
        elif url.path == "/api/bridge/messages":
            self.bridge_api({key: values[-1] for key, values in parse_qs(url.query).items()})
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
        try:
            length = int(self.headers.get("Content-Length", "0"))
            limit = self.json_body_limit(saving_upload)
            if saving_upload and length > limit:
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
        if url.path in ("/api/account/device/start", "/api/account/device/poll"):
            self.device_auth(url.path, data)
        elif url.path == "/api/feedback":
            self.feedback_api(data)
        elif url.path.startswith("/api/governance/"):
            self.governance_api(url.path, data)
        elif url.path == "/api/bridge/messages":
            self.bridge_api(data)
        elif url.path == chat_bridge.WEBHOOK_PATH:
            self.telegram_delivery(data)
        elif url.path == "/api/helper":
            self.helper_api(data)
        elif url.path == "/api/media/suggest":
            self.studio_api(data)
        else:
            self.api(url, POST_ROUTES, data)


def main():
    global captions
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", default=3000, type=int)
    parser.add_argument("--database", default=ROOT / ".community" / "rooms.sqlite3", type=Path)
    args = parser.parse_args()
    args.database = args.database.absolute()
    args.database.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    with closing(connect(args.database)) as db, db:
        db.execute("PRAGMA journal_mode=WAL")
        db.executescript(SCHEMA + practice.SCHEMA + study.SCHEMA + people.SCHEMA + identity.SCHEMA + feedback.SCHEMA + governance.SCHEMA + town_square.SCHEMA + homepage_layouts.SCHEMA + uploads.SCHEMA + discussion.SCHEMA + themes.SCHEMA + sync_data.SCHEMA)
        uploads.migrate(db)
        governance.migrate(db)
        themes.migrate(db)
        guest_cleanup.migrate(db)
        db.executemany("INSERT OR IGNORE INTO rooms VALUES (?, ?, ?, ?)", ROOMS)
        db.execute("DELETE FROM rooms WHERE id IN (SELECT id FROM archived_rooms)")
    captions = Captions(RUNTIME)
    with ThreadingHTTPServer(("0.0.0.0", args.port), Handler) as server:
        server.database = args.database
        server.feedback = feedback.Feedback(args.database)
        server.governance = governance.Governance(args.database)
        server.serve_forever()


if __name__ == "__main__":
    main()
