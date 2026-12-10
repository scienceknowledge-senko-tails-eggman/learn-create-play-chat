"""Issue a room-scoped LiveKit token after the app authorizes the guest."""
import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from urllib.parse import urlsplit

from api_validation import ApiError, text
from server import room_access


def encoded(value):
    return base64.urlsafe_b64encode(value).rstrip(b"=")


def token(db, user, data):
    room = room_access(db, user, text(data, "room", 100))
    if room["kind"] != "voice":
        raise ApiError(400, "Choose a voice room.")
    url = os.getenv("LIVEKIT_URL", "")
    key = os.getenv("LIVEKIT_API_KEY", "")
    secret = os.getenv("LIVEKIT_API_SECRET", "")
    endpoint = urlsplit(url)
    if endpoint.scheme != "wss" or not endpoint.hostname or endpoint.username or not key or not secret:
        raise ApiError(503, "Voice and camera rooms are temporarily unavailable. Room chat is open.")

    scope = hashlib.sha256(os.getenv("TURSO_DATABASE_URL", "local").encode()).hexdigest()[:12]
    name = db.execute("SELECT name FROM sessions WHERE id = ?", (user,)).fetchone()["name"]
    now = int(time.time())
    claims = {
        "iss": key, "sub": secrets.token_urlsafe(18), "name": name, "nbf": now - 10, "exp": now + 600,
        "roomConfig": {"maxParticipants": 8},
        "video": {
            "roomJoin": True, "room": f"lcpc-{scope}-{room['id']}", "canSubscribe": True,
            "canPublish": True, "canPublishData": True, "canPublishSources": ["camera", "microphone"],
        },
    }
    payload = encoded(b'{"alg":"HS256","typ":"JWT"}') + b"." + encoded(json.dumps(claims).encode())
    signature = encoded(hmac.digest(secret.encode(), payload, hashlib.sha256))
    return {"url": url, "token": (payload + b"." + signature).decode()}
