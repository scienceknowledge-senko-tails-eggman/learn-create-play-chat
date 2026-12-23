"""
Chat Pillar — Keys for live rooms
What it does: Checks that a guest may join, then gives a short-lived LiveKit key for that one room only.
Branch: pillar/chat (merges to main)
Connects to: server.py, deploy/vercel/activity.js, deploy/vercel/voice.js
"""
import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from urllib.parse import urlsplit

from api_validation import ApiError, text
from server import callable_room


ACTIVITY_PAGES = frozenset({
    "/", "/games.html", "/games/godot/", "/uploads.html", "/media.html", "/study.html",
    "/languages.html", "/religion.html", "/sessions.html", "/task.html", "/feedback.html", "/community.html",
    "/computer.html", "/themes.html", "/commons.html", "/account.html", "/books.html", "/youtube.html",
    "/music.html", "/terminal.html", "/downloads.html",
})
ACTIVITY_LIMITS = (2, 4, 6, 8)
INVITE_LIFETIME = 4 * 3600


def encoded(value):
    return base64.urlsafe_b64encode(value).rstrip(b"=")


def token(db, user, data):
    room = callable_room(db, user, data)
    return room_grant(db, user, room["id"], 8, ("camera", "microphone"))


def credentials():
    url = os.getenv("LIVEKIT_URL", "")
    key = os.getenv("LIVEKIT_API_KEY", "")
    secret = os.getenv("LIVEKIT_API_SECRET", "")
    endpoint = urlsplit(url)
    if endpoint.scheme != "wss" or not endpoint.hostname or endpoint.username or not key or not secret:
        raise ApiError(503, "Voice and camera rooms are temporarily unavailable. Room chat is open.")

    return url, key, secret


def room_grant(db, user, room, capacity, sources, metadata=None):
    url, key, secret = credentials()
    scope = hashlib.sha256(os.getenv("TURSO_DATABASE_URL", "local").encode()).hexdigest()[:12]
    name = db.execute("SELECT name FROM sessions WHERE id = ?", (user,)).fetchone()["name"]
    now = int(time.time())
    claims = {
        "iss": key, "sub": secrets.token_urlsafe(18), "name": name, "nbf": now - 10, "exp": now + 600,
        "roomConfig": {"maxParticipants": capacity},
        "video": {
            "roomJoin": True, "room": f"lcpc-{scope}-{room}", "canSubscribe": True,
            "canPublish": True, "canPublishData": True, "canPublishSources": sources,
            "canUpdateOwnMetadata": False,
        },
    }
    if metadata is not None:
        claims["metadata"] = json.dumps(metadata, separators=(",", ":"))
    payload = encoded(b'{"alg":"HS256","typ":"JWT"}') + b"." + encoded(json.dumps(claims).encode())
    signature = encoded(hmac.digest(secret.encode(), payload, hashlib.sha256))
    return {"url": url, "token": (payload + b"." + signature).decode()}


def signed(secret, scope, value):
    return encoded(hmac.digest(secret.encode(), scope + value, hashlib.sha256))


def create_activity(db, user, data):
    page = text(data, "page", 60)
    capacity = data.get("capacity")
    if page not in ACTIVITY_PAGES or type(capacity) is not int or capacity not in ACTIVITY_LIMITS:
        raise ApiError(400, "Choose a group size of 2, 4, 6, or 8.")
    _, _, secret = credentials()
    owner = signed(secret, b"activity-owner:", user.encode()).decode()
    info = {"room": secrets.token_urlsafe(16), "owner": owner, "page": page,
            "capacity": capacity, "expires": int(time.time()) + INVITE_LIFETIME}
    data = encoded(json.dumps(info, separators=(",", ":")).encode())
    invite = data + b"." + signed(secret, b"activity-invite:", data)
    return {"invite": invite.decode(), **activity_grant(db, user, info, secret)}


def join_activity(db, user, data):
    _, _, secret = credentials()
    try:
        payload, signature = text(data, "invite", 420).encode("ascii").split(b".")
        if not hmac.compare_digest(signature, signed(secret, b"activity-invite:", payload)):
            raise ValueError
        info = json.loads(base64.urlsafe_b64decode(payload + b"=" * (-len(payload) % 4)))
        if info["expires"] <= time.time():
            raise ValueError
    except (ValueError, UnicodeError):
        raise ApiError(404, "This invitation is invalid or has expired.") from None
    return activity_grant(db, user, info, secret)


def activity_grant(db, user, info, secret):
    host = hmac.compare_digest(info["owner"], signed(secret, b"activity-owner:", user.encode()).decode())
    sources = ("microphone",)
    if host:
        sources += ("screen_share_audio",)
        if info["page"] != "/music.html":
            sources += ("screen_share",)
    return {"host": host, "capacity": info["capacity"], "page": info["page"],
            **room_grant(db, user, "activity-" + info["room"], info["capacity"], sources,
                         {"role": "host" if host else "guest"})}
