"""Notebook and whiteboard membership, invites, and versioned edits."""
import hashlib
import math
import secrets
import time

from api_validation import ApiError, text
from sync_data import identifier

SCHEMA = """
CREATE TABLE IF NOT EXISTS study_docs (
    id TEXT PRIMARY KEY, owner TEXT NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS study_members (
    doc TEXT NOT NULL, user TEXT NOT NULL, PRIMARY KEY (doc, user)
);
CREATE TABLE IF NOT EXISTS study_items (
    id TEXT PRIMARY KEY, doc TEXT NOT NULL, body TEXT NOT NULL, x REAL NOT NULL,
    y REAL NOT NULL, revision INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS study_items_doc ON study_items (doc);
CREATE TABLE IF NOT EXISTS study_invites (
    secret TEXT PRIMARY KEY, doc TEXT NOT NULL, expires INTEGER NOT NULL
);
"""


def hash_invite(token):
    return hashlib.sha256(token.encode()).hexdigest()


def access(db, user, data):
    doc = db.execute("""
        SELECT d.* FROM study_docs d JOIN study_members m ON m.doc = d.id
        WHERE d.id = ? AND m.user = ?
    """, (text(data, "doc", 80), user)).fetchone()
    if doc is None:
        raise ApiError(404, "This study space is unavailable.")
    return doc


def list_docs(db, user, data):
    return {"docs": [dict(row) for row in db.execute("""
        SELECT d.id, d.name, d.kind FROM study_docs d JOIN study_members m ON m.doc = d.id
        WHERE m.user = ? ORDER BY d.rowid DESC
    """, (user,))]}


def state(db, user, data):
    doc = access(db, user, data)
    items = db.execute("""
        SELECT id, body, x, y, revision FROM study_items WHERE doc = ? ORDER BY rowid
    """, (doc["id"],))
    people = db.execute("""
        SELECT s.name FROM study_members m JOIN sessions s ON s.id = m.user
        WHERE m.doc = ? ORDER BY m.rowid
    """, (doc["id"],))
    return {
        "doc": doc["id"], "name": doc["name"], "kind": doc["kind"], "owner": user == doc["owner"],
        "items": [dict(row) for row in items], "people": [row["name"] for row in people],
    }


def create(db, user, data):
    kind = data.get("kind")
    if kind not in ("notebook", "whiteboard"):
        raise ApiError(400, "Choose a notebook or whiteboard.")
    name = text(data, "name", 80)
    doc = identifier(data["newId"]) if "newId" in data else secrets.token_urlsafe(15)
    db.execute("INSERT INTO study_docs VALUES (?, ?, ?, ?)", (doc, user, name, kind))
    db.execute("INSERT INTO study_members VALUES (?, ?)", (doc, user))
    return state(db, user, {"doc": doc})


def invite(db, user, data):
    doc = access(db, user, data)
    if doc["owner"] != user:
        raise ApiError(403, "Only the owner can invite editors.")
    token = secrets.token_urlsafe(24)
    now = int(time.time())
    db.execute("DELETE FROM study_invites WHERE expires <= ?", (now,))
    db.execute("INSERT INTO study_invites VALUES (?, ?, ?)", (hash_invite(token), doc["id"], now + 86400))
    return {"invite": token}


def join(db, user, data):
    secret = hash_invite(text(data, "invite", 100))
    invite_row = db.execute("SELECT doc FROM study_invites WHERE secret = ? AND expires > ?",
                            (secret, int(time.time()))).fetchone()
    if invite_row is None:
        raise ApiError(404, "This invitation has expired or has already been used.")
    doc = invite_row["doc"]
    added = db.execute("INSERT OR IGNORE INTO study_members VALUES (?, ?)", (doc, user)).rowcount
    if added:
        db.execute("DELETE FROM study_invites WHERE secret = ?", (secret,))
    return state(db, user, {"doc": doc})


def new_item(db, user, data):
    doc = access(db, user, data)
    count = db.execute("SELECT COUNT(*) FROM study_items WHERE doc = ?", (doc["id"],)).fetchone()[0]
    if count >= 100:
        raise ApiError(409, "This study space has reached its item limit.")
    item = identifier(data["newId"]) if "newId" in data else secrets.token_urlsafe(12)
    x, y = (count % 3) * .44, ((count // 3) % 4) * .25
    db.execute("INSERT INTO study_items VALUES (?, ?, '', ?, ?, 1)", (item, doc["id"], x, y))
    result = state(db, user, data)
    result["added"] = item
    return result


def coordinate(value):
    if type(value) not in (float, int) or not 0 <= value <= 1 or not math.isfinite(value):
        raise ApiError(400, "Choose a position inside the whiteboard.")
    return value


def update(db, user, data):
    doc = access(db, user, data)
    item = db.execute("""
        SELECT id, body, x, y, revision FROM study_items WHERE doc = ? AND id = ?
    """, (doc["id"], text(data, "item", 65))).fetchone()
    if item is None:
        raise ApiError(404, "This entry is unavailable.")
    revision = data.get("revision")
    if type(revision) is not int or revision != item["revision"]:
        raise ApiError(409, "Someone changed this entry. Review their version before saving yours.")
    body = data.get("body", item["body"])
    if not isinstance(body, str) or len(body) > 4000:
        raise ApiError(400, "An entry can hold up to 4,000 characters.")
    x, y = item["x"], item["y"]
    if doc["kind"] == "whiteboard":
        x = coordinate(data.get("x", x))
        y = coordinate(data.get("y", y))
    db.execute("UPDATE study_items SET body = ?, x = ?, y = ?, revision = revision + 1 WHERE id = ?",
               (body, x, y, item["id"]))
    return {"item": {"id": item["id"], "body": body, "x": x, "y": y, "revision": revision + 1}}


GET_ROUTES = {
    "/api/study/docs": list_docs,
    "/api/study/state": state,
}
POST_ROUTES = {
    "/api/study/create": create,
    "/api/study/invite": invite,
    "/api/study/join": join,
    "/api/study/items": new_item,
    "/api/study/update": update,
}
